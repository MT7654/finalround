import React, { Component, Suspense, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { NpcAnimation, NpcMood } from '@final-round/shared';

export type CharacterPreset =
  | 'player'
  | 'alex'
  | 'deadline'
  | 'doubtfire'
  | 'marcus_margin'
  | 'vivian_vision'
  | 'edward_stability';

const CHARACTER_GLB_MAP: Record<CharacterPreset, string> = {
  player: '/models/char_alex.glb',
  alex: '/models/char_alex.glb',
  deadline: '/models/char_deadline.glb',
  doubtfire: '/models/char_doubtfire.glb',
  marcus_margin: '/models/char_hydra_marcus.glb',
  vivian_vision: '/models/char_hydra_vivian.glb',
  edward_stability: '/models/char_hydra_edward.glb',
};

function getMoodColor(mood: NpcMood): string {
  switch (mood) {
    case 'impressed':
      return '#2dd4bf';
    case 'engaged':
      return '#14b8a6';
    case 'neutral':
      return '#e5a93c';
    case 'bored':
      return '#b45309';
    case 'skeptical':
      return '#ea580c';
    case 'irritated':
      return '#dc2626';
  }
}

interface CharErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}
interface CharErrorBoundaryState {
  hasError: boolean;
}

class CharErrorBoundary extends Component<CharErrorBoundaryProps, CharErrorBoundaryState> {
  constructor(props: CharErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): CharErrorBoundaryState {
    return { hasError: true };
  }
  override componentDidCatch(err: Error): void {
    console.warn('[StylizedHumanoid] GLB fallback:', err.message);
  }
  override render(): React.ReactNode {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function CharacterLoadingFallback() {
  return (
    <group>
      <mesh castShadow position={[0, 0.9, 0]}>
        <capsuleGeometry args={[0.2, 0.85, 8, 12]} />
        <meshStandardMaterial color="#1e2430" roughness={0.6} />
      </mesh>
      <mesh castShadow position={[0, 1.62, 0]}>
        <sphereGeometry args={[0.13, 12, 10]} />
        <meshStandardMaterial color="#d4ab90" roughness={0.55} />
      </mesh>
    </group>
  );
}

export interface StylizedHumanoidProps {
  preset: CharacterPreset;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  mood?: NpcMood;
  animation?: NpcAnimation | string;
  mouthOpenRef?: React.MutableRefObject<number>;
  isSpeaking?: boolean;
  isWalking?: boolean;
  walkSpeed?: number;
  seated?: boolean;
  wearHat?: boolean;
  showMoodIndicator?: boolean;
  reducedMotion?: boolean;
}

interface AnimatedBlenderCharacterProps {
  url: string;
  mood: NpcMood;
  animation: string;
  mouthOpenRef?: React.MutableRefObject<number>;
  isSpeaking: boolean;
  isWalking: boolean;
  walkSpeed: number;
  seated: boolean;
  wearHat: boolean;
  reducedMotion: boolean;
}

function AnimatedBlenderCharacter({
  url,
  mood,
  animation,
  mouthOpenRef,
  isSpeaking,
  isWalking,
  walkSpeed,
  seated,
  wearHat,
  reducedMotion,
}: AnimatedBlenderCharacterProps) {
  const { scene } = useGLTF(url);

  const { cloned, parts, restY } = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });

    const head = clone.getObjectByName('Head') ?? null;
    const torso = clone.getObjectByName('Torso') ?? null;
    const leftArm = clone.getObjectByName('LeftArm') ?? null;
    const rightArm = clone.getObjectByName('RightArm') ?? null;
    const leftLeg = clone.getObjectByName('LeftLeg') ?? null;
    const rightLeg = clone.getObjectByName('RightLeg') ?? null;

