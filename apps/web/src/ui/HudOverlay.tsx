import React, { useMemo, useState } from 'react';
import {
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
import { useGameStore } from '../game/store';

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

/**
 * 96px Circular L.A. Noire Lobby Radar Minimap
 * Maps Lobby world coords x in [-6, 6], z in [-7, 5] into the circular radar.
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
          {/* Subtle floor grid */}
          <line x1="48" y1="6" x2="48" y2="90" stroke="rgba(212,162,76,0.14)" strokeWidth="0.7" />
          <line x1="6" y1="48" x2="90" y2="48" stroke="rgba(212,162,76,0.14)" strokeWidth="0.7" />
          <circle cx="48" cy="48" r="24" fill="none" stroke="rgba(212,162,76,0.14)" strokeWidth="0.7" />

          {/* Reception desk silhouette */}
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

          {/* North APEX Elevator Portal marker */}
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

          {/* Case file / artifact clue dots */}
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

          {/* Player arrow near lobby center-south */}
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
    liveStatus,
    micConsent,
    setMicConsent,
    muted,
    toggleMuted,
    captionsEnabled,
    captions,
    speakingMs,
    deadlineElapsedMs,
    setJournalOpen,
    setFloorDirectoryOpen,
    debugDrawerOpen,
    setDebugDrawerOpen,
    setSettingsOpen,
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

  const discoveredPortfolio = useMemo(() => {
    if (!runState) return [];
    return ARTIFACTS.filter(
      (a) => a.type === 'portfolio' && runState.discoveredArtifacts.includes(a.id)
    );
  }, [runState]);

  if (!runState) return null;

  const statusInfo = liveMeta(liveStatus, muted);
  const nearbyArtifact = nearbyArtifactId ? getArtifactById(nearbyArtifactId) : null;
  const inspectedArtifact = inspectedArtifactId ? getArtifactById(inspectedArtifactId) : null;

  const timeBudgetMs = activeEncounter?.timeBudgetMs ?? 90_000;
  const remainingMs = Math.max(0, timeBudgetMs - deadlineElapsedMs);
  const progressRatio = Math.min(1, deadlineElapsedMs / Math.max(1, timeBudgetMs));
  const currentElevatorFloor = Math.min(20, Math.max(1, Math.round(1 + progressRatio * 19)));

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

  return (
    <div className="hud-layer">
      {/* TOP CINEMA STRIP */}
      <header className="cinema-top">
        {/* TOP-LEFT: Borderless Cinema Prompt + Objective Feed OR Minimal Brass NPC Strip */}
        <div className="cinema-top-left">
          {!activeEncounter ? (
            <>
              <div className="cinema-prompt">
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
                    Gather intel &amp; board the APEX Elevator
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
            <>
              <div className="cinema-prompt">
                <strong>{activeBoss?.name}</strong> — {activeBoss?.challengeInstructions}
              </div>

              {showNpcMeters && activeEncounter && (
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
              )}
            </>
          )}
        </div>

        {/* TOP-RIGHT: Ultra-Slim Borderless Cinema Status Strip */}
        <div className="cinema-top-right hud-interactive">
          {isEncounterActive && activeEncounter && activeBoss ? (
            <>
              <span style={{ color: remainingMs < 15_000 ? '#fca5a5' : 'var(--brass-bright)', fontWeight: 700 }}>
                {activeEncounter.id === 'deadline'
                  ? `FLOOR ${currentElevatorFloor}/20`
                  : `FLOOR ${activeBoss.floor}`}{' '}
                · {formatClock(remainingMs)}
              </span>
              <span className="cinema-strip-sep">·</span>
              <span className={`cinema-live-indicator ${statusInfo.cls}`}>
                <span className={`status-dot ${statusInfo.pulse ? 'pulse' : ''}`} />
                {statusInfo.label}
              </span>
              <span className="cinema-strip-sep">·</span>
            </>
          ) : (
            <>
              <button
                type="button"
                className="cinema-strip-btn active"
                onClick={() => setFloorDirectoryOpen(true)}
              >
                [E] Elevator
              </button>
              <span className="cinema-strip-sep">·</span>
            </>
          )}

          <button
            type="button"
            className="cinema-strip-btn"
            title="Open Casebook (J)"
            onClick={() => setJournalOpen(true)}
          >
            [J] Casebook ({runState.discoveredArtifacts.length}/6)
          </button>

          <span className="cinema-strip-sep">·</span>

          <button
            type="button"
            className={`cinema-strip-btn ${debugDrawerOpen ? 'active' : ''}`}
            title="Decisions Telemetry Trace (D)"
            onClick={() => setDebugDrawerOpen(!debugDrawerOpen)}
          >
            [D] Trace
          </button>

          {isEncounterActive && (
            <>
              <span className="cinema-strip-sep">·</span>
              <button
                type="button"
                className={`cinema-strip-btn ${muted ? 'danger' : ''}`}
                title="Mute / Unmute Mic (M)"
                onClick={toggleMuted}
              >
                [M] {muted ? 'Muted' : 'Mic'}
              </button>
            </>
          )}

          <span className="cinema-strip-sep">·</span>

          <button
            type="button"
            className="cinema-strip-btn"
            title="Settings & Menu (Esc)"
            onClick={() => setSettingsOpen(true)}
          >
            [Esc] Menu
          </button>
        </div>
      </header>

      {/* MIDDLE: COLLAPSIBLE NOIR-BRASS ENCOUNTER DOCK (RIGHT) */}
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
                      <div className="eyebrow">ELEVATOR PITCH PANEL</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        Select up to 3 dossier facts ({selectedFactsLocal.length}/3) and lock pitch.
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                      {CANDIDATE_PROFILE.facts.map((fact) => {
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
                      className={`btn btn-sm ${activeEncounter.pitchSubmitted ? 'btn-teal' : 'btn-primary'}`}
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
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        Project verified Portfolio Exhibits to substantiate your claims.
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
                        No Portfolio Exhibits collected yet. Inspect the Lobby tables or check Casebook.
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
                              {exhibit.evidenceFacts[0]}
                            </div>
                            <button
                              type="button"
                              className={`btn btn-sm ${projected ? 'btn-teal' : 'btn-primary'}`}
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
                    { key: 'efficiency', label: 'Efficiency (Finance)' },
                    { key: 'growth', label: 'Growth (Product)' },
                    { key: 'resilience', label: 'Resilience (Ops)' },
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
                        className={`btn btn-sm ${activeEncounter.hydraSubmitted ? 'btn-teal' : 'btn-primary'}`}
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

      {/* BOTTOM CINEMA ZONE: LOBBY RADAR + PURE DROP-SHADOW SUBTITLES + RAZOR-THIN INPUT BAR */}
      <footer className="cinema-bottom">
        {/* Bottom-Left 96px Circular L.A. Noire Minimap (Lobby only) */}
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

          {/* Pure Drop-Shadow Cinema Subtitles (NO bordered box) */}
          {isEncounterActive && captionsEnabled && latestCaption && (
            <div className="cinema-subtitle-block" aria-live="polite">
              {prevCaption && (
                <div className="cinema-subtitle-prev">
                  <span className={`cinema-subtitle-speaker ${prevCaption.isUser ? 'user' : ''}`}>
                    {prevCaption.speaker}:
                  </span>
                  {prevCaption.text}
                </div>
              )}
              <div className="cinema-subtitle-line">
                <span className={`cinema-subtitle-speaker ${latestCaption.isUser ? 'user' : ''}`}>
                  {latestCaption.speaker}:
                </span>
                {latestCaption.text}
              </div>
            </div>
          )}

          {/* Razor-Thin Translucent Response Bar */}
          {isEncounterActive && (
            <form className="cinema-input-bar hud-interactive" onSubmit={(e) => void handleSendText(e)}>
              {micConsent === 'granted' ? (
                <button
                  type="button"
                  className={`btn btn-sm ${muted ? 'btn-danger' : 'btn-teal'}`}
                  onClick={toggleMuted}
                  title={muted ? 'Unmute Mic (M)' : 'Mute Mic (M)'}
                >
                  {muted ? <MicOff size={13} /> : <Mic size={13} />}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleEnableMicInEncounter()}
                  title="Enable Live Microphone"
                >
                  <Mic size={13} />
                </button>
              )}

              <input
                type="text"
                className="input-text"
                placeholder="Speak live or type your response..."
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                aria-label="Interview response text input"
              />

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setDockExpanded((v) => !v)}
              >
                {dockLabel}
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void finishEncounter()}
              >
                Conclude
              </button>

              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!draftText.trim()}
                aria-label="Send response"
              >
                <Send size={13} />
              </button>
            </form>
          )}
        </div>
      </footer>

      {/* ARTIFACT INSPECTION READER MODAL */}
      {inspectedArtifact && (
        <div
          className="modal-backdrop hud-interactive"
          role="dialog"
          aria-modal="true"
          aria-labelledby="artifact-reader-title"
          onClick={() => setInspectedArtifactId(null)}
        >
          <div
            className="modal-window"
            style={{ width: 'min(540px, 100%)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <div className="eyebrow">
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
                className="btn btn-primary btn-sm"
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
