import { GoogleGenAI } from '@google/genai';
import {
  ARTIFACTS,
  BOSSES,
  CANDIDATE_PROFILE,
  FeedbackReportSchema,
  HYDRA_PANELISTS,
  findCareerArtifact,
  type EncounterId,
  type FeedbackReport,
  type RunState,
} from '@final-round/shared';
import { config } from '../config.js';

const INTERACTIONS_TIMEOUT_MS = 18_000;
const FALLBACK_REPLY_TIMEOUT_MS = 6_000;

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
    const timer = setTimeout(() => reject(new Error(`interactions_timeout_${timeoutMs}ms`)), timeoutMs);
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

function getNextChallengeId(encounterId: EncounterId): string {
  if (encounterId === 'deadline') return 'doubtfire';
  if (encounterId === 'doubtfire') return 'hydra';
  return 'lobby';
}

const FEEDBACK_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    strengths: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          quoteOrAction: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['quoteOrAction', 'reason'],
      },
    },
    improvements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          quoteOrAction: { type: 'string' },
          practice: { type: 'string' },
        },
        required: ['quoteOrAction', 'practice'],
      },
    },
    nextChallengeId: { type: 'string' },
    uncertainty: { type: 'string' },
  },
  required: ['summary', 'strengths', 'improvements', 'nextChallengeId'],
};

export function buildDeterministicFeedback(run: RunState, encounterId: EncounterId): FeedbackReport {
  const boss = BOSSES[encounterId];
  const enc = run.encounters[encounterId];
  const breakdown = enc?.scoreBreakdown;
  const turns = run.turns.filter((t) => t.encounterId === encounterId);
  const nextChallengeId = breakdown?.rank === 'RETRY' ? encounterId : getNextChallengeId(encounterId);

  const strengths: Array<{ quoteOrAction: string; reason: string }> = [];
  const improvements: Array<{ quoteOrAction: string; practice: string }> = [];

  const firstTurn = turns[0];
  if (firstTurn) {
    strengths.push({
      quoteOrAction: `"${firstTurn.transcript.slice(0, 90)}${firstTurn.transcript.length > 90 ? '...' : ''}"`,
      reason: 'Engaged directly with the interviewer prompt under pressure.',
    });
  }

  if (enc?.presentedArtifacts.length) {
    strengths.push({
      quoteOrAction: `Presented ${enc.presentedArtifacts.length} verified exhibit(s)`,
      reason: 'Grounded claims in documented portfolio evidence rather than unsupported assertions.',
    });
  } else if (encounterId === 'doubtfire') {
    improvements.push({
      quoteOrAction: 'No portfolio exhibit projected',
      practice: 'Project the Project Atlas Metrics Sheet or Team Charter when Ms. Doubtfire challenges attribution.',
    });
  }

  if (encounterId === 'deadline' && (enc?.selectedPitchFacts.length ?? 0) < 2) {
    improvements.push({
      quoteOrAction: 'Elevator pitch panel under-utilized',
      practice: 'Lock at least 2 verified dossier facts on the elevator panel before answering Mr. Deadline.',
    });
  }

  if (breakdown && breakdown.specificity < 70) {
    improvements.push({
      quoteOrAction: `Specificity score: ${breakdown.specificity}/100`,
      practice: 'Anchor every claim with a verified number (e.g., 10 to 7 days = 30%, 20 user interviews, $100k budget).',
    });
  }

  if (breakdown && breakdown.reasoning < 70) {
    improvements.push({
      quoteOrAction: `Reasoning score: ${breakdown.reasoning}/100`,
      practice: 'Explicitly state the operational trade-off between speed, cost discipline, and resilience.',
    });
  }

  if (strengths.length === 0) {
    strengths.push({
      quoteOrAction: `Entered ${boss.arenaName}`,
      reason: 'Completed the encounter structure and unlocked coaching telemetry.',
    });
  }
  if (improvements.length === 0) {
    improvements.push({
      quoteOrAction: 'Tighten executive framing',
      practice: 'Lead with your headline metric in the first sentence, then state one concrete trade-off.',
    });
  }

  const rankLabel = breakdown ? `Rank ${breakdown.rank} (${breakdown.weightedTotal}/100)` : 'completed';
  if (run.campaignType === 'career' && run.careerProfile) {
    const roleLabel = run.careerProfile.roleTitle;
    const topComp = run.careerProfile.competencies[0]?.label ?? roleLabel;
    const careerSummary =
      breakdown?.rank === 'RETRY'
        ? `Good practice rep for ${roleLabel} against ${boss.name} (${rankLabel}). ${breakdown.gateReasons.join(' ')} Next attempt, anchor one real example directly to ${topComp} and state a clear trade-off.`
        : `Strong ${roleLabel} practice round against ${boss.name} (${rankLabel}). You stayed focused on ${topComp} and handled the interviewer’s pressure with clear structure.`;
    return {
      summary: careerSummary,
      strengths,
      improvements: improvements.map((imp) => ({
        ...imp,
        practice: imp.practice.replace(/10 to 7 days = 30%, 20 user interviews, \$100k budget/g, `a concrete metric, personal action, and outcome relevant to ${roleLabel}`),
      })),
      nextChallengeId,
      uncertainty: 'Generated via deterministic coaching rubric fallback (Gemini Interactions API unavailable).',
      source: 'deterministic_fallback',
      model: 'deterministic-fallback',
    };
  }

  const summary =
    breakdown?.rank === 'RETRY'
      ? `You finished ${boss.name} (${rankLabel}). ${breakdown.gateReasons.join(' ')} Tightening evidence backing and trade-off clarity will clear this floor.`
      : `Solid round against ${boss.name} (${rankLabel}). You kept your answers anchored to Alex Morgan's verified dossier and navigated the encounter pressure effectively.`;

  return {
    summary,
    strengths,
    improvements,
    nextChallengeId,
    uncertainty: 'Generated via deterministic coaching rubric fallback (Gemini Interactions API unavailable).',
    source: 'deterministic_fallback',
    model: 'deterministic-fallback',
  };
}

