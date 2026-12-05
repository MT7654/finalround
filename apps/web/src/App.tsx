import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { createInitialRun } from '@final-round/shared';
import { SceneCanvas } from './components/SceneCanvas';
import { audioEngine } from './audio/audioEngine';
import { useGameStore } from './game/store';
import { TitleScreen } from './ui/TitleScreen';
import { HudOverlay } from './ui/HudOverlay';
import { JournalModal } from './ui/JournalModal';
import { FloorDirectoryModal } from './ui/FloorDirectoryModal';
import { DecisionsDebugDrawer } from './ui/DecisionsDebugDrawer';
import { ResultScreen } from './ui/ResultScreen';
import { SettingsModal } from './ui/SettingsModal';
import { CareerSetupModal } from './ui/CareerSetupModal';

const noop = () => {};

export const App: React.FC = () => {
  const {
    screen,
    runState,
    error,
    setError,
    reducedMotion,
    journalOpen,
    setJournalOpen,
    floorDirectoryOpen,
    setFloorDirectoryOpen,
    debugDrawerOpen,
    setDebugDrawerOpen,
    settingsOpen,
    setSettingsOpen,
    careerSetupOpen,
    setCareerSetupOpen,
    inspectedArtifactId,
    setInspectedArtifactId,
    toggleMuted,
    dispatchEvent,
  } = useGameStore();

  const [nearbyArtifactId, setNearbyArtifactId] = useState<string | null>(null);
  const [nearPortal, setNearPortal] = useState(false);

  const npcMouthOpenRef = useRef<number>(0);

  // Live 3D APEX Lobby preview state rendered behind the Title Screen
  const titlePreviewRun = useMemo(
    () => createInitialRun('title_preview', 'apex-2026', 'story'),
    []
  );

  useEffect(() => {
    audioEngine.bindMouthOpenRef(npcMouthOpenRef);
  }, []);

  const handleInteractArtifact = useCallback(
    (id: string) => {
      setInspectedArtifactId(id);
      void dispatchEvent('DISCOVER_ARTIFACT', { artifactId: id });
    },
    [dispatchEvent, setInspectedArtifactId]
  );

  const handleOpenFloorDirectory = useCallback(() => {
    setFloorDirectoryOpen(true);
  }, [setFloorDirectoryOpen]);

  // Global keyboard shortcuts (J, M, D/T, E, Escape) — ignored while typing in inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (careerSetupOpen) {
          setCareerSetupOpen(false);
        } else if (screen !== 'playing') {
          return;
        } else if (inspectedArtifactId) {
          setInspectedArtifactId(null);
        } else if (journalOpen) {
          setJournalOpen(false);
        } else if (floorDirectoryOpen) {
          setFloorDirectoryOpen(false);
        } else if (debugDrawerOpen) {
          setDebugDrawerOpen(false);
        } else {
          setSettingsOpen(!settingsOpen);
        }
        return;
      }

      if (screen !== 'playing' || isTyping) return;

      const key = e.key.toLowerCase();
      if (key === 'j') {
        e.preventDefault();
        setJournalOpen(!journalOpen);
      } else if (key === 'm') {
        e.preventDefault();
        toggleMuted();
      } else if (key === 't') {
        e.preventDefault();
        setDebugDrawerOpen(!debugDrawerOpen);
      } else if (key === 'e') {
        if (nearbyArtifactId) {
          e.preventDefault();
          handleInteractArtifact(nearbyArtifactId);
        } else if (nearPortal) {
          e.preventDefault();
          handleOpenFloorDirectory();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    careerSetupOpen,
    inspectedArtifactId,
    journalOpen,
    floorDirectoryOpen,
    debugDrawerOpen,
    settingsOpen,
    nearbyArtifactId,
    nearPortal,
    setCareerSetupOpen,
    setInspectedArtifactId,
    setJournalOpen,
    setFloorDirectoryOpen,
    setDebugDrawerOpen,
    setSettingsOpen,
    toggleMuted,
    handleInteractArtifact,
    handleOpenFloorDirectory,
  ]);

  const isPlaying = screen === 'playing' && Boolean(runState);
  const activeRunState = isPlaying && runState ? runState : titlePreviewRun;
  const activeEncStage =
    isPlaying && runState?.currentEncounter
      ? runState.encounters[runState.currentEncounter]?.stage
      : null;
  const inActiveInterview =
    Boolean(isPlaying && runState?.currentEncounter) &&
    activeEncStage !== 'passed' &&
    activeEncStage !== 'retry';
  const shouldPlayBgm = !inActiveInterview;

  // Play noir acid-jazz lounge BGM outside active interviews; fade out automatically during interviews
  useEffect(() => {
    audioEngine.setBgmActive(shouldPlayBgm);
  }, [shouldPlayBgm]);

  // Unlock browser Web Audio on the very first user gesture so lounge BGM starts immediately
  useEffect(() => {
    const unlock = () => {
      audioEngine.unlockPlayback();
      audioEngine.setBgmActive(shouldPlayBgm);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [shouldPlayBgm]);

  return (
    <div className={`app-root ${reducedMotion ? 'reduced-motion' : ''}`}>
      {/* Continuous 3D Canvas — live APEX Lobby renders right behind the Title Screen */}
      <div className="scene-layer">
        <SceneCanvas
          runState={activeRunState}
          nearbyArtifactId={isPlaying ? nearbyArtifactId : null}
          onNearbyArtifactChange={isPlaying ? setNearbyArtifactId : noop}
          onNearPortalChange={isPlaying ? setNearPortal : noop}
          onInteractArtifact={isPlaying ? handleInteractArtifact : noop}
          onOpenFloorDirectory={isPlaying ? handleOpenFloorDirectory : noop}
          npcMouthOpenRef={npcMouthOpenRef}
          reducedMotion={reducedMotion}
        />
      </div>

      {/* Subtle Noir Cinema Vignette */}
      <div className="noir-vignette" aria-hidden="true" />

      {!isPlaying ? (
        <TitleScreen />
      ) : (
        <>
          <HudOverlay
            nearbyArtifactId={nearbyArtifactId}
            nearPortal={nearPortal}
            onInspectArtifact={handleInteractArtifact}
          />

          <JournalModal />
          <FloorDirectoryModal />
          <DecisionsDebugDrawer />
          <ResultScreen />
          <SettingsModal />
        </>
      )}

      {/* Career Mode Setup Modal — accessible from both Title Screen and Lobby HUD */}
      <CareerSetupModal />

      {error && isPlaying && (
        <div className="error-banner" role="alert">
          <AlertTriangle size={15} />
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ color: '#fee2e2', minWidth: 26, minHeight: 26 }}
            aria-label="Dismiss error"
            onClick={() => setError(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
