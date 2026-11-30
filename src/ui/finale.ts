/**
 * Décompte final, joué pas à pas sur la table 3D.
 * Le moteur évalue toute la fin de partie d'un coup (et rend tous les pions) : on reconstitue ici
 * l'ordre du spectacle (routes, villes, abbayes, puis prés) et, pour chaque pion encore posé,
 * l'étape à laquelle il rentre dans sa réserve.
 */
import { type Action, type GameState, type ScoreEvent, featureInfo } from "../engine";

export interface FinaleMeeple {
  /** Case de la tuile ("x,y"). */
  key: string;
  zone: number;
  player: number;
  /** C'est le prieur ou le grand pion (ils rentrent à leur place, à côté de la réserve). */
  abbot?: boolean;
  big?: boolean;
  builder?: boolean;
  pig?: boolean;
  /** Arrivé en machine volante : son rang parmi ceux de la tuile (PlacedTile.flyers). */
  flyer?: number;
  /** Il rentre une fois l'étape `step` jouée (index dans `events`). */
  step: number;
}

export interface Finale {
  events: ScoreEvent[];
  meeples: FinaleMeeple[];
  /** Nombre d'étapes jouées : les événements 0 à step - 1 sont comptés. */
  step: number;
}

const ORDER = { route: 0, ville: 1, abbaye: 2, jardin: 3, pre: 4, marchandise: 5 } as const;

const sameTiles = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(";") === [...b].sort().join(";");

/** Le décompte de la dernière action, qui a fini la partie (`before` → `next`). */
export function buildFinale(before: GameState, action: Action, next: GameState): Finale {
  const events = next.log.slice(before.log.length).filter((e) => e.final)
    .map((e, i) => ({ e, i }))
    .sort((a, b) => ORDER[a.e.kind] - ORDER[b.e.kind] || a.i - b.i)
    .map(({ e }) => e);

  // Les pions encore posés juste avant l'évaluation finale.
  const candidates: Array<Omit<FinaleMeeple, "step">> = [];
  for (const [key, t] of Object.entries(before.board)) {
    if (t.meeple) {
      const { zone, player, abbot, big, builder, pig } = t.meeple;
      candidates.push({ key, zone, player, abbot, big, builder, pig });
    }
    t.flyers?.forEach((m, flyer) => candidates.push({ key, zone: m.zone, player: m.player, flyer }));
  }
  // Dernier meeple de la partie arrivé en machine volante.
  const flown = before.flights?.at(-1);
  if (action.type === "land" && flown) {
    candidates.push({ key: flown.to, zone: action.zone, player: before.current, flyer: before.board[flown.to]?.flyers?.length ?? 0 });
  }
  if (action.type === "meeple" && before.lastPlaced) {
    const { abbot, big, builder, pig } = action;
    candidates.push({ key: before.lastPlaced, zone: action.zone, player: before.current, abbot, big, builder, pig });
  }

  const meeples: FinaleMeeple[] = [];
  for (const c of candidates) {
    const [x, y] = c.key.split(",").map(Number) as [number, number];
    const info = featureInfo(next, x, y, c.zone);
    // Zone terminée par cette dernière tuile : déjà comptée normalement.
    if (info.complete) continue;
    const step = events.findIndex((e) => e.kind === info.type && sameTiles(e.tiles, info.tiles));
    // Zone qui ne rapporte rien (pas d'événement) : le pion rentre avec la dernière étape.
    meeples.push({ ...c, step: step >= 0 ? step : events.length - 1 });
  }
  return { events, meeples, step: 0 };
}

/** Points d'un joueur affichés pendant le décompte : sans les étapes pas encore jouées. */
export function shownScore(state: GameState, finale: Finale | null, player: number): number {
  const total = state.players[player]?.score ?? 0;
  if (!finale) return total;
  return total - finale.events.slice(finale.step).filter((e) => e.players.includes(player)).reduce((s, e) => s + e.points, 0);
}

/** Pions d'un joueur (prieur à part) encore sur le plateau pendant le décompte (pas encore rendus). */
export function pendingMeeples(finale: Finale | null | undefined, player: number): number {
  return finale ? finale.meeples.filter((m) => m.player === player && !m.abbot && !m.big && !m.builder && !m.pig && m.step >= finale.step).length : 0;
}

/** Le prieur d'un joueur est-il encore sur le plateau pendant le décompte ? */
export function pendingAbbot(finale: Finale | null | undefined, player: number): boolean {
  return Boolean(finale?.meeples.some((m) => m.player === player && m.abbot && m.step >= finale.step));
}

/** Le bâtisseur (ou le cochon) d'un joueur est-il encore sur le plateau pendant le décompte ? */
export function pendingFigure(finale: Finale | null | undefined, player: number, flag: "builder" | "pig"): boolean {
  return Boolean(finale?.meeples.some((m) => m.player === player && m[flag] && m.step >= finale.step));
}

/** Le grand pion d'un joueur est-il encore sur le plateau pendant le décompte ? */
export function pendingBig(finale: Finale | null | undefined, player: number): boolean {
  return Boolean(finale?.meeples.some((m) => m.player === player && m.big && m.step >= finale.step));
}
