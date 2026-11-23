/**
 * Progression d'un joueur : ce qu'une partie terminée lui rapporte (statistiques, XP, succès),
 * et son niveau d'après son XP totale. Pur : aucun accès réseau, testable.
 */
import type { AiLevel } from "../ai";
import type { Extension, GameState } from "../engine";

export type GameMode = "ia" | "local" | "online";

export interface GameStats {
  score: number;
  rank: number;
  players: number;
  won: boolean;
  /** Avance sur le deuxième (négative si l'on n'a pas gagné). */
  margin: number;
  route: number;
  ville: number;
  abbaye: number;
  jardin: number;
  pre: number;
  /** Plus grande ville terminée où l'on a marqué (en tuiles). */
  biggestCity: number;
  /** Plus longue route terminée où l'on a marqué (en tuiles). */
  longestRoad: number;
  /** Abbayes terminées (entourées) où l'on a marqué. */
  abbeys: number;
  /** Jardins terminés (entourés) où l'on a marqué. */
  gardens: number;
  /** Niveau de la meilleure IA adverse battue (si l'on a gagné). */
  beatAi: AiLevel | null;
  online: boolean;
  river: boolean;
}

export interface GameContext {
  state: GameState;
  /** Notre place. */
  seat: number;
  /** Qui joue chaque place. */
  seats: Array<"human" | AiLevel>;
  mode: GameMode;
  extensions?: Extension[];
}

const AI_RANK: Record<AiLevel, number> = { easy: 0, medium: 1, hard: 2 };

export function gameStats({ state, seat, seats, mode, extensions = [] }: GameContext): GameStats {
  const me = state.players[seat]!;
  const rank = 1 + state.players.filter((p) => p.score > me.score).length;
  const others = state.players.filter((_, i) => i !== seat).map((p) => p.score);
  const best = others.length ? Math.max(...others) : 0;
  const mine = state.log.filter((e) => e.players.includes(seat) && !e.final);
  const size = (kind: string) => Math.max(0, ...mine.filter((e) => e.kind === kind).map((e) => e.tiles.length));
  const won = rank === 1;
  const ais = seats.filter((s, i): s is AiLevel => i !== seat && s !== "human");
  const beatAi = won && ais.length ? ais.reduce((a, b) => (AI_RANK[b] > AI_RANK[a] ? b : a)) : null;
  return {
    score: me.score,
    rank,
    players: state.players.length,
    won,
    margin: me.score - best,
    route: me.breakdown.route,
    ville: me.breakdown.ville,
    abbaye: me.breakdown.abbaye,
    jardin: me.breakdown.jardin ?? 0,
    pre: me.breakdown.pre,
    biggestCity: size("ville"),
    longestRoad: size("route"),
    abbeys: mine.filter((e) => e.kind === "abbaye" && !e.recall).length,
    gardens: mine.filter((e) => e.kind === "jardin" && !e.recall).length,
    beatAi,
    online: mode === "online",
    river: extensions.includes("riviere"),
  };
}

/** XP de la partie elle-même (sans les succès). */
export function gameXp(s: GameStats): number {
  let xp = 25 + Math.min(s.score, 200);
  if (s.won) xp += 40 + 20 * Math.max(0, s.players - 2);
  else if (s.rank === 2 && s.players >= 3) xp += 15;
  if (s.beatAi) xp += { easy: 0, medium: 20, hard: 50 }[s.beatAi];
  if (s.online) xp += 15;
  return xp;
}

/** XP de chaque succès débloqué. */
export const ACHIEVEMENT_XP = 50;

/** Ce que l'on sait de l'historique, cette partie comprise. */
export interface History {
  games: number;
  wins: number;
}

export interface Achievement {
  code: string;
  title: string;
  description: string;
  check: (s: GameStats, h: History) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { code: "premiere-partie", title: "Première pierre", description: "Terminer une partie.", check: (_, h) => h.games >= 1 },
  { code: "victoire", title: "Première victoire", description: "Gagner une partie.", check: (s) => s.won },
  { code: "dix-parties", title: "Habitué", description: "Terminer 10 parties.", check: (_, h) => h.games >= 10 },
  { code: "cinquante-parties", title: "Pilier de la cité", description: "Terminer 50 parties.", check: (_, h) => h.games >= 50 },
  { code: "dix-victoires", title: "Conquérant", description: "Gagner 10 parties.", check: (_, h) => h.wins >= 10 },
  { code: "cent-points", title: "Centenaire", description: "Marquer 100 points dans une partie.", check: (s) => s.score >= 100 },
  { code: "grande-ville", title: "Bâtisseur", description: "Terminer une ville d'au moins 8 tuiles.", check: (s) => s.biggestCity >= 8 },
  { code: "longue-route", title: "Grand chemin", description: "Terminer une route d'au moins 6 tuiles.", check: (s) => s.longestRoad >= 6 },
  { code: "trois-abbayes", title: "Recueillement", description: "Terminer 3 abbayes dans une partie.", check: (s) => s.abbeys >= 3 },
  { code: "prairies", title: "Seigneur des prés", description: "Marquer 20 points de prés dans une partie.", check: (s) => s.pre >= 20 },
  { code: "ecrasant", title: "Sans appel", description: "Gagner avec au moins 30 points d'avance.", check: (s) => s.won && s.margin >= 30 },
  { code: "ia-difficile", title: "Stratège", description: "Battre une IA difficile.", check: (s) => s.beatAi === "hard" },
  { code: "jardinier", title: "Jardinier", description: "Terminer un jardin (extension de l'abbé).", check: (s) => s.gardens >= 1 },
  { code: "en-ligne", title: "Entre amis", description: "Terminer une partie en ligne.", check: (s) => s.online },
  { code: "riviere", title: "Au fil de l'eau", description: "Terminer une partie avec la rivière.", check: (s) => s.river },
  { code: "grande-tablee", title: "Grande tablée", description: "Terminer une partie à 5 joueurs ou plus.", check: (s) => s.players >= 5 },
];

/** Les succès que cette partie débloque (ceux déjà obtenus exclus). */
export function newAchievements(s: GameStats, h: History, owned: ReadonlySet<string>): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !owned.has(a.code) && a.check(s, h));
}

/** XP pour passer du niveau `level` au suivant : 100, puis 50 de plus à chaque niveau. */
export const levelCost = (level: number) => 100 + 50 * (level - 1);

/** Niveau atteint avec cette XP, et l'avancée vers le suivant. */
export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1, rest = Math.max(0, Math.floor(xp));
  while (rest >= levelCost(level)) { rest -= levelCost(level); level++; }
  return { level, into: rest, need: levelCost(level) };
}
