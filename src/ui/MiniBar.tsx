/** Barre compacte affichée quand le panneau latéral est masqué. */
import { type GameState, GOODS } from "../engine";
import { MeepleIcon } from "./Meeple";
import { GoodIcon } from "./GoodIcon";
import { GOOD_LABEL, playerColor } from "./players";
import { tileUrl } from "./tileArt";
import { type Finale, pendingAbbot, pendingBig, pendingFigure, pendingMeeples } from "./finale";
import { SoundButton } from "./gameSettings";


/** Quand le panneau est masqué : à qui le tour, la tuile en main, les scores, et de quoi le rouvrir. */
export function MiniBar({ state, scores, rot, aiTurn, onRotate, onOpen, details }: {
  state: GameState; scores: number[]; rot: number; aiTurn: boolean; onRotate?: () => void; onOpen: () => void;
  /**
   * En 2D (rien sur la table) : la réserve de chacun, ses figures à part et ses marchandises,
   * pour tout savoir sans le panneau. En 3D (null), tout cela est déjà posé devant les joueurs.
   */
  details: { abbot: boolean; big: boolean; traders: boolean; finale: Finale | null } | null;
}) {
  const tile = state.phase === "tile" ? state.tile : null;
  const img = tile && <img src={tileUrl(tile)} alt="" style={{ transform: `rotate(${rot * 90}deg)` }} />;
  return (
    <div className="mini-bar" onPointerDown={(e) => e.stopPropagation()}>
      {state.phase !== "end" && (
        <span className={`mini-turn${aiTurn ? " thinking" : ""}`} style={{ "--player": playerColor(state.current) } as React.CSSProperties}>
          <MeepleIcon color={playerColor(state.current)} size={18} />
          <strong>{state.players[state.current]!.name}</strong>
          {aiTurn && <span className="dots" aria-label="réfléchit"><i>.</i><i>.</i><i>.</i></span>}
          {state.bonus && state.phase === "tile" && (
            <span className="mini-bonus" title="Tour en plus grâce au bâtisseur">
              <MeepleIcon color={playerColor(state.current)} size={13} kind="batisseur" />+1
            </span>
          )}
        </span>
      )}
      {img && (onRotate
        ? <button className="mini-tile" onClick={onRotate} title="Tourner (R)" aria-label="Tourner la tuile">{img}</button>
        : <span className="mini-tile">{img}</span>)}
      <span className="mini-deck" title="Tuiles dans la pioche">{state.deck.length} tuile{state.deck.length > 1 ? "s" : ""}</span>
      <ul className="mini-scores" aria-label="Scores">
        {state.players.map((p, i) => (
          <li key={i} title={p.name}>
            <span className="mini-score"><MeepleIcon color={playerColor(i)} size={13} />{scores[i]}</span>
            {details && <MiniReserve state={state} i={i} {...details} />}
          </li>
        ))}
      </ul>
      <SoundButton className="mini-sound" />
      <button className="mini-open" onClick={onOpen} title="Afficher le panneau (P)" aria-label="Afficher le panneau">«</button>
    </div>
  );
}

/** Sous le score d'un joueur, dans la barre réduite en 2D : meeples, figures à part et jetons. */
export function MiniReserve({ state, i, abbot, big, traders, finale }: {
  state: GameState; i: number; abbot: boolean; big: boolean; traders: boolean; finale: Finale | null;
}) {
  const p = state.players[i]!;
  const home = (n: number, away: boolean) => (n > 0 && !away ? "" : " away");
  return (
    <span className="mini-reserve">
      <span title="Meeples en réserve">{p.meeples - pendingMeeples(finale, i)}<MeepleIcon color="var(--muted)" size={10} /></span>
      {big && <span className={`mini-fig${home(p.bigs, pendingBig(finale, i))}`} title="Grand meeple"><MeepleIcon color="var(--muted)" size={12} /></span>}
      {abbot && <span className={`mini-fig${home(p.abbots, pendingAbbot(finale, i))}`} title="Prieur"><MeepleIcon color="var(--muted)" size={11} abbot /></span>}
      {traders && (
        <>
          <span className={`mini-fig${home(p.builders, pendingFigure(finale, i, "builder"))}`} title="Bâtisseur"><MeepleIcon color="var(--muted)" size={11} kind="batisseur" /></span>
          <span className={`mini-fig${home(p.pigs, pendingFigure(finale, i, "pig"))}`} title="Cochon"><MeepleIcon color="var(--muted)" size={12} kind="cochon" /></span>
          {GOODS.filter((g) => p.goods[g] > 0).map((g) => (
            <span key={g} title={`${GOOD_LABEL[g]} : ${p.goods[g]}`}><GoodIcon good={g} size={15} />{p.goods[g]}</span>
          ))}
        </>
      )}
    </span>
  );
}
