/**
 * Évaluation heuristique d'une position, du point de vue d'un joueur :
 * points marqués + valeur probable des zones où il est majoritaire + pions en réserve,
 * moins la même chose pour les adversaires.
 */
import { type Feature, GOODS, type GameState, find, majority, surroundingCount } from "../engine";

export interface Weights {
  /** Valeur d'un pion en réserve en début de partie (décroît avec la pioche). */
  reserve: number;
  /** Part de l'adversaire le plus fort (le reste : moyenne des adversaires). */
  maxOpponent: number;
}

export const DEFAULT_WEIGHTS: Weights = { reserve: 1.6, maxOpponent: 0.5 };

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Points attendus d'une zone non évaluée, compte tenu de ce qui reste dans la pioche. */
export function expectedValue(state: GameState, root: string, f: Feature): number {
  const left = state.deck.length;
  const supply = clamp01(left / 20);
  switch (f.type) {
    case "riviere":
      return 0;
    case "route": {
      // Une route ouverte peut encore s'allonger un peu.
      const growth = f.open > 0 ? 0.4 * f.open * supply : 0;
      if (!f.inn) return f.tiles.length + growth;
      // Taverne : 2 par tuile si elle se termine, rien sinon.
      const p = f.open === 0 ? 1 : clamp01(1 - 0.25 * (f.open - 1)) * clamp01(left / (4 * f.open));
      return 2 * (f.tiles.length + growth) * p;
    }
    case "ville": {
      const base = f.tiles.length + f.shields;
      const p = clamp01(1 - 0.22 * (f.open - 1)) * clamp01(left / (6 * f.open));
      const growth = f.open > 0 ? 0.5 * f.open * supply : 0;
      // Collégiale : 3 par tuile et par blason si elle se termine, rien sinon.
      if (f.cathedral) return 3 * (base + growth) * p;
      return base + growth + base * p;
    }
    case "abbaye":
    case "jardin": {
      const [x, y] = root.split("#")[0]!.split(",").map(Number) as [number, number];
      const around = surroundingCount(state.board, x, y);
      return 1 + around + (8 - around) * 0.85 * clamp01(left / (2.5 * (8 - around) + 4));
    }
    case "pre": {
      let done = 0, open = 0;
      const seen = new Set<string>();
      for (const c of f.cities) {
        const r = find(state.features, c);
        if (seen.has(r)) continue;
        seen.add(r);
        const city = state.features.data[r] as Feature;
        if (city.done || city.open === 0) done++;
        else open += clamp01(1 - 0.22 * (city.open - 1)) * clamp01(left / (6 * city.open));
      }
      return 3 * done + 3 * 0.8 * open;
    }
  }
}

/** Valeur totale (actuelle + attendue) de chaque joueur. */
export function playerValues(state: GameState, w: Weights = DEFAULT_WEIGHTS): number[] {
  const values = state.players.map((p) => p.score);
  if (state.phase === "end") return values;
  const reserve = w.reserve * clamp01(state.deck.length / 50);
  state.players.forEach((p, i) => {
    // Les derniers pions sont plus précieux : sans pion, on ne peut plus rien prendre.
    values[i]! += reserve * p.meeples + (p.meeples === 0 ? -2 * reserve : 0);
    // Le prieur en réserve vaut un peu : il pourra prendre une abbaye ou un jardin.
    values[i]! += 0.8 * reserve * p.abbots;
    // Le grand pion vaut un peu plus qu'un pion : il emporte les majorités.
    values[i]! += 1.5 * reserve * p.bigs;
    // Bâtisseur et cochon en réserve : de quoi gagner un tour ou des points de pré plus tard.
    values[i]! += 0.6 * reserve * ((p.builders ?? 0) + (p.pigs ?? 0));
  });
  // Marchandises : 10 points par sorte à qui en a le plus, d'autant plus sûrs que l'avance est grande.
  if (state.trades) {
    for (const g of GOODS) {
      state.players.forEach((p, i) => {
        if (!p.goods[g]) return;
        const best = Math.max(0, ...state.players.filter((_, j) => j !== i).map((o) => o.goods[g]));
        values[i]! += 10 * clamp01(0.5 + 0.25 * (p.goods[g] - best));
      });
    }
  }
  // Tour en plus du bâtisseur, à jouer tout de suite.
  if (state.bonus && state.phase === "tile") values[state.current]! += 4;
  for (const root of Object.keys(state.features.data)) {
    const f = state.features.data[root] as Feature;
    if (f.done || !f.meeples.length) continue;
    const leaders = majority(f.meeples);
    const v = expectedValue(state, root, f);
    for (const p of leaders) {
      values[p]! += v;
      // Cochon dans le pré : 4 au lieu de 3 par ville.
      if (f.type === "pre" && f.meeples.some((m) => m.pig && m.player === p)) values[p]! += v / 3;
    }
    // Bâtisseur dans une route ou une ville encore ouverte : chance de rejouer.
    if (f.open > 0) for (const m of f.meeples) if (m.builder) values[m.player]! += 3 * clamp01(state.deck.length / 15);
  }
  return values;
}

/** Note de la position pour `me` (plus c'est haut, mieux c'est). */
export function evaluate(state: GameState, me: number, w: Weights = DEFAULT_WEIGHTS): number {
  const v = playerValues(state, w);
  const others = v.filter((_, i) => i !== me);
  if (!others.length) return v[me]!;
  const max = Math.max(...others);
  const mean = others.reduce((a, b) => a + b, 0) / others.length;
  return v[me]! - (w.maxOpponent * max + (1 - w.maxOpponent) * mean);
}
