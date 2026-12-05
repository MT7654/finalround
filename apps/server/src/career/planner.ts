import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  CareerPlanSchema,
  RUBRIC_VERSION,
  validateHydraPillarsFeasibility,
  type CareerArtifact,
  type CareerEncounterPack,
  type CareerHydraPillar,
  type CareerPlan,
  type DifficultyMode,
  type EncounterId,
  type JobProfile,
} from '@final-round/shared';
import { z } from 'zod';
import { config } from '../config.js';

const PLANNER_TIMEOUT_MS = 12_000;
const CHALLENGE_VALIDATION_VERSION = 'career-challenge-v1.0';

let standardClient: GoogleGenAI | null = null;
function getClient(): GoogleGenAI | null {
  if (!config.hasGeminiApiKey) return null;
  if (!standardClient) {
    standardClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return standardClient;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`planner_timeout_${timeoutMs}ms`)), timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export interface GenerateCareerPlanOptions {
  availableEncounterIds?: EncounterId[];
  difficulty?: DifficultyMode;
  seed?: string;
}

const DEFAULT_HYDRA_PILLARS: CareerHydraPillar[] = [
  {
    key: 'efficiency',
    label: 'Execution Efficiency',
    panelistName: 'Marcus Margin',
    concernText: 'Show how this allocation delivers measurable efficiency and protects unit economics.',
    minAllocation: 20,
  },
  {
    key: 'growth',
    label: 'Customer & Product Impact',
    panelistName: 'Vivian Vision',
    concernText: 'Explain how this budget drives user adoption and validates core role outcomes.',
    minAllocation: 20,
  },
  {
    key: 'resilience',
    label: 'Quality & Reliability',
    panelistName: 'Edward Stability',
    concernText: 'What safeguards prevent regressions, bottlenecks, or operational incidents?',
    minAllocation: 20,
  },
];

