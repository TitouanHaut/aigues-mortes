/**
 * Déroulement d'une partie. Le moteur est pur : `apply(état, action)` renvoie
 * un nouvel état sans modifier l'ancien. Même graine + mêmes actions = même partie.
 */
import { type Board, type PlacedTile, type Placement, canPlace, hasPlacement, legalPlacementsFor, posKey, riverTurnOf, surroundingCount } from "./board";
import { type Feature, type FeatureMeeple, type Features, addMeeple, addTile, featureOf, find, isFollower, majority, nodeKey } from "./features";
import { createRng, shuffle } from "./rng";
import {
  FLIGHT_DIE, type Extension, GOODS, flightDirection, flyersDeck, type Good, RIVER_END_ID, RIVER_START_ID, START_TILE_ID, type ScoreKind, type ZoneType, fullDeck, innsDeck, isAbbotZone, isRiverTile,
  riverDeck, tileType, tradersDeck, withGardens,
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
  /** Extension marchands et bâtisseurs : 1 si le bâtisseur est dans la réserve, 0 sinon. */
  builders: number;
  /** Extension marchands et bâtisseurs : 1 si le cochon est dans la réserve, 0 sinon. */
  pigs: number;
  /** Jetons de marchandise gagnés en terminant des villes. */
  goods: Record<Good, number>;
  breakdown: Record<ScoreKind, number>;
}

/** Jetons de marchandise gagnés par le joueur qui a terminé une ville. */
export interface TradeEvent {
  turn: number;
  player: number;
  goods: Partial<Record<Good, number>>;
  /** Tuiles de la ville terminée. */
  tiles: string[];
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
  /** Prime de marchandise de fin de partie : la sorte de jetons. */
  good?: Good;
}

/** Un vol en machine volante (extension les ornithoptères). */
export interface FlightEvent {
  turn: number;
  player: number;
  /** Tuile de départ ("x,y"). */
  from: string;
  /** Résultat du dé (1 à 3). */
  roll: number;
  /** Case visée ("x,y"), qu'il y ait une tuile ou non. */
  to: string;
  /** Zone où le meeple s'est posé ; null s'il est retourné dans la réserve ; absent tant qu'il n'a pas atterri. */
  landed?: number | null;
}

/** "vol" : le dé est lancé, le joueur choisit où son meeple atterrit. */
export type Phase = "tile" | "meeple" | "vol" | "end";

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
  /** Jetons de marchandise distribués (extension marchands et bâtisseurs). */
  trades?: TradeEvent[];
  /** Ce tour est le tour en plus donné par le bâtisseur (pas de troisième tuile). */
  bonus?: boolean;
  /** La tuile posée ce tour prolonge une route ou une ville où se trouve le bâtisseur du joueur. */
  builderTrigger?: boolean;
  /** Vols en machine volante, du premier au dernier (extension les ornithoptères). */
  flights?: FlightEvent[];
}

export type Action =
  | { type: "place"; x: number; y: number; rot: number }
  /**
   * Pion dans une zone de la tuile posée ; `abbot` : c'est l'abbé (abbaye ou jardin seulement) ;
   * `big` : c'est le grand pion (il compte pour deux) ; `builder` : le bâtisseur ; `pig` : le cochon.
   */
  | { type: "meeple"; zone: number; abbot?: boolean; big?: boolean; builder?: boolean; pig?: boolean }
  /** Au lieu d'un pion : l'abbé quitte sa tuile ("x,y") et rapporte aussitôt ses points. */
  | { type: "recall"; tile: string }
  /** Au lieu d'un pion : un meeple monte dans la machine volante de la tuile posée, le dé décide de la distance. */
  | { type: "fly" }
  /** Après le dé : zone de la tuile visée où le meeple atterrit. */
  | { type: "land"; zone: number }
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
  const traders = extensions.includes("marchands");
  const flyers = extensions.includes("ornithopteres");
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
      builders: traders ? 1 : 0,
      pigs: traders ? 1 : 0,
      goods: { vin: 0, ble: 0, tissu: 0 },
      breakdown: { route: 0, ville: 0, abbaye: 0, jardin: 0, pre: 0, marchandise: 0 },
    })),
    current: 0,
    phase: "tile",
    board: {},
    features: { parent: {}, data: {} },
    deck: deck ? [...deck] : river ? riverGameDeck(seed, abbot, inns, traders, flyers) : baseDeckWithoutStart(seed, abbot, inns, traders, flyers),
    tile: null,
    lastPlaced: null,
    discarded: [],
    riverTurn: 0,
    log: [],
    ...(traders ? { trades: [] } : {}),
    ...(flyers ? { flights: [] } : {}),
  };
  const start = { typeId: startId, rot: 0, x: 0, y: 0 };
  state.board[posKey(0, 0)] = start;
  addTile(state.features, state.board, start);
  drawTile(state);
  return state;
}

