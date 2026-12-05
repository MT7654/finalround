import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import type { EncounterState, RunState } from '@final-round/shared';
import { GlbModel } from '../components/GlbModel';
import { StylizedHumanoid, type CharacterPreset } from '../characters/StylizedHumanoid';
import {
  getMahoganyWoodTexture,
  getParquetFloorTextures,
  getWainscotingWallTexture,
} from './noirTextures';

type HydraPillarsLike =
  | string[]
  | { efficiency?: string; growth?: string; resilience?: string }
  | Array<{ label?: string; name?: string }>;

type RunStateWithCareer = RunState & {
  careerPlan?: {
    hydraPillars?: HydraPillarsLike;
  };
};

function resolveHydraPillarLabels(runState?: RunState): [string, string, string] {
  const pillars = (runState as RunStateWithCareer | undefined)?.careerPlan?.hydraPillars;
  if (!pillars) return ['EFFICIENCY', 'GROWTH', 'RESILIENCE'];
  if (Array.isArray(pillars) && pillars.length >= 3) {
    const names = pillars.slice(0, 3).map((item) => {
      if (typeof item === 'string') return item.toUpperCase();
      return (item?.label ?? item?.name ?? '').toUpperCase();
    });
    return [
      names[0] || 'EFFICIENCY',
      names[1] || 'GROWTH',
      names[2] || 'RESILIENCE',
    ];
  }
  if (!Array.isArray(pillars)) {
    return [
      (pillars.efficiency || 'EFFICIENCY').toUpperCase(),
      (pillars.growth || 'GROWTH').toUpperCase(),
      (pillars.resilience || 'RESILIENCE').toUpperCase(),
    ];
  }
  return ['EFFICIENCY', 'GROWTH', 'RESILIENCE'];
}

interface BudgetBarProps {
  label: string;
  value: number;
  color: string;
  position: [number, number, number];
  reducedMotion: boolean;
}

function HolographicBudgetBar({
  label,
  value,
  color,
  position,
  reducedMotion,
}: BudgetBarProps) {
  const barGroupRef = useRef<THREE.Group>(null);
  const labelRef = useRef<THREE.Group>(null);
  const currentHeightRef = useRef(0.45);

  const clamped = THREE.MathUtils.clamp(value, 0, 100);
  const targetHeight = 0.12 + (clamped / 100) * 1.48;

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    currentHeightRef.current = reducedMotion
      ? targetHeight
      : THREE.MathUtils.damp(currentHeightRef.current, targetHeight, 6.5, dt);

    const h = currentHeightRef.current;
    if (barGroupRef.current) {
      barGroupRef.current.scale.y = h;
      barGroupRef.current.position.y = h * 0.5;
    }
    if (labelRef.current) {
      labelRef.current.position.y = h + 0.22;
    }
  });

  return (
    <group position={position}>
      {/* Brass emitter ring on green baize table */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[0.2, 0.26, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} side={THREE.DoubleSide} />
      </mesh>

      {/* Scaled holographic pillar */}
      <group ref={barGroupRef}>
        <mesh>
          <cylinderGeometry args={[0.17, 0.19, 1, 16]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={1.05}
            transparent
            opacity={0.44}
            roughness={0.15}
          />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.08, 0.09, 1, 12]} />
          <meshBasicMaterial color={color} transparent opacity={0.85} />
        </mesh>
      </group>

      {/* Floating readout */}
      <group ref={labelRef} position={[0, targetHeight + 0.22, 0]}>
        <Text
          fontSize={0.14}
          color="#f8f4ec"
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.012}
          outlineColor="#14100d"
        >
          {`$${clamped}k`}
        </Text>
        <Text
          position={[0, -0.15, 0]}
          fontSize={0.085}
          color={color}
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.08}
          outlineWidth={0.008}
          outlineColor="#14100d"
        >
          {label}
        </Text>
      </group>
    </group>
  );
}

interface ExecutiveSeat {
  id: 'marcus_margin' | 'vivian_vision' | 'edward_stability';
  preset: CharacterPreset;
  name: string;
  dept: string;
  color: string;
  position: [number, number, number];
  rotationY: number;
}

const EXECUTIVE_SEATS: ExecutiveSeat[] = [
  {
    id: 'marcus_margin',
    preset: 'marcus_margin',
    name: 'MARCUS MARGIN',
    dept: 'FINANCE · EFFICIENCY',
    color: '#f59e0b',
    position: [-2.25, 0, -1.35],
    rotationY: 0.92,
  },
  {
    id: 'vivian_vision',
    preset: 'vivian_vision',
    name: 'VIVIAN VISION',
    dept: 'PRODUCT · GROWTH',
    color: '#14b8a6',
    position: [0, 0, -2.55],
    rotationY: 0,
  },
  {
    id: 'edward_stability',
    preset: 'edward_stability',
    name: 'EDWARD STABILITY',
    dept: 'OPS · RESILIENCE',
    color: '#8b5cf6',
    position: [2.25, 0, -1.35],
    rotationY: -0.92,
  },
];

