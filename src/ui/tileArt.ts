/** URL de l'illustration SVG de chaque type de tuile (design/tiles/base et les extensions). */
const urls = import.meta.glob("../../design/tiles/{base,riviere,abbe,auberges,marchands,ornithopteres}/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const FOLDERS = ["base", "riviere", "auberges", "marchands", "ornithopteres", "abbe"];

export function tileUrl(typeId: string): string {
  for (const f of FOLDERS) {
    const url = urls[`../../design/tiles/${f}/${typeId}.svg`];
    if (url) return url;
  }
  throw new Error(`Illustration manquante : ${typeId}`);
}
