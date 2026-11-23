/** Règle en bref, pour l'accueil et la partie. */
import { useEffect } from "react";
import { MeepleIcon } from "./Meeple";
import { ROLE_LABEL } from "./players";

export function Rules({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="rules-title" onClick={onClose}>
      <div className="dialog rules" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })} onClick={(e) => e.stopPropagation()}>
        <h2 id="rules-title">Comment jouer</h2>

        <section>
          <h3>Votre tour</h3>
          <ol>
            <li><strong>Posez la tuile</strong> piochée à côté d'une tuile déjà posée. Chaque bord doit prolonger celui qu'il touche : route contre route, ville contre ville, pré contre pré.</li>
            <li><strong>Posez un pion</strong> si vous le voulez, sur une zone de cette tuile où personne n'en a encore.</li>
            <li>Les zones <strong>terminées</strong> par la tuile rapportent tout de suite, et leurs pions reviennent dans la réserve.</li>
          </ol>
        </section>

        <section>
          <h3>Les zones</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pion</th><th>Terminée</th><th>À la fin, si inachevée</th></tr></thead>
              <tbody>
                <tr><td><Role kind="route" /> sur une route</td><td>1 par tuile</td><td>1 par tuile</td></tr>
                <tr><td><Role kind="ville" /> dans une ville</td><td>2 par tuile et par blason</td><td>1 par tuile et par blason</td></tr>
                <tr><td><Role kind="abbaye" /> dans une abbaye</td><td>9 (entourée de 8 tuiles)</td><td>1 + 1 par tuile autour</td></tr>
                <tr><td><Role kind="pre" lying /> dans un pré</td><td>—</td><td>3 par ville terminée qu'il touche</td></tr>
              </tbody>
            </table>
          </div>
          <p>Un paysan reste dans son pré jusqu'à la fin de la partie.</p>
        </section>

        <section>
          <h3>Plusieurs pions dans une zone</h3>
          <p>
            On ne peut pas poser un pion dans une zone déjà occupée, mais deux zones peuvent se rejoindre
            plus tard. Le joueur qui y a le plus de pions marque les points ; en cas d'égalité, chacun
            marque la totalité.
          </p>
        </section>

        <section>
          <h3>Extension : la rivière</h3>
          <p>
            La partie commence par la source au lieu de la tuile de départ. On pose d'abord les tuiles
            de rivière, chacune dans le prolongement de la précédente, jusqu'au lac ; la rivière ne tourne
            jamais deux fois de suite du même côté. On peut y placer des pions comme d'habitude, sauf sur
            l'eau, qui ne rapporte rien et sépare les prés.
          </p>
        </section>

        <section>
          <h3>Extension : l'abbé et ses jardins</h3>
          <p>
            Chaque joueur reçoit un <strong>abbé</strong>, en plus de ses pions. 8 tuiles portent un
            <strong> jardin</strong>, au milieu d'un pré (et, avec la rivière, une rivière courbe). Au lieu d'un pion, on peut poser son abbé sur la
            tuile qu'on vient de poser, dans une abbaye ou un jardin ; un jardin n'accueille que l'abbé.
            Un jardin compte comme une abbaye : 9 points entouré, sinon 1 + 1 par tuile autour en fin de partie.
          </p>
          <p>
            <strong>Rappeler l'abbé</strong> : au lieu de poser un pion, on peut reprendre son abbé.
            Il rapporte aussitôt 1 point plus 1 par tuile autour de lui, puis revient dans la réserve.
          </p>
        </section>

        <section>
          <h3>Fin de partie</h3>
          <p>Quand la pioche est vide, les zones inachevées et les prés sont comptés. Le plus haut score l'emporte.</p>
        </section>

        <div className="actions">
          <button className="primary" onClick={onClose}>Compris</button>
        </div>
      </div>
    </div>
  );
}

function Role({ kind, lying }: { kind: keyof typeof ROLE_LABEL; lying?: boolean }) {
  return (
    <span className="role">
      <MeepleIcon color="var(--meadow)" size={16} lying={lying} />
      {ROLE_LABEL[kind]}
    </span>
  );
}
