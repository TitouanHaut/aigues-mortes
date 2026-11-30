/**
 * Exemples de la règle, joués par le moteur : tuiles imposées, coups imposés. Ce qui est montré
 * (plateau, pions) et les points annoncés sortent donc de vraies parties, et un test vérifie
 * qu'ils restent justes si les règles changent.
 */
import { type Action, type Extension, type GameState, apply, createGame, featureInfo, tileType } from "../engine";

export type RulesTab = "base" | "riviere" | "abbe" | "auberges" | "marchands" | "ornithopteres";

export interface Example {
  tab: RulesTab;
  title: string;
  /** Ce qu'il faut regarder. */
  text: string;
  extensions?: Extension[];
  /** Pioche imposée (après la tuile de départ). */
  deck: string[];
  /** Coups joués, dans l'ordre (Rouge, puis Bleu, puis Rouge…). */
  moves: Action[];
  /** Le résultat, à partir de l'état montré (`shown`) et de l'état après le dernier coup (`after`). */
  result: (shown: GameState, after: GameState) => string;
}

/** Les deux joueurs des exemples. */
export const EXAMPLE_PLAYERS = ["Rouge", "Bleu"];

const place = (x: number, y: number, rot = 0): Action => ({ type: "place", x, y, rot });
const pass: Action = { type: "pass" };
const meeple = (zone: number, extra: { abbot?: boolean; big?: boolean; builder?: boolean; pig?: boolean } = {}): Action => ({ type: "meeple", zone, ...extra });
const zoneOf = (id: string, type: string, nth = 0) => tileType(id).zones.map((z, i) => (z.type === type ? i : -1)).filter((i) => i >= 0)[nth]!;
const pts = (n: number) => `${n} point${n > 1 ? "s" : ""}`;

/** Points marqués par le dernier coup, par joueur. */
function gained(shown: GameState, after: GameState): number[] {
  return after.players.map((p, i) => p.score - shown.players[i]!.score);
}

const CURVE = "route-courbe_PPRR";
const STRAIGHT = "route-droite_RPRP";
const ABBEY_ROAD = "abbaye-route_PPRP";
const CAP = "ville-1-cote_VPPP";
const GARDEN_CURVE = "route-courbe-jardin_PPRR";
const INN_CURVE = "auberge-route-courbe_PPRR";
const CATHEDRAL = "cathedrale_VVVV";
const ABBEY = "abbaye_PPPP";
const WINE_BAND = "ville-traversante-vin_PVPV";
/** Route droite, machine volante vers l'ouest (extension les ornithoptères). */
const FLYER = "orni-route-droite_PRPR";
/** Le pré au nord d'une route droite posée est-ouest. */
const NORTH_FIELD = 2;

