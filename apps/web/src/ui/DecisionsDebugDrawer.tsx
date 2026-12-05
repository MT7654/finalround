import React from 'react';
import { Activity, Cpu, X } from 'lucide-react';
import { useGameStore } from '../game/store';

export const DecisionsDebugDrawer: React.FC = () => {
  const { runState, debugDrawerOpen, setDebugDrawerOpen } = useGameStore();

  if (!debugDrawerOpen || !runState) return null;

  const turnsWithDecisions = [...runState.turns]
    .filter((t) => Boolean(t.decisionBatch))
    .reverse();

  return (
    <aside
      className="debug-drawer"
      role="dialog"
      aria-label="Gemini Decisions Telemetry Drawer"
    >
      <div className="modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Activity size={18} color="var(--teal-bright)" />
          <div>
            <div className="eyebrow">DECISIONS API TELEMETRY // [T]</div>
            <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>
              Calibrated Evaluation Trace
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label="Close telemetry drawer"
          onClick={() => setDebugDrawerOpen(false)}
        >
          <X size={18} />
        </button>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        {turnsWithDecisions.length === 0 ? (
          <div
            style={{
              padding: '1.2rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px dashed var(--border-strong)',
              color: 'var(--text-muted)',
              fontSize: '0.82rem',
              textAlign: 'center',
            }}
          >
            No turns evaluated yet. Deliver a spoken or typed response inside an encounter to
            inspect live <span className="mono">gemini-decision-1</span> probabilities, scores, and
            reducer rules.
          </div>
        ) : (
          turnsWithDecisions.map((turn, idx) => {
            const batch = turn.decisionBatch!;
            return (
              <div
                key={turn.turnId}
                style={{
                  padding: '0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-hairline)',
                  background: 'var(--bg-obsidian)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                  <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--amber)' }}>
                    TURN #{turnsWithDecisions.length - idx} · {turn.encounterId.toUpperCase()}
                  </span>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <span
                      className={`pill ${
                        batch.source === 'decisions' ? 'pill-emerald' : 'pill-amber'
                      }`}
                    >
                      <Cpu size={10} /> {batch.source}
                    </span>
                    <span className="pill">{batch.latencyMs}ms</span>
                  </div>
                </div>

                <div
                  style={{
                    fontSize: '0.76rem',
                    color: 'var(--text-secondary)',
                    fontStyle: 'italic',
                    borderLeft: '2px solid var(--border-strong)',
                    paddingLeft: '0.55rem',
                  }}
                >
                  “{turn.transcript.slice(0, 140)}
                  {turn.transcript.length > 140 ? '…' : ''}”
                </div>

                <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  MODEL: {batch.model}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {batch.results.map((r) => (
                    <div
                      key={r.questionId}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr auto auto',
                        alignItems: 'center',
                        gap: '0.5rem',
                        padding: '0.35rem 0.5rem',
                        borderRadius: 'var(--radius-xs)',
                        background: 'rgba(21, 30, 43, 0.72)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.7rem',
                      }}
                    >
                      <span style={{ color: 'var(--text-primary)' }}>{r.questionId}</span>
                      <span style={{ color: 'var(--teal-bright)', fontWeight: 700 }}>
                        {r.questionType === 'noul'
                          ? `${String(r.value).toUpperCase()} (p=${(
                              r.noulProbability ?? r.confidence
                            ).toFixed(2)})`
                          : typeof r.value === 'number'
                            ? `${r.value.toFixed(2)} / 4`
                            : String(r.value)}
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        conf {Math.round(r.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>

                {batch.appliedRules.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.15rem' }}>
                    {batch.appliedRules.map((rule) => (
                      <span key={rule} className="pill pill-teal" style={{ fontSize: '0.64rem' }}>
                        {rule}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
