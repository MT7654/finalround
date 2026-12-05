import React, { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles, Text } from '@react-three/drei';
import * as THREE from 'three';
import { ARTIFACTS, type Artifact, type RunState } from '@final-round/shared';
import { GlbModel } from '../components/GlbModel';
import { ThirdPersonPlayer } from '../controls/ThirdPersonPlayer';
import {
  getFrostedGlassTexture,
  getMahoganyWoodTexture,
  getParquetFloorTextures,
  getSignboardTexture,
  getWainscotingWallTexture,
} from './noirTextures';

interface CareerArtifactOverride {
  id?: string;
  title?: string;
  origin?: string;
  sourceBadge?: string;
  publicSource?: string;
}

interface CareerEncounterLike {
  encounterId?: string;
  title?: string;
  bossName?: string;
  artifacts?: CareerArtifactOverride[];
}

interface CareerPlanLike {
  roleTitle?: string;
  companyName?: string;
  artifacts?: CareerArtifactOverride[];
  encounters?: CareerEncounterLike[] | Record<string, CareerEncounterLike>;
}

type RunStateWithCareer = RunState & {
  campaignType?: 'story' | 'career';
  careerPlan?: CareerPlanLike;
};

const PORTAL_POSITION: [number, number, number] = [0, 0, -6.8];

interface BrassWallSconceProps {
  position: [number, number, number];
  rotationY?: number;
  withLight?: boolean;
}

function BrassWallSconce({ position, rotationY = 0, withLight = false }: BrassWallSconceProps) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Brass backplate */}
      <mesh>
        <boxGeometry args={[0.14, 0.3, 0.04]} />
        <meshStandardMaterial color="#b8893c" metalness={0.85} roughness={0.24} />
      </mesh>
      {/* Curved arm & frosted amber glass globe */}
      <mesh position={[0, 0.06, 0.14]}>
        <cylinderGeometry args={[0.075, 0.055, 0.22, 12]} />
        <meshStandardMaterial
          color="#ffdfb0"
          emissive="#ffbe6b"
          emissiveIntensity={1.9}
          roughness={0.2}
        />
      </mesh>
      <mesh position={[0, -0.06, 0.12]}>
        <cylinderGeometry args={[0.06, 0.04, 0.04, 12]} />
        <meshStandardMaterial color="#b8893c" metalness={0.85} roughness={0.24} />
      </mesh>
      {withLight && (
        <pointLight position={[0, 0.05, 0.35]} intensity={8} distance={9} color="#ffcb80" />
      )}
    </group>
  );
}

interface FrostedOfficeDoorProps {
  position: [number, number, number];
  rotationY: number;
  plaqueTitle: string;
  plaqueSub: string;
  frostedTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
}

function FrostedOfficeDoor({
  position,
  rotationY,
  plaqueTitle,
  plaqueSub,
  frostedTex,
  woodTex,
}: FrostedOfficeDoorProps) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Mahogany door frame */}
      <mesh castShadow receiveShadow position={[0, 1.55, 0]}>
        <boxGeometry args={[1.62, 3.1, 0.16]} />
        <meshStandardMaterial map={woodTex} roughness={0.45} metalness={0.12} />
      </mesh>
      {/* Lower wooden door panel */}
      <mesh position={[0, 0.65, 0.05]}>
        <boxGeometry args={[1.32, 1.15, 0.08]} />
        <meshStandardMaterial color="#2a140b" roughness={0.48} metalness={0.1} />
      </mesh>
      {/* Frosted backlit upper glass pane */}
      <mesh position={[0, 2.02, 0.06]}>
        <planeGeometry args={[1.24, 1.48]} />
        <meshStandardMaterial
          map={frostedTex}
          emissive="#e8b872"
          emissiveIntensity={0.42}
          roughness={0.25}
        />
      </mesh>
      {/* Stenciled Gold Lettering on Frosted Glass */}
      <Text
        position={[0, 2.18, 0.075]}
        fontSize={0.095}
        color="#1d140c"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.06}
      >
        {plaqueTitle}
      </Text>
      <Text
        position={[0, 2.0, 0.075]}
        fontSize={0.068}
        color="#3b2614"
        anchorX="center"
        anchorY="middle"
        letterSpacing={0.08}
      >
        {plaqueSub}
      </Text>
      {/* Brass door handle */}
      <mesh position={[0.52, 1.12, 0.12]}>
        <boxGeometry args={[0.04, 0.18, 0.06]} />
        <meshStandardMaterial color="#d4a348" metalness={0.88} roughness={0.2} />
      </mesh>
    </group>
  );
}

