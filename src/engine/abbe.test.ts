import { describe, expect, it } from "vitest";
import { chooseTurn, figureAction } from "../ai";
import { createGame, fullDeck, isRiverTile, legalAbbot, legalMeeples, legalRecall, apply, tileType, withGardens } from "./index";

const ABBEY = "abbaye_PPPP";
const GARDEN = "route-courbe-jardin_PPRR";

describe("extension du prieur", () => {
  it("remplace 8 tuiles du jeu de base par leur version avec jardin", () => {
    const deck = withGardens(fullDeck());
    expect(deck.length).toBe(fullDeck().length);
    expect(deck.filter((id) => tileType(id).zones.some((z) => z.type === "jardin")).length).toBe(8);
    const s = createGame({ players: ["A", "B"], seed: 3, extensions: ["abbe"] });
    expect(s.players.map((p) => p.abbots)).toEqual([1, 1]);
    expect(createGame({ players: ["A", "B"], seed: 3 }).players[0]!.abbots).toBe(0);
  });

  it("avec la rivière, une rivière courbe a aussi son jardin, posée avec les autres tuiles de rivière", () => {
    const s = createGame({ players: ["A", "B"], seed: 5, extensions: ["riviere", "abbe"] });
    const garden = (id: string) => tileType(id).zones.some((z) => z.type === "jardin");
    const riverPart = [s.tile!, ...s.deck.slice(0, s.deck.indexOf("riviere-lac_APPP") + 1)];
    expect(riverPart.filter(garden)).toEqual(["riviere-courbe-jardin_APPA"]);
    expect(riverPart.length).toBe(11); // tout sauf la source, déjà posée
    expect([...s.deck, s.tile!].filter(garden).length).toBe(9);
    expect(isRiverTile("riviere-courbe-jardin_APPA")).toBe(true);
  });

  it("sans l'extension, les tuiles avec jardin sont là quand même, et le jardin n'est qu'un décor", () => {
    const garden = (id: string) => tileType(id).zones.some((z) => z.type === "jardin");
    const base = createGame({ players: ["A", "B"], seed: 3 });
    expect([...base.deck, base.tile!].filter(garden).length).toBe(8);
    const river = createGame({ players: ["A", "B"], seed: 5, extensions: ["riviere"] });
    expect([...river.deck, river.tile!].filter(garden).length).toBe(9);
    expect([...river.deck, river.tile!]).toContain("riviere-courbe-jardin_APPA");

    let s = createGame({ players: ["A", "B"], seed: 1, deck: [GARDEN, ABBEY] });
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    const zone = tileType(GARDEN).zones.findIndex((z) => z.type === "jardin");
    expect(legalMeeples(s)).not.toContain(zone);
    expect(legalAbbot(s)).toEqual([]);
    expect(() => apply(s, { type: "meeple", zone, abbot: true })).toThrow();
  });

  it("pose le prieur dans une abbaye ou un jardin, le rappelle avec ses points, et le compte en fin de partie", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["abbe"], deck: [ABBEY, GARDEN, ABBEY] });
    // A : abbaye au sud de la tuile de départ, avec le prieur.
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    expect(legalMeeples(s)).toContain(0); // un moine peut aussi y aller
    expect(legalAbbot(s)).toEqual([0]);
    s = apply(s, { type: "meeple", zone: 0, abbot: true });
    expect(s.players[0]!.abbots).toBe(0);
    expect(s.players[0]!.meeples).toBe(7);
    expect(s.board["0,1"]!.meeple).toEqual({ player: 0, zone: 0, abbot: true });

    // B : tuile avec jardin ; un pion ordinaire n'y va pas, le prieur si.
    s = apply(s, { type: "place", x: 0, y: 2, rot: 0 });
    const garden = tileType(GARDEN).zones.findIndex((z) => z.type === "jardin");
    expect(legalMeeples(s)).not.toContain(garden);
    expect(legalAbbot(s)).toEqual([garden]);
    expect(() => apply(s, { type: "meeple", zone: garden })).toThrow();
    s = apply(s, { type: "meeple", zone: garden, abbot: true });

    // A : au lieu d'un pion, rappelle son prieur (abbaye entourée de 3 tuiles : 4 points).
    s = apply(s, { type: "place", x: 1, y: 1, rot: 0 });
    expect(legalRecall(s)).toBe("0,1");
    expect(legalAbbot(s)).toEqual([]); // le prieur est déjà sur le plateau
    s = apply(s, { type: "recall", tile: "0,1" });
    expect(s.players[0]!.score).toBe(4);
    expect(s.players[0]!.breakdown.abbaye).toBe(4);
    expect(s.players[0]!.abbots).toBe(1);
    expect(s.board["0,1"]!.meeple).toBeUndefined();
    expect(s.log.find((e) => e.recall)).toMatchObject({ players: [0], points: 4, kind: "abbaye", recall: true });

    // Fin de partie : le jardin de B (2 tuiles autour) rapporte 3 points, le prieur rentre.
    expect(s.phase).toBe("end");
    expect(s.players[1]!.score).toBe(3);
    expect(s.players[1]!.breakdown.jardin).toBe(3);
    expect(s.players[1]!.abbots).toBe(1);
  });

  it("ne rappelle pas le prieur d'un autre joueur", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["abbe"], deck: [ABBEY, ABBEY, ABBEY] });
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    s = apply(s, { type: "meeple", zone: 0, abbot: true });
    s = apply(s, { type: "place", x: 1, y: 1, rot: 0 });
    expect(legalRecall(s)).toBeNull();
    expect(() => apply(s, { type: "recall", tile: "0,1" })).toThrow();
  });

  it("se joue jusqu'au bout par les IA", () => {
    for (const level of ["easy", "medium"] as const) {
      let s = createGame({ players: ["A", "B", "C"], seed: 11, extensions: ["abbe"] });
      let abbots = 0, recalls = 0;
      while (s.phase !== "end") {
        const t = chooseTurn(s, level);
        s = apply(s, { type: "place", ...t.place });
        if (t.abbot) abbots++;
        if (t.recall) recalls++;
        if (s.phase === "meeple") s = apply(s, figureAction(t));
      }
      const total = s.players.reduce((a, p) => a + p.score, 0);
      const parts = s.players.reduce((a, p) => a + Object.values(p.breakdown).reduce((x, y) => x + y, 0), 0);
      expect(parts).toBe(total);
      expect(s.players.every((p) => p.abbots === 1 && p.meeples === 7)).toBe(true);
      if (level === "medium") expect(abbots).toBeGreaterThan(0);
      void recalls;
    }
  });
});
