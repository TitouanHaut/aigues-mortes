/**
 * Déroulement d'une partie. Le moteur est pur : `apply(état, action)` renvoie
 * un nouvel état sans modifier l'ancien. Même graine + mêmes actions = même partie.
 */
import { type Board, type PlacedTile, type Placement, canPlace, hasPlacement, legalPlacementsFor, posKey, riverTurnOf, surroundingCount } from "./board";
import { type Feature, type FeatureMeeple, type Features, addMeeple, addTile, featureOf, find, majority, nodeKey } from "./features";
import { shuffle } from "./rng";
import {
  type Extension, RIVER_END_ID, RIVER_START_ID, START_TILE_ID, type ScoreKind, type ZoneType, fullDeck, innsDeck, isAbbotZone, isRiverTile, riverDeck,
  tileType, withGardens,
} from "./tiles";

export const MEEPLES_PER_PLAYER = 7;

export interface Player {
  name: string;
  score: number;
  /** Pions encore dans la réserve. */
  meeples: number;
  /** Extension de l'abbé : 1 si l'abbé est dans la réserve, 0 s'il est sur le plateau (ou sans l'extension). */
  abbots: number;
  /** Extension auberges et cathédrales : 1 si le grand pion est dans la réserve, 0 sinon. */
  bigs: number;
  breakdown: Record<ScoreKind, number>;
}

export interface ScoreEvent {
  turn: number;
  /** Joueurs qui marquent (plusieurs en cas d'égalité). */
  players: number[];
  points: number;
  kind: ScoreKind;
  /** Évaluation finale (zone incomplète ou pré). */
  final: boolean;
  /** Tuiles de la zone évaluée. */
  tiles: string[];
  /** L'abbé rappelé avant que sa zone soit terminée. */
  recall?: boolean;
}

export type Phase = "tile" | "meeple" | "end";

export interface GameState {
  seed: number;
  turn: number;
  players: Player[];
  current: number;
  phase: Phase;
  board: Board;
  features: Features;
  /** Pioche restante, dans l'ordre. */
  deck: string[];
  /** Tuile à poser (phase "tile"). */
  tile: string | null;
  /** Dernière tuile posée (phase "meeple"). */
  lastPlaced: string | null;
  /** Tuiles impossibles à poser, retirées du jeu. */
  discarded: string[];
  /** Dernier virage de la rivière (1 droite, 3 gauche, 0 aucun) : elle ne tourne pas deux fois du même côté. */
  riverTurn: number;
  log: ScoreEvent[];
}

export type Action =
  | { type: "place"; x: number; y: number; rot: number }
  /**
   * Pion dans une zone de la tuile posée ; `abbot` : c'est l'abbé (abbaye ou jardin seulement) ;
   * `big` : c'est le grand pion (il compte pour deux).
   */
  | { type: "meeple"; zone: number; abbot?: boolean; big?: boolean }
  /** Au lieu d'un pion : l'abbé quitte sa tuile ("x,y") et rapporte aussitôt ses points. */
  | { type: "recall"; tile: string }
  | { type: "pass" };

export interface NewGameOptions {
  players: string[];
  seed: number;
  /** Ordre imposé de la pioche (tests). Par défaut, pioche complète mélangée sans la tuile de départ. */
  deck?: string[];
  extensions?: Extension[];
}

export function createGame({ players, seed, deck, extensions = [] }: NewGameOptions): GameState {
  if (players.length < 2 || players.length > 6) throw new Error("Il faut entre 2 et 6 joueurs.");
  const river = extensions.includes("riviere");
  const abbot = extensions.includes("abbe");
  const inns = extensions.includes("auberges");
  const startId = river ? RIVER_START_ID : START_TILE_ID;
  const state: GameState = {
    seed,
    turn: 1,
    players: players.map((name) => ({
      name,
      score: 0,
      meeples: MEEPLES_PER_PLAYER,
      abbots: abbot ? 1 : 0,
      bigs: inns ? 1 : 0,
      breakdown: { route: 0, ville: 0, abbaye: 0, jardin: 0, pre: 0 },
    })),
    current: 0,
    phase: "tile",
    board: {},
    features: { parent: {}, data: {} },
    deck: deck ? [...deck] : river ? riverGameDeck(seed, abbot, inns) : baseDeckWithoutStart(seed, abbot, inns),
    tile: null,
    lastPlaced: null,
    discarded: [],
    riverTurn: 0,
    log: [],
  };
  const start = { typeId: startId, rot: 0, x: 0, y: 0 };
  state.board[posKey(0, 0)] = start;
  addTile(state.features, state.board, start);
  drawTile(state);
  return state;
}