interface ArtifactPedestalProps {
  artifact: Artifact;
  displayTitle: string;
  originBadge?: string;
  discovered: boolean;
  isNearby: boolean;
  onInteract: (id: string) => void;
  reducedMotion: boolean;
  woodTex: THREE.CanvasTexture;
}

function ArtifactPedestal({
  artifact,
  displayTitle,
  originBadge,
  discovered,
  isNearby,
  onInteract,
  reducedMotion,
  woodTex,
}: ArtifactPedestalProps) {
  const itemRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  const accentColor = discovered ? '#10b981' : '#e5a93c';
  const emissiveColor = discovered ? '#14b8a6' : '#f59e0b';
  const isPortfolio = artifact.type === 'portfolio';

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (itemRef.current && !reducedMotion) {
      itemRef.current.position.y =
        artifact.position[1] + Math.sin(t * 1.9 + artifact.position[0]) * 0.045;
      itemRef.current.rotation.y = Math.sin(t * 0.65 + artifact.position[2]) * 0.25;
    }
    if (ringRef.current) {
      const pulse = isNearby && !reducedMotion ? 1 + Math.sin(t * 4.5) * 0.09 : 1;
      ringRef.current.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group position={[artifact.position[0], 0, artifact.position[2]]}>
      {/* Mahogany & Brass Museum Pedestal */}
      <mesh castShadow receiveShadow position={[0, 0.42, 0]}>
        <boxGeometry args={[0.48, 0.84, 0.48]} />
        <meshStandardMaterial map={woodTex} roughness={0.44} metalness={0.12} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <boxGeometry args={[0.56, 0.1, 0.56]} />
        <meshStandardMaterial color="#1f110a" roughness={0.5} />
      </mesh>
      {/* Brass top rim */}
      <mesh position={[0, 0.855, 0]}>
        <boxGeometry args={[0.52, 0.035, 0.52]} />
        <meshStandardMaterial
          color="#c89b4b"
          emissive={emissiveColor}
          emissiveIntensity={isNearby || hovered ? 0.85 : 0.2}
          metalness={0.85}
          roughness={0.22}
        />
      </mesh>

      {/* Subtle golden/emerald highlight ring on parquet floor */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
        <ringGeometry args={[isNearby ? 0.54 : 0.38, isNearby ? 0.64 : 0.43, 36]} />
        <meshBasicMaterial
          color={isNearby ? '#fbbf24' : accentColor}
          transparent
          opacity={isNearby ? 0.9 : 0.36}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Authentic Noir Case Dossier / Leather Portfolio Binder */}
      <group
        ref={itemRef}
        position={[0, artifact.position[1], 0]}
        onClick={(e) => {
          e.stopPropagation();
          onInteract(artifact.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        {isPortfolio ? (
          // Leather-Bound Portfolio Binder with brass clasp
          <group rotation={[-0.38, 0, 0]}>
            <mesh castShadow>
              <boxGeometry args={[0.42, 0.52, 0.06]} />
              <meshStandardMaterial
                color={discovered ? '#134e4a' : '#4a2517'}
                emissive={emissiveColor}
                emissiveIntensity={hovered || isNearby ? 0.45 : 0.16}
                roughness={0.42}
                metalness={0.18}
              />
            </mesh>
            {/* Brass corner clasps & emblem */}
            <mesh position={[0, 0.08, 0.034]}>
              <boxGeometry args={[0.26, 0.055, 0.01]} />
              <meshStandardMaterial color="#d4a348" metalness={0.85} roughness={0.2} />
            </mesh>
            <mesh position={[0, -0.05, 0.034]}>
              <boxGeometry args={[0.2, 0.024, 0.01]} />
              <meshBasicMaterial color={discovered ? '#5eead4' : '#fde68a'} />
            </mesh>
          </group>
        ) : (
          // Glowing Manila Case Dossier with Red "CONFIDENTIAL" Stamp
          <group rotation={[-0.42, 0, 0.06]}>
            <mesh castShadow>
              <boxGeometry args={[0.44, 0.34, 0.038]} />
              <meshStandardMaterial
                color={discovered ? '#c6dfd9' : '#d9c091'}
                emissive={emissiveColor}
                emissiveIntensity={hovered || isNearby ? 0.55 : 0.22}
                roughness={0.58}
              />
            </mesh>
            {/* Folder tab */}
            <mesh position={[-0.12, 0.185, 0]}>
              <boxGeometry args={[0.16, 0.04, 0.036]} />
              <meshStandardMaterial color={discovered ? '#a7d3c8' : '#ccb07d'} roughness={0.6} />
            </mesh>
            {/* Red confidential stamp bar */}
            <mesh position={[0.04, 0.04, 0.022]} rotation={[0, 0, -0.14]}>
              <boxGeometry args={[0.22, 0.042, 0.006]} />
              <meshBasicMaterial color={discovered ? '#0f766e' : '#991b1b'} />
            </mesh>
            {/* Document lines */}
            <mesh position={[0, -0.06, 0.022]}>
              <boxGeometry args={[0.28, 0.016, 0.004]} />
              <meshBasicMaterial color="#3b2f23" />
            </mesh>
          </group>
        )}
      </group>

      {/* Floating diegetic label when nearby or hovered */}
      {(isNearby || hovered) && (
        <group position={[0, artifact.position[1] + 0.56, 0]}>
          {originBadge && (
            <Text
              position={[0, 0.16, 0]}
              fontSize={0.085}
              color={
                originBadge === 'POSTING'
                  ? '#38bdf8'
                  : originBadge === 'USER'
                  ? '#34d399'
                  : '#fbbf24'
              }
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.12}
              outlineWidth={0.01}
              outlineColor="#14100d"
            >
              {`[${originBadge}]`}
            </Text>
          )}
          <Text
            fontSize={0.135}
            color="#fde68a"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.014}
            outlineColor="#14100d"
          >
            {discovered ? '[E] REVIEW DOSSIER' : '[E] INSPECT EVIDENCE'}
          </Text>
          <Text
            position={[0, -0.18, 0]}
            fontSize={0.105}
            color="#f5e7c8"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.012}
            outlineColor="#14100d"
          >
            {displayTitle}
          </Text>
        </group>
      )}
    </group>
  );
}

