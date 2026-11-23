/**
 * Tournoi IA contre IA, pour régler les niveaux.
 * Usage : npm run tournoi -- medium hard 10 300
 *         (niveaux, nombre de parties, temps de réflexion de l'IA difficile en ms)
 */
import { type Extension, apply, createGame } from "../src/engine";
import { type AiLevel, chooseTurn, figureAction } from "../src/ai";

const args = process.argv.slice(2).filter((a) => a !== "--");
const levels = [args[0] ?? "medium", args[1] ?? "hard"] as AiLevel[];
const games = Number(args[2] ?? 10);
const budgetMs = Number(args[3] ?? 300);
/** Extensions, par exemple EXT=abbe,riviere. */
const extensions = (process.env.EXT ?? "").split(",").filter(Boolean) as Extension[];

const wins = [0, 0];
const totals = [0, 0];
const think: Record<string, number[]> = {};
for (let g = 0; g < games; g++) {
  // On alterne qui commence.
  const order = g % 2 ? [1, 0] : [0, 1];
  let s = createGame({ players: order.map((i) => levels[i]!), seed: 1000 + g, extensions });
  while (s.phase !== "end") {
    const lvl = levels[order[s.current]!]!;
    const t0 = performance.now();
    const t = chooseTurn(s, lvl, { budgetMs });
    (think[lvl] ??= []).push(performance.now() - t0);
    s = apply(s, { type: "place", ...t.place });
    s = apply(s, figureAction(t));
  }
  const sc = order.map((_, seat) => s.players[seat]!.score);
  const byLevel = [sc[order.indexOf(0)]!, sc[order.indexOf(1)]!];
  totals[0]! += byLevel[0]!;
  totals[1]! += byLevel[1]!;
  if (byLevel[0]! > byLevel[1]!) wins[0]!++;
  else if (byLevel[1]! > byLevel[0]!) wins[1]!++;
  console.log(`partie ${g + 1} : ${levels[0]} ${byLevel[0]} – ${byLevel[1]} ${levels[1]}`);
}
console.log(`\n${levels[0]} : ${wins[0]} victoires, ${(totals[0]! / games).toFixed(1)} pts en moyenne`);
console.log(`${levels[1]} : ${wins[1]} victoires, ${(totals[1]! / games).toFixed(1)} pts en moyenne`);
for (const [l, ts] of Object.entries(think)) {
  console.log(`réflexion ${l} : moyenne ${(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(0)} ms, max ${Math.max(...ts).toFixed(0)} ms`);
}
