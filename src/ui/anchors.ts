/**
 * Où dessiner un pion sur chaque zone d'une tuile, en unités de tuile (0 à 100),
 * dans l'orientation de référence. Villes, routes et abbayes : calculés à partir
 * des segments de bord. Prés : lus dans fieldAnchors.json, calculé à partir du
 * dessin. Corrections à la main : anchorOverrides.json. Les deux se règlent sur la
 * page ?ancres (glisser les pions, « Enregistrer »).
 */
import { TILE_TYPES, type TileType } from "../engine";
import overrideData from "./anchorOverrides.json";
import fieldData from "./fieldAnchors.json";
import { isPainted } from "./tileArt";

export type Point = readonly [number, number];

/** Milieu de chaque segment de bord, sur le bord de la tuile. */
const SEG: Point[] = [
  [17, 0], [50, 0], [83, 0],
  [100, 17], [100, 50], [100, 83],
  [83, 100], [50, 100], [17, 100],
  [0, 83], [0, 50], [0, 17],
];
/** Direction vers l'intérieur de chaque côté. */
const INWARD: Point[] = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const C = 50;

const pull = ([x, y]: Point, f: number): Point => [C + (x - C) * f, C + (y - C) * f];
const inset = (s: number, d: number): Point => {
  const [x, y] = SEG[s] as Point, [dx, dy] = INWARD[Math.floor(s / 3)] as Point;
  return [x + dx * d, y + dy * d];
};
const avg = (pts: Point[]): Point => [
  pts.reduce((a, p) => a + p[0], 0) / pts.length,
  pts.reduce((a, p) => a + p[1], 0) / pts.length,
];
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Corrections manuelles : `id de tuile` → { index de zone: point }. */
export type Overrides = Record<string, Record<string, [number, number]>>;
export const MANUAL = overrideData as unknown as Overrides;

/**
 * Tuile de base dont une tuile avec jardin reprend les emplacements : seulement si elle n'a pas
 * sa propre illustration en image (sinon le dessin diffère et elle a ses propres emplacements).
 */
export const inheritsFrom = (t: TileType): string | undefined => (t.base && !isPainted(t.id) ? t.base : undefined);

/** Corrections d'une tuile (ou de la tuile de base dont elle hérite). */
export function manualFor(t: TileType, ov: Overrides = MANUAL): Record<string, [number, number]> {
  const base = inheritsFrom(t);
  return ov[t.id] ?? (base ? ov[base] : undefined) ?? {};
}

const FIELDS = fieldData as unknown as Record<string, Record<string, [number, number]>>;

/** Emplacements des zones autres que les prés, et la machine volante (pour que les paysans les évitent). */
export function nonFieldAnchors(t: TileType): Point[] {
  const out = computeAnchors(t).filter((_, i) => t.zones[i]?.type !== "pre");
  return t.ornithoptere ? [...out, t.ornithoptere.centre] : out;
}

function computeAnchors(t: TileType): Point[] {
  const fix = manualFor(t);
  return autoAnchors(t).map((p, i) => fix[i] ?? p);
}

/** Emplacements sans les corrections manuelles (calcul et prés de fieldAnchors.json). */
export function autoAnchors(t: TileType): Point[] {
  const out: Point[] = t.zones.map((z) => {
    if (z.type === "abbaye") return [50, 50];
    if (z.type === "jardin") return (z.centre ?? [50, 50]) as Point;
    if (z.type === "route" || z.type === "riviere") {
      const exits = z.segments.filter((s) => s % 3 === 1);
      if (exits.length === 2) {
        const [a, b] = exits as [number, number];
        if (Math.abs(a - b) === 6) return [50, 50]; // route droite
        return pull(avg([SEG[a] as Point, SEG[b] as Point]), 0.58); // virage
      }
      return inset(exits[0] as number, 24); // route qui finit au centre
    }
    if (z.type === "ville") {
      const sides = new Set(z.segments.map((s) => Math.floor(s / 3)));
      if (sides.size === 4) return [56, 56];
      return pull(avg(z.segments.map((s) => SEG[s] as Point)), sides.size === 1 ? 0.62 : 0.55);
    }
    return [0, 0]; // pré : calculé ensuite, loin des autres zones
  });
  const taken = out.filter((_, i) => t.zones[i]?.type !== "pre");
  t.zones.forEach((z, i) => {
    if (z.type !== "pre") return;
    // Pré enclos au milieu de la tuile, sans bord : à son centre.
    if (!z.segments.length) { out[i] = (z.centre ?? [50, 50]) as Point; taken.push(out[i]!); return; }
    const candidates = z.segments.map((s) => inset(s, s % 3 === 1 ? 20 : 16));
    let best = candidates[0] as Point, bestScore = -1;
    for (const c of candidates) {
      const score = Math.min(100, ...taken.map((p) => dist(p, c)));
      if (score > bestScore) [best, bestScore] = [c, score];
    }
    out[i] = best;
    taken.push(best);
  });
  // Tuile avec jardin dessinée comme sa tuile de base : les paysans restent au même endroit.
  const base = inheritsFrom(t);
  const fields = FIELDS[t.id] ?? (base ? FIELDS[base] : undefined) ?? {};
  return out.map((p, i) => fields[i] ?? p);
}

const ANCHORS = new Map([...TILE_TYPES.values()].map((t) => [t.id, computeAnchors(t)]));

/** Point d'une zone, après rotation de la tuile (quarts de tour horaires). */
export function zoneAnchor(typeId: string, zone: number, rot: number): Point {
  let [x, y] = ANCHORS.get(typeId)?.[zone] ?? [50, 50];
  for (let i = 0; i < rot; i++) [x, y] = [100 - y, x];
  return [x, y];
}
