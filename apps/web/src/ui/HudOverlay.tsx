import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gavel,
  Mic,
  MicOff,
  Minus,
  Plus,
  Presentation,
  Send,
  X,
} from 'lucide-react';
import {
  ARTIFACTS,
  BOSSES,
  CANDIDATE_PROFILE,
  HYDRA_PANELISTS,
  computeHydraAllocationApprovals,
  getArtifactById,
  type HydraAllocation,
  type LiveConnectionStatus,
} from '@final-round/shared';
import { audioEngine } from '../audio/audioEngine';
import { getCareerEncounterPack, useGameStore } from '../game/store';

interface HudOverlayProps {
  nearbyArtifactId: string | null;
  nearPortal: boolean;
  onInspectArtifact: (id: string) => void;
}

function formatClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function liveMeta(status: LiveConnectionStatus, muted: boolean): {
  label: string;
  cls: string;
  pulse: boolean;
} {
  if (muted) return { label: 'MUTED', cls: 'muted', pulse: false };
  switch (status) {
    case 'listening':
      return { label: 'LIVE', cls: 'live', pulse: true };
    case 'speaking':
      return { label: 'BOSS', cls: 'speaking', pulse: true };
    case 'thinking':
      return { label: 'THINKING', cls: 'thinking', pulse: true };
    case 'connecting':
    case 'reconnecting':
      return { label: 'SYNC', cls: 'speaking', pulse: true };
    case 'text_fallback':
      return { label: 'TEXT', cls: 'text', pulse: false };
    default:
      return { label: 'TEXT', cls: 'text', pulse: false };
  }
}

function portraitInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

const PortraitImg: React.FC<{
  speakerId: string;
  name: string;
  className?: string;
  fallbackClassName?: string;
}> = ({ speakerId, name, className, fallbackClassName }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <div className={fallbackClassName ?? 'p5-portrait-monogram'}>{portraitInitials(name)}</div>;
  }

  return (
    <img
      src={`/portraits/${speakerId}.png`}
      alt={name}
      className={className}
      onError={() => setFailed(true)}
    />
  );
};

/**
 * 96px Circular L.A. Noire Lobby Radar Minimap
 */
