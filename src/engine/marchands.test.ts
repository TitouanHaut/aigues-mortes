import { describe, expect, it } from "vitest";
import { chooseTurn, figureAction } from "../ai";
import { apply, createGame, featureInfo, legalBuilder, legalPig, majority, tileType, tradersDeck } from "./index";

const ROAD = "route-droite_RPRP";
const ABBEY = "abbaye_PPPP";
const ROAD_ZONE = 0;
/** Le pré au nord d'une route droite tournée d'un quart (est-ouest). */
const NORTH_FIELD = 2;

describe("extension marchands et bâtisseurs", () => {
  it("ajoute ses tuiles, un bâtisseur et un cochon par joueur", () => {
    expect(tradersDeck().length).toBe(24);
    const s = createGame({ players: ["A", "B"], seed: 2, extensions: ["marchands"] });
    expect(s.deck.length + 1).toBe(71 + 24);
    expect(s.players.map((p) => [p.builders, p.pigs])).toEqual([[1, 1], [1, 1]]);
    const base = createGame({ players: ["A", "B"], seed: 2 });
    expect([base.players[0]!.builders, base.players[0]!.pigs]).toEqual([0, 0]);
    const goods = tradersDeck().flatMap((id) => tileType(id).zones.flatMap((z) => (z.marchandise ? [z.marchandise] : [])));
    expect(goods.filter((g) => g === "ble").length).toBe(6);
    expect(goods.filter((g) => g === "tissu").length).toBe(5);
    expect(goods.filter((g) => g === "vin").length).toBe(9);
  });

  it("celui qui termine une ville prend ses marchandises, même sans chevalier", () => {
    // B ferme la ville de la tuile de départ, prolongée au nord par une ville traversante avec du vin.
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["marchands"], deck: ["ville-traversante-vin_PVPV", "ville-1-cote_VPPP", "abbaye_PPPP"] });
    s = apply(s, { type: "place", x: 0, y: -1, rot: 1 });
    s = apply(s, { type: "pass" });
    expect(s.players[0]!.goods.vin).toBe(0);
    s = apply(s, { type: "place", x: 0, y: -2, rot: 2 });
    expect(featureInfo(s, 0, 0, 0).complete).toBe(true);
    s = apply(s, { type: "pass" });
    expect(s.players.map((p) => p.goods.vin)).toEqual([0, 1]);
    expect(s.trades).toMatchObject([{ turn: 2, player: 1, goods: { vin: 1 } }]);
    expect(s.trades![0]!.tiles.sort()).toEqual(["0,-1", "0,-2", "0,0"]);
    expect(s.log).toEqual([]);
  });

  it("le bâtisseur va là où le joueur a déjà un meeple, et ne compte pas pour la majorité", () => {
    expect(majority([{ player: 0, tile: "0,0", builder: true }, { player: 1, tile: "1,0" }])).toEqual([1]);
    expect(majority([{ player: 0, tile: "0,0", pig: true }])).toEqual([]);
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["marchands"], deck: [ROAD, ABBEY, ROAD, ABBEY] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 1 });
    expect(legalBuilder(s)).toEqual([]);
    s = apply(s, { type: "meeple", zone: ROAD_ZONE });
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    s = apply(s, { type: "pass" });
    s = apply(s, { type: "place", x: 2, y: 0, rot: 1 });
    expect(legalBuilder(s)).toEqual([ROAD_ZONE]);
    s = apply(s, { type: "meeple", zone: ROAD_ZONE, builder: true });
    expect(s.players[0]!.builders).toBe(0);
    expect(s.players[0]!.meeples).toBe(6);
    expect(s.current).toBe(1); // pas de tour en plus : le bâtisseur vient d'arriver
    expect(featureInfo(s, 1, 0, ROAD_ZONE).leaders).toEqual([0]);
  });

  it("prolonger la route du bâtisseur donne un tour en plus, mais pas deux", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["marchands"], deck: [ROAD, ABBEY, ROAD, ABBEY, ROAD, ROAD, ABBEY, ABBEY] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 1 });
    s = apply(s, { type: "meeple", zone: ROAD_ZONE });
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    s = apply(s, { type: "pass" });
    s = apply(s, { type: "place", x: 2, y: 0, rot: 1 });
    s = apply(s, { type: "meeple", zone: ROAD_ZONE, builder: true });
    s = apply(s, { type: "place", x: 1, y: 1, rot: 0 });
    s = apply(s, { type: "pass" });
    // A prolonge la route du bâtisseur : il rejoue.
    s = apply(s, { type: "place", x: 3, y: 0, rot: 1 });
    s = apply(s, { type: "pass" });
    expect([s.current, s.bonus]).toEqual([0, true]);
    // Le tour en plus prolonge encore la route : pas de troisième tuile.
    s = apply(s, { type: "place", x: 4, y: 0, rot: 1 });
    s = apply(s, { type: "pass" });
    expect([s.current, s.bonus]).toEqual([1, false]);
  });

  it("le cochon va dans un pré où le joueur a un paysan et vaut 4 par ville terminée", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["marchands"], deck: [ROAD, ABBEY, ROAD, "ville-1-cote_VPPP"] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 1 });
    expect(legalPig(s)).toEqual([]);
    s = apply(s, { type: "meeple", zone: NORTH_FIELD });
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    s = apply(s, { type: "pass" });
    s = apply(s, { type: "place", x: 2, y: 0, rot: 1 });
    expect(legalPig(s)).toEqual([NORTH_FIELD]);
    s = apply(s, { type: "meeple", zone: NORTH_FIELD, pig: true });
    expect(s.players[0]!.pigs).toBe(0);
    // B termine la ville de la tuile de départ, que le pré touche.
    s = apply(s, { type: "place", x: 0, y: -1, rot: 2 });
    s = apply(s, { type: "pass" });
    expect(s.phase).toBe("end");
    expect(s.players[0]!.breakdown.pre).toBe(4);
    expect(s.players[0]!.pigs).toBe(1);
  });

  it("10 points par sorte de marchandise à qui en a le plus, égalités comprises", () => {
    let s = createGame({ players: ["A", "B", "C"], seed: 1, extensions: ["marchands"], deck: [ABBEY] });
    s.players[0]!.goods = { vin: 4, ble: 2, tissu: 2 };
    s.players[1]!.goods = { vin: 4, ble: 3, tissu: 2 };
    s = apply(s, { type: "place", x: 0, y: 1, rot: 0 });
    s = apply(s, { type: "pass" });
    expect(s.phase).toBe("end");
    expect(s.players.map((p) => p.breakdown.marchandise)).toEqual([20, 30, 0]);
    expect(s.log.filter((e) => e.kind === "marchandise").map((e) => [e.good, e.players])).toEqual([["vin", [0, 1]], ["ble", [1]], ["tissu", [0, 1]]]);
  });

  it("se joue jusqu'au bout par les IA, avec toutes les extensions", () => {
    for (const level of ["easy", "medium"] as const) {
      let s = createGame({ players: ["A", "B", "C"], seed: 33, extensions: ["riviere", "abbe", "auberges", "marchands"] });
      let builders = 0, pigs = 0;
      while (s.phase !== "end") {
        const t = chooseTurn(s, level);
        s = apply(s, { type: "place", ...t.place });
        if (t.builder) builders++;
        if (t.pig) pigs++;
        if (s.phase === "meeple") s = apply(s, figureAction(t));
      }
      const total = s.players.reduce((a, p) => a + p.score, 0);
      const parts = s.players.reduce((a, p) => a + Object.values(p.breakdown).reduce((x, y) => x + y, 0), 0);
      expect(parts).toBe(total);
      expect(s.players.every((p) => p.meeples === 7 && p.builders === 1 && p.pigs === 1)).toBe(true);
      // Les jetons de chacun sont ceux des villes qu'il a terminées.
      const got = s.players.map((p) => p.goods.vin + p.goods.ble + p.goods.tissu);
      const traded = s.players.map((_, i) => s.trades!.filter((t) => t.player === i).reduce((a, t) => a + Object.values(t.goods).reduce((x, y) => x + y, 0), 0));
      expect(got).toEqual(traded);
      if (level === "medium") expect(builders + pigs).toBeGreaterThan(0);
    }
  });
});