    return {
      cloned: clone,
      parts: { head, torso, leftArm, rightArm, leftLeg, rightLeg },
      restY: {
        head: head ? head.position.y : 1.48,
        torso: torso ? torso.position.y : 0.94,
        leftArm: leftArm ? leftArm.position.y : 1.41,
        rightArm: rightArm ? rightArm.position.y : 1.41,
      },
    };
  }, [scene]);

  const hatGroupRef = useRef<THREE.Group>(null);
  const walkPhaseRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const motionAmp = reducedMotion ? 0.2 : 1.0;
    const damp = (cur: number, target: number, lambda = 8) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    const { head, torso, leftArm, rightArm, leftLeg, rightLeg } = parts;

    // Audio-driven speaking impulse
    const refAmp = mouthOpenRef ? THREE.MathUtils.clamp(mouthOpenRef.current, 0, 1) : 0;
    const speakingNow = isSpeaking || animation === 'speak' || refAmp > 0.04;
    const speakPulse = speakingNow
      ? Math.max(refAmp, 0.22 + Math.abs(Math.sin(t * 9.5)) * 0.35)
      : 0;

    // Base breathing & seated offset
    const seatDrop = seated ? -0.34 : 0;
    const breathY = Math.sin(t * 2.1) * 0.012 * motionAmp;

    let torsoPitch = 0;
    let torsoYaw = 0;
    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;

    let lArmX = 0.04;
    let lArmZ = 0.06;
    let rArmX = 0.04;
    let rArmZ = -0.06;
    let lLegX = seated ? -1.42 : 0;
    let rLegX = seated ? -1.42 : 0;
    let walkBob = 0;

    if (isWalking && !seated) {
      walkPhaseRef.current += dt * 7.6 * Math.max(0.5, walkSpeed);
      const wp = walkPhaseRef.current;
      const stride = Math.sin(wp) * 0.52 * motionAmp;
      walkBob = Math.abs(Math.cos(wp)) * 0.032 * motionAmp;
      torsoPitch = 0.05;
      lLegX = stride;
      rLegX = -stride;
      lArmX = -stride * 0.65;
      rArmX = stride * 0.65;
    } else {
      switch (animation) {
        case 'idle':
          headYaw = Math.sin(t * 0.65) * 0.06 * motionAmp;
          headPitch = Math.sin(t * 0.45) * 0.025 * motionAmp;
          break;
        case 'listen':
          torsoPitch = 0.06;
          headPitch = 0.05 + Math.sin(t * 1.4) * 0.03 * motionAmp;
          headRoll = 0.06;
          lArmX = -0.18;
          rArmX = -0.18;
          break;
        case 'speak': {
          const g = Math.sin(t * 3.8) * motionAmp;
          const g2 = Math.cos(t * 2.6) * motionAmp;
          torsoPitch = 0.04;
          headPitch = g * 0.05 + speakPulse * 0.06;
          headYaw = g2 * 0.08;
          rArmX = -0.52 + g * 0.18;
          rArmZ = -0.16;
          lArmX = -0.32 - g2 * 0.14;
          lArmZ = 0.14;
          break;
        }
        case 'nod':
          headPitch = 0.1 + Math.sin(t * 5.2) * 0.15 * motionAmp;
          torsoPitch = 0.04;
          break;
        case 'lean_forward':
          torsoPitch = 0.2;
          headPitch = -0.09;
          lArmX = -0.42;
          rArmX = -0.42;
          break;
        case 'lean_back':
          torsoPitch = -0.14;
          headPitch = 0.06;
          lArmX = 0.1;
          rArmX = 0.1;
          break;
        case 'cross_arms':
        case 'arms_crossed':
          torsoPitch = -0.04;
          lArmX = -0.68;
          lArmZ = -0.46;
          rArmX = -0.72;
          rArmZ = 0.46;
          break;
        case 'glance_watch':
        case 'check_watch':
          // Raises LeftArm toward face to inspect gold wristwatch
          lArmX = -1.22;
          lArmZ = -0.34;
          headPitch = 0.34;
          headYaw = 0.32;
          rArmX = 0.08;
          break;
        case 'tap_fingers':
          torsoPitch = 0.05;
          rArmX = -0.62 + Math.sin(t * 13) * 0.05 * motionAmp;
          headRoll = -0.08;
          break;
        case 'frown':
          torsoPitch = -0.03;
          headPitch = 0.11;
          headYaw = Math.sin(t * 3.0) * 0.09 * motionAmp;
          break;
        case 'smile':
          torsoPitch = 0.04;
          headPitch = -0.04;
          lArmX = -0.16;
          rArmX = -0.16;
          break;
        case 'head_tilt':
          headRoll = 0.24;
          headYaw = -0.08;
          break;
        case 'point_to_evidence':
          torsoYaw = -0.22;
          headYaw = -0.28;
          rArmX = -1.18;
          rArmZ = -0.45;
          break;
        case 'gavel': {
          const cycle = (t * 2.2) % 1;
          rArmX = reducedMotion
            ? -0.9
            : cycle < 0.45
            ? -1.55 - cycle * 0.4
            : cycle < 0.62
            ? -0.45
            : -0.82;
          torsoPitch = 0.07;
          headPitch = cycle >= 0.45 && cycle < 0.65 ? 0.14 : -0.02;
          break;
        }
        default:
          // Mood-reactive subtle idle if unknown animation name
          if (mood === 'skeptical') headRoll = 0.14;
          else if (mood === 'irritated') headPitch = 0.08;
          break;
      }

      // Add subtle live speaking head emphasis whenever audio is playing
      if (speakPulse > 0.05 && animation !== 'speak') {
        headPitch += speakPulse * 0.07 * motionAmp;
        rArmX -= speakPulse * 0.25 * motionAmp;
      }
    }

    const totalBob = seatDrop + breathY + walkBob;

    if (torso) {
      torso.position.y = damp(torso.position.y, restY.torso + totalBob, 10);
      torso.rotation.x = damp(torso.rotation.x, torsoPitch, 8);
      torso.rotation.y = damp(torso.rotation.y, torsoYaw, 8);
    }
    if (head) {
      head.position.y = damp(head.position.y, restY.head + totalBob, 10);
      head.rotation.x = damp(head.rotation.x, headPitch, 10);
      head.rotation.y = damp(head.rotation.y, headYaw, 10);
      head.rotation.z = damp(head.rotation.z, headRoll, 10);
    }
    if (hatGroupRef.current && head) {
      hatGroupRef.current.position.set(head.position.x, head.position.y + 0.25, head.position.z);
      hatGroupRef.current.rotation.copy(head.rotation);
    }
    if (leftArm) {
      leftArm.position.y = damp(leftArm.position.y, restY.leftArm + totalBob, 10);
      leftArm.rotation.x = damp(leftArm.rotation.x, lArmX, 10);
      leftArm.rotation.z = damp(leftArm.rotation.z, lArmZ, 10);
    }
    if (rightArm) {
      rightArm.position.y = damp(rightArm.position.y, restY.rightArm + totalBob, 10);
      rightArm.rotation.x = damp(rightArm.rotation.x, rArmX, 10);
      rightArm.rotation.z = damp(rightArm.rotation.z, rArmZ, 10);
    }
    if (leftLeg) {
      leftLeg.position.y = damp(leftLeg.position.y, 0.9 + seatDrop, 10);
      leftLeg.rotation.x = damp(leftLeg.rotation.x, lLegX, 11);
    }
    if (rightLeg) {
      rightLeg.position.y = damp(rightLeg.position.y, 0.9 + seatDrop, 10);
      rightLeg.rotation.x = damp(rightLeg.rotation.x, rLegX, 11);
    }
  });

  return (
    <group>
      <primitive object={cloned} />
      {/* Optional classic L.A. Noire detective fedora perched on Head */}
      {wearHat && (
        <group ref={hatGroupRef} position={[0, 1.73, 0]}>
          <group position={[0, 0.015, 0.01]} rotation={[-0.08, 0, 0.03]}>
            <mesh castShadow scale={[1.05, 1, 1.18]}>
              <cylinderGeometry args={[0.21, 0.22, 0.014, 24]} />
              <meshStandardMaterial color="#25211e" roughness={0.78} />
            </mesh>
            <mesh position={[0, 0.026, 0]}>
              <cylinderGeometry args={[0.13, 0.136, 0.03, 20]} />
              <meshStandardMaterial color="#8c6a35" roughness={0.5} />
            </mesh>
            <mesh castShadow position={[0, 0.07, 0]} scale={[0.92, 1, 1.06]}>
              <cylinderGeometry args={[0.102, 0.13, 0.092, 18]} />
              <meshStandardMaterial color="#25211e" roughness={0.78} />
            </mesh>
          </group>
        </group>
      )}
    </group>
  );
}