/** Le jeu de base, et les tuiles des extensions qui s'y mélangent. */
function basePool(gardens: boolean, inns: boolean): string[] {
  const pool = inns ? [...fullDeck(), ...innsDeck()] : fullDeck();
  return gardens ? withGardens(pool) : pool;
}

function baseDeckWithoutStart(seed: number, gardens: boolean, inns: boolean): string[] {
  const pool = basePool(gardens, inns);
  pool.splice(pool.indexOf(START_TILE_ID), 1);
  return shuffle(pool, seed);
}

/** Rivière : ses tuiles mélangées, le lac en dernier, puis tout le jeu de base (tuile de départ comprise). */
function riverGameDeck(seed: number, gardens: boolean, inns: boolean): string[] {
  const river = gardens ? withGardens(riverDeck()) : riverDeck();
  const middle = river.filter((id) => id !== RIVER_START_ID && id !== RIVER_END_ID);
  return [...shuffle(middle, seed), RIVER_END_ID, ...shuffle(basePool(gardens, inns), seed + 1)];
}

/**
 * Remélange une pioche en gardant ce que tout le monde sait de son ordre :
 * les tuiles de rivière d'abord, le lac à la fin de la rivière, puis les autres.
 * Sert à l'IA, qui connaît le contenu de la pioche mais pas son ordre.
 */
export function reshuffleDeck(deck: readonly string[], seed: number): string[] {
  let n = 0;
  while (n < deck.length && isRiverTile(deck[n] as string)) n++;
  const river = deck.slice(0, n);
  const lake = river.at(-1) === RIVER_END_ID ? [river.pop() as string] : [];
  return [...shuffle(river, seed), ...lake, ...shuffle(deck.slice(n), seed + 1)];
}

// ---------- requêtes ----------

export function legalPlacements(state: GameState): Placement[] {
  return state.phase === "tile" && state.tile ? legalPlacementsFor(state.board, state.tile, state.riverTurn) : [];
}

/** Zones de la dernière tuile posée où le joueur courant peut poser un pion (pas l'abbé). */
export function legalMeeples(state: GameState): number[] {
  return meepleZones({ ...state, features: shareData(state.features) }, "pion");
}

/** Zones de la dernière tuile posée où le joueur courant peut poser son abbé (abbaye, jardin). */
export function legalAbbot(state: GameState): number[] {
  return meepleZones({ ...state, features: shareData(state.features) }, "abbe");
}

/** Zones de la dernière tuile posée où le joueur courant peut poser son grand pion. */
export function legalBig(state: GameState): number[] {
  return meepleZones({ ...state, features: shareData(state.features) }, "grand");
}

/** Tuile ("x,y") où se trouve l'abbé du joueur courant, s'il peut le rappeler ce tour-ci. */
export function legalRecall(state: GameState): string | null {
  if (state.phase !== "meeple") return null;
  return abbotTile(state, state.current);
}

/** Tuile où se trouve l'abbé d'un joueur. */
export function abbotTile(state: GameState, player: number): string | null {
  for (const k in state.board) {
    const m = state.board[k]!.meeple;
    if (m?.abbot && m.player === player) return k;
  }
  return null;
}

/** Le joueur courant a-t-il un choix à faire après avoir posé sa tuile ? */
export function hasFigureChoice(state: GameState): boolean {
  return legalMeeples(state).length > 0 || legalBig(state).length > 0 || legalAbbot(state).length > 0 || legalRecall(state) !== null;
}

/** Les figures d'un joueur : pion, grand pion, abbé. */
export type FigureKind = "pion" | "grand" | "abbe";

