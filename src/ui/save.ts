/** Sauvegarde locale : graine + noms + suite d'actions, rejouées au chargement. */
import { type Action, type GameState, apply, createGame } from "../engine";

export interface SavedGame {
  version: 1;
  names: string[];
  seed: number;
  actions: Action[];
}

const KEY = "aigues-mortes:partie";

export function loadGame(): SavedGame | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const g = JSON.parse(raw) as SavedGame;
    if (g.version !== 1 || !Array.isArray(g.names) || !Array.isArray(g.actions)) return null;
    replay(g); // vérifie que la partie se rejoue
    return g;
  } catch {
    return null;
  }
}

export function storeGame(g: SavedGame | null): void {
  try {
    if (g) localStorage.setItem(KEY, JSON.stringify(g));
    else localStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible : la partie continue sans sauvegarde */
  }
}

export function replay(g: SavedGame): GameState {
  return g.actions.reduce(apply, createGame({ players: g.names, seed: g.seed }));
}
