/**
 * Calcule l'emplacement des paysans à partir du dessin des tuiles (dans le navigateur).
 * Chaque tuile est dessinée sur un canvas de 100 × 100 ; l'herbe (pixels à dominante
 * verte) est découpée en régions, chaque pré récupère les régions qui touchent ses
 * segments de bord, et le paysan va au point du pré le plus éloigné de tout obstacle.
 * Résultat à copier dans fieldAnchors.json (page ?ancres, bouton « Recalculer »).
 */
import { TILE_TYPES, type TileType } from "../engine";
import { tileUrl } from "./tileArt";

const N = 100;
const SEG_MID: Array<[number, number]> = [
  [17, 1], [50, 1], [83, 1], [98, 17], [98, 50], [98, 83],
  [83, 98], [50, 98], [17, 98], [1, 83], [1, 50], [1, 17],
];
/** Décalage le long du bord pour chercher de l'herbe autour du milieu d'un segment. */
const ALONG: Array<[number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1]];

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = ko;
    img.src = src;
  });
}

function grass(t: TileType, img: HTMLImageElement): Uint8Array {
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, N, N);
  const px = ctx.getImageData(0, 0, N, N).data;
  const g = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const r = px[i * 4]!, gr = px[i * 4 + 1]!, b = px[i * 4 + 2]!;
    g[i] = gr > r + 12 && gr > b + 12 ? 1 : 0;
  }
  // Petits obstacles (fleurs, troncs) : rendus à l'herbe.
  const seen = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (g[i] || seen[i]) continue;
    const comp = flood(g, seen, i, 0);
    if (comp.length < 30 && !comp.some((j) => onBorder(j))) for (const j of comp) g[j] = 1;
  }
  void t;
  return g;
}

const onBorder = (i: number) => {
  const x = i % N, y = (i / N) | 0;
  return x === 0 || y === 0 || x === N - 1 || y === N - 1;
};

function flood(g: Uint8Array, seen: Uint8Array, start: number, value: number): number[] {
  const out: number[] = [];
  const stack = [start];
  seen[start] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    out.push(i);
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx;
      if (!seen[j] && g[j] === value) {
        seen[j] = 1;
        stack.push(j);
      }
    }
  }
  return out;
}

/** Distance de chaque pixel de la région au plus proche pixel hors région (bord de tuile compris). */
function distance(region: Uint8Array): Float32Array {
  const d = new Float32Array(N * N);
  const INF = 1e9;
  for (let i = 0; i < N * N; i++) d[i] = region[i] ? INF : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : d[y * N + x]!);
  const D = Math.SQRT2;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i]!, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
    }
  for (let y = N - 1; y >= 0; y--)
    for (let x = N - 1; x >= 0; x--) {
      const i = y * N + x;
      if (!d[i]) continue;
      d[i] = Math.min(d[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
    }
  return d;
}

export type FieldAnchors = Record<string, Record<string, [number, number]>>;

/** Numérote les étendues d'herbe d'un seul tenant (-1 : pas d'herbe). */
function labels(g: Uint8Array): Int32Array {
  const label = new Int32Array(N * N).fill(-1);
  const seen = new Uint8Array(N * N);
  let n = 0;
  for (let i = 0; i < N * N; i++) {
    if (!g[i] || seen[i]) continue;
    for (const j of flood(g, seen, i, 1)) label[j] = n;
    n++;
  }
  return label;
}

/** L'herbe d'un pré : les étendues qui touchent ses segments de bord. */
function regionOf(label: Int32Array, segments: number[]): Uint8Array {
  const comps = new Set<number>();
  for (const s of segments) {
    const [mx, my] = SEG_MID[s]!, [ax, ay] = ALONG[Math.floor(s / 3)]!;
    for (let k = -8; k <= 8; k++) {
      const l = label[(my + ay * k) * N + mx + ax * k]!;
      if (l >= 0) comps.add(l);
    }
  }
  const region = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) if (comps.has(label[i]!)) region[i] = 1;
  return region;
}

/** Pixels de route : clairs, peu colorés, ni herbe ni eau. */
function roadMask(img: HTMLImageElement): Uint8Array {
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, N, N);
  const px = ctx.getImageData(0, 0, N, N).data;
  const m = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const r = px[i * 4]!, g = px[i * 4 + 1]!, b = px[i * 4 + 2]!;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    m[i] = hi > 150 && hi - lo < 45 && !(g > r + 12 && g > b + 12) && !(b > r + 10) ? 1 : 0;
  }
  return m;
}

/** Épaissit un masque de `r` pixels (franchit les petites coupures, ponts compris). */
function dilate(m: Uint8Array, r: number): Uint8Array {
  const out = new Uint8Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (!m[y * N + x]) continue;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const u = x + dx, v = y + dy;
          if (u >= 0 && v >= 0 && u < N && v < N) out[v * N + u] = 1;
        }
    }
  return out;
}

