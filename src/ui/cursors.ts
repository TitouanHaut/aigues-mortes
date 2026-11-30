/**
 * Curseurs du jeu, dessinés en SVG : une flèche brun et crème, une flèche dorée pour ce qui se
 * clique, une croix pour déplacer le plateau, et un meeple de la couleur du joueur sur les
 * emplacements de figure. Les curseurs fixes sont aussi déclarés dans styles.css.
 */
import type { FigureKind } from "../engine";
import { figurePath } from "./Meeple";

const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** La figure à poser (meeple, prieur, bâtisseur, cochon ; paysan couché) de la couleur du joueur, pointe au centre. */
export function meepleCursor(color: string, opts: { lying?: boolean; kind?: FigureKind } = {}): string {
  const d = figurePath(opts.kind);
  const lying = opts.lying && opts.kind !== "cochon";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 100 100">`
    + `<g transform="${lying ? "rotate(-90 50 50) " : ""}translate(8 8) scale(.84)">`
    + `<path d="${d}" fill="rgba(0,0,0,.3)" transform="translate(4 6)"/>`
    + `<path d="${d}" fill="${color}" stroke="#fff" stroke-width="8" stroke-linejoin="round" paint-order="stroke"/></g></svg>`;
  return `${url(svg)} 16 16, pointer`;
}
