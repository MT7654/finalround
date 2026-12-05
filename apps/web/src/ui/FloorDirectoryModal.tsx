import React from 'react';
import { ArrowUpRight, Building2, Lock, Trophy, X } from 'lucide-react';
import { BOSSES, type EncounterId } from '@final-round/shared';
import { useGameStore } from '../game/store';

const FLOOR_ORDER: EncounterId[] = [
  'deadline',
  'doubtfire',
  'hydra',
  'gatekeeper',
  'knowitall',
  'nobody',
];

export const FloorDirectoryModal: React.FC = () => {
  const { runState, floorDirectoryOpen, setFloorDirectoryOpen, enterEncounter } = useGameStore();

  if (!floorDirectoryOpen || !runState) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="floor-directory-title"
      onClick={() => setFloorDirectoryOpen(false)}
    >
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <Building2 size={20} color="var(--amber)" />
            <div>
              <div className="eyebrow">APEX EXPRESS ELEVATOR</div>
              <h2 id="floor-directory-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                Executive Floor Directory
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close floor directory"
            onClick={() => setFloorDirectoryOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <p style={{ margin: '0 0 0.3rem', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            Select an executive floor to launch your interview encounter. Discovered Lobby intel:{' '}
            <strong className="mono" style={{ color: 'var(--amber)' }}>
              {runState.discoveredArtifacts.length} / 6
            </strong>
          </p>

          {FLOOR_ORDER.map((id) => {
            const boss = BOSSES[id];
            const enc = runState.encounters[id];
            const playable = boss.implemented && enc && enc.stage !== 'locked';
            const bestRank = enc?.bestRank;

            return (
              <div key={id} className={`floor-card ${playable ? 'playable' : 'locked'}`}>
                <div className="floor-number">F{boss.floor}</div>

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.98rem' }}>{boss.name}</strong>
                    <span className="pill">{boss.archetype}</span>
                    {bestRank && (
                      <span
                        className={`pill ${
                          bestRank === 'RETRY' ? 'pill-crimson' : 'pill-emerald'
                        }`}
                      >
                        <Trophy size={11} /> BEST: {bestRank}
                      </span>
                    )}
                    {!playable && (
                      <span className="pill">
                        <Lock size={11} /> Locked — Unavailable in this hackathon build
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.22rem' }}>
                    {boss.title} · <span className="mono">{boss.arenaName}</span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    {boss.tagline}
                  </div>
                </div>

                <div>
                  {playable ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void enterEncounter(id)}
                    >
                      Board Floor {boss.floor}
                      <ArrowUpRight size={14} />
                    </button>
                  ) : (
                    <button type="button" className="btn btn-sm" disabled>
                      <Lock size={13} /> Locked
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
