import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Briefcase,
  CheckCircle2,
  HeartHandshake,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { BOSSES } from '@final-round/shared';
import { useGameStore } from '../game/store';

export const ResultScreen: React.FC = () => {
  const {
    runState,
    careerProfile,
    preNervousness,
    postNervousness,
    recordPostNervousness,
    reviewJob,
    reviewLoading,
    retryEncounter,
    returnToLobby,
    triggerManagedAgentReview,
    setCareerSetupOpen,
    clearRunData,
  } = useGameStore();

  const [postSliderVal, setPostSliderVal] = useState<number>(
    postNervousness ?? Math.max(0, (preNervousness ?? 5) - 2)
  );
  const [postSubmitted, setPostSubmitted] = useState(postNervousness !== null);

  if (!runState || !runState.currentEncounter) return null;
  const enc = runState.encounters[runState.currentEncounter];
  if (!enc || (enc.stage !== 'passed' && enc.stage !== 'retry')) return null;

  const boss = BOSSES[enc.id];
  const score = enc.scoreBreakdown;
  const feedback = enc.feedback ?? reviewJob?.report;
  const rank = score?.rank ?? (enc.stage === 'passed' ? 'B' : 'RETRY');
  const isCareerMode = runState.campaignType === 'career';
  const activeProfile = runState.careerProfile ?? careerProfile;
  const preVal = runState.preNervousness ?? preNervousness;
  const effectivePost = postNervousness ?? runState.postNervousness ?? null;
  const nervousnessDelta =
    preVal !== null && preVal !== undefined && effectivePost !== null
      ? effectivePost - preVal
      : null;

  const rubricRows = score
    ? [
        { label: 'Relevance (25%)', value: score.relevance },
        { label: 'Specificity (25%)', value: score.specificity },
        { label: 'Reasoning & Trade-offs (25%)', value: score.reasoning },
        { label: 'Adaptability (15%)', value: score.adaptability },
        { label: 'Clarity (10%)', value: score.clarity },
      ]
    : [];

  const handleSavePostNervousness = async () => {
    setPostSubmitted(true);
    await recordPostNervousness(postSliderVal);
  };

  const handleNewRole = async () => {
    await returnToLobby();
    setCareerSetupOpen(true);
  };

  return (
    <div
      className="modal-backdrop p5-result-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-title"
    >
      <div className="modal-window p5-modal" style={{ width: 'min(920px, 100%)' }}>
        <div className="modal-header p5-modal-header" style={{ padding: '1.15rem 1.4rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            <div className={`p5-rank-hero rank-${rank}`}>
              <span
                className="mono"
                style={{ fontSize: '0.58rem', letterSpacing: '0.16em', color: '#fff' }}
              >
                {rank === 'RETRY' ? 'REHEARSE' : 'RANK UP'}
              </span>
              <span className="p5-rank-hero-letter">{rank}</span>
            </div>

            <div>
              <div className="eyebrow" style={{ color: '#ff3b3f' }}>
                FLOOR {boss.floor} // {boss.name.toUpperCase()} —{' '}
                {enc.stage === 'passed' ? 'ROUND CLEARED' : 'TRY AGAIN — ZERO PENALTY'}
              </div>
              <h2 id="result-title" style={{ margin: '0.2rem 0 0', fontSize: '1.35rem' }}>
                {score ? `Communication Score: ${score.weightedTotal} / 100` : 'Round Complete'}
              </h2>
              {isCareerMode && activeProfile && (
                <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--p5-yellow)', marginTop: '0.18rem' }}>
                  TARGET ROLE: {activeProfile.roleTitle}
                  {activeProfile.companyName ? ` · ${activeProfile.companyName}` : ''}
                </div>
              )}
              {enc.outcomeReason && (
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  {enc.outcomeReason}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* 5-Dimension Rubric */}
          {score && (
            <div
              style={{
                padding: '0.95rem 1.05rem',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--border-hairline)',
                background: 'var(--bg-surface)',
              }}
            >
              <div className="eyebrow" style={{ marginBottom: '0.65rem' }}>
                5-DIMENSION RUBRIC BREAKDOWN ({score.rubricVersion})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {rubricRows.map((row) => (
                  <div
                    key={row.label}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '190px 1fr 44px',
                      alignItems: 'center',
                      gap: '0.7rem',
                      fontSize: '0.8rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{row.label}</span>
                    <div className="meter-bar" style={{ height: '8px' }}>
                      <div
                        className={`meter-fill ${
                          row.value >= 75 ? 'emerald' : row.value >= 60 ? 'teal' : 'amber'
                        }`}
                        style={{ width: `${row.value}%` }}
                      />
                    </div>
                    <span className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              {score.gateReasons.length > 0 && (
                <div
                  style={{
                    marginTop: '0.8rem',
                    padding: '0.65rem 0.8rem',
                    background: 'var(--crimson-soft)',
                    borderLeft: '3px solid var(--p5-red)',
                    fontSize: '0.8rem',
                    color: '#fecaca',
                  }}
                >
                  <div style={{ fontWeight: 700, marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <AlertCircle size={14} /> Boss Gate Checks
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
                    {score.gateReasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Optional Post-Interview Nervousness Check-In (Skippable) */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--border-teal)',
              background: 'rgba(13, 59, 70, 0.2)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84rem', fontWeight: 700 }}>
                <HeartHandshake size={16} color="#5eead4" />
                <span>Optional Confidence Check-In — How nervous do you feel now? (0–10)</span>
              </div>
              {nervousnessDelta !== null && (
                <span className={`pill ${nervousnessDelta <= 0 ? 'pill-emerald' : 'pill-amber'}`}>
                  {nervousnessDelta < 0
                    ? `${Math.abs(nervousnessDelta)} PTS CALMER VS PRE-ROUND`
                    : nervousnessDelta === 0
                      ? 'STEADY VS PRE-ROUND'
                      : `+${nervousnessDelta} VS PRE-ROUND`}
                </span>
              )}
            </div>

            {!postSubmitted ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={postSliderVal}
                  onChange={(e) => setPostSliderVal(Number(e.target.value))}
                  style={{ flex: 1, minWidth: '160px', accentColor: '#2dd4bf' }}
                  aria-label="Post-interview nervousness level from 0 to 10"
                />
                <span className="mono" style={{ fontWeight: 700, color: '#5eead4' }}>
                  {postSliderVal} / 10
                </span>
                <button
                  type="button"
                  className="btn btn-teal btn-sm"
                  onClick={() => void handleSavePostNervousness()}
                >
                  Log Check-In
                </button>
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: '#ccfbf1', marginTop: '0.4rem' }}>
                Logged post-round nervousness: <strong className="mono">{effectivePost ?? postSliderVal}/10</strong>
                {preVal !== null && preVal !== undefined ? ` (pre-round: ${preVal}/10)` : ''}. Private — never affects your score.
              </div>
            )}
          </div>

          {/* Structured Feedback (Interactions API / Fallback) */}
          {feedback && (
            <div
              style={{
                padding: '0.95rem 1.05rem',
                borderRadius: 'var(--radius-xs)',
                border: '1px solid var(--border-teal)',
                background: 'rgba(13, 59, 70, 0.22)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <div className="eyebrow" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Sparkles size={13} /> INTERVIEW DEBRIEF
                </div>
                <span className="pill pill-teal">
                  {feedback.source} · {feedback.model}
                </span>
              </div>
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.88rem', lineHeight: 1.5 }}>
                {feedback.summary}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem' }}>
                <div>
                  <div className="label-muted" style={{ color: 'var(--emerald)', marginBottom: '0.35rem' }}>
                    STRENGTHS
                  </div>
                  {feedback.strengths.map((s, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: '0.8rem',
                        marginBottom: '0.45rem',
                        paddingLeft: '0.55rem',
                        borderLeft: '2px solid var(--emerald)',
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>“{s.quoteOrAction}”</div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{s.reason}</div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="label-muted" style={{ color: 'var(--brass-bright)', marginBottom: '0.35rem' }}>
                    NEXT IMPROVEMENTS
                  </div>
                  {feedback.improvements.map((imp, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: '0.8rem',
                        marginBottom: '0.45rem',
                        paddingLeft: '0.55rem',
                        borderLeft: '2px solid var(--brass)',
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>{imp.quoteOrAction}</div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{imp.practice}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Gemini Managed Agent ("Career Coach") Async Review Card */}
          <div
            style={{
              padding: '0.95rem 1.05rem',
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--border-amber)',
              background: 'rgba(17, 20, 26, 0.88)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Bot size={17} color="var(--brass)" />
                <div>
                  <div className="eyebrow">GEMINI MANAGED AGENT — CAREER COACH</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Async deep-dive coaching powered by Interactions / Managed Agent API
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                {reviewJob ? (
                  <span
                    className={`pill ${
                      reviewJob.status === 'completed'
                        ? 'pill-emerald'
                        : reviewJob.status === 'failed'
                          ? 'pill-crimson'
                          : 'pill-amber'
                    }`}
                  >
                    {reviewJob.status === 'pending' || reviewJob.status === 'running' ? (
                      <Loader2 size={11} />
                    ) : (
                      <CheckCircle2 size={11} />
                    )}
                    {reviewJob.status.toUpperCase()}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={reviewLoading}
                    onClick={() => void triggerManagedAgentReview()}
                  >
                    Run Career Coach Review
                  </button>
                )}
              </div>
            </div>

            {reviewJob && (
              <div style={{ marginTop: '0.65rem', fontSize: '0.82rem' }}>
                <div className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
                  JOB: {reviewJob.id} · SOURCE: {reviewJob.source} · MODEL: {reviewJob.model}
                  {reviewJob.interactionId ? ` · INTERACTION: ${reviewJob.interactionId}` : ''}
                </div>

                {(reviewJob.status === 'pending' || reviewJob.status === 'running') && (
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Career Coach agent is analyzing your full turn log, exhibits, and rubric metrics…
                  </div>
                )}

                {reviewJob.status === 'completed' && reviewJob.rawText && (
                  <p style={{ margin: 0, color: 'var(--text-primary)', lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                    {reviewJob.rawText}
                  </p>
                )}

                {reviewJob.status === 'failed' && (
                  <div style={{ color: '#fca5a5' }}>
                    Review job failed: {reviewJob.error ?? 'Unknown error.'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {isCareerMode && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => void handleNewRole()}>
                  <Briefcase size={14} /> New Role
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => void clearRunData()}
                >
                  <Trash2 size={14} /> Delete Private Data
                </button>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.55rem' }}>
            <button type="button" className="btn" onClick={() => void returnToLobby()}>
              <ArrowLeft size={15} />
              Return to Lobby
            </button>
            <button type="button" className="btn btn-p5-crimson" onClick={() => void retryEncounter()}>
              <RotateCcw size={15} />
              Replay Round
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
