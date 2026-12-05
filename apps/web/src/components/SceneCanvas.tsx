import React from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { RunState } from '@final-round/shared';
import { preloadGameModels } from './GlbModel';
import { LobbyScene } from '../scenes/LobbyScene';
import { DeadlineElevatorScene } from '../scenes/DeadlineElevatorScene';
import { DoubtfireCourtroomScene } from '../scenes/DoubtfireCourtroomScene';
import { HydraWarRoomScene } from '../scenes/HydraWarRoomScene';

preloadGameModels();

export interface SceneCanvasProps {
  runState: RunState;
  nearbyArtifactId: string | null;
  onNearbyArtifactChange: (id: string | null) => void;
  onNearPortalChange: (near: boolean) => void;
  onInteractArtifact: (id: string) => void;
  onOpenFloorDirectory: () => void;
  npcMouthOpenRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

export function SceneCanvas({
  runState,
  nearbyArtifactId,
  onNearbyArtifactChange,
  onNearPortalChange,
  onInteractArtifact,
  onOpenFloorDirectory,
  npcMouthOpenRef,
  reducedMotion,
}: SceneCanvasProps) {
  const scene = runState.currentScene;
  const deadlineEncounter = runState.encounters['deadline'];
  const doubtfireEncounter = runState.encounters['doubtfire'];
  const hydraEncounter = runState.encounters['hydra'];

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ fov: 46, near: 0.1, far: 120, position: [0, 2.8, 9.5] }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
        }}
      >
        {scene === 'lobby' && (
          <LobbyScene
            runState={runState}
            discoveredArtifacts={runState.discoveredArtifacts}
            nearbyArtifactId={nearbyArtifactId}
            onNearbyArtifactChange={onNearbyArtifactChange}
            onNearPortalChange={onNearPortalChange}
            onInteractArtifact={onInteractArtifact}
            onOpenFloorDirectory={onOpenFloorDirectory}
            reducedMotion={reducedMotion}
          />
        )}

        {scene === 'deadline' && deadlineEncounter && (
          <DeadlineElevatorScene
            encounter={deadlineEncounter}
            npcMouthOpenRef={npcMouthOpenRef}
            reducedMotion={reducedMotion}
          />
        )}

        {scene === 'doubtfire' && doubtfireEncounter && (
          <DoubtfireCourtroomScene
            encounter={doubtfireEncounter}
            npcMouthOpenRef={npcMouthOpenRef}
            reducedMotion={reducedMotion}
          />
        )}

        {scene === 'hydra' && hydraEncounter && (
          <HydraWarRoomScene
            runState={runState}
            encounter={hydraEncounter}
            npcMouthOpenRef={npcMouthOpenRef}
            reducedMotion={reducedMotion}
          />
        )}
      </Canvas>
    </div>
  );
}
