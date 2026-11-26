/**
 * Plateau en 3D, sur une table en bois : les tuiles au centre, la pioche à droite
 * et la piste de score devant, qui s'écartent quand le plateau grandit.
 * Mêmes props et mêmes gestes que le plateau 2D (Board.tsx).
 * Une tuile mesure 1 unité ; la tuile (x, y) occupe x..x+1 et z = y..y+1 (le nord vers -z).
 * Glisser pour se déplacer, molette pour zoomer, C pour tout voir.
 * Tourner autour du plateau : Maj + glisser, clic molette + glisser, Q / E, ou les boutons ⟲ ⟳.
 * Les boutons, la bulle d'information et les points marqués sont en HTML par-dessus,
 * placés en projetant les points 3D avec la même caméra que la scène.
 */
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { playDice, playDraw, playFlip, playMeeple, playReturn, playTile } from "../sound";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  type FigureKind, GOODS, type GameState, type Good, type Meeple, type PlacedTile, featureInfo, figureOf, legalFly, legalLandings, legalPlacements,
  meeplesOn, posKey, reserveOf, tileType,
} from "../../engine";
import { DIE_ROLL, PIPS, currentFlight, diePoint, machineAnchor, recentFlight } from "../flight";
import { figureSpots, recallInfo } from "../figures";
import { FigureMenu, RecallTag } from "../FigureMenu";
import { zoneAnchor } from "../anchors";
import type { BoardProps, Pending } from "../Board";
import { playerColor } from "../players";
import { ZoneCard, besideTile, useDelayed } from "../ZoneCard";
import { meepleCursor } from "../cursors";
import { figurePath } from "../Meeple";
import { type FinaleMeeple, pendingAbbot, pendingBig, pendingFigure, pendingMeeples } from "../finale";
import { figureGeometry, figureScale, meepleGeometry } from "./meeple";
import { PileScene } from "./Pile3D";
import { CELLS, TRACK_SIZE, TrackScene } from "./ScoreTrack3D";
import { backTexture, edgeTexture, faceTexture, goodTexture, lapTexture } from "./textures";

const TH = 0.06; // épaisseur d'une tuile
const MEEPLE = 0.3; // hauteur d'un pion
const FOV = 34;
const ELEVATION = THREE.MathUtils.degToRad(58); // inclinaison de la caméra
const DIST_MIN = 2.2, DIST_MAX = 90;

/** Point visé (tx, tz), distance, et angle de la caméra autour du plateau (0 : le nord en haut). */
interface View { tx: number; tz: number; dist: number; yaw: number }

/** Vecteurs « droite » et « vers le haut de l'écran » sur la table, pour un angle donné. */
const axes = (yaw: number) => ({
  right: [Math.cos(yaw), -Math.sin(yaw)] as const,
  up: [-Math.sin(yaw), -Math.cos(yaw)] as const,
});

/** La caméra de la scène, recalculée à partir de la vue (sert aussi à placer le HTML). */
function makeCamera(v: View, w: number, h: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(FOV, w / Math.max(h, 1), 0.1, 200);
  const flat = Math.cos(ELEVATION) * v.dist;
  cam.position.set(v.tx + Math.sin(v.yaw) * flat, Math.sin(ELEVATION) * v.dist, v.tz + Math.cos(v.yaw) * flat);
  cam.lookAt(v.tx, 0, v.tz);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

function project(cam: THREE.Camera, x: number, y: number, z: number, w: number, h: number): [number, number] {
  const p = new THREE.Vector3(x, y, z).project(cam);
  return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
}

/** La piste est à demi-échelle : ses cases sont plus petites qu'une tuile, comme sur une vraie table. */
const TRACK_SCALE = 0.42;
/** Écart entre le bord du plateau (cases libres comprises) et les objets posés à côté. */
const GAP = 0.9;

/** Réserve de pions de chaque joueur : un plateau de bois, les pions debout en rang. */
const RESERVE_STEP = 0.31, RESERVE_W = 2.35, RESERVE_D = 0.55;
/** Tuiles 50 / 100, posées à droite de la réserve : taille, écart, et place prévue sur la table. */
const LAP_SIZE = 0.6, LAP_STEP = 0.7, LAP_ROOM = 0.9;

/** Place d'une réserve : son centre, et l'angle qui tourne son liseré vers son joueur. */
interface Seat { x: number; z: number; rot: number }

/**
 * Disposition de la table : la piste de score à gauche du plateau, la pioche à droite
 * avec la tuile piochée juste devant elle. Les joueurs sont assis autour : le mien devant
 * (vers la caméra au départ), puis les suivants dans l'ordre du tour, en tournant vers la gauche
 * (à 2, l'adversaire en face). Tout se décale quand le plateau s'agrandit.
 */
function tableLayout(board: GameState["board"], players: number, viewer: number) {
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

function fitView(board: GameState["board"], players: number, viewer: number, w: number, h: number, yaw = 0): View {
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

// ---------- matériaux partagés ----------

const sideMat = new THREE.MeshStandardMaterial({ map: null, color: "#efe4c8", roughness: 0.9 });
let backMat: THREE.MeshStandardMaterial | null = null;
const faceMats = new Map<string, THREE.MeshStandardMaterial>();

/** Matériau de la face d'un type de tuile ; l'image arrive un peu plus tard, puis on redessine. */
function faceMaterial(typeId: string, onReady: () => void): THREE.MeshStandardMaterial {
  let m = faceMats.get(typeId);
  if (!m) {
    const mat = new THREE.MeshStandardMaterial({ color: "#8cc152", roughness: 0.75 });
    faceMats.set(typeId, mat);
    faceTexture(typeId).then((t) => {
      mat.map = t;
      mat.color.set("#ffffff");
      mat.needsUpdate = true;
      onReady();
    }).catch(() => {});
    m = mat;
  }
  return m;
}

function tileMaterials(typeId: string, onReady: () => void, opacity = 1): THREE.Material[] {
  sideMat.map = edgeTexture(1);
  backMat ??= new THREE.MeshStandardMaterial({ map: backTexture(), roughness: 0.8 });
  const face = faceMaterial(typeId, onReady);
  if (opacity < 1) {
    const ghostFace = face.clone();
    ghostFace.transparent = true;
    ghostFace.opacity = opacity;
    const ghostSide = sideMat.clone();
    ghostSide.transparent = true;
    ghostSide.opacity = opacity;
    return [ghostSide, ghostSide, ghostFace, ghostSide, ghostSide, ghostSide];
  }
  return [sideMat, sideMat, face, backMat, sideMat, sideMat];
}

/** Bois de la table : des lattes avec leur veinage, répétées. */
const woodTexture = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const planks = 4, ph = 512 / planks;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < planks; k++) {
      const y = k * ph;
      const l = 40 + rnd() * 8;
      g.fillStyle = `hsl(28, 42%, ${l}%)`;
      g.fillRect(0, y, 512, ph);
      // Veinage : de longues ondulations.
      for (let v = 0; v < 26; v++) {
        const vy = y + rnd() * ph, amp = 1 + rnd() * 3, f = 0.006 + rnd() * 0.01, ph0 = rnd() * 6;
        g.strokeStyle = `hsla(24, 45%, ${l - 10 - rnd() * 8}%, ${0.25 + rnd() * 0.35})`;
        g.lineWidth = 0.8 + rnd() * 1.6;
        g.beginPath();
        for (let x = 0; x <= 512; x += 8) {
          const yy = vy + Math.sin(x * f + ph0) * amp;
          if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
        }
        g.stroke();
      }
      // Joint entre deux lattes.
      g.fillStyle = "rgba(40, 22, 10, .55)";
      g.fillRect(0, y, 512, 2);
    }
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(TABLE / 6, TABLE / 6);
    t.anisotropy = 8;
    return t;
  };
})();
const TABLE = 400;

