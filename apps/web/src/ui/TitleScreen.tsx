import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, Keyboard, Mic, MicOff, Play, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { CANDIDATE_PROFILE, type DifficultyMode } from '@final-round/shared';
import { audioEngine } from '../audio/audioEngine';
import { useGameStore } from '../game/store';

const DIFFICULTY_CYCLE: DifficultyMode[] = ['relaxed', 'standard', 'nightmare', 'story'];

const DIFFICULTY_LABELS: Record<DifficultyMode, string> = {
  relaxed: 'WARM-UP',
  standard: 'STANDARD',
  nightmare: 'NIGHTMARE',
  story: 'STORY',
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
    setCareerSetupOpen,
  } = useGameStore();

  const [selectedMode, setSelectedMode] = useState<DifficultyMode>('relaxed');
  const [micDrawerOpen, setMicDrawerOpen] = useState(false);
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

  const handleOpenCareerMode = () => {
    stopMicPreview();
    setCareerSetupOpen(true);
  };

  const handleStartStoryVoice = async () => {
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

  const handleStartStoryText = async () => {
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

  const savedExists = hasSavedRun();

  return (
    <div className="noir-title-overlay">
      <div className="noir-grain" aria-hidden="true" />
      <div className="p5-title-slash" aria-hidden="true" />

      <aside className="noir-menu-column" style={{ width: 'min(540px, 100%)' }}>
        <div>
          <div className="noir-title-brand" style={{ marginBottom: '1.5rem' }}>
            <div className="eyebrow" style={{ color: '#ff3b3f' }}>
              APEX DYNAMICS // INTERVIEW BOSS BATTLE SIMULATOR
            </div>
            <h1 className="noir-title-main">
              FINAL <span>ROUND</span>
            </h1>
            <div className="noir-brass-rule" />
            <div className="noir-title-sub">SIX INTERVIEWS · ONE JOB · ZERO FLUFF</div>
          </div>

          {/* Two Clear Coexisting Entry Cards */}
          <div className="p5-entry-grid">
            {/* 1. Primary Career Mode Entry */}
            <button
              type="button"
              className="p5-entry-card career-primary"
              disabled={loading}
              onClick={handleOpenCareerMode}
            >
              <span className="p5-entry-tag">
                <Sparkles size={10} style={{ verticalAlign: '-1px', marginRight: '0.25rem' }} />
                RECOMMENDED · CAREER MODE
              </span>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <strong style={{ fontSize: '1.08rem', letterSpacing: '0.02em' }}>
                  Prepare for a Real Interview (Career Mode)
                </strong>
                <Briefcase size={18} color="#ffd43b" />
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.32rem', lineHeight: 1.45 }}>
                Paste any job posting to build a private, editable rehearsal across all 3 bosses
                with Warm-up pacing and optional grounding check-in.
              </div>
            </button>

            {/* 2. Quick Play APEX Story Campaign */}
            <div className="p5-entry-card" style={{ cursor: 'default' }}>
              <span className="p5-entry-tag story">QUICK PLAY · STORY CAMPAIGN</span>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <strong style={{ fontSize: '1rem' }}>APEX Dynamics Story Campaign</strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleCycleDifficulty}
                  title="Cycle difficulty mode"
                >
                  MODE: {DIFFICULTY_LABELS[selectedMode]}
                </button>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', margin: '0.28rem 0 0.7rem', lineHeight: 1.4 }}>
                Play as {CANDIDATE_PROFILE.name} in the fictional APEX Lobby. Explore 6 intel files
                and challenge Mr. Deadline, Ms. Doubtfire, and the Hydra Panel.
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={loading}
                  onClick={() => void handleStartStoryVoice()}
                >
                  <Mic size={13} /> {loading ? 'Starting...' : 'Play (Voice)'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={loading}
                  onClick={() => void handleStartStoryText()}
                >
                  <Keyboard size={13} /> Play (Text Mode)
                </button>
              </div>
            </div>
          </div>

          {/* Compact Utility Menu Links */}
          <nav className="noir-menu-list" aria-label="Session utilities">
            {savedExists && (
              <button
                type="button"
                className="noir-menu-item"
                disabled={loading}
                onClick={() => void handleContinue()}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <RotateCcw size={14} /> CONTINUE SAVED CASE
                </span>
                <span className="noir-menu-meta">RESUME</span>
              </button>
            )}

            <button
              type="button"
              className={`noir-menu-item ${micDrawerOpen ? 'active' : ''}`}
              onClick={() => void handleToggleMicCheck()}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <Play size={13} /> AUDIO &amp; MIC CHECK
              </span>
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
          </nav>

          {error && (
            <div
              role="alert"
              style={{
                marginTop: '0.7rem',
                padding: '0.55rem 0.75rem',
                borderLeft: '3px solid var(--p5-red)',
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
            ENGINE: {capabilities ? 'GEMINI LIVE + DECISIONS ONLINE' : 'STANDBY'} · TEXT FALLBACK ALWAYS AVAILABLE
          </div>
        </div>
      </aside>
    </div>
  );
};
