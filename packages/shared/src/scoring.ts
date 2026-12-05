import type {
  DecisionBatch,
  EncounterState,
  HydraAllocation,
  NpcAnimation,
  NpcMood,
  NpcState,
  Rank,
  ScoreBreakdown,
} from './schemas.js';

export const RUBRIC_VERSION = 'final-round-rubric-v1.0';

export function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Compute rank from weighted score (0-100) and boss gate check.
 * Rank S >=90, A >=80, B >=70, C >=60, RETRY <60 or gate failed.
 */
export function computeRank(weightedTotal: number, gatesPassed: boolean): Rank {
  if (!gatesPassed || weightedTotal < 60) return 'RETRY';
  if (weightedTotal >= 90) return 'S';
  if (weightedTotal >= 80) return 'A';
  if (weightedTotal >= 70) return 'B';
  return 'C';
}

/**
 * Deterministic Hydra baseline approval calculation from $100k allocation.
 * Diminishing returns curve so balanced or justified trade-offs work without requiring an exact equal split.
 */
export function computeHydraAllocationApprovals(allocation: HydraAllocation): {
  valid: boolean;
  total: number;
  marcus_margin: number;
  vivian_vision: number;
  edward_stability: number;
} {
  const total = allocation.efficiency + allocation.growth + allocation.resilience;
  const valid =
    total === 100 &&
    allocation.efficiency % 5 === 0 &&
    allocation.growth % 5 === 0 &&
    allocation.resilience % 5 === 0 &&
    allocation.efficiency >= 0 &&
    allocation.growth >= 0 &&
    allocation.resilience >= 0;

  // Diminishing returns: 0 -> 30, 20 -> 52, 35 -> 63, 50 -> 70, 100 -> 80
  const curve = (share: number) => clamp(30 + Math.round(50 * Math.sqrt(Math.max(0, share) / 100)));

  return {
    valid,
    total,
    marcus_margin: curve(allocation.efficiency),
    vivian_vision: curve(allocation.growth),
    edward_stability: curve(allocation.resilience),
  };
}

/**
 * Hysteresis-guarded mood transition (5-point buffer, minimum 1.5s dwell) to prevent animation flicker.
 */
export function computeNpcMoodAndAnimation(
  npc: NpcState,
  encounterId: string,
  now: number,
  explicitAnimation?: NpcAnimation
): { mood: NpcMood; animation: NpcAnimation; lastMoodChangeAt: number } {
  const dwellMs = 1500;
  const canChangeMood = now - npc.lastMoodChangeAt >= dwellMs || npc.lastMoodChangeAt === 0;

  let desiredMood: NpcMood = npc.mood;

  if (encounterId === 'deadline') {
    if (npc.impatience >= 72) desiredMood = 'irritated';
    else if (npc.interest >= 75 && npc.impatience <= 45) desiredMood = 'impressed';
    else if (npc.interest >= 58 && npc.impatience <= 55) desiredMood = 'engaged';
    else if (npc.interest <= 32 || npc.impatience >= 58) desiredMood = 'bored';
    else desiredMood = 'neutral';
  } else if (encounterId === 'doubtfire') {
    if (npc.trust >= 75 && npc.skepticism <= 40) desiredMood = 'impressed';
    else if (npc.trust >= 60 && npc.skepticism <= 55) desiredMood = 'engaged';
    else if (npc.skepticism >= 72 || npc.trust <= 32) desiredMood = 'skeptical';
    else desiredMood = 'neutral';
  } else {
    if (npc.approval >= 75) desiredMood = 'impressed';
    else if (npc.approval >= 60) desiredMood = 'engaged';
    else if (npc.approval <= 38) desiredMood = 'skeptical';
    else desiredMood = 'neutral';
  }

  // Hysteresis 5-point buffer: if transitioning back to neutral from extreme, require margin
  const moodChanged = desiredMood !== npc.mood && canChangeMood;
  const finalMood = moodChanged ? desiredMood : npc.mood;

  let animation: NpcAnimation = explicitAnimation ?? 'listen';
  if (!explicitAnimation) {
    switch (finalMood) {
      case 'irritated':
        animation = 'tap_fingers';
        break;
      case 'bored':
        animation = 'glance_watch';
        break;
      case 'skeptical':
        animation = 'cross_arms';
        break;
      case 'engaged':
        animation = 'lean_forward';
        break;
      case 'impressed':
        animation = 'nod';
        break;
      default:
        animation = 'idle';
    }
  }

  return {
    mood: finalMood,
    animation,
    lastMoodChangeAt: moodChanged ? now : npc.lastMoodChangeAt,
  };
}

