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
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { playDraw, playTile } from "../sound";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { featureInfo, type FigureKind, figureOf, legalFly, legalLandings, legalPlacements, meeplesOn, type PlacedTile, posKey, reserveOf, tileType } from "../../engine";
import { currentFlight, DIE_ROLL, diePoint, recentFlight } from "../flight";
import { figureSpots, recallInfo } from "../figures";
import { FigureMenu, RecallTag } from "../FigureMenu";
import { zoneAnchor } from "../anchors";
import type { BoardProps, Pending } from "../Board";
import { playerColor } from "../players";
import { besideTile, useDelayed, ZoneCard } from "../ZoneCard";
import { meepleCursor } from "../cursors";
import { pendingAbbot, pendingBig, pendingFigure, pendingMeeples } from "../finale";
import { PileScene } from "./Pile3D";
import { TrackScene } from "./ScoreTrack3D";
import { axes, DIST_MAX, DIST_MIN, ELEVATION, fitView, FOV, makeCamera, MEEPLE, project, tableLayout, TH, TRACK_SCALE, type View } from "./layout";
import { TABLE, woodTexture } from "./materials";
import { CameraRig, Glide, MovingTile, Outline, PILE_LAYER, Spot, SunLight, Tile3D } from "./scene";
import { finaleId, finalePose, type Flight, FLIGHT_TIME, FLYER_DX, FLYER_DZ, flyerPoses, FlyingMeeple, type Leg, machinePose, Meeple3D, MeepleBody, meeplePose, MeepleSpot, type Pose, Reserve, reserveSlot, type Special, specialOf, SPECIALS, specialSlot, tilePose } from "./meeples";
import { Die3D, FlySpot } from "./ornithopter";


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
          // Le prieur et le grand pion rentrent à leur place, à côté de la réserve.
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
  /** Le prieur (ou le grand pion) est-il chez lui (dans la réserve, et pas en vol vers elle) ? */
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
