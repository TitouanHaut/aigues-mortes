/**
 * Types de tuiles, lus depuis design/tiles/base/tuiles.json (source unique,
 * produite par design/tiles/generateur.py).
 *
 * Segments de bord, 3 par côté, en sens horaire :
 *   N : 0 gauche, 1 centre, 2 droite      E : 3 haut, 4 centre, 5 bas
 *   S : 6 droite, 7 centre, 8 gauche      O : 9 bas, 10 centre, 11 haut
 */
import data from "../../design/tiles/base/tuiles.json";
import riverData from "../../design/tiles/riviere/tuiles.json";
import gardenData from "../../design/tiles/abbe/tuiles.json";
import innData from "../../design/tiles/auberges/tuiles.json";
import tradersData from "../../design/tiles/marchands/tuiles.json";
import flyersData from "../../design/tiles/ornithopteres/tuiles.json";

export type ZoneType = "ville" | "route" | "pre" | "abbaye" | "jardin" | "riviere";
/** Ce qui rapporte des points : les zones (sauf la rivière) et, en fin de partie, les marchandises. */
export type ScoreKind = Exclude<ZoneType, "riviere"> | "marchandise";
/** Marchandises (extension marchands et bâtisseurs). */
export type Good = "vin" | "ble" | "tissu";
export const GOODS: readonly Good[] = ["vin", "ble", "tissu"];
/** Nature d'un segment de bord : ville, route, pré, eau. */
export type EdgeKind = "V" | "R" | "P" | "A";

export interface Zone {
  type: ZoneType;
  /** Segments de bord touchés, dans l'orientation de référence. */
  segments: number[];
  blason?: boolean;
  /** Pour un pré : rangs (parmi les zones de type ville de la tuile) des villes qu'il touche. */
  villes?: number[];
  /** Pour un jardin (ou un pré qui ne touche aucun bord) : son centre, en unités de tuile (0 à 100). */
  centre?: [number, number];
  /** Route qui passe près d'une auberge (extension auberges et cathédrales). */
  auberge?: boolean;
  /** Ville avec une cathédrale (extension auberges et cathédrales). */
  cathedrale?: boolean;
  /** Ville avec un symbole de marchandise (extension marchands et bâtisseurs). */
  marchandise?: Good;
}

export interface TileType {
  id: string;
  nom: string;
  exemplaires: number;
  blason: boolean;
  zones: Zone[];
  /** Index, dans `zones`, de chaque ville (pour résoudre `Zone.villes`). */
  cityZoneIndex: number[];
  /** Tuile avec jardin : le type du jeu de base qu'elle remplace. */
  base?: string;
  /** Machine volante (extension les ornithoptères). */
  ornithoptere?: Ornithopter;
}

/** Machine volante : son centre (unités de tuile, 0 à 100) et la direction du vol (dx, dy), orientation de référence. */
export interface Ornithopter {
  centre: [number, number];
  direction: [number, number];
}

export const START_TILE_ID = "ville-route-droite_VRPR";

/** Extension « la rivière » : la source remplace la tuile de départ, le lac termine la rivière. */
export const RIVER_START_ID = "riviere-source_RRAP";
export const RIVER_END_ID = "riviere-lac_APPP";

/** Extensions : la rivière ; l'abbé et ses jardins ; auberges et cathédrales ; marchands et bâtisseurs ; les ornithoptères. */
export type Extension = "riviere" | "abbe" | "auberges" | "marchands" | "ornithopteres";

interface RawTile {
  id: string;
  nom: string;
  exemplaires: number;
  blason: boolean;
  zones: Zone[];
  base?: string;
  ornithoptere?: Ornithopter;
}

export const TILE_TYPES: ReadonlyMap<string, TileType> = new Map(
  [...(data.tuiles as RawTile[]), ...(riverData.tuiles as RawTile[]), ...(innData.tuiles as RawTile[]), ...(tradersData.tuiles as RawTile[]), ...(flyersData.tuiles as unknown as RawTile[]), ...(gardenData.tuiles as RawTile[])].map((t) => {
    const cityZoneIndex = t.zones.flatMap((z, i) => (z.type === "ville" ? [i] : []));
    return [t.id, { id: t.id, nom: t.nom, exemplaires: t.exemplaires, blason: t.blason, zones: t.zones, cityZoneIndex, base: t.base, ornithoptere: t.ornithoptere }];
  }),
);

export function tileType(id: string): TileType {
  const t = TILE_TYPES.get(id);
  if (!t) throw new Error(`Type de tuile inconnu : ${id}`);
  return t;
}

