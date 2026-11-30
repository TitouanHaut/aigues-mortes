/**
 * Pioche en 3D : la pile des tuiles face cachée, et la tuile piochée qui se soulève,
 * se retourne et vient se poser à côté. Cliquer sur la tuile la fait tourner.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { backTexture, edgeTexture, faceTexture } from "./textures";

/** Épaisseur d'une tuile dans la pile, et de la tuile en main. */
const LAYER = 0.012;
const TILE_H = 0.05;
const PILE_X = -0.78;
/** Tuile en main : redressée vers le joueur, et surélevée d'autant pour ne pas toucher la table. */
const HAND_TILT = 0.62; // ≈ 35°
const DRAW_TIME = 0.75;

/** Où se pose la tuile piochée, par rapport à la pile, et de combien elle est redressée. */
export interface HandPlace { dx: number; dz: number; tilt: number }
const PANEL_HAND: HandPlace = { dx: 1.38, dz: 0.4, tilt: HAND_TILT };

/** Cadrage : point visé, et demi-largeur de scène qui doit toujours tenir dans l'image. */
const TARGET = new THREE.Vector3(-0.08, 0.22, 0.1);
const CAMERA = new THREE.Vector3(-0.08, 2.35, 2.75);
const HALF_WIDTH = 1.7;

export interface Pile3DProps {
  /** Tuiles encore dans la pioche (sans la tuile en main). */
  count: number;
  /** Tuile piochée, ou null (pion en cours, fin de partie). */
  tile: string | null;
  rot: number;
  /** Change à chaque nouvelle pioche : relance l'animation. */
  drawKey: string;
  onRotate?: () => void;
  reduced: boolean;
}

export default function Pile3D(props: Pile3DProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      camera={{ position: CAMERA.toArray(), fov: 30 }}
    >
      <Framing />
      <ambientLight intensity={1.1} />
      <directionalLight
        position={[2.2, 4, 2.6]}
        intensity={2.1}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-2}
        shadow-camera-right={2}
        shadow-camera-top={2}
        shadow-camera-bottom={-2}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[8, 8]} />
        <shadowMaterial opacity={0.22} />
      </mesh>
      <group position={[PILE_X, 0, 0]}>
        <PileScene {...props} />
      </group>
    </Canvas>
  );
}

/** Ajuste l'angle de vue à la largeur du panneau, pour que la pile ne soit jamais coupée. */
function Framing() {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  const { width, height } = useThree((st) => st.size);
  useLayoutEffect(() => {
    const aspect = width / Math.max(height, 1);
    const dist = CAMERA.distanceTo(TARGET);
    const needed = THREE.MathUtils.radToDeg(2 * Math.atan(HALF_WIDTH / (aspect * dist)));
    camera.fov = Math.max(30, needed);
    camera.position.copy(CAMERA);
    camera.lookAt(TARGET);
    camera.updateProjectionMatrix();
  }, [camera, width, height]);
  return null;
}

/**
 * La pile (centrée en x = z = 0, posée en y = 0) et la tuile piochée, sans scène autour :
 * sert aussi sur la table du plateau 3D. `hidden` : la tuile a quitté la main (posée sur le plateau).
 */
export function PileScene(props: Pile3DProps & { hand?: HandPlace; hidden?: boolean; layer?: number }) {
  const layer = props.layer ?? LAYER;
  return (
    <group>
      <Stack count={props.count} layer={layer} />
      {props.tile && (
        <group visible={!props.hidden}>
          <HandTile {...props} tile={props.tile} hand={props.hand ?? PANEL_HAND} layer={layer} />
        </group>
      )}
    </group>
  );
}

function Stack({ count, layer }: { count: number; layer: number }) {
  const h = Math.max(count, 0) * layer;
  const materials = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ map: edgeTexture(count), roughness: 0.9 });
    const top = new THREE.MeshStandardMaterial({ map: backTexture(), roughness: 0.75 });
    return [side, side, top, side, side, side];
  }, [count]);
  if (count <= 0) return null;
  return (
    <mesh position={[0, h / 2, 0]} material={materials} castShadow receiveShadow>
      <boxGeometry args={[1, h, 1]} />
    </mesh>
  );
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function HandTile({ count, tile, rot, drawKey, onRotate, reduced, hand, layer }: Pile3DProps & { tile: string; hand: HandPlace; layer: number }) {
  const invalidate = useThree((st) => st.invalidate);
  const handY = TILE_H / 2 + 0.5 * Math.sin(hand.tilt) + 0.02;
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Mesh>(null);
  const [face, setFace] = useState<THREE.Texture | null>(null);
  const [hover, setHover] = useState(false);

  useEffect(() => {
    let alive = true;
    faceTexture(tile).then((t) => alive && setFace(t)).catch(() => {});
    return () => { alive = false; };
  }, [tile]);

  const materials = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ map: edgeTexture(1), roughness: 0.9 });
    const top = new THREE.MeshStandardMaterial({ ...(face ? { map: face } : {}), color: face ? "#ffffff" : "#8cc152", roughness: 0.7 });
    const bottom = new THREE.MeshStandardMaterial({ map: backTexture(), roughness: 0.75 });
    return [side, side, top, bottom, side, side];
  }, [face]);

  // Animation : départ du haut de la pile, arc, retournement, puis rotation demandée.
  const anim = useRef({ key: "", start: 0, yaw: 0, lastRot: rot });
  useFrame(({ clock }, dt) => {
    const g = outer.current, m = inner.current;
    if (!g || !m) return;
    const a = anim.current;
    const now = clock.elapsedTime;
    if (a.key !== drawKey) {
      a.key = drawKey;
      a.start = now;
      a.yaw = -rot * (Math.PI / 2);
      a.lastRot = rot;
    }
    // Rotation : toujours dans le sens horaire, même de 3 à 0.
    if (rot !== a.lastRot) {
      a.yaw -= (((rot - a.lastRot) % 4) + 4) % 4 * (Math.PI / 2);
      a.lastRot = rot;
    }
    const t = reduced ? 1 : Math.min(1, (now - a.start) / DRAW_TIME);
    const e = ease(t);
    const fromY = Math.max(count, 0) * layer + TILE_H / 2 + 0.01;
    g.position.set(
      hand.dx * e,
      fromY + (handY - fromY) * e + Math.sin(Math.PI * e) * 0.55,
      hand.dz * e,
    );
    m.rotation.z = Math.PI * (1 - e); // face cachée au départ
    g.rotation.x = hand.tilt * e; // se redresse en arrivant
    const target = a.yaw;
    g.rotation.y = reduced || t < 1 ? target : THREE.MathUtils.damp(g.rotation.y, target, 14, dt);
    const s = hover && onRotate ? 1.04 : 1;
    g.scale.setScalar(THREE.MathUtils.damp(g.scale.x, s, 12, dt));
    // Scène redessinée à la demande : on continue tant que quelque chose bouge.
    if (t < 1 || Math.abs(g.rotation.y - target) > 1e-3 || Math.abs(g.scale.x - s) > 1e-3) invalidate();
  });

  useEffect(() => { invalidate(); }, [rot, drawKey, hover, face, invalidate]);
  useEffect(() => () => { document.body.style.cursor = ""; }, []);

  return (
    <group ref={outer}>
      <mesh
        ref={inner}
        material={materials}
        castShadow
        onClick={(e) => { e.stopPropagation(); onRotate?.(); }}
        onPointerOver={() => { setHover(true); if (onRotate) document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = ""; }}
      >
        <boxGeometry args={[1, TILE_H, 1]} />
      </mesh>
    </group>
  );
}
