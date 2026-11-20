import { describe, expect, it } from "vitest";
import { type Action, type GameState, apply, createGame, legalMeeples, legalPlacements } from "../engine";
import { buildFinale, pendingMeeples, shownScore } from "./finale";

/** Joue une partie au hasard (graine fixe) et rend la dernière action, celle qui la termine. */
function playToEnd(seed: number, players: number): { before: GameState; action: Action; next: GameState } {
  let rnd = seed;
  const pick = <T,>(xs: T[]): T => xs[(rnd = (rnd * 16807) % 2147483647) % xs.length]!;
  let s = createGame({ players: Array.from({ length: players }, (_, i) => `J${i}`), seed });
  for (;;) {
    let action: Action;
    if (s.phase === "tile") action = { type: "place", ...pick(legalPlacements(s)) };
    else {
      const zones = legalMeeples(s);
      // Pose souvent un pion, pour qu'il en reste sur le plateau à la fin.
      action = zones.length && pick([0, 1, 2]) > 0 ? { type: "meeple", zone: pick(zones) } : { type: "pass" };
    }
    const next = apply(s, action);
    if (next.phase === "end") return { before: s, action, next };
    s = next;
  }
}

describe("décompte final", () => {
  for (const [seed, players] of [[3, 2], [11, 3], [42, 4], [7, 5]] as const) {
    it(`retrouve les pions de chaque zone (graine ${seed}, ${players} joueurs)`, () => {
      const { before, action, next } = playToEnd(seed, players);
      const f = buildFinale(before, action, next);
      expect(f.events.length).toBeGreaterThan(0);
      // Routes, villes, abbayes, puis prés.
      const order = ["route", "ville", "abbaye", "pre"];
      const ranks = f.events.map((e) => order.indexOf(e.kind));
      expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
      // Chaque zone comptée a au moins un pion de chaque gagnant.
      f.events.forEach((e, i) => {
        for (const p of e.players) expect(f.meeples.some((m) => m.step === i && m.player === p)).toBe(true);
      });
      // Avant le décompte : les scores d'avant l'évaluation finale ; après : les vrais scores.
      for (let p = 0; p < players; p++) {
        const finalPts = f.events.filter((e) => e.players.includes(p)).reduce((t, e) => t + e.points, 0);
        expect(shownScore(next, f, p)).toBe(next.players[p]!.score - finalPts);
        expect(shownScore(next, { ...f, step: f.events.length }, p)).toBe(next.players[p]!.score);
        expect(pendingMeeples({ ...f, step: f.events.length }, p)).toBe(0);
      }
    });
  }
});
