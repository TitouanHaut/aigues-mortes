import { describe, expect, it } from "vitest";
import {
  type Action,
  type GameState,
  TILE_TYPES,
  apply,
  createGame,
  featureInfo,
  fullDeck,
  legalMeeples,
  legalPlacements,
  posKey,
  riverDeck,
} from "./index";

// Index des zones utiles (voir design/tiles/base/tuiles.json)
const START = { city: 0, road: 1, topField: 2, bottomField: 3 }; // ville-route-droite_VRPR
const CROSS3 = { roadE: 0, roadS: 1, roadW: 2, fieldTop: 3 }; // carrefour-3-routes_PRRR
const FILLER = ["route-droite_RPRP", "route-droite_RPRP", "route-droite_RPRP"];

const game = (deck: string[]) => createGame({ players: ["A", "B"], seed: 1, deck });
const place = (x: number, y: number, rot: number): Action => ({ type: "place", x, y, rot });
const meeple = (zone: number): Action => ({ type: "meeple", zone });
const pass: Action = { type: "pass" };
const play = (s: GameState, ...actions: Action[]) => actions.reduce(apply, s);

describe("tuiles", () => {
  it("72 tuiles et 24 types dans le jeu de base, 12 tuiles et 11 types dans la rivière", () => {
    expect(fullDeck()).toHaveLength(72);
    expect(riverDeck()).toHaveLength(12);
    expect(TILE_TYPES.size).toBe(24 + 11 + 18 + 23 + 8 + 11); // base, rivière, auberges, marchands, ornithoptères, tuiles avec jardin
  });

  it("chaque segment de bord appartient à exactement une zone", () => {
    for (const t of TILE_TYPES.values()) {
      const segs = t.zones.flatMap((z) => z.segments).sort((a, b) => a - b);
      expect(segs, t.id).toEqual([...Array(12).keys()]);
    }
  });
});

describe("placement", () => {
  it("refuse une tuile dont les bords ne concordent pas", () => {
    const s = game(["carrefour-3-routes_PRRR", ...FILLER]);
    // Route au sud du carrefour face à la ville de la tuile de départ.
    expect(() => apply(s, place(0, -1, 0))).toThrow("Placement invalide");
  });

  it("refuse une tuile sans voisine", () => {
    const s = game(["carrefour-3-routes_PRRR", ...FILLER]);
    expect(() => apply(s, place(5, 5, 0))).toThrow("Placement invalide");
  });

  it("propose uniquement des placements valides", () => {
    const s = game(["carrefour-3-routes_PRRR", ...FILLER]);
    const legal = legalPlacements(s);
    expect(legal.length).toBeGreaterThan(0);
    for (const p of legal) expect(() => apply(s, place(p.x, p.y, p.rot))).not.toThrow();
  });
});

describe("routes (exemple du livret)", () => {
  it("une route de 3 tuiles fermée par deux villages rapporte 3 points", () => {
    let s = game(["carrefour-3-routes_PRRR", "carrefour-3-routes_PRRR", ...FILLER]);
    s = play(s, place(1, 0, 0), meeple(CROSS3.roadW)); // A
    expect(s.players[0]!.meeples).toBe(6);
    s = play(s, place(-1, 0, 0), pass); // B ferme la route
    expect(s.players[0]!.score).toBe(3);
    expect(s.players[0]!.meeples).toBe(7);
    expect(s.board[posKey(1, 0)]!.meeple).toBeUndefined();
  });

  it("on ne peut pas poser de pion sur une route déjà occupée", () => {
    let s = game(["carrefour-3-routes_PRRR", "carrefour-3-routes_PRRR", ...FILLER]);
    s = play(s, place(1, 0, 0), meeple(CROSS3.roadW));
    s = apply(s, place(-1, 0, 0));
    expect(legalMeeples(s)).not.toContain(CROSS3.roadE);
    expect(legalMeeples(s)).toContain(CROSS3.roadS);
  });
});

describe("villes", () => {
  it("une ville de 2 tuiles rapporte 4 points", () => {
    let s = game(["ville-1-cote_VPPP", ...FILLER]);
    s = play(s, place(0, -1, 2), meeple(0));
    expect(s.players[0]!.score).toBe(4);
  });

  it("une ville de 3 tuiles avec un blason rapporte 8 points (exemple du livret)", () => {
    let s = game(["ville-traversante-blason_PVPV", "ville-1-cote_VPPP", ...FILLER]);
    s = play(s, place(0, -1, 1), meeple(0)); // A : ville ouverte au nord
    expect(s.players[0]!.score).toBe(0);
    s = play(s, place(0, -2, 2), pass); // B ferme la ville
    expect(s.players[0]!.score).toBe(8);
  });
});

describe("abbayes", () => {
  it("une abbaye entourée de 8 tuiles rapporte 9 points", () => {
    const cells: Array<[number, number]> = [[-1, 1], [1, 1], [-1, 2], [1, 2], [-1, 3], [0, 3], [1, 3]];
    let s = game(new Array(9).fill("abbaye_PPPP").concat(FILLER));
    s = play(s, place(0, 1, 0), pass); // A
    s = play(s, place(0, 2, 0), meeple(0)); // B : moine au centre
    for (const [x, y] of cells) s = play(s, place(x, y, 0), pass);
    expect(s.players[1]!.score).toBe(9);
    expect(s.players[1]!.meeples).toBe(7);
  });
});

