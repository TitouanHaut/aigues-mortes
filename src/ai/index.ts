/**
 * Joueurs IA. Ils n'utilisent que l'API du moteur et ne lisent jamais l'ordre de la pioche :
 * avant de simuler, la pioche est remélangée (seul son contenu est connu).
 */
import {
  type Action,
  type GameState,
  type Placement,
  apply,
  applyInPlace,
  cloneState,
  createRng,
  legalAbbot,
  legalBig,
  legalBuilder,
  legalMeeples,
  legalPig,
  legalPlacements,
  legalRecall,
  reshuffleDeck,
} from "../engine";
import { evaluate } from "./evaluate";

export type AiLevel = "easy" | "medium" | "hard";

export const AI_LABEL: Record<AiLevel, string> = { easy: "facile", medium: "moyenne", hard: "difficile" };

/**
 * Un tour complet : où poser la tuile, puis le pion (null = sans pion).
 * Extension de l'abbé : `abbot` si le pion posé est l'abbé, `recall` pour rappeler l'abbé (sans pion).
 */
export interface Turn {
  place: Placement;
  meeple: number | null;
  abbot?: boolean;
  /** Le pion posé est le grand pion (extension auberges et cathédrales). */
  big?: boolean;
  /** Le bâtisseur, le cochon (extension marchands et bâtisseurs). */
  builder?: boolean;
  pig?: boolean;
  recall?: string;
}

/** Ce que fait le joueur après sa tuile : poser un pion ou l'abbé, rappeler l'abbé, ou passer. */
export type Figure = Pick<Turn, "meeple" | "abbot" | "big" | "builder" | "pig" | "recall">;

export function figureAction(f: Figure): Action {
  if (f.recall) return { type: "recall", tile: f.recall };
  if (f.meeple === null) return { type: "pass" };
  if (f.abbot) return { type: "meeple", zone: f.meeple, abbot: true };
  if (f.builder) return { type: "meeple", zone: f.meeple, builder: true };
  if (f.pig) return { type: "meeple", zone: f.meeple, pig: true };
  return f.big ? { type: "meeple", zone: f.meeple, big: true } : { type: "meeple", zone: f.meeple };
}

/** Tous les choix possibles après la pose de la tuile (passer compris, en premier). */
export function figureChoices(placed: GameState): Figure[] {
  const out: Figure[] = [{ meeple: null }];
  for (const z of legalMeeples(placed)) out.push({ meeple: z });
  for (const z of legalBig(placed)) out.push({ meeple: z, big: true });
  for (const z of legalAbbot(placed)) out.push({ meeple: z, abbot: true });
  for (const z of legalBuilder(placed)) out.push({ meeple: z, builder: true });
  for (const z of legalPig(placed)) out.push({ meeple: z, pig: true });
  const r = legalRecall(placed);
  if (r) out.push({ meeple: null, recall: r });
  return out;
}

export interface ThinkOptions {
  /** Graine du hasard de l'IA (par défaut, dérivée de l'état). */
  seed?: number;
  /** Temps de réflexion de l'IA difficile, en millisecondes. */
  budgetMs?: number;
}

export function chooseTurn(state: GameState, level: AiLevel, opts: ThinkOptions = {}): Turn {
  if (state.phase !== "tile" || !state.tile) throw new Error("L'IA ne joue qu'en début de tour.");
  const rng = createRng(opts.seed ?? state.seed * 31 + state.turn * 7919);
  switch (level) {
    case "easy":
      return easyTurn(state, rng);
    case "medium":
      return rankTurns(state)[0]!.turn;
    case "hard":
      return hardTurn(state, rng, opts.budgetMs ?? 900);
  }
}

/** État où la pioche est remélangée et l'historique vidé : ce que l'IA a le droit de savoir. */
export function determinize(state: GameState, rng: () => number): GameState {
  return { ...cloneState({ ...state, log: [] }), deck: reshuffleDeck(state.deck, Math.floor(rng() * 2 ** 31)) };
}

// ---------- facile ----------

function easyTurn(state: GameState, rng: () => number): Turn {
  const legal = legalPlacements(state);
  const place = legal[Math.floor(rng() * legal.length)]!;
  const choices = figureChoices(apply(state, { type: "place", ...place })).slice(1);
  // Légère préférence pour poser un pion.
  const pick = choices.length && rng() < 0.6 ? choices[Math.floor(rng() * choices.length)]! : { meeple: null };
  return { place, ...pick };
}

// ---------- moyen ----------

export interface RankedTurn {
  turn: Turn;
  score: number;
}

/** Tous les tours possibles, notés par l'heuristique, du meilleur au moins bon. */
export function rankTurns(state: GameState, placements = legalPlacements(state)): RankedTurn[] {
  const me = state.current;
  const base: GameState = { ...state, log: [] };
  const out: RankedTurn[] = [];
  for (const place of placements) {
    const placed = apply(base, { type: "place", ...place });
    for (const fig of figureChoices(placed)) {
      const after = applyInPlace(cloneState(placed), figureAction(fig));
      out.push({ turn: { place, ...fig }, score: evaluate(after, me) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------- difficile ----------

const playTurn = (s: GameState, t: Turn): GameState => {
  applyInPlace(s, { type: "place", ...t.place });
  return applyInPlace(s, figureAction(t));
};

/** Politique rapide des simulations : la meilleure parmi quelques poses tirées au hasard. */
function rolloutTurn(s: GameState, rng: () => number): Turn {
  const legal = legalPlacements(s);
  const sample: Placement[] = [];
  for (let i = 0; i < Math.min(4, legal.length); i++) sample.push(legal[Math.floor(rng() * legal.length)]!);
  return rankTurns(s, sample)[0]!.turn;
}

/**
 * Recherche Monte-Carlo : les meilleurs tours selon l'heuristique sont comparés
 * en simulant la suite de la partie sur environ un tour de table (pioche remélangée
 * à chaque simulation, adversaires joués par une politique rapide), puis en évaluant
 * la position atteinte. Tous les candidats sont simulés avec les mêmes tirages, ce qui
 * rend la comparaison bien plus fiable ; les moins bons sont éliminés au fil des tours.
 */
function hardTurn(state: GameState, rng: () => number, budgetMs: number): Turn {
  let alive = rankTurns(state).slice(0, 10).map((r) => ({ turn: r.turn, total: 0 }));
  if (alive.length === 1) return alive[0]!.turn;
  const me = state.current;
  const depth = Math.min(state.players.length + 1, 6);
  const deadline = performance.now() + budgetMs;
  let rounds = 0;
  let nextCut = 4;
  while (rounds < 2 || (performance.now() < deadline && rounds < 400)) {
    const seed = Math.floor(rng() * 2 ** 31);
    for (const c of alive) {
      const r = createRng(seed);
      const s = playTurn(determinize(state, r), c.turn);
      for (let d = 0; d < depth && s.phase === "tile"; d++) playTurn(s, rolloutTurn(s, r));
      c.total += evaluate(s, me);
    }
    rounds++;
    if (rounds === nextCut && alive.length > 2) {
      alive = alive.sort((a, b) => b.total - a.total).slice(0, Math.ceil(alive.length / 2));
      nextCut *= 2;
    }
  }
  return alive.reduce((a, b) => (b.total > a.total ? b : a)).turn;
}