/** Groupe qui glisse en douceur vers sa place (la pioche et la piste s'écartent). */
function Glide({ x, z, reduced, children }: { x: number; z: number; reduced: boolean; children: React.ReactNode }) {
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

const spotTexture = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "rgba(255,255,255,.25)";
    g.fillRect(6, 6, 116, 116);
    g.strokeStyle = "rgba(31,42,34,.6)";
    g.lineWidth = 4;
    g.setLineDash([12, 10]);
    g.strokeRect(8, 8, 112, 112);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();

// ---------- composant ----------

export default function Board3D({ state, rot, pending, popups, onCell, onRotate, onConfirm, onMeeple, onPass, interactive, onToggleView, viewer = 0, lastAction, finale, shownScores, onRecall, onFly, onLand }: BoardProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ tx: 0.5, tz: 0.5, dist: 6, yaw: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const spin = useRef(0);

  /** Amène la caméra vers une vue, en douceur (instantané si « réduire les animations »). */
  const animateTo = (to: View, ms = 280) => {
    cancelAnimationFrame(spin.current);
    const from = viewRef.current;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setView(to);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number) => a + (b - a) * e;
      setView({ tx: mix(from.tx, to.tx), tz: mix(from.tz, to.tz), dist: mix(from.dist, to.dist), yaw: mix(from.yaw, to.yaw) });
      if (t < 1) spin.current = requestAnimationFrame(step);
    };
    spin.current = requestAnimationFrame(step);
  };
  /** Tourne la caméra d'un angle. */
  const rotateBy = (delta: number) => {
    const v = viewRef.current;
    animateTo({ ...v, yaw: v.yaw + delta });
  };
  /**
   * Tant que le joueur n'a ni déplacé ni zoomé la vue, elle suit la table quand elle grandit.
   * « Recentrer » (ou C) remet ce suivi.
   */
  const follow = useRef(true);
  const refit = (ms = 280) => {
    follow.current = true;
    const v = viewRef.current;
    animateTo(fitView(boardRef.current, playersRef.current, viewerRef.current, sizeRef.current.w, sizeRef.current.h, v.yaw), ms);
  };
  useEffect(() => () => cancelAnimationFrame(spin.current), []);
  const [hover, setHover] = useState<string | null>(null);
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  const [hoverMeeple, setHoverMeeple] = useState<string | null>(null);
  /** La bulle d'un meeple déjà posé n'apparaît qu'après un court survol. */
  const shownMeeple = useDelayed(hoverMeeple, 350);
  /** Au doigt : un premier toucher choisit l'emplacement (zone éclairée, bulle), un second pose. */
  const [armed, setArmed] = useState<number | null>(null);
  const lastPointer = useRef("mouse");
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; orbit: boolean } | null>(null);
  const dragged = useRef(false);
  /** Doigts posés, et le geste à deux doigts en cours : pincer pour zoomer, tourner, déplacer. */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; a: number; mx: number; my: number; view: View } | null>(null);
  const centered = useRef(false);
  const boardRef = useRef(state.board);
  boardRef.current = state.board;
  const playersRef = useRef(state.players.length);
  playersRef.current = state.players.length;
  const viewerRef = useRef(viewer);
  viewerRef.current = viewer;
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const tileCount = Object.keys(state.board).length;
  useEffect(() => {
    if (follow.current && centered.current) refit(700);
  }, [tileCount]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const { width: w, height: h } = e.contentRect;
      setSize({ w, h });
      if (!centered.current && w > 0) {
        centered.current = true;
        setView(fitView(boardRef.current, playersRef.current, viewerRef.current, w, h));
      } else if (follow.current && w > 0) {
        // Place gagnée ou perdue (panneau masqué, fenêtre redimensionnée) : on recadre.
        cancelAnimationFrame(spin.current);
        setView((v) => fitView(boardRef.current, playersRef.current, viewerRef.current, w, h, v.yaw));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // C : tout le plateau.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "c") refit();
      else if (k === "q") rotateBy(Math.PI / 4);
      else if (k === "e") rotateBy(-Math.PI / 4);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [size]);

  // Molette : zoom (écouteur non passif pour bloquer le défilement de la page).
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest?.(".score-track")) return;
      e.preventDefault();
      follow.current = false;
      cancelAnimationFrame(spin.current);
      setView((v) => ({ ...v, dist: THREE.MathUtils.clamp(v.dist * Math.exp(e.deltaY * 0.0015), DIST_MIN, DIST_MAX) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Glisser pour se déplacer (sans capturer le pointeur, pour que la scène reçoive ses clics).
  const onPointerDown = (e: React.PointerEvent) => {
    lastPointer.current = e.pointerType;
    if (!(e.target as Element).closest?.(".zone-card")) setArmed(null);
    if (!(e.target as Element).closest?.(".figure-menu")) setMenu(null);
    if ((e.button !== 0 && e.button !== 1) || (e.target as Element).closest?.(".score-track, .view-controls, .board-btn-html")) return;
    if (e.button === 1) e.preventDefault(); // pas de défilement automatique au clic molette
    if (e.pointerType === "touch") {
      const id = e.pointerId;
      touches.current.set(id, { x: e.clientX, y: e.clientY });
      const spread = () => {
        const [a, b] = [...touches.current.values()];
        return { d: Math.hypot(b!.x - a!.x, b!.y - a!.y), a: Math.atan2(b!.y - a!.y, b!.x - a!.x), mx: (a!.x + b!.x) / 2, my: (a!.y + b!.y) / 2 };
      };
      const track = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        touches.current.set(id, { x: ev.clientX, y: ev.clientY });
        const p = pinch.current;
        if (!p || touches.current.size < 2) return;
        const now = spread();
        const dist = THREE.MathUtils.clamp(p.view.dist * (p.d / Math.max(now.d, 1)), DIST_MIN, DIST_MAX);
        // Les doigts qui tournent font tourner le plateau avec eux.
        const yaw = p.view.yaw + (now.a - p.a);
        const k = (2 * p.view.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / Math.max(size.h, 1);
        const { right, up } = axes(p.view.yaw);
        const mr = -(now.mx - p.mx) * k, mu = ((now.my - p.my) * k) / Math.sin(ELEVATION);
        setView({ ...p.view, dist, yaw, tx: p.view.tx + right[0] * mr + up[0] * mu, tz: p.view.tz + right[1] * mr + up[1] * mu });
      };
      const forget = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        touches.current.delete(id);
        if (touches.current.size < 2) pinch.current = null;
        window.removeEventListener("pointermove", track);
        window.removeEventListener("pointerup", forget);
        window.removeEventListener("pointercancel", forget);
      };
      window.addEventListener("pointermove", track);
      window.addEventListener("pointerup", forget);
      window.addEventListener("pointercancel", forget);
      if (touches.current.size >= 2) {
        // Un deuxième doigt : le glissement devient un pincement (et pas un toucher sur une case).
        if (touches.current.size === 2) pinch.current = { ...spread(), view };
        drag.current = null;
        dragged.current = true;
        follow.current = false;
        cancelAnimationFrame(spin.current);
        return;
      }
    }
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false, orbit: e.button === 1 || e.shiftKey };
    dragged.current = false;
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > (ev.pointerType === "touch" ? 10 : 4)) {
        d.moved = dragged.current = true;
        cancelAnimationFrame(spin.current);
        if (!d.orbit) follow.current = false;
      }
      if (!d.moved) return;
      if (d.orbit) {
        // Tourner autour du point visé : un demi-tour pour la largeur du plateau.
        setView({ ...d.view, yaw: d.view.yaw - (dx / Math.max(size.w, 1)) * Math.PI });
        return;
      }
      // Déplacer : le plateau suit le pointeur, quel que soit l'angle de la caméra.
      const k = (2 * d.view.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / Math.max(size.h, 1);
      const { right, up } = axes(d.view.yaw);
      const mr = -dx * k, mu = (dy * k) / Math.sin(ELEVATION);
      setView({ ...d.view, tx: d.view.tx + right[0] * mr + up[0] * mu, tz: d.view.tz + right[1] * mr + up[1] * mu });
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const legal = useMemo(() => {
    const m = new Map<string, number[]>();
    if (!interactive) return m;
    for (const p of legalPlacements(state)) {
      const k = posKey(p.x, p.y);
      m.set(k, [...(m.get(k) ?? []), p.rot]);
    }
    return m;
  }, [state, interactive]);
  const spots = useMemo(() => (interactive ? figureSpots(state) : []), [state, interactive]);
  const meepleZones = spots.map((s) => s.zone);
  /** Emplacement où plusieurs figures peuvent aller : le menu du choix est ouvert. */
  const [menu, setMenu] = useState<number | null>(null);
  useEffect(() => { setMenu(null); setArmed(null); }, [state]);
  const pickSpot = (z: number, kinds: FigureKind[]) => {
    if (lastPointer.current === "touch" && armed !== z) { setArmed(z); setMenu(null); return; }
    if (kinds.length === 1) onMeeple(z, kinds[0]!);
    else setMenu(z);
  };
  const last = state.lastPlaced ? state.board[state.lastPlaced] : undefined;
  const color = playerColor(state.current);

  let ghost: Pending | null = pending;
  if (!ghost && hover && state.tile && state.phase === "tile") {
    const rots = legal.get(hover) ?? [];
    const [x, y] = hover.split(",").map(Number) as [number, number];
    ghost = { x, y, rot: rots.includes(rot) ? rot : (rots[0] ?? rot) };
  }

  // Bulle d'information (comme en 2D).
  let card: { x: number; y: number; zone: number; player: number; preview: boolean; ax: number; ay: number } | null = null;
  const hm = shownMeeple ? state.board[shownMeeple] : undefined;
  const focusZone = hoverZone ?? armed;
  const flight = currentFlight(state);
  const target = flight ? state.board[flight.to] : undefined;
  const landings = interactive && target ? legalLandings(state) : [];
  if (state.phase === "meeple" && last && focusZone !== null && meepleZones.includes(focusZone)) {
    const [ax, ay] = zoneAnchor(last.typeId, focusZone, last.rot);
    card = { x: last.x, y: last.y, zone: focusZone, player: state.current, preview: true, ax, ay };
  } else if (target && focusZone !== null && landings.includes(focusZone)) {
    const [ax, ay] = zoneAnchor(target.typeId, focusZone, target.rot);
    card = { x: target.x, y: target.y, zone: focusZone, player: state.current, preview: true, ax, ay };
  } else if (hm?.meeple) {
    const [ax, ay] = zoneAnchor(hm.typeId, hm.meeple.zone, hm.rot);
    card = { x: hm.x, y: hm.y, zone: hm.meeple.zone, player: hm.meeple.player, preview: false, ax, ay };
  }
  const info = card ? featureInfo(state, card.x, card.y, card.zone) : null;

  const cam = makeCamera(view, size.w, size.h);
  const toScreen = (x: number, z: number, y = TH) => project(cam, x, y, z, size.w, size.h);
  /** Sous une tuile à l'écran, quel que soit l'angle : sous son coin le plus bas. */
  const belowTile = (x: number, y: number): [number, number] => {
    const pts = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]].map(([a, b]) => toScreen(a!, b!));
    const [cx] = toScreen(x + 0.5, y + 0.5);
    return [cx, Math.max(...pts.map((p) => p[1])) + 18];
  };

  const layout = useMemo(() => tableLayout(state.board, state.players.length, viewer), [state.board, state.players.length, viewer]);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);
  /** Les figures à part de cette partie : chaque joueur en a une de chaque, en réserve ou sur le plateau. */
  const inPlay = SPECIALS.filter((k) => state.players.some((p) => reserveOf(p, k) > 0)
    || Object.values(state.board).some((t) => t.meeple && figureOf(t.meeple) === k));

  // Pions en vol : de la réserve à la tuile quand on en pose un, de la tuile à la réserve quand sa
  // zone est évaluée, ou les deux d'affilée quand la tuile même termine la zone (il est rendu aussitôt).
  // Pendant le vol, le pion est caché sur le plateau (aller) ou dans la réserve (retour).
  const flights = useRef(new Map<string, Flight>());
  const tileFlights = useRef(new Map<string, PlacedTile>());
  /** La case choisie au rendu précédent : la tuile qu'on y pose est déjà en place. */
  const seenPending = useRef<Pending | null>(null);
  const seen = useRef(state);
  const [, setFlightTick] = useState(0);
  if (seen.current !== state) {
    const before = seen.current;
    seen.current = state;
    // Tuile posée par une IA (ou sans passer par la case choisie) : elle vole de la main au plateau.
    if (!reduced && before.board !== state.board) {
      for (const [k, t] of Object.entries(state.board)) {
        if (before.board[k]) continue;
        const p = seenPending.current;
        if (p && posKey(p.x, p.y) === k) continue; // déjà sur sa case
        tileFlights.current.set(k, t);
        playDraw();
      }
    }
    if (!reduced && before.board !== state.board) {
      const slot = (player: number, n: number, i: number) => reserveSlot(layout.seats[player], n, i);
      // Pions gardés pour le décompte final : ils restent sur le plateau jusqu'à leur étape.
      const kept = (k: string) => Boolean(finale?.meeples.some((m) => finaleId(m) === k));
      // Les pions qui rentrent, par joueur : ils prendront les dernières places du rang.
      const back: Array<{ key: string; player: number; out: Pose | null; at: Pose; kind?: Special }> = [];
      for (const [k, t] of Object.entries(before.board)) {
        const now = state.board[k];
        if (t.meeple && now && !now.meeple && !kept(k)) back.push({ key: k, player: t.meeple.player, out: null, at: tilePose(t, t.meeple.zone, specialOf(t.meeple)), kind: specialOf(t.meeple) });
        // Meeples arrivés en machine volante dont la zone vient d'être évaluée.
        if (t.flyers && now) {
          const left = [...(now.flyers ?? [])];
          flyerPoses(t).forEach((f) => {
            const i = left.findIndex((m) => m.player === f.m.player && m.zone === f.m.zone);
            if (i >= 0) { left.splice(i, 1); return; }
            if (!kept(f.id)) back.push({ key: f.id, player: f.m.player, out: null, at: f.pose });
          });
        }
      }
      // Machine volante : le meeple quitte la réserve pour la machine ; s'il n'a rien où se poser,
      // il y attend la fin du dé puis rentre.
      const flown = state.flights?.at(-1);
      if (lastAction?.type === "fly" && flown && before.lastPlaced) {
        const tile = state.board[flown.from];
        const n = before.players[flown.player]?.meeples ?? 1;
        const from = slot(flown.player, n, n - 1);
        if (tile && from) {
          const seat = machinePose(tile);
          const legs: Leg[] = flown.landed === null ? [{ from, to: seat }, { from: seat, to: from }] : [{ from, to: seat }];
          flights.current.set(`p:${state.flights!.length}`, { legs, color: playerColor(flown.player), player: flown.player, returning: flown.landed === null, delay: 0, stay: DIE_ROLL - FLIGHT_TIME + 0.4 });
        }
      }
      // Atterrissage : de la machine à la zone choisie, en un grand vol plané.
      if (lastAction?.type === "land" && flown?.landed != null) {
        const from = state.board[flown.from], to = state.board[flown.to];
        const f = to && flyerPoses(to).at(-1);
        if (from && f) flights.current.set(`o:${f.id}`, { legs: [{ from: machinePose(from), to: f.pose }], color: playerColor(flown.player), player: flown.player, returning: false, delay: 0, soar: true });
      }
      // Posé puis rendu dans la même action : on le voit quand même partir et revenir.
      if (lastAction?.type === "meeple" && before.phase === "meeple" && before.lastPlaced) {
        const k = before.lastPlaced, now = state.board[k];
        if (now && !now.meeple && !back.some((b) => b.key === k)) {
          const kind = specialOf(lastAction);
          // Il partait de la dernière place, la réserve comptant un pion de plus qu'avant le vol.
          const from = kind ? specialSlot(layout.seats[before.current], kind, inPlay)
            : slot(before.current, (before.players[before.current]?.meeples ?? 1), (before.players[before.current]?.meeples ?? 1) - 1);
          if (from && kept(k)) {
            // Dernier pion de la partie : il va sur sa tuile et y attend le décompte.
            flights.current.set(`o:${k}`, { legs: [{ from, to: tilePose(now, lastAction.zone, kind) }], color: playerColor(before.current), player: before.current, returning: false, delay: 0, kind });
          } else if (from) back.push({ key: k, player: before.current, out: from, at: tilePose(now, lastAction.zone, kind), kind });
        }
      }
      const counts = new Map<number, number>();
      for (const b of back) if (!b.kind) counts.set(b.player, (counts.get(b.player) ?? 0) + 1);
      const used = new Map<number, number>();
      for (const b of back) {
        if (b.kind) {
          // L'abbé et le grand pion rentrent à leur place, à côté de la réserve.
          const home = specialSlot(layout.seats[b.player], b.kind, inPlay);
          if (!home) continue;
          const legs: Leg[] = b.out ? [{ from: b.out, to: b.at }, { from: b.at, to: home }] : [{ from: b.at, to: home }];
          flights.current.set(`r:${b.key}`, { legs, color: playerColor(b.player), player: b.player, returning: true, delay: b.out ? 0 : 0.45, kind: b.kind });
          continue;
        }
        const n = (state.players[b.player]?.meeples ?? 0) - pendingMeeples(finale, b.player);
        const r = counts.get(b.player) ?? 0, u = used.get(b.player) ?? 0;
        used.set(b.player, u + 1);
        const home = slot(b.player, n, n - r + u);
        if (!home) continue;
        const legs: Leg[] = b.out ? [{ from: b.out, to: b.at }, { from: b.at, to: home }] : [{ from: b.at, to: home }];
        flights.current.set(`r:${b.key}`, { legs, color: playerColor(b.player), player: b.player, returning: true, delay: b.out ? 0 : 0.45 });
      }
      // Les pions qui viennent d'être posés : depuis le bout du rang de leur réserve.
      for (const t of Object.values(state.board)) {
        const k = posKey(t.x, t.y);
        if (!t.meeple || before.board[k]?.meeple) continue;
        const n = (state.players[t.meeple.player]?.meeples ?? 0) - pendingMeeples(finale, t.meeple.player) + 1;
        const kind = specialOf(t.meeple);
        const from = kind ? specialSlot(layout.seats[t.meeple.player], kind, inPlay) : slot(t.meeple.player, n, n - 1);
        if (!from) continue;
        flights.current.set(`o:${k}`, { legs: [{ from, to: tilePose(t, t.meeple.zone, kind) }], color: playerColor(t.meeple.player), player: t.meeple.player, returning: false, delay: 0, kind });
      }
    }
  }
  // Décompte final : à chaque étape, les pions de la zone comptée rentrent dans leur réserve.
  const seenStep = useRef(finale?.step ?? 0);
  if (finale && finale.step !== seenStep.current) {
    const prev = seenStep.current;
    seenStep.current = finale.step;
    if (!reduced && finale.step > prev) {
      const going = finale.meeples.filter((m) => m.step >= prev && m.step < finale.step);
      const used = new Map<number, number>();
      for (const m of going) {
        const t = state.board[m.key];
        if (!t) continue;
        const id = finaleId(m);
        const kind = specialOf(m);
        if (kind) {
          const home = specialSlot(layout.seats[m.player], kind, inPlay);
          if (!home) continue;
          flights.current.delete(`o:${id}`);
          flights.current.set(`r:${id}`, { legs: [{ from: tilePose(t, m.zone, kind), to: home }], color: playerColor(m.player), player: m.player, returning: true, delay: 0.5, kind });
          continue;
        }
        const n = (state.players[m.player]?.meeples ?? 0) - pendingMeeples(finale, m.player);
        const r = going.filter((g) => g.player === m.player).length, u = used.get(m.player) ?? 0;
        used.set(m.player, u + 1);
        const home = reserveSlot(layout.seats[m.player], n, n - r + u);
        if (!home) continue;
        flights.current.delete(`o:${id}`);
        flights.current.set(`r:${id}`, { legs: [{ from: finalePose(t, m), to: home }], color: playerColor(m.player), player: m.player, returning: true, delay: 0.5 });
      }
    }
  } else if (!finale) seenStep.current = 0;
  /** Zone comptée à l'étape en cours du décompte. */
  const finaleEvent = finale && finale.step > 0 ? finale.events[finale.step - 1] : undefined;
  const scoreOf = (i: number) => shownScores?.[i] ?? state.players[i]?.score ?? 0;
  /** Pions en route vers la réserve de chaque joueur (encore absents de son rang). */
  seenPending.current = pending;
  /** La tuile en main, sur la table (devant la pioche) : point de départ vers le plateau. */
  const handFrom: [number, number, number] = [layout.pile[0], 0.045, layout.pile[1] + 1.5];
  const incoming = (player: number) => [...flights.current.values()].filter((f) => f.returning && !f.kind && f.player === player).length;
  /** L'abbé (ou le grand pion) est-il chez lui (dans la réserve, et pas en vol vers elle) ? */
  const homeFlying = (player: number, kind: Special) => [...flights.current.values()].some((f) => f.kind === kind && f.returning && f.player === player);
  const abbotHome = (player: number) => (state.players[player]?.abbots ?? 0) > 0 && !pendingAbbot(finale, player) && !homeFlying(player, "abbe");
  const bigHome = (player: number) => (state.players[player]?.bigs ?? 0) > 0 && !pendingBig(finale, player) && !homeFlying(player, "grand");
  const builderHome = (player: number) => (state.players[player]?.builders ?? 0) > 0 && !pendingFigure(finale, player, "builder") && !homeFlying(player, "batisseur");
  const pigHome = (player: number) => (state.players[player]?.pigs ?? 0) > 0 && !pendingFigure(finale, player, "pig") && !homeFlying(player, "cochon");
  const specialsHome = (player: number): Special[] => [
    ...(abbotHome(player) ? ["abbe" as const] : []), ...(bigHome(player) ? ["grand" as const] : []),
    ...(builderHome(player) ? ["batisseur" as const] : []), ...(pigHome(player) ? ["cochon" as const] : []),
  ];
  const landed = (k: string) => { flights.current.delete(k); setFlightTick((n) => n + 1); };
  const canRotate = interactive && state.phase === "tile";

  const pickCell = (e: ThreeEvent<PointerEvent | MouseEvent>) => posKey(Math.floor(e.point.x), Math.floor(e.point.z));

  return (
    <div
      ref={wrap}
      className="board board-3d"
      style={{ cursor: state.phase === "meeple" && last && hoverZone !== null && meepleZones.includes(hoverZone)
        ? meepleCursor(color, { lying: tileType(last.typeId).zones[hoverZone]?.type === "pre", kind: spots.find((p) => p.zone === hoverZone)?.kinds[0] })
        : hover ? "var(--cur-hand)" : undefined }}
      onPointerDown={onPointerDown}
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
      onPointerLeave={() => setHover(null)}
      onContextMenu={(e) => { e.preventDefault(); if (interactive && state.phase === "tile") onRotate(); }}
    >
      <Canvas shadows dpr={[1, 2]} frameloop="demand" gl={{ alpha: true, antialias: true }} camera={{ fov: FOV }}>
        <CameraRig view={view} />
        <ambientLight intensity={1.05} />
        <SunLight view={view} />

        {/* Table : reçoit les ombres et les clics (case visée). */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
          onPointerMove={(e) => { const k = pickCell(e); setHover(legal.has(k) ? k : null); }}
          onClick={(e) => {
            if (dragged.current) return;
            const k = pickCell(e);
            const rots = legal.get(k);
            if (rots) { const [x, y] = k.split(",").map(Number) as [number, number]; onCell(x, y, rots); }
          }}
        >
          <planeGeometry args={[TABLE, TABLE]} />
          <meshStandardMaterial map={woodTexture()} roughness={0.8} />
        </mesh>

        {/* La pioche, avec la tuile piochée devant elle (elle quitte la main une fois sur le plateau). */}
        <Glide x={layout.pile[0]} z={layout.pile[1]} reduced={reduced}>
          <PileScene
            count={state.deck.length}
            tile={state.phase === "tile" ? state.tile : null}
            rot={pending?.rot ?? rot}
            drawKey={String(state.turn)}
            onRotate={canRotate ? () => { if (!dragged.current) onRotate(); } : undefined}
            reduced={reduced}
            hand={{ dx: 0, dz: 1.5, tilt: 0 }}
            layer={PILE_LAYER}
            hidden={Boolean(pending)}
          />
        </Glide>

        {/* Autour de la table : les pions qui restent à chaque joueur, devant sa place. */}
        {state.players.map((p, i) => {
          const seat = layout.seats[i]!;
          return (
            <Glide key={`r${i}`} x={seat.x} z={seat.z} reduced={reduced}>
              <Reserve rot={seat.rot} left={p.meeples - pendingMeeples(finale, i) - (flight && i === state.current ? 1 : 0)} away={incoming(i)} score={scoreOf(i)} reduced={reduced} color={playerColor(i)} current={i === state.current && state.phase !== "end"}
                specials={specialsHome(i)} inPlay={inPlay} goods={state.trades ? p.goods : undefined} />
            </Glide>
          );
        })}

        {/* La piste de score, à gauche du plateau. */}
        <Glide x={layout.track[0]} z={layout.track[1]} reduced={reduced}>
          <group scale={TRACK_SCALE}>
            <TrackScene
              lapTokens={false}
              scores={state.players.map((_, i) => scoreOf(i))}
              colors={state.players.map((_, i) => playerColor(i))}
              reduced={reduced}
            />
          </group>
        </Glide>

        {Object.values(state.board).map((t) => {
          const k = posKey(t.x, t.y);
          return tileFlights.current.has(k) ? null : <Tile3D key={k} tile={t} />;
        })}
        {[...tileFlights.current].map(([k, t]) => (
          <MovingTile key={`tf${k}`} typeId={t.typeId} rot={t.rot} x={t.x} y={t.y} from={handFrom} reduced={reduced}
            onArrive={() => { tileFlights.current.delete(k); setFlightTick((n) => n + 1); playTile(); }} />
        ))}

        {last && <Outline x={last.x} y={last.y} color={color} />}

        {state.phase === "tile" && [...legal.keys()].map((k) => {
          const [x, y] = k.split(",").map(Number) as [number, number];
          return <Spot key={k} x={x} y={y} hover={hover === k} />;
        })}

        {/* Case choisie : la tuile quitte la main et vole jusqu'à elle (puis d'une case à l'autre). */}
        {pending && state.tile && state.phase === "tile" && (
          <group>
            <MovingTile key={`p${state.turn}`} typeId={state.tile} rot={pending.rot} x={pending.x} y={pending.y} lift={0.02}
              from={handFrom} reduced={reduced} onArrive={() => playTile(true)} />
            <Outline x={pending.x} y={pending.y} color={color} lift={0.02} />
          </group>
        )}
        {/* Survol : la tuile en transparence. */}
        {ghost && !pending && state.tile && (
          <group>
            <Tile3D tile={{ typeId: state.tile, rot: ghost.rot, x: ghost.x, y: ghost.y }} lift={0.05} opacity={0.8} />
            <Outline x={ghost.x} y={ghost.y} color={color} lift={0.05} />
          </group>
        )}

        {info && card && info.tiles.map((k) => {
          const [x, y] = k.split(",").map(Number) as [number, number];
          return (
            <mesh key={`h${k}`} rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, TH + 0.004, y + 0.5]}>
              <planeGeometry args={[1, 1]} />
              <meshBasicMaterial color={playerColor(card.player)} transparent opacity={0.1} depthWrite={false} />
            </mesh>
          );
        })}
        {/* Les morceaux exacts de la zone, tuile par tuile. */}
        {info && card && info.nodes.map(([k, zn]) => {
          const t = state.board[k];
          if (!t) return null;
          const { x, z } = meeplePose(t, zn);
          return (
            <group key={`n${k}#${zn}`}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.005, z]} raycast={() => null}>
                <ringGeometry args={[0.11, 0.145, 32]} />
                <meshBasicMaterial color={playerColor(card.player)} transparent opacity={0.95} depthWrite={false} />
              </mesh>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.005, z]} raycast={() => null}>
                <circleGeometry args={[0.11, 32]} />
                <meshBasicMaterial color={playerColor(card.player)} transparent opacity={0.18} depthWrite={false} />
              </mesh>
            </group>
          );
        })}

        {/* Décompte : les pions qui attendent leur étape, et la zone comptée en ce moment. */}
        {finale?.meeples.filter((m) => m.step >= finale.step && !flights.current.has(`o:${finaleId(m)}`)).map((m) => {
          const t = state.board[m.key];
          if (!t) return null;
          const { x, z, lying } = meeplePose(t, m.zone);
          const n = m.flyer ?? 0;
          return <MeepleBody key={`fm${finaleId(m)}`} x={x + n * FLYER_DX} z={z + n * FLYER_DZ} lying={lying} color={playerColor(m.player)} kind={specialOf(m)} />;
        })}
        {finaleEvent && finaleEvent.tiles.map((k) => {
          const [x, y] = k.split(",").map(Number) as [number, number];
          return (
            <mesh key={`fz${k}`} rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, TH + 0.005, y + 0.5]} raycast={() => null}>
              <planeGeometry args={[1, 1]} />
              <meshBasicMaterial color={playerColor(finaleEvent.players[0] ?? 0)} transparent opacity={0.32} depthWrite={false} />
            </mesh>
          );
        })}

        {[...flights.current].map(([k, f]) => <FlyingMeeple key={`f${k}`} flight={f} onLanded={() => landed(k)} />)}

        {Object.values(state.board).filter((t) => t.meeple).map((t) => {
          const k = posKey(t.x, t.y);
          if (flights.current.has(`o:${k}`)) return null;
          return (
            <Meeple3D key={`m${k}`} tile={t} zone={t.meeple!.zone} color={playerColor(t.meeple!.player)} kind={specialOf(t.meeple!)}
              onOver={() => setHoverMeeple(k)} onOut={() => setHoverMeeple(null)} />
          );
        })}

        {Object.values(state.board).filter((t) => t.flyers).flatMap((t) => flyerPoses(t).map((f) => (
          flights.current.has(`o:${f.id}`) ? null
            : <MeepleBody key={`v${f.id}`} x={f.pose.x} z={f.pose.z - (f.pose.lying ? MEEPLE / 2 : 0)} lying={f.pose.lying} color={playerColor(f.m.player)} />
        )))}

        {/* Machine volante : le meeple qui attend d'atterrir, la case visée, et le dé sur la table. */}
        {flight && (() => {
          const from = state.board[flight.from];
          if (!from || [...flights.current.keys()].some((k) => k.startsWith("p:"))) return null;
          const p = machinePose(from);
          return <MeepleBody x={p.x} z={p.z} lying={false} color={color} />;
        })()}
        {flight && (() => {
          const [tx, ty] = flight.to.split(",").map(Number) as [number, number];
          return <Outline x={tx} y={ty} color={color} lift={0.004} />;
        })()}
        {(() => {
          const f = recentFlight(state);
          const from = f ? state.board[f.from] : undefined;
          if (!f || !from) return null;
          const [dx, dy] = diePoint(from);
          const seat = layout.seats[f.player];
          return <Die3D key={`d${state.flights!.length}`} roll={f.roll} x={from.x + dx / 100} z={from.y + dy / 100}
            from={seat ? [seat.x, seat.z] : [from.x, from.y + 3]} reduced={reduced} />;
        })()}
        {interactive && onFly && last && legalFly(state) && (
          <FlySpot tile={last} color={color} onPick={onFly} />
        )}
        {target && onLand && landings.map((z) => (
          <MeepleSpot key={`l${z}`} tile={target} zone={z} color={color} hover={focusZone === z} choices={1}
            offset={meeplesOn(target).filter((m) => m.zone === z).length}
            onOver={() => { if (lastPointer.current !== "touch") setHoverZone(z); }} onOut={() => setHoverZone(null)}
            onPick={() => {
              if (lastPointer.current === "touch" && armed !== z) { setArmed(z); return; }
              onLand(z);
            }} />
        ))}

        {state.phase === "meeple" && last && spots.map(({ zone: z, kinds }) => (
          <MeepleSpot key={`z${z}`} tile={last} zone={z} color={color} hover={focusZone === z && menu === null} kind={kinds[0] === "pion" ? undefined : kinds[0]}
            choices={kinds.length}
            onOver={() => { if (lastPointer.current !== "touch") setHoverZone(z); }} onOut={() => setHoverZone(null)}
            onPick={() => pickSpot(z, kinds)} />
        ))}
      </Canvas>

      {/* Boutons posés sous la tuile, comme en 2D. */}
      {pending && state.phase === "tile" && (() => {
        const [sx, sy] = belowTile(pending.x, pending.y);
        return (
          <div className="board-btns-html" style={{ left: sx, top: sy }}>
            {(legal.get(posKey(pending.x, pending.y))?.length ?? 0) > 1 && (
              <button className="board-btn-html" onClick={onRotate} title="Tourner (R)" aria-label="Tourner">↻</button>
            )}
            <button className="board-btn-html primary" onClick={onConfirm} title="Poser la tuile (Entrée)" aria-label="Poser la tuile">✓</button>
          </div>
        );
      })()}
      {interactive && onRecall && (() => {
        const r = recallInfo(state);
        const t = r ? state.board[r.tile] : undefined;
        if (!r || !t) return null;
        const { x, z } = meeplePose(t, r.zone);
        const [sx, sy] = toScreen(x, z, TH + MEEPLE * 1.3);
        return <RecallTag x={sx} y={sy} points={r.points} color={color} onClick={() => onRecall(r.tile)} />;
      })()}
      {menu !== null && last && (() => {
        const spot = spots.find((p) => p.zone === menu);
        if (!spot) return null;
        const { x, z } = meeplePose(last, menu);
        const [sx, sy] = toScreen(x, z, TH + MEEPLE * 0.6);
        return <FigureMenu x={sx} y={sy} kinds={spot.kinds} color={color}
          onPick={(k) => { setMenu(null); onMeeple(menu, k); }} onClose={() => setMenu(null)} />;
      })()}
      {interactive && state.phase === "meeple" && last && (() => {
        const [sx, sy] = belowTile(last.x, last.y);
        return (
          <div className="board-btns-html" style={{ left: sx, top: sy }}>
            <button className="board-btn-html" onClick={onPass} title="Ne pas poser de meeple (Entrée)" aria-label="Ne pas poser de meeple">✕</button>
          </div>
        );
      })()}

      {/* Tuiles restantes, au-dessus de la pioche. */}
      {state.phase !== "end" && (() => {
        const n = state.deck.length;
        const [sx, sy] = toScreen(layout.pile[0], layout.pile[1], n * PILE_LAYER + 0.25);
        return (
          <div className="pile-label" style={{ left: sx, top: sy }} aria-label={`${n} tuile${n > 1 ? "s" : ""} dans la pioche`}>
            {n > 0 ? n : "vide"}
          </div>
        );
      })()}

      {popups.map((p) => {
        const [sx, sy] = toScreen(p.x / 100, p.y / 100, 0.3);
        return <div key={p.id} className="popup-html" style={{ left: sx, top: sy, color: p.color }}>{p.text}</div>;
      })}

      {menu === null && info && card && (() => {
        // À côté de la tuile (et de ses meeples debout), jamais dessus.
        const pts = [0, 1].flatMap((a) => [0, 1].flatMap((b) => [toScreen(card.x + a, card.y + b), toScreen(card.x + a, card.y + b, TH + MEEPLE)]));
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const { left, top } = besideTile({ l: Math.min(...xs), t: Math.min(...ys), r: Math.max(...xs), b: Math.max(...ys) }, size.w, size.h);
        return <ZoneCard state={state} info={info} player={card.player} preview={card.preview} left={left} top={top} />;
      })()}

      <div className="view-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={() => { follow.current = false; setView((v) => ({ ...v, dist: Math.max(DIST_MIN, v.dist * 0.8) })); }} title="Zoomer" aria-label="Zoomer">+</button>
        <button onClick={() => { follow.current = false; setView((v) => ({ ...v, dist: Math.min(DIST_MAX, v.dist * 1.25) })); }} title="Dézoomer" aria-label="Dézoomer">−</button>
        <button onClick={() => refit()} title="Voir toute la table (C)">Recentrer</button>
        <button onClick={() => rotateBy(Math.PI / 4)} title="Tourner la caméra vers la gauche (Q, ou Maj + glisser)" aria-label="Tourner la caméra vers la gauche">⟲</button>
        <button onClick={() => rotateBy(-Math.PI / 4)} title="Tourner la caméra vers la droite (E, ou Maj + glisser)" aria-label="Tourner la caméra vers la droite">⟳</button>
        {Math.abs(Math.sin(view.yaw / 2)) > 0.01 && (
          <button className="compass" onClick={() => rotateBy(-Math.atan2(Math.sin(view.yaw), Math.cos(view.yaw)))}
            title="Remettre le nord en haut" aria-label="Remettre le nord en haut">
            <span style={{ transform: `rotate(${view.yaw}rad)` }}>N</span>
          </button>
        )}
        {onToggleView && <button onClick={onToggleView} title="Revenir au plateau vu de dessus">2D</button>}
      </div>
    </div>
  );
}

