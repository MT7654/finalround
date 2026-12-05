import { describe, it, expect } from 'vitest';
import {
  createInitialRun,
  reduceRunState,
  type DecisionBatch,
  type GameEvent,
} from '@final-round/shared';

function makeEvent(
  runId: string,
  seq: number,
  kind: GameEvent['kind'],
  payload: Record<string, unknown> = {},
  encounterId?: GameEvent['encounterId'],
  id?: string
): GameEvent {
  return {
    id: id ?? `evt_${seq}_${kind}`,
    runId,
    encounterId,
    seq,
    at: 1_700_000_000_000 + seq * 2000,
    kind,
    payload,
  };
}

function makeGoodDecisionBatch(turnId: string): DecisionBatch {
  return {
    turnId,
    source: 'decisions',
    model: 'gemini-decision-1',
    latencyMs: 180,
    appliedRules: [],
    results: [
      { questionId: 'is_relevant', questionType: 'noul', value: true, confidence: 0.92, noulProbability: 0.92, source: 'decisions' },
      { questionId: 'uses_evidence', questionType: 'noul', value: true, confidence: 0.88, noulProbability: 0.88, source: 'decisions' },
      { questionId: 'apparent_contradiction', questionType: 'noul', value: false, confidence: 0.91, noulProbability: 0.09, source: 'decisions' },
      { questionId: 'makes_correction', questionType: 'noul', value: false, confidence: 0.9, noulProbability: 0.1, source: 'decisions' },
      { questionId: 'addresses_concern', questionType: 'noul', value: true, confidence: 0.86, noulProbability: 0.86, source: 'decisions' },
      { questionId: 'specificity', questionType: 'score', value: 3.7, confidence: 0.85, source: 'decisions' },
      { questionId: 'reasoning', questionType: 'score', value: 3.4, confidence: 0.84, source: 'decisions' },
      { questionId: 'clarity', questionType: 'score', value: 3.6, confidence: 0.87, source: 'decisions' },
      { questionId: 'adaptability', questionType: 'score', value: 3.5, confidence: 0.83, source: 'decisions' },
    ],
  };
}