export function buildFallbackCareerPlan(
  profile: JobProfile,
  options: GenerateCareerPlanOptions = {}
): CareerPlan {
  const seed = options.seed ?? `career-${profile.id.slice(-6)}`;
  const topResps = profile.responsibilities.slice(0, 4);
  const topComps = profile.competencies.slice(0, 4);

  const pitchOptions = [
    ...topResps.slice(0, 2).map((r, i) => ({
      id: `pitch_resp_${i + 1}`,
      label: r.text.slice(0, 64),
      detail: r.text,
    })),
    ...topComps.slice(0, 2).map((c, i) => ({
      id: `pitch_comp_${i + 1}`,
      label: c.label,
      detail: `${c.label} (${c.category}, ${c.importance})`,
    })),
  ].slice(0, 4);

  while (pitchOptions.length < 3) {
    const idx = pitchOptions.length + 1;
    pitchOptions.push({
      id: `pitch_core_${idx}`,
      label: `${profile.roleTitle} Core Impact #${idx}`,
      detail: `Highlight a concrete example demonstrating readiness for ${profile.roleTitle}.`,
    });
  }

  const deadlineArtifacts: CareerArtifact[] = [
    {
      id: `career_art_posting_brief`,
      title: `${profile.roleTitle} Role Brief`,
      subtitle: profile.companyName ? `${profile.companyName} — Extracted Mandate` : 'Extracted Role Mandate',
      text: profile.summary,
      origin: 'posting',
      sourceFactId: topResps[0]?.id,
      targetEncounter: 'deadline',
      clueHint: 'Lead with one concrete outcome tied to the role’s core mandate in under 25 seconds.',
    },
    {
      id: `career_art_user_checklist`,
      title: 'Candidate Prep Card: Top Competencies',
      subtitle: 'Confirmed Practice Focus',
      text: topComps.map((c) => `• ${c.label} (${c.category})`).join('\n'),
      origin: 'user',
      targetEncounter: 'deadline',
      clueHint: 'Select 2-3 pitch anchors on the elevator panel and tie your example to measurable impact.',
    },
  ];

  const doubtfireArtifacts: CareerArtifact[] = [
    {
      id: `career_art_doubtfire_rubric`,
      title: 'Evidence Checklist: STAR Attribution',
      subtitle: 'Simulation Coaching Exhibit',
      text: `Ms. Doubtfire will probe your exact role vs. team role on ${topComps[0]?.label ?? profile.roleTitle}. State your specific actions, measurable result, and any honest scope limits.`,
      origin: 'simulation',
      sourceFactId: topResps[1]?.id,
      targetEncounter: 'doubtfire',
      clueHint: 'Project this exhibit when substantiating your ownership boundaries and concrete results.',
    },
    {
      id: `career_art_doubtfire_mandate`,
      title: 'Role Requirement: Key Responsibility',
      subtitle: 'Extracted from Job Profile',
      text: topResps[0]?.text ?? `Demonstrate verified ownership relevant to ${profile.roleTitle}.`,
      origin: 'posting',
      sourceFactId: topResps[0]?.id,
      targetEncounter: 'doubtfire',
      clueHint: 'Connect your real experience directly to this requirement without overstating scope.',
    },
  ];

  const hydraPillars: CareerHydraPillar[] = [
    {
      key: 'efficiency',
      label: `${profile.domain}: Delivery Efficiency`,
      panelistName: 'Marcus Margin',
      concernText: `As ${profile.roleTitle}, how does this allocation protect velocity and cost discipline?`,
      minAllocation: 20,
    },
    {
      key: 'growth',
      label: topComps[0]?.label ? `Impact: ${topComps[0].label.slice(0, 32)}` : 'User & Business Growth',
      panelistName: 'Vivian Vision',
      concernText: `How will this share advance ${topComps[0]?.label ?? 'core customer impact'} for ${profile.roleTitle}?`,
      minAllocation: 20,
    },
    {
      key: 'resilience',
      label: topComps[1]?.label ? `Risk: ${topComps[1].label.slice(0, 32)}` : 'Reliability & Risk Control',
      panelistName: 'Edward Stability',
      concernText: `What operational safeguards protect ${topComps[1]?.label ?? 'quality and uptime'} under this plan?`,
      minAllocation: 20,
    },
  ];

  const hydraArtifacts: CareerArtifact[] = [
    {
      id: `career_art_hydra_tradeoffs`,
      title: 'Panel Briefing: Stakeholder Trade-Offs',
      subtitle: 'Simulation War Room Dossier',
      text: `Three executives will challenge your $100k trade-off for ${profile.roleTitle}: ${hydraPillars.map((p) => `${p.panelistName} (${p.label})`).join(' · ')}.`,
      origin: 'simulation',
      targetEncounter: 'hydra',
      clueHint: 'Balance all three pillars in $5k steps and explicitly justify what you deprioritized.',
    },
  ];

  const encounters: CareerEncounterPack[] = [
    {
      encounterId: 'deadline',
      competencyIds: topComps.slice(0, 2).map((c) => c.id),
      openingQuestion: `Doors close to Floor 20. Why are you the strongest fit for ${profile.roleTitle}? Give me one concrete result and one trade-off.`,
      questionBank: [
        `What is the sharpest measurable outcome from your past work that transfers to ${profile.roleTitle}?`,
        `If you had to prioritize one responsibility from this ${profile.domain} role in your first 30 days, what would you cut?`,
        `Give me the bottleneck you solved fastest—numbers first, no fluff.`,
      ],
      artifacts: deadlineArtifacts,
      challenge: {
        templateId: 'deadline_pitch',
        title: `${profile.roleTitle} Elevator Pitch`,
        instructions: `Select 2-3 role priorities on the elevator panel, lock your pitch, and deliver concise evidence-backed answers for ${profile.roleTitle}.`,
        pitchOptions,
        validationVersion: CHALLENGE_VALIDATION_VERSION,
      },
      rubricId: 'career-deadline-v1',
      rubricVersion: RUBRIC_VERSION,
    },
    {
      encounterId: 'doubtfire',
      competencyIds: topComps.slice(0, 3).map((c) => c.id),
      openingQuestion: `Walk me through a real project demonstrating ${topComps[0]?.label ?? profile.roleTitle}. What did you personally own versus the broader team?`,
      questionBank: [
        `What concrete evidence or metric proves your contribution worked?`,
        `Where did your scope stop, and what would you do differently with hindsight?`,
        `If a skeptical peer audited that outcome, what gap would they question first?`,
      ],
      artifacts: doubtfireArtifacts,
      challenge: {
        templateId: 'doubtfire_evidence',
        title: `${profile.roleTitle} Cross-Examination`,
        instructions: `Answer with exact personal attribution, project your confirmed role exhibits, and clarify any scope limits honestly.`,
        validationVersion: CHALLENGE_VALIDATION_VERSION,
      },
      rubricId: 'career-doubtfire-v1',
      rubricVersion: RUBRIC_VERSION,
    },
    {
      encounterId: 'hydra',
      competencyIds: topComps.map((c) => c.id),
      openingQuestion: `Marcus Margin here — we have $100,000 for your ${profile.roleTitle} initiative. Allocate it across our three pillars and defend your trade-offs.`,
      questionBank: [
        hydraPillars[0].concernText,
        hydraPillars[1].concernText,
        hydraPillars[2].concernText,
      ],
      artifacts: hydraArtifacts,
      challenge: {
        templateId: 'hydra_tradeoff',
        title: `${profile.roleTitle} Stakeholder Trade-Off`,
        instructions: `Allocate $100,000 in $5k steps across ${hydraPillars.map((p) => p.label).join(', ')}, submit, and address each executive’s concern.`,
        hydraPillars,
        validationVersion: CHALLENGE_VALIDATION_VERSION,
      },
      rubricId: 'career-hydra-v1',
      rubricVersion: RUBRIC_VERSION,
    },
  ];

  return {
    id: `plan_${crypto.randomUUID()}`,
    profileId: profile.id,
    profileVersion: profile.version,
    seed,
    source: 'fallback',
    encounters,
    createdAt: Date.now(),
  };
}

