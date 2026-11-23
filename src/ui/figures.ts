/**
 * Où le joueur peut poser une figure sur la tuile qu'il vient de poser : ses pions, et l'abbé
 * (extension de l'abbé). Les jardins n'accueillent que l'abbé, toujours proposé ; dans une abbaye,
 * pion ou abbé selon le choix du joueur (`abbotMode`).
 */
import { type GameState, legalAbbot, legalMeeples, tileType } from "../engine";

export interface FigureSpot {
  zone: number;
  abbot: boolean;
}

export function figureSpots(state: GameState, abbotMode: boolean): FigureSpot[] {
  if (state.phase !== "meeple" || !state.lastPlaced) return [];
  const tile = state.board[state.lastPlaced];
  if (!tile) return [];
  const abbot = legalAbbot(state);
  if (abbotMode && abbot.length) return abbot.map((zone) => ({ zone, abbot: true }));
  const gardens = abbot.filter((z) => tileType(tile.typeId).zones[z]?.type === "jardin");
  return [...legalMeeples(state).map((zone) => ({ zone, abbot: false })), ...gardens.map((zone) => ({ zone, abbot: true }))];
}

/** Pion ou abbé : le choix ne se pose que si l'abbé peut aller là où va aussi un pion (une abbaye). */
export function abbotChoice(state: GameState): boolean {
  const meeples = new Set(legalMeeples(state));
  return legalAbbot(state).some((z) => meeples.has(z));
}
