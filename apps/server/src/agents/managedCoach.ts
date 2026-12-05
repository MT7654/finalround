import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  BOSSES,
  CANDIDATE_PROFILE,
  FeedbackReportSchema,
  type EncounterId,
  type FeedbackReport,
  type ReviewJob,
  type RunState,
} from '@final-round/shared';
import { config } from '../config.js';
import { generatePostRoundFeedback } from '../interactions/coach.js';
import { store } from '../persistence/store.js';

const POLL_INTERVAL_MS = 3000;
const MAX_POLL_DURATION_MS = 60_000;

let betaClient: GoogleGenAI | null = null;
function getBetaClient(): GoogleGenAI | null {
  if (!config.hasGeminiApiKey || !config.features.managedAgents) return null;
  if (!betaClient) {
    betaClient = new GoogleGenAI({
      apiKey: config.geminiApiKey,
      apiVersion: 'v1beta',
    });
  }
  return betaClient;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function buildAgentPrompt(run: RunState, encounterId: EncounterId): string {
  const boss = BOSSES[encounterId];
  const enc = run.encounters[encounterId];
  const turns = run.turns.filter((t) => t.encounterId === encounterId);
  const nextChallengeId =
    enc?.scoreBreakdown?.rank === 'RETRY'
      ? encounterId
      : encounterId === 'deadline'
        ? 'doubtfire'
        : encounterId === 'doubtfire'
          ? 'hydra'
          : 'lobby';

  const isCareer = run.campaignType === 'career' && Boolean(run.careerProfile);

  return [
    isCareer
      ? `You are a supportive autonomous interview coaching analyst reviewing a completed Career Mode practice encounter in FINAL ROUND.`
      : `You are an autonomous interview coaching analyst reviewing a completed encounter in FINAL ROUND.`,
    `Analyze the candidate transcript, exhibit usage, timing, and calibrated decision metrics below.`,
    isCareer && run.careerProfile
      ? `Target Role: ${run.careerProfile.roleTitle} (${run.careerProfile.seniority}, ${run.careerProfile.domain}). Confirmed Competencies: ${run.careerProfile.competencies.map((c) => c.label).join(', ')}.`
      : `Candidate: ${CANDIDATE_PROFILE.name} (${CANDIDATE_PROFILE.role} at ${CANDIDATE_PROFILE.company}).`,
    `Encounter: ${boss.name} (${boss.title}) — ${boss.arenaName}.`,
    `Score Breakdown: ${JSON.stringify(enc?.scoreBreakdown ?? {})}`,
    `Presented Exhibits: ${JSON.stringify(enc?.presentedArtifacts ?? [])}`,
    `Turns:\n${turns
      .map(
        (t, i) =>
          `${i + 1}. [${Math.round(t.durationMs / 1000)}s] Candidate: "${t.transcript}"` +
          (t.npcReply ? ` | Boss: "${t.npcReply}"` : '') +
          ` | Rules: ${(t.decisionBatch?.appliedRules ?? []).join(', ')}`
      )
      .join('\n')}`,
    `Output ONLY valid JSON with fields:`,
    `{ "summary": string, "strengths": [{"quoteOrAction": string, "reason": string}], "improvements": [{"quoteOrAction": string, "practice": string}], "nextChallengeId": "${nextChallengeId}", "uncertainty": string }`,
    isCareer
      ? `Be supportive and constructive (never shaming, never inventing achievements, never mentioning Alex Morgan or APEX Dynamics). Reference confirmed job competencies. Never comment on nervousness, voice accent, pitch, stutter, or demographics.`
      : `Focus strictly on communication substance, evidence backing, and trade-offs. Never comment on voice accent, tone, or demographics.`,
  ].join('\n\n');
}

async function runFallbackReview(job: ReviewJob, run: RunState, reason: string): Promise<void> {
  try {
    const report = await generatePostRoundFeedback(run, job.encounterId);
    const updated: ReviewJob = {
      ...job,
      status: 'completed',
      source: 'interactions_fallback',
      model: report.model,
      report: {
        ...report,
        uncertainty: report.uncertainty
          ? `${report.uncertainty} (Managed Agent unavailable: ${reason})`
          : `Managed Agent unavailable (${reason}); generated via Interactions fallback.`,
      },
      updatedAt: Date.now(),
    };
    store.setReviewJob(updated);
  } catch (err) {
    store.setReviewJob({
      ...job,
      status: 'failed',
      source: 'interactions_fallback',
      error: (err as Error)?.message ?? reason,
      updatedAt: Date.now(),
    });
  }
}

async function executeManagedReviewJob(job: ReviewJob, run: RunState): Promise<void> {
  const client = getBetaClient();
  if (!client) {
    const reason = !config.hasGeminiApiKey
      ? 'GEMINI_API_KEY not configured'
      : 'FEATURE_MANAGED_AGENTS disabled';
    await runFallbackReview(job, run, reason);
    return;
  }

  let currentJob: ReviewJob = {
    ...job,
    status: 'running',
    updatedAt: Date.now(),
  };
  store.setReviewJob(currentJob);

  try {
    const initial = await client.interactions.create({
      agent: config.models.managedAgent,
      input: buildAgentPrompt(run, job.encounterId),
      environment: 'remote',
      background: true,
    });

    currentJob = {
      ...currentJob,
      interactionId: initial.id,
      updatedAt: Date.now(),
    };
    store.setReviewJob(currentJob);

    const deadline = Date.now() + MAX_POLL_DURATION_MS;
    let latest = initial;

    while (Date.now() < deadline) {
      if (latest.status === 'completed') {
        break;
      }
      if (latest.status === 'failed' || latest.status === 'cancelled') {
        throw new Error(`managed_agent_${latest.status}`);
      }
      await sleep(POLL_INTERVAL_MS);
      latest = await client.interactions.get(initial.id);
    }

    if (latest.status !== 'completed') {
      throw new Error('managed_agent_poll_timeout_60s');
    }

    const rawText = latest.output_text?.trim() ?? '';
    const parsedJson = extractJsonObject(rawText);
    const nextChallengeId =
      run.encounters[job.encounterId]?.scoreBreakdown?.rank === 'RETRY'
        ? job.encounterId
        : job.encounterId === 'deadline'
          ? 'doubtfire'
          : job.encounterId === 'doubtfire'
            ? 'hydra'
            : 'lobby';

    let report: FeedbackReport;
    if (parsedJson) {
      report = FeedbackReportSchema.parse({
        ...parsedJson,
        nextChallengeId:
          typeof parsedJson.nextChallengeId === 'string' ? parsedJson.nextChallengeId : nextChallengeId,
        source: 'managed_agent',
        model: config.models.managedAgent,
      });
    } else if (rawText.length > 0) {
      report = {
        summary: rawText.slice(0, 500),
        strengths: [{ quoteOrAction: 'Completed encounter', reason: 'Reviewed by Antigravity Managed Agent.' }],
        improvements: [{ quoteOrAction: 'Review full notes', practice: 'Apply the specific recommendations above.' }],
        nextChallengeId,
        source: 'managed_agent',
        model: config.models.managedAgent,
      };
    } else {
      throw new Error('managed_agent_empty_output');
    }

    store.setReviewJob({
      ...currentJob,
      status: 'completed',
      source: 'managed_agent',
      model: config.models.managedAgent,
      report,
      rawText,
      updatedAt: Date.now(),
    });
  } catch (err) {
    const reason = (err as Error)?.message ?? 'managed_agent_error';
    console.warn(`[managed-agent] Falling back to Interactions coach (${reason})`);
    await runFallbackReview(currentJob, run, reason);
  }
}

export function startManagedReviewJob(run: RunState, encounterId: EncounterId): ReviewJob {
  const now = Date.now();
  const useManaged = Boolean(config.hasGeminiApiKey && config.features.managedAgents);
  const job: ReviewJob = {
    id: `rev_${crypto.randomUUID()}`,
    runId: run.id,
    encounterId,
    status: 'pending',
    source: useManaged ? 'managed_agent' : 'interactions_fallback',
    model: useManaged ? config.models.managedAgent : config.models.reasoning,
    createdAt: now,
    updatedAt: now,
  };

  store.setReviewJob(job);

  // Run asynchronously so POST /api/runs/:id/review returns immediately
  void executeManagedReviewJob(job, structuredClone(run));

  return job;
}