/**
 * Deterministically normalize and validate a Gemini-generated plan (IDs, bounds, Hydra pillar feasibility).
 * Repairs invalid Hydra pillars or missing encounters with safe role-aware defaults.
 */
export function normalizeAndValidateCareerPlan(
  rawEncounters: CareerEncounterPack[],
  profile: JobProfile,
  seed: string,
  source: 'gemini' | 'fallback'
): CareerPlan {
  const fallback = buildFallbackCareerPlan(profile, { seed });
  const targetIds: EncounterId[] = ['deadline', 'doubtfire', 'hydra'];
  const seenArtifactIds = new Set<string>();

  const normalizedEncounters: CareerEncounterPack[] = targetIds.map((encId) => {
    const candidate = rawEncounters.find((e) => e.encounterId === encId);
    const fb = fallback.encounters.find((e) => e.encounterId === encId)!;
    if (!candidate) return fb;

    const dedupedArtifacts = candidate.artifacts
      .filter((a) => {
        if (!a.id || seenArtifactIds.has(a.id)) return false;
        seenArtifactIds.add(a.id);
        return true;
      })
      .map((a) => ({ ...a, targetEncounter: encId }));

    const finalArtifacts = dedupedArtifacts.length > 0 ? dedupedArtifacts : fb.artifacts;

    const challenge = {
      ...candidate.challenge,
      validationVersion: CHALLENGE_VALIDATION_VERSION,
    };

    if (encId === 'deadline') {
      challenge.templateId = 'deadline_pitch';
      if (!challenge.pitchOptions || challenge.pitchOptions.length < 3) {
        challenge.pitchOptions = fb.challenge.pitchOptions;
      } else {
        challenge.pitchOptions = challenge.pitchOptions.slice(0, 4);
      }
    } else if (encId === 'doubtfire') {
      challenge.templateId = 'doubtfire_evidence';
    } else if (encId === 'hydra') {
      challenge.templateId = 'hydra_tradeoff';
      const pillars = challenge.hydraPillars ?? [];
      const check = validateHydraPillarsFeasibility(pillars);
      if (!check.valid) {
        challenge.hydraPillars = fb.challenge.hydraPillars ?? DEFAULT_HYDRA_PILLARS;
      }
    }

    return {
      ...candidate,
      encounterId: encId,
      artifacts: finalArtifacts,
      challenge,
      rubricVersion: RUBRIC_VERSION,
    };
  });

  // Ensure at least 3 total artifacts across the plan
  const totalArtifacts = normalizedEncounters.reduce((sum, e) => sum + e.artifacts.length, 0);
  if (totalArtifacts < 3) {
    return fallback;
  }

  return CareerPlanSchema.parse({
    id: `plan_${crypto.randomUUID()}`,
    profileId: profile.id,
    profileVersion: profile.version,
    seed,
    source,
    encounters: normalizedEncounters,
    createdAt: Date.now(),
  });
}

