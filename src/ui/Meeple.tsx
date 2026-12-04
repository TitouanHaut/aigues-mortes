import type { FigureKind } from "../engine";

import { ABBOT_PATH, BUILDER_PATH, MEEPLE_PATH, PIG_PATH } from "./figurePaths";

export { ABBOT_PATH, BUILDER_PATH, MEEPLE_PATH, PIG_PATH };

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
  /** Le prieur plutôt qu'un pion. */
  abbot?: boolean;
  /** Le grand pion (plus grand d'un tiers). */
  big?: boolean;
  /** Le bâtisseur ou le cochon (extension sel et négoce). */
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
