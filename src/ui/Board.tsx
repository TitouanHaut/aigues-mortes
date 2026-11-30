/**
 * Plateau SVG : tuiles posées, cases jouables, tuile en cours de pose, pions.
 * Une tuile mesure 100 unités. Glisser pour se déplacer, molette pour zoomer.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { type Action, type GameState, featureInfo, figureOf, legalFly, legalLandings, legalPlacements, meeplesOn, posKey, tileType } from "../engine";
import { PIPS, currentFlight, diePoint, machineAnchor, recentFlight } from "./flight";
import { figureSpots, recallInfo } from "./figures";
import { FigureMenu, RecallTag } from "./FigureMenu";
import type { FigureKind } from "../engine";
import { zoneAnchor } from "./anchors";
import { MeepleMark } from "./Meeple";
import { playerColor } from "./players";
import { tileUrl } from "./tileArt";
import { ZoneCard, besideTile, useDelayed } from "./ZoneCard";
import { meepleCursor } from "./cursors";
import type { Finale } from "./finale";

export interface Pending {
  x: number;
  y: number;
  rot: number;
}

export interface Popup {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
}

export interface BoardProps {
  state: GameState;
  /** Rotation choisie pour la tuile en main. */
  rot: number;
  pending: Pending | null;
  popups: Popup[];
  onCell: (x: number, y: number, rots: number[]) => void;
  onRotate: () => void;
  onConfirm: () => void;
  /** Poser une figure (pion, grand pion, prieur) dans une zone de la tuile posée. */
  onMeeple: (zone: number, kind: FigureKind) => void;
  /** Extension du prieur : rappeler le prieur (tuile "x,y") au lieu de poser un meeple. */
  onRecall?: (tile: string) => void;
  onPass: () => void;
  /** Extension les ornithoptères : un meeple monte dans la machine volante de la tuile posée. */
  onFly?: () => void;
  /** Après le dé : la zone de la tuile visée où le meeple atterrit. */
  onLand?: (zone: number) => void;
  /** Faux pendant le tour d'une IA : rien n'est cliquable sur le plateau. */
  interactive: boolean;
  /** Éléments posés par-dessus le plateau (piste de score). */
  children?: React.ReactNode;
  /** Bascule vers l'autre vue (2D / 3D), si elle est disponible. */
  onToggleView?: () => void;
  /** En 3D : le joueur assis devant (sa réserve de pions face à la caméra). */
  viewer?: number;
  /** En 3D : la dernière action jouée (pour voir partir un pion rendu aussitôt posé). */
  lastAction?: Action;
  /** En 3D : décompte final en cours (zones comptées une à une, pions rendus au fur et à mesure). */
  finale?: Finale | null;
  /** Scores à montrer à la place des scores réels (pendant le décompte). */
  shownScores?: number[];
}

const T = 100;

/** Cadrage qui montre tout le plateau, avec une case de marge pour les emplacements libres. */
function fitView(board: GameState["board"], w: number, h: number) {
  const tiles = Object.values(board);
  const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
  const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 2;
  const y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 2;
  const s = Math.min(1.3, Math.max(0.25, Math.min(w / ((x1 - x0) * T), h / ((y1 - y0) * T))));
  return { s, tx: w / 2 - ((x0 + x1) / 2) * T * s, ty: h / 2 - ((y0 + y1) / 2) * T * s };
}

function TileImage({ typeId, rot, x, y, opacity }: { typeId: string; rot: number; x: number; y: number; opacity?: number }) {
  return (
    <g transform={`translate(${x * T} ${y * T}) rotate(${rot * 90} ${T / 2} ${T / 2})`} opacity={opacity}>
      <image href={tileUrl(typeId)} width={T} height={T} />
    </g>
  );
}

/** Le dé de vol, vu du dessus : il roule en arrivant (`key` différente à chaque lancer). */
function Die2D({ x, y, roll }: { x: number; y: number; roll: number }) {
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <g className="die-2d">
        <rect x={-11} y={-11} width={22} height={22} rx={5} className="die-face" />
        {PIPS[roll]!.map(([px, py], i) => <circle key={i} cx={px * 11} cy={py * 11} r={2.6} className="die-pip" />)}
      </g>
    </g>
  );
}

