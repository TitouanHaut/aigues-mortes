/** Pions en 3D : sur leur tuile, dans la réserve de chaque joueur, en vol, et les emplacements où les poser. */
import { useFrame, useThree } from "@react-three/fiber";
import { playMeeple, playReturn } from "../sound";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { type FigureKind, figureOf, type Good, type Meeple, type PlacedTile, posKey, tileType } from "../../engine";
import { machineAnchor } from "../flight";
import { zoneAnchor } from "../anchors";
import { figurePath } from "../Meeple";
import type { FinaleMeeple } from "../finale";
import { figureGeometry, figureScale, meepleGeometry } from "./meeple";
import { CELLS } from "./ScoreTrack3D";
import { LAP_SIZE, LAP_STEP, MEEPLE, RESERVE_D, RESERVE_STEP, RESERVE_W, type Seat, TH } from "./layout";
import { GoodsCards, LapTile } from "./tokens";

/** Position d'un pion sur sa tuile, et s'il est couché (paysan). */
export function meeplePose(tile: Pick<PlacedTile, "typeId" | "rot" | "x" | "y">, zone: number) {
  const [ax, ay] = zoneAnchor(tile.typeId, zone, tile.rot);
  const lying = tileType(tile.typeId).zones[zone]?.type === "pre";
  return { x: tile.x + ax / 100, z: tile.y + ay / 100, lying };
}

/** Figure à part : l'abbé, le grand pion, le bâtisseur ou le cochon (un pion ordinaire : undefined). */
export type Special = Exclude<FigureKind, "pion">;
export const specialOf = (m: { abbot?: boolean; big?: boolean; builder?: boolean; pig?: boolean }): Special | undefined => {
  const k = figureOf(m);
  return k === "pion" ? undefined : k;
};

export function MeepleBody({ x, z, lying, color, opacity = 1, kind }: { x: number; z: number; lying: boolean; color: string; opacity?: number; kind?: Special }) {
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.55, transparent: opacity < 1, opacity }),
    [color, opacity],
  );
  // Couché : sur le dos, la tête vers le nord, centré sur l'emplacement.
  const size = MEEPLE * figureScale(kind);
  return lying && kind !== "cochon" ? (
    <mesh geometry={meepleGeometry()} material={material} scale={size}
      position={[x, TH + 0.05, z + size / 2]} rotation={[-Math.PI / 2, 0, 0]} castShadow />
  ) : (
    <mesh geometry={figureGeometry(kind)} material={material} scale={size} position={[x, TH, z]} castShadow />
  );
}

