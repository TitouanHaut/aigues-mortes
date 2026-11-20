import { describe, expect, it } from "vitest";
import { type GameState, apply, createGame, legalMeeples, legalPlacements } from "../engine";
import { type AiLevel, chooseTurn, determinize } from "./index";
import { evaluate } from "./evaluate";

function playGame(levels: AiLevel[], seed: number, budgetMs = 20): GameState {
  let s = createGame({ players: levels.map((l, i) => `${l}${i}`), seed });
  while (s.phase !== "end") {
    const before = s;
    const t = chooseTurn(s, levels[s.current]!, { budgetMs });
    expect(legalPlacements(s)).toContainEqual(t.place);
    s = apply(s, { type: "place", ...t.place });
    if (t.meeple !== null) expect(legalMeeples(s)).toContain(t.meeple);
    s = apply(s, t.meeple === null ? { type: "pass" } : { type: "meeple", zone: t.meeple });
    expect(s.turn).toBe(before.turn + 1);
  }
  return s;
}

describe("IA", () => {
  it("ne voit pas l'ordre de la pioche", () => {
    const s = createGame({ players: ["A", "B"], seed: 3 });
    let n = 0;
    const d = determinize(s, () => (n = (n * 9301 + 49297) % 233280) / 233280);
    expect([...d.deck].sort()).toEqual([...s.deck].sort());
    expect(d.deck).not.toEqual(s.deck);
    expect(d.board).toEqual(s.board);
  });

  it("chaque niveau joue des parties complètes et cohérentes", () => {
    for (const [levels, seed] of [[["easy", "medium"], 1], [["medium", "hard", "easy"], 2]] as const) {
      const s = playGame([...levels], seed, 5);
      expect(Object.keys(s.board).length + s.discarded.length).toBe(72);
      for (const p of s.players) {
        expect(p.meeples).toBe(7);
        expect(Object.values(p.breakdown).reduce((a, b) => a + b, 0)).toBe(p.score);
      }
    }
  }, 60_000);

  it("le niveau moyen bat le niveau facile", () => {
    let wins = 0;
    for (const seed of [11, 12, 13, 14]) {
      const s = playGame(["medium", "easy"], seed);
      if (s.players[0]!.score > s.players[1]!.score) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("prend les points d'une ville qu'il peut fermer", () => {
    // La tuile de départ a une ville ouverte au nord : une ville 1 côté posée au nord la ferme.
    const s = createGame({ players: ["A", "B"], seed: 1, deck: ["ville-1-cote_VPPP", "route-droite_RPRP"] });
    const t = chooseTurn(s, "medium");
    expect(t.place).toEqual({ x: 0, y: -1, rot: 2 });
    const after = apply(apply(s, { type: "place", ...t.place }), { type: "meeple", zone: t.meeple! });
    expect(after.players[0]!.score).toBe(4);
    expect(evaluate(after, 0)).toBeGreaterThan(0);
  });
});