/**
 * Étend des zones dans un masque à partir de leurs segments de bord. Quand plusieurs zones se
 * touchent (carrefour, villes voisines), chaque pixel va à la plus proche en suivant le masque.
 */
function spread(t: TileType, m: Uint8Array, type: "route" | "ville", seg: (s: number) => boolean): Map<number, Uint8Array> {
  const owner = new Int32Array(N * N).fill(-1);
  let queue: number[] = [];
  t.zones.forEach((z, zi) => {
    if (z.type !== type) return;
    for (const s of z.segments) {
      if (!seg(s)) continue;
      const [mx, my] = SEG_MID[s]!, [ax, ay] = ALONG[Math.floor(s / 3)]!;
      for (let k = -6; k <= 6; k++) {
        const i = (my + ay * k) * N + mx + ax * k;
        if (m[i] && owner[i]! < 0) { owner[i] = zi; queue.push(i); }
      }
    }
  });
  while (queue.length) {
    const next: number[] = [];
    for (const i of queue) {
      const x = i % N, y = (i / N) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const u = x + dx, v = y + dy;
        if (u < 0 || v < 0 || u >= N || v >= N) continue;
        const j = v * N + u;
        if (m[j] && owner[j]! < 0) { owner[j] = owner[i]!; next.push(j); }
      }
    }
    queue = next;
  }
  const out = new Map<number, Uint8Array>();
  t.zones.forEach((z, zi) => {
    if (z.type !== type) return;
    const r = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) if (owner[i] === zi) r[i] = 1;
    out.set(zi, r);
  });
  return out;
}

/** Bouche les petits trous d'une zone (arbres, jardins dans une ville), pas les grands (un pré enclos). */
function fillHoles(r: Uint8Array, max = 60): void {
  const seen = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (r[i] || seen[i]) continue;
    const comp = flood(r, seen, i, 0);
    if (comp.length <= max && !comp.some(onBorder)) for (const j of comp) r[j] = 1;
  }
}

/** Ni herbe, ni eau (ce qui reste : murailles, toits, places, routes…). */
function builtMask(img: HTMLImageElement): Uint8Array {
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, N, N);
  const px = ctx.getImageData(0, 0, N, N).data;
  const m = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const r = px[i * 4]!, g = px[i * 4 + 1]!, b = px[i * 4 + 2]!;
    m[i] = !(g > r + 12 && g > b + 12) && !(b > r + 10) ? 1 : 0;
  }
  return m;
}

/** Étendue de chaque pré, route et ville d'une tuile (grille de 100 × 100), pour la page ?ancres. */
export async function zoneRegions(t: TileType): Promise<Map<number, Uint8Array>> {
  const img = await loadImage(tileUrl(t.id));
  const out = new Map<number, Uint8Array>();
  // Routes : pixels clairs et gris, épaissis pour franchir les ponts, depuis leurs sorties.
  const roads = spread(t, dilate(roadMask(img), 2), "route", (s) => s % 3 === 1);
  // Villes : ce qui n'est ni herbe, ni eau, ni route, depuis leurs bords.
  const built = builtMask(img);
  for (const r of roads.values()) for (let i = 0; i < N * N; i++) if (r[i]) built[i] = 0;
  const cities = spread(t, built, "ville", () => true);
  for (const r of cities.values()) fillHoles(r);
  for (const [i, r] of [...roads, ...cities]) out.set(i, r);
  const label = labels(grass(t, img));
  t.zones.forEach((z, i) => { if (z.type === "pre") out.set(i, regionOf(label, z.segments)); });
  return out;
}

/** `others` : emplacements déjà pris sur la tuile (villes, routes, abbaye), à éviter. */
export async function computeFieldAnchors(
  othersOf: (t: TileType) => Array<readonly [number, number]>,
): Promise<FieldAnchors> {
  const out: FieldAnchors = {};
  for (const t of TILE_TYPES.values()) {
    const label = labels(grass(t, await loadImage(tileUrl(t.id))));
    const taken = [...othersOf(t)];
    const anchors: Record<string, [number, number]> = {};
    t.zones.forEach((z, zi) => {
      if (z.type !== "pre") return;
      const region = regionOf(label, z.segments);
      const d = distance(region);
      let best = -1, bestScore = -1;
      for (let i = 0; i < N * N; i++) {
        if (!region[i]) continue;
        const x = i % N, y = (i / N) | 0;
        const away = Math.min(99, ...taken.map(([px, py]) => Math.hypot(px - x, py - y)));
        const score = Math.min(d[i]!, 14) + Math.min(away, 22) * 0.5 + Math.min(d[i]!, 30) * 0.05;
        if (score > bestScore) [best, bestScore] = [i, score];
      }
      if (best < 0) return;
      const p: [number, number] = [best % N, (best / N) | 0];
      anchors[zi] = p;
      taken.push(p);
    });
    out[t.id] = anchors;
  }
  return out;
}