const PLAN_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    encounters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          encounterId: { type: 'string', enum: ['deadline', 'doubtfire', 'hydra'] },
          competencyIds: { type: 'array', items: { type: 'string' } },
          openingQuestion: { type: 'string' },
          questionBank: { type: 'array', items: { type: 'string' } },
          artifacts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                subtitle: { type: 'string' },
                text: { type: 'string' },
                origin: { type: 'string', enum: ['posting', 'user', 'simulation'] },
                sourceFactId: { type: 'string' },
                targetEncounter: { type: 'string', enum: ['deadline', 'doubtfire', 'hydra'] },
                clueHint: { type: 'string' },
              },
              required: ['id', 'title', 'subtitle', 'text', 'origin', 'targetEncounter', 'clueHint'],
            },
          },
          challenge: {
            type: 'object',
            properties: {
              templateId: {
                type: 'string',
                enum: ['deadline_pitch', 'doubtfire_evidence', 'hydra_tradeoff'],
              },
              title: { type: 'string' },
              instructions: { type: 'string' },
              pitchOptions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    label: { type: 'string' },
                    detail: { type: 'string' },
                  },
                  required: ['id', 'label', 'detail'],
                },
              },
              hydraPillars: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    key: { type: 'string', enum: ['efficiency', 'growth', 'resilience'] },
                    label: { type: 'string' },
                    panelistName: { type: 'string' },
                    concernText: { type: 'string' },
                    minAllocation: { type: 'integer' },
                  },
                  required: ['key', 'label', 'panelistName', 'concernText', 'minAllocation'],
                },
              },
              validationVersion: { type: 'string' },
            },
            required: ['templateId', 'title', 'instructions', 'validationVersion'],
          },
          rubricId: { type: 'string' },
          rubricVersion: { type: 'string' },
        },
        required: [
          'encounterId',
          'competencyIds',
          'openingQuestion',
          'questionBank',
          'artifacts',
          'challenge',
          'rubricId',
          'rubricVersion',
        ],
      },
    },
  },
  required: ['encounters'],
};

const RawPlanWrapperSchema = z.object({
  encounters: z.array(CareerPlanSchema.shape.encounters.element),
});

export async function generateCareerPlan(
  profile: JobProfile,
  options: GenerateCareerPlanOptions = {}
): Promise<CareerPlan> {
  const seed = options.seed ?? `career-${profile.id.slice(-6)}-v${profile.version}`;
  const client = getClient();

  if (!client) {
    return buildFallbackCareerPlan(profile, { ...options, seed });
  }

  const prompt = [
    `Generate a personalized 3-encounter FINAL ROUND Career Mode interview practice plan for the confirmed JobProfile below.`,
    `Encounters MUST be exactly: "deadline", "doubtfire", "hydra".`,
    `RULES:`,
    `- Never invent achievements for the candidate. Never mention APEX Dynamics or Alex Morgan.`,
    `- Generate 4-5 total unique lobby artifacts across origins "posting", "user", and "simulation".`,
    `- "deadline" MUST use templateId "deadline_pitch" and provide 3-4 pitchOptions tied to the role's responsibilities/competencies.`,
    `- "doubtfire" MUST use templateId "doubtfire_evidence" with instructions probing concrete examples and exact personal attribution.`,
    `- "hydra" MUST use templateId "hydra_tradeoff" and provide 3 hydraPillars with keys "efficiency", "growth", "resilience", panelist names ("Marcus Margin", "Vivian Vision", "Edward Stability"), and integer minAllocation between 15 and 35 summing <= 85.`,
    `- Keep openingQuestion concise (<= 25 words) and supportive yet challenging.`,
    `CONFIRMED JOB PROFILE:`,
    JSON.stringify({
      roleTitle: profile.roleTitle,
      companyName: profile.companyName,
      seniority: profile.seniority,
      domain: profile.domain,
      summary: profile.summary,
      responsibilities: profile.responsibilities,
      competencies: profile.competencies,
      unknowns: profile.unknowns,
    }),
  ].join('\n\n');

  try {
    const interaction = await withTimeout(
      client.interactions.create({
        model: config.models.fast,
        input: prompt,
        generation_config: {
          thinking_level: 'minimal',
          max_output_tokens: 2600,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: PLAN_RESPONSE_SCHEMA,
        },
      }),
      PLANNER_TIMEOUT_MS
    );

    const raw = (interaction.output_text ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    if (!raw) throw new Error('empty_planner_output');
    const parsed = RawPlanWrapperSchema.parse(JSON.parse(raw));
    return normalizeAndValidateCareerPlan(parsed.encounters, profile, seed, 'gemini');
  } catch (err) {
    console.warn('[career/planner] Falling back to deterministic career plan:', (err as Error)?.message ?? 'error');
    return buildFallbackCareerPlan(profile, { ...options, seed });
  }
}
