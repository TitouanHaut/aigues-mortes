import type { FigureKind } from "../engine";

/** Le pion du jeu (même dessin que dans DESIGN.md). Couché pour le paysan. */
export const MEEPLE_PATH =
  "M50 6c-9.5 0-16 7-16 15.5 0 5 2 9 5.5 12C27 35.5 12 38 6.5 42.5c-4 3.3-2.6 9 2.6 10 6.2 1.2 14.6 1.3 20.3 2.2-4.3 8.6-10.4 22.6-13.4 32.2-1.6 5 1 8.1 5.8 8.1h14.6c4 0 6-1.9 7.9-5.8L50 75l5.7 14.2c1.9 3.9 3.9 5.8 7.9 5.8h14.6c4.8 0 7.4-3.1 5.8-8.1-3-9.6-9.1-23.6-13.4-32.2 5.7-.9 14.1-1 20.3-2.2 5.2-1 6.6-6.7 2.6-10C88 38 73 35.5 60.5 33.5c3.5-3 5.5-7 5.5-12C66 13 59.5 6 50 6z";

/** L'abbé : une silhouette en robe, capuchon pointu, plus haute et sans bras écartés. */
export const ABBOT_PATH =
  "M50 3c8 4 14 12 13.5 23 7.5 4 10.5 13 11.5 24l8 39c.8 4-1.6 7-5.6 7H22.6c-4 0-6.4-3-5.6-7l8-39c1-11 4-20 11.5-24C36 15 42 7 50 3z";

/** Le bâtisseur : bras le long du corps et chapeau à bord, plus droit qu'un meeple. */
export const BUILDER_PATH =
  "M50 3c-8 0-13.5 4.5-14.5 10H31c-2.5 0-2.5 5 0 5h5.5c.8 5 3.5 9 7.5 11.5C35 32 29 36 27.5 44l-4 28c-.6 4 2 6.5 5.5 6.5H34l-2.5 12c-.8 3.5 1.2 5.5 4.5 5.5h9c2.5 0 4-1.5 4.5-4L50 86l.5 6c.5 2.5 2 4 4.5 4h9c3.3 0 5.3-2 4.5-5.5L66 78.5h5c3.5 0 6.1-2.5 5.5-6.5l-4-28C71 36 65 32 56.5 29.5c4-2.5 6.7-6.5 7.5-11.5H69c2.5 0 2.5-5 0-5h-4.5C63.5 7.5 58 3 50 3z";

/** Le cochon, de profil (groin à droite, queue en tire-bouchon à gauche). */
export const PIG_PATH =
  "M24 30C40 25 58 25 70 29L74 19c.5-2 3-2 3.5 0L80 33c3 2 5 4 6 7h5c3 0 4.5 2 4.5 4.5v4c0 2.5-1.5 4.5-4.5 4.5h-5c-1.5 4-4.5 7-8.5 9V75c0 2-1.5 3.5-3.5 3.5h-5c-2 0-3.5-1.5-3.5-3.5V66H33v9c0 2-1.5 3.5-3.5 3.5h-5c-2 0-3.5-1.5-3.5-3.5V62c-5-3-8-8-8.5-14C9 49 5 47 5 43c0-3 2-5 4.5-5 1.5 0 2.5 1 2 2.5-.5 1-2 1-2.5.5 0 2 2 3 3.5 2.5C14 36 18 32 24 30z";

/** Le dessin d'une figure. */
export function figurePath(kind?: FigureKind): string {
  return kind === "abbe" ? ABBOT_PATH : kind === "batisseur" ? BUILDER_PATH : kind === "cochon" ? PIG_PATH : MEEPLE_PATH;
}

/** Taille du grand pion par rapport à un pion. */
export const BIG_SCALE = 1.35;

interface Props {
  x: number;
  y: number;
  size: number;
  color: string;
  lying?: boolean;
  opacity?: number;
  /** L'abbé plutôt qu'un pion. */
  abbot?: boolean;
  /** Le grand pion (plus grand d'un tiers). */
  big?: boolean;
  /** Le bâtisseur ou le cochon (extension marchands et bâtisseurs). */
  kind?: FigureKind;
}

/** Pion centré sur (x, y), dans un SVG. Le cochon reste toujours debout. */
export function MeepleMark({ x, y, size, color, lying, opacity = 1, abbot, big, kind }: Props) {
  const k: FigureKind = kind ?? (abbot ? "abbe" : big ? "grand" : "pion");
  const s = (k === "abbe" ? size * 1.12 : k === "grand" ? size * BIG_SCALE : k === "cochon" ? size * 1.15 : size) / 100;
  const d = figurePath(k);
  return (
    <g transform={`translate(${x} ${y}) rotate(${lying && k !== "cochon" ? -90 : 0}) scale(${s}) translate(-50 -50)`} opacity={opacity}>
      <path d={d} fill="rgba(0,0,0,.28)" transform="translate(3 5)" />
      <path d={d} fill={color} stroke="#fff" strokeWidth={7} strokeLinejoin="round" paintOrder="stroke" />
    </g>
  );
}

/** Pion seul, pour le texte et les panneaux. */
export function MeepleIcon({ color, size = 18, lying, abbot, kind }: { color: string; size?: number; lying?: boolean; abbot?: boolean; kind?: FigureKind }) {
  const k: FigureKind = kind ?? (abbot ? "abbe" : "pion");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ flex: "none" }}>
      <path className="meeple-icon" d={figurePath(k)} fill={color} transform={lying && k !== "cochon" ? "rotate(-90 50 50)" : undefined} />
    </svg>
  );
}