/** Le jeu de base, et les tuiles des extensions qui s'y mélangent. */
function basePool(gardens: boolean, inns: boolean, traders: boolean, flyers: boolean): string[] {
  const pool = [...fullDeck(), ...(inns ? innsDeck() : []), ...(traders ? tradersDeck() : []), ...(flyers ? flyersDeck() : [])];
  return gardens ? withGardens(pool) : pool;
}

function baseDeckWithoutStart(seed: number, gardens: boolean, inns: boolean, traders: boolean, flyers: boolean): string[] {
  const pool = basePool(gardens, inns, traders, flyers);
  pool.splice(pool.indexOf(START_TILE_ID), 1);
  return shuffle(pool, seed);
}

/** Rivière : ses tuiles mélangées, le lac en dernier, puis tout le jeu de base (tuile de départ comprise). */
function riverGameDeck(seed: number, gardens: boolean, inns: boolean, traders: boolean, flyers: boolean): string[] {
  const river = gardens ? withGardens(riverDeck()) : riverDeck();
  const middle = river.filter((id) => id !== RIVER_START_ID && id !== RIVER_END_ID);
  return [...shuffle(middle, seed), RIVER_END_ID, ...shuffle(basePool(gardens, inns, traders, flyers), seed + 1)];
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

/** Zones de la dernière tuile posée où le joueur courant peut poser son bâtisseur (route ou ville où il a déjà un meeple). */
export function legalBuilder(state: GameState): number[] {
  return meepleZones({ ...state, features: shareData(state.features) }, "batisseur");
}

/** Zones de la dernière tuile posée où le joueur courant peut poser son cochon (pré où il a déjà un paysan). */
export function legalPig(state: GameState): number[] {
  return meepleZones({ ...state, features: shareData(state.features) }, "cochon");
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
  return legalMeeples(state).length > 0 || legalBig(state).length > 0 || legalAbbot(state).length > 0 || legalRecall(state) !== null
    || legalBuilder(state).length > 0 || legalPig(state).length > 0 || legalFly(state);
}

// ---------- machine volante ----------

/** Le joueur courant peut-il envoyer un meeple en machine volante (tuile posée avec machine, meeple en réserve) ? */
export function legalFly(state: GameState): boolean {
  if (state.phase !== "meeple" || !state.flights || !state.lastPlaced) return false;
  const tile = state.board[state.lastPlaced];
  return Boolean(tile && tileType(tile.typeId).ornithoptere) && (state.players[state.current] as Player).meeples > 0;
}

/** Case ("x,y") visée par la machine volante de la tuile posée, pour un résultat du dé. */
export function flightTarget(state: GameState, roll: number): string | null {
  const tile = state.lastPlaced ? state.board[state.lastPlaced] : undefined;
  const dir = tile && flightDirection(tileType(tile.typeId), tile.rot);
  return tile && dir ? posKey(tile.x + dir[0] * roll, tile.y + dir[1] * roll) : null;
}

/**
 * Zones d'une tuile où un meeple peut atterrir : route, ville ou abbaye pas encore terminée,
 * même déjà occupée. Jamais un pré (ni un jardin, ni la rivière).
 */
export function landingZones(state: GameState, key: string): number[] {
  const tile = state.board[key];
  if (!tile) return [];
  const features = shareData(state.features);
  return tileType(tile.typeId).zones.flatMap((z, i) => {
    if (z.type !== "route" && z.type !== "ville" && z.type !== "abbaye") return [];
    const f = featureOf(features, nodeKey(tile.x, tile.y, i));
    if (f.done) return [];
    if (z.type === "abbaye") return surroundingCount(state.board, tile.x, tile.y) < 8 ? [i] : [];
    return f.open > 0 ? [i] : [];
  });
}

/** Zones où le meeple en vol peut atterrir (phase "vol"). */
export function legalLandings(state: GameState): number[] {
  const f = state.flights?.at(-1);
  return state.phase === "vol" && f ? landingZones(state, f.to) : [];
}

/** Le dé de vol, tiré de la graine et du tour : le même pour tous les joueurs d'une partie en ligne. */
export function flightRoll(state: GameState): number {
  const r = createRng((state.seed ^ Math.imul(state.turn, 0x9e3779b1)) >>> 0 ^ 0x51ed)();
  return FLIGHT_DIE[Math.floor(r * FLIGHT_DIE.length)] as number;
}

/**
 * Fait voler un meeple avec un résultat de dé imposé (l'IA s'en sert pour peser chaque résultat ;
 * une partie passe par l'action "fly", qui lance le vrai dé).
 */
export function flyInPlace(state: GameState, roll: number): GameState {
  if (!legalFly(state)) throw new Error("Pas de machine volante à prendre.");
  const to = flightTarget(state, roll) as string;
  const event: FlightEvent = { turn: state.turn, player: state.current, from: state.lastPlaced as string, roll, to };
  state.flights!.push(event);
  if (landingZones(state, to).length) {
    state.phase = "vol";
  } else {
    // Rien où se poser : le meeple retourne dans la réserve, le tour s'arrête là.
    event.landed = null;
    endTurn(state);
  }
  return state;
}

/** Les figures d'un joueur : pion, grand pion, abbé, bâtisseur, cochon. */
export type FigureKind = "pion" | "grand" | "abbe" | "batisseur" | "cochon";

/** Nombre de figures d'une sorte dans la réserve d'un joueur. */
export function reserveOf(p: Player, figure: FigureKind): number {
  switch (figure) {
    case "abbe": return p.abbots;
    case "grand": return p.bigs;
    case "batisseur": return p.builders ?? 0;
    case "cochon": return p.pigs ?? 0;
    default: return p.meeples;
  }
}

/** Sorte d'une figure posée (ou d'une action de pose). */
export const figureOf = (m: { abbot?: boolean; big?: boolean; builder?: boolean; pig?: boolean }): FigureKind =>
  m.abbot ? "abbe" : m.big ? "grand" : m.builder ? "batisseur" : m.pig ? "cochon" : "pion";

const FIGURE_NAME: Record<FigureKind, string> = { pion: "un meeple", grand: "le grand meeple", abbe: "l'abbé", batisseur: "le bâtisseur", cochon: "le cochon" };

const FIGURE_FLAG: Record<FigureKind, object> = { pion: {}, grand: { big: true }, abbe: { abbot: true }, batisseur: { builder: true }, cochon: { pig: true } };

/** Comme legalMeeples / legalBig / legalAbbot, mais peut compresser les chemins de l'union-find de `state`. */
function meepleZones(state: GameState, figure: FigureKind): number[] {
  if (state.phase !== "meeple" || !state.lastPlaced) return [];
  const p = state.players[state.current] as Player;
  const abbot = figure === "abbe";
  if (reserveOf(p, figure) === 0) return [];
  const tile = state.board[state.lastPlaced];
  if (!tile) return [];
  return tileType(tile.typeId).zones.flatMap((z, i) => {
    if (z.type === "riviere") return [];
    // Bâtisseur (route, ville) et cochon (pré) : seulement là où le joueur a déjà un meeple.
    if (figure === "batisseur" || figure === "cochon") {
      if (figure === "batisseur" ? z.type !== "route" && z.type !== "ville" : z.type !== "pre") return [];
      const f = featureOf(state.features, nodeKey(tile.x, tile.y, i));
      return f.meeples.some((m) => m.player === state.current && isFollower(m)) ? [i] : [];
    }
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
  /** Ville : ses symboles de marchandise. */
  goods: Partial<Record<Good, number>>;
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
    goods: { ...f.goods },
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
    if (t.flyers) board[k]!.flyers = t.flyers.map((m) => ({ ...m }));
  }
  const data: Features["data"] = {};
  for (const k in s.features.data) {
    const f = s.features.data[k] as Feature;
    data[k] = { ...f, tiles: [...f.tiles], meeples: f.meeples.map((m) => ({ ...m })), cities: [...f.cities] };
  }
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, goods: { ...p.goods }, breakdown: { ...p.breakdown } })),
    board,
    features: { parent: { ...s.features.parent }, data },
    deck: [...s.deck],
    discarded: [...s.discarded],
    log: s.log.map((e) => ({ ...e, players: [...e.players], tiles: [...e.tiles] })),
    ...(s.trades ? { trades: s.trades.map((t) => ({ ...t, goods: { ...t.goods }, tiles: [...t.tiles] })) } : {}),
    ...(s.flights ? { flights: s.flights.map((f) => ({ ...f })) } : {}),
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
      // Bâtisseur : la tuile prolonge une de ses routes ou villes, le joueur rejouera (une fois).
      if (!state.bonus) {
        state.builderTrigger = tileType(placed.typeId).zones.some((z, i) => (z.type === "route" || z.type === "ville")
          && featureOf(state.features, nodeKey(p.x, p.y, i)).meeples.some((m) => m.builder && m.player === state.current));
      }
      state.lastPlaced = posKey(p.x, p.y);
      state.tile = null;
      state.phase = "meeple";
      return state;
    }
    case "meeple": {
      const figure = figureOf(action);
      if ([action.abbot, action.big, action.builder, action.pig].filter(Boolean).length > 1) throw new Error("Un seul meeple à la fois.");
      if (!meepleZones(state, figure).includes(action.zone)) {
        throw new Error(`Impossible de poser ${FIGURE_NAME[figure]} ici.`);
      }
      const key = state.lastPlaced as string;
      const tile = state.board[key];
      if (!tile) throw new Error("Aucune tuile posée.");
      const extra = FIGURE_FLAG[figure];
      tile.meeple = { player: state.current, zone: action.zone, ...extra };
      addMeeple(state.features, nodeKey(tile.x, tile.y, action.zone), { player: state.current, tile: key, ...extra });
      const p = state.players[state.current] as Player;
      if (figure === "abbe") p.abbots--;
      else if (figure === "grand") p.bigs--;
      else if (figure === "batisseur") p.builders--;
      else if (figure === "cochon") p.pigs--;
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
      // Un meeple arrivé en machine volante reste dans l'abbaye, qui pourra encore être terminée.
      f.meeples = f.meeples.filter((m) => !m.abbot);
      if (!f.meeples.length) f.done = true;
      endTurn(state);
      return state;
    }
    case "fly":
      return flyInPlace(state, flightRoll(state));
    case "land": {
      const event = state.flights?.at(-1);
      if (!event || !legalLandings(state).includes(action.zone)) throw new Error("Impossible d'atterrir ici.");
      const tile = state.board[event.to] as PlacedTile;
      (tile.flyers ??= []).push({ player: state.current, zone: action.zone });
      addMeeple(state.features, nodeKey(tile.x, tile.y, action.zone), { player: state.current, tile: event.to, flyer: action.zone });
      (state.players[state.current] as Player).meeples--;
      event.landed = action.zone;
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
  // Cochon : 4 points par ville terminée au lieu de 3 pour le joueur majoritaire qui a son cochon dans le pré.
  const pigBonus = f.type === "pre" ? points / 3 : 0;
  const withPig = winners.filter((p) => f.meeples.some((m) => m.pig && m.player === p));
  const groups: Array<[number[], number]> = [[winners.filter((p) => !withPig.includes(p)), points], [withPig, points + pigBonus]];
  for (const [players, pts] of groups) {
    if (!players.length || pts <= 0) continue;
    for (const p of players) {
      const pl = state.players[p] as Player;
      pl.score += pts;
      pl.breakdown[f.type as ScoreKind] += pts;
    }
    state.log.push({ turn: state.turn, players, points: pts, kind: f.type as ScoreKind, final, tiles: [...f.tiles] });
  }
  // Les pions reviennent dans la réserve.
  for (const m of f.meeples) {
    const pl = state.players[m.player] as Player;
    if (m.abbot) pl.abbots++;
    else if (m.big) pl.bigs++;
    else if (m.builder) pl.builders++;
    else if (m.pig) pl.pigs++;
    else pl.meeples++;
    const t = state.board[m.tile];
    if (!t) continue;
    if (m.flyer !== undefined) {
      const i = t.flyers?.findIndex((f) => f.player === m.player && f.zone === m.flyer) ?? -1;
      if (i >= 0) t.flyers!.splice(i, 1);
      if (!t.flyers?.length) delete t.flyers;
    } else delete t.meeple;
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
  for (const r of roots) {
    const f = state.features.data[r] as Feature;
    // Marchandises : celui qui termine la ville prend un jeton par symbole, qu'il y ait des chevaliers ou non.
    if (f.type === "ville" && f.goods && state.trades) {
      const p = state.players[state.current] as Player;
      for (const g of GOODS) p.goods[g] += f.goods[g] ?? 0;
      state.trades.push({ turn: state.turn, player: state.current, goods: { ...f.goods }, tiles: [...f.tiles] });
    }
    score(state, r, false);
  }
}

function finalScoring(state: GameState): void {
  for (const r of Object.keys(state.features.data)) {
    const f = state.features.data[r] as Feature;
    if (!f.done && f.meeples.length) score(state, r, true);
  }
  // Marchandises : 10 points pour chaque sorte au(x) joueur(s) qui en ont le plus.
  if (!state.trades) return;
  for (const g of GOODS) {
    const max = Math.max(0, ...state.players.map((p) => p.goods[g]));
    if (max === 0) continue;
    const players = state.players.flatMap((p, i) => (p.goods[g] === max ? [i] : []));
    for (const i of players) {
      const p = state.players[i] as Player;
      p.score += 10;
      p.breakdown.marchandise += 10;
    }
    state.log.push({ turn: state.turn, players, points: 10, kind: "marchandise", final: true, tiles: [], good: g });
  }
}

function endTurn(state: GameState): void {
  scoreCompleted(state);
  state.lastPlaced = null;
  // Bâtisseur : le joueur rejoue un tour complet, mais pas un troisième d'affilée.
  if (state.builderTrigger && !state.bonus) {
    state.bonus = true;
  } else {
    if (state.bonus) state.bonus = false;
    state.current = (state.current + 1) % state.players.length;
  }
  if (state.builderTrigger) state.builderTrigger = false;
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
