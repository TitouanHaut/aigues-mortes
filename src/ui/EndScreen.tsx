/** Écran de fin de partie : classement, détail des points, XP gagnée. */
import { type GameState, ranking } from "../engine";
import { MeepleIcon } from "./Meeple";
import { Crenels } from "./Crenels";
import { playerColor } from "./players";

export interface EndProps {
  state: GameState;
  /** Extension de l'abbé : une colonne pour les jardins. */
  gardens?: boolean;
  /** Colonne des marchandises (extension marchands et bâtisseurs). */
  goods?: boolean;
  onClose: () => void;
  onHome: () => void;
  onReplay: () => void | Promise<void>;
  onNew: () => void;
  replayLabel: string;
  replayBusy?: boolean;
  /** Bilan du compte (XP, succès). */
  reward?: React.ReactNode;
}

export function EndScreen({ state, gardens = false, goods = false, onClose, onHome, onReplay, onNew, replayLabel, replayBusy, reward }: EndProps) {
  const order = ranking(state);
  const score = (i: number) => state.players[i]!.score;
  const winners = order.filter((i) => score(i) === score(order[0]!));
  // Rang avec ex aequo : même score, même rang.
  const rank = (i: number) => 1 + order.filter((j) => score(j) > score(i)).length;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <div className="dialog end">
        <header>
          <h2 id="end-title">Fin de la partie</h2>
          <Crenels width={144} />
        </header>
        <p className="winner">
          <span className="winner-meeples">
            {winners.map((i) => <MeepleIcon key={i} color={playerColor(i)} size={30} />)}
          </span>
          <span>
            <strong>{winners.map((i) => state.players[i]!.name).join(" et ")}</strong>
            {" "}l'emporte{winners.length > 1 ? "nt" : ""} avec {score(winners[0]!)} points.
          </span>
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Rang</th><th>Joueur</th><th>Routes</th><th>Villes</th><th>Abbayes</th>{gardens && <th>Jardins</th>}<th>Prés</th>{goods && <th>Marchandises</th>}<th>Total</th></tr>
            </thead>
            <tbody>
              {order.map((i) => {
                const p = state.players[i]!;
                const r = rank(i);
                return (
                  <tr key={i} className={r === 1 ? "first" : ""}>
                    <td className="rank">{r}<sup>{r === 1 ? "er" : "e"}</sup></td>
                    <td><span className="cell-name"><MeepleIcon color={playerColor(i)} size={16} />{p.name}</span></td>
                    <td>{p.breakdown.route}</td>
                    <td>{p.breakdown.ville}</td>
                    <td>{p.breakdown.abbaye}</td>
                    {gardens && <td>{p.breakdown.jardin}</td>}
                    <td>{p.breakdown.pre}</td>
                    {goods && <td>{p.breakdown.marchandise ?? 0}</td>}
                    <td className="total">{p.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {reward}
        <div className="actions end-actions">
          <button onClick={onClose}>Voir le plateau</button>
          <button onClick={onHome}>Menu</button>
          <button onClick={onNew}>Autres joueurs</button>
          <button className="primary" onClick={() => void onReplay()} disabled={replayBusy} autoFocus>{replayLabel}</button>
        </div>
      </div>
    </div>
  );
}
