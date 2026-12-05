import { findCareerArtifact } from './career.js';
import { BOSSES, CANDIDATE_PROFILE, HYDRA_PANELISTS, getArtifactById } from './content.js';
import type {
  DecisionBatch,
  DifficultyMode,
  EncounterId,
  EncounterState,
  GameEvent,
  HydraAllocation,
  NpcState,
  Rank,
  RunState,
  TurnRecord,
} from './schemas.js';
import {
  clamp,
  computeEncounterScore,
  computeHydraAllocationApprovals,
  computeNpcMoodAndAnimation,
  computeTurnDeltasFromDecisions,
} from './scoring.js';

const RANK_ORDER: Record<Rank, number> = {
  RETRY: 0,
  C: 1,
  B: 2,
  A: 3,
  S: 4,
};

function createInitialNpcs(encounterId: EncounterId): Record<string, NpcState> {
  if (encounterId === 'deadline') {
    return {
      deadline: {
        id: 'deadline',
        name: BOSSES.deadline.name,
        role: BOSSES.deadline.title,
        trust: 50,
        interest: 40,
        impatience: 20,
        skepticism: 45,
        approval: 45,
        clarity: 50,
        mood: 'neutral',
        animation: 'idle',
        lastMoodChangeAt: 0,
        concernAddressed: false,
      },
    };
  }
  if (encounterId === 'doubtfire') {
    return {
      doubtfire: {
        id: 'doubtfire',
        name: BOSSES.doubtfire.name,
        role: BOSSES.doubtfire.title,
        trust: 45,
        interest: 50,
        impatience: 25,
        skepticism: 65,
        approval: 45,
        clarity: 50,
        mood: 'skeptical',
        animation: 'cross_arms',
        lastMoodChangeAt: 0,
        concernAddressed: false,
      },
    };
  }
  if (encounterId === 'hydra') {
    const npcs: Record<string, NpcState> = {};
    for (const p of HYDRA_PANELISTS) {
      npcs[p.id] = {
        id: p.id,
        name: p.name,
        role: p.role,
        trust: 50,
        interest: 50,
        impatience: 20,
        skepticism: 50,
        approval: 50,
        clarity: 50,
        mood: 'neutral',
        animation: 'idle',
        lastMoodChangeAt: 0,
        concernId: p.concernId,
        concernAddressed: false,
      };
    }
    return npcs;
  }

  const boss = BOSSES[encounterId];
  return {
    [encounterId]: {
      id: encounterId,
      name: boss.name,
      role: boss.title,
      trust: 50,
      interest: 50,
      impatience: 20,
      skepticism: 50,
      approval: 50,
      clarity: 50,
      mood: 'neutral',
      animation: 'idle',
      lastMoodChangeAt: 0,
      concernAddressed: false,
    },
  };
}

export function createInitialEncounter(
  encounterId: EncounterId,
  mode: DifficultyMode,
  unlocked: boolean,
  bestRank?: Rank
): EncounterState {
  const boss = BOSSES[encounterId];
  const timeBudgetMs = mode === 'relaxed' ? boss.relaxedTimeBudgetMs : boss.timeBudgetMs;
  const npcs = createInitialNpcs(encounterId);
  const activeSpeakerId = Object.keys(npcs)[0];

  return {
    id: encounterId,
    stage: boss.implemented ? (unlocked ? 'available' : 'locked') : 'locked',
    implemented: boss.implemented,
    elapsedMs: 0,
    timeBudgetMs,
    turnCount: 0,
    maxTurns: encounterId === 'deadline' ? 5 : 8,
    npcs,
    activeSpeakerId,
    selectedPitchFacts: [],
    pitchSubmitted: false,
    corroboratedFacts: [],
    presentedArtifacts: [],
    doubtfirePhase: 'claim',
    hydraAllocation: { efficiency: 35, growth: 35, resilience: 30 },
    hydraSubmitted: false,
    interruptCount: 0,
    recoveredFromInterrupt: false,
    bestRank,
  };
}