export function Meeple3D({ tile, zone, color, onOver, onOut, kind }: {
  tile: PlacedTile; zone: number; color: string; onOver: () => void; onOut: () => void; kind?: Special;
}) {
  const { x, z, lying } = meeplePose(tile, zone);
  return (
    <group>
      <MeepleBody x={x} z={z} lying={lying} color={color} kind={kind} />
      {/* Zone de survol un peu plus large que le pion. */}
      <mesh position={[x, TH + 0.15, z + (lying ? MEEPLE / 2 : 0)]}
        onPointerOver={(e) => { e.stopPropagation(); onOver(); }} onPointerOut={onOut}>
        <boxGeometry args={[0.24, 0.3, lying ? 0.36 : 0.16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** La réserve d'un joueur : son plateau de bois, liseré à sa couleur, et ses pions debout. */
export function Reserve({ rot, left, away = 0, score, reduced, color, current, specials = [], inPlay = [], goods }: {
  rot: number; left: number; away?: number; score: number; reduced: boolean; color: string; current: boolean;
  /** Jetons de marchandise gagnés (extension marchands et bâtisseurs), posés devant la réserve. */
  goods?: Record<Good, number>;
  /** L'abbé, le grand pion, le bâtisseur, le cochon : debout à gauche du plateau de bois. */
  specials?: Special[];
  /** Les figures à part de la partie (leurs places sont gardées même quand elles sont sur le plateau). */
  inPlay?: readonly Special[];
}) {
  // Un tour de piste : une tuile « 50 ». Deux tours : on la retourne, « 100 ». Trois : une nouvelle « 50 », etc.
  const laps = Math.floor(score / CELLS);
  /** Tuiles déjà là quand la partie s'affiche : posées sans animation. */
  const lapsAtMount = useRef(laps);
  const tray = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9b77e", roughness: 0.85 }), []);
  const band = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }), [color]);
  const pawn = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.55 }), [color]);
  const n = Math.max(0, left);
  return (
    <group rotation={[0, rot, 0]}>
      <mesh position={[0, 0.02, 0]} material={tray} receiveShadow castShadow>
        <boxGeometry args={[RESERVE_W, 0.04, RESERVE_D]} />
      </mesh>
      {/* Liseré devant, plus épais pour le joueur dont c'est le tour. */}
      <mesh position={[0, 0.045, RESERVE_D / 2 - (current ? 0.05 : 0.025)]} material={band}>
        <boxGeometry args={[RESERVE_W, 0.012, current ? 0.1 : 0.05]} />
      </mesh>
      {/* Les derniers du rang sont encore en route s'ils reviennent d'une tuile. */}
      {Array.from({ length: Math.max(0, n - away) }, (_, k) => (
        <mesh key={k} geometry={meepleGeometry()} material={pawn} scale={MEEPLE}
          position={[(k - (n - 1) / 2) * RESERVE_STEP, 0.04, -0.06]} castShadow />
      ))}
      {specials.map((k) => (
        <mesh key={k} geometry={figureGeometry(k)} material={pawn} scale={MEEPLE * figureScale(k)}
          position={[specialDx(k, inPlay), 0, SPECIAL_DZ]} castShadow />
      ))}
      {goods && <GoodsCards goods={goods} reduced={reduced} />}
      {Array.from({ length: Math.ceil(laps / 2) }, (_, k) => (
        <LapTile key={k} x={RESERVE_W / 2 + 0.15 + LAP_SIZE / 2 + k * LAP_STEP} hundred={laps >= 2 * k + 2}
          fresh={k >= Math.ceil(lapsAtMount.current / 2)} reduced={reduced} />
      ))}
    </group>
  );
}

/** Où se tient un pion : position, orientation, et couché ou non. */
export interface Pose { x: number; y: number; z: number; rot: number; lying: boolean }
export interface Leg { from: Pose; to: Pose }

export interface Flight {
  legs: Leg[];
  color: string;
  player: number;
  /** Vers la réserve : le pion y est caché jusqu'à son arrivée. */
  returning: boolean;
  /** Attente avant de partir (le temps de voir la zone évaluée), en secondes. */
  delay: number;
  /** C'est l'abbé ou le grand pion. */
  kind?: Special;
  /** Pause entre deux trajets, en secondes (par défaut STAY). */
  stay?: number;
  /** Vol en machine volante : plus haut, plus lent. */
  soar?: boolean;
}
export const FLIGHT_TIME = 0.8;
/** Pause sur la tuile entre l'aller et le retour. */
export const STAY = 0.45;

/** Un pion sur sa tuile (comme MeepleBody : couché sur le dos dans un pré, tête au nord). */
export function tilePose(tile: Pick<PlacedTile, "typeId" | "rot" | "x" | "y">, zone: number, kind?: Special): Pose {
  const pose = meeplePose(tile, zone);
  const { x, z } = pose;
  const lying = pose.lying && kind !== "cochon";
  return lying ? { x, y: TH + 0.05, z: z + MEEPLE / 2, rot: 0, lying } : { x, y: TH, z, rot: 0, lying };
}

/** Les figures à part, dans l'ordre où elles se rangent à gauche de la réserve. */
export const SPECIALS: readonly Special[] = ["grand", "abbe", "batisseur", "cochon"];
/**
 * Places du grand pion, de l'abbé, du bâtisseur et du cochon : sur la table, à gauche de la réserve,
 * côte à côte (seulement celles des extensions jouées, `inPlay`).
 */
