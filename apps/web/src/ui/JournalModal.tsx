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
import { ARTIFACTS, CANDIDATE_PROFILE, type CareerArtifact } from '@final-round/shared';
import { useGameStore } from '../game/store';

type JournalTab = 'intel' | 'portfolio' | 'dossier';

function originBadge(origin?: CareerArtifact['origin']): { label: string; cls: string } {
  const norm = String(origin ?? 'simulation').toUpperCase();
  if (norm === 'POSTING') return { label: 'POSTING', cls: 'pill-crimson' };
  if (norm === 'USER') return { label: 'USER', cls: 'pill-emerald' };
  return { label: 'SIMULATION', cls: 'pill-teal' };
}

export const JournalModal: React.FC = () => {
  const { runState, careerProfile, careerPlan, journalOpen, setJournalOpen, dispatchEvent } =
    useGameStore();
  const [tab, setTab] = useState<JournalTab>('intel');

  if (!journalOpen || !runState) return null;

  const isCareerMode = runState.campaignType === 'career';
  const activeProfile = runState.careerProfile ?? careerProfile;
  const activePlan = runState.careerPlan ?? careerPlan;

  const discoveredSet = new Set(runState.discoveredArtifacts);
  const intelArtifacts = ARTIFACTS.filter((a) => a.type === 'intel');
  const portfolioArtifacts = ARTIFACTS.filter((a) => a.type === 'portfolio');
  const careerArtifacts: CareerArtifact[] = (activePlan?.encounters ?? []).flatMap(
    (e) => e.artifacts
  );
  const careerIntel = careerArtifacts.filter((a) => a.targetEncounter !== 'doubtfire');
  const careerPortfolio = careerArtifacts.filter((a) => a.targetEncounter === 'doubtfire');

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
      <div className="modal-window p5-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header p5-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <BookOpen size={20} color="var(--p5-yellow)" />
            <div>
              <div className="eyebrow" style={{ color: '#ff3b3f' }}>
                {isCareerMode ? 'CAREER MODE CASEBOOK // [J]' : 'CANDIDATE BRIEFCASE // [J]'}
              </div>
              <h2 id="journal-modal-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                {isCareerMode && activeProfile
                  ? `${activeProfile.roleTitle} — Role Dossier`
                  : `${CANDIDATE_PROFILE.name} — Field Journal`}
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
            Intel (
            {isCareerMode && careerIntel.length > 0
              ? careerIntel.length
              : `${intelArtifacts.filter((a) => discoveredSet.has(a.id)).length}/${intelArtifacts.length}`}
            )
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'portfolio'}
            className={`tab-btn ${tab === 'portfolio' ? 'active' : ''}`}
            onClick={() => setTab('portfolio')}
          >
            <Briefcase size={14} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
            Exhibits (
            {isCareerMode && careerPortfolio.length > 0
              ? careerPortfolio.length
              : `${portfolioArtifacts.filter((a) => discoveredSet.has(a.id)).length}/${portfolioArtifacts.length}`}
            )
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'dossier'}
            className={`tab-btn ${tab === 'dossier' ? 'active' : ''}`}
            onClick={() => setTab('dossier')}
          >
            <FileCheck2 size={14} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
            {isCareerMode ? 'Confirmed Role Dossier' : `Dossier & Claims (${runState.claims.length})`}
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {/* INTEL TAB */}
          {tab === 'intel' &&
            (isCareerMode && careerIntel.length > 0
              ? careerIntel.map((art) => {
                  const badge = originBadge(art.origin);
                  return (
                    <div
                      key={art.id}
                      style={{
                        padding: '0.9rem 1rem',
                        borderRadius: 'var(--radius-xs)',
                        border: '1px solid var(--border-teal)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <strong>{art.title}</strong>
                        <span className={`pill ${badge.cls}`}>{badge.label}</span>
                      </div>
                      <p style={{ margin: '0.45rem 0', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {art.text}
                      </p>
                      <div
                        style={{
                          padding: '0.45rem 0.65rem',
                          background: 'var(--amber-soft)',
                          borderLeft: '2px solid var(--brass)',
                          fontSize: '0.78rem',
                          color: '#fde68a',
                        }}
                      >
                        <strong>Prep Hint:</strong> {art.clueHint}
                      </div>
                    </div>
                  );
                })
              : intelArtifacts.map((art) => {
                  const found = discoveredSet.has(art.id);
                  return (
                    <div
                      key={art.id}
                      style={{
                        padding: '0.9rem 1rem',
                        borderRadius: 'var(--radius-xs)',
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
                              background: 'var(--amber-soft)',
                              borderLeft: '2px solid var(--brass)',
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
                }))}

          {/* PORTFOLIO / EXHIBITS TAB */}
          {tab === 'portfolio' &&
            (isCareerMode && careerPortfolio.length > 0
              ? careerPortfolio.map((art) => {
                  const badge = originBadge(art.origin);
                  const alreadyPresented = activeEnc?.presentedArtifacts.includes(art.id) ?? false;
                  return (
                    <div
                      key={art.id}
                      style={{
                        padding: '0.95rem 1rem',
                        borderRadius: 'var(--radius-xs)',
                        border: '1px solid var(--border-amber)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <strong>{art.title}</strong>
                          <span className={`pill ${badge.cls}`}>{badge.label}</span>
                        </div>
                        {activeEnc && activeEnc.stage === 'active' && (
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
                      <p style={{ margin: '0.5rem 0', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                        {art.text}
                      </p>
                      <div style={{ fontSize: '0.77rem', color: 'var(--teal-bright)' }}>
                        <strong>Hint:</strong> {art.clueHint}
                      </div>
                    </div>
                  );
                })
              : portfolioArtifacts.map((art) => {
                  const found = discoveredSet.has(art.id);
                  const alreadyPresented = activeEnc?.presentedArtifacts.includes(art.id) ?? false;

                  return (
                    <div
                      key={art.id}
                      style={{
                        padding: '0.95rem 1rem',
                        borderRadius: 'var(--radius-xs)',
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
                }))}

          {/* DOSSIER TAB */}
          {tab === 'dossier' && (
            <>
              {isCareerMode && activeProfile ? (
                <>
                  <div className="eyebrow">
                    CONFIRMED ROLE DOSSIER — {activeProfile.roleTitle.toUpperCase()}
                    {activeProfile.companyName ? ` · ${activeProfile.companyName.toUpperCase()}` : ''}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                    {activeProfile.responsibilities.map((fact) => {
                      const badge = originBadge(fact.origin);
                      return (
                        <div
                          key={fact.id}
                          style={{
                            padding: '0.7rem 0.85rem',
                            borderRadius: 'var(--radius-xs)',
                            border: '1px solid var(--border-hairline)',
                            background: 'var(--bg-surface)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                            <strong style={{ fontSize: '0.84rem' }}>{fact.text}</strong>
                            <span className={`pill ${badge.cls}`}>{badge.label}</span>
                          </div>
                          {fact.sourceExcerpt && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.25rem', fontStyle: 'italic' }}>
                              “{fact.sourceExcerpt}”
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="eyebrow">IMMUTABLE CANDIDATE FACTS — DO NOT INFLATE</div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.65rem' }}>
                    {CANDIDATE_PROFILE.facts.map((f) => (
                      <div
                        key={f.key}
                        style={{
                          padding: '0.75rem 0.85rem',
                          borderRadius: 'var(--radius-xs)',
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
                </>
              )}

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
                      borderRadius: 'var(--radius-xs)',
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
