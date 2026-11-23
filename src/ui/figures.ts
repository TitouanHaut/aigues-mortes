/**
 * Où le joueur peut poser une figure sur la tuile qu'il vient de poser : ses pions, son grand pion
 * (auberges et cathédrales) et l'abbé (extension de l'abbé). Les jardins n'accueillent que l'abbé,
 * toujours proposé ; ailleurs, la figure choisie par le joueur (`mode`).
 */
import { type FigureKind, type GameState, legalAbbot, legalBig, legalMeeples, tileType } from "../engine";

export interface FigureSpot {
  zone: number;
  kind: FigureKind;
}

export function figureSpots(state: GameState, mode: FigureKind): FigureSpot[] {
  if (state.phase !== "meeple" || !state.lastPlaced) return [];
  const tile = state.board[state.lastPlaced];
  if (!tile) return [];
  const abbot = legalAbbot(state);
  if (mode === "abbe" && abbot.length) return abbot.map((zone) => ({ zone, kind: "abbe" }));
  const gardens = abbot.filter((z) => tileType(tile.typeId).zones[z]?.type === "jardin").map((zone) => ({ zone, kind: "abbe" as const }));
  // Plus de pion ordinaire : le grand pion prend le relais.
  const big = legalBig(state), normal = legalMeeples(state);
  const kind: FigureKind = mode === "grand" || (normal.length === 0 && big.length > 0) ? "grand" : "pion";
  const zones = kind === "grand" ? big : normal;
  return [...zones.map((zone) => ({ zone, kind })), ...gardens];
}

/** Les figures entre lesquelles le joueur choisit ce tour-ci (au moins deux, sinon aucun choix). */
export function figureModes(state: GameState): FigureKind[] {
  const normal = legalMeeples(state);
  const modes: FigureKind[] = [];
  if (normal.length) modes.push("pion");
  if (legalBig(state).length) modes.push("grand");
  // L'abbé ne fait l'objet d'un choix que là où un pion pourrait aussi aller (une abbaye).
  const others = new Set([...normal, ...legalBig(state)]);
  if (legalAbbot(state).some((z) => others.has(z))) modes.push("abbe");
  return modes.length > 1 ? modes : [];
}

export const FIGURE_LABEL: Record<FigureKind, string> = { pion: "Pion", grand: "Grand pion", abbe: "Abbé" };