/** Bouton rond posé sur le plateau. */
function BoardButton({ x, y, label, title, primary, onClick }: {
  x: number; y: number; label: string; title: string; primary?: boolean; onClick: () => void;
}) {
  return (
    <g
      className={`board-btn${primary ? " primary" : ""}`}
      transform={`translate(${x} ${y})`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      role="button"
      aria-label={title}
    >
      <title>{title}</title>
      <circle r={11} />
      <text y={4.5} textAnchor="middle">{label}</text>
    </g>
  );
}

export function Board({ state, rot, pending, popups, onCell, onRotate, onConfirm, onMeeple, onPass, interactive, children, onToggleView, onRecall, onFly, onLand }: BoardProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ tx: 400, ty: 300, s: 1.1 });
  const [hover, setHover] = useState<string | null>(null);
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  /** Pion posé survolé : tuile "x,y". */
  const [hoverMeeple, setHoverMeeple] = useState<string | null>(null);
  /** La bulle d'un meeple déjà posé n'apparaît qu'après un court survol. */
  const shownMeeple = useDelayed(hoverMeeple, 350);
  /** Au doigt, pas de survol : un premier toucher choisit l'emplacement (zone éclairée, bulle), un second pose. */
  const [armed, setArmed] = useState<number | null>(null);
  const lastPointer = useRef("mouse");
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null);
  /** Doigts posés sur le plateau, et le pincement en cours (deux doigts : zoomer et déplacer). */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; mx: number; my: number; view: { tx: number; ty: number; s: number } } | null>(null);
  const centered = useRef(false);
  const boardRef = useRef(state.board);
  boardRef.current = state.board;

  // C : recentrer sur tout le plateau.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "c" || e.key === "C") && !(e.target instanceof HTMLInputElement) && !e.metaKey && !e.ctrlKey) {
        setView(fitView(boardRef.current, size.w, size.h));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [size]);

  /** Zoom par bouton, centré sur le milieu du plateau. */
  const zoomBy = (f: number) => setView((v) => {
    const s = Math.min(3, Math.max(0.25, v.s * f));
    const px = size.w / 2, py = size.h / 2;
    return { s, tx: px - ((px - v.tx) * s) / v.s, ty: py - ((py - v.ty) * s) / v.s };
  });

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

  // Zoom à la molette, centré sur le pointeur (écouteur non passif pour bloquer le défilement).
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest?.(".score-track")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      setView((v) => {
        const s = Math.min(3, Math.max(0.25, v.s * Math.exp(-e.deltaY * 0.0015)));
        return { s, tx: px - ((px - v.tx) * s) / v.s, ty: py - ((py - v.ty) * s) / v.s };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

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
  const pick = (zone: number, kinds: FigureKind[]) => {
    if (lastPointer.current === "touch" && armed !== zone) { setArmed(zone); setMenu(null); return; }
    if (kinds.length === 1) onMeeple(zone, kinds[0]!);
    else setMenu(menu === zone ? null : zone);
  };
  const last = state.lastPlaced ? state.board[state.lastPlaced] : undefined;

  const cellAt = (clientX: number, clientY: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const wx = (clientX - r.left - view.tx) / view.s, wy = (clientY - r.top - view.ty) / view.s;
    return [Math.floor(wx / T), Math.floor(wy / T)] as const;
  };

  /** Écart et milieu des deux premiers doigts, dans le repère du plateau. */
  const spread = () => {
    const [a, b] = [...touches.current.values()];
    const r = wrap.current!.getBoundingClientRect();
    return { d: Math.hypot(b!.x - a!.x, b!.y - a!.y), mx: (a!.x + b!.x) / 2 - r.left, my: (a!.y + b!.y) / 2 - r.top };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    lastPointer.current = e.pointerType;
    if (e.button !== 0) return;
    setMenu(null);
    setArmed(null);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) {
      // Un deuxième doigt : on pince (et ce n'est plus un toucher sur une case).
      pinch.current = { ...spread(), view };
      drag.current = null;
      return;
    }
    if (touches.current.size === 1) drag.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = pinch.current;
    if (p && touches.current.size >= 2) {
      const now = spread();
      const s = Math.min(3, Math.max(0.25, p.view.s * (now.d / Math.max(p.d, 1))));
      // Le point du plateau sous les doigts reste sous les doigts.
      const wx = (p.mx - p.view.tx) / p.view.s, wy = (p.my - p.view.ty) / p.view.s;
      setView({ s, tx: now.mx - wx * s, ty: now.my - wy * s });
      return;
    }
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > (e.pointerType === "touch" ? 10 : 4)) d.moved = true;
      if (d.moved) setView((v) => ({ ...v, tx: d.tx + dx, ty: d.ty + dy }));
    }
    // Au doigt, pas de survol : la tuile fantôme suivrait le glissement.
    if (e.pointerType === "touch") return;
    const [x, y] = cellAt(e.clientX, e.clientY);
    const k = posKey(x, y);
    setHover(legal.has(k) ? k : null);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    if (pinch.current) {
      // Fin du pincement : le doigt qui reste continue de déplacer le plateau.
      if (touches.current.size < 2) pinch.current = null;
      const [rest] = [...touches.current.values()];
      drag.current = rest ? { x: rest.x, y: rest.y, tx: view.tx, ty: view.ty, moved: true } : null;
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const [x, y] = cellAt(e.clientX, e.clientY);
    const rots = legal.get(posKey(x, y));
    if (rots) onCell(x, y, rots);
  };

  // Tuile fantôme : posée provisoirement, ou survolée.
  let ghost: Pending | null = pending;
  if (!ghost && hover && state.tile) {
    const rots = legal.get(hover) ?? [];
    const [x, y] = hover.split(",").map(Number) as [number, number];
    ghost = { x, y, rot: rots.includes(rot) ? rot : (rots[0] ?? rot) };
  }

  const color = playerColor(state.current);
  const tiles = Object.values(state.board);

  // Bulle d'information : pion posé survolé, ou emplacement de pion survolé.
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

  return (
    <div
      ref={wrap}
      className="board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => { touches.current.delete(e.pointerId); pinch.current = null; drag.current = null; }}
      onPointerLeave={() => setHover(null)}
      onContextMenu={(e) => { e.preventDefault(); if (interactive && state.phase === "tile") onRotate(); }}
    >
      <svg width={size.w} height={size.h} role="img" aria-label="Plateau de jeu">
        <defs>
          <pattern id="grid" width={T} height={T} patternUnits="userSpaceOnUse">
            <circle cx={0} cy={0} r={1.6} className="grid-dot" />
          </pattern>
        </defs>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          <rect x={-100000} y={-100000} width={200000} height={200000} fill="url(#grid)" />

          {tiles.map((t) => <TileImage key={posKey(t.x, t.y)} typeId={t.typeId} rot={t.rot} x={t.x} y={t.y} />)}

          {last && (
            <rect className="last-tile" x={last.x * T + 1.5} y={last.y * T + 1.5} width={T - 3} height={T - 3}
              style={{ stroke: color }} />
          )}

          {state.phase === "tile" && [...legal.keys()].map((k) => {
            const [x, y] = k.split(",").map(Number) as [number, number];
            return <rect key={k} className={`spot${hover === k ? " hover" : ""}`} x={x * T + 4} y={y * T + 4} width={T - 8} height={T - 8} rx={4} />;
          })}

          {ghost && state.tile && (
            <g className="ghost">
              <TileImage typeId={state.tile} rot={ghost.rot} x={ghost.x} y={ghost.y} opacity={pending ? 1 : 0.75} />
              <rect x={ghost.x * T} y={ghost.y * T} width={T} height={T} fill="none" stroke={color} strokeWidth={pending ? 3 : 2} />
            </g>
          )}

          {info && card && info.tiles.map((k) => {
            const [x, y] = k.split(",").map(Number) as [number, number];
            return <rect key={`h${k}`} className="zone-highlight" x={x * T} y={y * T} width={T} height={T}
              style={{ stroke: playerColor(card.player), fill: playerColor(card.player) }} />;
          })}
          {/* Les morceaux exacts de la zone, tuile par tuile. */}
          {info && card && info.nodes.map(([k, z]) => {
            const t = state.board[k];
            if (!t) return null;
            const [ax, ay] = zoneAnchor(t.typeId, z, t.rot);
            return <circle key={`n${k}#${z}`} className="zone-node" cx={t.x * T + ax} cy={t.y * T + ay} r={14} style={{ fill: playerColor(card.player), stroke: playerColor(card.player) }} />;
          })}

          {tiles.filter((t) => t.meeple || t.flyers).flatMap((t) => {
            const k = posKey(t.x, t.y);
            // Plusieurs meeples dans la même zone (arrivés en machine volante) : côte à côte.
            const seen = new Map<number, number>();
            return meeplesOn(t).map((m, j) => {
              const n = seen.get(m.zone) ?? 0;
              seen.set(m.zone, n + 1);
              const [ax, ay] = zoneAnchor(t.typeId, m.zone, t.rot);
              const lying = tileType(t.typeId).zones[m.zone]?.type === "pre";
              const x = t.x * T + ax + n * 11, y = t.y * T + ay + n * 4;
              const own = j === 0 && Boolean(t.meeple);
              return (
                <g key={`m${k}/${j}`} className="placed-meeple"
                  onPointerEnter={own ? () => setHoverMeeple(k) : undefined} onPointerLeave={own ? () => setHoverMeeple(null) : undefined}>
                  <circle cx={x} cy={y} r={13} fill="transparent" />
                  <MeepleMark x={x} y={y} size={22} color={playerColor(m.player)} lying={lying} kind={figureOf(m)} />
                </g>
              );
            });
          })}

          {/* Machine volante : le meeple qui attend d'atterrir, sa route et le dé. */}
          {(() => {
            const f = recentFlight(state);
            const from = f ? state.board[f.from] : undefined;
            if (!f || !from) return null;
            const [mx, my] = machineAnchor(from.typeId, from.rot) ?? [50, 50];
            const [dx, dy] = diePoint(from);
            const [tx, ty] = f.to.split(",").map(Number) as [number, number];
            const flying = state.phase === "vol";
            return (
              <g>
                {flying && (
                  <>
                    <path className="flight-path" d={`M${from.x * T + mx} ${from.y * T + my}L${tx * T + 50} ${ty * T + 50}`} style={{ stroke: color }} />
                    <rect className="flight-target" x={tx * T + 3} y={ty * T + 3} width={T - 6} height={T - 6} rx={4} style={{ stroke: color }} />
                    <MeepleMark x={from.x * T + mx} y={from.y * T + my} size={22} color={color} />
                  </>
                )}
                <Die2D key={`d${state.flights!.length}`} x={from.x * T + dx} y={from.y * T + dy} roll={f.roll} />
              </g>
            );
          })()}

          {interactive && onFly && last && legalFly(state) && (() => {
            const [mx, my] = machineAnchor(last.typeId, last.rot) ?? [50, 50];
            const x = last.x * T + mx, y = last.y * T + my;
            return (
              <g className="meeple-spot fly-spot" style={{ cursor: meepleCursor(color) }}
                onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onFly(); }}>
                <title>Faire voler un meeple : le dé décide de la distance (1 à 3 tuiles)</title>
                <circle cx={x} cy={y} r={17} fill="transparent" />
                <circle cx={x} cy={y} r={14} className="spot-disc" style={{ stroke: color }} />
                <MeepleMark x={x - 2} y={y + 1} size={15} color={color} opacity={0.85} />
                <path d={`M${x + 3} ${y - 9}l9 -3l-3 9`} className="fly-arrow" />
              </g>
            );
          })()}

          {target && onLand && landings.map((z) => {
            const [ax, ay] = zoneAnchor(target.typeId, z, target.rot);
            // À côté des meeples déjà là, comme il s'y posera.
            const n = meeplesOn(target).filter((m) => m.zone === z).length;
            const x = target.x * T + ax + n * 11, y = target.y * T + ay + n * 4;
            const focused = focusZone === z;
            return (
              <g key={`l${z}`} className="meeple-spot" style={{ cursor: meepleCursor(color) }}
                onPointerEnter={(e) => { if (e.pointerType !== "touch") setHoverZone(z); }} onPointerLeave={() => setHoverZone(null)}
                onPointerDown={(e) => { lastPointer.current = e.pointerType; e.stopPropagation(); }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (lastPointer.current === "touch" && armed !== z) { setArmed(z); return; }
                  onLand(z);
                }}>
                <circle cx={x} cy={y} r={16} fill="transparent" />
                <circle cx={x} cy={y} r={13} className="spot-disc" style={{ stroke: color }} />
                <MeepleMark x={x} y={y} size={focused ? 22 : 15} color={color} opacity={focused ? 0.95 : 0.8} />
              </g>
            );
          })}

          {state.phase === "meeple" && last && spots.map(({ zone: z, kinds }) => {
            const kind = kinds[0]!;
            const [ax, ay] = zoneAnchor(last.typeId, z, last.rot);
            const lying = tileType(last.typeId).zones[z]!.type === "pre";
            const x = last.x * T + ax, y = last.y * T + ay;
            const focused = focusZone === z;
            return (
              <g key={`z${z}`} className={`meeple-spot${armed === z ? " armed" : ""}`} style={{ cursor: meepleCursor(color, { lying, kind }) }}
                onPointerEnter={(e) => { if (e.pointerType !== "touch") setHoverZone(z); }} onPointerLeave={() => setHoverZone(null)}
                onPointerDown={(e) => { lastPointer.current = e.pointerType; e.stopPropagation(); }}
                onClick={(e) => { e.stopPropagation(); pick(z, kinds); }}>
                <title>{kinds.length > 1 ? "Choisir la figure" : undefined}</title>
                {/* Rond plus large que le dessin, pour viser facilement, avec la silhouette du rôle. */}
                <circle cx={x} cy={y} r={16} fill="transparent" />
                <circle cx={x} cy={y} r={13} className="spot-disc" style={{ stroke: color }} />
                <MeepleMark x={x} y={y} size={focused ? 22 : 15} color={color} lying={lying} kind={kind} opacity={focused ? 0.95 : 0.8} />
                {kinds.length > 1 && (
                  <g>
                    <circle cx={x + 11} cy={y - 11} r={6.5} style={{ fill: color }} stroke="#fff" strokeWidth={1.5} />
                    <text className="spot-more" x={x + 11} y={y - 7.2} textAnchor="middle">{kinds.length}</text>
                  </g>
                )}
              </g>
            );
          })}

          {pending && state.phase === "tile" && (
            <g>
              {(legal.get(posKey(pending.x, pending.y))?.length ?? 0) > 1 && (
                <BoardButton x={pending.x * T + 30} y={(pending.y + 1) * T + 16} label="↻" title="Tourner (R)" onClick={onRotate} />
              )}
              <BoardButton x={pending.x * T + 70} y={(pending.y + 1) * T + 16} label="✓" title="Poser la tuile (Entrée)" primary onClick={onConfirm} />
            </g>
          )}

          {interactive && state.phase === "meeple" && last && (
            <BoardButton x={last.x * T + 50} y={(last.y + 1) * T + 16} label="✕" title="Ne pas poser de meeple (Entrée)" onClick={onPass} />
          )}

          {popups.map((p) => (
            <g key={p.id} className="popup" transform={`translate(${p.x} ${p.y})`}>
              <text textAnchor="middle" style={{ fill: p.color }}>{p.text}</text>
            </g>
          ))}
        </g>
      </svg>
      {interactive && onRecall && (() => {
        const r = recallInfo(state);
        const t = r ? state.board[r.tile] : undefined;
        if (!r || !t) return null;
        const [ax, ay] = zoneAnchor(t.typeId, r.zone, t.rot);
        return <RecallTag x={(t.x * T + ax) * view.s + view.tx} y={(t.y * T + ay) * view.s + view.ty} points={r.points} color={color}
          onClick={() => onRecall(r.tile)} />;
      })()}
      {menu !== null && last && (() => {
        const spot = spots.find((p) => p.zone === menu);
        if (!spot) return null;
        const [ax, ay] = zoneAnchor(last.typeId, menu, last.rot);
        return (
          <FigureMenu x={(last.x * T + ax) * view.s + view.tx} y={(last.y * T + ay) * view.s + view.ty} kinds={spot.kinds} color={color}
            onPick={(k) => { setMenu(null); onMeeple(menu, k); }} onClose={() => setMenu(null)} />
        );
      })()}
      {menu === null && info && card && (() => {
        const l = card.x * T * view.s + view.tx, t = card.y * T * view.s + view.ty;
        const { left, top } = besideTile({ l, t, r: l + T * view.s, b: t + T * view.s }, size.w, size.h);
        return <ZoneCard state={state} info={info} player={card.player} preview={card.preview} left={left} top={top} />;
      })()}

      {children}

      <div className="view-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button onClick={() => zoomBy(1.25)} title="Zoomer" aria-label="Zoomer">+</button>
        <button onClick={() => zoomBy(0.8)} title="Dézoomer" aria-label="Dézoomer">−</button>
        <button onClick={() => setView(fitView(state.board, size.w, size.h))} title="Voir tout le plateau (C)">Recentrer</button>
        {onToggleView && <button onClick={onToggleView} title="Voir le plateau en relief">3D</button>}
      </div>
    </div>
  );
}
