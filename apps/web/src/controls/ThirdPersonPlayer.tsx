import React, { useEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Artifact } from '@final-round/shared';
import { StylizedHumanoid } from '../characters/StylizedHumanoid';

interface AabbObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const LOBBY_BOUNDS = {
  minX: -7.2,
  maxX: 7.2,
  minZ: -7.2,
  maxZ: 7.2,
};

// Reception desk box obstacle centered at [0, 0, -1.2]
const DESK_OBSTACLE: AabbObstacle = {
  minX: -2.55,
  maxX: 2.55,
  minZ: -2.05,
  maxZ: -0.35,
};

const PLAYER_RADIUS = 0.35;
const MOVE_SPEED = 4.4;
const ARTIFACT_RANGE = 2.3;
const PORTAL_RANGE = 2.5;

function isTypingInInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

function collidesWithObstacle(x: number, z: number, obs: AabbObstacle): boolean {
  return (
    x + PLAYER_RADIUS > obs.minX &&
    x - PLAYER_RADIUS < obs.maxX &&
    z + PLAYER_RADIUS > obs.minZ &&
    z - PLAYER_RADIUS < obs.maxZ
  );
}

export interface ThirdPersonPlayerProps {
  artifacts: Artifact[];
  portalPosition: [number, number, number];
  onNearbyArtifactChange: (id: string | null) => void;
  onNearPortalChange: (near: boolean) => void;
  onInteractArtifact: (id: string) => void;
  onOpenFloorDirectory: () => void;
  reducedMotion: boolean;
}

