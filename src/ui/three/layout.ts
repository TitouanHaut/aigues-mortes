/** Mise en place de la table 3D : dimensions, caméra, place de chaque objet et cadrage. */
import * as THREE from "three";
import type { GameState } from "../../engine";
import { TRACK_SIZE } from "./ScoreTrack3D";

export const TH = 0.06; // épaisseur d'une tuile
export const MEEPLE = 0.3; // hauteur d'un pion
export const FOV = 34;
export const ELEVATION = THREE.MathUtils.degToRad(58); // inclinaison de la caméra
export const DIST_MIN = 2.2, DIST_MAX = 90;

/** Point visé (tx, tz), distance, et angle de la caméra autour du plateau (0 : le nord en haut). */
export interface View { tx: number; tz: number; dist: number; yaw: number }

/** Vecteurs « droite » et « vers le haut de l'écran » sur la table, pour un angle donné. */
export const axes = (yaw: number) => ({
  right: [Math.cos(yaw), -Math.sin(yaw)] as const,
  up: [-Math.sin(yaw), -Math.cos(yaw)] as const,
});

/** La caméra de la scène, recalculée à partir de la vue (sert aussi à placer le HTML). */
export function makeCamera(v: View, w: number, h: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(FOV, w / Math.max(h, 1), 0.1, 200);
  const flat = Math.cos(ELEVATION) * v.dist;
  cam.position.set(v.tx + Math.sin(v.yaw) * flat, Math.sin(ELEVATION) * v.dist, v.tz + Math.cos(v.yaw) * flat);
  cam.lookAt(v.tx, 0, v.tz);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

export function project(cam: THREE.Camera, x: number, y: number, z: number, w: number, h: number): [number, number] {
  const p = new THREE.Vector3(x, y, z).project(cam);
  return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
}

/** La piste est à demi-échelle : ses cases sont plus petites qu'une tuile, comme sur une vraie table. */
export const TRACK_SCALE = 0.42;
/** Écart entre le bord du plateau (cases libres comprises) et les objets posés à côté. */
export const GAP = 0.9;

/** Réserve de pions de chaque joueur : un plateau de bois, les pions debout en rang. */
export const RESERVE_STEP = 0.31, RESERVE_W = 2.35, RESERVE_D = 0.55;
/** Tuiles 50 / 100, posées à droite de la réserve : taille, écart, et place prévue sur la table. */
export const LAP_SIZE = 0.6, LAP_STEP = 0.7, LAP_ROOM = 0.9;

/** Place d'une réserve : son centre, et l'angle qui tourne son liseré vers son joueur. */
export interface Seat { x: number; z: number; rot: number }

/**
 * Disposition de la table : la piste de score à gauche du plateau, la pioche à droite
 * avec la tuile piochée juste devant elle. Les joueurs sont assis autour : le mien devant
 * (vers la caméra au départ), puis les suivants dans l'ordre du tour, en tournant vers la gauche
 * (à 2, l'adversaire en face). Tout se décale quand le plateau s'agrandit.
 */
export function tableLayout(board: GameState["board"], players: number, viewer: number) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const t of Object.values(board)) {
    x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x + 1); z0 = Math.min(z0, t.y); z1 = Math.max(z1, t.y + 1);
  }
  if (x0 === Infinity) { x0 = z0 = 0; x1 = z1 = 1; }
  // Une case de plus de chaque côté : là où l'on peut encore poser.
  x0 -= 1; x1 += 1; z0 -= 1; z1 += 1;
  const cz = (z0 + z1) / 2;
  const pile: [number, number] = [x1 + GAP + 0.5, Math.min(cz, z1 - 1.5) - 0.8];
  const tw = TRACK_SIZE.w * TRACK_SCALE, td = TRACK_SIZE.d * TRACK_SCALE;
  const track: [number, number] = [x0 - GAP - tw / 2, cz];
  /** Rectangles occupés [x0, z0, x1, z1] : plateau, pioche avec la tuile en main, piste. */
  const rects: Array<[number, number, number, number]> = [
    [x0, z0, x1, z1],
    [pile[0] - 0.6, pile[1] - 0.6, pile[0] + 0.6, pile[1] + 2.4],
    [track[0] - tw / 2, track[1] - td / 2, track[0] + tw / 2, track[1] + td / 2],
  ];
  // Le tour de la table : le rectangle qui contient tout, avec un peu de marge.
  const ox0 = Math.min(...rects.map((r) => r[0])) - GAP * 0.6, ox1 = Math.max(...rects.map((r) => r[2])) + GAP * 0.6;
  const oz0 = Math.min(...rects.map((r) => r[1])) - GAP * 0.6, oz1 = Math.max(...rects.map((r) => r[3])) + GAP * 0.6;
  const mx = (ox0 + ox1) / 2, mz = (oz0 + oz1) / 2, hx = (ox1 - ox0) / 2, hz = (oz1 - oz0) / 2;
  const seats: Seat[] = Array.from({ length: players }, (_, i) => {
    // Angle autour de la table : 0 devant, puis vers la gauche (ouest), le fond, la droite.
    const a = ((((i - viewer) % players) + players) % players) * (2 * Math.PI / players);
    const dx = -Math.sin(a), dz = Math.cos(a);
    const tx = Math.abs(dx) > 1e-6 ? hx / Math.abs(dx) : Infinity;
    const tz = Math.abs(dz) > 1e-6 ? hz / Math.abs(dz) : Infinity;
    const out = RESERVE_D / 2;
    if (tz <= tx) {
      // Bord devant ou au fond.
      const x = THREE.MathUtils.clamp(mx + dx * tz, ox0 + RESERVE_W / 2, ox1 - RESERVE_W / 2);
      return dz > 0 ? { x, z: oz1 + out, rot: 0 } : { x, z: oz0 - out, rot: Math.PI };
    }
    // Bord gauche ou droit.
    const z = THREE.MathUtils.clamp(mz + dz * tx, oz0 + RESERVE_W / 2, oz1 - RESERVE_W / 2);
    return dx < 0 ? { x: ox0 - out, z, rot: -Math.PI / 2 } : { x: ox1 + out, z, rot: Math.PI / 2 };
  });
  for (const st of seats) {
    const side = Math.abs(Math.sin(st.rot)) > 0.5;
    // La largeur du plateau de pions, plus la place des tuiles 50 / 100 à côté.
    const hw = (side ? RESERVE_D : RESERVE_W + 2 * LAP_ROOM) / 2 + 0.15, hd = (side ? RESERVE_W + 2 * LAP_ROOM : RESERVE_D) / 2 + 0.15;
    rects.push([st.x - hw, st.z - hd, st.x + hw, st.z + hd]);
  }
  return { pile, track, seats, rects };
}

