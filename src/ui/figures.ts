/**
 * Où le joueur peut poser une figure sur la tuile qu'il vient de poser, et lesquelles : ses pions,
 * son grand pion (auberges et cathédrales), l'abbé (extension de l'abbé), le bâtisseur et le cochon
 * (marchands et bâtisseurs). Un emplacement où
 * plusieurs figures peuvent aller propose le choix au clic (FigureMenu).
 */
import { type FigureKind, type GameState, legalAbbot, legalBig, legalBuilder, legalMeeples, legalPig, legalRecall, surroundingCount } from "../engine";

export interface FigureSpot {
  zone: number;
  /** Les figures qui peuvent aller là, dans l'ordre du menu. */
  kinds: FigureKind[];
}

export function figureSpots(state: GameState): FigureSpot[] {
  if (state.phase !== "meeple" || !state.lastPlaced) return [];
  const by = new Map<number, FigureKind[]>();
  const add = (zones: number[], kind: FigureKind) => {
    for (const z of zones) by.set(z, [...(by.get(z) ?? []), kind]);
  };
  add(legalMeeples(state), "pion");
  add(legalBig(state), "grand");
  add(legalAbbot(state), "abbe");
  add(legalBuilder(state), "batisseur");
  add(legalPig(state), "cochon");
  return [...by].sort((a, b) => a[0] - b[0]).map(([zone, kinds]) => ({ zone, kinds }));
}

/** L'abbé que le joueur peut rappeler ce tour-ci : sa tuile, sa zone, et ce qu'il rapporterait. */
export function recallInfo(state: GameState): { tile: string; zone: number; points: number } | null {
  const tile = legalRecall(state);
  const m = tile ? state.board[tile]?.meeple : undefined;
  if (!tile || !m) return null;
  const [x, y] = tile.split(",").map(Number) as [number, number];
  return { tile, zone: m.zone, points: 1 + surroundingCount(state.board, x, y) };
}

export const FIGURE_LABEL: Record<FigureKind, string> = { pion: "Meeple", grand: "Grand meeple", abbe: "Abbé", batisseur: "Bâtisseur", cochon: "Cochon" };

/** L'action de poser une figure. */
export const meepleAction = (zone: number, kind: FigureKind) =>
  ({ type: "meeple" as const, zone, ...(kind === "abbe" ? { abbot: true } : kind === "grand" ? { big: true } : kind === "batisseur" ? { builder: true } : kind === "cochon" ? { pig: true } : {}) });
