/** Intermède de fin de partie : un bandeau « Fin de la partie », avant le décompte. */
import { Crenels } from "./Crenels";
import { MeepleIcon } from "./Meeple";

/** Durée de l'intermède, en millisecondes. */
export const ENDING_MS = 3000;

export function EndBanner({ colors }: { colors: string[] }) {
  return (
    <div className="end-banner" role="status" aria-live="polite" style={{ "--ending": `${ENDING_MS}ms` } as React.CSSProperties}>
      <div className="end-banner-card">
        <Crenels width={180} />
        <h2>Fin de la partie</h2>
        <p>La dernière tuile est posée. Place au décompte !</p>
        <div className="end-banner-meeples" aria-hidden="true">
          {colors.map((c, i) => (
            <span key={i} style={{ animationDelay: `${600 + i * 110}ms` }}><MeepleIcon color={c} size={30} /></span>
          ))}
        </div>
      </div>
    </div>
  );
}
