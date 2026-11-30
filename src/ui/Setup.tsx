/**
 * Écran de nouvelle partie : nombre de joueurs, puis pour chacun son nom et qui le joue (humain ou IA).
 * En ligne : la première place est la nôtre, les autres sont des amis (ils choisiront leur nom) ou des IA.
 */
import { useState } from "react";
import { AI_LABEL } from "../ai";
import type { Extension } from "../engine";
import { tileUrl } from "./tileArt";
import { MeepleIcon } from "./Meeple";
import { Crenels } from "./Crenels";
import { PLAYER_COLOR_NAMES, colorHex } from "./players";
import type { Seat } from "./save";
import { myName } from "../online/net";
import { useAccount } from "../account/account";
import { Rules, type RulesTab } from "./Rules";

const HUMAN_NAMES = ["Joueur 1", "Joueur 2", "Joueur 3", "Joueur 4", "Joueur 5", "Joueur 6"];
const AI_NAMES = ["Aliénor", "Bertrand", "Isabeau", "Gautier", "Mahaut", "Raymond"];
/** Une place : humain sur cet écran, ami en ligne, ou IA. */
export type SetupSeat = Seat | "friend";
const SEAT_CHOICES: Seat[] = ["human", "easy", "medium", "hard"];
const ONLINE_CHOICES: SetupSeat[] = ["friend", "easy", "medium", "hard"];
const seatLabel = (s: SetupSeat) => (s === "human" ? "Humain" : s === "friend" ? "Un ami" : `IA ${AI_LABEL[s]}`);
const isPerson = (s: SetupSeat) => s === "human" || s === "friend";
const defaultName = (seat: SetupSeat, i: number) => (isPerson(seat) ? HUMAN_NAMES[i] : AI_NAMES[i]) as string;

interface Row {
  name: string;
  seat: SetupSeat;
  /** Index dans PLAYER_COLORS. */
  color: number;
}

interface Props {
  /** En ligne, `seats` contient des "friend" (et la place 0 est la nôtre). */
  onStart: (names: string[], seats: SetupSeat[], colors: number[], extensions: Extension[]) => void;
  onBack: () => void;
  online?: boolean;
  /** Erreur à afficher (création du salon impossible…), et attente pendant la création. */
  error?: string | null;
  busy?: boolean;
}