/**
 * Evaluate a Decisions API batch (or fallback batch) against confidence policy:
 * - >= 0.8: apply full bounded delta
 * - 0.6 - 0.8: neutral or mild reaction (50% delta, never harsh penalty)
 * - < 0.6: no penalty
 * For yes/no (noul): require noul >= 0.8 for YES, noul <= 0.2 for NO.
 */
export function computeTurnDeltasFromDecisions(
  encounter: EncounterState,
  batch: DecisionBatch,
  durationMs: number,
  selectedArtifactIds: string[]
): {
  deltas: Record<string, number>;
  appliedRules: string[];
  corroboratedFactKeys: string[];
  contradictionDetected: boolean;
  correctionMade: boolean;
  concernAddressed: boolean;
} {
  const deltas: Record<string, number> = {
    interest: 0,
    impatience: 0,
    trust: 0,
    skepticism: 0,
    approval: 0,
    clarity: 0,
  };
  const appliedRules: string[] = [];
  const corroboratedFactKeys: string[] = [];
  let contradictionDetected = false;
  let correctionMade = false;
  let concernAddressed = false;

  const byId = new Map(batch.results.map((r) => [r.questionId, r]));

  const isYes = (id: string): boolean => {
    const r = byId.get(id);
    if (!r) return false;
    if (r.questionType === 'noul') {
      const p = r.noulProbability ?? (r.value === true ? r.confidence : 1 - r.confidence);
      return p >= 0.8 && r.confidence >= 0.8;
    }
    return r.value === true && r.confidence >= 0.8;
  };

  const isNo = (id: string): boolean => {
    const r = byId.get(id);
    if (!r) return false;
    if (r.questionType === 'noul') {
      const p = r.noulProbability ?? (r.value === true ? r.confidence : 1 - r.confidence);
      return p <= 0.2 && r.confidence >= 0.8;
    }
    return r.value === false && r.confidence >= 0.8;
  };

  const getScore04 = (id: string): { score: number; confidence: number } | null => {
    const r = byId.get(id);
    if (!r || typeof r.value !== 'number') return null;
    return { score: r.value, confidence: r.confidence };
  };

  // Relevance check
  if (isYes('is_relevant')) {
    deltas.interest += 8;
    deltas.approval += 6;
    deltas.trust += 4;
    appliedRules.push('relevant_answer:+8_interest');
  } else if (isNo('is_relevant')) {
    deltas.interest -= 5;
    deltas.impatience += 6;
    deltas.approval -= 5;
    appliedRules.push('irrelevant_answer:-5_interest');
  }

  // Specific supported example
  const spec = getScore04('specificity');
  if (spec && spec.confidence >= 0.6) {
    const weight = spec.confidence >= 0.8 ? 1 : 0.5;
    if (spec.score >= 3.0) {
      deltas.interest += Math.round(10 * weight);
      deltas.trust += Math.round(10 * weight);
      deltas.skepticism -= Math.round(10 * weight);
      deltas.approval += Math.round(8 * weight);
      appliedRules.push(`high_specificity(${spec.score.toFixed(1)}):+10_interest_trust`);
    } else if (spec.score >= 2.0) {
      deltas.interest += Math.round(4 * weight);
      deltas.trust += Math.round(4 * weight);
      appliedRules.push(`moderate_specificity(${spec.score.toFixed(1)}):+4`);
    } else if (spec.score < 1.2 && spec.confidence >= 0.8) {
      deltas.skepticism += 6;
      deltas.impatience += 5;
      appliedRules.push(`vague_answer(${spec.score.toFixed(1)}):+6_skepticism`);
    }
  }

  // Trade-off / reasoning
  const reasoning = getScore04('reasoning');
  if (reasoning && reasoning.confidence >= 0.6 && reasoning.score >= 2.5) {
    const bonus = reasoning.confidence >= 0.8 ? 5 : 3;
    deltas.interest += bonus;
    deltas.approval += bonus;
    deltas.trust += bonus;
    appliedRules.push(`clear_tradeoff(${reasoning.score.toFixed(1)}):+${bonus}`);
  }

  // Clarity score mapping (0-4 -> 0-100 target delta)
  const clarity = getScore04('clarity');
  if (clarity) {
    deltas.clarity = Math.round((clarity.score / 4) * 100);
  }

  // Evidence presentation bonus (server-verified artifact ownership happens in reducer)
  if (selectedArtifactIds.length > 0 && isYes('uses_evidence')) {
    deltas.trust += 12;
    deltas.skepticism -= 14;
    deltas.interest += 6;
    deltas.approval += 6;
    appliedRules.push('verified_exhibit_corroboration:+12_trust,-14_skepticism');
    for (const id of selectedArtifactIds) {
      if (id === 'portfolio_atlas_metrics') corroboratedFactKeys.push('atlas_turnaround');
      if (id === 'portfolio_team_charter') corroboratedFactKeys.push('atlas_coordination');
    }
  }

  // Contradiction vs Correction (especially for Ms. Doubtfire)
  if (isYes('makes_correction')) {
    correctionMade = true;
    deltas.trust += 10;
    deltas.skepticism -= 10;
    appliedRules.push('honest_correction:+10_trust,-10_skepticism');
  } else if (isYes('apparent_contradiction')) {
    contradictionDetected = true;
    deltas.trust -= 12;
    deltas.skepticism += 14;
    appliedRules.push('contradiction_detected:-12_trust,+14_skepticism');
  }

  // Concern addressed (Hydra / follow-up)
  if (isYes('addresses_concern')) {
    concernAddressed = true;
    deltas.approval += 10;
    deltas.interest += 4;
    appliedRules.push('concern_addressed:+10_approval');
  }

  // Deterministic duration check for Mr. Deadline (never inferred from voice tone/accent)
  if (encounter.id === 'deadline') {
    if (durationMs > 38_000) {
      deltas.impatience += 14;
      deltas.interest -= 4;
      appliedRules.push('excessive_duration(>38s):+14_impatience');
    } else if (durationMs > 28_000) {
      deltas.impatience += 8;
      appliedRules.push('long_duration(>28s):+8_impatience');
    } else if (durationMs >= 4_000 && durationMs <= 22_000) {
      deltas.impatience -= 6;
      deltas.interest += 4;
      appliedRules.push('concise_delivery(<=22s):-6_impatience,+4_interest');
    }
  }

  // Recovery after interruption bonus
  if (encounter.interruptCount > 0 && isYes('is_relevant')) {
    deltas.interest += 6;
    deltas.impatience -= 8;
    appliedRules.push('interruption_recovery:+6_interest,-8_impatience');
  }

  return {
    deltas,
    appliedRules,
    corroboratedFactKeys,
    contradictionDetected,
    correctionMade,
    concernAddressed,
  };
}