export function specialDx(kind: Special, inPlay: readonly Special[]): number {
  const i = Math.max(0, inPlay.indexOf(kind));
  return -RESERVE_W / 2 - 0.22 - 0.34 * i - (kind === "cochon" ? 0.06 : 0);
}
export const SPECIAL_DZ = -0.06;
export function specialSlot(seat: Seat | undefined, kind: Special, inPlay: readonly Special[]): Pose | null {
  if (!seat) return null;
  const dx = specialDx(kind, inPlay), c = Math.cos(seat.rot), sn = Math.sin(seat.rot);
  return { x: seat.x + dx * c + SPECIAL_DZ * sn, y: 0, z: seat.z - dx * sn + SPECIAL_DZ * c, rot: seat.rot, lying: false };
}

/** La place i d'un rang de n pions dans la réserve d'un joueur. */
export function reserveSlot(seat: Seat | undefined, n: number, i: number): Pose | null {
  if (!seat) return null;
  const dx = (i - (n - 1) / 2) * RESERVE_STEP, dz = -0.06;
  const c = Math.cos(seat.rot), sn = Math.sin(seat.rot);
  return { x: seat.x + dx * c + dz * sn, y: 0.04, z: seat.z - dx * sn + dz * c, rot: seat.rot, lying: false };
}

/** Un pion en vol : il se soulève, décrit un arc et se pose (en se couchant ou se relevant si besoin). */
export function FlyingMeeple({ flight, onLanded }: { flight: Flight; onLanded: () => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const start = useRef<number | null>(null);
  const done = useRef(false);
  /** Trajets déjà arrivés (et entendus). */
  const arrived = useRef(0);
  const invalidate = useThree((st) => st.invalidate);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: flight.color, roughness: 0.55 }), [flight.color]);
  useEffect(() => { invalidate(); }, [invalidate]);
  const first = flight.legs[0]!.from;
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m || done.current) return;
    start.current ??= clock.elapsedTime;
    // Temps écoulé, découpé en : attente, puis chaque trajet suivi d'une pause sur la tuile.
    let t = clock.elapsedTime - start.current - flight.delay;
    const time = flight.soar ? 1.3 : FLIGHT_TIME, stay = flight.stay ?? STAY;
    let leg = flight.legs[0]!, p = 0, at = 0;
    for (let i = 0; i < flight.legs.length; i++) {
      leg = flight.legs[i]!;
      at = i;
      p = Math.min(1, Math.max(0, t / time));
      if (t < time || i === flight.legs.length - 1) break;
      t -= time;
      if (t < stay) { p = 1; break; }
      t -= stay;
    }
    const e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    const { from: a, to: b } = leg;
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const height = flight.soar ? 1.1 + dist * 0.25 : 0.6 + dist * 0.12;
    m.position.set(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e + Math.sin(Math.PI * e) * height, a.z + (b.z - a.z) * e);
    // Se relève en partant, se couche en arrivant ; tourne dans le sens de son point d'arrivée.
    const lie = (a.lying ? 1 - Math.min(1, e / 0.4) : 0) + (b.lying ? Math.max(0, (e - 0.6) / 0.4) : 0);
    const dRot = Math.atan2(Math.sin(b.rot - a.rot), Math.cos(b.rot - a.rot));
    m.rotation.set(-Math.PI / 2 * lie, a.rot + dRot * e, 0, "YXZ");
    // Un « toc » à chaque arrivée : sur la tuile, ou dans la réserve.
    if (p >= 1 && arrived.current <= at) {
      arrived.current = at + 1;
      if (leg.to.y > 0.05) playMeeple(); else playReturn();
    }
    const last = leg === flight.legs[flight.legs.length - 1];
    if (last && p >= 1) { done.current = true; onLanded(); }
    else invalidate();
  });
  return (
    <mesh ref={ref} geometry={figureGeometry(flight.kind)} material={material} scale={MEEPLE * figureScale(flight.kind)}
      position={[first.x, first.y, first.z]} rotation={[first.lying ? -Math.PI / 2 : 0, first.rot, 0, "YXZ"]} castShadow />
  );
}

