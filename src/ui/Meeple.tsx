/** Le pion du jeu (même dessin que dans DESIGN.md). Couché pour le paysan. */
export const MEEPLE_PATH =
  "M50 6c-9.5 0-16 7-16 15.5 0 5 2 9 5.5 12C27 35.5 12 38 6.5 42.5c-4 3.3-2.6 9 2.6 10 6.2 1.2 14.6 1.3 20.3 2.2-4.3 8.6-10.4 22.6-13.4 32.2-1.6 5 1 8.1 5.8 8.1h14.6c4 0 6-1.9 7.9-5.8L50 75l5.7 14.2c1.9 3.9 3.9 5.8 7.9 5.8h14.6c4.8 0 7.4-3.1 5.8-8.1-3-9.6-9.1-23.6-13.4-32.2 5.7-.9 14.1-1 20.3-2.2 5.2-1 6.6-6.7 2.6-10C88 38 73 35.5 60.5 33.5c3.5-3 5.5-7 5.5-12C66 13 59.5 6 50 6z";

/** L'abbé : une silhouette en robe, capuchon pointu, plus haute et sans bras écartés. */
export const ABBOT_PATH =
  "M50 3c8 4 14 12 13.5 23 7.5 4 10.5 13 11.5 24l8 39c.8 4-1.6 7-5.6 7H22.6c-4 0-6.4-3-5.6-7l8-39c1-11 4-20 11.5-24C36 15 42 7 50 3z";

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
}

/** Pion centré sur (x, y), dans un SVG. */
export function MeepleMark({ x, y, size, color, lying, opacity = 1, abbot, big }: Props) {
  const s = (abbot ? size * 1.12 : big ? size * BIG_SCALE : size) / 100;
  const d = abbot ? ABBOT_PATH : MEEPLE_PATH;
  return (
    <g transform={`translate(${x} ${y}) rotate(${lying ? -90 : 0}) scale(${s}) translate(-50 -50)`} opacity={opacity}>
      <path d={d} fill="rgba(0,0,0,.28)" transform="translate(3 5)" />
      <path d={d} fill={color} stroke="#fff" strokeWidth={7} strokeLinejoin="round" paintOrder="stroke" />
    </g>
  );
}

/** Pion seul, pour le texte et les panneaux. */
export function MeepleIcon({ color, size = 18, lying, abbot }: { color: string; size?: number; lying?: boolean; abbot?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ flex: "none" }}>
      <path className="meeple-icon" d={abbot ? ABBOT_PATH : MEEPLE_PATH} fill={color} transform={lying ? "rotate(-90 50 50)" : undefined} />
    </svg>
  );
}