export interface HydraWarRoomSceneProps {
  runState?: RunState;
  encounter: EncounterState;
  npcMouthOpenRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

export function HydraWarRoomScene({
  runState,
  encounter,
  npcMouthOpenRef,
  reducedMotion,
}: HydraWarRoomSceneProps) {
  const { camera } = useThree();
  const pillarLabels = useMemo(() => resolveHydraPillarLabels(runState), [runState]);

  const { floorMap, floorRoughness, wallTex, woodTex } = useMemo(() => {
    const parquet = getParquetFloorTextures();
    const fMap = parquet.map.clone();
    fMap.needsUpdate = true;
    fMap.repeat.set(6, 6);

    const fRough = parquet.roughnessMap.clone();
    fRough.needsUpdate = true;
    fRough.repeat.set(6, 6);

    const wTex = getWainscotingWallTexture().clone();
    wTex.needsUpdate = true;
    wTex.repeat.set(8, 1);

    return {
      floorMap: fMap,
      floorRoughness: fRough,
      wallTex: wTex,
      woodTex: getMahoganyWoodTexture(),
    };
  }, []);

  const speakerSpotRef = useRef<THREE.SpotLight>(null);
  const spotTargetObj = useMemo(() => new THREE.Object3D(), []);
  const currentTargetPos = useRef(new THREE.Vector3(0, 1.3, -2.55));
  const currentSpotColor = useRef(new THREE.Color('#ffdfb0'));

  const activeSeat = useMemo(
    () => EXECUTIVE_SEATS.find((s) => s.id === encounter.activeSpeakerId) ?? EXECUTIVE_SEATS[0],
    [encounter.activeSpeakerId]
  );

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    // 1. Dynamic overhead spotlight tracking activeSpeakerId
    const desiredTarget = new THREE.Vector3(
      activeSeat.position[0],
      1.25,
      activeSeat.position[2]
    );
    currentTargetPos.current.lerp(desiredTarget, reducedMotion ? 1 : Math.min(1, dt * 5));
    spotTargetObj.position.copy(currentTargetPos.current);
    spotTargetObj.updateMatrixWorld();

    if (speakerSpotRef.current) {
      speakerSpotRef.current.position.lerp(
        new THREE.Vector3(activeSeat.position[0] * 0.7, 6.2, activeSeat.position[2] * 0.7),
        reducedMotion ? 1 : Math.min(1, dt * 4)
      );
      currentSpotColor.current.lerp(new THREE.Color(activeSeat.color), Math.min(1, dt * 4));
      speakerSpotRef.current.color.copy(currentSpotColor.current);
    }

    // 2. Cinematic war-room framing with subtle speaker-aware pan
    const swayX = reducedMotion ? 0 : Math.sin(t * 0.38) * 0.09;
    const swayY = reducedMotion ? 0 : Math.cos(t * 0.5) * 0.035;
    const focusX = reducedMotion ? 0 : activeSeat.position[0] * 0.14;

    camera.position.lerp(
      new THREE.Vector3(focusX + swayX, 2.34 + swayY, 4.15),
      Math.min(1, dt * 4.5)
    );
    camera.lookAt(focusX * 0.85, 1.18, -0.75);
  });

  const alloc = encounter.hydraAllocation;

  return (
    <group>
      {/* Warm Neo-Noir Boardroom Atmosphere */}
      <color attach="background" args={['#131110']} />
      <fog attach="fog" args={['#131110', 11, 32]} />

      {/* Warm Chiaroscuro Tungsten + Cool Moonlit Fill */}
      <ambientLight intensity={0.36} color="#cbbba6" />
      <hemisphereLight args={['#ffdfb0', '#241b15', 0.45]} />

      {/* Warm tungsten overhead chandelier pool over the green baize war table */}
      <pointLight position={[0, 4.4, 0.2]} intensity={36} distance={15} color="#ffdfb0" />
      {/* Cool steel-blue rim fill from perimeter windows */}
      <pointLight position={[-6.5, 4.0, -3.5]} intensity={14} distance={16} color="#5b7fa6" />
      <pointLight position={[6.5, 4.0, -3.5]} intensity={14} distance={16} color="#5b7fa6" />

      {/* Dynamic Overhead Spotlight tracking activeSpeakerId */}
      <primitive object={spotTargetObj} />
      <spotLight
        ref={speakerSpotRef}
        position={[0, 6.2, -1.6]}
        target={spotTargetObj}
        angle={0.44}
        penumbra={0.65}
        intensity={95}
        color={activeSeat.color}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />

      {/* Circular Checkerboard Parquet Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[9.5, 48]} />
        <meshStandardMaterial
          map={floorMap}
          roughnessMap={floorRoughness}
          roughness={0.52}
          metalness={0.14}
        />
      </mesh>

      {/* Concentric Brushed Brass Floor Inlay Rings */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[3.3, 3.37, 48]} />
        <meshStandardMaterial color="#c89b4b" metalness={0.85} roughness={0.24} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[5.4, 5.45, 48]} />
        <meshStandardMaterial color="#8c6a35" metalness={0.8} roughness={0.28} />
      </mesh>

      {/* Curved Mahogany Wainscoting Perimeter Wall */}
      <mesh position={[0, 3.8, 0]}>
        <cylinderGeometry args={[8.6, 8.6, 7.6, 36, 1, true]} />
        <meshStandardMaterial map={wallTex} roughness={0.7} side={THREE.BackSide} />
      </mesh>

      {/* Mahogany Wall Pilasters & Warm Brass Sconces */}
      {Array.from({ length: 12 }).map((_, i) => {
        const angle = (i / 12) * Math.PI * 2;
        const x = Math.sin(angle) * 8.25;
        const z = -Math.cos(angle) * 8.25;
        return (
          <group key={i} position={[x, 0, z]} rotation={[0, -angle, 0]}>
            <mesh position={[0, 3.8, 0]}>
              <boxGeometry args={[0.38, 7.6, 0.42]} />
              <meshStandardMaterial map={woodTex} roughness={0.48} />
            </mesh>
            {/* Brass Wall Sconce */}
            <mesh position={[0, 2.7, 0.24]}>
              <cylinderGeometry args={[0.07, 0.05, 0.22, 10]} />
              <meshStandardMaterial
                color="#ffdfb0"
                emissive="#ffbe6b"
                emissiveIntensity={1.6}
              />
            </mesh>
          </group>
        );
      })}

      {/* Blender Bespoke Mahogany & Green Baize Circular Hydra War Table */}
      <GlbModel url="/models/hydra_war_table.glb" position={[0, 0, 0]} groundAlign />

      {/* Three Live 3D Holographic $100k Budget Bars rising from the table */}
      <HolographicBudgetBar
        label={pillarLabels[0]}
        value={alloc.efficiency}
        color="#f59e0b"
        position={[-0.82, 0.85, -0.35]}
        reducedMotion={reducedMotion}
      />
      <HolographicBudgetBar
        label={pillarLabels[1]}
        value={alloc.growth}
        color="#14b8a6"
        position={[0, 0.85, -0.82]}
        reducedMotion={reducedMotion}
      />
      <HolographicBudgetBar
        label={pillarLabels[2]}
        value={alloc.resilience}
        color="#8b5cf6"
        position={[0.82, 0.85, -0.35]}
        reducedMotion={reducedMotion}
      />

      {/* Three Distinct Animated Executives in Blender Executive Swivel Chairs */}
      {EXECUTIVE_SEATS.map((seat) => {
        const npc = encounter.npcs[seat.id];
        const isActiveSpeaker = encounter.activeSpeakerId === seat.id;
        return (
          <group key={seat.id} position={seat.position} rotation={[0, seat.rotationY, 0]}>
            {/* Blender Bespoke High-Back Tufted Leather Executive Swivel Chair */}
            <GlbModel
              url="/models/exec_chair.glb"
              position={[0, 0, -0.06]}
              groundAlign
            />

            <StylizedHumanoid
              preset={seat.preset}
              seated
              mood={npc?.mood ?? 'neutral'}
              animation={npc?.animation ?? (isActiveSpeaker ? 'speak' : 'listen')}
              mouthOpenRef={isActiveSpeaker ? npcMouthOpenRef : undefined}
              isSpeaking={isActiveSpeaker && npc?.animation === 'speak'}
              reducedMotion={reducedMotion}
            />

            <Text
              position={[0, 1.88, 0]}
              fontSize={0.11}
              color={isActiveSpeaker ? seat.color : '#d6c5ae'}
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.08}
              outlineWidth={0.012}
              outlineColor="#14100d"
            >
              {seat.name}
            </Text>
          </group>
        );
      })}
    </group>
  );
}