const LobbyRadar: React.FC<{ discoveredIds: string[]; nearbyArtifactId: string | null }> = ({
  discoveredIds,
  nearbyArtifactId,
}) => {
  const discoveredSet = useMemo(() => new Set(discoveredIds), [discoveredIds]);

  const toRadar = (x: number, z: number): { cx: number; cy: number } => {
    const cx = 48 + (x / 7.2) * 36;
    const cy = 50 + (z / 7.5) * 34;
    return { cx, cy };
  };

  return (
    <div className="noir-radar-wrap hud-interactive" aria-label="APEX Lobby Radar">
      <div className="noir-radar">
        <svg viewBox="0 0 96 96" width="96" height="96" aria-hidden="true">
          <line x1="48" y1="6" x2="48" y2="90" stroke="rgba(212,162,76,0.14)" strokeWidth="0.7" />
          <line x1="6" y1="48" x2="90" y2="48" stroke="rgba(212,162,76,0.14)" strokeWidth="0.7" />
          <circle cx="48" cy="48" r="24" fill="none" stroke="rgba(212,162,76,0.14)" strokeWidth="0.7" />
          <rect
            x="34"
            y="43"
            width="28"
            height="9"
            rx="1.5"
            fill="rgba(212,162,76,0.22)"
            stroke="rgba(212,162,76,0.5)"
            strokeWidth="0.8"
          />
          <rect
            x="40"
            y="10"
            width="16"
            height="6"
            rx="1"
            fill="#d4a24c"
            stroke="#fff3d1"
            strokeWidth="0.8"
          />
          {ARTIFACTS.map((art) => {
            const { cx, cy } = toRadar(art.position[0], art.position[2]);
            const found = discoveredSet.has(art.id);
            const isNear = nearbyArtifactId === art.id;
            return (
              <g key={art.id}>
                {isNear && (
                  <circle cx={cx} cy={cy} r="6" fill="none" stroke="#e8be6c" strokeWidth="1" opacity="0.85" />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={found ? 2.6 : 3.2}
                  fill={found ? '#10b981' : '#e8be6c'}
                  stroke="#090b0f"
                  strokeWidth="0.7"
                />
              </g>
            );
          })}
          <polygon
            points="48,66 43.5,76 48,73.5 52.5,76"
            fill="#f3efe6"
            stroke="#090b0f"
            strokeWidth="0.9"
          />
        </svg>
      </div>
      <div className="noir-radar-label">N · APEX LOBBY</div>
    </div>
  );
};

export const HudOverlay: React.FC<HudOverlayProps> = ({
  nearbyArtifactId,
  nearPortal,
  onInspectArtifact,
}) => {
  const {
    runState,
    careerProfile,
    careerPlan,
    liveStatus,
    micConsent,
    setMicConsent,
    muted,
    toggleMuted,
    captionsEnabled,
    captions,
    speakingMs,
    deadlineElapsedMs,
    groundingSecondsLeft,
    skipGrounding,
    cutInBanner,
    setJournalOpen,
    setFloorDirectoryOpen,
    debugDrawerOpen,
    setDebugDrawerOpen,
    setSettingsOpen,
    setCareerSetupOpen,
    inspectedArtifactId,
    setInspectedArtifactId,
    dispatchEvent,
    connectLive,
    sendTextTurn,
    finishEncounter,
  } = useGameStore();

  const [draftText, setDraftText] = useState('');
  const [selectedFactsLocal, setSelectedFactsLocal] = useState<string[]>([]);
  const [dockExpanded, setDockExpanded] = useState(true);

  const activeEncounterId = runState?.currentEncounter ?? null;
  const activeEncounter =
    runState && activeEncounterId ? runState.encounters[activeEncounterId] : null;
  const activeBoss = activeEncounterId ? BOSSES[activeEncounterId] : null;
  const isEncounterActive =
    Boolean(activeEncounter) &&
    activeEncounter?.stage !== 'passed' &&
    activeEncounter?.stage !== 'retry';

  const isCareerMode = runState?.campaignType === 'career';
  const activeProfile = runState?.careerProfile ?? careerProfile;
  const activePlan = runState?.careerPlan ?? careerPlan;
  const careerPack =
    activeEncounterId ? getCareerEncounterPack(activePlan, activeEncounterId) : undefined;

  const discoveredPortfolio = useMemo(() => {
    if (!runState) return [];
    const base = ARTIFACTS.filter(
      (a) => a.type === 'portfolio' && runState.discoveredArtifacts.includes(a.id)
    ).map((a) => ({
      id: a.id,
      title: a.title,
      summary: a.evidenceFacts[0] ?? a.readableText.slice(0, 80),
    }));

    if (isCareerMode && activePlan) {
      const doubtfirePack = getCareerEncounterPack(activePlan, 'doubtfire');
      const careerEx = (doubtfirePack?.artifacts ?? []).map((a) => ({
        id: a.id,
        title: a.title,
        summary: a.subtitle || a.text.slice(0, 80),
      }));
      return careerEx.length > 0 ? careerEx : base;
    }
    return base;
  }, [runState, isCareerMode, activePlan]);

  if (!runState) return null;

  const statusInfo = liveMeta(liveStatus, muted);
  const nearbyArtifact = nearbyArtifactId ? getArtifactById(nearbyArtifactId) : null;
  const inspectedArtifact = inspectedArtifactId ? getArtifactById(inspectedArtifactId) : null;

  const timeBudgetMs = activeEncounter?.timeBudgetMs ?? 90_000;
  const remainingMs = Math.max(0, timeBudgetMs - deadlineElapsedMs);
  const progressRatio = Math.min(1, deadlineElapsedMs / Math.max(1, timeBudgetMs));
  const currentElevatorFloor = Math.min(20, Math.max(1, Math.round(1 + progressRatio * 19)));

  // Active speaking character for portrait bust
  const activeSpeakerId = activeEncounter?.activeSpeakerId ?? activeEncounterId ?? 'deadline';
  const activeSpeakerNpc = activeEncounter?.npcs?.[activeSpeakerId];
  const activeSpeakerName = activeSpeakerNpc?.name ?? activeBoss?.name ?? 'Interviewer';

  const deadlinePitchOptions =
    isCareerMode && careerPack?.challenge.pitchOptions && careerPack.challenge.pitchOptions.length > 0
      ? careerPack.challenge.pitchOptions.map((o) => ({
          key: o.id,
          label: o.label,
          statement: o.detail,
        }))
      : CANDIDATE_PROFILE.facts.map((f) => ({
          key: f.key,
          label: f.label,
          statement: f.statement,
        }));

  const hydraPillarLabels: [string, string, string] = (() => {
    const pillars = careerPack?.challenge.hydraPillars;
    if (isCareerMode && pillars && pillars.length === 3) {
      const eff = pillars.find((p) => p.key === 'efficiency')?.label ?? 'Efficiency';
      const gro = pillars.find((p) => p.key === 'growth')?.label ?? 'Growth';
      const res = pillars.find((p) => p.key === 'resilience')?.label ?? 'Resilience';
      return [eff, gro, res];
    }
    return ['Efficiency (Finance)', 'Growth (Product)', 'Resilience (Ops)'];
  })();

  const handleToggleFact = (key: string) => {
    setSelectedFactsLocal((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= 3) return prev;
      return [...prev, key];
    });
  };

  const handleSubmitPitch = async () => {
    if (selectedFactsLocal.length === 0) return;
    await dispatchEvent(
      'SELECT_PITCH_FACTS',
      { factKeys: selectedFactsLocal, submit: true },
      'deadline'
    );
  };

  const handleAdjustBudget = async (key: keyof HydraAllocation, delta: number) => {
    if (!activeEncounter) return;
    const cur = activeEncounter.hydraAllocation;
    const nextVal = Math.max(0, Math.min(100, cur[key] + delta));
    const nextAlloc: HydraAllocation = { ...cur, [key]: nextVal };
    await dispatchEvent(
      'UPDATE_HYDRA_ALLOCATION',
      nextAlloc as unknown as Record<string, unknown>,
      'hydra'
    );
  };

  const handleSubmitHydra = async () => {
    await dispatchEvent('SUBMIT_HYDRA_ALLOCATION', {}, 'hydra');
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim()) return;
    const text = draftText;
    setDraftText('');
    const presented = activeEncounter?.presentedArtifacts ?? [];
    await sendTextTurn(text, presented);
  };

  const handleEnableMicInEncounter = async () => {
    const res = await audioEngine.requestMicPermission();
    if (res.granted && activeEncounterId) {
      setMicConsent('granted');
      connectLive(activeEncounterId);
    } else {
      setMicConsent('denied');
    }
  };

  const showNpcMeters = isEncounterActive && runState.mode !== 'nightmare';
  const latestCaption = captions.length > 0 ? captions[captions.length - 1] : null;
  const prevCaption = captions.length > 1 ? captions[captions.length - 2] : null;

  const dockLabel =
    activeEncounter?.id === 'deadline'
      ? 'Pitch Panel'
      : activeEncounter?.id === 'doubtfire'
        ? 'Exhibits'
        : 'Budget';

  const arenaShortName =
    activeEncounter?.id === 'deadline'
      ? 'ELEVATOR'
      : activeEncounter?.id === 'doubtfire'
        ? 'COURTROOM'
        : activeEncounter?.id === 'hydra'
          ? 'WAR ROOM'
          : 'LOBBY';

  return (
    <div className="hud-layer">
      {/* ==================== TOP CINEMA STRIP ==================== */}
      <header className="cinema-top">
        {/* TOP-LEFT: Persona 5 Tilted Floor/Timer Stamp + Role Ribbon + Objectives/Meters */}
        <div className="cinema-top-left">
          <div className="p5-stamp-cluster">
            <div className={`p5-floor-stamp ${isEncounterActive && remainingMs < 15_000 ? 'urgent' : ''}`}>
              <span className="p5-stamp-floor">
                {activeEncounter && activeBoss
                  ? activeEncounter.id === 'deadline'
                    ? `F${currentElevatorFloor} // ${arenaShortName}`
                    : `F${activeBoss.floor} // ${arenaShortName}`
                  : 'F01 // APEX LOBBY'}
              </span>

              {isEncounterActive && (
                <span className="p5-stamp-timer">{formatClock(remainingMs)}</span>
              )}

              {runState.mode === 'relaxed' && (
                <span className="p5-warmup-tag">WARM-UP</span>
              )}
            </div>

            {isCareerMode && activeProfile && (
              <div className="p5-role-ribbon">
                <Briefcase size={11} color="#ffd43b" />
                <span>
                  {activeProfile.roleTitle}
                  {activeProfile.companyName ? ` · ${activeProfile.companyName}` : ''}
                </span>
              </div>
            )}
          </div>

          {!activeEncounter ? (
            <>
              <div className="cinema-prompt" style={{ marginTop: '0.2rem' }}>
                {nearbyArtifact ? (
                  <>
                    Press <kbd>E</kbd> to inspect <strong>{nearbyArtifact.title}</strong>.
                  </>
                ) : nearPortal ? (
                  <>
                    Press <kbd>E</kbd> to board the <strong>APEX Express Elevator</strong>.
                  </>
                ) : (
                  <>
                    Move with <kbd>WASD</kbd> toward a case file and press <kbd>E</kbd> to inspect.
                  </>
                )}
              </div>

              <div className="noir-objective-feed">
                <div className="noir-feed-row">
                  <span className="noir-feed-head">☐ NEW OBJECTIVE</span>
                  <span className="noir-feed-sub">
                    {isCareerMode && activeProfile
                      ? `Prepare for ${activeProfile.roleTitle} & board Elevator`
                      : 'Gather intel & board the APEX Elevator'}
                  </span>
                </div>
                <div className="noir-feed-row">
                  <span className="noir-feed-head">◈ INTEL COLLECTED</span>
                  <span className="noir-feed-sub">
                    {runState.discoveredArtifacts.length} / 6 Case Files
                  </span>
                </div>
              </div>
            </>
          ) : (
            showNpcMeters && activeEncounter && (
              <div className="cinema-npc-strip hud-interactive">
                {activeEncounter.id === 'deadline' && activeEncounter.npcs.deadline && (
                  <div className="brass-meter-unit">
                    <div className="brass-meter-header">
                      <span className="brass-meter-name">MR. DEADLINE</span>
                      <span className="brass-meter-mood">{activeEncounter.npcs.deadline.mood}</span>
                    </div>
                    <div className="meter-row">
                      <span>INTEREST</span>
                      <div className="meter-bar">
                        <div
                          className="meter-fill teal"
                          style={{ width: `${activeEncounter.npcs.deadline.interest}%` }}
                        />
                      </div>
                      <span style={{ textAlign: 'right' }}>{activeEncounter.npcs.deadline.interest}</span>
                    </div>
                    <div className="meter-row">
                      <span>IMPATIENCE</span>
                      <div className="meter-bar">
                        <div
                          className="meter-fill crimson"
                          style={{ width: `${activeEncounter.npcs.deadline.impatience}%` }}
                        />
                      </div>
                      <span style={{ textAlign: 'right' }}>{activeEncounter.npcs.deadline.impatience}</span>
                    </div>
                  </div>
                )}

                {activeEncounter.id === 'doubtfire' && activeEncounter.npcs.doubtfire && (
                  <div className="brass-meter-unit">
                    <div className="brass-meter-header">
                      <span className="brass-meter-name">MS. DOUBTFIRE</span>
                      <span className="brass-meter-mood">
                        {activeEncounter.doubtfirePhase} · {activeEncounter.npcs.doubtfire.mood}
                      </span>
                    </div>
                    <div className="meter-row">
                      <span>CREDIBILITY</span>
                      <div className="meter-bar">
                        <div
                          className="meter-fill emerald"
                          style={{ width: `${activeEncounter.npcs.doubtfire.trust}%` }}
                        />
                      </div>
                      <span style={{ textAlign: 'right' }}>{activeEncounter.npcs.doubtfire.trust}</span>
                    </div>
                    <div className="meter-row">
                      <span>SKEPTICISM</span>
                      <div className="meter-bar">
                        <div
                          className="meter-fill crimson"
                          style={{ width: `${activeEncounter.npcs.doubtfire.skepticism}%` }}
                        />
                      </div>
                      <span style={{ textAlign: 'right' }}>{activeEncounter.npcs.doubtfire.skepticism}</span>
                    </div>
                  </div>
                )}

                {activeEncounter.id === 'hydra' &&
                  HYDRA_PANELISTS.map((panelist) => {
                    const npc = activeEncounter.npcs[panelist.id];
                    if (!npc) return null;
                    const isSelected = activeEncounter.activeSpeakerId === panelist.id;
                    return (
                      <button
                        key={panelist.id}
                        type="button"
                        className={`brass-meter-unit clickable ${isSelected ? '' : 'inactive'}`}
                        onClick={() =>
                          void dispatchEvent('SET_ACTIVE_SPEAKER', { speakerId: panelist.id }, 'hydra')
                        }
                      >
                        <div className="brass-meter-header">
                          <span className="brass-meter-name">{npc.name.split(' ')[0].toUpperCase()}</span>
                          <span className="brass-meter-mood">
                            {npc.concernAddressed ? 'OK' : npc.mood}
                          </span>
                        </div>
                        <div className="meter-row">
                          <span>APPROVAL</span>
                          <div className="meter-bar">
                            <div
                              className={`meter-fill ${
                                npc.approval >= 65 ? 'emerald' : npc.approval >= 45 ? 'amber' : 'crimson'
                              }`}
                              style={{ width: `${npc.approval}%` }}
                            />
                          </div>
                          <span style={{ textAlign: 'right' }}>{npc.approval}</span>
                        </div>
                      </button>
                    );
                  })}
              </div>
            )
          )}
        </div>

        {/* TOP-RIGHT: Ultra-Slim Borderless Cinema Status Strip */}
        <div className="cinema-top-right hud-interactive">
          {!activeEncounter && (
            <>
              <button
                type="button"
                className="cinema-strip-btn active"
                onClick={() => setCareerSetupOpen(true)}
              >
                <Briefcase size={12} /> {isCareerMode ? 'Change Role' : 'Career Mode'}
              </button>
              <span className="cinema-strip-sep">·</span>
              <button
                type="button"
                className="cinema-strip-btn"
                onClick={() => setFloorDirectoryOpen(true)}
              >
                [E] Floors
              </button>
              <span className="cinema-strip-sep">·</span>
            </>
          )}

          {isEncounterActive && (
            <>
              <span className={`cinema-live-indicator ${statusInfo.cls}`}>
                <span className={`status-dot ${statusInfo.pulse ? 'pulse' : ''}`} />
                {statusInfo.label}
              </span>
              <span className="cinema-strip-sep">·</span>
            </>
          )}

          <button
            type="button"
            className="cinema-strip-btn"
            onClick={() => setJournalOpen(true)}
          >
            [J] Journal
          </button>

          <span className="cinema-strip-sep">·</span>

          <button
            type="button"
            className={`cinema-strip-btn ${debugDrawerOpen ? 'active' : ''}`}
            onClick={() => setDebugDrawerOpen(!debugDrawerOpen)}
          >
            [T] Trace
          </button>

          <span className="cinema-strip-sep">·</span>

          <button
            type="button"
            className="cinema-strip-btn"
            onClick={() => setSettingsOpen(true)}
          >
            [Esc] Menu
          </button>
        </div>
      </header>

      {/* ==================== MIDDLE: COLLAPSIBLE CHALLENGE DOCK ==================== */}
      <div className="hud-middle">
        {isEncounterActive && activeEncounter && (
          <div className="noir-dock-shell hud-interactive">
            <button
              type="button"
              className="noir-dock-toggle"
              onClick={() => setDockExpanded((v) => !v)}
              aria-expanded={dockExpanded}
            >
              {dockExpanded ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
              {dockExpanded ? `Hide ${dockLabel}` : dockLabel}
            </button>

            {dockExpanded && (
              <aside className="challenge-dock">
                {/* MR. DEADLINE CHALLENGE */}
                {activeEncounter.id === 'deadline' && (
                  <>
                    <div>
                      <div className="eyebrow">
                        {isCareerMode ? 'ROLE PITCH SELECTOR' : 'ELEVATOR PITCH PANEL'}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        Select up to 3 talking points ({selectedFactsLocal.length}/3) and lock pitch.
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                      {deadlinePitchOptions.map((fact) => {
                        const selected = activeEncounter.pitchSubmitted
                          ? activeEncounter.selectedPitchFacts.includes(fact.key)
                          : selectedFactsLocal.includes(fact.key);
                        return (
                          <button
                            key={fact.key}
                            type="button"
                            disabled={activeEncounter.pitchSubmitted}
                            className={`fact-chip ${selected ? 'selected' : ''}`}
                            onClick={() => handleToggleFact(fact.key)}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                              <span style={{ fontSize: '0.74rem', fontWeight: 600 }}>{fact.label}</span>
                              {selected && <Check size={13} color="var(--brass)" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      className={`btn btn-sm ${activeEncounter.pitchSubmitted ? 'btn-teal' : 'btn-p5-crimson'}`}
                      disabled={activeEncounter.pitchSubmitted || selectedFactsLocal.length === 0}
                      onClick={() => void handleSubmitPitch()}
                    >
                      {activeEncounter.pitchSubmitted ? (
                        <>
                          <CheckCircle2 size={13} /> Pitch Locked
                        </>
                      ) : (
                        'Lock Pitch Panel'
                      )}
                    </button>

                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void finishEncounter()}
                    >
                      Conclude Pitch &amp; Open Doors
                    </button>
                  </>
                )}

                {/* MS. DOUBTFIRE CHALLENGE */}
                {activeEncounter.id === 'doubtfire' && (
                  <>
                    <div>
                      <div className="eyebrow">COURTROOM EXHIBITS</div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        Project verified exhibits to substantiate your claims.
                      </div>
                    </div>

                    {discoveredPortfolio.length === 0 ? (
                      <div
                        style={{
                          padding: '0.58rem',
                          borderLeft: '2px solid var(--crimson)',
                          background: 'var(--crimson-soft)',
                          fontSize: '0.74rem',
                          color: '#fecaca',
                        }}
                      >
                        No Exhibits collected yet. Inspect the Lobby tables or open your Journal.
                      </div>
                    ) : (
                      discoveredPortfolio.map((exhibit) => {
                        const projected = activeEncounter.presentedArtifacts.includes(exhibit.id);
                        return (
                          <div
                            key={exhibit.id}
                            style={{
                              padding: '0.52rem 0.62rem',
                              border: `1px solid ${projected ? 'var(--border-teal)' : 'rgba(212,162,76,0.22)'}`,
                              background: 'rgba(18, 16, 14, 0.72)',
                            }}
                          >
                            <div style={{ fontSize: '0.78rem', fontWeight: 700 }}>{exhibit.title}</div>
                            <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', margin: '0.15rem 0 0.4rem' }}>
                              {exhibit.summary}
                            </div>
                            <button
                              type="button"
                              className={`btn btn-sm ${projected ? 'btn-teal' : 'btn-p5-crimson'}`}
                              style={{ width: '100%' }}
                              onClick={() =>
                                void dispatchEvent(
                                  'PRESENT_ARTIFACT',
                                  { artifactId: exhibit.id },
                                  'doubtfire'
                                )
                              }
                            >
                              <Presentation size={13} />
                              {projected ? 'Projected ✓' : 'Project Exhibit'}
                            </button>
                          </div>
                        );
                      })
                    )}

                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void finishEncounter()}
                    >
                      <Gavel size={13} /> Request Verdict
                    </button>
                  </>
                )}

                {/* THREE-HEADED HYDRA CHALLENGE */}
                {activeEncounter.id === 'hydra' && (() => {
                  const alloc = activeEncounter.hydraAllocation;
                  const check = computeHydraAllocationApprovals(alloc);
                  const rows: Array<{ key: keyof HydraAllocation; label: string }> = [
                    { key: 'efficiency', label: hydraPillarLabels[0] },
                    { key: 'growth', label: hydraPillarLabels[1] },
                    { key: 'resilience', label: hydraPillarLabels[2] },
                  ];
                  return (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div className="eyebrow">$100K ALLOCATION</div>
                        <span className={`pill ${check.valid ? 'pill-emerald' : 'pill-crimson'}`}>
                          ${check.total}k / $100k
                        </span>
                      </div>

                      {rows.map((r) => (
                        <div key={r.key} className="budget-row">
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem' }}>
                            <strong>{r.label}</strong>
                            <span className="mono" style={{ color: 'var(--brass-bright)' }}>
                              ${alloc[r.key]}k
                            </span>
                          </div>
                          <div className="budget-controls">
                            <button
                              type="button"
                              className="btn btn-sm btn-icon"
                              aria-label={`Decrease ${r.label}`}
                              disabled={alloc[r.key] <= 0}
                              onClick={() => void handleAdjustBudget(r.key, -5)}
                            >
                              <Minus size={12} />
                            </button>
                            <div className="meter-bar" style={{ flex: 1 }}>
                              <div className="meter-fill amber" style={{ width: `${alloc[r.key]}%` }} />
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm btn-icon"
                              aria-label={`Increase ${r.label}`}
                              disabled={alloc[r.key] >= 100}
                              onClick={() => void handleAdjustBudget(r.key, 5)}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        className={`btn btn-sm ${activeEncounter.hydraSubmitted ? 'btn-teal' : 'btn-p5-crimson'}`}
                        disabled={!check.valid}
                        onClick={() => void handleSubmitHydra()}
                      >
                        {activeEncounter.hydraSubmitted ? 'Update Allocation ✓' : 'Lock Allocation ($100k)'}
                      </button>

                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void finishEncounter()}
                      >
                        Call Final Vote
                      </button>
                    </>
                  );
                })()}
              </aside>
            )}
          </div>
        )}
      </div>

      {/* ==================== BOTTOM ZONE ==================== */}
      <footer className="cinema-bottom">
        {/* Bottom-Left: Lobby Radar */}
        {!activeEncounter && (
          <LobbyRadar
            discoveredIds={runState.discoveredArtifacts}
            nearbyArtifactId={nearbyArtifactId}
          />
        )}

        <div className="cinema-center-stack">
          {/* Lobby Proximity Interact Toast */}
          {!activeEncounter && nearbyArtifact && (
            <button
              type="button"
              className="interact-toast hud-interactive"
              onClick={() => onInspectArtifact(nearbyArtifact.id)}
            >
              <span className="kbd-badge">E</span>
              <span>Inspect {nearbyArtifact.title}</span>
            </button>
          )}

          {!activeEncounter && !nearbyArtifact && nearPortal && (
            <button
              type="button"
              className="interact-toast hud-interactive"
              onClick={() => setFloorDirectoryOpen(true)}
            >
              <span className="kbd-badge">E</span>
              <span>Board APEX Elevator</span>
            </button>
          )}

          {/* Continuous speech meter in Deadline */}
          {isEncounterActive && activeEncounter?.id === 'deadline' && speakingMs > 0 && (
            <div className="speaking-bar">
              <span>
                SPEAKING {(speakingMs / 1000).toFixed(1)}s{' '}
                {speakingMs >= 30_000 ? '— WRAP UP' : speakingMs >= 20_000 ? '— BE CONCISE' : ''}
              </span>
              <div className="meter-bar" style={{ width: '140px' }}>
                <div
                  className={`meter-fill ${
                    speakingMs >= 30_000 ? 'crimson' : speakingMs >= 20_000 ? 'amber' : 'teal'
                  }`}
                  style={{ width: `${Math.min(100, (speakingMs / 38_000) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Persona 5 Jagged Comic Dialogue Box + Illustrated 2D Portrait Bust */}
          {isEncounterActive && (
            <div className="p5-dialogue-stage">
              {runState.mode === 'relaxed' && careerPack?.questionBank?.[0] && (
                <div className="p5-warmup-preview">
                  <strong>Warm-Up Preview:</strong> {careerPack.questionBank[0]}
                </div>
              )}

              {captionsEnabled && latestCaption && (
                <div className="p5-dialogue-wrap" aria-live="polite">
                  <div className="p5-portrait-bust">
                    <PortraitImg
                      key={activeSpeakerId}
                      speakerId={activeSpeakerId}
                      name={activeSpeakerName}
                    />
                  </div>
                  <div className="p5-nameplate">
                    {latestCaption.isUser ? 'ALEX MORGAN' : latestCaption.speaker}
                  </div>
                  <div className="p5-dialogue-box">
                    {prevCaption && prevCaption.text.trim() !== latestCaption.text.trim() && (
                      <div className="p5-dialogue-prev">
                        <strong>{prevCaption.speaker}:</strong> {prevCaption.text}
                      </div>
                    )}
                    <div className="p5-dialogue-text">{latestCaption.text}</div>
                  </div>
                </div>
              )}

              {/* Live Voice-Only Console (No text input — encourages speaking aloud) */}
              <div className="p5-voice-console hud-interactive" role="region" aria-label="Live Voice Controls">
                <div className="p5-voice-status">
                  <span
                    className={`p5-voice-dot ${
                      micConsent !== 'granted'
                        ? 'off'
                        : muted
                        ? 'muted'
                        : liveStatus === 'speaking'
                        ? 'boss'
                        : 'live'
                    }`}
                  />
                  <div className="p5-voice-bars" aria-hidden="true">
                    <span className={liveStatus === 'speaking' || (micConsent === 'granted' && !muted) ? 'active' : ''} />
                    <span className={liveStatus === 'speaking' || (micConsent === 'granted' && !muted) ? 'active' : ''} />
                    <span className={liveStatus === 'speaking' || (micConsent === 'granted' && !muted) ? 'active' : ''} />
                    <span className={liveStatus === 'speaking' || (micConsent === 'granted' && !muted) ? 'active' : ''} />
                  </div>
                  <span className="mono" style={{ fontSize: '0.76rem', letterSpacing: '0.08em' }}>
                    {micConsent !== 'granted'
                      ? 'MICROPHONE REQUIRED — ENABLE TO SPEAK'
                      : muted
                      ? 'MICROPHONE MUTED — PRESS [M] TO SPEAK'
                      : liveStatus === 'speaking'
                      ? `${activeSpeakerName.toUpperCase()} IS SPEAKING...`
                      : liveStatus === 'connecting'
                      ? 'CONNECTING LIVE VOICE...'
                      : 'LIVE MIC ACTIVE — SPEAK YOUR ANSWER ALOUD'}
                  </span>
                </div>

                {micConsent === 'granted' ? (
                  <button
                    type="button"
                    className={`btn btn-sm ${muted ? 'btn-p5-crimson' : 'btn-teal'}`}
                    onClick={toggleMuted}
                    title={muted ? 'Unmute Mic (M)' : 'Mute Mic (M)'}
                  >
                    {muted ? <MicOff size={13} /> : <Mic size={13} />}
                    <span>{muted ? 'Unmute [M]' : 'Mic Live [M]'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-p5-crimson btn-sm"
                    onClick={() => void handleEnableMicInEncounter()}
                  >
                    <Mic size={13} />
                    <span>Enable Microphone</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom-Right: Alex Morgan Mini-Badge + Skewed Persona Action Blades */}
        <div className="p5-action-cluster hud-interactive">
          <div className="p5-alex-badge">
            <div className="p5-alex-avatar">
              <PortraitImg
                speakerId="alex"
                name="Alex Morgan"
                fallbackClassName=""
              />
            </div>
            <div>
              <div className="mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: '#fff' }}>
                {isCareerMode ? 'CANDIDATE' : 'ALEX MORGAN'}
              </div>
              <div className="mono" style={{ fontSize: '0.62rem', color: muted ? '#fca5a5' : '#6ee7b7' }}>
                {isEncounterActive ? statusInfo.label : 'LOBBY PREP'}
              </div>
            </div>
          </div>

          <div className="p5-blade-row">
            {isEncounterActive && (
              <button
                type="button"
                className={`p5-blade ${muted ? 'active' : ''}`}
                onClick={toggleMuted}
              >
                <span>{muted ? 'UNMUTE (M)' : 'VOICE (M)'}</span>
              </button>
            )}
            <button
              type="button"
              className="p5-blade"
              onClick={() => setJournalOpen(true)}
            >
              <span>JOURNAL (J)</span>
            </button>
            {!activeEncounter && (
              <button
                type="button"
                className="p5-blade"
                onClick={() => setFloorDirectoryOpen(true)}
              >
                <span>FLOORS (E)</span>
              </button>
            )}
            <button
              type="button"
              className={`p5-blade ${debugDrawerOpen ? 'active' : ''}`}
              onClick={() => setDebugDrawerOpen(!debugDrawerOpen)}
            >
              <span>TRACE (T)</span>
            </button>
            {isEncounterActive ? (
              <button
                type="button"
                className="p5-blade active"
                onClick={() => void finishEncounter()}
              >
                <span>FINISH</span>
              </button>
            ) : (
              <button
                type="button"
                className="p5-blade"
                onClick={() => setSettingsOpen(true)}
              >
                <span>PAUSE</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* ==================== DIAGONAL EYE-SLASH CUT-IN OVERLAY ==================== */}
      {cutInBanner && (
        <div className="p5-cutin-overlay" aria-live="assertive">
          <div className={`p5-cutin-strip tone-${cutInBanner.tone}`}>
            <div className="p5-cutin-portrait">
              <PortraitImg
                key={cutInBanner.speakerId}
                speakerId={cutInBanner.speakerId}
                name={cutInBanner.speakerName}
                fallbackClassName="p5-portrait-monogram"
              />
            </div>
            <div>
              <div className="mono" style={{ fontSize: '0.78rem', letterSpacing: '0.2em', color: '#ffd43b' }}>
                {cutInBanner.speakerName.toUpperCase()}
              </div>
              <div className="p5-cutin-text">{cutInBanner.tagline}</div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 15-SECOND GROUNDING OVERLAY ==================== */}
      {groundingSecondsLeft > 0 && (
        <div className="p5-grounding-overlay hud-interactive" role="dialog" aria-modal="true" aria-label="Grounding countdown">
          <div className="p5-grounding-card">
            <div className="eyebrow" style={{ color: 'var(--teal-bright)' }}>
              WARM-UP GROUNDING · PRIVATE REHEARSAL
            </div>
            <div className="p5-grounding-ring">{groundingSecondsLeft}s</div>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Inhale slowly for 4 seconds, exhale for 4 seconds. Remember: this is a safe practice
              room — you can pause, switch to Text Mode, or retry any round with zero penalty.
            </p>
            <button type="button" className="btn btn-teal btn-sm" onClick={skipGrounding}>
              Skip Grounding &amp; Enter Lobby
            </button>
          </div>
        </div>
      )}

      {/* ==================== ARTIFACT INSPECTION READER MODAL ==================== */}
      {inspectedArtifact && (
        <div
          className="modal-backdrop hud-interactive"
          role="dialog"
          aria-modal="true"
          aria-labelledby="artifact-reader-title"
          onClick={() => setInspectedArtifactId(null)}
        >
          <div
            className="modal-window p5-modal"
            style={{ width: 'min(540px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header p5-modal-header">
              <div>
                <div className="eyebrow" style={{ color: '#ff3b3f' }}>
                  {inspectedArtifact.type === 'portfolio'
                    ? 'PORTFOLIO EXHIBIT ACQUIRED'
                    : 'CASE FILE DISCOVERED'}
                </div>
                <h2 id="artifact-reader-title" style={{ margin: '0.18rem 0 0', fontSize: '1.1rem' }}>
                  {inspectedArtifact.title}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label="Close document"
                onClick={() => setInspectedArtifactId(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div className="label-muted">
                SOURCE: {inspectedArtifact.publicSource} · {inspectedArtifact.location}
              </div>
              <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.6, color: 'var(--text-primary)' }}>
                {inspectedArtifact.readableText}
              </p>
              <div
                style={{
                  padding: '0.65rem 0.8rem',
                  background: 'var(--brass-soft)',
                  borderLeft: '2px solid var(--brass)',
                  fontSize: '0.8rem',
                  color: '#fde68a',
                }}
              >
                <strong>Detective Note:</strong> {inspectedArtifact.strategicHint}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-p5-crimson btn-sm"
                onClick={() => setInspectedArtifactId(null)}
              >
                Logged to Casebook ✓
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
