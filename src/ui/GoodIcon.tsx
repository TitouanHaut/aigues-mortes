/** Les marchandises (extension marchands et bâtisseurs) en petits pictogrammes, pour les panneaux. */
import type { Good } from "../engine";
import { GOOD_ART } from "./goodArt";

/** Petit pictogramme d'une marchandise : tonneau, gerbe ou étoffe. */
export function GoodIcon({ good, size = 13 }: { good: Good; size?: number }) {
  return <img src={GOOD_ART[good]} width={size} height={size} alt="" aria-hidden="true" draggable={false} style={{ display: "inline-block", verticalAlign: "middle", objectFit: "contain" }} />;
}