export const EXAMPLES: Example[] = [
  // ---------- jeu de base ----------
  {
    tab: "base",
    title: "Une ville terminée",
    text: "Rouge pose une ville qui ferme celle de la tuile de départ, et y met un chevalier. La ville est complète : 2 tuiles, 2 points chacune.",
    deck: [CAP, CURVE],
    moves: [place(0, -1, 2), meeple(0)],
    result: (s, a) => `Rouge marque ${pts(gained(s, a)[0]!)}, et son chevalier revient dans sa réserve.`,
  },
  {
    tab: "base",
    title: "Un paysan en fin de partie",
    text: "Rouge couche un paysan dans le pré au nord de la route, qui touche la ville de départ. Bleu ferme ensuite cette ville.",
    deck: [STRAIGHT, CAP],
    moves: [place(1, 0, 1), meeple(zoneOf(STRAIGHT, "pre", 1)), place(0, -1, 2), pass],
    result: (s, a) => `La pioche est vide : le pré de Rouge touche une ville terminée, il marque ${pts(gained(s, a)[0]!)}.`,
  },

  // ---------- rivière ----------
  {
    tab: "riviere",
    title: "La rivière se pose d'abord",
    text: "La partie commence par la source. Chaque tuile de rivière prolonge la précédente, jusqu'au lac. On peut y poser des meeples comme d'habitude, sauf sur l'eau.",
    extensions: ["riviere"],
    deck: ["riviere-droite_APAP", "riviere-courbe_APPA", "riviere-lac_APPP"],
    moves: [place(0, 1, 0), pass, place(0, 2, 0), pass, place(-1, 2, 1)],
    result: () => "Le lac ferme la rivière ; on continue avec les tuiles du jeu de base.",
  },

  {
    tab: "riviere",
    title: "Un pont sur la rivière",
    text: "Rouge pose un voyageur sur la route qui franchit la rivière par un pont. L'eau ne coupe pas la route, mais elle sépare les prés : cette tuile en a quatre.",
    extensions: ["riviere"],
    deck: ["riviere-pont_ARAR", "riviere-lac_APPP"],
    moves: [place(0, 1, 0), meeple(zoneOf("riviere-pont_ARAR", "route")), place(0, 2, 0)],
    result: (s) => {
      const info = featureInfo(s, 0, 1, zoneOf("riviere-pont_ARAR", "route"));
      return `La route n'a encore qu'une tuile : elle vaut ${pts(info.finalPoints)} pour l'instant, et s'allongera avec le jeu de base.`;
    },
  },

  // ---------- prieur ----------
  {
    tab: "abbe",
    title: "Le prieur dans un jardin",
    text: "Rouge pose une tuile avec un jardin et y met son prieur : seul le prieur peut aller dans un jardin. Deux tours plus tard, au lieu de poser un meeple, il le rappelle.",
    extensions: ["abbe"],
    deck: [GARDEN_CURVE, "abbaye_PPPP", STRAIGHT],
    moves: [place(0, 1, 0), meeple(zoneOf(GARDEN_CURVE, "jardin"), { abbot: true }), place(1, 1, 0), pass, place(1, 0, 1), { type: "recall", tile: "0,1" }],
    result: (s, a) => `Le jardin est entouré de 3 tuiles : Rouge marque tout de suite ${pts(gained(s, a)[0]!)} (1 pour le jardin, 1 par tuile autour) et reprend son prieur.`,
  },
  {
    tab: "abbe",
    title: "Le prieur dans une abbaye",
    text: "Le prieur peut aussi aller dans une abbaye, comme un moine. Si elle finit entourée de 8 tuiles, elle rapporte 9 points, comme d'habitude.",
    extensions: ["abbe"],
    deck: ["abbaye_PPPP", STRAIGHT, "abbaye_PPPP", CURVE],
    moves: [place(0, 1, 0), meeple(0, { abbot: true }), place(1, 0, 1), pass, place(1, 1, 0)],
    result: (s) => {
      const info = featureInfo(s, 0, 1, 0);
      return `L'abbaye a ${info.around} tuiles autour : en fin de partie, le prieur rapporterait ${pts(info.finalPoints)} ; entourée de 8, elle en rapportera 9.`;
    },
  },

  // ---------- tavernes et collégiales ----------
  {
    tab: "auberges",
    title: "Une route avec taverne, terminée",
    text: "Rouge met un voyageur sur la route qui passe par la taverne. Les deux bouts de la route s'arrêtent à une abbaye : la route est terminée.",
    extensions: ["auberges"],
    deck: [INN_CURVE, ABBEY_ROAD, ABBEY_ROAD],
    moves: [place(1, 0, 0), meeple(zoneOf(INN_CURVE, "route")), place(-1, 0, 3), pass, place(1, 1, 2), pass],
    result: (s, a) => `La route a 4 tuiles : avec la taverne, Rouge marque ${pts(gained(s, a)[0]!)} (2 par tuile au lieu de 1).`,
  },
  {
    tab: "auberges",
    title: "Une route avec taverne, inachevée",
    text: "La même route, mais la pioche est vide avant qu'elle soit terminée.",
    extensions: ["auberges"],
    deck: [INN_CURVE, ABBEY_ROAD],
    moves: [place(1, 0, 0), meeple(zoneOf(INN_CURVE, "route")), place(-1, 0, 3), pass],
    result: (s, a) => `Fin de partie : la route n'est pas terminée, la taverne ne rapporte rien. Rouge marque ${pts(gained(s, a)[0]!)} pour elle.`,
  },
  {
    tab: "auberges",
    title: "Une ville avec collégiale",
    text: "Rouge pose la collégiale contre la ville de départ et y met un chevalier. Il faut fermer la ville sur ses quatre côtés.",
    extensions: ["auberges"],
    deck: [CATHEDRAL, CAP, CAP, CAP],
    moves: [place(0, -1, 0), meeple(0), place(1, -1, 3), pass, place(-1, -1, 1), pass, place(0, -2, 2), pass],
    result: (s, a) => `La ville est terminée : 5 tuiles, 3 points chacune avec la collégiale. Rouge marque ${pts(gained(s, a)[0]!)}. Inachevée, elle n'aurait rien rapporté.`,
  },
  {
    tab: "auberges",
    title: "Le grand meeple compte pour deux",
    text: "Rouge met son grand meeple sur la route de départ, Bleu un meeple sur une autre route. Les deux routes se rejoignent.",
    extensions: ["auberges"],
    deck: [STRAIGHT, STRAIGHT, CURVE, CURVE],
    moves: [place(1, 0, 1), meeple(zoneOf(STRAIGHT, "route"), { big: true }), place(1, 1, 1), meeple(zoneOf(STRAIGHT, "route")), place(2, 0, 0), pass, place(2, 1, 1)],
    result: (s) => {
      const info = featureInfo(s, 2, 1, zoneOf(CURVE, "route"));
      const lead = info.leaders.map((p) => EXAMPLE_PLAYERS[p]).join(" et ");
      return `Rouge a 2 (son grand meeple), Bleu 1 : quand la route sera comptée, seul ${lead} marquera.`;
    },
  },

  // ---------- sel et négoce ----------
  {
    tab: "marchands",
    title: "Des marchandises pour qui ferme la ville",
    text: "Rouge prolonge la ville de départ avec une ville où l'on fait du vin, et y met un chevalier. Bleu ferme la ville.",
    extensions: ["marchands"],
    deck: [WINE_BAND, CAP],
    moves: [place(0, -1, 1), meeple(0), place(0, -2, 2), pass],
    result: (s, a) => `Rouge, majoritaire, marque ${pts(gained(s, a)[0]!)}. Bleu a fermé la ville : il prend ${a.players[1]!.goods.vin} jeton de vin, même sans chevalier.`,
  },
  {
    tab: "marchands",
    title: "Le bâtisseur fait rejouer",
    text: "Rouge a un voyageur sur la route et y a posé son bâtisseur. Il prolonge encore cette route.",
    extensions: ["marchands"],
    deck: [STRAIGHT, ABBEY, STRAIGHT, ABBEY, STRAIGHT, CURVE],
    moves: [place(1, 0, 1), meeple(0), place(0, 1, 0), pass, place(2, 0, 1), meeple(0, { builder: true }), place(1, 1, 0), pass, place(3, 0, 1), pass],
    result: (_, a) => a.current === 0 && a.bonus
      ? "Rouge rejoue aussitôt un tour complet. Si ce tour-là prolonge encore la route, il n'en gagne pas un troisième."
      : "Rouge ne rejoue pas.",
  },
  {
    tab: "marchands",
    title: "Le cochon dans le pré",
    text: "Rouge a un paysan dans le pré au nord de la route et y ajoute son cochon. Bleu ferme ensuite la ville que ce pré touche.",
    extensions: ["marchands"],
    deck: [STRAIGHT, ABBEY, STRAIGHT, CAP],
    moves: [place(1, 0, 1), meeple(NORTH_FIELD), place(0, 1, 0), pass, place(2, 0, 1), meeple(NORTH_FIELD, { pig: true }), place(0, -1, 2), pass],
    result: (s, a) => `Fin de partie : le pré touche une ville terminée. Avec son cochon, Rouge marque ${pts(gained(s, a)[0]!)} au lieu de 3.`,
  },

  // ---------- les ornithoptères ----------
  {
    tab: "ornithopteres",
    title: "Atterrir sur une route occupée",
    text: "Rouge a un voyageur sur la route. Bleu pose une machine volante au bout, flèche vers l'ouest, et y fait monter un meeple.",
    extensions: ["ornithopteres"],
    deck: [STRAIGHT, FLYER, ABBEY],
    moves: [place(1, 0, 1), meeple(0), place(2, 0, 0), { type: "fly" }, { type: "land", zone: 0 }],
    result: (_, a) => {
      const roll = a.flights!.at(-1)!.roll;
      const lead = featureInfo(a, 1, 0, 0).leaders.map((p) => EXAMPLE_PLAYERS[p]).join(" et ");
      return `Le dé donne ${roll} : Bleu atterrit ${roll} tuile plus loin, sur la route de Rouge, même occupée. Ils sont à égalité (${lead}) : chacun marquera la route.`;
    },
  },
  {
    tab: "ornithopteres",
    title: "Rien où se poser",
    text: "Rouge pose une machine volante à l'est de la tuile de départ, flèche vers l'ouest, et y fait monter un meeple.",
    extensions: ["ornithopteres"],
    deck: [ABBEY, ABBEY, FLYER],
    moves: [place(0, 1, 0), pass, place(1, 1, 0), pass, place(1, 0, 0), { type: "fly" }],
    result: (_, a) => {
      const f = a.flights!.at(-1)!;
      return `Le dé donne ${f.roll} : ${f.roll} tuile${f.roll > 1 ? "s" : ""} vers l'ouest, il n'y a ${f.landed === null ? "pas de tuile où se poser" : "une tuile"}. Le meeple retourne dans la réserve de Rouge et son tour s'arrête là.`;
    },
  },
];