export function fitView(board: GameState["board"], players: number, viewer: number, w: number, h: number, yaw = 0): View {
  // Étendue de la table (plateau, pioche, piste) mesurée dans le repère de l'écran.
  const { right, up } = axes(yaw);
  let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity;
  const n = Object.keys(board).length;
  for (const [ax, az, bx, bz] of tableLayout(board, players, viewer).rects) {
    for (const [x, z] of [[ax, az], [bx, az], [ax, bz], [bx, bz]] as const) {
      const r = x * right[0] + z * right[1], u = x * up[0] + z * up[1];
      r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    }
  }
  // Centre de l'étendue, ramené sur la table.
  const rm = (r0 + r1) / 2, um = (u0 + u1) / 2;
  const tx = rm * right[0] + um * up[0], tz = rm * right[1] + um * up[1];
  const half = THREE.MathUtils.degToRad(FOV / 2);
  const aspect = w / Math.max(h, 1);
  const dw = (r1 - r0) / 2 / (Math.tan(half) * aspect);
  const dd = ((u1 - u0) / 2) * Math.sin(ELEVATION) / Math.tan(half) + (u1 - u0) * 0.25;
  const dist = THREE.MathUtils.clamp(Math.max(dw, dd) * 1.1, 3, DIST_MAX);
  // Léger décalage vers le bas de l'écran, comme avant.
  const view: View = n ? { tx: tx - up[0] * 0.15, tz: tz - up[1] * 0.15, dist, yaw } : { tx: 0.5, tz: 0.5, dist: 10, yaw };
  // La perspective grossit ce qui est près de la caméra : on recule tant qu'un coin dépasse de l'image.
  const corners = tableLayout(board, players, viewer).rects.flatMap(([ax, az, bx, bz]) => [[ax, az], [bx, az], [ax, bz], [bx, bz]]);
  for (let i = 0; i < 30 && view.dist < DIST_MAX; i++) {
    const cam = makeCamera(view, w, h);
    const out = corners.some(([x, z]) => {
      const p = new THREE.Vector3(x, 0.3, z).project(cam);
      return Math.abs(p.x) > 0.94 || Math.abs(p.y) > 0.92;
    });
    if (!out) break;
    view.dist = Math.min(DIST_MAX, view.dist * 1.06);
  }
  return view;
}