/** Comme legalMeeples / legalBig / legalAbbot, mais peut compresser les chemins de l'union-find de `state`. */
function meepleZones(state: GameState, figure: FigureKind): number[] {
  if (state.phase !== "meeple" || !state.lastPlaced) return [];
  const p = state.players[state.current] as Player;
  const abbot = figure === "abbe";
  if ((figure === "abbe" ? p.abbots : figure === "grand" ? p.bigs : p.meeples) === 0) return [];
  const tile = state.board[state.lastPlaced];
  if (!tile) return [];
  return tileType(tile.typeId).zones.flatMap((z, i) => {
    if (z.type === "riviere") return [];
    // L'abbé ne va que dans les abbayes et les jardins ; les autres pions jamais dans un jardin.
    if (abbot ? !isAbbotZone(z.type) : z.type === "jardin") return [];
    return featureOf(state.features, nodeKey(tile.x, tile.y, i)).meeples.length === 0 ? [i] : [];
  });
}

/** Les lectures ne modifient que `parent` (compression des chemins) : on copie seulement celui-là. */
const shareData = (f: Features): Features => ({ parent: { ...f.parent }, data: f.data });

/** Zone (racine + données) d'une zone de tuile posée. */
export function featureAt(state: GameState, x: number, y: number, zone: number): Feature {
  return featureOf(shareData(state.features), nodeKey(x, y, zone));
}

export interface FeatureInfo {
  type: ZoneType;
  /** Tuiles ("x,y") de la zone. */
  tiles: string[];
  /** Les morceaux de la zone, tuile par tuile : [tuile "x,y", zone de la tuile]. */
  nodes: Array<[string, number]>;
  shields: number;
  /** Route ou ville fermée, abbaye entourée. Toujours faux pour un pré. */
  complete: boolean;
  meeples: FeatureMeeple[];
  /** Joueurs qui marqueraient la zone (majorité, égalités comprises). */
  leaders: number[];
  /** Points si la zone est complétée (routes, villes, abbayes). */
  completePoints: number;
  /** Points à l'évaluation finale si rien ne change. */
  finalPoints: number;
  /** Abbaye : tuiles posées autour (sur 8). */
  around: number;
  /** Pré : villes touchées, et combien sont terminées. */
  citiesTouched: number;
  citiesDone: number;
  /** Route avec auberge, ville avec cathédrale : tout ou rien. */
  inn: boolean;
  cathedral: boolean;
}

/** Résumé d'une zone pour l'interface (taille, pions, valeur actuelle). */
export function featureInfo(state: GameState, x: number, y: number, zone: number): FeatureInfo {
  const s: GameState = { ...state, features: shareData(state.features) };
  const root = find(s.features, nodeKey(x, y, zone));
  const f = s.features.data[root] as Feature;
  const [ax, ay] = root.split("#")[0]!.split(",").map(Number) as [number, number];
  const around = isAbbotZone(f.type) ? surroundingCount(s.board, ax, ay) : 0;
  const cityRoots = new Set(f.cities.map((c) => find(s.features, c)));
  const citiesDone = [...cityRoots].filter((r) => {
    const c = s.features.data[r] as Feature;
    return c.done || c.open === 0;
  }).length;
  const nodes: Array<[string, number]> = [];
  for (const k of f.tiles) {
    const t = s.board[k];
    if (!t) continue;
    tileType(t.typeId).zones.forEach((_, z) => {
      if (find(s.features, nodeKey(t.x, t.y, z)) === root) nodes.push([k, z]);
    });
  }
  return {
    type: f.type,
    tiles: [...f.tiles],
    nodes,
    shields: f.shields,
    complete: isAbbotZone(f.type) ? around === 8 : f.type !== "pre" && f.open === 0,
    meeples: [...f.meeples],
    leaders: majority(f.meeples),
    completePoints: f.type === "pre" ? 0 : isAbbotZone(f.type) ? 9 : pointsOf(s, f, root, true),
    finalPoints: pointsOf(s, f, root, false),
    around,
    citiesTouched: cityRoots.size,
    citiesDone,
    inn: Boolean(f.inn),
    cathedral: Boolean(f.cathedral),
  };
}

// ---------- actions ----------

export function apply(prev: GameState, action: Action): GameState {
  return applyInPlace(cloneState(prev), action);
}

