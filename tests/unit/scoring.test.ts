import { describe, it, expect } from 'vitest';
import {
  clamp,
  computeHydraAllocationApprovals,
  computeRank,
  computeTurnDeltasFromDecisions,
  createInitialEncounter,
  type DecisionBatch,
} from '@final-round/shared';

describe('scoring & confidence policy', () => {
  it('clamps stats to [0, 100] and maps ranks accurately', () => {
    expect(clamp(-20)).toBe(0);
    expect(clamp(140)).toBe(100);
    expect(computeRank(92, true)).toBe('S');
    expect(computeRank(84, true)).toBe('A');
    expect(computeRank(73, true)).toBe('B');
    expect(computeRank(61, true)).toBe('C');
    expect(computeRank(59, true)).toBe('RETRY');
    expect(computeRank(95, false)).toBe('RETRY');
  });

  it('does not penalize low-confidence decisions (< 0.6)', () => {
    const enc = createInitialEncounter('deadline', 'story', true);
    const lowConfBatch: DecisionBatch = {
      turnId: 'low_1',
      source: 'decisions',
      model: 'gemini-decision-1',
      latencyMs: 150,
      appliedRules: [],
      results: [
        { questionId: 'is_relevant', questionType: 'noul', value: false, confidence: 0.55, noulProbability: 0.45, source: 'decisions' },
        { questionId: 'specificity', questionType: 'score', value: 0.5, confidence: 0.5, source: 'decisions' },
      ],
    };
    const res = computeTurnDeltasFromDecisions(enc, lowConfBatch, 15_000, []);
    expect(res.deltas.interest).toBeGreaterThanOrEqual(0);
    expect(res.deltas.skepticism).toBe(0);
  });

  it('computes Hydra diminishing returns approvals correctly', () => {
    const balanced = computeHydraAllocationApprovals({ efficiency: 35, growth: 35, resilience: 30 });
    expect(balanced.valid).toBe(true);
    expect(balanced.marcus_margin).toBeGreaterThanOrEqual(55);
    expect(balanced.vivian_vision).toBeGreaterThanOrEqual(55);
    expect(balanced.edward_stability).toBeGreaterThanOrEqual(55);

    const invalid = computeHydraAllocationApprovals({ efficiency: 40, growth: 40, resilience: 10 });
    expect(invalid.valid).toBe(false);
  });
});