/** Rond de l'emplacement, à plat sur la tuile, avec la silhouette du rôle (et le nombre de figures au choix). */
export const spotIcons = new Map<string, THREE.Texture>();
export function spotIcon(color: string, lying: boolean, kind: FigureKind, choices: number): THREE.Texture {
  if (kind === "cochon") lying = false;
  const key = `${color}|${lying}|${kind}|${choices}`;
  const hit = spotIcons.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,.92)"; g.fill();
  g.lineWidth = 9; g.strokeStyle = color; g.stroke();
  g.save();
  g.translate(64, 64); if (lying) g.rotate(-Math.PI / 2); g.scale(0.62, 0.62); g.translate(-50, -50);
  g.fillStyle = color; g.fill(new Path2D(figurePath(kind)));
  g.restore();
  if (choices > 1) {
    g.beginPath(); g.arc(100, 26, 22, 0, Math.PI * 2);
    g.fillStyle = color; g.fill(); g.lineWidth = 5; g.strokeStyle = "#fff"; g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 30px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(String(choices), 100, 28);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  spotIcons.set(key, t);
  return t;
}

export function MeepleSpot({ tile, zone, color, hover, onOver, onOut, onPick, kind, choices, offset = 0 }: {
  tile: PlacedTile; zone: number; color: string; hover: boolean; onOver: () => void; onOut: () => void; onPick: () => void; kind?: Special; choices: number;
  /** Meeples déjà dans cette zone de la tuile : l'emplacement se met à côté d'eux. */
  offset?: number;
}) {
  const pose = meeplePose(tile, zone);
  const { lying } = pose;
  const x = pose.x + offset * FLYER_DX, z = pose.z + offset * FLYER_DZ;
  return (
    <group>
      {!hover && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.006, z]} raycast={() => null}>
          <planeGeometry args={[0.24, 0.24]} />
          <meshBasicMaterial map={spotIcon(color, lying, kind ?? "pion", choices)} transparent depthWrite={false} />
        </mesh>
      )}
      {hover && <MeepleBody x={x} z={z} lying={lying} color={color} opacity={0.85} kind={kind} />}
      <mesh position={[x, TH + 0.1, z]}
        onPointerOver={(e) => { e.stopPropagation(); onOver(); }}
        onPointerOut={onOut}
        onClick={(e) => { e.stopPropagation(); onPick(); }}>
        <cylinderGeometry args={[0.13, 0.13, 0.2, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

// ---------- machine volante (extension les ornithoptères) ----------

/** Décalage d'un meeple arrivé en vol dans une zone déjà occupée de sa tuile. */
export const FLYER_DX = 0.11, FLYER_DZ = 0.04;

/** Identifiant d'un meeple du décompte : sa tuile, et son rang parmi ceux arrivés en vol. */
export const finaleId = (m: Pick<FinaleMeeple, "key" | "flyer">) => (m.flyer !== undefined ? `${m.key}~v${m.flyer}` : m.key);

/** Les meeples arrivés en vol sur une tuile, avec leur place (à côté de ceux déjà dans la même zone). */
export function flyerPoses(t: PlacedTile): Array<{ id: string; m: Meeple; pose: Pose }> {
  const k = posKey(t.x, t.y);
  const seen = new Map<number, number>();
  if (t.meeple) seen.set(t.meeple.zone, 1);
  return (t.flyers ?? []).map((m, j) => {
    const n = seen.get(m.zone) ?? 0;
    seen.set(m.zone, n + 1);
    const p = tilePose(t, m.zone);
    return { id: `${k}~v${j}`, m, pose: { ...p, x: p.x + n * FLYER_DX, z: p.z + n * FLYER_DZ } };
  });
}

/** Où se trouve un meeple du décompte (ceux arrivés en vol, décalés comme sur le plateau). */
export function finalePose(t: PlacedTile, m: FinaleMeeple): Pose {
  if (m.flyer === undefined) return tilePose(t, m.zone);
  return flyerPoses(t)[m.flyer]?.pose ?? tilePose(t, m.zone);
}

/** Le meeple debout sur la machine volante de sa tuile. */
export function machinePose(t: PlacedTile): Pose {
  const [ax, ay] = machineAnchor(t.typeId, t.rot) ?? [50, 50];
  return { x: t.x + ax / 100, y: TH, z: t.y + ay / 100, rot: 0, lying: false };
}
