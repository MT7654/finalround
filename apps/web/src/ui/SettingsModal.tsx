import React from 'react';
import { Server, Settings, Trash2, X } from 'lucide-react';
import type { DifficultyMode } from '@final-round/shared';
import { useGameStore } from '../game/store';

export const SettingsModal: React.FC = () => {
  const {
    runState,
    settingsOpen,
    setSettingsOpen,
    captionsEnabled,
    setCaptionsEnabled,
    bgmEnabled,
    setBgmEnabled,
    reducedMotion,
    setReducedMotion,
    volume,
    setVolume,
    capabilities,
    dispatchEvent,
    clearRunData,
  } = useGameStore();

  if (!settingsOpen) return null;

  const handleModeChange = async (mode: DifficultyMode) => {
    await dispatchEvent('SET_MODE', { mode });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={() => setSettingsOpen(false)}
    >
      <div className="modal-window" style={{ width: 'min(540px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Settings size={18} color="var(--amber)" />
            <div>
              <div className="eyebrow">SYSTEM PREFERENCES // [ESC]</div>
              <h2 id="settings-title" style={{ margin: 0, fontSize: '1.1rem' }}>
                Audio, Accessibility &amp; Session
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close settings"
            onClick={() => setSettingsOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {runState && (
            <div>
              <div className="label-muted" style={{ marginBottom: '0.4rem' }}>
                DIFFICULTY MODE
              </div>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                {(['story', 'standard', 'nightmare', 'relaxed'] as DifficultyMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`btn btn-sm ${runState.mode === m ? 'btn-primary' : ''}`}
                    onClick={() => void handleModeChange(m)}
                  >
                    {m.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: '0.35rem',
                fontSize: '0.82rem',
              }}
            >
              <span className="label-muted">MASTER VOLUME</span>
              <span className="mono">{Math.round(volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--amber)' }}
              aria-label="Master volume"
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                fontSize: '0.86rem',
              }}
            >
              <span>Live Subtitles / Captions</span>
              <input
                type="checkbox"
                checked={captionsEnabled}
                onChange={(e) => setCaptionsEnabled(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: 'var(--amber)' }}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                fontSize: '0.86rem',
              }}
            >
              <span>Lounge Music (Procedural Web Audio)</span>
              <input
                type="checkbox"
                checked={bgmEnabled}
                onChange={(e) => setBgmEnabled(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: 'var(--amber)' }}
              />
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                fontSize: '0.86rem',
              }}
            >
              <span>Reduced Motion</span>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: 'var(--amber)' }}
              />
            </label>
          </div>

          {/* Server Capabilities */}
          <div
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-hairline)',
              background: 'var(--bg-surface)',
            }}
          >
            <div
              className="label-muted"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.45rem' }}
            >
              <Server size={13} /> SERVER CAPABILITIES
            </div>
            {capabilities ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                <span className={`pill ${capabilities.liveVoice ? 'pill-emerald' : ''}`}>
                  Live Voice: {capabilities.liveVoice ? 'ON' : 'FALLBACK'}
                </span>
                <span className={`pill ${capabilities.decisions ? 'pill-emerald' : ''}`}>
                  Decisions API: {capabilities.decisions ? 'ON' : 'FALLBACK'}
                </span>
                <span className={`pill ${capabilities.interactions ? 'pill-emerald' : ''}`}>
                  Interactions: {capabilities.interactions ? 'ON' : 'FALLBACK'}
                </span>
                <span className={`pill ${capabilities.managedAgent ? 'pill-emerald' : ''}`}>
                  Managed Agent: {capabilities.managedAgent ? 'ON' : 'FALLBACK'}
                </span>
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Capabilities unavailable (server offline or initializing).
              </div>
            )}
          </div>

          <div
            style={{
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--border-hairline)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.6rem',
            }}
          >
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Delete current session &amp; return to Title Screen
            </span>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void clearRunData()}
            >
              <Trash2 size={14} /> Clear Run Data
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
