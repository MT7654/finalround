import React, { useEffect, useRef, useState } from 'react';
import { Briefcase, Mic, MicOff, Play, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { audioEngine } from '../audio/audioEngine';
import { useGameStore } from '../game/store';

const SHOWCASE_BOSSES = [
  {
    id: 'deadline',
    floor: 'F20',
    name: 'MR. DEADLINE',
    archetype: 'THE INTERRUPTER',
    portrait: '/portraits/deadline.png',
    quote: '“You have twenty floors. Skip the fluff — prove you can ship under pressure.”',
    accent: '#ff2a2a',
  },
  {
    id: 'doubtfire',
    floor: 'F42',
    name: 'MS. DOUBTFIRE',
    archetype: 'THE PROSECUTOR',
    portrait: '/portraits/doubtfire.png',
    quote: '“Every claim on your resume is on trial. Show me concrete evidence, not adjectives.”',
    accent: '#d4a24c',
  },
  {
    id: 'marcus_margin',
    floor: 'F55',
    name: 'HYDRA PANEL',
    archetype: 'THREE-WAY TRADE-OFF',
    portrait: '/portraits/marcus_margin.png',
    quote: '“Three executives, one $100k budget. Satisfy cost, growth, and stability — or walk.”',
    accent: '#e63946',
  },
];

export const TitleScreen: React.FC = () => {
  const {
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

  const [showcaseIdx, setShowcaseIdx] = useState(0);
  const [micDrawerOpen, setMicDrawerOpen] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [testingMic, setTestingMic] = useState(false);
  const stopTestRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void fetchCapabilities();
    const timer = window.setInterval(() => {
      setShowcaseIdx((i) => (i + 1) % SHOWCASE_BOSSES.length);
    }, 6000);
    return () => {
      window.clearInterval(timer);
      stopTestRef.current?.();
    };
  }, [fetchCapabilities]);

  const stopMicPreview = () => {
    stopTestRef.current?.();
    stopTestRef.current = null;
    setTestingMic(false);
    setMicLevel(0);
  };

  const handleOpenCareerMode = async (withMic: boolean) => {
    stopMicPreview();
    audioEngine.unlockPlayback();
    if (withMic) {
      const perm = await audioEngine.requestMicPermission();
      setMicConsent(perm.granted ? 'granted' : 'text_only');
    } else {
      setMicConsent('text_only');
    }
    setCareerSetupOpen(true);
  };

  const handleContinue = async () => {
    stopMicPreview();
    audioEngine.unlockPlayback();
    await resumeRun();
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
      setMicError(res.error ?? 'Microphone access denied. You can still play in Text Mode.');
      return;
    }
    setMicConsent('granted');
    setTestingMic(true);
    stopTestRef.current = audioEngine.startMicLevelTest((level) => {
      setMicLevel(level);
    });
  };

  const savedExists = hasSavedRun();
  const boss = SHOWCASE_BOSSES[showcaseIdx];

  return (
    <div className="noir-title-overlay" style={{ justifyContent: 'space-between', alignItems: 'stretch' }}>
      <div className="noir-grain" aria-hidden="true" />
      <div className="p5-title-slash" aria-hidden="true" />

      {/* Left Column — Unified Career Coach Entry */}
      <aside className="noir-menu-column" style={{ width: 'min(540px, 100%)', zIndex: 2 }}>
        <div>
          <div className="noir-title-brand" style={{ marginBottom: '1.6rem' }}>
            <div className="eyebrow" style={{ color: '#ff3b3f' }}>
              CAREER COACH // 3D INTERVIEW BOSS SIMULATOR
            </div>
            <h1 className="noir-title-main">
              FINAL <span>ROUND</span>
            </h1>
            <div className="noir-brass-rule" />
            <div className="noir-title-sub">THREE BOSSES · YOUR REAL ROLE · ZERO FLUFF</div>
          </div>

          <div className="p5-entry-grid">
            <div className="p5-entry-card career-primary" style={{ cursor: 'default' }}>
              <span className="p5-entry-tag">
                <Sparkles size={10} style={{ verticalAlign: '-1px', marginRight: '0.25rem' }} />
                CAREER COACH MODE · 2 FAST STEPS
              </span>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <strong style={{ fontSize: '1.15rem', letterSpacing: '0.02em' }}>
                  Prepare for Your Real Interview
                </strong>
                <Briefcase size={19} color="#ffd43b" />
              </div>
              <div
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--text-secondary)',
                  margin: '0.45rem 0 0.95rem',
                  lineHeight: 1.5,
                }}
              >
                Paste any job description to transform the 3D Lobby, environmental intel files,
                and all 3 live-voiced executive bosses into a private, low-stakes rehearsal for
                the role you actually want.
              </div>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-p5-crimson"
                  disabled={loading}
                  onClick={() => void handleOpenCareerMode(true)}
                >
                  <Mic size={14} /> Start with Live Voice
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={loading}
                  onClick={() => void handleOpenCareerMode(false)}
                >
                  Start in Text Mode
                </button>
              </div>
            </div>
          </div>

          {/* Utility Menu Links */}
          <nav className="noir-menu-list" aria-label="Session utilities">
            {savedExists && (
              <button
                type="button"
                className="noir-menu-item"
                disabled={loading}
                onClick={() => void handleContinue()}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <RotateCcw size={14} /> CONTINUE SAVED REHEARSAL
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
            <div style={{ marginTop: '0.9rem', fontSize: '0.78rem', color: '#fca5a5' }}>{error}</div>
          )}
        </div>

        {/* Bottom engine status strip */}
        <div className="noir-title-footer">
          <span>
            ENGINE:{' '}
            <strong>
              {capabilities?.liveVoice || capabilities?.decisions ? 'GEMINI LIVE + DECISIONS' : 'CONNECTING...'}
            </strong>
          </span>
          <span>WARM-UP DEFAULT · PRIVATE SESSION</span>
        </div>
      </aside>

      {/* Right Stage — Persona 5 × Noir Boss Showcase (fills right half with dramatic cast art) */}
      <section
        aria-label="Featured Interviewers"
        style={{
          flex: 1,
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '2.5rem 3rem 2.5rem 1.5rem',
          zIndex: 2,
          pointerEvents: 'auto',
          overflow: 'hidden',
        }}
      >
        {/* Dramatic Persona 5 Crimson Diagonal Backdrop Band */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: '8% -10% 8% 5%',
            background:
              'linear-gradient(125deg, rgba(230, 25, 46, 0.22) 0%, rgba(12, 12, 16, 0.72) 55%, rgba(212, 162, 76, 0.14) 100%)',
            transform: 'skewX(-10deg)',
            borderLeft: '4px solid #ff2a2a',
            borderRight: '2px solid rgba(255, 255, 255, 0.18)',
            boxShadow: '0 24px 70px rgba(0, 0, 0, 0.65)',
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            position: 'relative',
            width: 'min(480px, 100%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '1.1rem',
          }}
        >
          {/* Tilted Floor + Boss Nameplate */}
          <div
            style={{
              alignSelf: 'flex-start',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.6rem',
              background: '#09090d',
              border: '2px solid #ffffff',
              boxShadow: `6px 6px 0 ${boss.accent}`,
              padding: '0.35rem 0.9rem',
              transform: 'skewX(-8deg)',
            }}
          >
            <span
              className="mono"
              style={{
                background: boss.accent,
                color: '#09090d',
                fontWeight: 900,
                padding: '0.1rem 0.45rem',
                fontSize: '0.78rem',
              }}
            >
              {boss.floor}
            </span>
            <strong style={{ fontSize: '0.96rem', letterSpacing: '0.08em', color: '#fff' }}>
              {boss.name}
            </strong>
            <span style={{ fontSize: '0.7rem', color: '#ffd43b', letterSpacing: '0.08em' }}>
              // {boss.archetype}
            </span>
          </div>

          {/* Illustrated Portrait Frame */}
          <div
            style={{
              width: 'min(360px, 78vw)',
              aspectRatio: '1 / 1',
              background: '#09090d',
              border: '3px solid #ffffff',
              boxShadow: `12px 12px 0 ${boss.accent}, 0 24px 60px rgba(0,0,0,0.85)`,
              clipPath: 'polygon(3% 0%, 100% 2%, 97% 100%, 0% 98%)',
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            <img
              key={boss.id}
              src={boss.portrait}
              alt={`${boss.name} portrait`}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
              }}
            />
          </div>

          {/* Jagged Comic Quote Box */}
          <div
            style={{
              width: '100%',
              background: '#09090d',
              border: '2px solid #ffffff',
              boxShadow: '6px 6px 0 #ff2a2a',
              padding: '0.85rem 1.15rem',
              transform: 'skewX(-4deg)',
              color: '#f5f5f5',
              fontSize: '0.88rem',
              lineHeight: 1.45,
              fontStyle: 'italic',
            }}
          >
            {boss.quote}
          </div>

          {/* Boss Switcher Pills */}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {SHOWCASE_BOSSES.map((b, idx) => (
              <button
                key={b.id}
                type="button"
                className={`btn btn-sm ${idx === showcaseIdx ? 'btn-p5-crimson' : ''}`}
                onClick={() => setShowcaseIdx(idx)}
              >
                {b.floor} · {b.name}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
