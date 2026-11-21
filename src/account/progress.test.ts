import { describe, expect, it } from "vitest";
import { chooseTurn } from "../ai";
import { type GameState, apply, createGame } from "../engine";
import { ACHIEVEMENTS, gameStats, gameXp, levelOf, newAchievements } from "./progress";

/** Une partie complète jouée par l'IA (graine fixe). */
function finished(players: number, seed: number): GameState {
  let s = createGame({ players: Array.from({ length: players }, (_, i) => `J${i}`), seed });
  while (s.phase !== "end") {
    const t = chooseTurn(s, "easy");
    s = apply(s, { type: "place", ...t.place });
    if (s.phase === "meeple") s = apply(s, t.meeple === null ? { type: "pass" } : { type: "meeple", zone: t.meeple });
  }
  return s;
}

describe("progression", () => {
  const state = finished(3, 99);

  it("tire les statistiques du joueur de la partie terminée", () => {
    for (let seat = 0; seat < 3; seat++) {
      const s = gameStats({ state, seat, seats: ["human", "medium", "hard"], mode: "ia" });
      const p = state.players[seat]!;
      expect(s.score).toBe(p.score);
      expect(s.route + s.ville + s.abbaye + s.pre).toBe(p.score);
      expect(s.rank).toBe(1 + state.players.filter((q) => q.score > p.score).length);
      expect(s.won).toBe(s.rank === 1);
      expect(s.beatAi).toBe(s.won ? "hard" : null);
      expect(s.abbeys * 9).toBeLessThanOrEqual(s.abbaye);
    }
  });

  it("donne plus d'XP pour une victoire que pour une défaite au même score", () => {
    const base = gameStats({ state, seat: 0, seats: ["human", "human", "human"], mode: "local" });
    const win = gameXp({ ...base, won: true, rank: 1 });
    const loss = gameXp({ ...base, won: false, rank: 3 });
    expect(win).toBeGreaterThan(loss);
    expect(gameXp({ ...base, online: true })).toBe(gameXp(base) + 15);
  });

  it("débloque chaque succès une seule fois", () => {
    const s = gameStats({ state, seat: 0, seats: ["human", "easy", "easy"], mode: "online" });
    const first = newAchievements(s, { games: 1, wins: s.won ? 1 : 0 }, new Set());
    expect(first.map((a) => a.code)).toContain("premiere-partie");
    expect(first.map((a) => a.code)).toContain("en-ligne");
    const again = newAchievements(s, { games: 2, wins: 0 }, new Set(first.map((a) => a.code)));
    expect(again.some((a) => first.includes(a))).toBe(false);
    expect(new Set(ACHIEVEMENTS.map((a) => a.code)).size).toBe(ACHIEVEMENTS.length);
  });

  it("calcule le niveau d'après l'XP", () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 100 });
    expect(levelOf(99).level).toBe(1);
    expect(levelOf(100)).toEqual({ level: 2, into: 0, need: 150 });
    expect(levelOf(250)).toEqual({ level: 3, into: 0, need: 200 });
    expect(levelOf(260)).toEqual({ level: 3, into: 10, need: 200 });
  });
});
