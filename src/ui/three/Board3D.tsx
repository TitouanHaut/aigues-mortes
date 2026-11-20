/**
 * Plateau en 3D : mêmes props et mêmes gestes que le plateau 2D (Board.tsx).
 * Une tuile mesure 1 unité ; la tuile (x, y) occupe x..x+1 et z = y..y+1 (le nord vers -z).
 * Glisser pour se déplacer, molette pour zoomer, C pour tout voir.
 * Les boutons, la bulle d'information et les points marqués sont en HTML par-dessus,
 * placés en projetant les points 3D avec la même caméra que la scène.
 */
import { Canvas, type ThreeEvent, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { type GameState, type PlacedTile, featureInfo, legalMeeples, legalPlacements, posKey, tileType } from "../../engine";
import { zoneAnchor } from "../anchors";
import type { BoardProps, Pending } from "../Board";
import { playerColor } from "../players";
import { ZoneCard } from "../ZoneCard";
import { meepleGeometry } from "./meeple";
import { backTexture, edgeTexture, faceTexture } from "./textures";

const TH = 0.06; // épaisseur d'une tuile
const MEEPLE = 0.3; // hauteur d'un pion
const FOV = 34;
const ELEVATION = THREE.MathUtils.degToRad(58); // inclinaison de la caméra
const DIST_MIN = 2.2, DIST_MAX = 40;

interface View { tx: number; tz: number; dist: number }

/** La caméra de la scène, recalculée à partir de la vue (sert aussi à placer le HTML). */
function makeCamera(v: View, w: number, h: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(FOV, w / Math.max(h, 1), 0.1, 200);
  cam.position.set(v.tx, Math.sin(ELEVATION) * v.dist, v.tz + Math.cos(ELEVATION) * v.dist);
  cam.lookAt(v.tx, 0, v.tz);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

function project(cam: THREE.Camera, x: number, y: number, z: number, w: number, h: number): [number, number] {
  const p = new THREE.Vector3(x, y, z).project(cam);
  return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
}

function fitView(board: GameState["board"], w: number, h: number): View {
  const tiles = Object.values(board);
  const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 2;
  const z0 = Math.min(...ys) - 1, z1 = Math.max(...ys) + 2;
  const half = THREE.MathUtils.degToRad(FOV / 2);
  const aspect = w / Math.max(h, 1);
  const dw = (x1 - x0) / 2 / (Math.tan(half) * aspect);
  const dd = ((z1 - z0) / 2) * Math.sin(ELEVATION) / Math.tan(half) + (z1 - z0) * 0.25;
  const dist = THREE.MathUtils.clamp(Math.max(dw, dd) * 1.05, 3, DIST_MAX);
  return { tx: (x0 + x1) / 2, tz: (z0 + z1) / 2 + 0.15, dist };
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

export default function Board3D({ state, rot, pending, popups, onCell, onRotate, onConfirm, onMeeple, onPass, interactive, children, onToggleView }: BoardProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ tx: 0.5, tz: 0.5, dist: 6 });
  const [hover, setHover] = useState<string | null>(null);
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  const [hoverMeeple, setHoverMeeple] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const centered = useRef(false);
  const boardRef = useRef(state.board);
  boardRef.current = state.board;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (!e) return;
      const { width: w, height: h } = e.contentRect;
      setSize({ w, h });
      if (!centered.current && w > 0) {
        centered.current = true;
        setView(fitView(boardRef.current, w, h));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // C : tout le plateau.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "c" || e.key === "C") && !(e.target instanceof HTMLInputElement) && !e.metaKey && !e.ctrlKey) {
        setView(fitView(boardRef.current, size.w, size.h));
      }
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
      setView((v) => ({ ...v, dist: THREE.MathUtils.clamp(v.dist * Math.exp(e.deltaY * 0.0015), DIST_MIN, DIST_MAX) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Glisser pour se déplacer (sans capturer le pointeur, pour que la scène reçoive ses clics).
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest?.(".score-track, .view-controls, .board-btn-html")) return;
    drag.current = { x: e.clientX, y: e.clientY, view, moved: false };
    dragged.current = false;
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = dragged.current = true;
      if (!d.moved) return;
      const k = (2 * d.view.dist * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / Math.max(size.h, 1);
      setView({ ...d.view, tx: d.view.tx - dx * k, tz: d.view.tz - (dy * k) / Math.sin(ELEVATION) });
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
  const meepleZones = useMemo(() => (interactive ? legalMeeples(state) : []), [state, interactive]);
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
  const hm = hoverMeeple ? state.board[hoverMeeple] : undefined;
  if (hm?.meeple) {
    const [ax, ay] = zoneAnchor(hm.typeId, hm.meeple.zone, hm.rot);
    card = { x: hm.x, y: hm.y, zone: hm.meeple.zone, player: hm.meeple.player, preview: false, ax, ay };
  } else if (state.phase === "meeple" && last && hoverZone !== null && meepleZones.includes(hoverZone)) {
    const [ax, ay] = zoneAnchor(last.typeId, hoverZone, last.rot);
    card = { x: last.x, y: last.y, zone: hoverZone, player: state.current, preview: true, ax, ay };
  }
  const info = card ? featureInfo(state, card.x, card.y, card.zone) : null;

  const cam = makeCamera(view, size.w, size.h);
  const toScreen = (x: number, z: number, y = TH) => project(cam, x, y, z, size.w, size.h);

  const pickCell = (e: ThreeEvent<PointerEvent | MouseEvent>) => posKey(Math.floor(e.point.x), Math.floor(e.point.z));

  return (
    <div
      ref={wrap}
      className="board board-3d"
      onPointerDown={onPointerDown}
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
          position={[view.tx, 0, view.tz]}
          receiveShadow
          onPointerMove={(e) => { const k = pickCell(e); setHover(legal.has(k) ? k : null); }}
          onClick={(e) => {
            if (dragged.current) return;
            const k = pickCell(e);
            const rots = legal.get(k);
            if (rots) { const [x, y] = k.split(",").map(Number) as [number, number]; onCell(x, y, rots); }
          }}
        >
          <planeGeometry args={[400, 400]} />
          <shadowMaterial opacity={0.2} />
        </mesh>

        {Object.values(state.board).map((t) => <Tile3D key={posKey(t.x, t.y)} tile={t} />)}

        {last && <Outline x={last.x} y={last.y} color={color} />}

        {state.phase === "tile" && [...legal.keys()].map((k) => {
          const [x, y] = k.split(",").map(Number) as [number, number];
          return <Spot key={k} x={x} y={y} hover={hover === k} />;
        })}

        {ghost && state.tile && (
          <group>
            <Tile3D tile={{ typeId: state.tile, rot: ghost.rot, x: ghost.x, y: ghost.y }} lift={pending ? 0.02 : 0.05} opacity={pending ? 1 : 0.8} />
            <Outline x={ghost.x} y={ghost.y} color={color} lift={pending ? 0.02 : 0.05} />
          </group>
        )}

        {info && card && info.tiles.map((k) => {
          const [x, y] = k.split(",").map(Number) as [number, number];
          return (
            <mesh key={`h${k}`} rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, TH + 0.004, y + 0.5]}>
              <planeGeometry args={[1, 1]} />
              <meshBasicMaterial color={playerColor(card.player)} transparent opacity={0.2} depthWrite={false} />
            </mesh>
          );
        })}

        {Object.values(state.board).filter((t) => t.meeple).map((t) => {
          const k = posKey(t.x, t.y);
          return (
            <Meeple3D key={`m${k}`} tile={t} zone={t.meeple!.zone} color={playerColor(t.meeple!.player)}
              onOver={() => setHoverMeeple(k)} onOut={() => setHoverMeeple(null)} />
          );
        })}

        {state.phase === "meeple" && last && meepleZones.map((z) => (
          <MeepleSpot key={`z${z}`} tile={last} zone={z} color={color} hover={hoverZone === z}
            onOver={() => setHoverZone(z)} onOut={() => setHoverZone(null)} onPick={() => onMeeple(z)} />
        ))}
      </Canvas>

      {/* Boutons posés sous la tuile, comme en 2D. */}
      {pending && state.phase === "tile" && (() => {
        const [sx, sy] = toScreen(pending.x + 0.5, pending.y + 1.12);
        return (
          <div className="board-btns-html" style={{ left: sx, top: sy }}>
            {(legal.get(posKey(pending.x, pending.y))?.length ?? 0) > 1 && (
              <button className="board-btn-html" onClick={onRotate} title="Tourner (R)" aria-label="Tourner">↻</button>
            )}
            <button className="board-btn-html primary" onClick={onConfirm} title="Poser la tuile (Entrée)" aria-label="Poser la tuile">✓</button>
          </div>
        );
      })()}
      {interactive && state.phase === "meeple" && last && (() => {
        const [sx, sy] = toScreen(last.x + 0.5, last.y + 1.12);
        return (
          <div className="board-btns-html" style={{ left: sx, top: sy }}>
            <button className="board-btn-html" onClick={onPass} title="Ne pas poser de pion (Entrée)" aria-label="Ne pas poser de pion">✕</button>
          </div>
        );
      })()}

      {popups.map((p) => {
        const [sx, sy] = toScreen(p.x / 100, p.y / 100, 0.3);
        return <div key={p.id} className="popup-html" style={{ left: sx, top: sy, color: p.color }}>{p.text}</div>;
      })}

      {info && card && (() => {
        const [sx, sy] = toScreen(card.x + card.ax / 100, card.y + card.ay / 100, MEEPLE);
        const left = Math.max(8, Math.min(sx + 18, size.w - 288));
        const top = Math.max(8, Math.min(sy - 20, size.h - 170));
        return <ZoneCard state={state} info={info} player={card.player} preview={card.preview} left={left} top={top} />;
      })()}

      {children}

      <div className="view-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={() => setView((v) => ({ ...v, dist: Math.max(DIST_MIN, v.dist * 0.8) }))} title="Zoomer" aria-label="Zoomer">+</button>
        <button onClick={() => setView((v) => ({ ...v, dist: Math.min(DIST_MAX, v.dist * 1.25) }))} title="Dézoomer" aria-label="Dézoomer">−</button>
        <button onClick={() => setView(fitView(state.board, size.w, size.h))} title="Voir tout le plateau (C)">Recentrer</button>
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

function MeepleBody({ x, z, lying, color, opacity = 1 }: { x: number; z: number; lying: boolean; color: string; opacity?: number }) {
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.55, transparent: opacity < 1, opacity }),
    [color, opacity],
  );
  // Couché : sur le dos, la tête vers le nord, centré sur l'emplacement.
  return lying ? (
    <mesh geometry={meepleGeometry()} material={material} scale={MEEPLE}
      position={[x, TH + 0.05, z + MEEPLE / 2]} rotation={[-Math.PI / 2, 0, 0]} castShadow />
  ) : (
    <mesh geometry={meepleGeometry()} material={material} scale={MEEPLE} position={[x, TH, z]} castShadow />
  );
}

function Meeple3D({ tile, zone, color, onOver, onOut }: {
  tile: PlacedTile; zone: number; color: string; onOver: () => void; onOut: () => void;
}) {
  const { x, z, lying } = meeplePose(tile, zone);
  return (
    <group>
      <MeepleBody x={x} z={z} lying={lying} color={color} />
      {/* Zone de survol un peu plus large que le pion. */}
      <mesh position={[x, TH + 0.15, z + (lying ? MEEPLE / 2 : 0)]}
        onPointerOver={(e) => { e.stopPropagation(); onOver(); }} onPointerOut={onOut}>
        <boxGeometry args={[0.24, 0.3, lying ? 0.36 : 0.16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function MeepleSpot({ tile, zone, color, hover, onOver, onOut, onPick }: {
  tile: PlacedTile; zone: number; color: string; hover: boolean; onOver: () => void; onOut: () => void; onPick: () => void;
}) {
  const { x, z, lying } = meeplePose(tile, zone);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.004, z]}>
        <ringGeometry args={[0.07, 0.1, 32]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.003, z]}>
        <circleGeometry args={[0.07, 32]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.85} />
      </mesh>
      {hover && <MeepleBody x={x} z={z} lying={lying} color={color} opacity={0.85} />}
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
