/** Écran de nouvelle partie : nombre de joueurs, puis pour chacun son nom et qui le joue (humain ou IA). */
import { useState } from "react";
import { AI_LABEL } from "../ai";
import type { Extension } from "../engine";
import { tileUrl } from "./tileArt";
import { MeepleIcon } from "./Meeple";
import { Crenels } from "./Crenels";
import { PLAYER_COLOR_NAMES, colorHex } from "./players";
import type { Seat } from "./save";

const HUMAN_NAMES = ["Joueur 1", "Joueur 2", "Joueur 3", "Joueur 4", "Joueur 5", "Joueur 6"];
const AI_NAMES = ["Aliénor", "Bertrand", "Isabeau", "Gautier", "Mahaut", "Raymond"];
const SEAT_CHOICES: Seat[] = ["human", "easy", "medium", "hard"];
const seatLabel = (s: Seat) => (s === "human" ? "Humain" : `IA ${AI_LABEL[s]}`);
const defaultName = (seat: Seat, i: number) => (seat === "human" ? HUMAN_NAMES[i] : AI_NAMES[i]) as string;

interface Row {
  name: string;
  seat: Seat;
  /** Index dans PLAYER_COLORS. */
  color: number;
}

interface Props {
  onStart: (names: string[], seats: Seat[], colors: number[], extensions: Extension[]) => void;
  onBack: () => void;
}

export function Setup({ onStart, onBack }: Props) {
  const [count, setCount] = useState(2);
  const [rows, setRows] = useState<Row[]>(() =>
    HUMAN_NAMES.map((_, i) => {
      const seat: Seat = i === 0 ? "human" : "medium";
      return { seat, name: defaultName(seat, i), color: i };
    }),
  );
  const shown = rows.slice(0, count);
  const [river, setRiver] = useState(false);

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

  // Avec plus de joueurs, une couleur déjà prise plus haut est remplacée par une libre.
  const changeCount = (n: number) => {
    const used = new Set<number>();
    setRows(rows.map((r, i) => {
      if (i >= n) return r;
      let c = r.color;
      while (used.has(c)) c = (c + 1) % 6;
      used.add(c);
      return { ...r, color: c };
    }));
    setCount(n);
  };

  /** Passe à la prochaine couleur que personne n'a prise. */
  const nextColor = (i: number) => {
    const taken = new Set(shown.filter((_, j) => j !== i).map((r) => r.color));
    let c = shown[i]!.color;
    do c = (c + 1) % 6; while (taken.has(c));
    update(i, { color: c });
  };

  const start = (e: React.FormEvent) => {
    e.preventDefault();
    onStart(shown.map((r, i) => r.name.trim() || defaultName(r.seat, i)), shown.map((r) => r.seat), shown.map((r) => r.color), river ? ["riviere"] : []);
  };

  return (
    <main className="setup">
      <form className="setup-card" onSubmit={start}>
        <header>
          <h1>Nouvelle partie</h1>
          <Crenels width={144} />
        </header>
        <p className="lede">Contre l'ordinateur, ou à plusieurs sur le même écran.</p>

        <fieldset>
          <legend>Nombre de joueurs</legend>
          <div className="counts">
            {[2, 3, 4, 5, 6].map((n) => (
              <button type="button" key={n} className={n === count ? "on" : ""} aria-pressed={n === count} onClick={() => changeCount(n)}>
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
                <button type="button" className="color-pick" onClick={() => nextColor(i)}
                  title={`${PLAYER_COLOR_NAMES[r.color]} : cliquer pour changer de couleur`}
                  aria-label={`Couleur du joueur ${i + 1} : ${PLAYER_COLOR_NAMES[r.color]}. Changer`}>
                  <MeepleIcon color={colorHex(r.color)} size={24} />
                </button>
                <input
                  value={r.name}
                  maxLength={20}
                  aria-label={`Nom du joueur ${i + 1} (${PLAYER_COLOR_NAMES[r.color]})`}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                <select
                  value={r.seat}
                  aria-label={`Qui joue le joueur ${i + 1}`}
                  onChange={(e) => update(i, { seat: e.target.value as Seat })}
                >
                  {SEAT_CHOICES.map((s) => <option key={s} value={s}>{seatLabel(s)}</option>)}
                </select>
              </li>
            ))}
          </ol>
        </fieldset>

        <p className="hint small">Cliquez sur un pion pour changer sa couleur.</p>

        <fieldset>
          <legend>Extensions</legend>
          <label className="extension">
            <input type="checkbox" checked={river} onChange={(e) => setRiver(e.target.checked)} />
            <img src={tileUrl("riviere-courbe_PPAA")} alt="" width={44} height={44} />
            <span>
              <strong>La rivière</strong>
              <span className="muted small">La partie commence par 12 tuiles de rivière, de la source au lac, posées à la suite.</span>
            </span>
          </label>
        </fieldset>

        <div className="setup-actions">
          <button type="button" onClick={onBack}>Retour</button>
          <button className="primary big" type="submit">Commencer</button>
        </div>
      </form>
    </main>
  );
}