// ---------- éléments de la scène ----------

function CameraRig({ view }: { view: View }) {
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
function SunLight({ view }: { view: View }) {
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

function Tile3D({ tile, lift = 0, opacity = 1 }: { tile: Pick<PlacedTile, "typeId" | "rot" | "x" | "y">; lift?: number; opacity?: number }) {
  const invalidate = useThree((s) => s.invalidate);
  const materials = useMemo(() => tileMaterials(tile.typeId, invalidate, opacity), [tile.typeId, invalidate, opacity]);
  return (
    <mesh position={[tile.x + 0.5, TH / 2 + lift, tile.y + 0.5]} rotation={[0, -tile.rot * (Math.PI / 2), 0]}
      material={materials} castShadow receiveShadow>
      <boxGeometry args={[0.995, TH, 0.995]} />
    </mesh>
  );
}

const TILE_FLIGHT = 0.55;
/** Épaisseur d'une tuile dans la pioche, sur la table. */
const PILE_LAYER = 0.006;

/**
 * Une tuile qui se déplace en arc vers sa case : de la main au plateau, puis d'une case à l'autre
 * si l'on change d'avis. Elle tourne toujours dans le sens horaire quand on la fait pivoter.
 */
function MovingTile({ typeId, rot, x, y, lift = 0, from, reduced, onArrive }: {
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

function Outline({ x, y, color, lift = 0 }: { x: number; y: number; color: string; lift?: number }) {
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

function Spot({ x, y, hover }: { x: number; y: number; hover: boolean }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, 0.003, y + 0.5]} raycast={() => null}>
      <planeGeometry args={[0.94, 0.94]} />
      <meshBasicMaterial map={spotTexture()} transparent opacity={hover ? 1 : 0.7} depthWrite={false} />
    </mesh>
  );
}

/** Position d'un pion sur sa tuile, et s'il est couché (paysan). */
function meeplePose(tile: Pick<PlacedTile, "typeId" | "rot" | "x" | "y">, zone: number) {
  const [ax, ay] = zoneAnchor(tile.typeId, zone, tile.rot);
  const lying = tileType(tile.typeId).zones[zone]?.type === "pre";
  return { x: tile.x + ax / 100, z: tile.y + ay / 100, lying };
}

/** Figure à part : l'abbé, le grand pion, le bâtisseur ou le cochon (un pion ordinaire : undefined). */
type Special = Exclude<FigureKind, "pion">;
const specialOf = (m: { abbot?: boolean; big?: boolean; builder?: boolean; pig?: boolean }): Special | undefined => {
  const k = figureOf(m);
  return k === "pion" ? undefined : k;
};

function MeepleBody({ x, z, lying, color, opacity = 1, kind }: { x: number; z: number; lying: boolean; color: string; opacity?: number; kind?: Special }) {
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

function Meeple3D({ tile, zone, color, onOver, onOut, kind }: {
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
function Reserve({ rot, left, away = 0, score, reduced, color, current, specials = [], inPlay = [], goods }: {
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

/** Cartes de marchandise : taille, écart entre deux cartes d'un même éventail, et place de chaque sorte. */
const CARD = 0.34, CARD_FAN = 0.12, CARD_H = 0.012, CARD_DROP = 0.4;
/** Chaque sorte a sa rangée, large d'au plus CARD_ROW : au-delà, l'éventail se resserre. */
const CARD_ROW = 0.78;
const CARD_X: Record<Good, number> = { vin: -RESERVE_W / 2 + CARD / 2, ble: -RESERVE_W / 2 + CARD / 2 + CARD_ROW, tissu: -RESERVE_W / 2 + CARD / 2 + 2 * CARD_ROW };
const CARD_Z = RESERVE_D / 2 + 0.3;
const fanStep = (n: number) => (n > 1 ? Math.min(CARD_FAN, (CARD_ROW - CARD - 0.04) / (n - 1)) : 0);

/**
 * Les jetons de marchandise d'un joueur, devant sa réserve : une rangée en éventail par sorte
 * (vin, blé, tissu), toujours à la même place, pour qu'on compte d'un coup d'œil.
 * Un jeton gagné pendant la partie tombe sur sa rangée.
 */
function GoodsCards({ goods, reduced }: { goods: Record<Good, number>; reduced: boolean }) {
  /** Jetons déjà là quand la partie s'affiche : posés sans animation. */
  const atMount = useRef(goods);
  const side = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c9a14e", roughness: 0.8 }), []);
  const faces = useMemo(() => {
    const face = (g: Good) => new THREE.MeshStandardMaterial({ map: goodTexture(g), roughness: 0.7 });
    return { vin: face("vin"), ble: face("ble"), tissu: face("tissu") };
  }, []);
  return (
    <>
      {GOODS.flatMap((g) => Array.from({ length: goods[g] }, (_, k) => (
        <GoodCard key={`${g}${k}`} x={CARD_X[g] + k * fanStep(goods[g])} y={CARD_H / 2 + k * 0.003} materials={[side, side, faces[g], side, side, side]}
          fresh={!reduced && k >= (atMount.current[g] ?? 0)} />
      )))}
    </>
  );
}

function GoodCard({ x, y, materials, fresh }: { x: number; y: number; materials: THREE.Material[]; fresh: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const start = useRef<number | null>(null);
  const falling = useRef(fresh);
  useLayoutEffect(() => {
    if (ref.current) ref.current.position.y = falling.current ? y + 0.5 : y;
    if (falling.current) invalidate();
  }, [y, invalidate]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m || !falling.current) return;
    start.current ??= clock.elapsedTime;
    const p = Math.min(1, (clock.elapsedTime - start.current) / CARD_DROP);
    m.position.y = y + (1 - p * p) * 0.5;
    if (p >= 1) { falling.current = false; playMeeple(); } else invalidate();
  });
  return (
    <mesh ref={ref} position={[x, y, CARD_Z]} rotation={[0, -0.12, 0]} material={materials} castShadow receiveShadow>
      <boxGeometry args={[CARD, CARD_H, CARD]} />
    </mesh>
  );
}

/** Où se tient un pion : position, orientation, et couché ou non. */
interface Pose { x: number; y: number; z: number; rot: number; lying: boolean }
interface Leg { from: Pose; to: Pose }
const LAP_DROP = 0.5, LAP_FLIP = 0.9;

/**
 * Une tuile 50 / 100. Nouvelle : elle tombe sur la table avec un petit rebond.
 * Au deuxième tour de piste : on la soulève, elle se retourne en l'air et retombe sur « 100 »,
 * qui jette un éclat doré. Déjà là au chargement de la partie : posée telle quelle.
 */
function LapTile({ x, hundred, fresh, reduced }: { x: number; hundred: boolean; fresh: boolean; reduced: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const H = 0.04;
  const [mats] = useState(() => {
    const side = new THREE.MeshStandardMaterial({ color: "#b8954f", roughness: 0.8 });
    const fifty = new THREE.MeshStandardMaterial({ map: lapTexture(50), roughness: 0.7 });
    const gold = new THREE.MeshStandardMaterial({ map: lapTexture(100), roughness: 0.55, metalness: 0.2, emissive: new THREE.Color("#ffd36b"), emissiveIntensity: 0 });
    return { list: [side, side, fifty, gold, side, side], gold };
  });
  // Geste en cours : chute à l'arrivée, ou retournement.
  const anim = useRef<{ kind: "drop" | "flip"; start: number | null; from: number; to: number } | null>(
    fresh && !reduced ? { kind: "drop", start: null, from: 0, to: 0 } : null,
  );
  const side = useRef(hundred ? Math.PI : 0);
  const glow = useRef(0);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    m.rotation.x = side.current;
    m.position.y = anim.current ? 0.7 : H / 2;
  }, []);
  useEffect(() => {
    const to = hundred ? Math.PI : 0;
    if (to === side.current) return;
    const from = side.current;
    side.current = to;
    if (reduced) { if (ref.current) ref.current.rotation.x = to; invalidate(); return; }
    anim.current = { kind: "flip", start: null, from, to };
    if (to !== 0) playFlip();
    invalidate();
  }, [hundred, reduced, invalidate]);

  useFrame(({ clock }, dt) => {
    const m = ref.current;
    if (!m) return;
    const a = anim.current;
    if (a) {
      a.start ??= clock.elapsedTime;
      const t = clock.elapsedTime - a.start;
      if (a.kind === "drop") {
        const p = Math.min(1, t / LAP_DROP);
        // Chute, puis un petit rebond.
        const fall = p < 0.7 ? 1 - (p / 0.7) ** 2 : Math.sin(((p - 0.7) / 0.3) * Math.PI) * 0.12;
        m.position.y = H / 2 + fall * 0.7;
        if (p >= 1) { anim.current = null; playTile(true); }
      } else {
        const p = Math.min(1, t / LAP_FLIP);
        const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
        m.rotation.x = a.from + (a.to - a.from) * e;
        // Assez haut pour que les bords ne touchent pas la table, et un léger rebond à l'arrivée.
        const lift = Math.sin(Math.PI * Math.min(1, p / 0.92)) * 0.6;
        const bounce = p > 0.92 ? Math.sin(((p - 0.92) / 0.08) * Math.PI) * 0.03 : 0;
        m.position.y = H / 2 + Math.max(lift, Math.abs(Math.sin(m.rotation.x)) * (LAP_SIZE / 2 + 0.02)) + bounce;
        if (p >= 1) {
          anim.current = null;
          m.rotation.x = a.to;
          m.position.y = H / 2;
          if (a.to !== 0) glow.current = 1;
        }
      }
    }
    if (glow.current > 0) {
      glow.current = Math.max(0, glow.current - dt / 0.8);
      mats.gold.emissiveIntensity = 0.7 * glow.current * glow.current;
    }
    if (anim.current || glow.current > 0) invalidate();
  });
  return (
    <mesh ref={ref} material={mats.list} position={[x, H / 2, 0]} castShadow receiveShadow>
      <boxGeometry args={[LAP_SIZE, H, LAP_SIZE]} />
    </mesh>
  );
}

interface Flight {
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
const FLIGHT_TIME = 0.8;
/** Pause sur la tuile entre l'aller et le retour. */
const STAY = 0.45;

/** Un pion sur sa tuile (comme MeepleBody : couché sur le dos dans un pré, tête au nord). */
function tilePose(tile: Pick<PlacedTile, "typeId" | "rot" | "x" | "y">, zone: number, kind?: Special): Pose {
  const pose = meeplePose(tile, zone);
  const { x, z } = pose;
  const lying = pose.lying && kind !== "cochon";
  return lying ? { x, y: TH + 0.05, z: z + MEEPLE / 2, rot: 0, lying } : { x, y: TH, z, rot: 0, lying };
}

/** Les figures à part, dans l'ordre où elles se rangent à gauche de la réserve. */
const SPECIALS: readonly Special[] = ["grand", "abbe", "batisseur", "cochon"];
/**
 * Places du grand pion, de l'abbé, du bâtisseur et du cochon : sur la table, à gauche de la réserve,
 * côte à côte (seulement celles des extensions jouées, `inPlay`).
 */
function specialDx(kind: Special, inPlay: readonly Special[]): number {
  const i = Math.max(0, inPlay.indexOf(kind));
  return -RESERVE_W / 2 - 0.22 - 0.34 * i - (kind === "cochon" ? 0.06 : 0);
}
const SPECIAL_DZ = -0.06;
function specialSlot(seat: Seat | undefined, kind: Special, inPlay: readonly Special[]): Pose | null {
  if (!seat) return null;
  const dx = specialDx(kind, inPlay), c = Math.cos(seat.rot), sn = Math.sin(seat.rot);
  return { x: seat.x + dx * c + SPECIAL_DZ * sn, y: 0, z: seat.z - dx * sn + SPECIAL_DZ * c, rot: seat.rot, lying: false };
}

/** La place i d'un rang de n pions dans la réserve d'un joueur. */
function reserveSlot(seat: Seat | undefined, n: number, i: number): Pose | null {
  if (!seat) return null;
  const dx = (i - (n - 1) / 2) * RESERVE_STEP, dz = -0.06;
  const c = Math.cos(seat.rot), sn = Math.sin(seat.rot);
  return { x: seat.x + dx * c + dz * sn, y: 0.04, z: seat.z - dx * sn + dz * c, rot: seat.rot, lying: false };
}

/** Un pion en vol : il se soulève, décrit un arc et se pose (en se couchant ou se relevant si besoin). */
function FlyingMeeple({ flight, onLanded }: { flight: Flight; onLanded: () => void }) {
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
const spotIcons = new Map<string, THREE.Texture>();
function spotIcon(color: string, lying: boolean, kind: FigureKind, choices: number): THREE.Texture {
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

function MeepleSpot({ tile, zone, color, hover, onOver, onOut, onPick, kind, choices, offset = 0 }: {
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
const FLYER_DX = 0.11, FLYER_DZ = 0.04;

/** Identifiant d'un meeple du décompte : sa tuile, et son rang parmi ceux arrivés en vol. */
const finaleId = (m: Pick<FinaleMeeple, "key" | "flyer">) => (m.flyer !== undefined ? `${m.key}~v${m.flyer}` : m.key);

/** Les meeples arrivés en vol sur une tuile, avec leur place (à côté de ceux déjà dans la même zone). */
function flyerPoses(t: PlacedTile): Array<{ id: string; m: Meeple; pose: Pose }> {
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
function finalePose(t: PlacedTile, m: FinaleMeeple): Pose {
  if (m.flyer === undefined) return tilePose(t, m.zone);
  return flyerPoses(t)[m.flyer]?.pose ?? tilePose(t, m.zone);
}

/** Le meeple debout sur la machine volante de sa tuile. */
function machinePose(t: PlacedTile): Pose {
  const [ax, ay] = machineAnchor(t.typeId, t.rot) ?? [50, 50];
  return { x: t.x + ax / 100, y: TH, z: t.y + ay / 100, rot: 0, lying: false };
}

/** Rond sur la machine volante : un meeple et une flèche orange. */
const flyIcons = new Map<string, THREE.Texture>();
function flyIcon(color: string): THREE.Texture {
  const hit = flyIcons.get(color);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,.92)"; g.fill();
  g.lineWidth = 9; g.strokeStyle = color; g.stroke();
  g.save();
  g.translate(58, 68); g.scale(0.52, 0.52); g.translate(-50, -50);
  g.fillStyle = color; g.fill(new Path2D(figurePath("pion")));
  g.restore();
  g.strokeStyle = "#E8642C"; g.lineWidth = 9; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(70, 46); g.lineTo(96, 30); g.moveTo(80, 28); g.lineTo(96, 30); g.lineTo(92, 46); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  flyIcons.set(color, t);
  return t;
}

function FlySpot({ tile, color, onPick }: { tile: PlacedTile; color: string; onPick: () => void }) {
  const [hover, setHover] = useState(false);
  const { x, z } = machinePose(tile);
  return (
    <group>
      {hover ? <MeepleBody x={x} z={z} lying={false} color={color} opacity={0.85} /> : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.006, z]} raycast={() => null}>
          <planeGeometry args={[0.26, 0.26]} />
          <meshBasicMaterial map={flyIcon(color)} transparent depthWrite={false} />
        </mesh>
      )}
      <mesh position={[x, TH + 0.1, z]}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); }}
        onPointerOut={() => setHover(false)}
        onClick={(e) => { e.stopPropagation(); onPick(); }}>
        <cylinderGeometry args={[0.14, 0.14, 0.2, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Faces du dé, dans l'ordre de three.js (+x, -x, +y, -y, +z, -z) : 1, 1, 2, 2, 3, 3. */
const DIE_FACES = [1, 1, 2, 2, 3, 3];
const DIE = 0.21;
let dieMats: THREE.Material[] | null = null;
function dieMaterials(): THREE.Material[] {
  if (dieMats) return dieMats;
  dieMats = DIE_FACES.map((v) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "#e9dcbc"; g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#fbf6e8";
    g.beginPath(); g.roundRect(5, 5, 118, 118, 26); g.fill();
    g.fillStyle = "#3a2a1c";
    for (const [px, py] of PIPS[v]!) { g.beginPath(); g.arc(64 + px * 64, 64 + py * 64, 13, 0, Math.PI * 2); g.fill(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
  });
  return dieMats;
}

/** Orientation finale : la face du résultat vers le haut, tournée un peu au hasard. */
function dieRest(roll: number, yaw: number): THREE.Quaternion {
  const face = new THREE.Quaternion();
  if (roll === 1) face.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  else if (roll === 3) face.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(face);
}

/** Le dé de vol : lancé depuis la place du joueur, il roule, rebondit et s'arrête sur son résultat. */
function Die3D({ roll, x, z, from, reduced }: { roll: number; x: number; z: number; from: [number, number]; reduced: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const start = useRef<number | null>(null);
  const done = useRef(false);
  const invalidate = useThree((st) => st.invalidate);
  const rest = useMemo(() => dieRest(roll, (x * 7.3 + z * 3.1) % (Math.PI / 2) - Math.PI / 4), [roll, x, z]);
  const axis = useMemo(() => new THREE.Vector3(z - from[1], 0, from[0] - x).normalize(), [x, z, from]);
  useEffect(() => { invalidate(); if (!reduced) playDice(); }, [invalidate, reduced]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m || done.current) return;
    start.current ??= clock.elapsedTime;
    const p = reduced ? 1 : Math.min(1, (clock.elapsedTime - start.current) / DIE_ROLL);
    // Il arrive vite, puis ralentit ; trois rebonds de plus en plus petits.
    const e = 1 - (1 - p) ** 3;
    const bounce = Math.abs(Math.sin(Math.PI * p * 3)) * (1 - p) ** 1.6 * 0.5;
    m.position.set(from[0] + (x - from[0]) * e, TH + DIE / 2 + bounce, from[1] + (z - from[1]) * e);
    const spin = new THREE.Quaternion().setFromAxisAngle(axis, -(1 - e) * 6 * Math.PI);
    m.quaternion.copy(spin.multiply(rest));
    if (p >= 1) done.current = true;
    else invalidate();
  });
  return (
    <mesh ref={ref} material={dieMaterials()} position={[from[0], TH + DIE / 2, from[1]]} castShadow raycast={() => null}>
      <boxGeometry args={[DIE, DIE, DIE]} />
    </mesh>
  );
}
