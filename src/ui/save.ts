/** Sauvegarde locale : graine + noms + suite d'actions, rejouées au chargement. */
import type { AiLevel } from "../ai";
import { type Action, type Extension, type GameState, apply, createGame } from "../engine";

/** Qui joue à chaque place : un humain, ou une IA d'un niveau donné. */
export type Seat = "human" | AiLevel;

export interface SavedGame {
  version: 1;
  names: string[];
  /** Absent dans les sauvegardes d'avant l'IA : tous humains. */
  seats?: Seat[];
  /** Couleur de chaque joueur (index dans PLAYER_COLORS). Absent : couleurs dans l'ordre. */
  colors?: number[];
  /** Extensions jouées. Absent : jeu de base seul. */
  extensions?: Extension[];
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

export const seatsOf = (g: SavedGame): Seat[] => g.names.map((_, i) => g.seats?.[i] ?? "human");

export function replay(g: SavedGame): GameState {
  return g.actions.reduce(apply, createGame({ players: g.names, seed: g.seed, extensions: g.extensions }));
}
