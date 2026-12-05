import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';
import type { EncounterState } from '@final-round/shared';
import { GlbModel } from '../components/GlbModel';
import { StylizedHumanoid } from '../characters/StylizedHumanoid';
import { getMahoganyWoodTexture, getParquetFloorTextures } from './noirTextures';

interface BuildingSpec {
  id: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  initialY: number;
  windowColor: string;
}

export interface DeadlineElevatorSceneProps {
  encounter: EncounterState;
  npcMouthOpenRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
}

export function DeadlineElevatorScene({
  encounter,
  npcMouthOpenRef,
  reducedMotion,
}: DeadlineElevatorSceneProps) {
  const { camera } = useThree();

  const skylineGroupRef = useRef<THREE.Group>(null);
  const leftDoorRef = useRef<THREE.Mesh>(null);
  const rightDoorRef = useRef<THREE.Mesh>(null);

  const { floorMap, floorRoughness, woodTex } = useMemo(() => {
    const parquet = getParquetFloorTextures();
    const fMap = parquet.map.clone();
    fMap.needsUpdate = true;
    fMap.repeat.set(2.5, 2.5);

    const fRough = parquet.roughnessMap.clone();
    fRough.needsUpdate = true;
    fRough.repeat.set(2.5, 2.5);

    return {
      floorMap: fMap,
      floorRoughness: fRough,
      woodTex: getMahoganyWoodTexture(),
    };
  }, []);

  const npc = encounter.npcs['deadline'] ?? Object.values(encounter.npcs)[0];
  const progress =
    encounter.stage === 'passed'
      ? 1
      : encounter.timeBudgetMs > 0
      ? THREE.MathUtils.clamp(encounter.elapsedMs / encounter.timeBudgetMs, 0, 1)
      : 0;

  const floorNumber =
    encounter.stage === 'passed'
      ? 20
      : Math.min(20, Math.max(1, Math.floor(1 + progress * 19)));
  const floorLabel = `FLOOR ${String(floorNumber).padStart(2, '0')}`;
  const isStopped =
    encounter.stage === 'passed' ||
    encounter.stage === 'retry' ||
    encounter.stage === 'walkaway' ||
    floorNumber >= 20;

  // Deterministic procedural night city skyline towers with warm golden & cyan office windows
  const buildings = useMemo<BuildingSpec[]>(() => {
    const list: BuildingSpec[] = [];
    for (let i = 0; i < 36; i++) {
      const angle = (i / 36) * Math.PI * 1.65 - Math.PI * 0.825;
      const radius = 9.5 + ((i * 37) % 13);
      const x = Math.sin(angle) * radius;
      const z = -Math.cos(angle) * radius - 1.5;
      const width = 1.9 + ((i * 19) % 24) * 0.1;
      const depth = 1.9 + ((i * 29) % 22) * 0.1;
      const height = 15 + ((i * 43) % 24);
      const initialY = ((i * 17) % 44) - 22;
      const windowColor = i % 3 === 0 ? '#67e8f9' : '#ffcb80';
      list.push({ id: i, x, z, width, depth, height, initialY, windowColor });
    }
    return list;
  }, []);

  const scrollSpeedRef = useRef(5.5);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;

    // 1. L.A. Noire Over-the-Shoulder Interrogation Camera Framing
    // Frames Alex Morgan's dark tailored shoulder/head in the left foreground looking across at Mr. Deadline
    const swayX = reducedMotion ? 0 : Math.sin(t * 0.45) * 0.045;
    const swayY = reducedMotion ? 0 : Math.cos(t * 0.6) * 0.022;
    camera.position.lerp(
      new THREE.Vector3(-0.22 + swayX, 1.56 + swayY, 1.82),
      Math.min(1, dt * 5)
    );
    camera.lookAt(0.14, 1.44, -1.05);

    // 2. Smoothly scroll night skyline downward (elevator ascending Floor 1 -> 20)
    const targetSpeed = reducedMotion
      ? 0
      : isStopped
      ? 0
      : Math.max(0.6, (1 - progress * 0.72) * 6.4);
    scrollSpeedRef.current = THREE.MathUtils.damp(scrollSpeedRef.current, targetSpeed, 3.5, dt);

    if (skylineGroupRef.current && scrollSpeedRef.current > 0.01) {
      const children = skylineGroupRef.current.children;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        child.position.y -= scrollSpeedRef.current * dt;
        if (child.position.y < -28) {
          child.position.y += 56;
        }
      }
    }

    // 3. Part elevator glass doors smoothly when stage === 'passed'
    const doorOpenOffset = encounter.stage === 'passed' ? 1.12 : 0;
    if (leftDoorRef.current) {
      leftDoorRef.current.position.x = THREE.MathUtils.damp(
        leftDoorRef.current.position.x,
        -0.68 - doorOpenOffset,
        4.2,
        dt
      );
    }
    if (rightDoorRef.current) {
      rightDoorRef.current.position.x = THREE.MathUtils.damp(
        rightDoorRef.current.position.x,
        0.68 + doorOpenOffset,
        4.2,
        dt
      );
    }
  });

  const selectedCount = encounter.selectedPitchFacts.length;

  return (
    <group>
      {/* Moody Neo-Noir Night Sky Backdrop (deep slate-blue, NOT pitch black) */}
      <color attach="background" args={['#0e131c']} />
      <fog attach="fog" args={['#0e131c', 12, 44]} />

      {/* Warm Tungsten Interior Key + Cool Moonlit City Rim */}
      <ambientLight intensity={0.36} color="#c9bba8" />
      <hemisphereLight args={['#ffdfb0', '#1c2433', 0.45]} />

      {/* Warm tungsten overhead spotlight sculpting Mr. Deadline's face */}
      <spotLight
        position={[0.35, 3.45, 0.55]}
        angle={0.72}
        penumbra={0.68}
        intensity={58}
        color="#ffdfb0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />

      {/* Cool steel-blue night cityscape rim light */}
      <pointLight position={[-1.9, 2.3, -1.8]} intensity={16} distance={9} color="#5b7fa6" />
      <pointLight position={[1.9, 2.1, -1.2]} intensity={12} distance={8} color="#ffcb80" />

      {/* Scrolling Night City Skyline */}
      <group ref={skylineGroupRef}>
        {buildings.map((b) => (
          <group key={b.id} position={[b.x, b.initialY, b.z]}>
            <mesh>
              <boxGeometry args={[b.width, b.height, b.depth]} />
              <meshStandardMaterial color="#141b29" roughness={0.55} metalness={0.3} />
            </mesh>
            <mesh position={[0, 0, b.depth / 2 + 0.02]}>
              <planeGeometry args={[b.width * 0.68, b.height * 0.85]} />
              <meshBasicMaterial color={b.windowColor} transparent opacity={0.22} />
            </mesh>
            <mesh position={[0, b.height * 0.22, b.depth / 2 + 0.03]}>
              <planeGeometry args={[b.width * 0.78, 0.34]} />
              <meshBasicMaterial color={b.windowColor} transparent opacity={0.8} />
            </mesh>
            <mesh position={[0, -b.height * 0.14, b.depth / 2 + 0.03]}>
              <planeGeometry args={[b.width * 0.58, 0.28]} />
              <meshBasicMaterial color={b.windowColor} transparent opacity={0.65} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Art-Deco Walnut, Brass & Glass Elevator Cabin (4.6m x 4.6m) */}
      <group>
        {/* Warm Parquet Floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[4.6, 4.6]} />
          <meshStandardMaterial
            map={floorMap}
            roughnessMap={floorRoughness}
            roughness={0.5}
            metalness={0.18}
          />
        </mesh>

        {/* Walnut Ceiling with Warm Frosted Tungsten Skylight */}
        <mesh position={[0, 3.6, 0]}>
          <boxGeometry args={[4.7, 0.16, 4.7]} />
          <meshStandardMaterial map={woodTex} roughness={0.48} />
        </mesh>
        <mesh position={[0, 3.51, -0.2]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.6, 1.8]} />
          <meshBasicMaterial color="#ffdfb0" transparent opacity={0.35} />
        </mesh>

        {/* Art-Deco Walnut & Brass Corner Columns */}
        {[
          [-2.25, -2.25],
          [2.25, -2.25],
          [-2.25, 2.25],
          [2.25, 2.25],
        ].map(([cx, cz], idx) => (
          <group key={idx} position={[cx, 1.8, cz]}>
            <mesh castShadow>
              <boxGeometry args={[0.18, 3.6, 0.18]} />
              <meshStandardMaterial map={woodTex} roughness={0.44} metalness={0.12} />
            </mesh>
            <mesh position={[cx > 0 ? -0.095 : 0.095, 0, 0]}>
              <boxGeometry args={[0.025, 3.5, 0.06]} />
              <meshStandardMaterial color="#d4a348" metalness={0.88} roughness={0.2} />
            </mesh>
          </group>
        ))}

        {/* Lower Walnut Kickboards & Brushed Brass Handrails */}
        <mesh position={[-2.2, 0.4, 0]}>
          <boxGeometry args={[0.1, 0.8, 4.4]} />
          <meshStandardMaterial map={woodTex} roughness={0.45} />
        </mesh>
        <mesh position={[2.2, 0.4, 0]}>
          <boxGeometry args={[0.1, 0.8, 4.4]} />
          <meshStandardMaterial map={woodTex} roughness={0.45} />
        </mesh>
        <mesh position={[-2.12, 0.98, 0]}>
          <boxGeometry args={[0.055, 0.055, 4.2]} />
          <meshStandardMaterial color="#d4a348" metalness={0.88} roughness={0.2} />
        </mesh>
        <mesh position={[2.12, 0.98, 0]}>
          <boxGeometry args={[0.055, 0.055, 4.2]} />
          <meshStandardMaterial color="#d4a348" metalness={0.88} roughness={0.2} />
        </mesh>

        {/* Glass Side Walls */}
        <mesh position={[-2.28, 2.1, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[4.4, 2.75]} />
          <meshPhysicalMaterial
            color="#1c3448"
            transparent
            opacity={0.18}
            roughness={0.08}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[2.28, 2.1, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[4.4, 2.75]} />
          <meshPhysicalMaterial
            color="#1c3448"
            transparent
            opacity={0.18}
            roughness={0.08}
            metalness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Parting Glass & Brass Back Doors */}
        <mesh ref={leftDoorRef} position={[-0.68, 1.62, -2.26]}>
          <boxGeometry args={[1.34, 3.24, 0.06]} />
          <meshPhysicalMaterial
            color="#172b3b"
            transparent
            opacity={0.24}
            roughness={0.1}
            metalness={0.22}
          />
        </mesh>
        <mesh ref={rightDoorRef} position={[0.68, 1.62, -2.26]}>
          <boxGeometry args={[1.34, 3.24, 0.06]} />
          <meshPhysicalMaterial
            color="#172b3b"
            transparent
            opacity={0.24}
            roughness={0.1}
            metalness={0.22}
          />
        </mesh>

        {/* Illuminated Art-Deco 3D Floor Counter Header above Doors */}
        <group position={[0, 3.2, -2.16]}>
          <mesh>
            <boxGeometry args={[2.55, 0.46, 0.15]} />
            <meshStandardMaterial color="#23160e" metalness={0.35} roughness={0.35} />
          </mesh>
          <mesh position={[0, -0.23, 0.07]}>
            <boxGeometry args={[2.42, 0.04, 0.03]} />
            <meshStandardMaterial
              color={encounter.stage === 'passed' ? '#10b981' : '#d4a348'}
              emissive={encounter.stage === 'passed' ? '#10b981' : '#f59e0b'}
              emissiveIntensity={1.6}
              metalness={0.85}
              roughness={0.2}
            />
          </mesh>
          <Text
            position={[0, 0.02, 0.088]}
            fontSize={0.22}
            color={encounter.stage === 'passed' ? '#34d399' : '#fde68a'}
            anchorX="center"
            anchorY="middle"
            letterSpacing={0.14}
          >
            {floorLabel}
          </Text>
        </group>
      </group>

      {/* Blender Bespoke Art-Deco Walnut/Brass Elevator Panel Podium */}
      <group position={[1.18, 0, 0.25]} rotation={[0, -0.58, 0]}>
        <GlbModel url="/models/elevator_panel.glb" groundAlign />
        {[0, 1, 2].map((slotIdx) => {
          const lit = slotIdx < selectedCount;
          return (
            <mesh key={slotIdx} position={[-0.18 + slotIdx * 0.18, 1.14, 0.04]}>
              <boxGeometry args={[0.1, 0.025, 0.06]} />
              <meshStandardMaterial
                color={lit ? '#2dd4bf' : '#334155'}
                emissive={lit ? '#14b8a6' : '#000000'}
                emissiveIntensity={lit ? 1.8 : 0}
              />
            </mesh>
          );
        })}
      </group>

      {/* L.A. Noire Over-the-Shoulder Foreground Silhouette: Alex Morgan */}
      <StylizedHumanoid
        preset="player"
        position={[-0.64, -0.05, 1.08]}
        rotation={[0, 2.75, 0]}
        mood="engaged"
        animation="listen"
        showMoodIndicator={false}
        reducedMotion={reducedMotion}
      />

      {/* Mr. Deadline */}
      <StylizedHumanoid
        preset="deadline"
        position={[0.12, 0, -1.05]}
        rotation={[0, -0.1, 0]}
        mood={npc?.mood ?? 'neutral'}
        animation={npc?.animation ?? 'idle'}
        mouthOpenRef={npcMouthOpenRef}
        isSpeaking={npc?.animation === 'speak'}
        reducedMotion={reducedMotion}
      />
    </group>
  );
}
