/**
 * Zones du plateau (routes, villes, prés, abbayes) suivies avec un union-find.
 * Un nœud = une zone d'une tuile posée, clé "x,y#zone".
 */
import { type Board, type PlacedTile, neighbor, posKey, sidesOfZone, zoneAtSegment } from "./board";
import { facingSegment, type Good, tileType, type ZoneType } from "./tiles";

export interface FeatureMeeple {
  player: number;
  /** Clé de la tuile ("x,y") où se trouve le pion. */
  tile: string;
  /** C'est le prieur (extension du prieur). */
  abbot?: boolean;
  /** C'est le grand pion : il compte pour deux (extension tavernes et collégiales). */
  big?: boolean;
  /** Le bâtisseur : ne compte pas pour la majorité. */
  builder?: boolean;
  /** Le cochon : ne compte pas pour la majorité. */
  pig?: boolean;
  /** Arrivé en machine volante : zone de la tuile où il s'est posé (voir PlacedTile.flyers). */
  flyer?: number;
}

export interface Feature {
  type: ZoneType;
  /** Tuiles distinctes de la zone. */
  tiles: string[];
  shields: number;
  /** Côtés encore ouverts (routes et villes) : 0 = zone complète. */
  open: number;
  meeples: FeatureMeeple[];
  /** Pour un pré : nœuds des villes qu'il touche (à résoudre avec find). */
  cities: string[];
  /** Zone déjà évaluée pendant la partie. */
  done: boolean;
  /** Route qui passe près d'au moins une taverne. */
  inn?: boolean;
  /** Ville qui a au moins une collégiale. */
  cathedral?: boolean;
  /** Ville : symboles de marchandise qu'elle contient. */
  goods?: Partial<Record<Good, number>>;
}

export interface Features {
  parent: Record<string, string>;
  /** Données de chaque racine. */
  data: Record<string, Feature>;
}

export const nodeKey = (x: number, y: number, zone: number): string => `${x},${y}#${zone}`;

export function find(f: Features, node: string): string {
  let root = node;
  while (f.parent[root] !== root) {
    const p = f.parent[root];
    if (p === undefined) throw new Error(`Nœud inconnu : ${node}`);
    root = p;
  }
  let cur = node;
  while (cur !== root) {
    const next = f.parent[cur] as string;
    f.parent[cur] = root;
    cur = next;
  }
  return root;
}

export function featureOf(f: Features, node: string): Feature {
  return f.data[find(f, node)] as Feature;
}

function union(f: Features, a: string, b: string): string {
  const ra = find(f, a), rb = find(f, b);
  if (ra === rb) return ra;
  const da = f.data[ra] as Feature, db = f.data[rb] as Feature;
  f.parent[rb] = ra;
  da.tiles = [...new Set([...da.tiles, ...db.tiles])];
  da.shields += db.shields;
  da.open += db.open;
  da.meeples.push(...db.meeples);
  da.cities.push(...db.cities);
  if (db.inn) da.inn = true;
  if (db.cathedral) da.cathedral = true;
  if (db.goods) {
    const g = { ...da.goods };
    for (const k in db.goods) g[k as Good] = (g[k as Good] ?? 0) + (db.goods[k as Good] ?? 0);
    da.goods = g;
  }
  delete f.data[rb];
  return ra;
}

/** Ajoute les zones d'une tuile qui vient d'être posée et les relie à leurs voisines. */
export function addTile(f: Features, board: Board, tile: PlacedTile): void {
  const type = tileType(tile.typeId);
  const key = posKey(tile.x, tile.y);
  type.zones.forEach((z, i) => {
    const node = nodeKey(tile.x, tile.y, i);
    f.parent[node] = node;
    f.data[node] = {
      type: z.type,
      tiles: [key],
      shields: z.blason ? 1 : 0,
      open: z.type === "route" || z.type === "ville" ? sidesOfZone(tile, i).length : 0,
      meeples: [],
      cities: z.type === "pre" ? (z.villes ?? []).map((r) => nodeKey(tile.x, tile.y, type.cityZoneIndex[r] as number)) : [],
      done: false,
      ...(z.auberge ? { inn: true } : {}),
      ...(z.cathedrale ? { cathedral: true } : {}),
      ...(z.marchandise ? { goods: { [z.marchandise]: 1 } } : {}),
    };
  });
  for (let side = 0; side < 4; side++) {
    const n = neighbor(board, tile.x, tile.y, side);
    if (!n) continue;
    // Une paire de zones reliée par ce côté ne ferme qu'une fois ses deux bords ouverts.
    const linked = new Set<string>();
    for (let seg = side * 3; seg < side * 3 + 3; seg++) {
      const a = nodeKey(tile.x, tile.y, zoneAtSegment(tile, seg));
      const b = nodeKey(n.x, n.y, zoneAtSegment(n, facingSegment(seg)));
      const pair = `${a}|${b}`;
      if (linked.has(pair)) continue;
      linked.add(pair);
      const root = union(f, a, b);
      const d = f.data[root] as Feature;
      if (d.type === "route" || d.type === "ville") d.open -= 2;
    }
  }
}

/** Ajoute un pion dans une zone. */
export function addMeeple(f: Features, node: string, m: FeatureMeeple): void {
  featureOf(f, node).meeples.push(m);
}

/** Le bâtisseur et le cochon accompagnent les meeples mais ne comptent pas pour la majorité. */
export const isFollower = (m: FeatureMeeple): boolean => !m.builder && !m.pig;

/** Joueurs majoritaires dans une zone (tous ceux à égalité au maximum). Le grand pion compte pour deux. */
export function majority(meeples: FeatureMeeple[]): number[] {
  const count = new Map<number, number>();
  for (const m of meeples) if (isFollower(m)) count.set(m.player, (count.get(m.player) ?? 0) + (m.big ? 2 : 1));
  const max = Math.max(0, ...count.values());
  return max === 0 ? [] : [...count.entries()].filter(([, c]) => c === max).map(([p]) => p).sort((a, b) => a - b);
}
