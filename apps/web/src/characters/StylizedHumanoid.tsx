import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { NpcAnimation, NpcMood } from '@final-round/shared';

export type CharacterPreset =
  | 'player'
  | 'deadline'
  | 'doubtfire'
  | 'marcus_margin'
  | 'vivian_vision'
  | 'edward_stability';

interface CharacterPalette {
  suit: string;
  suitTrim: string;
  shirt: string;
  accent: string;
  accentEmissive: string;
  pants: string;
  skin: string;
  skinShadow: string;
  hair: string;
  hairStyle: 'swept' | 'slick' | 'bun' | 'parted' | 'bob' | 'cropped';
  hasWatch?: boolean;
  hasGavel?: boolean;
  hasGlasses?: boolean;
  hatColor?: string;
  hatBand?: string;
  shoulderScale: number;
  heightScale: number;
}

const PRESETS: Record<CharacterPreset, CharacterPalette> = {
  player: {
    suit: '#2a333f',
    suitTrim: '#1c242e',
    shirt: '#e8e2d5',
    accent: '#8c2d23',
    accentEmissive: '#b45309',
    pants: '#1c222b',
    skin: '#d8b093',
    skinShadow: '#be9376',
    hair: '#1c1816',
    hairStyle: 'swept',
    hatColor: '#25211e',
    hatBand: '#8c6a35',
    shoulderScale: 1.04,
    heightScale: 1.0,
  },
  deadline: {
    suit: '#1d2027',
    suitTrim: '#2d333f',
    shirt: '#ece6da',
    accent: '#d97706',
    accentEmissive: '#f59e0b',
    pants: '#14171d',
    skin: '#cfa184',
    skinShadow: '#b48669',
    hair: '#444852',
    hairStyle: 'slick',
    hasWatch: true,
    shoulderScale: 1.1,
    heightScale: 1.04,
  },
  doubtfire: {
    suit: '#291a20',
    suitTrim: '#7f1d2e',
    shirt: '#ede3da',
    accent: '#c89b4b',
    accentEmissive: '#d97706',
    pants: '#1b1216',
    skin: '#d9b49c',
    skinShadow: '#bf9880',
    hair: '#221a1e',
    hairStyle: 'bun',
    hasGavel: true,
    shoulderScale: 0.96,
    heightScale: 1.01,
  },
  marcus_margin: {
    suit: '#1a2538',
    suitTrim: '#283954',
    shirt: '#ebe6dc',
    accent: '#d97706',
    accentEmissive: '#b45309',
    pants: '#121a28',
    skin: '#cca084',
    skinShadow: '#b28568',
    hair: '#2a2420',
    hairStyle: 'parted',
    hasGlasses: true,
    shoulderScale: 1.06,
    heightScale: 1.02,
  },
  vivian_vision: {
    suit: '#183638',
    suitTrim: '#1f4f52',
    shirt: '#eceae4',
    accent: '#10b981',
    accentEmissive: '#14b8a6',
    pants: '#112527',
    skin: '#d6ac90',
    skinShadow: '#bc9175',
    hair: '#1a181c',
    hairStyle: 'bob',
    shoulderScale: 0.94,
    heightScale: 0.99,
  },
  edward_stability: {
    suit: '#262936',
    suitTrim: '#3c3659',
    shirt: '#e5e2dc',
    accent: '#7c3aed',
    accentEmissive: '#8b5cf6',
    pants: '#181a24',
    skin: '#c49678',
    skinShadow: '#a87c5f',
    hair: '#2a2a30',
    hairStyle: 'cropped',
    shoulderScale: 1.08,
    heightScale: 1.03,
  },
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

export interface StylizedHumanoidProps {
  preset: CharacterPreset;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  mood?: NpcMood;
  animation?: NpcAnimation;
  mouthOpenRef?: React.MutableRefObject<number>;
  isSpeaking?: boolean;
  isWalking?: boolean;
  walkSpeed?: number;
  seated?: boolean;
  wearHat?: boolean;
  showMoodIndicator?: boolean;
  reducedMotion?: boolean;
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
  const palette = PRESETS[preset];
  const moodColor = useMemo(() => getMoodColor(mood), [mood]);

  const rootRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Mesh>(null);
  const rightEyeRef = useRef<THREE.Mesh>(null);
  const leftBrowRef = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const mouthRef = useRef<THREE.Mesh>(null);

  const leftShoulderRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightShoulderRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);

  const leftHipRef = useRef<THREE.Group>(null);
  const rightHipRef = useRef<THREE.Group>(null);
  const moodRingRef = useRef<THREE.Mesh>(null);

  const blinkTimerRef = useRef(Math.random() * 2.5 + 1.5);
  const blinkPhaseRef = useRef(0);
  const walkPhaseRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const damp = (cur: number, target: number, lambda = 8) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    // 1. Natural blinking cadence
    blinkTimerRef.current -= dt;
    if (blinkTimerRef.current <= 0) {
      blinkPhaseRef.current = 1;
      blinkTimerRef.current = 2.6 + Math.random() * 2.8;
    }
    if (blinkPhaseRef.current > 0) {
      blinkPhaseRef.current = Math.max(0, blinkPhaseRef.current - dt * 8.5);
    }
    const eyeScaleY = blinkPhaseRef.current > 0.35 ? 0.12 : 1.0;
    if (leftEyeRef.current) leftEyeRef.current.scale.y = damp(leftEyeRef.current.scale.y, eyeScaleY, 22);
    if (rightEyeRef.current) rightEyeRef.current.scale.y = damp(rightEyeRef.current.scale.y, eyeScaleY, 22);

    // 2. Expressive eyebrows driven by mood & animation
    let leftBrowY = 0.066;
    let rightBrowY = 0.066;
    let leftBrowRotZ = 0;
    let rightBrowRotZ = 0;

    if (mood === 'irritated' || animation === 'frown') {
      leftBrowY = 0.054;
      rightBrowY = 0.054;
      leftBrowRotZ = -0.24;
      rightBrowRotZ = 0.24;
    } else if (mood === 'skeptical' || animation === 'head_tilt') {
      leftBrowY = 0.078;
      rightBrowY = 0.056;
      leftBrowRotZ = 0.14;
      rightBrowRotZ = 0.18;
    } else if (mood === 'impressed' || animation === 'smile') {
      leftBrowY = 0.078;
      rightBrowY = 0.078;
      leftBrowRotZ = 0.1;
      rightBrowRotZ = -0.1;
    } else if (mood === 'bored') {
      leftBrowY = 0.056;
      rightBrowY = 0.056;
      leftBrowRotZ = 0.06;
      rightBrowRotZ = -0.06;
    } else if (mood === 'engaged') {
      leftBrowY = 0.072;
      rightBrowY = 0.072;
    }

    if (leftBrowRef.current) {
      leftBrowRef.current.position.y = damp(leftBrowRef.current.position.y, leftBrowY, 10);
      leftBrowRef.current.rotation.z = damp(leftBrowRef.current.rotation.z, leftBrowRotZ, 10);
    }
    if (rightBrowRef.current) {
      rightBrowRef.current.position.y = damp(rightBrowRef.current.position.y, rightBrowY, 10);
      rightBrowRef.current.rotation.z = damp(rightBrowRef.current.rotation.z, rightBrowRotZ, 10);
    }

    // 3. Audio-driven jaw/mouth
    const refAmp = mouthOpenRef ? THREE.MathUtils.clamp(mouthOpenRef.current, 0, 1) : 0;
    const speakingNow = isSpeaking || animation === 'speak' || refAmp > 0.04;
    const fallbackOsc =
      speakingNow && refAmp <= 0.04
        ? 0.26 + Math.abs(Math.sin(t * 11.5)) * 0.44
        : 0;
    const mouthOpen = Math.max(refAmp, fallbackOsc);

    if (mouthRef.current) {
      const targetScaleY = 0.36 + mouthOpen * 2.15;
      const targetScaleX =
        animation === 'smile' || mood === 'impressed' ? 1.2 : 1.0 - mouthOpen * 0.14;
      mouthRef.current.scale.y = damp(mouthRef.current.scale.y, targetScaleY, 18);
      mouthRef.current.scale.x = damp(mouthRef.current.scale.x, targetScaleX, 12);
    }

    // 4. Full procedural body & arm animations for all 13 NpcAnimation states
    const motionAmp = reducedMotion ? 0.2 : 1.0;
    let torsoPitch = 0;
    let torsoYaw = 0;
    let torsoBobY = seated ? -0.34 : 0;

    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;

    let lShX = 0.05;
    let lShZ = 0.09;
    let lElX = -0.18;

    let rShX = 0.05;
    let rShZ = -0.09;
    let rElX = -0.18;
    let rHandX = 0;

    const breath = Math.sin(t * 2.0) * 0.011 * motionAmp;
    torsoBobY += breath;

    if (isWalking) {
      walkPhaseRef.current += dt * 7.4 * Math.max(0.5, walkSpeed);
      const wp = walkPhaseRef.current;
      const stride = Math.sin(wp) * 0.5 * motionAmp;
      torsoBobY += Math.abs(Math.cos(wp)) * 0.032 * motionAmp;
      torsoPitch = 0.05;
      lShX = -stride * 0.62;
      rShX = stride * 0.62;
      lElX = -0.2 - Math.max(0, -stride) * 0.24;
      rElX = -0.2 - Math.max(0, stride) * 0.24;

      if (leftHipRef.current) leftHipRef.current.rotation.x = damp(leftHipRef.current.rotation.x, stride, 12);
      if (rightHipRef.current) rightHipRef.current.rotation.x = damp(rightHipRef.current.rotation.x, -stride, 12);
    } else {
      const legTargetX = seated ? -1.42 : 0;
      if (leftHipRef.current) leftHipRef.current.rotation.x = damp(leftHipRef.current.rotation.x, legTargetX, 10);
      if (rightHipRef.current) rightHipRef.current.rotation.x = damp(rightHipRef.current.rotation.x, legTargetX, 10);

      switch (animation) {
        case 'idle':
          headYaw = Math.sin(t * 0.7) * 0.055 * motionAmp;
          headPitch = Math.sin(t * 0.5) * 0.025 * motionAmp;
          break;
        case 'listen':
          torsoPitch = 0.08;
          headPitch = 0.06 + Math.sin(t * 1.4) * 0.03 * motionAmp;
          headRoll = 0.055;
          lElX = -0.34;
          rElX = -0.34;
          break;
        case 'speak': {
          const g = Math.sin(t * 3.8) * motionAmp;
          const g2 = Math.cos(t * 2.7) * motionAmp;
          torsoPitch = 0.05;
          headPitch = g * 0.055;
          headYaw = g2 * 0.075;
          rShX = -0.45 + g * 0.16;
          rShZ = -0.18;
          rElX = -0.65 + g2 * 0.18;
          lShX = -0.28 - g2 * 0.12;
          lElX = -0.52;
          break;
        }
        case 'nod':
          headPitch = 0.12 + Math.sin(t * 5.2) * 0.14 * motionAmp;
          torsoPitch = 0.04;
          break;
        case 'lean_forward':
          torsoPitch = 0.22;
          headPitch = -0.1;
          lShX = -0.38;
          rShX = -0.38;
          lElX = -0.55;
          rElX = -0.55;
          break;
        case 'cross_arms':
          torsoPitch = -0.04;
          lShX = -0.52;
          lShZ = -0.42;
          lElX = -1.25;
          rShX = -0.56;
          rShZ = 0.42;
          rElX = -1.25;
          break;
        case 'glance_watch':
          lShX = -0.82;
          lShZ = -0.32;
          lElX = -1.12;
          headPitch = 0.32;
          headYaw = 0.28;
          rShX = 0.08;
          break;
        case 'tap_fingers':
          torsoPitch = 0.06;
          rShX = -0.58;
          rElX = -0.78;
          rHandX = Math.sin(t * 14) * 0.26 * motionAmp;
          headRoll = -0.08;
          break;
        case 'frown':
          torsoPitch = -0.03;
          headPitch = 0.12;
          headYaw = Math.sin(t * 3.2) * 0.1 * motionAmp;
          lShZ = 0.15;
          rShZ = -0.15;
          break;
        case 'smile':
          torsoPitch = 0.04;
          headPitch = -0.04;
          lShX = -0.18;
          rShX = -0.18;
          lElX = -0.35;
          rElX = -0.35;
          break;
        case 'head_tilt':
          headRoll = 0.24;
          headYaw = -0.08;
          lElX = -0.3;
          break;
        case 'point_to_evidence':
          torsoYaw = -0.24;
          headYaw = -0.3;
          rShX = -1.05;
          rShZ = -0.52;
          rElX = -0.18;
          lShX = -0.2;
          lElX = -0.4;
          break;
        case 'gavel': {
          const cycle = (t * 2.2) % 1;
          const strike =
            cycle < 0.45 ? -1.45 - cycle * 0.5 : cycle < 0.62 ? -0.35 : -0.75;
          torsoPitch = 0.08;
          rShX = reducedMotion ? -0.95 : strike;
          rShZ = -0.12;
          rElX = reducedMotion ? -0.5 : cycle < 0.45 ? -0.75 : -0.28;
          rHandX = cycle >= 0.45 && cycle < 0.65 ? 0.35 : -0.15;
          headPitch = cycle >= 0.45 && cycle < 0.65 ? 0.14 : -0.02;
          break;
        }
      }
    }

    if (torsoRef.current) {
      torsoRef.current.position.y = damp(torsoRef.current.position.y, 0.96 + torsoBobY, 10);
      torsoRef.current.rotation.x = damp(torsoRef.current.rotation.x, torsoPitch, 8);
      torsoRef.current.rotation.y = damp(torsoRef.current.rotation.y, torsoYaw, 8);
    }
    if (headRef.current) {
      headRef.current.rotation.x = damp(headRef.current.rotation.x, headPitch, 10);
      headRef.current.rotation.y = damp(headRef.current.rotation.y, headYaw, 10);
      headRef.current.rotation.z = damp(headRef.current.rotation.z, headRoll, 10);
    }
    if (leftShoulderRef.current) {
      leftShoulderRef.current.rotation.x = damp(leftShoulderRef.current.rotation.x, lShX, 9);
      leftShoulderRef.current.rotation.z = damp(leftShoulderRef.current.rotation.z, lShZ, 9);
    }
    if (leftElbowRef.current) {
      leftElbowRef.current.rotation.x = damp(leftElbowRef.current.rotation.x, lElX, 9);
    }
    if (rightShoulderRef.current) {
      rightShoulderRef.current.rotation.x = damp(rightShoulderRef.current.rotation.x, rShX, 11);
      rightShoulderRef.current.rotation.z = damp(rightShoulderRef.current.rotation.z, rShZ, 11);
    }
    if (rightElbowRef.current) {
      rightElbowRef.current.rotation.x = damp(rightElbowRef.current.rotation.x, rElX, 11);
    }
    if (rightHandRef.current) {
      rightHandRef.current.rotation.x = damp(rightHandRef.current.rotation.x, rHandX, 14);
    }

    if (moodRingRef.current) {
      const pulse = 1 + Math.sin(t * 2.5) * 0.035 * motionAmp;
      moodRingRef.current.scale.set(pulse, pulse, 1);
    }
  });

  const sw = palette.shoulderScale;

  return (
    <group
      ref={rootRef}
      position={position}
      rotation={rotation}
      scale={[scale, scale * palette.heightScale, scale]}
    >
      {/* Subtle mood indicator halo */}
      {showMoodIndicator && (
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
      )}

      {/* Tailored Trousers & Oxford Shoes */}
      <group position={[0, seated ? 0.56 : 0.9, 0]}>
        <mesh castShadow receiveShadow position={[0, -0.02, 0]}>
          <boxGeometry args={[0.35 * sw, 0.15, 0.22]} />
          <meshStandardMaterial color={palette.pants} roughness={0.72} metalness={0.08} />
        </mesh>

        {/* Left Leg */}
        <group ref={leftHipRef} position={[0.1 * sw, -0.06, 0]}>
          <mesh castShadow receiveShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.078, 0.064, 0.44, 12]} />
            <meshStandardMaterial color={palette.pants} roughness={0.72} />
          </mesh>
          <mesh castShadow receiveShadow position={[0, -0.58, 0]}>
            <cylinderGeometry args={[0.062, 0.052, 0.42, 12]} />
            <meshStandardMaterial color={palette.pants} roughness={0.75} />
          </mesh>
          {/* Polished Oxford Shoe */}
          <mesh castShadow position={[0, -0.81, 0.045]}>
            <boxGeometry args={[0.092, 0.068, 0.22]} />
            <meshStandardMaterial color="#120e0c" roughness={0.28} metalness={0.35} />
          </mesh>
        </group>

        {/* Right Leg */}
        <group ref={rightHipRef} position={[-0.1 * sw, -0.06, 0]}>
          <mesh castShadow receiveShadow position={[0, -0.22, 0]}>
            <cylinderGeometry args={[0.078, 0.064, 0.44, 12]} />
            <meshStandardMaterial color={palette.pants} roughness={0.72} />
          </mesh>
          <mesh castShadow receiveShadow position={[0, -0.58, 0]}>
            <cylinderGeometry args={[0.062, 0.052, 0.42, 12]} />
            <meshStandardMaterial color={palette.pants} roughness={0.75} />
          </mesh>
          <mesh castShadow position={[0, -0.81, 0.045]}>
            <boxGeometry args={[0.092, 0.068, 0.22]} />
            <meshStandardMaterial color="#120e0c" roughness={0.28} metalness={0.35} />
          </mesh>
        </group>
      </group>

      {/* Upper Body / Tailored Neo-Noir Suit Jacket */}
      <group ref={torsoRef} position={[0, 0.96, 0]}>
        {/* Sculpted chest & tapered waist */}
        <mesh castShadow receiveShadow position={[0, 0.28, 0]}>
          <cylinderGeometry args={[0.22 * sw, 0.165 * sw, 0.46, 12]} />
          <meshStandardMaterial color={palette.suit} roughness={0.68} metalness={0.12} />
        </mesh>

        {/* Jacket lower skirt / hip flare */}
        <mesh castShadow receiveShadow position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.168 * sw, 0.19 * sw, 0.16, 12]} />
          <meshStandardMaterial color={palette.suit} roughness={0.68} metalness={0.12} />
        </mesh>

        {/* Structured tailored shoulder pads */}
        <mesh castShadow receiveShadow position={[0, 0.47, 0]}>
          <boxGeometry args={[0.48 * sw, 0.1, 0.23]} />
          <meshStandardMaterial color={palette.suit} roughness={0.62} metalness={0.14} />
        </mesh>
        <mesh castShadow position={[0.235 * sw, 0.46, 0]}>
          <sphereGeometry args={[0.072, 12, 10]} />
          <meshStandardMaterial color={palette.suit} roughness={0.64} />
        </mesh>
        <mesh castShadow position={[-0.235 * sw, 0.46, 0]}>
          <sphereGeometry args={[0.072, 12, 10]} />
          <meshStandardMaterial color={palette.suit} roughness={0.64} />
        </mesh>

        {/* Crisp Dress Shirt V-Front & Collar Points */}
        <mesh position={[0, 0.37, 0.148]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[0.12, 0.25, 0.032]} />
          <meshStandardMaterial color={palette.shirt} roughness={0.48} />
        </mesh>
        <mesh position={[0.052, 0.5, 0.115]} rotation={[0.1, 0.25, -0.35]}>
          <boxGeometry args={[0.055, 0.05, 0.02]} />
          <meshStandardMaterial color={palette.shirt} roughness={0.48} />
        </mesh>
        <mesh position={[-0.052, 0.5, 0.115]} rotation={[0.1, -0.25, 0.35]}>
          <boxGeometry args={[0.055, 0.05, 0.02]} />
          <meshStandardMaterial color={palette.shirt} roughness={0.48} />
        </mesh>

        {/* Tailored Peak Lapels */}
        <mesh position={[0.092, 0.35, 0.16]} rotation={[0.06, 0.08, -0.23]}>
          <boxGeometry args={[0.072, 0.3, 0.028]} />
          <meshStandardMaterial color={palette.suitTrim} roughness={0.5} metalness={0.18} />
        </mesh>
        <mesh position={[-0.092, 0.35, 0.16]} rotation={[0.06, -0.08, 0.23]}>
          <boxGeometry args={[0.072, 0.3, 0.028]} />
          <meshStandardMaterial color={palette.suitTrim} roughness={0.5} metalness={0.18} />
        </mesh>

        {/* Pocket Square */}
        <mesh position={[0.12 * sw, 0.36, 0.175]} rotation={[0, 0, -0.14]}>
          <boxGeometry args={[0.055, 0.022, 0.01]} />
          <meshStandardMaterial color={palette.shirt} roughness={0.4} />
        </mesh>

        {/* Silk Tie with Windsor Knot */}
        <mesh position={[0, 0.455, 0.172]}>
          <boxGeometry args={[0.04, 0.036, 0.024]} />
          <meshStandardMaterial color={palette.accent} roughness={0.35} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.32, 0.172]}>
          <boxGeometry args={[0.038, 0.24, 0.018]} />
          <meshStandardMaterial
            color={palette.accent}
            emissive={palette.accentEmissive}
            emissiveIntensity={preset === 'deadline' ? 0.38 : 0.14}
            roughness={0.35}
            metalness={0.25}
          />
        </mesh>

        {/* Suit Buttons */}
        <mesh position={[0, 0.17, 0.178]}>
          <cylinderGeometry args={[0.011, 0.011, 0.01, 10]} />
          <meshStandardMaterial color="#111111" metalness={0.4} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.1, 0.178]}>
          <cylinderGeometry args={[0.011, 0.011, 0.01, 10]} />
          <meshStandardMaterial color="#111111" metalness={0.4} roughness={0.3} />
        </mesh>

        {/* Neck */}
        <mesh castShadow position={[0, 0.56, 0]}>
          <cylinderGeometry args={[0.056, 0.068, 0.12, 12]} />
          <meshStandardMaterial color={palette.skinShadow} roughness={0.62} />
        </mesh>

        {/* Sculpted Contoured Neo-Noir Head */}
        <group ref={headRef} position={[0, 0.73, 0.01]}>
          {/* Upper Cranium */}
          <mesh castShadow receiveShadow position={[0, 0.02, -0.008]} scale={[0.92, 1.06, 0.98]}>
            <sphereGeometry args={[0.132, 22, 18]} />
            <meshStandardMaterial color={palette.skin} roughness={0.56} />
          </mesh>

          {/* Sculpted Brow Ridge */}
          <mesh position={[0, 0.056, 0.105]}>
            <boxGeometry args={[0.148, 0.032, 0.055]} />
            <meshStandardMaterial color={palette.skin} roughness={0.56} />
          </mesh>

          {/* Cheekbones */}
          <mesh position={[0.066, -0.008, 0.088]} rotation={[0, 0.35, 0]}>
            <boxGeometry args={[0.055, 0.048, 0.05]} />
            <meshStandardMaterial color={palette.skin} roughness={0.58} />
          </mesh>
          <mesh position={[-0.066, -0.008, 0.088]} rotation={[0, -0.35, 0]}>
            <boxGeometry args={[0.055, 0.048, 0.05]} />
            <meshStandardMaterial color={palette.skin} roughness={0.58} />
          </mesh>

          {/* Tapered Jawline & Chin */}
          <mesh castShadow position={[0, -0.068, 0.025]}>
            <cylinderGeometry args={[0.088, 0.058, 0.1, 8]} />
            <meshStandardMaterial color={palette.skin} roughness={0.58} />
          </mesh>
          <mesh position={[0, -0.102, 0.072]}>
            <boxGeometry args={[0.062, 0.036, 0.06]} />
            <meshStandardMaterial color={palette.skin} roughness={0.58} />
          </mesh>

          {/* Ears */}
          <mesh position={[0.122, 0.005, -0.005]}>
            <boxGeometry args={[0.022, 0.052, 0.034]} />
            <meshStandardMaterial color={palette.skinShadow} roughness={0.62} />
          </mesh>
          <mesh position={[-0.122, 0.005, -0.005]}>
            <boxGeometry args={[0.022, 0.052, 0.034]} />
            <meshStandardMaterial color={palette.skinShadow} roughness={0.62} />
          </mesh>

          {/* Sculpted Nose Bridge & Tip */}
          <mesh position={[0, 0.005, 0.126]} rotation={[-0.14, 0, 0]}>
            <boxGeometry args={[0.022, 0.056, 0.032]} />
            <meshStandardMaterial color={palette.skin} roughness={0.54} />
          </mesh>
          <mesh position={[0, -0.024, 0.138]}>
            <boxGeometry args={[0.028, 0.018, 0.024]} />
            <meshStandardMaterial color={palette.skinShadow} roughness={0.58} />
          </mesh>

          {/* Eyes (Sclera + Dark Iris) */}
          <mesh position={[0.048, 0.024, 0.118]}>
            <boxGeometry args={[0.036, 0.018, 0.012]} />
            <meshStandardMaterial color="#e8e2d8" roughness={0.2} />
          </mesh>
          <mesh position={[-0.048, 0.024, 0.118]}>
            <boxGeometry args={[0.036, 0.018, 0.012]} />
            <meshStandardMaterial color="#e8e2d8" roughness={0.2} />
          </mesh>
          <mesh ref={leftEyeRef} position={[0.048, 0.024, 0.124]}>
            <boxGeometry args={[0.022, 0.018, 0.012]} />
            <meshStandardMaterial color="#141820" roughness={0.12} metalness={0.35} />
          </mesh>
          <mesh ref={rightEyeRef} position={[-0.048, 0.024, 0.124]}>
            <boxGeometry args={[0.022, 0.018, 0.012]} />
            <meshStandardMaterial color="#141820" roughness={0.12} metalness={0.35} />
          </mesh>

          {/* Expressive Eyebrows */}
          <mesh ref={leftBrowRef} position={[0.048, 0.066, 0.132]}>
            <boxGeometry args={[0.048, 0.012, 0.014]} />
            <meshStandardMaterial color={palette.hair} roughness={0.72} />
          </mesh>
          <mesh ref={rightBrowRef} position={[-0.048, 0.066, 0.132]}>
            <boxGeometry args={[0.048, 0.012, 0.014]} />
            <meshStandardMaterial color={palette.hair} roughness={0.72} />
          </mesh>

          {/* Audio-Driven Mouth */}
          <mesh ref={mouthRef} position={[0, -0.064, 0.118]}>
            <boxGeometry args={[0.056, 0.016, 0.018]} />
            <meshStandardMaterial
              color="#472222"
              emissive={isSpeaking ? palette.accentEmissive : '#000000'}
              emissiveIntensity={isSpeaking ? 0.25 : 0}
              roughness={0.5}
            />
          </mesh>

          {/* Glasses for Marcus Margin */}
          {palette.hasGlasses && (
            <group position={[0, 0.024, 0.138]}>
              <mesh position={[0.048, 0, 0]}>
                <boxGeometry args={[0.055, 0.032, 0.008]} />
                <meshStandardMaterial color="#d4a348" metalness={0.85} roughness={0.2} wireframe />
              </mesh>
              <mesh position={[-0.048, 0, 0]}>
                <boxGeometry args={[0.055, 0.032, 0.008]} />
                <meshStandardMaterial color="#d4a348" metalness={0.85} roughness={0.2} wireframe />
              </mesh>
              <mesh position={[0, 0.004, 0]}>
                <boxGeometry args={[0.025, 0.006, 0.008]} />
                <meshStandardMaterial color="#d4a348" metalness={0.85} roughness={0.2} />
              </mesh>
            </group>
          )}

          {/* Hair */}
          <group>
            <mesh castShadow position={[0, 0.064, -0.014]} scale={[0.95, 1.0, 1.0]}>
              <sphereGeometry args={[0.138, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
              <meshStandardMaterial color={palette.hair} roughness={0.72} />
            </mesh>
            {palette.hairStyle === 'swept' && (
              <mesh castShadow position={[0.02, 0.125, 0.038]} rotation={[0.18, 0, -0.14]}>
                <boxGeometry args={[0.185, 0.058, 0.15]} />
                <meshStandardMaterial color={palette.hair} roughness={0.7} />
              </mesh>
            )}
            {palette.hairStyle === 'slick' && (
              <mesh castShadow position={[0, 0.12, -0.012]} rotation={[-0.18, 0, 0]}>
                <boxGeometry args={[0.2, 0.052, 0.22]} />
                <meshStandardMaterial color={palette.hair} roughness={0.42} metalness={0.18} />
              </mesh>
            )}
            {palette.hairStyle === 'bun' && (
              <mesh castShadow position={[0, 0.092, -0.142]}>
                <sphereGeometry args={[0.072, 14, 12]} />
                <meshStandardMaterial color={palette.hair} roughness={0.65} />
              </mesh>
            )}
            {palette.hairStyle === 'bob' && (
              <>
                <mesh castShadow position={[0.112, -0.015, -0.01]}>
                  <boxGeometry args={[0.048, 0.19, 0.155]} />
                  <meshStandardMaterial color={palette.hair} roughness={0.6} />
                </mesh>
                <mesh castShadow position={[-0.112, -0.015, -0.01]}>
                  <boxGeometry args={[0.048, 0.19, 0.155]} />
                  <meshStandardMaterial color={palette.hair} roughness={0.6} />
                </mesh>
              </>
            )}
            {palette.hairStyle === 'parted' && (
              <mesh castShadow position={[-0.02, 0.128, 0.018]} rotation={[0.08, 0, 0.12]}>
                <boxGeometry args={[0.195, 0.048, 0.18]} />
                <meshStandardMaterial color={palette.hair} roughness={0.65} />
              </mesh>
            )}
            {palette.hairStyle === 'cropped' && (
              <mesh castShadow position={[0, 0.118, 0.01]}>
                <boxGeometry args={[0.19, 0.042, 0.185]} />
                <meshStandardMaterial color={palette.hair} roughness={0.8} />
              </mesh>
            )}
          </group>

          {/* Classic L.A. Noire Detective Fedora */}
          {wearHat && (
            <group position={[0, 0.115, 0.01]} rotation={[-0.08, 0, 0.03]}>
              {/* Sweeping Brim */}
              <mesh castShadow scale={[1.05, 1, 1.18]}>
                <cylinderGeometry args={[0.215, 0.225, 0.014, 24]} />
                <meshStandardMaterial
                  color={palette.hatColor ?? '#25211e'}
                  roughness={0.78}
                  metalness={0.05}
                />
              </mesh>
              {/* Hat Ribbon Band */}
              <mesh position={[0, 0.028, 0]}>
                <cylinderGeometry args={[0.132, 0.138, 0.032, 20]} />
                <meshStandardMaterial color={palette.hatBand ?? '#8c6a35'} roughness={0.5} />
              </mesh>
              {/* Pinched Crown */}
              <mesh castShadow position={[0, 0.072, 0]} scale={[0.92, 1, 1.06]}>
                <cylinderGeometry args={[0.105, 0.132, 0.095, 18]} />
                <meshStandardMaterial
                  color={palette.hatColor ?? '#25211e'}
                  roughness={0.78}
                />
              </mesh>
            </group>
          )}
        </group>

        {/* Left Arm with Cuffed Sleeve */}
        <group ref={leftShoulderRef} position={[0.25 * sw, 0.45, 0]}>
          <mesh castShadow position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.056, 0.048, 0.28, 10]} />
            <meshStandardMaterial color={palette.suit} roughness={0.65} />
          </mesh>
          <group ref={leftElbowRef} position={[0, -0.28, 0]}>
            <mesh castShadow position={[0, -0.125, 0]}>
              <cylinderGeometry args={[0.046, 0.039, 0.25, 10]} />
              <meshStandardMaterial color={palette.suit} roughness={0.65} />
            </mesh>
            {/* White Shirt Cuff */}
            <mesh position={[0, -0.255, 0]}>
              <cylinderGeometry args={[0.038, 0.036, 0.026, 10]} />
              <meshStandardMaterial color={palette.shirt} roughness={0.45} />
            </mesh>
            {/* Glowing Wristwatch for Mr. Deadline */}
            {palette.hasWatch && (
              <mesh position={[0, -0.24, 0.01]}>
                <cylinderGeometry args={[0.045, 0.045, 0.032, 14]} />
                <meshStandardMaterial
                  color="#fbbf24"
                  emissive="#f59e0b"
                  emissiveIntensity={1.4}
                  metalness={0.85}
                  roughness={0.2}
                />
              </mesh>
            )}
            <mesh castShadow position={[0, -0.3, 0.01]}>
              <boxGeometry args={[0.058, 0.088, 0.044]} />
              <meshStandardMaterial color={palette.skin} roughness={0.6} />
            </mesh>
          </group>
        </group>

        {/* Right Arm with Cuffed Sleeve */}
        <group ref={rightShoulderRef} position={[-0.25 * sw, 0.45, 0]}>
          <mesh castShadow position={[0, -0.14, 0]}>
            <cylinderGeometry args={[0.056, 0.048, 0.28, 10]} />
            <meshStandardMaterial color={palette.suit} roughness={0.65} />
          </mesh>
          <group ref={rightElbowRef} position={[0, -0.28, 0]}>
            <mesh castShadow position={[0, -0.125, 0]}>
              <cylinderGeometry args={[0.046, 0.039, 0.25, 10]} />
              <meshStandardMaterial color={palette.suit} roughness={0.65} />
            </mesh>
            {/* White Shirt Cuff */}
            <mesh position={[0, -0.255, 0]}>
              <cylinderGeometry args={[0.038, 0.036, 0.026, 10]} />
              <meshStandardMaterial color={palette.shirt} roughness={0.45} />
            </mesh>
            <group ref={rightHandRef} position={[0, -0.3, 0.01]}>
              <mesh castShadow>
                <boxGeometry args={[0.058, 0.088, 0.044]} />
                <meshStandardMaterial color={palette.skin} roughness={0.6} />
              </mesh>
              {/* Judicial Gavel for Ms. Doubtfire */}
              {palette.hasGavel && (
                <group position={[0, -0.02, 0.08]} rotation={[Math.PI / 2, 0, 0]}>
                  <mesh castShadow position={[0, 0.12, 0]}>
                    <cylinderGeometry args={[0.014, 0.016, 0.28, 10]} />
                    <meshStandardMaterial color="#451a03" roughness={0.42} metalness={0.15} />
                  </mesh>
                  <mesh castShadow position={[0, 0.26, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.036, 0.036, 0.14, 12]} />
                    <meshStandardMaterial color="#78350f" roughness={0.35} metalness={0.25} />
                  </mesh>
                  <mesh position={[0.055, 0.26, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.038, 0.038, 0.016, 12]} />
                    <meshStandardMaterial color="#d4a348" metalness={0.85} roughness={0.2} />
                  </mesh>
                  <mesh position={[-0.055, 0.26, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.038, 0.038, 0.016, 12]} />
                    <meshStandardMaterial color="#d4a348" metalness={0.85} roughness={0.2} />
                  </mesh>
                </group>
              )}
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