export function Setup({ onStart, onBack, online = false, error, busy = false }: Props) {
  const account = useAccount();
  const [count, setCount] = useState(2);
  const [rows, setRows] = useState<Row[]>(() =>
    HUMAN_NAMES.map((_, i) => {
      const seat: SetupSeat = i === 0 ? "human" : online ? "friend" : "medium";
      // La première place prend le nom du compte (ou le dernier nom tapé en ligne).
      const first = account.name || (online ? myName() : "") || defaultName(seat, i);
      return { seat, name: i === 0 ? first : defaultName(seat, i), color: i };
    }),
  );
  const shown = rows.slice(0, count);
  const [river, setRiver] = useState(false);
  const [abbot, setAbbot] = useState(false);
  const [inns, setInns] = useState(false);
  const [traders, setTraders] = useState(false);
  const [flyers, setFlyers] = useState(false);
  /** La règle d'une extension, ouverte depuis sa case. */
  const [rules, setRules] = useState<RulesTab | null>(null);
  const rulesLink = (tab: RulesTab) => (
    <button type="button" className="link ext-rules" onClick={(e) => { e.preventDefault(); setRules(tab); }}>Règle et exemples</button>
  );

  const update = (i: number, change: Partial<Row>) =>
    setRows(rows.map((r, j) => {
      if (j !== i) return r;
      const next = { ...r, ...change };
      // Le nom par défaut suit le changement humain / IA ; un nom tapé est gardé.
      if (change.seat && isPerson(change.seat) !== isPerson(r.seat) && r.name === defaultName(r.seat, i)) {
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
    onStart(shown.map((r, i) => r.name.trim() || defaultName(r.seat, i)), shown.map((r) => r.seat), shown.map((r) => r.color),
      [...(river ? ["riviere" as const] : []), ...(abbot ? ["abbe" as const] : []), ...(inns ? ["auberges" as const] : []), ...(traders ? ["marchands" as const] : []), ...(flyers ? ["ornithopteres" as const] : [])]);
  };

  return (
    <main className="setup">
      <form className="setup-card" onSubmit={start}>
        <header>
          <h1>Nouvelle partie</h1>
          <Crenels width={144} />
        </header>
        <p className="lede">{online
          ? "Créez un salon, puis envoyez le lien à vos amis. Vous pouvez aussi ajouter des IA."
          : "Contre l'ordinateur, ou à plusieurs sur le même écran."}</p>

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
                {r.seat === "friend" ? (
                  <span className="friend-slot muted">Il choisira son nom</span>
                ) : (
                  <input
                    value={r.name}
                    maxLength={20}
                    aria-label={online && i === 0 ? "Votre nom" : `Nom du joueur ${i + 1} (${PLAYER_COLOR_NAMES[r.color]})`}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                )}
                {online && i === 0 ? (
                  <span className="seat-you">Vous</span>
                ) : (
                  <select
                    value={r.seat}
                    aria-label={`Qui joue le joueur ${i + 1}`}
                    onChange={(e) => update(i, { seat: e.target.value as SetupSeat })}
                  >
                    {(online ? ONLINE_CHOICES : SEAT_CHOICES).map((s) => <option key={s} value={s}>{seatLabel(s)}</option>)}
                  </select>
                )}
              </li>
            ))}
          </ol>
        </fieldset>

        <p className="hint small">Cliquez sur un meeple pour changer sa couleur.</p>

        <fieldset>
          <legend>Extensions</legend>
          <label className="extension">
            <input type="checkbox" checked={river} onChange={(e) => setRiver(e.target.checked)} />
            <img src={tileUrl("riviere-courbe_APPA")} alt="" width={44} height={44} />
            <span>
              <strong>La rivière</strong>
              <span className="muted small">La partie commence par 12 tuiles de rivière, de la source au lac, posées à la suite.</span>
            </span>
            {rulesLink("riviere")}
          </label>
          <label className="extension">
            <input type="checkbox" checked={inns} onChange={(e) => setInns(e.target.checked)} />
            <img src={tileUrl("auberge-route-courbe_PPRR")} alt="" width={44} height={44} />
            <span>
              <strong>Auberges et cathédrales</strong>
              <span className="muted small">18 tuiles de plus, dont 6 auberges au bord d'un lac et 2 cathédrales, et un grand meeple par joueur, qui compte pour deux.</span>
            </span>
            {rulesLink("auberges")}
          </label>
          <label className="extension">
            <input type="checkbox" checked={traders} onChange={(e) => setTraders(e.target.checked)} />
            <img src={tileUrl("ville-angle-ble_VPPV")} alt="" width={44} height={44} />
            <span>
              <strong>Marchands et bâtisseurs</strong>
              <span className="muted small">Des villes chargées de vin, de blé ou de tissu pour qui les termine, un bâtisseur qui fait rejouer et un cochon qui engraisse les prés.</span>
            </span>
            {rulesLink("marchands")}
          </label>
          <label className="extension">
            <input type="checkbox" checked={flyers} onChange={(e) => setFlyers(e.target.checked)} />
            <img src={tileUrl("orni-route-droite_PRPR")} alt="" width={44} height={44} />
            <span>
              <strong>Les ornithoptères</strong>
              <span className="muted small">8 tuiles avec une machine volante : au lieu de poser un meeple, faites-le décoller, et le dé décide s'il se pose 1, 2 ou 3 tuiles plus loin, même dans une zone déjà occupée.</span>
            </span>
            {rulesLink("ornithopteres")}
          </label>
          <label className="extension">
            <input type="checkbox" checked={abbot} onChange={(e) => setAbbot(e.target.checked)} />
            <img src={tileUrl("ville-1-cote-jardin_VPPP")} alt="" width={44} height={44} />
            <span>
              <strong>L'abbé et ses jardins</strong>
              <span className="muted small">Chacun reçoit un abbé, qui va dans une abbaye ou un jardin (8 tuiles en ont un, et une rivière courbe si la rivière est jouée ; sans l'abbé, ces jardins ne sont qu'un décor). Au lieu d'un meeple, on peut le rappeler : il rapporte aussitôt ses points.</span>
            </span>
            {rulesLink("abbe")}
          </label>
        </fieldset>

        {rules && <Rules tab={rules} onClose={() => setRules(null)} />}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="setup-actions">
          <button type="button" onClick={onBack}>Retour</button>
          <button className="primary big" type="submit" disabled={busy}>{online ? (busy ? "Création…" : "Créer le salon") : "Commencer"}</button>
        </div>
      </form>
    </main>
  );
}
