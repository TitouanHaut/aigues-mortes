/** URL de l'illustration SVG de chaque type de tuile (design/tiles/base). */
const urls = import.meta.glob("../../design/tiles/base/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export function tileUrl(typeId: string): string {
  const url = urls[`../../design/tiles/base/${typeId}.svg`];
  if (!url) throw new Error(`Illustration manquante : ${typeId}`);
  return url;
}