export interface PlayedExample {
  /** L'état montré : juste avant le dernier coup (le pion est encore là). */
  shown: GameState;
  after: GameState;
  result: string;
  /** Le pion posé par le dernier coup, à dessiner sur l'état montré (il a pu rentrer aussitôt). */
  placed: { key: string; zone: number; player: number; abbot?: boolean; big?: boolean; builder?: boolean; pig?: boolean; flyer?: boolean } | null;
}

/** Joue un exemple ; l'état montré est celui d'avant le dernier coup, sauf si c'est une tuile. */
export function playExample(ex: Example): PlayedExample {
  let s = createGame({ players: EXAMPLE_PLAYERS, seed: 1, deck: ex.deck, extensions: ex.extensions });
  let shown = s;
  let placed: PlayedExample["placed"] = null;
  ex.moves.forEach((m, i) => {
    const last = i === ex.moves.length - 1;
    if (last && m.type !== "place") shown = s;
    if (last && m.type === "meeple" && s.lastPlaced) placed = { key: s.lastPlaced, zone: m.zone, player: s.current, abbot: m.abbot, big: m.big, builder: m.builder, pig: m.pig };
    if (last && m.type === "land" && s.flights?.length) placed = { key: s.flights.at(-1)!.to, zone: m.zone, player: s.current, flyer: true };
    s = apply(s, m);
    if (last && m.type === "place") shown = s;
  });
  return { shown, after: s, result: ex.result(shown, s), placed };
}