/** Copie profonde d'un état (bien plus rapide que structuredClone, appelée très souvent par l'IA). */
export function cloneState(s: GameState): GameState {
  const board: Board = {};
  for (const k in s.board) {
    const t = s.board[k] as PlacedTile;
    board[k] = t.meeple ? { ...t, meeple: { ...t.meeple } } : { ...t };
  }
  const data: Features["data"] = {};
  for (const k in s.features.data) {
    const f = s.features.data[k] as Feature;
    data[k] = { ...f, tiles: [...f.tiles], meeples: f.meeples.map((m) => ({ ...m })), cities: [...f.cities] };
  }
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, breakdown: { ...p.breakdown } })),
    board,
    features: { parent: { ...s.features.parent }, data },
    deck: [...s.deck],
    discarded: [...s.discarded],
    log: s.log.map((e) => ({ ...e, players: [...e.players], tiles: [...e.tiles] })),
  };
}

/**
 * Comme apply, mais modifie `state` au lieu d'en faire une copie (simulations de l'IA).
 * En cas d'action invalide, l'état n'est pas modifié.
 */
export function applyInPlace(state: GameState, action: Action): GameState {
  switch (action.type) {
    case "place": {
      if (state.phase !== "tile" || !state.tile) throw new Error("Ce n'est pas le moment de poser une tuile.");
      const p = { x: action.x, y: action.y, rot: ((action.rot % 4) + 4) % 4 };
      if (!canPlace(state.board, state.tile, p, state.riverTurn)) throw new Error("Placement invalide.");
      const turn = riverTurnOf(state.board, state.tile, p);
      if (turn) state.riverTurn = turn;
      const placed = { typeId: state.tile, ...p };
      state.board[posKey(p.x, p.y)] = placed;
      addTile(state.features, state.board, placed);
      state.lastPlaced = posKey(p.x, p.y);
      state.tile = null;
      state.phase = "meeple";
      return state;
    }
    case "meeple": {
      const figure: FigureKind = action.abbot ? "abbe" : action.big ? "grand" : "pion";
      if (action.abbot && action.big) throw new Error("Un seul meeple à la fois.");
      if (!meepleZones(state, figure).includes(action.zone)) {
        throw new Error(figure === "abbe" ? "Impossible de poser l'abbé ici." : figure === "grand" ? "Impossible de poser le grand meeple ici." : "Impossible de poser un meeple ici.");
      }
      const key = state.lastPlaced as string;
      const tile = state.board[key];
      if (!tile) throw new Error("Aucune tuile posée.");
      const extra = figure === "abbe" ? { abbot: true } : figure === "grand" ? { big: true } : {};
      tile.meeple = { player: state.current, zone: action.zone, ...extra };
      addMeeple(state.features, nodeKey(tile.x, tile.y, action.zone), { player: state.current, tile: key, ...extra });
      const p = state.players[state.current] as Player;
      if (figure === "abbe") p.abbots--;
      else if (figure === "grand") p.bigs--;
      else p.meeples--;
      endTurn(state);
      return state;
    }
    case "recall": {
      if (state.phase !== "meeple" || abbotTile(state, state.current) !== action.tile) throw new Error("Impossible de rappeler l'abbé.");
      const tile = state.board[action.tile] as PlacedTile;
      const root = find(state.features, nodeKey(tile.x, tile.y, tile.meeple!.zone));
      const f = state.features.data[root] as Feature;
      // Ses points comme en fin de partie : 1 pour sa tuile, 1 par tuile autour.
      const points = pointsOf(state, f, root, false);
      const p = state.players[state.current] as Player;
      p.score += points;
      p.breakdown[f.type as ScoreKind] += points;
      state.log.push({ turn: state.turn, players: [state.current], points, kind: f.type as ScoreKind, final: false, tiles: [...f.tiles], recall: true });
      p.abbots++;
      delete tile.meeple;
      f.meeples = [];
      f.done = true;
      endTurn(state);
      return state;
    }
    case "pass": {
      if (state.phase !== "meeple") throw new Error("Ce n'est pas le moment de passer.");
      endTurn(state);
      return state;
    }
  }
}

// ---------- score ----------

