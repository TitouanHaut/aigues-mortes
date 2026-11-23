import { describe, expect, it } from "vitest";
import { type Action, apply, createGame, legalPlacements } from "../engine";
import { type Move, type Room, replayMoves } from "./net";

const room: Room = {
  code: "ABCDEF",
  seed: 1234,
  extensions: [],
  status: "playing",
  rematch: null,
  seats: [
    { seat: 0, kind: "host", name: "A", color: 0, claimed: true, stand_in: null },
    { seat: 1, kind: "friend", name: "B", color: 1, claimed: true, stand_in: null },
  ],
};

/** Les coups d'une petite partie valide : chacun pose sa tuile au premier endroit possible, sans pion. */
function validMoves(turns: number): Move[] {
  let s = createGame({ players: ["A", "B"], seed: room.seed });
  const out: Move[] = [];
  for (let i = 0; i < turns; i++) {
    for (const action of [{ type: "place", ...legalPlacements(s)[0]! }, { type: "pass" }] as Action[]) {
      out.push({ n: out.length, seat: s.current, action });
      s = apply(s, action);
    }
  }
  return out;
}

describe("partie en ligne", () => {
  it("rejoue les coups dans l'ordre", () => {
    const moves = validMoves(4);
    const r = replayMoves(room, moves);
    expect(r.count).toBe(8);
    expect(r.actions).toHaveLength(8);
    expect(r.state.turn).toBe(createGame({ players: ["A", "B"], seed: room.seed }).turn + 4);
  });

  it("écarte un coup joué hors de son tour, ou illégal, sans perdre la numérotation", () => {
    const good = validMoves(2);
    // Un coup de B pendant le tour de A, puis un « pass » pendant la phase de tuile : écartés.
    const moves: Move[] = [
      { n: 0, seat: 1, action: good[0]!.action },
      { n: 1, seat: 0, action: { type: "pass" } },
      ...good.map((m, i) => ({ ...m, n: i + 2 })),
    ];
    const r = replayMoves(room, moves);
    expect(r.count).toBe(6);
    expect(r.actions).toEqual(good.map((m) => m.action));
  });

  it("s'arrête à un trou dans la suite des coups", () => {
    const moves = validMoves(2);
    const r = replayMoves(room, [moves[0]!, moves[1]!, { ...moves[3]!, n: 3 }]);
    expect(r.count).toBe(2);
  });
});
