/** Écran de nouvelle partie : nombre de joueurs et noms (tous humains, même écran). */
import { useState } from "react";
import { MeepleIcon } from "./Meeple";
import { PLAYER_COLOR_NAMES, playerColor } from "./players";

const DEFAULT_NAMES = ["Joueur 1", "Joueur 2", "Joueur 3", "Joueur 4", "Joueur 5", "Joueur 6"];

export function Setup({ onStart }: { onStart: (names: string[]) => void }) {
  const [count, setCount] = useState(2);
  const [names, setNames] = useState(DEFAULT_NAMES);

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    onStart(names.slice(0, count).map((n, i) => n.trim() || (DEFAULT_NAMES[i] as string)));
  };

  return (
    <main className="setup">
      <form className="setup-card" onSubmit={start}>
        <h1>Aigues-Mortes</h1>
        <p className="lede">Partie à plusieurs sur le même écran.</p>

        <fieldset>
          <legend>Nombre de joueurs</legend>
          <div className="counts">
            {[2, 3, 4, 5, 6].map((n) => (
              <button type="button" key={n} className={n === count ? "on" : ""} aria-pressed={n === count} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Noms</legend>
          <ol className="names">
            {names.slice(0, count).map((n, i) => (
              <li key={i}>
                <MeepleIcon color={playerColor(i)} size={22} />
                <input
                  value={n}
                  maxLength={20}
                  aria-label={`Nom du joueur ${i + 1} (${PLAYER_COLOR_NAMES[i]})`}
                  onChange={(e) => setNames(names.map((m, j) => (j === i ? e.target.value : m)))}
                />
              </li>
            ))}
          </ol>
        </fieldset>

        <button className="primary big" type="submit">Commencer</button>
      </form>
    </main>
  );
}
