/** Une partie à plusieurs sur le même écran : plateau + panneau latéral. */
import { useCallback, useEffect, useRef, useState } from "react";
import { AI_LABEL } from "../ai";
import { askAi } from "../ai/client";
import { type Action, type GameState, type ScoreEvent, apply, canPlace, ranking } from "../engine";
import { Board, type Pending, type Popup } from "./Board";
import { MeepleIcon } from "./Meeple";
import { KIND_LABEL, playerColor } from "./players";
import { type SavedGame, replay, seatsOf, storeGame } from "./save";
import { tileUrl } from "./tileArt";

interface Props {
  saved: SavedGame;
  onQuit: () => void;
}

let popupId = 0;

/** Pause entre les gestes d'une IA, selon la vitesse choisie. */
const SPEEDS = { lente: 1200, normale: 650, rapide: 150 } as const;
type Speed = keyof typeof SPEEDS;
const SPEED_KEY = "aigues-mortes:vitesse";

function loadSpeed(): Speed {
  try {
    const v = localStorage.getItem(SPEED_KEY);
    if (v && v in SPEEDS) return v as Speed;
  } catch { /* stockage indisponible */ }
  return "normale";
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Game({ saved, onQuit }: Props) {
  const seats = seatsOf(saved);
  const [game, setGame] = useState(() => {
    let actions = saved.actions;
    let state = replay(saved);
    // Rechargé entre la tuile et le pion d'une IA : elle rejouera son tour en entier.
    if (state.phase === "meeple" && seats[state.current] !== "human") {
      actions = actions.slice(0, -1);
      state = replay({ ...saved, actions });
    }
    // Après un rechargement en pleine pose de pion, on peut encore reprendre la tuile.
    const prev = state.phase === "meeple" ? replay({ ...saved, actions: actions.slice(0, -1) }) : null;
    return { state, actions, prev };
  });
  const [speed, setSpeed] = useState<Speed>(loadSpeed);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const [rot, setRot] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [popups, setPopups] = useState<Popup[]>([]);
  const [showEnd, setShowEnd] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { state } = game;
  const seat = state.phase === "end" ? "human" : seats[state.current]!;
  const aiTurn = seat !== "human";

  const showScores = useCallback((events: ScoreEvent[]) => {
    const fresh = events.flatMap((ev) => {
      const pts = ev.tiles.map((k) => k.split(",").map(Number) as [number, number]);
      const x = (pts.reduce((a, p) => a + p[0], 0) / pts.length) * 100 + 50;
      const y = (pts.reduce((a, p) => a + p[1], 0) / pts.length) * 100 + 50;
      return ev.players.map((p, i) => ({ id: ++popupId, x, y: y + i * 26, text: `+${ev.points}`, color: playerColor(p) }));
    });
    if (!fresh.length) return;
    setPopups((ps) => [...ps, ...fresh]);
    const ids = new Set(fresh.map((p) => p.id));
    setTimeout(() => setPopups((ps) => ps.filter((p) => !ids.has(p.id))), 2200);
  }, []);

  // L'état courant, lu par les actions (les effets de bord restent hors des mises à jour React).
  const live = useRef(game);
  live.current = game;

  const commit = useCallback((g: typeof game) => {
    live.current = g;
    setGame(g);
    storeGame({ ...saved, actions: g.actions });
  }, [saved]);

  const act = useCallback((a: Action) => {
    const g = live.current;
    let next: GameState;
    try {
      next = apply(g.state, a);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    setError(null);
    commit({ state: next, actions: [...g.actions, a], prev: a.type === "place" ? g.state : null });
    showScores(next.log.slice(g.state.log.length));
    if (a.type !== "place") setRot(0);
    setPending(null);
  }, [commit, showScores]);

  // Tour d'une IA : elle réfléchit (dans un worker), pose sa tuile, puis son pion.
  // Clé du tour, et non de la phase : poser la tuile ne doit pas interrompre la suite.
  const aiKey = aiTurn ? state.turn : null;
  useEffect(() => {
    if (aiKey === null || seat === "human" || live.current.state.phase !== "tile") return;
    let cancelled = false;
    const start = performance.now();
    (async () => {
      let turn;
      try {
        turn = await askAi(live.current.state, seat);
      } catch (e) {
        if (!cancelled) setError(`L'IA n'a pas pu jouer : ${(e as Error).message}`);
        return;
      }
      await wait(Math.max(0, SPEEDS[speedRef.current] - (performance.now() - start)));
      if (cancelled) return;
      act({ type: "place", ...turn.place });
      await wait(SPEEDS[speedRef.current]);
      if (cancelled) return;
      act(turn.meeple === null ? { type: "pass" } : { type: "meeple", zone: turn.meeple });
    })();
    return () => { cancelled = true; };
    // `seat` et `act` sont stables pour un même tour.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiKey]);

  const changeSpeed = (s: Speed) => {
    setSpeed(s);
    try { localStorage.setItem(SPEED_KEY, s); } catch { /* stockage indisponible */ }
  };

  const undo = useCallback(() => {
    const g = live.current;
    if (g.prev) commit({ state: g.prev, actions: g.actions.slice(0, -1), prev: null });
  }, [commit]);

  const rotate = useCallback(() => {
    if (pending) {
      // Seulement parmi les orientations valides à cet endroit.
      const rots = legalRots(state, pending.x, pending.y);
      const i = rots.indexOf(pending.rot);
      const r = rots[(i + 1) % rots.length] ?? pending.rot;
      setPending({ ...pending, rot: r });
      setRot(r);
    } else setRot((r) => (r + 1) % 4);
  }, [pending, state]);

  const confirm = useCallback(() => {
    if (pending) act({ type: "place", ...pending });
  }, [pending, act]);

  const onCell = useCallback((x: number, y: number, rots: number[]) => {
    if (pending && pending.x === x && pending.y === y) return rotate();
    const r = rots.includes(rot) ? rot : (rots[0] as number);
    setPending({ x, y, rot: r });
    setRot(r);
  }, [pending, rot, rotate]);

  // Raccourcis clavier.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || aiTurn) return;
      if (e.key === "r" || e.key === "R") { if (state.phase === "tile") rotate(); }
      else if (e.key === "Enter") {
        if (state.phase === "tile") confirm();
        else if (state.phase === "meeple") act({ type: "pass" });
      } else if (e.key === "Escape") setPending(null);
      else if (e.key === "Backspace" && state.phase === "meeple") undo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.phase, rotate, confirm, act, undo, aiTurn]);

  const current = state.players[state.current]!;
  const color = playerColor(state.current);
  const shownRot = pending?.rot ?? rot;

  return (
    <div className="game">
      <Board
        state={state}
        rot={rot}
        pending={pending}
        popups={popups}
        onCell={onCell}
        onRotate={rotate}
        onConfirm={confirm}
        onMeeple={(zone) => act({ type: "meeple", zone })}
        onPass={() => act({ type: "pass" })}
        interactive={!aiTurn}
      />

      <aside className="panel">
        <header className="panel-head">
          <h1>Aigues-Mortes</h1>
          <Crenels />
        </header>

        {state.phase !== "end" ? (
          <section className="turn" style={{ "--player": color } as React.CSSProperties}>
            <div className="turn-who">
              <MeepleIcon color={color} size={22} />
              <span>Au tour de <strong>{current.name}</strong></span>
              {aiTurn && <span className="ai-tag">IA {AI_LABEL[seat]}</span>}
            </div>
            {aiTurn && (
              <div className="hand">
                {state.tile && <span className="hand-tile"><img src={tileUrl(state.tile)} alt="" /></span>}
                <p className="hint thinking">
                  {state.phase === "tile" ? "Réfléchit" : "Choisit où poser un pion"}
                  <span className="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>
                </p>
              </div>
            )}
            {!aiTurn && state.phase === "tile" && state.tile && (
              <>
                <div className="hand">
                  <button className="hand-tile" onClick={rotate} title="Tourner (R ou clic droit)">
                    <img src={tileUrl(state.tile)} alt="" style={{ transform: `rotate(${shownRot * 90}deg)` }} />
                  </button>
                  <p className="hint">
                    {pending
                      ? "Tournez la tuile si besoin, puis validez."
                      : "Choisissez une case en pointillés."}
                  </p>
                </div>
                <div className="actions">
                  <button onClick={rotate}>Tourner <kbd>R</kbd></button>
                  <button className="primary" onClick={confirm} disabled={!pending}>Poser <kbd>⏎</kbd></button>
                </div>
              </>
            )}
            {!aiTurn && state.phase === "meeple" && (
              <>
                <p className="hint">
                  {current.meeples > 0
                    ? "Posez un pion sur un des cercles de la tuile, ou passez."
                    : "Plus de pion en réserve."}
                </p>
                <div className="actions">
                  <button onClick={undo} disabled={!game.prev}>Reprendre la tuile</button>
                  <button className="primary" onClick={() => act({ type: "pass" })}>Sans pion <kbd>⏎</kbd></button>
                </div>
              </>
            )}
            {error && <p className="error" role="alert">{error}</p>}
          </section>
        ) : (
          <section className="turn">
            <p><strong>Partie terminée.</strong></p>
            <div className="actions">
              <button className="primary" onClick={() => setShowEnd(true)}>Voir le classement</button>
            </div>
          </section>
        )}

        <section>
          <h2>Joueurs</h2>
          <ul className="players">
            {state.players.map((p, i) => (
              <li key={i} className={i === state.current && state.phase !== "end" ? "current" : ""}>
                <MeepleIcon color={playerColor(i)} size={20} />
                <span className="name">
                  {p.name}
                  {seats[i] !== "human" && <span className="ai-mini" title={`IA ${AI_LABEL[seats[i] as Exclude<typeof seats[number], "human">]}`}> · IA</span>}
                </span>
                <span className="reserve" title={`${p.meeples} pion${p.meeples > 1 ? "s" : ""} en réserve`}>
                  {p.meeples}<MeepleIcon color="var(--muted)" size={12} />
                </span>
                <span className="score">{p.score}</span>
              </li>
            ))}
          </ul>
          <p className="deck">{state.deck.length} tuile{state.deck.length > 1 ? "s" : ""} dans la pioche</p>
          {seats.some((x) => x !== "human") && (
            <div className="speed" role="group" aria-label="Vitesse des IA">
              <span>Vitesse des IA</span>
              {(Object.keys(SPEEDS) as Speed[]).map((k) => (
                <button key={k} className={k === speed ? "on" : ""} aria-pressed={k === speed} onClick={() => changeSpeed(k)}>{k}</button>
              ))}
            </div>
          )}
        </section>

        <section className="log">
          <h2>Points marqués</h2>
          {state.log.length === 0 ? (
            <p className="muted">Aucun pour l'instant.</p>
          ) : (
            <ol>
              {[...state.log].reverse().slice(0, 12).map((ev, i) => (
                <li key={i}>
                  <span className="who">
                    {ev.players.map((p) => <MeepleIcon key={p} color={playerColor(p)} size={14} />)}
                    {ev.players.map((p) => state.players[p]!.name).join(" et ")}
                  </span>
                  <span className="what">{KIND_LABEL[ev.kind]}{ev.final ? " (fin)" : ""}</span>
                  <span className="pts">+{ev.points}</span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <footer className="panel-foot">
          <details className="help">
            <summary>Commandes</summary>
            <ul>
              <li>Glisser : déplacer le plateau. Molette : zoomer.</li>
              <li><kbd>R</kbd> ou clic droit : tourner la tuile.</li>
              <li><kbd>⏎</kbd> : poser la tuile, ou passer le pion.</li>
              <li><kbd>Échap</kbd> : annuler la case choisie.</li>
            </ul>
          </details>
          <button className="link" onClick={() => { if (confirm_("Abandonner la partie en cours ?")) onQuit(); }}>Nouvelle partie</button>
        </footer>
      </aside>

      {state.phase === "end" && showEnd && <EndScreen state={state} onClose={() => setShowEnd(false)} onQuit={onQuit} />}
    </div>
  );
}

const confirm_ = (msg: string) => window.confirm(msg);

function legalRots(state: GameState, x: number, y: number): number[] {
  const tile = state.tile;
  return tile ? [0, 1, 2, 3].filter((rot) => canPlace(state.board, tile, { x, y, rot })) : [];
}

function Crenels() {
  return (
    <svg className="crenels" width="120" height="10" viewBox="0 0 120 10" aria-hidden="true">
      <path d="M0 10V4h6V0h6v4h6V0h6v4h6V0h6v4h6V0h6v4h6V0h6v4h6V0h6v4h6V0h6v4h6V0h6v4h6V0h6v4h6v6z" fill="currentColor" />
    </svg>
  );
}

function EndScreen({ state, onClose, onQuit }: { state: GameState; onClose: () => void; onQuit: () => void }) {
  const order = ranking(state);
  const best = state.players[order[0]!]!.score;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="end-title">
      <div className="dialog">
        <h2 id="end-title">Fin de la partie</h2>
        <p className="winner">
          {order.filter((i) => state.players[i]!.score === best).map((i) => state.players[i]!.name).join(" et ")}
          {" "}l'emporte{order.filter((i) => state.players[i]!.score === best).length > 1 ? "nt" : ""} avec {best} points.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Joueur</th><th>Routes</th><th>Villes</th><th>Abbayes</th><th>Prés</th><th>Total</th></tr>
            </thead>
            <tbody>
              {order.map((i) => {
                const p = state.players[i]!;
                return (
                  <tr key={i}>
                    <td><span className="cell-name"><MeepleIcon color={playerColor(i)} size={16} />{p.name}</span></td>
                    <td>{p.breakdown.route}</td>
                    <td>{p.breakdown.ville}</td>
                    <td>{p.breakdown.abbaye}</td>
                    <td>{p.breakdown.pre}</td>
                    <td className="total">{p.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="actions">
          <button onClick={onClose}>Voir le plateau</button>
          <button className="primary" onClick={onQuit}>Nouvelle partie</button>
        </div>
      </div>
    </div>
  );
}