export function createInitialRun(id: string, seed = 'apex-2026', mode: DifficultyMode = 'story'): RunState {
  const now = Date.now();
  // Demo route starts at Mr. Deadline (unlocked), with Doubtfire and Hydra unlocked on pass (or accessible from elevator directory)
  const unlockedIds: EncounterId[] = ['deadline', 'doubtfire', 'hydra'];

  const encounters: Record<string, EncounterState> = {
    gatekeeper: createInitialEncounter('gatekeeper', mode, false),
    deadline: createInitialEncounter('deadline', mode, true),
    knowitall: createInitialEncounter('knowitall', mode, false),
    doubtfire: createInitialEncounter('doubtfire', mode, true),
    hydra: createInitialEncounter('hydra', mode, true),
    nobody: createInitialEncounter('nobody', mode, false),
  };

  return {
    id,
    seed,
    mode,
    candidateVersion: CANDIDATE_PROFILE.version,
    currentScene: 'lobby',
    currentEncounter: null,
    unlockedIds,
    discoveredArtifacts: [],
    encounters,
    claims: [],
    turns: [],
    appliedEventIds: [],
    revision: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export interface ReduceResult {
  state: RunState;
  accepted: boolean;
  reason?: string;
}

/**
 * Pure, server-authoritative game state reducer.
 * Guarantees:
 * - Event deduplication by event.id
 * - Rejects invalid scene/stage transitions
 * - Clamps all NPC stats to [0, 100]
 * - Server-verifies artifact ownership before allowing presentation
 */
export function reduceRunState(prev: RunState, event: GameEvent): ReduceResult {
  // 1. Dedupe by event ID
  if (prev.appliedEventIds.includes(event.id)) {
    return { state: prev, accepted: false, reason: 'duplicate_event' };
  }

  // Deep clone to keep reducer pure
  const next: RunState = structuredClone(prev);
  next.appliedEventIds.push(event.id);
  next.revision += 1;
  next.updatedAt = event.at;

  switch (event.kind) {
    case 'SET_MODE': {
      const mode = event.payload.mode as DifficultyMode | undefined;
      if (!mode || !['story', 'standard', 'nightmare', 'relaxed'].includes(mode)) {
        return { state: prev, accepted: false, reason: 'invalid_mode' };
      }
      next.mode = mode;
      for (const enc of Object.values(next.encounters)) {
        const boss = BOSSES[enc.id];
        enc.timeBudgetMs = mode === 'relaxed' ? boss.relaxedTimeBudgetMs : boss.timeBudgetMs;
      }
      return { state: next, accepted: true };
    }

    case 'DISCOVER_ARTIFACT': {
      const artifactId = String(event.payload.artifactId ?? '');
      const storyArtifact = getArtifactById(artifactId);
      const careerArtifact =
        next.campaignType === 'career' ? findCareerArtifact(next.careerPlan, artifactId) : undefined;
      if (!storyArtifact && !careerArtifact) {
        return { state: prev, accepted: false, reason: 'unknown_artifact' };
      }
      if (!next.discoveredArtifacts.includes(artifactId)) {
        next.discoveredArtifacts.push(artifactId);
      }
      return { state: next, accepted: true };
    }

    case 'ENTER_ENCOUNTER': {
      const encounterId = (event.encounterId ?? event.payload.encounterId) as EncounterId | undefined;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'unknown_encounter' };
      }
      const enc = next.encounters[encounterId];
      if (!enc.implemented || enc.stage === 'locked') {
        return { state: prev, accepted: false, reason: 'encounter_locked' };
      }
      next.currentEncounter = encounterId;
      next.currentScene = encounterId as 'deadline' | 'doubtfire' | 'hydra';
      if (enc.stage === 'available' || enc.stage === 'prep') {
        enc.stage = 'intro';
      }
      return { state: next, accepted: true };
    }

    case 'START_DIALOGUE': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'no_active_encounter' };
      }
      const enc = next.encounters[encounterId];
      if (enc.stage !== 'intro' && enc.stage !== 'available' && enc.stage !== 'prep') {
        return { state: prev, accepted: false, reason: 'invalid_stage_for_start' };
      }
      enc.stage = 'active';
      return { state: next, accepted: true };
    }

    case 'SELECT_PITCH_FACTS': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || encounterId !== 'deadline') {
        return { state: prev, accepted: false, reason: 'pitch_only_in_deadline' };
      }
      const enc = next.encounters.deadline;
      if (enc.stage === 'passed' || enc.stage === 'retry') {
        return { state: prev, accepted: false, reason: 'encounter_finished' };
      }
      const rawFacts = Array.isArray(event.payload.factKeys) ? (event.payload.factKeys as string[]) : [];
      const careerPitchIds =
        next.campaignType === 'career'
          ? new Set(
              (
                next.careerPlan?.encounters.find((e) => e.encounterId === 'deadline')?.challenge
                  .pitchOptions ?? []
              ).map((o) => o.id)
            )
          : null;
      const validKeys = rawFacts
        .filter(
          (k) =>
            CANDIDATE_PROFILE.facts.some((f) => f.key === k) ||
            (careerPitchIds !== null && careerPitchIds.has(k))
        )
        .slice(0, 3);
      enc.selectedPitchFacts = Array.from(new Set(validKeys));
      if (event.payload.submit === true && enc.selectedPitchFacts.length > 0) {
        enc.pitchSubmitted = true;
        const npc = enc.npcs.deadline;
        if (npc) {
          npc.interest = clamp(npc.interest + enc.selectedPitchFacts.length * 4);
          const m = computeNpcMoodAndAnimation(npc, 'deadline', event.at, 'nod');
          npc.mood = m.mood;
          npc.animation = m.animation;
          npc.lastMoodChangeAt = m.lastMoodChangeAt;
        }
      }
      return { state: next, accepted: true };
    }

    case 'PRESENT_ARTIFACT': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      const artifactId = String(event.payload.artifactId ?? '');
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'no_active_encounter' };
      }
      const storyArtifact = getArtifactById(artifactId);
      const careerArtifact =
        next.campaignType === 'career' ? findCareerArtifact(next.careerPlan, artifactId) : undefined;
      if (!storyArtifact && !careerArtifact) {
        return { state: prev, accepted: false, reason: 'unknown_artifact' };
      }
      // Server validates player actually discovered/owns this artifact
      // In Career Mode, confirmed dossier exhibits from the active campaign are always available to project
      if (!next.discoveredArtifacts.includes(artifactId)) {
        if (next.campaignType === 'career' && careerArtifact) {
          next.discoveredArtifacts.push(artifactId);
        } else {
          return { state: prev, accepted: false, reason: 'artifact_not_discovered' };
        }
      }
      const enc = next.encounters[encounterId];
      if (!enc.presentedArtifacts.includes(artifactId)) {
        enc.presentedArtifacts.push(artifactId);
      }
      const factKey = storyArtifact?.canonicalFactKey ?? careerArtifact?.sourceFactId ?? careerArtifact?.id;
      if (factKey && !enc.corroboratedFacts.includes(factKey)) {
        enc.corroboratedFacts.push(factKey);
      }
      // Immediate visual reaction on Doubtfire when verified exhibit is projected
      if (encounterId === 'doubtfire') {
        const df = enc.npcs.doubtfire;
        if (df) {
          const isRelevant = storyArtifact
            ? storyArtifact.relatedBosses.includes('doubtfire')
            : Boolean(
                careerArtifact &&
                  (careerArtifact.targetEncounter === 'doubtfire' ||
                    careerArtifact.origin === 'posting' ||
                    careerArtifact.origin === 'user')
              );
          df.trust = clamp(df.trust + (isRelevant ? 12 : -4));
          df.skepticism = clamp(df.skepticism + (isRelevant ? -14 : 6));
          const m = computeNpcMoodAndAnimation(
            df,
            'doubtfire',
            event.at,
            isRelevant ? 'point_to_evidence' : 'frown'
          );
          df.mood = m.mood;
          df.animation = m.animation;
          df.lastMoodChangeAt = m.lastMoodChangeAt;
          if (enc.doubtfirePhase === 'claim') {
            enc.doubtfirePhase = 'cross_exam';
          }
        }
      }
      return { state: next, accepted: true };
    }

    case 'UPDATE_HYDRA_ALLOCATION': {
      const enc = next.encounters.hydra;
      if (!enc || next.currentEncounter !== 'hydra') {
        return { state: prev, accepted: false, reason: 'not_in_hydra' };
      }
      const alloc = event.payload as unknown as HydraAllocation;
      if (
        typeof alloc.efficiency !== 'number' ||
        typeof alloc.growth !== 'number' ||
        typeof alloc.resilience !== 'number'
      ) {
        return { state: prev, accepted: false, reason: 'invalid_allocation' };
      }
      enc.hydraAllocation = {
        efficiency: Math.max(0, Math.min(100, Math.round(alloc.efficiency / 5) * 5)),
        growth: Math.max(0, Math.min(100, Math.round(alloc.growth / 5) * 5)),
        resilience: Math.max(0, Math.min(100, Math.round(alloc.resilience / 5) * 5)),
      };
      return { state: next, accepted: true };
    }

    case 'SUBMIT_HYDRA_ALLOCATION': {
      const enc = next.encounters.hydra;
      if (!enc || next.currentEncounter !== 'hydra') {
        return { state: prev, accepted: false, reason: 'not_in_hydra' };
      }
      const res = computeHydraAllocationApprovals(enc.hydraAllocation);
      if (!res.valid) {
        return { state: prev, accepted: false, reason: 'allocation_must_total_100' };
      }
      enc.hydraSubmitted = true;
      for (const id of ['marcus_margin', 'vivian_vision', 'edward_stability'] as const) {
        const npc = enc.npcs[id];
        if (npc) {
          npc.approval = clamp(res[id]);
          const m = computeNpcMoodAndAnimation(npc, 'hydra', event.at);
          npc.mood = m.mood;
          npc.animation = m.animation;
          npc.lastMoodChangeAt = m.lastMoodChangeAt;
        }
      }
      return { state: next, accepted: true };
    }

    case 'SET_ACTIVE_SPEAKER': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      const speakerId = String(event.payload.speakerId ?? '');
      if (!encounterId || !next.encounters[encounterId]?.npcs[speakerId]) {
        return { state: prev, accepted: false, reason: 'unknown_speaker' };
      }
      next.encounters[encounterId].activeSpeakerId = speakerId;
      return { state: next, accepted: true };
    }

    case 'SPEAKING_DURATION_TICK': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'no_active_encounter' };
      }
      const enc = next.encounters[encounterId];
      const speakingMs = Number(event.payload.speakingMs ?? 0);
      if (encounterId === 'deadline' && enc.npcs.deadline) {
        const npc = enc.npcs.deadline;
        if (speakingMs >= 30_000) {
          npc.impatience = clamp(npc.impatience + 4);
          npc.animation = 'tap_fingers';
          npc.mood = 'irritated';
        } else if (speakingMs >= 20_000) {
          npc.impatience = clamp(npc.impatience + 2);
          npc.animation = 'glance_watch';
          npc.mood = 'bored';
        }
      }
      return { state: next, accepted: true };
    }

    case 'TRIGGER_INTERRUPTION': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'no_active_encounter' };
      }
      const enc = next.encounters[encounterId];
      enc.interruptCount += 1;
      const npc = enc.npcs[enc.activeSpeakerId];
      if (npc) {
        npc.impatience = clamp(npc.impatience + 10);
        npc.animation = 'tap_fingers';
        npc.mood = 'irritated';
        npc.lastMoodChangeAt = event.at;
      }
      return { state: next, accepted: true };
    }

    case 'APPLY_TURN_EVALUATION': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'no_active_encounter' };
      }
      const enc = next.encounters[encounterId];
      if (enc.stage !== 'active' && enc.stage !== 'intro') {
        return { state: prev, accepted: false, reason: 'encounter_not_active' };
      }
      enc.stage = 'active';

      const turnId = String(event.turnId ?? event.payload.turnId ?? event.id);
      if (next.turns.some((t) => t.turnId === turnId)) {
        return { state: prev, accepted: false, reason: 'duplicate_turn' };
      }

      const transcript = String(event.payload.transcript ?? '');
      const npcReply = event.payload.npcReply ? String(event.payload.npcReply) : undefined;
      const durationMs = Number(event.payload.durationMs ?? 5000);
      const rawSelected = Array.isArray(event.payload.selectedArtifactIds)
        ? (event.payload.selectedArtifactIds as string[])
        : [];
      // Only allow artifacts the player actually discovered
      const verifiedArtifacts = rawSelected.filter((id) => next.discoveredArtifacts.includes(id));
      const decisionBatch = event.payload.decisionBatch as DecisionBatch;

      const evalOutcome = computeTurnDeltasFromDecisions(enc, decisionBatch, durationMs, verifiedArtifacts);

      const speakerId = String(event.payload.speakerId ?? enc.activeSpeakerId);
      const targetNpc = enc.npcs[speakerId] ?? Object.values(enc.npcs)[0];
      if (targetNpc) {
        targetNpc.interest = clamp(targetNpc.interest + evalOutcome.deltas.interest);
        targetNpc.impatience = clamp(targetNpc.impatience + evalOutcome.deltas.impatience);
        targetNpc.trust = clamp(targetNpc.trust + evalOutcome.deltas.trust);
        targetNpc.skepticism = clamp(targetNpc.skepticism + evalOutcome.deltas.skepticism);
        targetNpc.approval = clamp(targetNpc.approval + evalOutcome.deltas.approval);
        if (evalOutcome.deltas.clarity > 0) {
          targetNpc.clarity = clamp(Math.round((targetNpc.clarity + evalOutcome.deltas.clarity) / 2));
        }
        if (evalOutcome.concernAddressed) {
          targetNpc.concernAddressed = true;
        }
        const m = computeNpcMoodAndAnimation(targetNpc, encounterId, event.at);
        targetNpc.mood = m.mood;
        targetNpc.animation = m.animation;
        targetNpc.lastMoodChangeAt = m.lastMoodChangeAt;
      }

      for (const fk of evalOutcome.corroboratedFactKeys) {
        if (!enc.corroboratedFacts.includes(fk)) {
          enc.corroboratedFacts.push(fk);
        }
      }
      for (const aid of verifiedArtifacts) {
        if (!enc.presentedArtifacts.includes(aid)) {
          enc.presentedArtifacts.push(aid);
        }
      }
      if (enc.interruptCount > 0 && evalOutcome.deltas.interest > 0) {
        enc.recoveredFromInterrupt = true;
      }

      if (evalOutcome.contradictionDetected || evalOutcome.correctionMade) {
        next.claims.push({
          id: `claim_${turnId}`,
          turnId,
          encounterId,
          factKey: 'atlas_coordination',
          excerpt: transcript.slice(0, 180),
          confirmed: evalOutcome.correctionMade,
          contradictionDetected: evalOutcome.contradictionDetected,
          corrected: evalOutcome.correctionMade,
          supportingArtifactId: verifiedArtifacts[0],
          at: event.at,
        });
      }

      enc.turnCount += 1;

      const turnRecord: TurnRecord = {
        turnId,
        encounterId,
        speakerId,
        transcript,
        npcReply,
        selectedArtifactIds: verifiedArtifacts,
        durationMs,
        interrupted: Boolean(event.payload.interrupted),
        decisionBatch: {
          ...decisionBatch,
          appliedRules: evalOutcome.appliedRules,
        },
        appliedDeltas: evalOutcome.deltas,
        at: event.at,
      };
      next.turns.push(turnRecord);

      return { state: next, accepted: true };
    }

    case 'RESOLVE_ENCOUNTER': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'no_active_encounter' };
      }
      const enc = next.encounters[encounterId];
      if (enc.stage === 'passed' || enc.stage === 'retry') {
        return { state: prev, accepted: false, reason: 'already_resolved' };
      }

      const batches = next.turns
        .filter((t) => t.encounterId === encounterId && t.decisionBatch)
        .map((t) => t.decisionBatch!);

      const breakdown = computeEncounterScore(enc, batches);
      enc.scoreBreakdown = breakdown;
      enc.stage = breakdown.rank === 'RETRY' ? 'retry' : 'passed';
      enc.outcomeReason =
        breakdown.rank === 'RETRY'
          ? breakdown.gateReasons.join(' ') || 'Communication score below 60.'
          : `Passed ${BOSSES[encounterId].name} with Rank ${breakdown.rank} (${breakdown.weightedTotal}/100).`;

      if (!enc.bestRank || RANK_ORDER[breakdown.rank] > RANK_ORDER[enc.bestRank]) {
        enc.bestRank = breakdown.rank;
      }

      // Climax animation
      const primary = enc.npcs[enc.activeSpeakerId] ?? Object.values(enc.npcs)[0];
      if (primary) {
        if (encounterId === 'doubtfire') {
          primary.animation = 'gavel';
          primary.mood = breakdown.rank === 'RETRY' ? 'skeptical' : 'impressed';
        } else {
          primary.animation = breakdown.rank === 'RETRY' ? 'frown' : 'smile';
          primary.mood = breakdown.rank === 'RETRY' ? 'bored' : 'impressed';
        }
      }

      return { state: next, accepted: true };
    }

    case 'RETRY_ENCOUNTER': {
      const encounterId = event.encounterId ?? next.currentEncounter;
      if (!encounterId || !next.encounters[encounterId]) {
        return { state: prev, accepted: false, reason: 'unknown_encounter' };
      }
      const prevBest = next.encounters[encounterId].bestRank;
      next.encounters[encounterId] = createInitialEncounter(encounterId, next.mode, true, prevBest);
      next.encounters[encounterId].stage = 'intro';
      next.currentEncounter = encounterId;
      next.currentScene = encounterId as 'deadline' | 'doubtfire' | 'hydra';
      // Remove previous turns for this encounter so retry starts cleanly
      next.turns = next.turns.filter((t) => t.encounterId !== encounterId);
      return { state: next, accepted: true };
    }

    case 'RETURN_TO_LOBBY': {
      next.currentScene = 'lobby';
      next.currentEncounter = null;
      return { state: next, accepted: true };
    }

    case 'RECORD_POST_NERVOUSNESS': {
      const rawScore = event.payload.score;
      if (typeof rawScore !== 'number' || !Number.isFinite(rawScore) || rawScore < 0 || rawScore > 10) {
        return { state: prev, accepted: false, reason: 'invalid_nervousness_score' };
      }
      next.postNervousness = Math.round(rawScore * 10) / 10;
      return { state: next, accepted: true };
    }

    default:
      return { state: prev, accepted: false, reason: 'unhandled_event' };
  }
}
