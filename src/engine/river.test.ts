import { describe, expect, it } from "vitest";
import {
  type GameState,
  RIVER_END_ID,
  RIVER_START_ID,
  apply,
  createGame,
  isRiverTile,
  legalMeeples,
  legalPlacements,
  reshuffleDeck,
  riverTurnOf,
  tileType,
} from "./index";

const river = (deck?: string[]) => createGame({ players: ["A", "B"], seed: 5, extensions: ["riviere"], deck });

describe("extension rivière", () => {
  it("commence par la source, puis la rivière, le lac et le jeu de base", () => {
    const s = river();
    expect(s.board["0,0"]!.typeId).toBe(RIVER_START_ID);
    // 12 tuiles de rivière + 72 du jeu de base, moins la source posée et la tuile en main.
    expect(s.deck.length + 1).toBe(11 + 72);
    expect(isRiverTile(s.tile!)).toBe(true);
    expect(s.deck.slice(0, 9).every(isRiverTile)).toBe(true);
    expect(s.deck[9]).toBe(RIVER_END_ID);
    expect(s.deck.slice(10).some(isRiverTile)).toBe(false);
  });

  it("une tuile de rivière prolonge la rivière", () => {
    const s = river(["riviere-droite_APAP", "route-droite_RPRP"]);
    const legal = legalPlacements(s);
    expect(legal.length).toBeGreaterThan(0);
    // La source se jette vers le sud : seule la case (0, 1) prolonge la rivière.
    for (const p of legal) expect([p.x, p.y]).toEqual([0, 1]);
  });

  it("la rivière ne tourne pas deux fois de suite du même côté", () => {
    let s: GameState = river(["riviere-courbe_PPAA", "riviere-courbe_PPAA", "route-droite_RPRP"]);
    const first = legalPlacements(s);
    const turns = new Set(first.map((p) => riverTurnOf(s.board, s.tile!, p)));
    expect(turns).toEqual(new Set([1, 3])); // à gauche ou à droite
    const right = first.find((p) => riverTurnOf(s.board, s.tile!, p) === 1)!;
    s = apply(apply(s, { type: "place", ...right }), { type: "pass" });
    expect(s.riverTurn).toBe(1);
    const second = legalPlacements(s);
    expect(second.length).toBeGreaterThan(0);
    for (const p of second) expect(riverTurnOf(s.board, s.tile!, p)).toBe(3);
  });

  it("pas de pion sur la rivière", () => {
    let s = river(["riviere-droite_APAP", "route-droite_RPRP"]);
    s = apply(s, { type: "place", ...legalPlacements(s)[0]! });
    const zones = legalMeeples(s);
    const type = tileType("riviere-droite_APAP");
    expect(zones.length).toBe(2);
    for (const z of zones) expect(type.zones[z]!.type).toBe("pre");
  });

  it("le remélange de l'IA garde le lac à la fin de la rivière", () => {
    const deck = river().deck;
    for (const seed of [1, 2, 3]) {
      const d = reshuffleDeck(deck, seed);
      expect([...d].sort()).toEqual([...deck].sort());
      expect(d.slice(0, 9).every(isRiverTile)).toBe(true);
      expect(d[9]).toBe(RIVER_END_ID);
    }
  });

  it("des parties complètes avec la rivière restent cohérentes", () => {
    for (const seed of [1, 2, 3, 4]) {
      let s = createGame({ players: ["A", "B", "C"], seed, extensions: ["riviere"] });
      let r = seed;
      const rand = (n: number) => ((r = (r * 1103515245 + 12345) % 2147483648), r % n);
      while (s.phase !== "end") {
        if (s.phase === "tile") {
          const legal = legalPlacements(s);
          s = apply(s, { type: "place", ...legal[rand(legal.length)]! });
        } else {
          const zones = legalMeeples(s);
          s = apply(s, zones.length && rand(2) ? { type: "meeple", zone: zones[rand(zones.length)]! } : { type: "pass" });
        }
      }
      expect(Object.keys(s.board).length + s.discarded.length).toBe(84);
      expect(s.discarded.filter(isRiverTile)).toEqual([]); // la rivière n'est jamais bloquée
      for (const p of s.players) expect(p.meeples).toBe(7);
    }
  });
});
