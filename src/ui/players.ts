/** Couleurs des pions (DESIGN.md, « Couleurs des meeple »), dans l'ordre des joueurs. */
export const PLAYER_COLORS = ["#c4302b", "#2f5fb8", "#2f8a3c", "#e8c22e", "#c77fc4", "#23262a"] as const;
export const PLAYER_COLOR_NAMES = ["Rouge", "Bleu", "Vert", "Jaune", "Rose", "Noir"] as const;

export const playerColor = (i: number): string => PLAYER_COLORS[i % PLAYER_COLORS.length] as string;

export const KIND_LABEL = { route: "Route", ville: "Ville", abbaye: "Abbaye", pre: "Pré" } as const;
export const ROLE_LABEL = { route: "Voyageur", ville: "Chevalier", abbaye: "Moine", pre: "Paysan" } as const;