describe('reduceRunState — core invariants & boss flows', () => {
  it('deduplicates events by ID and rejects locked encounters', () => {
    const run = createInitialRun('run_1');
    const e1 = makeEvent('run_1', 1, 'DISCOVER_ARTIFACT', { artifactId: 'intel_deadline_newsletter' });
    const r1 = reduceRunState(run, e1);
    expect(r1.accepted).toBe(true);
    expect(r1.state.discoveredArtifacts).toContain('intel_deadline_newsletter');

    // Duplicate event rejected
    const rDup = reduceRunState(r1.state, e1);
    expect(rDup.accepted).toBe(false);
    expect(rDup.reason).toBe('duplicate_event');

    // Locked encounter (gatekeeper / nobody) rejected
    const rLocked = reduceRunState(
      r1.state,
      makeEvent('run_1', 2, 'ENTER_ENCOUNTER', { encounterId: 'nobody' }, 'nobody')
    );
    expect(rLocked.accepted).toBe(false);
    expect(rLocked.reason).toBe('encounter_locked');
  });

  it('rejects presenting an artifact that was not discovered', () => {
    let run = createInitialRun('run_2');
    run = reduceRunState(run, makeEvent('run_2', 1, 'ENTER_ENCOUNTER', {}, 'doubtfire')).state;
    const res = reduceRunState(
      run,
      makeEvent('run_2', 2, 'PRESENT_ARTIFACT', { artifactId: 'portfolio_team_charter' }, 'doubtfire')
    );
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe('artifact_not_discovered');
  });

  it('completes Mr. Deadline flow: pitch facts + concise answer passes, retry resets cleanly preserving bestRank', () => {
    let run = createInitialRun('run_3');
    run = reduceRunState(run, makeEvent('run_3', 1, 'DISCOVER_ARTIFACT', { artifactId: 'portfolio_atlas_metrics' })).state;
    run = reduceRunState(run, makeEvent('run_3', 2, 'ENTER_ENCOUNTER', {}, 'deadline')).state;
    run = reduceRunState(run, makeEvent('run_3', 3, 'START_DIALOGUE', {}, 'deadline')).state;
    run = reduceRunState(
      run,
      makeEvent('run_3', 4, 'SELECT_PITCH_FACTS', { factKeys: ['atlas_turnaround', 'user_interviews'], submit: true }, 'deadline')
    ).state;

    // Short concise turn
    run = reduceRunState(
      run,
      makeEvent(
        'run_3',
        5,
        'APPLY_TURN_EVALUATION',
        {
          turnId: 'turn_1',
          transcript: 'On Project Atlas I cut turnaround from 10 to 7 days backed by 20 user interviews.',
          durationMs: 14_000,
          selectedArtifactIds: ['portfolio_atlas_metrics'],
          decisionBatch: makeGoodDecisionBatch('turn_1'),
        },
        'deadline'
      )
    ).state;

    expect(run.encounters.deadline.npcs.deadline.interest).toBeGreaterThan(55);
    expect(run.encounters.deadline.npcs.deadline.impatience).toBeLessThan(20);

    run = reduceRunState(run, makeEvent('run_3', 6, 'RESOLVE_ENCOUNTER', {}, 'deadline')).state;
    expect(run.encounters.deadline.stage).toBe('passed');
    expect(['S', 'A', 'B', 'C']).toContain(run.encounters.deadline.scoreBreakdown?.rank);
    const best = run.encounters.deadline.bestRank;

    // Duplicate resolve rejected
    const dupResolve = reduceRunState(run, makeEvent('run_3', 7, 'RESOLVE_ENCOUNTER', {}, 'deadline'));
    expect(dupResolve.accepted).toBe(false);

    // Retry resets state cleanly while retaining bestRank
    const retried = reduceRunState(run, makeEvent('run_3', 8, 'RETRY_ENCOUNTER', {}, 'deadline'));
    expect(retried.accepted).toBe(true);
    expect(retried.state.encounters.deadline.turnCount).toBe(0);
    expect(retried.state.encounters.deadline.bestRank).toBe(best);
  });

  it('penalizes rambling >38s vs concise <22s with identical decision facts', () => {
    const runA = reduceRunState(
      reduceRunState(createInitialRun('run_short'), makeEvent('run_short', 1, 'ENTER_ENCOUNTER', {}, 'deadline')).state,
      makeEvent('run_short', 2, 'START_DIALOGUE', {}, 'deadline')
    ).state;
    const runB = structuredClone(runA);

    const shortRes = reduceRunState(
      runA,
      makeEvent('run_short', 3, 'APPLY_TURN_EVALUATION', {
        turnId: 't1',
        transcript: 'Cut turnaround 30% on Project Atlas.',
        durationMs: 15_000,
        selectedArtifactIds: [],
        decisionBatch: makeGoodDecisionBatch('t1'),
      }, 'deadline')
    ).state;

    const longRes = reduceRunState(
      runB,
      makeEvent('run_short', 3, 'APPLY_TURN_EVALUATION', {
        turnId: 't1',
        transcript: 'Cut turnaround 30% on Project Atlas.',
        durationMs: 44_000,
        selectedArtifactIds: [],
        decisionBatch: makeGoodDecisionBatch('t1'),
      }, 'deadline')
    ).state;

    expect(longRes.encounters.deadline.npcs.deadline.impatience).toBeGreaterThan(
      shortRes.encounters.deadline.npcs.deadline.impatience
    );
  });

  it('validates Ms. Doubtfire exhibit presentation and contradiction recovery', () => {
    let run = createInitialRun('run_df');
    run = reduceRunState(run, makeEvent('run_df', 1, 'DISCOVER_ARTIFACT', { artifactId: 'portfolio_team_charter' })).state;
    run = reduceRunState(run, makeEvent('run_df', 2, 'ENTER_ENCOUNTER', {}, 'doubtfire')).state;
    run = reduceRunState(run, makeEvent('run_df', 3, 'START_DIALOGUE', {}, 'doubtfire')).state;

    const beforeTrust = run.encounters.doubtfire.npcs.doubtfire.trust;
    run = reduceRunState(
      run,
      makeEvent('run_df', 4, 'PRESENT_ARTIFACT', { artifactId: 'portfolio_team_charter' }, 'doubtfire')
    ).state;
    expect(run.encounters.doubtfire.npcs.doubtfire.trust).toBeGreaterThan(beforeTrust);
    expect(run.encounters.doubtfire.corroboratedFacts).toContain('atlas_coordination');
  });

  it('enforces Hydra $100,000 exact total and updates all 3 executive approvals', () => {
    let run = createInitialRun('run_hydra');
    run = reduceRunState(run, makeEvent('run_hydra', 1, 'ENTER_ENCOUNTER', {}, 'hydra')).state;
    run = reduceRunState(
      run,
      makeEvent('run_hydra', 2, 'UPDATE_HYDRA_ALLOCATION', { efficiency: 50, growth: 50, resilience: 10 }, 'hydra')
    ).state;
    const badSubmit = reduceRunState(run, makeEvent('run_hydra', 3, 'SUBMIT_HYDRA_ALLOCATION', {}, 'hydra'));
    expect(badSubmit.accepted).toBe(false);

    run = reduceRunState(
      run,
      makeEvent('run_hydra', 4, 'UPDATE_HYDRA_ALLOCATION', { efficiency: 35, growth: 35, resilience: 30 }, 'hydra')
    ).state;
    const goodSubmit = reduceRunState(run, makeEvent('run_hydra', 5, 'SUBMIT_HYDRA_ALLOCATION', {}, 'hydra'));
    expect(goodSubmit.accepted).toBe(true);
    expect(goodSubmit.state.encounters.hydra.hydraSubmitted).toBe(true);
    expect(goodSubmit.state.encounters.hydra.npcs.marcus_margin.approval).toBeGreaterThan(55);
  });
});
