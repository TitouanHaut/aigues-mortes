/** URL de l'illustration SVG de chaque type de tuile (design/tiles/base et les extensions). */
const urls = import.meta.glob("../../design/tiles/{base,riviere,abbe}/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export function tileUrl(typeId: string): string {
  const url = urls[`../../design/tiles/base/${typeId}.svg`] ?? urls[`../../design/tiles/riviere/${typeId}.svg`]
    ?? urls[`../../design/tiles/abbe/${typeId}.svg`];
  if (!url) throw new Error(`Illustration manquante : ${typeId}`);
  return url;
}
