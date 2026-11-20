/**
 * Piste de score en 3D : un chemin de 50 parcelles (0 à 49) qui serpente en 5 rangées,
 * séparées par des remparts crénelés avec une tour à toit rouge à chaque bout.
 * Le pion de chaque joueur avance case par case quand il marque. Au-delà de 49,
 * il repart de 0 et pose un jeton doré sous lui par tour de piste.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { meepleGeometry } from "./meeple";

export const CELLS = 50;
const COLS = 10;
const ROWS = CELLS / COLS;
/** Écart entre deux rangées (la place du rempart). */
const ROW_GAP = 1.5;
const BASE_H = 0.14;
const PARCEL_H = 0.1;
const TOP = BASE_H + PARCEL_H;
const PAWN_H = 0.95;
const LAP_H = 0.07;
/** Cases par seconde quand un pion avance. */
const SPEED = 9;

const WIDTH = COLS;
const DEPTH = (ROWS - 1) * ROW_GAP + 1;
/** Encombrement du socle sur la table (pour la poser à côté du plateau). */
export const TRACK_SIZE = { w: WIDTH + 1.1, d: DEPTH + 1 };

/**
 * Case (colonne, rangée) d'un numéro. La rangée 0 est devant : on part de la droite,
 * on va vers la gauche, on remonte d'une rangée, on repart vers la droite, etc.
 */
function cellCR(i: number): [number, number] {
  const n = ((i % CELLS) + CELLS) % CELLS;
  const row = Math.floor(n / COLS), k = n % COLS;
  return [row % 2 === 0 ? COLS - 1 - k : k, row];
}

const toXZ = (col: number, row: number): [number, number] => [
  col - (COLS - 1) / 2,
  (ROWS - 1 - row) * ROW_GAP - ((ROWS - 1) * ROW_GAP) / 2,
];

