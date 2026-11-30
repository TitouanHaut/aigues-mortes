/** Éléments de base de la scène 3D : caméra, lumière, tuiles, cases libres, glissement des objets. */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { PlacedTile } from "../../engine";
import { FOV, makeCamera, TH, type View } from "./layout";
import { spotTexture, tileMaterials } from "./materials";

/** Groupe qui glisse en douceur vers sa place (la pioche et la piste s'écartent). */
export function Glide({ x, z, reduced, children }: { x: number; z: number; reduced: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const placed = useRef(false);
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => { invalidate(); }, [x, z, invalidate]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (!placed.current || reduced) { g.position.set(x, 0, z); placed.current = true; return; }
    g.position.x = THREE.MathUtils.damp(g.position.x, x, 4, dt);
    g.position.z = THREE.MathUtils.damp(g.position.z, z, 4, dt);
    if (Math.abs(g.position.x - x) + Math.abs(g.position.z - z) > 1e-3) invalidate();
  });
  return <group ref={ref}>{children}</group>;
}


export function CameraRig({ view }: { view: View }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const { width, height } = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const c = makeCamera(view, width, height);
    camera.fov = FOV;
    camera.near = c.near;
    camera.far = c.far;
    camera.position.copy(c.position);
    camera.quaternion.copy(c.quaternion);
    camera.updateProjectionMatrix();
    invalidate();
  }, [view, width, height, camera, invalidate]);
  return null;
}

/** Soleil qui suit la vue, pour que les ombres couvrent toujours ce qu'on regarde. */
export function SunLight({ view }: { view: View }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const r = Math.max(6, view.dist * 0.9);
  useLayoutEffect(() => {
    const l = light.current;
    if (!l) return;
    l.target.position.set(view.tx, 0, view.tz);
    l.target.updateMatrixWorld();
    const s = l.shadow.camera;
    s.left = -r; s.right = r; s.top = r; s.bottom = -r;
    s.updateProjectionMatrix();
  }, [view, r]);
  return (
    <directionalLight ref={light} position={[view.tx + 4, 10, view.tz + 6]} intensity={2} castShadow
      shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} />
  );
}

export function Tile3D({ tile, lift = 0, opacity = 1 }: { tile: Pick<PlacedTile, "typeId" | "rot" | "x" | "y">; lift?: number; opacity?: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const materials = useMemo(() => tileMaterials(tile.typeId, invalidate, opacity), [tile.typeId, invalidate, opacity]);
  return (
    <mesh position={[tile.x + 0.5, TH / 2 + lift, tile.y + 0.5]} rotation={[0, -tile.rot * (Math.PI / 2), 0]}
      material={materials} castShadow receiveShadow>
      <boxGeometry args={[0.995, TH, 0.995]} />
    </mesh>
  );
}

export const TILE_FLIGHT = 0.55;
/** Épaisseur d'une tuile dans la pioche, sur la table. */
export const PILE_LAYER = 0.006;

/**
 * Une tuile qui se déplace en arc vers sa case : de la main au plateau, puis d'une case à l'autre
 * si l'on change d'avis. Elle tourne toujours dans le sens horaire quand on la fait pivoter.
 */
export function MovingTile({ typeId, rot, x, y, lift = 0, from, reduced, onArrive }: {
  typeId: string; rot: number; x: number; y: number; lift?: number;
  from: [number, number, number]; reduced: boolean; onArrive?: () => void;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const materials = useMemo(() => tileMaterials(typeId, invalidate), [typeId, invalidate]);
  const move = useRef<{ a: THREE.Vector3; b: THREE.Vector3; start: number | null; done: boolean } | null>(null);
  const spin = useRef({ yaw: -rot * (Math.PI / 2), last: rot });
  const tx = x + 0.5, ty = TH / 2 + lift, tz = y + 0.5;

  // Départ : la main (une seule fois, au montage).
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    m.position.set(...from);
    m.rotation.y = spin.current.yaw;
  }, []);
  // Nouvelle case visée : on repart d'où l'on est.
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    move.current = { a: m.position.clone(), b: new THREE.Vector3(tx, ty, tz), start: null, done: false };
    invalidate();
  }, [tx, ty, tz, invalidate]);
  useEffect(() => { invalidate(); }, [rot, invalidate]);

  useFrame(({ clock }, dt) => {
    const m = ref.current, mv = move.current;
    if (!m || !mv) return;
    const sp = spin.current;
    if (rot !== sp.last) {
      sp.yaw -= ((((rot - sp.last) % 4) + 4) % 4) * (Math.PI / 2);
      sp.last = rot;
    }
    m.rotation.y = reduced ? sp.yaw : THREE.MathUtils.damp(m.rotation.y, sp.yaw, 14, dt);
    let busy = Math.abs(m.rotation.y - sp.yaw) > 1e-3;
    if (!mv.done) {
      mv.start ??= clock.elapsedTime;
      const p = reduced ? 1 : Math.min(1, (clock.elapsedTime - mv.start) / TILE_FLIGHT);
      const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
      const dist = Math.hypot(mv.b.x - mv.a.x, mv.b.z - mv.a.z);
      m.position.lerpVectors(mv.a, mv.b, e);
      m.position.y += Math.sin(Math.PI * e) * Math.min(1.4, 0.25 + dist * 0.1);
      if (p >= 1) { mv.done = true; onArrive?.(); } else busy = true;
    }
    if (busy) invalidate();
  });
  return (
    <mesh ref={ref} material={materials} castShadow receiveShadow>
      <boxGeometry args={[0.995, TH, 0.995]} />
    </mesh>
  );
}

export function Outline({ x, y, color, lift = 0 }: { x: number; y: number; color: string; lift?: number }) {
  const h = TH + lift + 0.006, w = 0.04;
  const bars: Array<[number, number, number, number]> = [
    [x + 0.5, y + w / 2, 1, w], [x + 0.5, y + 1 - w / 2, 1, w],
    [x + w / 2, y + 0.5, w, 1], [x + 1 - w / 2, y + 0.5, w, 1],
  ];
  return (
    <group>
      {bars.map(([cx, cz, sx, sz], i) => (
        <mesh key={i} position={[cx, h, cz]}>
          <boxGeometry args={[sx, 0.012, sz]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
    </group>
  );
}

export function Spot({ x, y, hover }: { x: number; y: number; hover: boolean }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, 0.003, y + 0.5]} raycast={() => null}>
      <planeGeometry args={[0.94, 0.94]} />
      <meshBasicMaterial map={spotTexture()} transparent opacity={hover ? 1 : 0.7} depthWrite={false} />
    </mesh>
  );
}
