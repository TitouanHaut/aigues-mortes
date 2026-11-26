/** Couleurs des pions (DESIGN.md, « Couleurs des meeple »). */
export const PLAYER_COLORS = ["#c4302b", "#2f5fb8", "#2f8a3c", "#e8c22e", "#c77fc4", "#23262a"] as const;
export const PLAYER_COLOR_NAMES = ["Rouge", "Bleu", "Vert", "Jaune", "Rose", "Noir"] as const;
export const DEFAULT_COLORS = [0, 1, 2, 3, 4, 5];

/**
 * Couleur choisie par chaque joueur de la partie affichée (index dans PLAYER_COLORS).
 * Une seule partie est affichée à la fois : Game la fixe avant de dessiner.
 */
let colorOf: number[] = DEFAULT_COLORS;
export function setPlayerColors(colors: number[] | undefined): void {
  colorOf = colors ?? DEFAULT_COLORS;
}

export const colorHex = (c: number): string => PLAYER_COLORS[c % PLAYER_COLORS.length] as string;
export const playerColor = (i: number): string => colorHex(colorOf[i] ?? i);
export const playerColorName = (i: number): string => PLAYER_COLOR_NAMES[(colorOf[i] ?? i) % 6] as string;

export const KIND_LABEL = { route: "Route", ville: "Ville", abbaye: "Abbaye", jardin: "Jardin", pre: "Pré", marchandise: "Marchandises" } as const;
export const ROLE_LABEL = { route: "Voyageur", ville: "Chevalier", abbaye: "Moine", jardin: "Abbé", pre: "Paysan", marchandise: "Marchand" } as const;

/** Les marchandises (extension marchands et bâtisseurs). */
export const GOOD_LABEL = { vin: "Vin", ble: "Blé", tissu: "Tissu" } as const;
