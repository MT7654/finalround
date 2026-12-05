import React, { useEffect, useRef, useState } from 'react';
import { MicOff, Volume2 } from 'lucide-react';
import { CANDIDATE_PROFILE, type DifficultyMode } from '@final-round/shared';
import { audioEngine } from '../audio/audioEngine';
import { useGameStore } from '../game/store';

const DIFFICULTY_CYCLE: DifficultyMode[] = ['story', 'standard', 'nightmare', 'relaxed'];

const DIFFICULTY_LABELS: Record<DifficultyMode, string> = {
  story: 'STORY',
  standard: 'STANDARD',
  nightmare: 'NIGHTMARE',
  relaxed: 'RELAXED',
};

export const TitleScreen: React.FC = () => {
  const {
    initNewRun,
    resumeRun,
    hasSavedRun,
    loading,
    error,
    micConsent,
    setMicConsent,
    capabilities,
    fetchCapabilities,
  } = useGameStore();

  const [selectedMode, setSelectedMode] = useState<DifficultyMode>('story');
  const [micDrawerOpen, setMicDrawerOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [testingMic, setTestingMic] = useState(false);
  const stopTestRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void fetchCapabilities();
    return () => {
      stopTestRef.current?.();
    };
  }, [fetchCapabilities]);

  const stopMicPreview = () => {
    stopTestRef.current?.();
    stopTestRef.current = null;
    setTestingMic(false);
    setMicLevel(0);
  };

  const handleStartVoice = async () => {
    setMicError(null);
    stopMicPreview();
    const perm = await audioEngine.requestMicPermission();
    if (perm.granted) {
      setMicConsent('granted');
    } else {
      setMicConsent('text_only');
      setMicError(perm.error ?? 'Microphone unavailable — starting in Text Mode.');
    }
    await initNewRun(selectedMode);
  };

  const handleStartText = async () => {
    stopMicPreview();
    setMicConsent('text_only');
    await initNewRun(selectedMode);
  };

  const handleContinue = async () => {
    stopMicPreview();
    await resumeRun();
  };

  const handleCycleDifficulty = () => {
    const idx = DIFFICULTY_CYCLE.indexOf(selectedMode);
    setSelectedMode(DIFFICULTY_CYCLE[(idx + 1) % DIFFICULTY_CYCLE.length]);
  };

  const handleToggleMicCheck = async () => {
    if (micDrawerOpen) {
      stopMicPreview();
      setMicDrawerOpen(false);
      return;
    }
    setBriefingOpen(false);
    setMicDrawerOpen(true);
    setMicError(null);
    const res = await audioEngine.requestMicPermission();
    if (!res.granted) {
      setMicConsent('denied');
      setMicError(res.error ?? 'Microphone access denied. You can play in Text Mode.');
      return;
    }
    setMicConsent('granted');
    setTestingMic(true);
    stopTestRef.current = audioEngine.startMicLevelTest((level) => {
      setMicLevel(level);
    });
  };

  const handleToggleBriefing = () => {
    if (!briefingOpen) {
      stopMicPreview();
      setMicDrawerOpen(false);
    }
    setBriefingOpen((prev) => !prev);
  };

  const savedExists = hasSavedRun();

  return (
    <div className="noir-title-overlay">
      <div className="noir-grain" aria-hidden="true" />

      <aside className="noir-menu-column">
        <div>
          <div className="noir-title-brand">
            <div className="eyebrow">APEX DYNAMICS // CASE NO. 2026-AR</div>
            <h1 className="noir-title-main">
              FINAL <span>ROUND</span>
            </h1>
            <div className="noir-brass-rule" />
            <div className="noir-title-sub">SIX INTERVIEWS · ONE JOB</div>
          </div>

          <nav className="noir-menu-list" aria-label="Main Menu">
            <button
              type="button"
              className="noir-menu-item primary"
              disabled={loading}
              onClick={() => void handleStartVoice()}
            >
              <span>{loading ? 'INITIALIZING CASE...' : 'NEW CAMPAIGN (VOICE)'}</span>
              <span className="noir-menu-meta">LIVE MIC</span>
            </button>

            <button
              type="button"
              className="noir-menu-item"
              disabled={loading}
              onClick={() => void handleStartText()}
            >
              <span>NEW CAMPAIGN (TEXT MODE)</span>
              <span className="noir-menu-meta">KEYBOARD</span>
            </button>

            {savedExists && (
              <button
                type="button"
                className="noir-menu-item"
                disabled={loading}
                onClick={() => void handleContinue()}
              >
                <span>CONTINUE CASE</span>
                <span className="noir-menu-meta">SAVED RUN</span>
              </button>
            )}

            <button
              type="button"
              className="noir-menu-item"
              onClick={handleCycleDifficulty}
            >
              <span>DIFFICULTY</span>
              <span className="noir-menu-meta">{DIFFICULTY_LABELS[selectedMode]}</span>
            </button>

            <button
              type="button"
              className={`noir-menu-item ${micDrawerOpen ? 'active' : ''}`}
              onClick={() => void handleToggleMicCheck()}
            >
              <span>AUDIO &amp; MIC CHECK</span>
              <span className="noir-menu-meta">
                {micConsent === 'granted' ? 'READY' : micConsent === 'denied' ? 'BLOCKED' : 'TEST'}
              </span>
            </button>

            {micDrawerOpen && (
              <div className="noir-inline-drawer">
                {testingMic ? (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.72rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Volume2 size={13} color="var(--brass)" /> Speak to test input level
                      </span>
                      <span className="mono">{Math.round(micLevel * 100)}%</span>
                    </div>
                    <div className="mic-meter-track">
                      <div
                        className="mic-meter-fill"
                        style={{ width: `${Math.min(100, Math.round(micLevel * 100))}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    {micError ? (
                      <span style={{ color: '#fca5a5', display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                        <MicOff size={13} /> {micError}
                      </span>
                    ) : (
                      'Checking microphone status...'
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className={`noir-menu-item ${briefingOpen ? 'active' : ''}`}
              onClick={handleToggleBriefing}
            >
              <span>CASE BRIEFING</span>
              <span className="noir-menu-meta">{briefingOpen ? 'HIDE' : 'OPEN'}</span>
            </button>

            {briefingOpen && (
              <div className="noir-inline-drawer" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                <div style={{ color: 'var(--brass-bright)', fontWeight: 600, marginBottom: '0.3rem' }}>
                  CANDIDATE: {CANDIDATE_PROFILE.name.toUpperCase()}
                </div>
                <p style={{ margin: '0 0 0.45rem' }}>
                  Move through the <strong>APEX Lobby</strong> (<span className="mono">WASD</span>)
                  and press <span className="mono">E</span> to inspect case files and collect
                  verified Portfolio Exhibits.
                </p>
                <p style={{ margin: 0 }}>
                  Board the <strong>APEX Elevator</strong> to face Mr. Deadline (F20), Ms. Doubtfire
                  (F42), and the Three-Headed Hydra (F55). Substantiate every claim — never inflate
                  facts.
                </p>
              </div>
            )}
          </nav>

          {error && (
            <div
              role="alert"
              style={{
                marginTop: '0.8rem',
                padding: '0.55rem 0.75rem',
                borderLeft: '2px solid var(--crimson)',
                background: 'rgba(127, 29, 29, 0.55)',
                color: '#fecaca',
                fontSize: '0.76rem',
              }}
            >
              {error}
            </div>
          )}
        </div>

        <div className="noir-title-footer">
          <div>
            CANDIDATE: {CANDIDATE_PROFILE.name.toUpperCase()} · ASSOC. PRODUCT &amp; OPS STRATEGIST
          </div>
          <div>
            ENGINE: {capabilities ? 'GEMINI LIVE + DECISIONS ONLINE' : 'STANDBY'} · TEXT FALLBACK ALWAYS AVAILABLE
          </div>
        </div>
      </aside>
    </div>
  );
};