/** Points d'une zone, complète (pendant la partie) ou non (évaluation finale). */
function pointsOf(state: GameState, f: Feature, root: string, complete: boolean): number {
  switch (f.type) {
    case "riviere":
      return 0;
    case "route":
      // Auberge : 2 par tuile une fois la route terminée, rien si elle ne l'est pas.
      if (f.inn) return complete ? 2 * f.tiles.length : 0;
      return f.tiles.length;
    case "ville":
      // Cathédrale : 3 par tuile et par blason une fois la ville terminée, rien sinon.
      if (f.cathedral) return complete ? 3 * (f.tiles.length + f.shields) : 0;
      return complete ? 2 * (f.tiles.length + f.shields) : f.tiles.length + f.shields;
    case "abbaye":
    case "jardin": {
      const [x, y] = root.split("#")[0]!.split(",").map(Number) as [number, number];
      return 1 + surroundingCount(state.board, x, y);
    }
    case "pre": {
      const done = new Set<string>();
      for (const c of f.cities) {
        const r = find(state.features, c);
        const city = state.features.data[r] as Feature;
        if (city.done || city.open === 0) done.add(r);
      }
      return 3 * done.size;
    }
  }
}

function score(state: GameState, root: string, final: boolean): void {
  const f = state.features.data[root] as Feature;
  const winners = majority(f.meeples);
  const points = pointsOf(state, f, root, !final);
  if (winners.length && points > 0) {
    for (const p of winners) {
      const pl = state.players[p] as Player;
      pl.score += points;
      pl.breakdown[f.type as ScoreKind] += points;
    }
    state.log.push({ turn: state.turn, players: winners, points, kind: f.type as ScoreKind, final, tiles: [...f.tiles] });
  }
  // Les pions reviennent dans la réserve.
  for (const m of f.meeples) {
    const pl = state.players[m.player] as Player;
    if (m.abbot) pl.abbots++;
    else if (m.big) pl.bigs++;
    else pl.meeples++;
    const t = state.board[m.tile];
    if (t) delete t.meeple;
  }
  f.meeples = [];
  f.done = true;
}

/** Évalue les zones complétées par la dernière tuile posée. */
function scoreCompleted(state: GameState): void {
  const tile = state.board[state.lastPlaced as string];
  if (!tile) return;
  const roots = new Set<string>();
  tileType(tile.typeId).zones.forEach((z, i) => {
    if (z.type !== "route" && z.type !== "ville") return;
    const r = find(state.features, nodeKey(tile.x, tile.y, i));
    const f = state.features.data[r] as Feature;
    if (f.open === 0 && !f.done) roots.add(r);
  });
  // Abbayes et jardins : la tuile posée et ses 8 voisines.
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const t = state.board[posKey(tile.x + dx, tile.y + dy)];
      if (!t) continue;
      tileType(t.typeId).zones.forEach((z, i) => {
        if (!isAbbotZone(z.type)) return;
        const r = find(state.features, nodeKey(t.x, t.y, i));
        if (!(state.features.data[r] as Feature).done && surroundingCount(state.board, t.x, t.y) === 8) roots.add(r);
      });
    }
  for (const r of roots) score(state, r, false);
}

function finalScoring(state: GameState): void {
  for (const r of Object.keys(state.features.data)) {
    const f = state.features.data[r] as Feature;
    if (!f.done && f.meeples.length) score(state, r, true);
  }
}

function endTurn(state: GameState): void {
  scoreCompleted(state);
  state.lastPlaced = null;
  state.current = (state.current + 1) % state.players.length;
  state.turn++;
  drawTile(state);
}

/** Pioche la prochaine tuile posable ; les tuiles impossibles à poser sont écartées. */
function drawTile(state: GameState): void {
  while (state.deck.length) {
    const next = state.deck.shift() as string;
    if (hasPlacement(state.board, next, state.riverTurn)) {
      state.tile = next;
      state.phase = "tile";
      return;
    }
    state.discarded.push(next);
  }
  state.tile = null;
  state.phase = "end";
  finalScoring(state);
}

/** Classement final : index des joueurs du meilleur au moins bon score. */
export function ranking(state: GameState): number[] {
  return state.players.map((_, i) => i).sort((a, b) => (state.players[b] as Player).score - (state.players[a] as Player).score);
}
