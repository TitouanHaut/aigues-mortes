/**
 * Extension les ornithoptères, côté interface : où est la machine volante d'une tuile,
 * le vol en cours (ou qui vient de finir), et où poser le dé à côté.
 */
import { type FlightEvent, type GameState, type PlacedTile, flightDirection, tileType } from "../engine";
import type { Point } from "./anchors";

/** Centre de la machine volante d'un type de tuile, après rotation (unités de tuile, 0 à 100). */
export function machineAnchor(typeId: string, rot: number): Point | null {
  const o = tileType(typeId).ornithoptere;
  if (!o) return null;
  let [x, y] = o.centre;
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) [x, y] = [100 - y, x];
  return [x, y];
}

/** Le vol en cours : le dé est lancé, le meeple attend sur la machine de choisir où atterrir. */
export const currentFlight = (state: GameState): FlightEvent | null => (state.phase === "vol" ? state.flights?.at(-1) ?? null : null);

/** Le dernier vol, s'il date de ce tour ou du tour d'avant (le dé reste un moment sur la table). */
export function recentFlight(state: GameState): FlightEvent | null {
  const f = state.flights?.at(-1);
  return f && f.turn >= state.turn - 1 ? f : null;
}

/**
 * Où le dé se pose : sur la tuile de départ, derrière la machine (à l'opposé du vol),
 * en unités de tuile depuis son coin nord-ouest.
 */
export function diePoint(tile: PlacedTile): Point {
  const [dx, dy] = flightDirection(tileType(tile.typeId), tile.rot) ?? [0, 0];
  const [mx, my] = machineAnchor(tile.typeId, tile.rot) ?? [50, 50];
  // À l'opposé de la direction du vol, en restant sur la tuile.
  const clamp = (v: number) => Math.min(82, Math.max(18, v));
  const ox = dx ? -Math.sign(dx) * 34 : (mx < 50 ? 30 : -30);
  const oy = dy ? -Math.sign(dy) * 34 : (my < 50 ? 30 : -30);
  return [clamp(mx + ox), clamp(my + oy)];
}

/** Points de chaque face du dé (1 à 3), sur un carré de -1 à 1. */
export const PIPS: Record<number, Array<[number, number]>> = {
  1: [[0, 0]],
  2: [[-0.45, -0.45], [0.45, 0.45]],
  3: [[-0.5, -0.5], [0, 0], [0.5, 0.5]],
};

/** Durée de l'animation du dé (secondes) : le meeple attend la fin pour décoller. */
export const DIE_ROLL = 1.1;