describe("plusieurs pions dans une même zone (exemple du livret)", () => {
  it("à égalité, chaque joueur marque la totalité des points", () => {
    let s = game([
      "carrefour-3-routes_PRRR",
      "ville-1-cote_VPPP",
      "abbaye_PPPP",
      "carrefour-3-routes_PRRR",
      "route-courbe_PPRR",
      ...FILLER,
    ]);
    s = play(s, place(-1, 0, 0), meeple(CROSS3.roadE)); // A : route vers l'est
    s = play(s, place(0, -1, 2), pass); // B
    s = play(s, place(0, 1, 0), pass); // A
    s = play(s, place(1, -1, 3), meeple(2)); // B : route séparée qui descend
    s = play(s, place(1, 0, 1), pass); // A relie les deux routes
    expect(s.players[0]!.score).toBe(4);
    expect(s.players[1]!.score).toBe(4);
    expect(s.log.at(-1)).toMatchObject({ players: [0, 1], points: 4, kind: "route" });
  });
});

describe("évaluation finale", () => {
  it("une route incomplète rapporte 1 point par tuile", () => {
    let s = game(["carrefour-3-routes_PRRR"]);
    s = play(s, place(1, 0, 0), meeple(CROSS3.roadW));
    expect(s.phase).toBe("end");
    expect(s.players[0]!.score).toBe(2);
    expect(s.log.at(-1)).toMatchObject({ final: true, kind: "route" });
  });

  it("une abbaye incomplète rapporte 1 point plus 1 par voisine", () => {
    let s = game(["abbaye_PPPP"]);
    s = play(s, place(0, 1, 0), meeple(0));
    expect(s.players[0]!.score).toBe(2);
  });

  it("un pré rapporte 3 points par ville complète qu'il touche", () => {
    let s = game(["carrefour-3-routes_PRRR", "ville-1-cote_VPPP", "abbaye_PPPP"]);
    s = play(s, place(1, 0, 0), meeple(CROSS3.fieldTop)); // A : paysan relié au pré sous la ville
    s = play(s, place(0, -1, 2), pass); // B complète la ville
    expect(s.players[0]!.score).toBe(0); // les paysans ne marquent qu'à la fin
    s = play(s, place(0, 1, 0), pass); // A : dernière tuile
    expect(s.phase).toBe("end");
    expect(s.players[0]!.score).toBe(3);
    expect(s.players[0]!.breakdown.pre).toBe(3);
  });

  it("un pré ne compte pas une ville incomplète", () => {
    let s = game(["carrefour-3-routes_PRRR"]);
    s = play(s, place(1, 0, 0), meeple(CROSS3.fieldTop));
    expect(s.players[0]!.score).toBe(0);
  });
});

describe("résumé d'une zone", () => {
  it("décrit une ville ouverte et le pré d'un paysan", () => {
    let s = game(["ville-traversante-blason_PVPV", "carrefour-3-routes_PRRR", ...FILLER]);
    s = play(s, place(0, -1, 1), meeple(0)); // A : chevalier dans la ville à blason, ouverte au nord
    const city = featureInfo(s, 0, -1, 0);
    expect(city).toMatchObject({ type: "ville", shields: 1, complete: false, leaders: [0], completePoints: 6, finalPoints: 3 });
    expect(city.tiles).toHaveLength(2);
    s = play(s, place(1, 0, 0), meeple(CROSS3.fieldTop)); // B : paysan sous la ville de départ
    const field = featureInfo(s, 1, 0, CROSS3.fieldTop);
    expect(field).toMatchObject({ type: "pre", complete: false, leaders: [1], citiesTouched: 1, citiesDone: 0, finalPoints: 0 });
  });
});

describe("partie complète", () => {
  function randomGame(seed: number, players = 4) {
    let s = createGame({ players: Array.from({ length: players }, (_, i) => `J${i}`), seed });
    let r = seed;
    const rand = (n: number) => {
      r = (r * 1103515245 + 12345) % 2147483648;
      return r % n;
    };
    while (s.phase !== "end") {
      if (s.phase === "tile") {
        const legal = legalPlacements(s);
        const p = legal[rand(legal.length)]!;
        s = apply(s, place(p.x, p.y, p.rot));
      } else {
        const zones = legalMeeples(s);
        s = apply(s, zones.length && rand(2) ? meeple(zones[rand(zones.length)]!) : pass);
      }
    }
    return s;
  }

  it("va jusqu'au bout et reste cohérente", () => {
    for (const seed of [1, 2, 3, 42, 1234]) {
      const s = randomGame(seed);
      expect(Object.keys(s.board).length + s.discarded.length).toBe(72);
      for (const p of s.players) {
        expect(p.meeples).toBe(7); // tous les pions sont revenus après l'évaluation finale
        expect(Object.values(p.breakdown).reduce((a, b) => a + b, 0)).toBe(p.score);
        expect(p.score).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("est déterministe : même graine, même partie", () => {
    const a = randomGame(7), b = randomGame(7);
    expect(a.players.map((p) => p.score)).toEqual(b.players.map((p) => p.score));
    expect(Object.keys(a.board).sort()).toEqual(Object.keys(b.board).sort());
  });

  it("ne modifie jamais l'état précédent", () => {
    const s = game(["carrefour-3-routes_PRRR", ...FILLER]);
    const before = JSON.stringify(s);
    apply(s, place(1, 0, 0));
    expect(JSON.stringify(s)).toBe(before);
  });
});
