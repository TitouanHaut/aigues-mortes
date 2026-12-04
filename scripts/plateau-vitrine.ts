/**
 * Joue le début d'une vraie partie IA contre IA et écrit le plateau du site vitrine.
 * Usage : npx vite-node scripts/plateau-vitrine.ts -- <graine> <tours>
 */
import { writeFileSync } from "node:fs";
import { apply, createGame, meeplesOn } from "../src/engine";
import { chooseTurn, figureAction } from "../src/ai";
import { zoneAnchor } from "../src/ui/anchors";

const args = process.argv.slice(2).filter((a) => a !== "--");
const seed = Number(args[0] ?? 7);
const turns = Number(args[1] ?? 24);

let s = createGame({ players: ["medium", "medium", "medium"], seed, extensions: ["riviere"] });
for (let i = 0; i < turns && s.phase !== "end"; i++) {
  const t = chooseTurn(s, "medium");
  s = apply(s, { type: "place", ...t.place });
  s = apply(s, figureAction(t));
}
const tiles = Object.values(s.board);
const minX = Math.min(...tiles.map((t) => t.x));
const minY = Math.min(...tiles.map((t) => t.y));
const out = {
  cols: Math.max(...tiles.map((t) => t.x)) - minX + 1,
  rows: Math.max(...tiles.map((t) => t.y)) - minY + 1,
  tiles: tiles.map((t) => ({
    id: t.typeId,
    x: t.x - minX,
    y: t.y - minY,
    rot: t.rot,
    meeples: meeplesOn(t).map((m) => {
      const [ax, ay] = zoneAnchor(t.typeId, m.zone, t.rot);
      return { p: m.player, x: Math.round(ax), y: Math.round(ay) };
    }),
  })),
};
writeFileSync(new URL("../src/vitrine/plateau.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(`${out.tiles.length} tuiles, ${out.cols}×${out.rows}`);
