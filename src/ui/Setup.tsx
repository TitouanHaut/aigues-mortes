/** Écran de nouvelle partie : nombre de joueurs, puis pour chacun son nom et qui le joue (humain ou IA). */
import { useState } from "react";
import { AI_LABEL } from "../ai";
import { MeepleIcon } from "./Meeple";
import { PLAYER_COLOR_NAMES, playerColor } from "./players";
import type { Seat } from "./save";

const HUMAN_NAMES = ["Joueur 1", "Joueur 2", "Joueur 3", "Joueur 4", "Joueur 5", "Joueur 6"];
const AI_NAMES = ["Aliénor", "Bertrand", "Isabeau", "Gautier", "Mahaut", "Raymond"];
const SEAT_CHOICES: Seat[] = ["human", "easy", "medium", "hard"];
const seatLabel = (s: Seat) => (s === "human" ? "Humain" : `IA ${AI_LABEL[s]}`);
const defaultName = (seat: Seat, i: number) => (seat === "human" ? HUMAN_NAMES[i] : AI_NAMES[i]) as string;

interface Row {
  name: string;
  seat: Seat;
}

export function Setup({ onStart }: { onStart: (names: string[], seats: Seat[]) => void }) {
  const [count, setCount] = useState(2);
  const [rows, setRows] = useState<Row[]>(() =>
    HUMAN_NAMES.map((_, i) => {
      const seat: Seat = i === 0 ? "human" : "medium";
      return { seat, name: defaultName(seat, i) };
    }),
  );
  const shown = rows.slice(0, count);

  const update = (i: number, change: Partial<Row>) =>
    setRows(rows.map((r, j) => {
      if (j !== i) return r;
      const next = { ...r, ...change };
      // Le nom par défaut suit le changement humain / IA ; un nom tapé est gardé.
      if (change.seat && (change.seat === "human") !== (r.seat === "human") && r.name === defaultName(r.seat, i)) {
        next.name = defaultName(change.seat, i);
      }
      return next;
    }));

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    onStart(shown.map((r, i) => r.name.trim() || defaultName(r.seat, i)), shown.map((r) => r.seat));
  };

  return (
    <main className="setup">
      <form className="setup-card" onSubmit={start}>
        <h1>Aigues-Mortes</h1>
        <p className="lede">Contre l'ordinateur, ou à plusieurs sur le même écran.</p>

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
          <legend>Joueurs</legend>
          <ol className="names">
            {shown.map((r, i) => (
              <li key={i}>
                <MeepleIcon color={playerColor(i)} size={22} />
                <input
                  value={r.name}
                  maxLength={20}
                  aria-label={`Nom du joueur ${i + 1} (${PLAYER_COLOR_NAMES[i]})`}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                <select
                  value={r.seat}
                  aria-label={`Qui joue ${PLAYER_COLOR_NAMES[i]?.toLowerCase()}`}
                  onChange={(e) => update(i, { seat: e.target.value as Seat })}
                >
                  {SEAT_CHOICES.map((s) => <option key={s} value={s}>{seatLabel(s)}</option>)}
                </select>
              </li>
            ))}
          </ol>
        </fieldset>

        <button className="primary big" type="submit">Commencer</button>
      </form>
    </main>
  );
}