export async function generatePostRoundFeedback(
  run: RunState,
  encounterId: EncounterId
): Promise<FeedbackReport> {
  const client = getClient();
  if (!client) {
    return buildDeterministicFeedback(run, encounterId);
  }

  const boss = BOSSES[encounterId];
  const enc = run.encounters[encounterId];
  const turns = run.turns.filter((t) => t.encounterId === encounterId);
  const nextChallengeId = enc?.scoreBreakdown?.rank === 'RETRY' ? encounterId : getNextChallengeId(encounterId);

  const isCareer = run.campaignType === 'career' && Boolean(run.careerProfile);
  const prompt = [
    isCareer
      ? `You are a supportive, constructive executive interview coach reviewing a completed Career Mode practice round of FINAL ROUND.`
      : `You are an executive interview coach reviewing a completed round of FINAL ROUND.`,
    isCareer && run.careerProfile
      ? `Target Role: ${run.careerProfile.roleTitle} (${run.careerProfile.seniority}, ${run.careerProfile.domain}). Confirmed Competencies: ${run.careerProfile.competencies.map((c) => c.label).join(', ')}.`
      : `Candidate: ${CANDIDATE_PROFILE.name} (${CANDIDATE_PROFILE.role} applicant at ${CANDIDATE_PROFILE.company}).`,
    `Encounter: ${boss.name} (${boss.title}) — ${boss.arenaName}.`,
    `Score Breakdown: ${JSON.stringify(enc?.scoreBreakdown ?? {})}`,
    `Presented Exhibits: ${JSON.stringify(enc?.presentedArtifacts ?? [])}`,
    `Selected Pitch Facts: ${JSON.stringify(enc?.selectedPitchFacts ?? [])}`,
    encounterId === 'hydra' ? `Hydra Allocation: ${JSON.stringify(enc?.hydraAllocation ?? {})}` : '',
    `Turns Transcript:`,
    turns.length > 0
      ? turns
          .map(
            (t, idx) =>
              `Turn ${idx + 1} (${Math.round(t.durationMs / 1000)}s): Candidate said "${t.transcript}"` +
              (t.npcReply ? ` | Boss replied "${t.npcReply}"` : '') +
              ` | Applied rules: ${(t.decisionBatch?.appliedRules ?? []).join(', ')}`
          )
          .join('\n')
      : 'No dialogue turns recorded.',
    isCareer
      ? `Return JSON strictly matching the schema. Be supportive and actionable (never shaming, never inventing achievements, never mentioning Alex Morgan or APEX Dynamics). Reference confirmed job competencies. Keep summary under 3 sentences. Provide 2 concrete strengths and 2 actionable practice drills referencing actual quotes/actions. Set nextChallengeId to "${nextChallengeId}". Never comment on nervousness, voice accent, pitch, stutter, or demographics.`
      : `Return JSON strictly matching the schema. Keep summary under 3 sentences. Provide 2 concrete strengths and 2 actionable improvements referencing actual quotes or actions. Set nextChallengeId to "${nextChallengeId}". Never comment on voice accent, tone, or demographics.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const interaction = await withTimeout(
      client.interactions.create({
        model: config.models.reasoning,
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: FEEDBACK_JSON_SCHEMA,
        },
      }),
      INTERACTIONS_TIMEOUT_MS
    );

    const raw = interaction.output_text?.trim();
    if (!raw) throw new Error('empty_interactions_output');
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    const validated = FeedbackReportSchema.parse({
      summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : `Completed ${boss.name}.`,
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements : [],
      nextChallengeId: typeof parsed.nextChallengeId === 'string' ? parsed.nextChallengeId : nextChallengeId,
      uncertainty: typeof parsed.uncertainty === 'string' ? parsed.uncertainty : undefined,
      source: 'interactions',
      model: config.models.reasoning,
    });
    return validated;
  } catch (err) {
    console.warn('[interactions] Post-round feedback fallback:', (err as Error)?.message ?? 'error');
    return buildDeterministicFeedback(run, encounterId);
  }
}

function buildDeterministicBossReply(
  run: RunState,
  encounterId: EncounterId,
  playerText: string,
  selectedArtifactIds: string[]
): string {
  const enc = run.encounters[encounterId];
  const lower = playerText.toLowerCase();

  if (run.campaignType === 'career' && run.careerProfile) {
    const role = run.careerProfile.roleTitle;
    const topComp = run.careerProfile.competencies[0]?.label ?? role;
    if (encounterId === 'deadline') {
      return `Sharp start for ${role}. Now give me the toughest trade-off behind that result in ten seconds.`;
    }
    if (encounterId === 'doubtfire') {
      if (selectedArtifactIds.length > 0) {
        return `Exhibit noted. Clarify your exact personal contribution versus the rest of the team on ${topComp}.`;
      }
      return `Give me one concrete metric or deliverable proving your personal impact on ${topComp}.`;
    }
    if (encounterId === 'hydra') {
      const activeId = enc?.activeSpeakerId ?? 'marcus_margin';
      const npc = enc?.npcs[activeId];
      const speaker = npc?.name ?? 'Marcus Margin';
      return `${speaker} here: how does your $100k split protect ${npc?.role ?? role} without starving the other two pillars?`;
    }
    return `Give me one concrete example tied directly to ${role}.`;
  }

  if (encounterId === 'deadline') {
    if (/30%|10.*7|20.*interview|100k|100,000/i.test(playerText)) {
      return 'Good number. Now give me the hardest trade-off you made on Project Atlas in ten seconds.';
    }
    return 'Too vague—Floor 20 is coming up fast. Give me one concrete metric from Project Atlas.';
  }

  if (encounterId === 'doubtfire') {
    if (selectedArtifactIds.length > 0) {
      return 'Noted on the exhibit. Clarify for the record: did you have formal direct reports, or peer coordination?';
    }
    if (/direct report|line manager/i.test(lower) && !/no direct|zero direct|not/i.test(lower)) {
      return 'Objection—your charter says zero direct reports. Correct the record or project your exhibit.';
    }
    return 'Interesting claim. Project a verified exhibit from your dossier to substantiate who did what.';
  }

  if (encounterId === 'hydra') {
    const activeId = enc?.activeSpeakerId ?? 'marcus_margin';
    const panelist = HYDRA_PANELISTS.find((p) => p.id === activeId) ?? HYDRA_PANELISTS[0];
    if (panelist.id === 'marcus_margin') {
      return `Marcus here: how does a ${enc?.hydraAllocation.efficiency ?? 35}% efficiency share protect unit economics this quarter?`;
    }
    if (panelist.id === 'vivian_vision') {
      return `Vivian speaking: how will ${enc?.hydraAllocation.growth ?? 35}% growth funding convert your 20 user interviews into adoption?`;
    }
    return `Edward here: with ${enc?.hydraAllocation.resilience ?? 30}% in resilience, what prevents SLA bottlenecks during rollout?`;
  }

  return 'Be concise and back that up with verifiable facts.';
}

export async function generateTextFallbackReply(
  run: RunState,
  encounterId: EncounterId,
  playerText: string,
  selectedArtifactIds: string[]
): Promise<{ reply: string; source: 'interactions' | 'deterministic_fallback'; model: string }> {
  const client = getClient();
  if (!client) {
    return {
      reply: buildDeterministicBossReply(run, encounterId, playerText, selectedArtifactIds),
      source: 'deterministic_fallback',
      model: 'deterministic-fallback',
    };
  }

  const boss = BOSSES[encounterId];
  const enc = run.encounters[encounterId];
  const activeNpc = enc ? enc.npcs[enc.activeSpeakerId] : undefined;

  const exhibitedTitles = selectedArtifactIds
    .filter((id) => run.discoveredArtifacts.includes(id))
    .map((id) =>
      run.campaignType === 'career'
        ? findCareerArtifact(run.careerPlan, id)?.title
        : ARTIFACTS.find((a) => a.id === id)?.title
    )
    .filter(Boolean);

  const systemInstruction =
    run.campaignType === 'career' && run.careerProfile
      ? `You are ${activeNpc?.name ?? boss.name} (${activeNpc?.role ?? boss.title}) conducting a fictional interview practice simulation for "${run.careerProfile.roleTitle}". Stay concise (<25 words), ask one sharp role-specific follow-up question, never invent candidate achievements, never mention Alex Morgan or APEX Dynamics.`
      : boss.personaPrompt;

  const stateContext = [
    `Active Speaker: ${activeNpc?.name ?? boss.name} (${activeNpc?.role ?? boss.title})`,
    `Current Mood: ${activeNpc?.mood ?? 'neutral'} | Turn: ${(enc?.turnCount ?? 0) + 1}`,
    exhibitedTitles.length > 0 ? `Exhibits Presented This Turn: ${exhibitedTitles.join(', ')}` : '',
    encounterId === 'hydra' && enc
      ? `Hydra Budget Allocation: Efficiency ${enc.hydraAllocation.efficiency}%, Growth ${enc.hydraAllocation.growth}%, Resilience ${enc.hydraAllocation.resilience}%`
      : '',
    `Candidate said: "${playerText}"`,
    `Respond in character in UNDER 25 WORDS. Ask one sharp follow-up question.`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interaction = await withTimeout(
      client.interactions.create({
        model: config.models.reasoning,
        system_instruction: systemInstruction,
        input: stateContext,
      }),
      FALLBACK_REPLY_TIMEOUT_MS
    );

    const text = interaction.output_text?.trim();
    if (!text) throw new Error('empty_reply');

    return {
      reply: text,
      source: 'interactions',
      model: config.models.reasoning,
    };
  } catch (err) {
    console.warn('[interactions] Text fallback reply failed:', (err as Error)?.message ?? 'error');
    return {
      reply: buildDeterministicBossReply(run, encounterId, playerText, selectedArtifactIds),
      source: 'deterministic_fallback',
      model: 'deterministic-fallback',
    };
  }
}
