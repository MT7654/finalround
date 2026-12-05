import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import { getArtifactById, type EncounterState } from '@final-round/shared';
import { GlbModel } from '../components/GlbModel';
import { StylizedHumanoid } from '../characters/StylizedHumanoid';
import {
  getFrostedGlassTexture,
  getMahoganyWoodTexture,
  getParquetFloorTextures,
  getWainscotingWallTexture,
} from './noirTextures';

interface NoirVenetianWindowProps {
  position: [number, number, number];
  rotationY: number;
  frostedTex: THREE.CanvasTexture;
}

function NoirVenetianWindow({ position, rotationY, frostedTex }: NoirVenetianWindowProps) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Mahogany window casing */}
      <mesh>
        <boxGeometry args={[2.1, 4.4, 0.14]} />
        <meshStandardMaterial color="#2a150c" roughness={0.48} />
      </mesh>
      {/* Cool moonlit frosted glass */}
      <mesh position={[0, 0, 0.08]}>
        <planeGeometry args={[1.82, 4.1]} />
        <meshStandardMaterial
          map={frostedTex}
          color="#8fb6db"
          emissive="#5b7fa6"
          emissiveIntensity={0.65}
          roughness={0.22}
        />
      </mesh>
      {/* Venetian blind shadow slats */}
      {Array.from({ length: 14 }).map((_, i) => (
        <mesh key={i} position={[0, -1.8 + i * 0.28, 0.095]} rotation={[0.35, 0, 0]}>
          <boxGeometry args={[1.84, 0.06, 0.04]} />
          <meshStandardMaterial color="#18120e" roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

export interface DoubtfireCourtroomSceneProps {
  encounter: EncounterState;
  npcMouthOpenRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

export function DoubtfireCourtroomScene({
  encounter,
  npcMouthOpenRef,
  reducedMotion,
}: DoubtfireCourtroomSceneProps) {
  const { camera } = useThree();
  const beamRef = useRef<THREE.Mesh>(null);
  const screenGlowRef = useRef<THREE.Mesh>(null);

  const { floorMap, floorRoughness, wallTex, frostedTex, woodTex } = useMemo(() => {
    const parquet = getParquetFloorTextures();
    const fMap = parquet.map.clone();
    fMap.needsUpdate = true;
    fMap.repeat.set(6, 6);

    const fRough = parquet.roughnessMap.clone();
    fRough.needsUpdate = true;
    fRough.repeat.set(6, 6);

    const wTex = getWainscotingWallTexture().clone();
    wTex.needsUpdate = true;
    wTex.repeat.set(4, 1);

    return {
      floorMap: fMap,
      floorRoughness: fRough,
      wallTex: wTex,
      frostedTex: getFrostedGlassTexture(),
      woodTex: getMahoganyWoodTexture(),
    };
  }, []);

  const npc = encounter.npcs['doubtfire'] ?? Object.values(encounter.npcs)[0];

  const activeExhibit = useMemo(() => {
    const ids = encounter.presentedArtifacts;
    if (!ids || ids.length === 0) return null;
    const latestId = ids[ids.length - 1];
    return getArtifactById(latestId) ?? null;
  }, [encounter.presentedArtifacts]);

  const hasExhibit = activeExhibit !== null;
  const screenAccent = hasExhibit ? '#14b8a6' : '#e5a93c';

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    // L.A. Noire Over-the-Shoulder Interrogation Camera Framing
    // Frames Alex Morgan's shoulder in the left foreground looking across at Ms. Doubtfire + Evidence Screen
    const swayX = reducedMotion ? 0 : Math.sin(t * 0.4) * 0.05;
    const swayY = reducedMotion ? 0 : Math.cos(t * 0.52) * 0.025;
    camera.position.lerp(
      new THREE.Vector3(-0.38 + swayX, 1.64 + swayY, 2.22),
      Math.min(1, dt * 5)
    );
    camera.lookAt(0.42, 1.48, -1.9);

    if (beamRef.current && !reducedMotion) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = hasExhibit ? 0.14 + Math.sin(t * 3.0) * 0.03 : 0.05;
    }
    if (screenGlowRef.current && !reducedMotion) {
      const mat = screenGlowRef.current.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = hasExhibit ? 0.9 + Math.sin(t * 2.4) * 0.14 : 0.35;
    }
  });

  const columnPositions: [number, number][] = [
    [-5.2, -5.2],
    [-2.4, -5.6],
    [2.4, -5.6],
    [5.2, -5.2],
  ];

  return (
    <group>
      {/* Warm Neo-Noir Courtroom Atmosphere */}
      <color attach="background" args={['#141110']} />
      <fog attach="fog" args={['#141110', 11, 32]} />

      {/* Warm Chiaroscuro Tungsten + Cool Moonlit Window Fill */}
      <ambientLight intensity={0.34} color="#cbbba6" />
      <hemisphereLight args={['#ffdfb0', '#241a14', 0.42]} />

      {/* Dramatic warm tungsten spotlight on the Mahogany Bench */}
      <spotLight
        position={[0, 7.8, -0.8]}
        angle={0.5}
        penumbra={0.65}
        intensity={95}
        color="#ffdfb0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />

      {/* Twin Emerald-Green Banker's Lamp Lights illuminating Ms. Doubtfire's face! */}
      <pointLight position={[-1.05, 1.55, -1.75]} intensity={10} distance={5} color="#7ce39c" />
      <pointLight position={[1.05, 1.55, -1.75]} intensity={10} distance={5} color="#7ce39c" />

      {/* Cool steel-blue moonlight streaming from tall venetian-blind windows */}
      <pointLight position={[-6.2, 3.6, -1.5]} intensity={20} distance={14} color="#5b7fa6" />
      <pointLight position={[6.2, 3.6, -1.5]} intensity={16} distance={14} color="#5b7fa6" />

      {/* Evidence projector screen teal/amber glow */}
      <pointLight
        position={[2.7, 2.3, -1.1]}
        intensity={hasExhibit ? 16 : 8}
        distance={9}
        color={screenAccent}
      />

      {/* Overhead Volumetric-Style Warm Tungsten Spotlight Cone */}
      <mesh position={[0, 4.1, -1.85]}>
        <coneGeometry args={[2.5, 8.2, 24, 1, true]} />
        <meshBasicMaterial
          color="#ffdfb0"
          transparent
          opacity={0.04}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Checkerboard Parquet Courtroom Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[18, 18]} />
        <meshStandardMaterial
          map={floorMap}
          roughnessMap={floorRoughness}
          roughness={0.54}
          metalness={0.14}
        />
      </mesh>

      {/* Deep Burgundy & Gold Courtroom Runner */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0.25]}>
        <planeGeometry args={[2.5, 6.2]} />
        <meshStandardMaterial color="#3d121a" roughness={0.82} />
      </mesh>

      {/* Mahogany Wainscoting Perimeter Walls */}
      <mesh receiveShadow position={[0, 3.8, -6.2]}>
        <boxGeometry args={[15.5, 7.6, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.7} />
      </mesh>
      <mesh receiveShadow position={[-7.2, 3.8, -0.5]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[14, 7.6, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.7} />
      </mesh>
      <mesh receiveShadow position={[7.2, 3.8, -0.5]} rotation={[0, -Math.PI / 2, 0]}>
        <boxGeometry args={[14, 7.6, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.7} />
      </mesh>

      {/* Tall Frosted Neo-Noir Windows with Venetian-Blind Shadow Slats */}
      <NoirVenetianWindow position={[-6.92, 3.7, -2.5]} rotationY={Math.PI / 2} frostedTex={frostedTex} />
      <NoirVenetianWindow position={[-6.92, 3.7, 1.2]} rotationY={Math.PI / 2} frostedTex={frostedTex} />
      <NoirVenetianWindow position={[6.92, 3.7, -2.5]} rotationY={-Math.PI / 2} frostedTex={frostedTex} />

      {/* Warm Brass Wall Sconces flanking the Bench */}
      {([-3.6, 3.6] as const).map((sx) => (
        <group key={sx} position={[sx, 2.75, -5.9]}>
          <mesh>
            <boxGeometry args={[0.16, 0.34, 0.05]} />
            <meshStandardMaterial color="#c89b4b" metalness={0.85} roughness={0.22} />
          </mesh>
          <mesh position={[0, 0.08, 0.14]}>
            <cylinderGeometry args={[0.08, 0.055, 0.24, 12]} />
            <meshStandardMaterial
              color="#ffdfb0"
              emissive="#ffbe6b"
              emissiveIntensity={1.8}
            />
          </mesh>
          <pointLight position={[0, 0.08, 0.35]} intensity={8} distance={8} color="#ffcb80" />
        </group>
      ))}

      {/* Mahogany Fluted Courtroom Columns */}
      {columnPositions.map(([cx, cz], idx) => (
        <group key={idx} position={[cx, 0, cz]}>
          <mesh castShadow receiveShadow position={[0, 3.8, 0]}>
            <cylinderGeometry args={[0.36, 0.42, 7.6, 12]} />
            <meshStandardMaterial map={woodTex} roughness={0.48} metalness={0.1} />
          </mesh>
          <mesh position={[0, 0.2, 0]}>
            <boxGeometry args={[0.96, 0.4, 0.96]} />
            <meshStandardMaterial color="#1f1009" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Mahogany & Brass Witness Stand Rail in foreground */}
      <group position={[-0.3, 0, 1.05]}>
        <mesh castShadow receiveShadow position={[0, 0.52, 0]}>
          <boxGeometry args={[2.1, 1.04, 0.16]} />
          <meshStandardMaterial map={woodTex} roughness={0.44} metalness={0.12} />
        </mesh>
        <mesh position={[0, 1.06, 0]}>
          <boxGeometry args={[2.22, 0.06, 0.22]} />
          <meshStandardMaterial color="#c89b4b" metalness={0.85} roughness={0.22} />
        </mesh>
      </group>

      {/* L.A. Noire Over-the-Shoulder Foreground Silhouette: Alex Morgan at Witness Stand */}
      <StylizedHumanoid
        preset="player"
        position={[-0.82, -0.02, 1.48]}
        rotation={[0, 2.84, 0]}
        mood="engaged"
        animation="listen"
        showMoodIndicator={false}
        reducedMotion={reducedMotion}
      />

      {/* Blender Bespoke Mahogany Courtroom Bench (with Twin Green Banker's Lamps) */}
      <GlbModel url="/models/courtroom_bench.glb" position={[0, 0, -2.0]} groundAlign />

      {/* Ms. Doubtfire behind the bench */}
      <StylizedHumanoid
        preset="doubtfire"
        position={[0, 0.36, -2.35]}
        rotation={[0, 0, 0]}
        mood={npc?.mood ?? 'skeptical'}
        animation={npc?.animation ?? 'idle'}
        mouthOpenRef={npcMouthOpenRef}
        isSpeaking={npc?.animation === 'speak'}
        reducedMotion={reducedMotion}
      />

      {/* Glowing 3D Evidence Projector Screen beside the bench */}
      <group position={[2.82, 2.22, -1.55]} rotation={[0, -0.46, 0]}>
        <mesh castShadow>
          <boxGeometry args={[2.55, 1.62, 0.1]} />
          <meshStandardMaterial color="#21140e" metalness={0.38} roughness={0.35} />
        </mesh>
        <mesh ref={screenGlowRef} position={[0, 0, 0.045]}>
          <boxGeometry args={[2.44, 1.5, 0.03]} />
          <meshStandardMaterial
            color={hasExhibit ? '#0b2b2c' : '#211910'}
            emissive={screenAccent}
            emissiveIntensity={hasExhibit ? 0.9 : 0.35}
            roughness={0.2}
          />
        </mesh>
        <mesh position={[0, 0, 0.068]}>
          <planeGeometry args={[2.3, 1.36]} />
          <meshBasicMaterial color={hasExhibit ? '#071b1f' : '#12100d'} />
        </mesh>

        <Text
          position={[0, 0.48, 0.08]}
          fontSize={0.11}
          color={screenAccent}
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.1}
        >
          {hasExhibit ? 'VERIFIED PORTFOLIO EXHIBIT' : 'COURTROOM EVIDENCE SCREEN'}
        </Text>
        <Text
          position={[0, 0.18, 0.08]}
          fontSize={0.15}
          maxWidth={2.08}
          textAlign="center"
          color="#f8f4ec"
          anchorX="center"
          anchorY="middle"
        >
          {activeExhibit ? activeExhibit.title : 'AWAITING EXHIBIT'}
        </Text>
        <Text
          position={[0, -0.22, 0.08]}
          fontSize={0.1}
          maxWidth={2.05}
          textAlign="center"
          color={hasExhibit ? '#99f6e4' : '#cbbca6'}
          anchorX="center"
          anchorY="middle"
        >
          {activeExhibit
            ? activeExhibit.evidenceFacts.join('\n')
            : 'Present a Portfolio Exhibit from your Journal to corroborate claims.'}
        </Text>

        {/* Subtle Holographic Projection Beam */}
        <mesh ref={beamRef} position={[0, -1.45, 0.25]} rotation={[0.14, 0, 0]}>
          <coneGeometry args={[1.15, 1.7, 20, 1, true]} />
          <meshBasicMaterial
            color={screenAccent}
            transparent
            opacity={hasExhibit ? 0.14 : 0.05}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>

      {/* Brass & Mahogany Holo-Projector Emitter */}
      <mesh position={[2.82, 0.08, -1.35]} castShadow>
        <cylinderGeometry args={[0.24, 0.34, 0.16, 16]} />
        <meshStandardMaterial
          color="#24160e"
          emissive={screenAccent}
          emissiveIntensity={hasExhibit ? 1.1 : 0.3}
          metalness={0.65}
          roughness={0.28}
        />
      </mesh>
    </group>
  );
}