export function ThirdPersonPlayer({
  artifacts,
  portalPosition,
  onNearbyArtifactChange,
  onNearPortalChange,
  onInteractArtifact,
  onOpenFloorDirectory,
  reducedMotion,
}: ThirdPersonPlayerProps) {
  const { camera, gl } = useThree();

  const playerGroupRef = useRef<THREE.Group>(null);
  const posRef = useRef(new THREE.Vector3(0, 0, 2.8));
  const facingYawRef = useRef(Math.PI); // facing -Z toward reception desk & elevator
  const [isWalking, setIsWalking] = useState(false);
  const walkingStateRef = useRef(false);

  // Orbit camera spherical state (no pointer lock)
  const orbitYawRef = useRef(0); // behind player looking -Z
  const orbitPitchRef = useRef(0.32);
  const orbitDistRef = useRef(3.9);
  const camInitializedRef = useRef(false);
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });

  // Input & proximity tracking
  const keysRef = useRef<Set<string>>(new Set());
  const nearbyArtifactRef = useRef<string | null>(null);
  const nearPortalRef = useRef<boolean>(false);

  // Keep latest callbacks in refs for keyboard handler
  const callbacksRef = useRef({
    onNearbyArtifactChange,
    onNearPortalChange,
    onInteractArtifact,
    onOpenFloorDirectory,
  });
  callbacksRef.current = {
    onNearbyArtifactChange,
    onNearPortalChange,
    onInteractArtifact,
    onOpenFloorDirectory,
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingInInput(e.target) || isTypingInInput(document.activeElement)) {
        return;
      }

      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        keysRef.current.add(code);
      }

      if (code === 'KeyE' && !e.repeat) {
        if (nearPortalRef.current) {
          callbacksRef.current.onOpenFloorDirectory();
        } else if (nearbyArtifactRef.current) {
          callbacksRef.current.onInteractArtifact(nearbyArtifactRef.current);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const handleBlur = () => {
      keysRef.current.clear();
      isDraggingRef.current = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useEffect(() => {
    const dom = gl.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      isDraggingRef.current = true;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };

      orbitYawRef.current -= dx * 0.0065;
      orbitPitchRef.current = THREE.MathUtils.clamp(
        orbitPitchRef.current + dy * 0.005,
        0.18,
        0.92
      );
    };

    const onPointerUp = () => {
      isDraggingRef.current = false;
    };

    const onWheel = (e: WheelEvent) => {
      orbitDistRef.current = THREE.MathUtils.clamp(
        orbitDistRef.current + e.deltaY * 0.0035,
        3.4,
        7.8
      );
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl]);

  // Clear proximity on unmount
  useEffect(() => {
    return () => {
      if (nearbyArtifactRef.current !== null) {
        callbacksRef.current.onNearbyArtifactChange(null);
      }
      if (nearPortalRef.current) {
        callbacksRef.current.onNearPortalChange(false);
      }
    };
  }, []);

  const lookTargetVec = useRef(new THREE.Vector3());
  const desiredCamPos = useRef(new THREE.Vector3());

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const keys = keysRef.current;

    let forwardInput = 0;
    let rightInput = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) forwardInput += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) forwardInput -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rightInput += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rightInput -= 1;

    const moving = forwardInput !== 0 || rightInput !== 0;
    if (moving !== walkingStateRef.current) {
      walkingStateRef.current = moving;
      setIsWalking(moving);
    }

    if (moving) {
      // Camera forward projected onto XZ plane
      const yaw = orbitYawRef.current;
      const camForwardX = -Math.sin(yaw);
      const camForwardZ = -Math.cos(yaw);
      const camRightX = Math.cos(yaw);
      const camRightZ = -Math.sin(yaw);

      let moveX = camForwardX * forwardInput + camRightX * rightInput;
      let moveZ = camForwardZ * forwardInput + camRightZ * rightInput;
      const len = Math.hypot(moveX, moveZ);
      if (len > 0.0001) {
        moveX /= len;
        moveZ /= len;
      }

      const cur = posRef.current;
      const nextX = THREE.MathUtils.clamp(
        cur.x + moveX * MOVE_SPEED * dt,
        LOBBY_BOUNDS.minX,
        LOBBY_BOUNDS.maxX
      );
      const nextZ = THREE.MathUtils.clamp(
        cur.z + moveZ * MOVE_SPEED * dt,
        LOBBY_BOUNDS.minZ,
        LOBBY_BOUNDS.maxZ
      );

      // Axis-separated AABB collision sliding against reception desk
      if (!collidesWithObstacle(nextX, cur.z, DESK_OBSTACLE)) {
        cur.x = nextX;
      }
      if (!collidesWithObstacle(cur.x, nextZ, DESK_OBSTACLE)) {
        cur.z = nextZ;
      }

      // Smoothly rotate character toward movement direction
      const targetYaw = Math.atan2(moveX, moveZ);
      let diff = targetYaw - facingYawRef.current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      facingYawRef.current += diff * Math.min(1, dt * 11);
    }

    if (playerGroupRef.current) {
      playerGroupRef.current.position.copy(posRef.current);
      playerGroupRef.current.rotation.y = facingYawRef.current;
    }

    // Update orbit camera smoothly around player
    const dist = orbitDistRef.current;
    const pitch = orbitPitchRef.current;
    const yaw = orbitYawRef.current;

    const horizDist = dist * Math.cos(pitch);
    const vertDist = dist * Math.sin(pitch);

    desiredCamPos.current.set(
      THREE.MathUtils.clamp(posRef.current.x + Math.sin(yaw) * horizDist, -6.8, 6.8),
      posRef.current.y + 1.45 + vertDist,
      THREE.MathUtils.clamp(posRef.current.z + Math.cos(yaw) * horizDist, -6.8, 7.1)
    );

    if (!camInitializedRef.current) {
      camInitializedRef.current = true;
      camera.position.copy(desiredCamPos.current);
    } else {
      const camLerp = reducedMotion ? 1 : Math.min(1, dt * 9);
      camera.position.lerp(desiredCamPos.current, camLerp);
    }
    lookTargetVec.current.set(posRef.current.x, posRef.current.y + 1.32, posRef.current.z);
    camera.lookAt(lookTargetVec.current);

    // Proximity check for artifacts (XZ distance <= 2.3m)
    let closestId: string | null = null;
    let closestDist = ARTIFACT_RANGE;
    for (const art of artifacts) {
      const dx = posRef.current.x - art.position[0];
      const dz = posRef.current.z - art.position[2];
      const d = Math.hypot(dx, dz);
      if (d <= closestDist) {
        closestDist = d;
        closestId = art.id;
      }
    }

    if (closestId !== nearbyArtifactRef.current) {
      nearbyArtifactRef.current = closestId;
      callbacksRef.current.onNearbyArtifactChange(closestId);
    }

    // Proximity check for Elevator Portal (XZ distance <= 2.5m)
    const portalDist = Math.hypot(
      posRef.current.x - portalPosition[0],
      posRef.current.z - portalPosition[2]
    );
    const isNearPortal = portalDist <= PORTAL_RANGE;
    if (isNearPortal !== nearPortalRef.current) {
      nearPortalRef.current = isNearPortal;
      callbacksRef.current.onNearPortalChange(isNearPortal);
    }
  });

  return (
    <group ref={playerGroupRef} position={[0, 0, 2.8]} rotation={[0, Math.PI, 0]}>
      <StylizedHumanoid
        preset="player"
        isWalking={isWalking}
        mood="engaged"
        animation="idle"
        wearHat
        showMoodIndicator={false}
        reducedMotion={reducedMotion}
      />
    </group>
  );
}
