import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  CheckCircle2,
  FileCheck2,
  Presentation,
  Search,
  X,
} from 'lucide-react';
import { ARTIFACTS, CANDIDATE_PROFILE } from '@final-round/shared';
import { useGameStore } from '../game/store';

type JournalTab = 'intel' | 'portfolio' | 'dossier';

export const JournalModal: React.FC = () => {
  const { runState, journalOpen, setJournalOpen, dispatchEvent } = useGameStore();
  const [tab, setTab] = useState<JournalTab>('intel');

  if (!journalOpen || !runState) return null;

  const discoveredSet = new Set(runState.discoveredArtifacts);
  const intelArtifacts = ARTIFACTS.filter((a) => a.type === 'intel');
  const portfolioArtifacts = ARTIFACTS.filter((a) => a.type === 'portfolio');
  const activeEnc = runState.currentEncounter
    ? runState.encounters[runState.currentEncounter]
    : null;

  const handleProjectExhibit = async (artifactId: string) => {
    if (!runState.currentEncounter) return;
    await dispatchEvent('PRESENT_ARTIFACT', { artifactId }, runState.currentEncounter);
    setJournalOpen(false);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-modal-title"
      onClick={() => setJournalOpen(false)}
    >
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <BookOpen size={20} color="var(--amber)" />
            <div>
              <div className="eyebrow">CANDIDATE BRIEFCASE // [J]</div>
              <h2 id="journal-modal-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                {CANDIDATE_PROFILE.name} — Field Journal
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close journal"
            onClick={() => setJournalOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'intel'}
            className={`tab-btn ${tab === 'intel' ? 'active' : ''}`}
            onClick={() => setTab('intel')}
          >
            <Search size={14} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
            Intel ({intelArtifacts.filter((a) => discoveredSet.has(a.id)).length}/
            {intelArtifacts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'portfolio'}
            className={`tab-btn ${tab === 'portfolio' ? 'active' : ''}`}
            onClick={() => setTab('portfolio')}
          >
            <Briefcase size={14} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
            Portfolio Exhibits ({portfolioArtifacts.filter((a) => discoveredSet.has(a.id)).length}/
            {portfolioArtifacts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'dossier'}
            className={`tab-btn ${tab === 'dossier' ? 'active' : ''}`}
            onClick={() => setTab('dossier')}
          >
            <FileCheck2 size={14} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
            Dossier &amp; Claims ({runState.claims.length})
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {tab === 'intel' &&
            intelArtifacts.map((art) => {
              const found = discoveredSet.has(art.id);
              return (
                <div
                  key={art.id}
                  style={{
                    padding: '0.9rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${found ? 'var(--border-teal)' : 'var(--border-hairline)'}`,
                    background: found ? 'var(--bg-surface)' : 'rgba(17, 24, 34, 0.45)',
                    opacity: found ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <strong>{found ? art.title : 'Undiscovered Lobby Intel'}</strong>
                    <span className={`pill ${found ? 'pill-teal' : ''}`}>
                      {found ? art.location : 'EXPLORE LOBBY'}
                    </span>
                  </div>
                  {found ? (
                    <>
                      <p style={{ margin: '0.45rem 0', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {art.readableText}
                      </p>
                      <div
                        style={{
                          padding: '0.45rem 0.65rem',
                          borderRadius: 'var(--radius-xs)',
                          background: 'var(--amber-soft)',
                          borderLeft: '2px solid var(--amber)',
                          fontSize: '0.78rem',
                          color: '#fde68a',
                        }}
                      >
                        <strong>Tactical Hint:</strong> {art.strategicHint}
                      </div>
                    </>
                  ) : (
                    <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Location clue: {art.location} ({art.publicSource})
                    </p>
                  )}
                </div>
              );
            })}

          {tab === 'portfolio' &&
            portfolioArtifacts.map((art) => {
              const found = discoveredSet.has(art.id);
              const alreadyPresented = activeEnc?.presentedArtifacts.includes(art.id) ?? false;

              return (
                <div
                  key={art.id}
                  style={{
                    padding: '0.95rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${found ? 'var(--border-amber)' : 'var(--border-hairline)'}`,
                    background: found ? 'var(--bg-surface)' : 'rgba(17, 24, 34, 0.45)',
                    opacity: found ? 1 : 0.6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <div>
                      <strong>{found ? art.title : 'Undiscovered Portfolio Exhibit'}</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {art.publicSource} · {art.location}
                      </div>
                    </div>

                    {found && activeEnc && activeEnc.stage === 'active' && (
                      <button
                        type="button"
                        className={`btn btn-sm ${alreadyPresented ? 'btn-teal' : 'btn-primary'}`}
                        onClick={() => void handleProjectExhibit(art.id)}
                      >
                        <Presentation size={14} />
                        {alreadyPresented ? 'Projected ✓' : 'Project Exhibit'}
                      </button>
                    )}
                  </div>

                  {found ? (
                    <>
                      <p style={{ margin: '0.5rem 0', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {art.readableText}
                      </p>
                      <div style={{ fontSize: '0.77rem', color: 'var(--teal-bright)' }}>
                        <strong>Hint:</strong> {art.strategicHint}
                      </div>
                    </>
                  ) : (
                    <p style={{ margin: '0.4rem 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      Inspect the {art.location} in the APEX Lobby to unlock this exhibit.
                    </p>
                  )}
                </div>
              );
            })}

          {tab === 'dossier' && (
            <>
              <div className="eyebrow">IMMUTABLE CANDIDATE FACTS — DO NOT INFLATE</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.65rem' }}>
                {CANDIDATE_PROFILE.facts.map((f) => (
                  <div
                    key={f.key}
                    style={{
                      padding: '0.75rem 0.85rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-hairline)',
                      background: 'var(--bg-surface)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.4rem' }}>
                      <strong style={{ fontSize: '0.85rem' }}>{f.label}</strong>
                      {f.metric && <span className="pill pill-amber">{f.metric}</span>}
                    </div>
                    <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {f.statement}
                    </p>
                  </div>
                ))}
              </div>

              <div className="eyebrow" style={{ marginTop: '0.6rem' }}>
                RECORDED CLAIMS &amp; CROSS-EXAMINATION LOG
              </div>
              {runState.claims.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No contested claims or corrections logged yet.
                </div>
              ) : (
                runState.claims.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '0.7rem 0.85rem',
                      borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${c.contradictionDetected ? 'rgba(239,68,68,0.45)' : 'rgba(16,185,129,0.45)'}`,
                      background: c.contradictionDetected ? 'var(--crimson-soft)' : 'var(--emerald-soft)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
                      {c.contradictionDetected ? (
                        <AlertTriangle size={14} color="var(--crimson)" />
                      ) : (
                        <CheckCircle2 size={14} color="var(--emerald)" />
                      )}
                      <span>
                        {c.corrected
                          ? 'Claim Corrected & Verified'
                          : c.contradictionDetected
                            ? 'Contradiction Flagged'
                            : 'Claim Logged'}
                      </span>
                    </div>
                    <p style={{ margin: '0.3rem 0 0', color: 'var(--text-primary)' }}>“{c.excerpt}”</p>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