export function StylizedHumanoid({
  preset,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  mood = 'neutral',
  animation = 'idle',
  mouthOpenRef,
  isSpeaking = false,
  isWalking = false,
  walkSpeed = 1,
  seated = false,
  wearHat = false,
  showMoodIndicator = true,
  reducedMotion = false,
}: StylizedHumanoidProps) {
  const moodColor = useMemo(() => getMoodColor(mood), [mood]);
  const moodRingRef = useRef<THREE.Mesh>(null);
  const glbUrl = CHARACTER_GLB_MAP[preset] ?? CHARACTER_GLB_MAP.alex;

  useFrame((state) => {
    if (moodRingRef.current && !reducedMotion) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 2.5) * 0.035;
      moodRingRef.current.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {/* Subtle expression rim-light shift driven by mood */}
      {showMoodIndicator && (
        <>
          <pointLight
            position={[0, 1.65, -0.55]}
            intensity={isSpeaking ? 3.5 : 1.6}
            distance={2.6}
            color={moodColor}
          />
          <group position={[0, seated ? 0.04 : 0.02, 0]}>
            <mesh ref={moodRingRef} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.38, 0.44, 36]} />
              <meshBasicMaterial
                color={moodColor}
                transparent
                opacity={isSpeaking ? 0.85 : 0.42}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </>
      )}

      <CharErrorBoundary fallback={<CharacterLoadingFallback />}>
        <Suspense fallback={<CharacterLoadingFallback />}>
          <AnimatedBlenderCharacter
            url={glbUrl}
            mood={mood}
            animation={animation}
            mouthOpenRef={mouthOpenRef}
            isSpeaking={isSpeaking}
            isWalking={isWalking}
            walkSpeed={walkSpeed}
            seated={seated}
            wearHat={wearHat}
            reducedMotion={reducedMotion}
          />
        </Suspense>
      </CharErrorBoundary>
    </group>
  );
}
