/** Plateau : tuiles posées, voisinage et validité d'un placement. */
import { SIDE_OFFSET, edgeKinds, facingSegment, rotateSegment, sideOf, tileType } from "./tiles";

export interface Meeple {
  player: number;
  /** Index de la zone (dans le type de tuile) où le pion est posé. */
  zone: number;
  /** C'est l'abbé (extension de l'abbé). */
  abbot?: boolean;
  /** C'est le grand pion (extension auberges et cathédrales). */
  big?: boolean;
  /** C'est le bâtisseur (extension marchands et bâtisseurs) : il ne compte pas pour la majorité. */
  builder?: boolean;
  /** C'est le cochon (extension marchands et bâtisseurs) : il reste dans son pré jusqu'à la fin. */
  pig?: boolean;
}

export interface PlacedTile {
  typeId: string;
  /** Quarts de tour dans le sens horaire (0 à 3). */
  rot: number;
  x: number;
  y: number;
  meeple?: Meeple;
  /** Meeples arrivés en machine volante (extension les ornithoptères) : il peut y en avoir plusieurs. */
  flyers?: Meeple[];
}

/** Tous les meeples d'une tuile : le sien, puis ceux arrivés en vol. */
export const meeplesOn = (t: PlacedTile): Meeple[] => [...(t.meeple ? [t.meeple] : []), ...(t.flyers ?? [])];

export type Board = Record<string, PlacedTile>;

export interface Placement {
  x: number;
  y: number;
  rot: number;
}

export const posKey = (x: number, y: number): string => `${x},${y}`;

export function neighbor(board: Board, x: number, y: number, side: number): PlacedTile | undefined {
  const [dx, dy] = SIDE_OFFSET[side] as readonly [number, number];
  return board[posKey(x + dx, y + dy)];
}

/** Index de la zone d'une tuile posée qui touche un segment (dans le repère du plateau). */
export function zoneAtSegment(tile: PlacedTile, worldSegment: number): number {
  const type = tileType(tile.typeId);
  const idx = type.zones.findIndex((z) => z.segments.some((s) => rotateSegment(s, tile.rot) === worldSegment));
  if (idx < 0) throw new Error(`Aucune zone sur le segment ${worldSegment} de ${tile.typeId}`);
  return idx;
}

/**
 * Vrai si la tuile peut être posée ici : case libre, au moins un voisin, bords concordants.
 * Une tuile de rivière doit en plus prolonger la rivière, sans tourner deux fois de suite
 * du même côté (`riverTurn` : dernier virage de la rivière, voir riverTurnOf).
 */
export function canPlace(board: Board, typeId: string, { x, y, rot }: Placement, riverTurn = 0): boolean {
  if (board[posKey(x, y)]) return false;
  const kinds = edgeKinds(tileType(typeId), rot);
  let hasNeighbor = false;
  let riverLinked = false;
  for (let side = 0; side < 4; side++) {
    const n = neighbor(board, x, y, side);
    if (!n) continue;
    hasNeighbor = true;
    const nKinds = edgeKinds(tileType(n.typeId), n.rot);
    for (let seg = side * 3; seg < side * 3 + 3; seg++) {
      if (kinds[seg] !== nKinds[facingSegment(seg)]) return false;
    }
    if (kinds[side * 3 + 1] === "A") riverLinked = true;
  }
  if (!hasNeighbor) return false;
  if (riverSides(kinds).length) {
    if (!riverLinked) return false;
    const turn = riverTurnOf(board, typeId, { x, y, rot });
    if (turn !== 0 && turn === riverTurn) return false;
  }
  return true;
}

const riverSides = (kinds: readonly string[]) => [0, 1, 2, 3].filter((s) => kinds[s * 3 + 1] === "A");

/**
 * Virage que fait la rivière en traversant cette tuile : 1 à droite, 3 à gauche, 0 tout droit
 * (ou source, ou lac).
 */
export function riverTurnOf(board: Board, typeId: string, { x, y, rot }: Placement): number {
  const sides = riverSides(edgeKinds(tileType(typeId), rot));
  if (sides.length !== 2) return 0;
  const entry = sides.find((s) => neighbor(board, x, y, s));
  if (entry === undefined) return 0;
  const exit = sides.find((s) => s !== entry) as number;
  // On entre par `entry` en allant vers le côté opposé, on sort par `exit`.
  return (exit - (entry + 2) + 8) % 4;
}

/** Cases vides voisines d'au moins une tuile posée. */
export function frontier(board: Board): Array<[number, number]> {
  const seen = new Set<string>();
  const out: Array<[number, number]> = [];
  for (const t of Object.values(board)) {
    for (const [dx, dy] of SIDE_OFFSET) {
      const x = t.x + dx, y = t.y + dy, k = posKey(x, y);
      if (!board[k] && !seen.has(k)) {
        seen.add(k);
        out.push([x, y]);
      }
    }
  }
  return out;
}

/** Tous les placements valides d'un type de tuile. */
export function legalPlacementsFor(board: Board, typeId: string, riverTurn = 0): Placement[] {
  const out: Placement[] = [];
  for (const [x, y] of frontier(board)) {
    for (let rot = 0; rot < 4; rot++) {
      if (canPlace(board, typeId, { x, y, rot }, riverTurn)) out.push({ x, y, rot });
    }
  }
  return out;
}

/** Vrai si le type de tuile peut être posé quelque part. */
export function hasPlacement(board: Board, typeId: string, riverTurn = 0): boolean {
  for (const [x, y] of frontier(board)) {
    for (let rot = 0; rot < 4; rot++) if (canPlace(board, typeId, { x, y, rot }, riverTurn)) return true;
  }
  return false;
}

/** Côtés (0 à 3) touchés par une zone d'une tuile posée. */
export function sidesOfZone(tile: PlacedTile, zone: number): number[] {
  const segs = tileType(tile.typeId).zones[zone]?.segments ?? [];
  return [...new Set(segs.map((s) => sideOf(rotateSegment(s, tile.rot))))];
}

/** Nombre de tuiles posées parmi les 8 voisines (pour les abbayes). */
export function surroundingCount(board: Board, x: number, y: number): number {
  let n = 0;
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && board[posKey(x + dx, y + dy)]) n++;
  return n;
}
