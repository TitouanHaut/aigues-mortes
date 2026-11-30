/**
 * URL de l'illustration de chaque type de tuile. Les illustrations peintes
 * (design/tiles/<dossier>/jeu/*.webp, préparées par scripts/tuiles-png.py) passent
 * avant les SVG ; une tuile sans version peinte garde son SVG.
 */
const svgs = import.meta.glob("../../design/tiles/{base,riviere,abbe,auberges,marchands,ornithopteres}/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const painted = import.meta.glob("../../design/tiles/*/jeu/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const FOLDERS = ["base", "riviere", "auberges", "marchands", "ornithopteres", "abbe"];

/** La tuile a sa propre illustration peinte (et pas seulement un SVG). */
export const isPainted = (typeId: string): boolean =>
  FOLDERS.some((f) => painted[`../../design/tiles/${f}/jeu/${typeId}.webp`] !== undefined);

export function tileUrl(typeId: string): string {
  for (const f of FOLDERS) {
    const url = painted[`../../design/tiles/${f}/jeu/${typeId}.webp`] ?? svgs[`../../design/tiles/${f}/${typeId}.svg`];
    if (url) return url;
  }
  throw new Error(`Illustration manquante : ${typeId}`);
}