/** Côté (0 N, 1 E, 2 S, 3 O) d'un segment. */
export const sideOf = (segment: number): number => Math.floor(segment / 3);

/** Segment après rotation de `rot` quarts de tour dans le sens horaire. */
export const rotateSegment = (segment: number, rot: number): number => (segment + 3 * rot) % 12;

/** Segment de la tuile voisine qui touche ce segment. */
export function facingSegment(segment: number): number {
  const side = sideOf(segment);
  return side === 0 || side === 2 ? 8 - segment : 14 - segment;
}

/** Décalage (dx, dy) vers la tuile voisine d'un côté. y augmente vers le sud. */
export const SIDE_OFFSET: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const KIND: Record<Exclude<ZoneType, "abbaye" | "jardin">, EdgeKind> = { ville: "V", route: "R", pre: "P", riviere: "A" };

/** Nature de chacun des 12 segments d'une tuile posée avec une rotation donnée. */
const kindsCache = new Map<string, EdgeKind[]>();

export function edgeKinds(type: TileType, rot: number): readonly EdgeKind[] {
  const key = `${type.id}/${rot}`;
  const cached = kindsCache.get(key);
  if (cached) return cached;
  const kinds: EdgeKind[] = new Array(12).fill("P");
  for (const z of type.zones) {
    if (z.type === "abbaye" || z.type === "jardin") continue;
    for (const s of z.segments) kinds[rotateSegment(s, rot)] = KIND[z.type];
  }
  kindsCache.set(key, kinds);
  return kinds;
}

const BASE_IDS = new Set((data.tuiles as RawTile[]).map((t) => t.id));
const RIVER_IDS = new Set((riverData.tuiles as RawTile[]).map((t) => t.id));
const INN_IDS = new Set((innData.tuiles as RawTile[]).map((t) => t.id));
const TRADER_IDS = new Set((tradersData.tuiles as RawTile[]).map((t) => t.id));
const FLYER_IDS = new Set((flyersData.tuiles as unknown as RawTile[]).map((t) => t.id));

const copies = (ids: Set<string>) =>
  [...TILE_TYPES.values()].filter((t) => ids.has(t.id)).flatMap((t) => new Array<string>(t.exemplaires).fill(t.id));

/** Pioche complète du jeu de base : chaque type répété selon son nombre d'exemplaires. */
export function fullDeck(): string[] {
  return copies(BASE_IDS);
}

/** Les 18 tuiles de l'extension auberges et cathédrales. */
export function innsDeck(): string[] {
  return copies(INN_IDS);
}

/** Les tuiles de l'extension marchands et bâtisseurs. */
export function tradersDeck(): string[] {
  return copies(TRADER_IDS);
}

/** Les 8 tuiles de l'extension les ornithoptères. */
export function flyersDeck(): string[] {
  return copies(FLYER_IDS);
}

/** Direction du vol (dx, dy) de la machine volante d'une tuile posée avec une rotation donnée ; y vers le sud. */
export function flightDirection(type: TileType, rot: number): [number, number] | null {
  if (!type.ornithoptere) return null;
  let [dx, dy] = type.ornithoptere.direction;
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) [dx, dy] = [-dy, dx];
  return [dx, dy];
}

/** Les faces du dé de vol. */
export const FLIGHT_DIE: readonly number[] = [1, 1, 2, 2, 3, 3];

/** Les tuiles de l'extension rivière (source et lac compris). */
export function riverDeck(): string[] {
  return copies(RIVER_IDS);
}

/** Tuile de rivière (avec ou sans jardin). */
export const isRiverTile = (id: string): boolean => RIVER_IDS.has(id) || RIVER_IDS.has(TILE_TYPES.get(id)?.base ?? "");

const GARDEN_TILES = (gardenData.tuiles as RawTile[]);

/**
 * Extension de l'abbé : certains exemplaires du jeu de base sont remplacés par la même tuile
 * avec un jardin (même nombre de tuiles en tout).
 */
export function withGardens(pool: readonly string[]): string[] {
  const out = [...pool];
  for (const g of GARDEN_TILES) {
    for (let i = 0; i < g.exemplaires; i++) {
      const at = out.indexOf(g.base as string);
      if (at >= 0) out[at] = g.id;
    }
  }
  return out;
}

/** Zones où seul l'abbé peut aller (jardins), ou où il peut aller (abbayes et jardins). */
export const isAbbotZone = (type: ZoneType): boolean => type === "abbaye" || type === "jardin";
