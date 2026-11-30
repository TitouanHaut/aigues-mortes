import { describe, expect, it } from "vitest";
import { chooseTurn, figureAction } from "../ai";
import { apply, createGame, featureInfo, innsDeck, legalBig, legalMeeples, majority, tileType } from "./index";

describe("extension tavernes et collégiales", () => {
  it("ajoute 18 tuiles et un grand pion par joueur", () => {
    expect(innsDeck().length).toBe(18);
    const s = createGame({ players: ["A", "B"], seed: 2, extensions: ["auberges"] });
    expect(s.deck.length + 1).toBe(71 + 18); // sans la tuile de départ, avec la tuile piochée
    expect(s.players.map((p) => p.bigs)).toEqual([1, 1]);
    expect(createGame({ players: ["A", "B"], seed: 2 }).players[0]!.bigs).toBe(0);
    const garden = (id: string) => tileType(id).zones.some((z) => z.type === "jardin");
    const both = createGame({ players: ["A", "B"], seed: 2, extensions: ["auberges", "abbe"] });
    expect([...both.deck, both.tile!].filter(garden).length).toBe(10);
  });

  it("une route avec taverne vaut 2 par tuile terminée, rien sinon", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["auberges"], deck: ["auberge-route-courbe_PPRR", "cathedrale_VVVV", "abbaye_PPPP"] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 0 });
    const road = tileType("auberge-route-courbe_PPRR").zones.findIndex((z) => z.type === "route");
    const info = featureInfo(s, 1, 0, road);
    expect(info.inn).toBe(true);
    expect(info.completePoints).toBe(4);
    expect(info.finalPoints).toBe(0);
  });

  it("une ville avec collégiale vaut 3 par tuile terminée, rien sinon", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["auberges"], deck: ["cathedrale_VVVV", "abbaye_PPPP"] });
    s = apply(s, { type: "place", x: 0, y: -1, rot: 0 });
    const info = featureInfo(s, 0, 0, 0);
    expect(info.cathedral).toBe(true);
    expect(info.completePoints).toBe(6);
    expect(info.finalPoints).toBe(0);
  });

  it("le grand pion compte pour deux et va aussi dans un pré", () => {
    expect(majority([{ player: 0, tile: "0,0", big: true }, { player: 1, tile: "1,0" }])).toEqual([0]);
    expect(majority([{ player: 0, tile: "0,0", big: true }, { player: 1, tile: "1,0" }, { player: 1, tile: "2,0" }])).toEqual([0, 1]);
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["auberges"], deck: ["route-droite_RPRP", "abbaye_PPPP"] });
    s = apply(s, { type: "place", x: 0, y: 1, rot: 1 });
    expect(legalBig(s)).toEqual(legalMeeples(s));
    const field = tileType("route-droite_RPRP").zones.findIndex((z) => z.type === "pre");
    s = apply(s, { type: "meeple", zone: field, big: true });
    expect(s.players[0]!.bigs).toBe(0);
    expect(s.players[0]!.meeples).toBe(7);
    expect(s.board["0,1"]!.meeple).toMatchObject({ player: 0, big: true });
  });

  it("se joue jusqu'au bout par les IA, avec toutes les extensions", () => {
    for (const level of ["easy", "medium"] as const) {
      let s = createGame({ players: ["A", "B", "C"], seed: 21, extensions: ["riviere", "abbe", "auberges"] });
      let bigs = 0;
      while (s.phase !== "end") {
        const t = chooseTurn(s, level);
        s = apply(s, { type: "place", ...t.place });
        if (t.big) bigs++;
        if (s.phase === "meeple") s = apply(s, figureAction(t));
      }
      const total = s.players.reduce((a, p) => a + p.score, 0);
      const parts = s.players.reduce((a, p) => a + Object.values(p.breakdown).reduce((x, y) => x + y, 0), 0);
      expect(parts).toBe(total);
      expect(s.players.every((p) => p.meeples === 7 && p.abbots === 1 && p.bigs === 1)).toBe(true);
      if (level === "medium") expect(bigs).toBeGreaterThan(0);
    }
  });
});

describe("illustrations", () => {
  it("chaque type de tuile a son dessin", async () => {
    const { tileUrl } = await import("../ui/tileArt");
    const { TILE_TYPES } = await import("./index");
    for (const id of TILE_TYPES.keys()) expect(() => tileUrl(id), id).not.toThrow();
  });
});