/** Position au centre d'une case, entre deux cases si `f` n'est pas entier. */
function trackPoint(f: number): [number, number] {
  const i = Math.floor(f), t = f - i;
  const [x0, z0] = toXZ(...cellCR(i)), [x1, z1] = toXZ(...cellCR(i + 1));
  return [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
}

const EARTH = "#e6cc97", EARTH_LIGHT = "#f1ddb0", EARTH_DARK = "#c9a96a";
const STONE = "#e8cb8a", STONE_LIGHT = "#f6e3b4", STONE_DARK = "#b08f52", ROOF = "#e05a36";
const GRASS = "#8cc152", GRASS_DARK = "#679e39";

export interface ScoreTrack3DProps {
  scores: number[];
  colors: string[];
  reduced: boolean;
  /** Jetons dorés sous le pion, un par tour de piste (sur la table, ce sont les tuiles 50 / 100). */
  lapTokens?: boolean;
}

export default function ScoreTrack3D(props: ScoreTrack3DProps) {
  return (
    <Canvas shadows dpr={[1, 2]} frameloop="demand" gl={{ alpha: true, antialias: true }} camera={{ fov: 26 }}>
      <Framing />
      <ambientLight intensity={1.15} />
      <directionalLight
        position={[4, 10, 7]}
        intensity={2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
      />
      <TrackScene {...props} />
    </Canvas>
  );
}

/** La piste et ses pions, sans scène autour : sert aussi sur la table du plateau 3D. */
export function TrackScene({ scores, colors, reduced, lapTokens = true }: ScoreTrack3DProps) {
  return (
    <group>
      <Track />
      {scores.map((s, i) => (
        <Pawn key={i} index={i} score={s} color={colors[i] ?? "#888"} scores={scores} reduced={reduced} lapTokens={lapTokens} />
      ))}
    </group>
  );
}

/** Caméra devant la piste, en hauteur, qui montre toujours tout le plateau. */
function Framing() {
  const camera = useThree((st) => st.camera) as THREE.PerspectiveCamera;
  const { width, height } = useThree((st) => st.size);
  useLayoutEffect(() => {
    const aspect = width / Math.max(height, 1);
    const target = new THREE.Vector3(0, 0.2, 0.35);
    const dir = new THREE.Vector3(0, 1.25, 1).normalize();
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const needW = (WIDTH / 2 + 1) / (Math.tan(half) * aspect);
    const needH = ((DEPTH / 2 + 1.2) / Math.tan(half)) * 0.82;
    camera.position.copy(target).addScaledVector(dir, Math.max(needW, needH));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
  }, [camera, width, height]);
  return null;
}

/** Dessus d'une parcelle : terre battue, bordure, numéro (plus marqué tous les 5). */
function parcelTexture(n: number): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = n % 5 === 0 ? EARTH_LIGHT : EARTH;
  g.fillRect(0, 0, 128, 128);
  // Quelques sillons, pour l'aspect de champ labouré.
  g.strokeStyle = "rgba(150, 110, 60, .18)";
  g.lineWidth = 3;
  for (let y = 22; y < 128; y += 20) {
    g.beginPath();
    g.moveTo(10, y + ((n * 7) % 9) - 4);
    g.lineTo(118, y + ((n * 5) % 9) - 4);
    g.stroke();
  }
  g.strokeStyle = EARTH_DARK;
  g.lineWidth = 6;
  g.strokeRect(3, 3, 122, 122);
  g.fillStyle = n % 5 === 0 ? "#3d2a12" : "#6b5230";
  g.font = `700 ${n % 5 === 0 ? 58 : 46}px Cinzel, Georgia, serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Rempart crénelé le long de x, de x0 à x1, avec une tour à chaque bout. */
function Wall({ x0, x1, z }: { x0: number; x1: number; z: number }) {
  const len = x1 - x0, cx = (x0 + x1) / 2;
  const merlons = Math.floor(len / 0.32);
  return (
    <group>
      <mesh position={[cx, BASE_H + 0.17, z]} castShadow receiveShadow>
        <boxGeometry args={[len, 0.34, 0.22]} />
        <meshStandardMaterial color={STONE} roughness={0.9} />
      </mesh>
      <mesh position={[cx, BASE_H + 0.345, z]} receiveShadow>
        <boxGeometry args={[len, 0.02, 0.24]} />
        <meshStandardMaterial color={STONE_DARK} roughness={0.9} />
      </mesh>
      {Array.from({ length: merlons }, (_, k) => (
        <mesh key={k} position={[x0 + (k + 0.5) * (len / merlons), BASE_H + 0.42, z]} castShadow>
          <boxGeometry args={[0.15, 0.13, 0.22]} />
          <meshStandardMaterial color={STONE_LIGHT} roughness={0.9} />
        </mesh>
      ))}
      {[x0, x1].map((x) => (
        <group key={x} position={[x, BASE_H, z]}>
          <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.27, 0.72, 16]} />
            <meshStandardMaterial color={STONE_LIGHT} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.72 + 0.22, 0]} castShadow>
            <coneGeometry args={[0.31, 0.44, 16]} />
            <meshStandardMaterial color={ROOF} roughness={0.8} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Track() {
  const parcels = useMemo(() => {
    const side = new THREE.MeshStandardMaterial({ color: EARTH_DARK, roughness: 0.95 });
    return Array.from({ length: CELLS }, (_, i) => {
      const top = new THREE.MeshStandardMaterial({ map: parcelTexture(i), roughness: 0.95 });
      const [x, z] = trackPoint(i);
      return { i, x, z, materials: [side, side, top, side, side, side] };
    });
  }, []);
  // Entre deux rangées, le rempart laisse libre la colonne où le chemin tourne.
  const walls = Array.from({ length: ROWS - 1 }, (_, r) => {
    const [, z0] = toXZ(0, r), [, z1] = toXZ(0, r + 1);
    const turnLeft = r % 2 === 0; // la rangée 0 finit à gauche, la 1 à droite, etc.
    const half = (COLS - 1) / 2;
    return { z: (z0 + z1) / 2, x0: turnLeft ? -half + 0.6 : -half - 0.35, x1: turnLeft ? half + 0.35 : half - 0.6 };
  });
  return (
    <group>
      {/* Socle : un pré bordé de vert sombre. */}
      <mesh position={[0, BASE_H / 2 - 0.02, 0]} receiveShadow castShadow>
        <boxGeometry args={[WIDTH + 1.1, BASE_H, DEPTH + 1]} />
        <meshStandardMaterial color={GRASS_DARK} roughness={1} />
      </mesh>
      <mesh position={[0, BASE_H - 0.015, 0]} receiveShadow>
        <boxGeometry args={[WIDTH + 0.8, 0.01, DEPTH + 0.7]} />
        <meshStandardMaterial color={GRASS} roughness={1} />
      </mesh>
      {parcels.map((p) => (
        <mesh key={p.i} position={[p.x, BASE_H + PARCEL_H / 2, p.z]} material={p.materials} receiveShadow>
          <boxGeometry args={[0.92, PARCEL_H, 0.92]} />
        </mesh>
      ))}
      {walls.map((w, k) => <Wall key={k} {...w} />)}
    </group>
  );
}

/** Décalage dans une case quand plusieurs pions s'y trouvent. */
const SLOTS: Array<[number, number]> = [[0, 0], [-0.2, -0.16], [0.2, -0.16], [-0.2, 0.18], [0.2, 0.18], [0, 0.02]];

function Pawn({ index, score, color, scores, reduced, lapTokens }: { index: number; score: number; color: string; scores: number[]; reduced: boolean; lapTokens: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const shown = useRef(score);
  const invalidate = useThree((st) => st.invalidate);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.55 }), [color]);
  const lapMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f2c14e", metalness: 0.3, roughness: 0.4 }), []);

  // Place dans la case : rang parmi les joueurs qui finiront sur la même case.
  const same = scores.map((s, i) => [s % CELLS, i] as const).filter(([c]) => c === score % CELLS).map(([, i]) => i);
  const slot = same.length > 1 ? SLOTS[same.indexOf(index) % SLOTS.length]! : SLOTS[0]!;
  const laps = lapTokens ? Math.floor(score / CELLS) : 0;
  // La pioche n'est redessinée qu'à la demande : un nouveau score relance l'animation.
  useEffect(() => { invalidate(); }, [score, slot, invalidate]);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    if (reduced || score < shown.current) shown.current = score;
    else if (shown.current < score) {
      // Le grand saut du 49 au 0 prend un peu plus de temps qu'une case.
      const slow = Math.floor(shown.current) % CELLS === CELLS - 1 ? 0.35 : 1;
      shown.current = Math.min(score, shown.current + SPEED * slow * Math.min(dt, 0.05));
    }
    const f = shown.current;
    const [x, z] = trackPoint(f);
    const frac = f - Math.floor(f);
    // Du 49 au 0, le pion traverse le plateau : un grand saut.
    const lapJump = Math.floor(f) % CELLS === CELLS - 1;
    const hop = shown.current < score ? Math.sin(Math.PI * frac) * (lapJump ? 1.6 : 0.35) : 0;
    // Le décalage n'est appliqué qu'à l'arrivée, pour ne pas zigzaguer en chemin.
    const settle = shown.current === score ? 1 : 0;
    g.position.set(x + slot[0] * settle, TOP + hop, z + slot[1] * settle);
    if (shown.current < score) invalidate();
  });

  return (
    <group ref={ref}>
      {Array.from({ length: laps }, (_, k) => (
        <mesh key={k} position={[0, LAP_H / 2 + k * LAP_H, 0]} material={lapMaterial} castShadow>
          <cylinderGeometry args={[0.22, 0.22, LAP_H * 0.9, 20]} />
        </mesh>
      ))}
      <mesh geometry={meepleGeometry()} material={material} scale={[PAWN_H, PAWN_H, PAWN_H]} position={[0, laps * LAP_H, 0]} castShadow />
    </group>
  );
}
