import { describe, expect, it } from "vitest";
import { chooseLanding, chooseTurn, figureAction } from "../ai";
import {
  FLIGHT_DIE, apply, applyInPlace, cloneState, createGame, featureInfo, flightDirection, flightRoll, flyInPlace, flyersDeck,
  legalFly, legalLandings, meeplesOn, tileType,
} from "./index";

/** Route droite ouest-est, machine volante vers l'ouest. */
const FLYER = "orni-route-droite_PRPR";
const ABBEY = "abbaye_PPPP";
const CITY = "ville-1-cote_VPPP";

describe("extension les ornithoptères", () => {
  it("ajoute 8 tuiles, chacune avec une machine volante qui tourne avec la tuile", () => {
    expect(flyersDeck().length).toBe(8);
    expect(createGame({ players: ["A", "B"], seed: 3, extensions: ["ornithopteres"] }).deck.length + 1).toBe(71 + 8);
    expect(flyersDeck().filter((id) => tileType(id).ornithoptere!.direction[1] !== 0).length).toBe(3);
    const t = tileType(FLYER);
    expect([0, 1, 2, 3].map((r) => flightDirection(t, r))).toEqual([[-1, 0], [-0, -1], [1, -0], [0, 1]].map(([x, y]) => [x, y]));
    expect(flightDirection(tileType("orni-jardin_PPPP"), 1)).toEqual([1, -1]);
    expect(FLIGHT_DIE).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it("le meeple vole de 1 à 3 tuiles et atterrit où le joueur veut, même dans une zone occupée", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["ornithopteres"], deck: [FLYER, FLYER, CITY, ABBEY] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 0 });
    expect(legalFly(s)).toBe(true);
    s = flyInPlace(cloneState(s), 1);
    expect(s.phase).toBe("vol");
    expect(s.flights).toEqual([{ turn: 1, player: 0, from: "1,0", roll: 1, to: "0,0" }]);
    // Ville et route de la tuile de départ, pas les prés.
    expect(legalLandings(s)).toEqual([0, 1]);
    expect(() => apply(s, { type: "land", zone: 2 })).toThrow();
    s = apply(s, { type: "land", zone: 0 });
    expect(s.board["0,0"]!.flyers).toEqual([{ player: 0, zone: 0 }]);
    expect(s.players[0]!.meeples).toBe(6);
    expect(s.flights![0]!.landed).toBe(0);
    expect(s.current).toBe(1);
    // B vient de l'ouest, machine tournée vers l'est, et rejoint A dans la même ville.
    s = apply(s, { type: "place", x: -1, y: 0, rot: 2 });
    s = applyInPlace(flyInPlace(cloneState(s), 1), { type: "land", zone: 0 });
    expect(meeplesOn(s.board["0,0"]!).length).toBe(2);
    expect(featureInfo(s, 0, 0, 0).leaders).toEqual([0, 1]);
    // La ville se ferme : les deux marquent et récupèrent leur meeple.
    s = apply(s, { type: "place", x: 0, y: -1, rot: 2 });
    s = apply(s, { type: "pass" });
    expect(s.players.map((p) => [p.score, p.meeples])).toEqual([[4, 7], [4, 7]]);
    expect(s.board["0,0"]!.flyers).toBeUndefined();
  });

  it("sans tuile ou sans zone ouverte à l'arrivée, le meeple reste dans la réserve", () => {
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["ornithopteres"], deck: [FLYER, "orni-ferme_PPPP", "orni-ferme_PPPP", ABBEY] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 0 });
    s = flyInPlace(cloneState(s), 2);
    expect(s.flights![0]).toMatchObject({ roll: 2, to: "-1,0", landed: null });
    expect(s.phase).toBe("tile");
    expect(s.current).toBe(1);
    expect(s.players[0]!.meeples).toBe(7);
    // Un pré seul : rien où se poser.
    s = apply(apply(s, { type: "place", x: 0, y: 1, rot: 0 }), { type: "pass" });
    s = apply(s, { type: "place", x: 1, y: 1, rot: 0 });
    expect(s.phase).toBe("meeple");
    s = flyInPlace(cloneState(s), 1);
    expect(s.flights![1]).toMatchObject({ to: "0,1", landed: null });
  });

  it("pas d'atterrissage sur une route déjà terminée", () => {
    // La route de la tuile de départ, fermée par deux abbayes à ses bouts.
    let s = createGame({ players: ["A", "B"], seed: 1, extensions: ["ornithopteres"], deck: ["abbaye-route_PPRP", "abbaye-route_PPRP", "orni-ferme_PPPP", ABBEY] });
    s = apply(apply(s, { type: "place", x: 1, y: 0, rot: 1 }), { type: "pass" });
    s = apply(apply(s, { type: "place", x: -1, y: 0, rot: 3 }), { type: "pass" });
    expect(featureInfo(s, 0, 0, 1).complete).toBe(true);
    // Machine tournée vers le nord, juste au sud de la tuile de départ : seule la ville reste.
    s = apply(s, { type: "place", x: 0, y: 1, rot: 1 });
    s = flyInPlace(cloneState(s), 1);
    expect(legalLandings(s)).toEqual([0]);
  });

  it("le dé est le même pour tout le monde (graine et tour) et l'action « fly » le lance", () => {
    let s = createGame({ players: ["A", "B"], seed: 9, extensions: ["ornithopteres"], deck: [FLYER, ABBEY, ABBEY] });
    s = apply(s, { type: "place", x: 1, y: 0, rot: 0 });
    const roll = flightRoll(s);
    expect([1, 2, 3]).toContain(roll);
    const a = apply(s, { type: "fly" });
    expect(a.flights![0]!.roll).toBe(roll);
    expect(apply(s, { type: "fly" })).toEqual(a);
  });

  it("l'IA sait voler et atterrir le long d'une partie complète", () => {
    let s = createGame({ players: ["A", "B", "C"], seed: 5, extensions: ["ornithopteres", "abbe"] });
    let guard = 0;
    while (s.phase !== "end" && guard++ < 200) {
      const t = chooseTurn(s, "medium");
      s = apply(s, { type: "place", ...t.place });
      s = apply(s, figureAction(t));
      if (s.phase === "vol") s = apply(s, { type: "land", zone: chooseLanding(s) });
    }
    expect(s.phase).toBe("end");
    expect(s.players.every((p) => p.meeples + p.abbots === 8)).toBe(true);
    expect(Object.values(s.board).every((t) => !t.meeple && !t.flyers?.length)).toBe(true);
  });
});