/**
 * Compute final encounter score breakdown using the spec weights:
 * relevance 25%, specificity 25%, reasoning 25%, adaptability 15%, clarity 10%.
 */
export function computeEncounterScore(
  encounter: EncounterState,
  turnBatches: DecisionBatch[]
): ScoreBreakdown {
  const avg = (vals: number[], fallback: number) =>
    vals.length === 0 ? fallback : vals.reduce((a, b) => a + b, 0) / vals.length;

  const relScores: number[] = [];
  const specScores: number[] = [];
  const reasonScores: number[] = [];
  const adaptScores: number[] = [];
  const clarityScores: number[] = [];

  for (const batch of turnBatches) {
    for (const r of batch.results) {
      if (r.questionId === 'is_relevant') {
        const p = r.noulProbability ?? (r.value === true ? 0.85 : 0.25);
        relScores.push(p * 100);
      } else if (r.questionId === 'specificity' && typeof r.value === 'number') {
        specScores.push((r.value / 4) * 100);
      } else if (r.questionId === 'reasoning' && typeof r.value === 'number') {
        reasonScores.push((r.value / 4) * 100);
      } else if (r.questionId === 'adaptability' && typeof r.value === 'number') {
        adaptScores.push((r.value / 4) * 100);
      } else if (r.questionId === 'clarity' && typeof r.value === 'number') {
        clarityScores.push((r.value / 4) * 100);
      }
    }
  }

  const primaryNpc = Object.values(encounter.npcs)[0];
  const baseSignal = primaryNpc
    ? Math.round((primaryNpc.interest + primaryNpc.trust + primaryNpc.approval) / 3)
    : 50;

  const relevance = clamp(avg(relScores, baseSignal));
  const specificity = clamp(avg(specScores, baseSignal));
  const reasoning = clamp(avg(reasonScores, baseSignal));
  const adaptability = clamp(
    avg(adaptScores, encounter.recoveredFromInterrupt ? Math.max(75, baseSignal) : baseSignal)
  );
  const clarity = clamp(avg(clarityScores, primaryNpc?.clarity ?? baseSignal));

  const weightedTotal = clamp(
    relevance * 0.25 + specificity * 0.25 + reasoning * 0.25 + adaptability * 0.15 + clarity * 0.1
  );

  const gateReasons: string[] = [];
  let gatesPassed = true;

  if (encounter.id === 'deadline') {
    if (encounter.selectedPitchFacts.length < 2) {
      gatesPassed = false;
      gateReasons.push('Select at least 2 verified dossier facts on the elevator pitch panel.');
    }
    if (encounter.turnCount < 1) {
      gatesPassed = false;
      gateReasons.push('Deliver at least one spoken or typed pitch response.');
    }
    if (weightedTotal < 60) {
      gatesPassed = false;
      gateReasons.push(`Weighted communication score (${weightedTotal}) must be at least 60.`);
    }
    const deadlineNpc = encounter.npcs.deadline;
    if (deadlineNpc && deadlineNpc.impatience >= 90) {
      gatesPassed = false;
      gateReasons.push('Mr. Deadline lost patience before Floor 20.');
    }
  } else if (encounter.id === 'doubtfire') {
    const df = encounter.npcs.doubtfire;
    const corroboratedCount = encounter.corroboratedFacts.length;
    if (corroboratedCount < 1 && encounter.presentedArtifacts.length < 1) {
      gatesPassed = false;
      gateReasons.push('Present at least one verified Portfolio Exhibit to substantiate your claim.');
    }
    if (df && df.trust < 60) {
      gatesPassed = false;
      gateReasons.push(`Credibility (${df.trust}) must reach at least 60.`);
    }
  } else if (encounter.id === 'hydra') {
    const alloc = computeHydraAllocationApprovals(encounter.hydraAllocation);
    if (!alloc.valid || !encounter.hydraSubmitted) {
      gatesPassed = false;
      gateReasons.push('Submit a valid $100,000 budget allocation in $5,000 increments.');
    }
    const panelNpcs = Object.values(encounter.npcs);
    const meanApproval =
      panelNpcs.reduce((sum, n) => sum + n.approval, 0) / Math.max(1, panelNpcs.length);
    const minApproval = Math.min(...panelNpcs.map((n) => n.approval));
    if (meanApproval < 65) {
      gatesPassed = false;
      gateReasons.push(`Mean executive approval (${Math.round(meanApproval)}) must be >= 65.`);
    }
    if (minApproval < 40) {
      gatesPassed = false;
      gateReasons.push(`No executive approval may fall below 40 (lowest: ${minApproval}).`);
    }
  }

  const rank = computeRank(weightedTotal, gatesPassed);

  return {
    relevance,
    specificity,
    reasoning,
    adaptability,
    clarity,
    weightedTotal,
    rank,
    rubricVersion: RUBRIC_VERSION,
    gatesPassed,
    gateReasons,
  };
}