export interface LobbySceneProps {
  runState?: RunState;
  discoveredArtifacts: string[];
  nearbyArtifactId: string | null;
  onNearbyArtifactChange: (id: string | null) => void;
  onNearPortalChange: (near: boolean) => void;
  onInteractArtifact: (id: string) => void;
  onOpenFloorDirectory: () => void;
  reducedMotion: boolean;
}

export function LobbyScene({
  runState,
  discoveredArtifacts,
  nearbyArtifactId,
  onNearbyArtifactChange,
  onNearPortalChange,
  onInteractArtifact,
  onOpenFloorDirectory,
  reducedMotion,
}: LobbySceneProps) {
  const lobbyArtifacts = useMemo(() => ARTIFACTS.filter((a) => a.scene === 'lobby'), []);

  const careerMeta = useMemo(() => {
    const ext = runState as RunStateWithCareer | undefined;
    const isCareer = ext?.campaignType === 'career' && Boolean(ext?.careerPlan);
    const plan = ext?.careerPlan;

    const careerList: CareerArtifactOverride[] = [];
    const findEncounter = (id: string): CareerEncounterLike | undefined => {
      if (!plan?.encounters) return undefined;
      if (Array.isArray(plan.encounters)) {
        return plan.encounters.find((e) => e?.encounterId === id);
      }
      return plan.encounters[id];
    };

    if (isCareer && plan) {
      if (Array.isArray(plan.artifacts)) {
        careerList.push(...plan.artifacts);
      }
      if (plan.encounters) {
        const encList: CareerEncounterLike[] = Array.isArray(plan.encounters)
          ? plan.encounters
          : Object.values(plan.encounters);
        for (const enc of encList) {
          if (Array.isArray(enc?.artifacts)) {
            careerList.push(...enc.artifacts);
          }
        }
      }
    }

    const overrides = new Map<string, { title: string; badge?: string }>();
    lobbyArtifacts.forEach((art, idx) => {
      const matched =
        careerList.find((c) => c.id && c.id === art.id) ?? careerList[idx];
      if (matched?.title) {
        const rawBadge = (matched.origin ?? matched.sourceBadge ?? '').toUpperCase();
        const badge =
          rawBadge.includes('POST')
            ? 'POSTING'
            : rawBadge.includes('USER') || rawBadge.includes('RESUME') || rawBadge.includes('CV')
            ? 'USER'
            : rawBadge
            ? 'SIMULATION'
            : art.type === 'portfolio'
            ? 'USER'
            : 'POSTING';
        overrides.set(art.id, { title: matched.title, badge });
      } else if (isCareer) {
        overrides.set(art.id, {
          title: art.title,
          badge: art.type === 'portfolio' ? 'USER' : 'SIMULATION',
        });
      }
    });

    const signboardLines = isCareer && plan
      ? [
          `FL 20 · ${(findEncounter('deadline')?.title ?? plan.roleTitle ?? 'PITCH ELEVATOR').slice(0, 26).toUpperCase()}  →`,
          `FL 42 · ${(findEncounter('doubtfire')?.title ?? 'EVIDENCE AUDIT').slice(0, 26).toUpperCase()}  →`,
          `FL 55 · ${(findEncounter('hydra')?.title ?? 'STAKEHOLDER PANEL').slice(0, 26).toUpperCase()}  →`,
        ]
      : [
          'INTERVIEW ROOM 20 · MR. DEADLINE  →',
          'COURTROOM 42 · MS. DOUBTFIRE  →',
          'WAR ROOM 55 · HYDRA PANEL  →',
        ];

    return { overrides, signboardLines };
  }, [runState, lobbyArtifacts]);

  const { floorMap, floorRoughness, wallTex, frostedTex, woodTex, signboardTex } = useMemo(() => {
    const parquet = getParquetFloorTextures();
    const fMap = parquet.map.clone();
    fMap.needsUpdate = true;
    fMap.repeat.set(7, 7);

    const fRough = parquet.roughnessMap.clone();
    fRough.needsUpdate = true;
    fRough.repeat.set(7, 7);

    const wTex = getWainscotingWallTexture().clone();
    wTex.needsUpdate = true;
    wTex.repeat.set(4, 1);

    const sTex = getSignboardTexture(careerMeta.signboardLines);

    return {
      floorMap: fMap,
      floorRoughness: fRough,
      wallTex: wTex,
      frostedTex: getFrostedGlassTexture(),
      woodTex: getMahoganyWoodTexture(),
      signboardTex: sTex,
    };
  }, [careerMeta.signboardLines]);

  const [portalHovered, setPortalHovered] = useState(false);
  const [isNearPortal, setIsNearPortal] = useState(false);
  const portalGlowRef = useRef<THREE.Mesh>(null);

  const handleNearPortal = (near: boolean) => {
    setIsNearPortal(near);
    onNearPortalChange(near);
  };

  useFrame((state) => {
    if (portalGlowRef.current && !reducedMotion) {
      const pulse = 0.58 + Math.sin(state.clock.elapsedTime * 2.8) * 0.22;
      const mat = portalGlowRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = isNearPortal || portalHovered ? pulse : 0.28;
    }
  });

  const pillarZCoords = [-5.6, -1.6, 2.4, 6.4];

  return (
    <group>
      {/* Warm Neo-Noir Umber Atmosphere (NOT pitch black!) */}
      <color attach="background" args={['#141210']} />
      <fog attach="fog" args={['#141210', 14, 38]} />

      {/* Warm Chiaroscuro Tungsten + Cool Moonlit Fill */}
      <ambientLight intensity={0.42} color="#d6c5ae" />
      <hemisphereLight args={['#ffdfb0', '#241c16', 0.55]} />

      {/* Warm Tungsten Overhead Pools */}
      <spotLight
        position={[0, 9.5, 2.2]}
        angle={0.68}
        penumbra={0.7}
        intensity={90}
        color="#ffdfb0"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <spotLight
        position={[0, 8.8, -5.2]}
        angle={0.58}
        penumbra={0.72}
        intensity={65}
        color="#ffcb80"
      />

      {/* Cool Steel-Blue Moonlit Window Fill from sides */}
      <pointLight position={[-7.2, 4.8, 1.5]} intensity={18} distance={18} color="#5b7fa6" />
      <pointLight position={[7.2, 4.8, -2.5]} intensity={18} distance={18} color="#5b7fa6" />

      {/* Emerald-Gold Banker's Lamp Glow right over the Reception Desk */}
      <pointLight position={[0.9, 1.55, -1.1]} intensity={10} distance={5.5} color="#7ce39c" />

      {/* Checkerboard Parquet Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial
          map={floorMap}
          roughnessMap={floorRoughness}
          roughness={0.55}
          metalness={0.14}
        />
      </mesh>

      {/* Subtle Brass Floor Runner Strips */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-3.35, 0.008, -0.8]}>
        <planeGeometry args={[0.055, 12.2]} />
        <meshStandardMaterial color="#c89b4b" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[3.35, 0.008, -0.8]}>
        <planeGeometry args={[0.055, 12.2]} />
        <meshStandardMaterial color="#c89b4b" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Mahogany & Warm Plaster Wainscoting Perimeter Walls */}
      <mesh receiveShadow position={[0, 3.6, -8.2]}>
        <boxGeometry args={[17.5, 7.2, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.72} />
      </mesh>
      <mesh receiveShadow position={[-8.5, 3.6, 0]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[17.5, 7.2, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.72} />
      </mesh>
      <mesh receiveShadow position={[8.5, 3.6, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <boxGeometry args={[17.5, 7.2, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.72} />
      </mesh>
      <mesh receiveShadow position={[0, 3.6, 8.2]}>
        <boxGeometry args={[17.5, 7.2, 0.45]} />
        <meshStandardMaterial map={wallTex} roughness={0.72} />
      </mesh>

      {/* Coffered Dark Wood Ceiling */}
      <mesh position={[0, 7.25, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[18, 18]} />
        <meshStandardMaterial color="#1f1510" roughness={0.75} />
      </mesh>

      {/* Frosted Glass Office Doors along Side Walls */}
      <FrostedOfficeDoor
        position={[-8.22, 0, -3.6]}
        rotationY={Math.PI / 2}
        plaqueTitle="APEX DYNAMICS"
        plaqueSub="EXECUTIVE RECRUITMENT"
        frostedTex={frostedTex}
        woodTex={woodTex}
      />
      <FrostedOfficeDoor
        position={[-8.22, 0, 0.4]}
        rotationY={Math.PI / 2}
        plaqueTitle="FLOOR 20"
        plaqueSub="EXECUTION · MR. DEADLINE"
        frostedTex={frostedTex}
        woodTex={woodTex}
      />
      <FrostedOfficeDoor
        position={[8.22, 0, -3.6]}
        rotationY={-Math.PI / 2}
        plaqueTitle="AUDIT & COUNSEL"
        plaqueSub="COURTROOM 42"
        frostedTex={frostedTex}
        woodTex={woodTex}
      />
      <FrostedOfficeDoor
        position={[8.22, 0, 0.4]}
        rotationY={-Math.PI / 2}
        plaqueTitle="WAR ROOM 55"
        plaqueSub="HYDRA EXECUTIVE PANEL"
        frostedTex={frostedTex}
        woodTex={woodTex}
      />

      {/* Mahogany Architectural Pillars with Brass Wall Sconces */}
      {pillarZCoords.map((z, idx) => (
        <React.Fragment key={z}>
          {([-7.85, 7.85] as const).map((x) => (
            <group key={`${x}_${z}`} position={[x, 0, z]}>
              <mesh castShadow receiveShadow position={[0, 3.6, 0]}>
                <boxGeometry args={[0.78, 7.2, 0.78]} />
                <meshStandardMaterial map={woodTex} roughness={0.48} metalness={0.1} />
              </mesh>
              <mesh position={[0, 0.22, 0]}>
                <boxGeometry args={[0.92, 0.44, 0.92]} />
                <meshStandardMaterial color="#1b0e08" roughness={0.5} />
              </mesh>
              <BrassWallSconce
                position={[x > 0 ? -0.41 : 0.41, 2.55, 0]}
                rotationY={x > 0 ? -Math.PI / 2 : Math.PI / 2}
                withLight={idx === 1 || idx === 2}
              />
            </group>
          ))}
        </React.Fragment>
      ))}

      {/* Wall-Mounted L.A. Noire Directional Signboard beside Elevator Portal */}
      <group position={[3.65, 2.45, -7.88]}>
        <mesh castShadow>
          <boxGeometry args={[2.55, 1.15, 0.08]} />
          <meshStandardMaterial color="#2a180e" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0, 0.048]}>
          <planeGeometry args={[2.42, 1.04]} />
          <meshStandardMaterial
            map={signboardTex}
            emissive="#ffdfb0"
            emissiveIntensity={0.14}
            roughness={0.35}
          />
        </mesh>
        <BrassWallSconce position={[0, 0.75, 0.04]} withLight />
      </group>

      {/* Blender Bespoke Mahogany APEX Reception Desk (with Banker's Lamp & Typewriter) */}
      <GlbModel url="/models/apex_lobby_desk.glb" position={[0, 0, -1.2]} groundAlign />

      {/* Art-Deco Tufted Cognac Leather Lounge Chairs framing the Lobby */}
      <GlbModel
        url="/models/lobby_lounge_chair.glb"
        position={[-6.0, 0, 3.6]}
        rotation={[0, Math.PI * 0.35, 0]}
        groundAlign
      />
      <GlbModel
        url="/models/lobby_lounge_chair.glb"
        position={[6.0, 0, 3.6]}
        rotation={[0, -Math.PI * 0.35, 0]}
        groundAlign
      />
      <GlbModel
        url="/models/lobby_lounge_chair.glb"
        position={[-6.1, 0, 0.3]}
        rotation={[0, Math.PI * 0.5, 0]}
        groundAlign
      />
      <GlbModel
        url="/models/lobby_lounge_chair.glb"
        position={[6.1, 0, 0.3]}
        rotation={[0, -Math.PI * 0.5, 0]}
        groundAlign
      />

      {/* 6 Physical Interactable Noir Dossiers / Portfolio Binders */}
      {lobbyArtifacts.map((artifact) => {
        const override = careerMeta.overrides.get(artifact.id);
        return (
          <ArtifactPedestal
            key={artifact.id}
            artifact={artifact}
            displayTitle={override?.title ?? artifact.title}
            originBadge={override?.badge}
            discovered={discoveredArtifacts.includes(artifact.id)}
            isNearby={nearbyArtifactId === artifact.id}
            onInteract={onInteractArtifact}
            reducedMotion={reducedMotion}
            woodTex={woodTex}
          />
        );
      })}

      {/* Art-Deco Brass & Glass Elevator Portal at [0, 0, -7.2] */}
      <group
        position={[0, 0, -7.2]}
        onClick={(e) => {
          e.stopPropagation();
          onOpenFloorDirectory();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setPortalHovered(true);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          setPortalHovered(false);
          document.body.style.cursor = 'auto';
        }}
      >
        {/* Mahogany & Brass Portal Arch */}
        <mesh castShadow position={[-1.78, 2.35, 0]}>
          <boxGeometry args={[0.36, 4.7, 0.48]} />
          <meshStandardMaterial map={woodTex} roughness={0.42} metalness={0.15} />
        </mesh>
        <mesh castShadow position={[1.78, 2.35, 0]}>
          <boxGeometry args={[0.36, 4.7, 0.48]} />
          <meshStandardMaterial map={woodTex} roughness={0.42} metalness={0.15} />
        </mesh>
        <mesh castShadow position={[0, 4.65, 0]}>
          <boxGeometry args={[4.2, 0.68, 0.56]} />
          <meshStandardMaterial color="#21140d" metalness={0.35} roughness={0.38} />
        </mesh>

        {/* Brushed Brass Arch Trim */}
        <mesh position={[0, 4.3, 0.29]}>
          <boxGeometry args={[3.72, 0.08, 0.05]} />
          <meshStandardMaterial
            color="#d4a348"
            emissive="#f59e0b"
            emissiveIntensity={portalHovered || isNearPortal ? 1.4 : 0.65}
            metalness={0.85}
            roughness={0.2}
          />
        </mesh>

        {/* Art-Deco Frosted Brass Elevator Doors */}
        <mesh position={[-0.78, 2.12, 0.05]}>
          <boxGeometry args={[1.48, 4.2, 0.08]} />
          <meshStandardMaterial
            map={frostedTex}
            color="#c7b28f"
            emissive="#e0a958"
            emissiveIntensity={portalHovered || isNearPortal ? 0.35 : 0.14}
            metalness={0.35}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0.78, 2.12, 0.05]}>
          <boxGeometry args={[1.48, 4.2, 0.08]} />
          <meshStandardMaterial
            map={frostedTex}
            color="#c7b28f"
            emissive="#e0a958"
            emissiveIntensity={portalHovered || isNearPortal ? 0.35 : 0.14}
            metalness={0.35}
            roughness={0.22}
          />
        </mesh>

        {/* Header Sign */}
        <Text
          position={[0, 4.66, 0.32]}
          fontSize={0.17}
          color="#f7dca3"
          anchorX="center"
          anchorY="middle"
          letterSpacing={0.08}
        >
          APEX ELEVATOR — PRESS [E] TO BOARD
        </Text>

        {/* Warm Brass Floor Threshold Glow */}
        <mesh ref={portalGlowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0.85]}>
          <planeGeometry args={[3.2, 1.3]} />
          <meshBasicMaterial color="#e5a93c" transparent opacity={0.3} />
        </mesh>
      </group>

      {/* Warm Noir Dust Motes in Tungsten Beams */}
      {!reducedMotion && (
        <Sparkles
          count={42}
          scale={[14, 5.5, 14]}
          position={[0, 3.0, 0]}
          size={1.4}
          speed={0.18}
          opacity={0.32}
          color="#ffdfb0"
        />
      )}

      {/* Third-Person Player Controller (Alex Morgan in Noir Fedora) */}
      <ThirdPersonPlayer
        artifacts={lobbyArtifacts}
        portalPosition={PORTAL_POSITION}
        onNearbyArtifactChange={onNearbyArtifactChange}
        onNearPortalChange={handleNearPortal}
        onInteractArtifact={onInteractArtifact}
        onOpenFloorDirectory={onOpenFloorDirectory}
        reducedMotion={reducedMotion}
      />
    </group>
  );
}
