import React, { Component, Suspense, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

export const MODEL_URLS = [
  '/models/apex_lobby_desk.glb',
  '/models/elevator_panel.glb',
  '/models/courtroom_bench.glb',
  '/models/hydra_war_table.glb',
  '/models/lobby_lounge_chair.glb',
  '/models/exec_chair.glb',
  '/models/witness_podium.glb',
  '/models/char_alex.glb',
  '/models/char_deadline.glb',
  '/models/char_doubtfire.glb',
  '/models/char_hydra_marcus.glb',
  '/models/char_hydra_vivian.glb',
  '/models/char_hydra_edward.glb',
] as const;

export function preloadGameModels(): void {
  for (const url of MODEL_URLS) {
    try {
      useGLTF.preload(url);
    } catch {
      // Safe no-op if preload is called before WebGL context is ready
    }
  }
}

interface ErrorBoundaryProps {
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class GlbErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    console.warn('[GlbModel] Falling back due to model load error:', error.message);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return this.props.fallback ?? <DefaultFallbackMesh />;
    }
    return this.props.children;
  }
}

function DefaultFallbackMesh() {
  return (
    <mesh castShadow receiveShadow position={[0, 0.5, 0]}>
      <boxGeometry args={[1.6, 1.0, 1.0]} />
      <meshStandardMaterial color="#1a2230" metalness={0.5} roughness={0.4} />
    </mesh>
  );
}

interface GlbInnerProps {
  url: string;
  groundAlign: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
}

function GlbInner({ url, groundAlign, castShadow, receiveShadow }: GlbInnerProps) {
  const { scene } = useGLTF(url);

  const { cloned, yOffset } = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
      }
    });

    let offset = 0;
    if (groundAlign) {
      const box = new THREE.Box3().setFromObject(clone);
      if (Number.isFinite(box.min.y)) {
        offset = -box.min.y;
      }
    }
    return { cloned: clone, yOffset: offset };
  }, [scene, groundAlign, castShadow, receiveShadow]);

  return <primitive object={cloned} position={[0, yOffset, 0]} />;
}

export interface GlbModelProps {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  groundAlign?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  fallback?: React.ReactNode;
}

export function GlbModel({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  groundAlign = true,
  castShadow = true,
  receiveShadow = true,
  fallback,
}: GlbModelProps) {
  const safeFallback = fallback ?? <DefaultFallbackMesh />;

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <GlbErrorBoundary fallback={safeFallback}>
        <Suspense fallback={safeFallback}>
          <GlbInner
            url={url}
            groundAlign={groundAlign}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
        </Suspense>
      </GlbErrorBoundary>
    </group>
  );
}
