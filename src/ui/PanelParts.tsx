/** Morceaux du panneau latéral d'une partie : réserve et jetons d'un joueur, liste des points marqués. */
import { GOODS, type GameState, type Player, type ScoreEvent } from "../engine";
import { type Finale, pendingAbbot, pendingBig, pendingFigure, pendingMeeples } from "./finale";
import { GoodIcon } from "./GoodIcon";
import { MeepleIcon } from "./Meeple";
import { GOOD_LABEL, KIND_LABEL, playerColor } from "./players";

/** Extensions jouées qui ajoutent une figure ou des jetons à la réserve. */
export interface ReserveExtensions {
  abbot: boolean;
  big: boolean;
  traders: boolean;
}

/** Figure à part dans la réserve : grisée quand elle est sur le plateau. */
function Figure({ home, label, children }: { home: boolean; label: string; children: React.ReactNode }) {
  return (
    <span className={`reserve-abbot${home ? "" : " away"}`} title={`${label} ${home ? "en réserve" : "sur le plateau"}`}>
      {children}
    </span>
  );
}

/**
 * Pions restants d'un joueur, et ses figures à part selon les extensions.
 * Pendant le décompte final, les pions encore sur le plateau ne sont pas rentrés.
 */
export function PlayerReserve({ player: p, index: i, finale, ext }: { player: Player; index: number; finale: Finale | null; ext: ReserveExtensions }) {
  const meeples = p.meeples - pendingMeeples(finale, i);
  return (
    <span className="reserve" title={`${meeples} meeple${meeples > 1 ? "s" : ""} en réserve`}>
      {meeples}<MeepleIcon color="var(--muted)" size={12} />
      {ext.big && (
        <Figure home={p.bigs > 0 && !pendingBig(finale, i)} label="Grand meeple">
          <MeepleIcon color="var(--muted)" size={16} />
        </Figure>
      )}
      {ext.abbot && (
        <Figure home={p.abbots > 0 && !pendingAbbot(finale, i)} label="Abbé">
          <MeepleIcon color="var(--muted)" size={13} abbot />
        </Figure>
      )}
      {ext.traders && (
        <>
          <Figure home={p.builders > 0 && !pendingFigure(finale, i, "builder")} label="Bâtisseur">
            <MeepleIcon color="var(--muted)" size={14} kind="batisseur" />
          </Figure>
          <Figure home={p.pigs > 0 && !pendingFigure(finale, i, "pig")} label="Cochon">
            <MeepleIcon color="var(--muted)" size={15} kind="cochon" />
          </Figure>
        </>
      )}
    </span>
  );
}

/** Jetons de marchandise d'un joueur (extension marchands et bâtisseurs). */
export function PlayerGoods({ player: p }: { player: Player }) {
  const held = GOODS.filter((g) => p.goods[g] > 0);
  if (held.length === 0) return null;
  return (
    <span className="goods" aria-label="Jetons de marchandise">
      {held.map((g) => (
        <span key={g} className={`good good-${g}`} title={`${GOOD_LABEL[g]} : ${p.goods[g]} jeton${p.goods[g] > 1 ? "s" : ""}`}>
          <GoodIcon good={g} size={17} />{p.goods[g]}
        </span>
      ))}
    </span>
  );
}

/** Les 12 derniers points marqués, sans ceux du décompte final qui ne sont pas encore joués. */
export function ScoreLog({ state, counting }: { state: GameState; counting: { events: ScoreEvent[]; step: number } | null }) {
  const hidden = counting ? counting.events.slice(counting.step) : [];
  const shown = state.log.filter((ev) => !hidden.includes(ev)).reverse().slice(0, 12);
  return (
    <section className="log">
      <h2>Points marqués</h2>
      {state.log.length === 0 ? (
        <p className="muted">Aucun pour l'instant.</p>
      ) : (
        <ol>
          {shown.map((ev, i) => (
            <li key={i}>
              <span className="who">
                {ev.players.map((p) => <MeepleIcon key={p} color={playerColor(p)} size={14} />)}
                {ev.players.map((p) => state.players[p]!.name).join(" et ")}
              </span>
              <span className="what">{ev.good ? `Le plus de ${GOOD_LABEL[ev.good].toLowerCase()}` : KIND_LABEL[ev.kind]}{ev.final ? " (fin)" : ev.recall ? " (abbé rappelé)" : ""}</span>
              <span className="pts">+{ev.points}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
