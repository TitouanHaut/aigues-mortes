/** Écran d'accueil : reprendre la partie en cours, en commencer une, lire la règle. */
import { useMemo, useState } from "react";
import { chooseTurn } from "../ai";
import { type GameState, apply, createGame } from "../engine";
import { BoardThumb } from "./BoardThumb";
import { Crenels } from "./Crenels";
import { MeepleIcon } from "./Meeple";
import { colorHex } from "./players";
import { Rules } from "./Rules";
import { type SavedGame, replay, seatsOf } from "./save";
import { AccountButton } from "../account/AccountUI";
import { accountsAvailable } from "../account/account";
import { lastOnline, normalizeCode, onlineAvailable } from "../online/net";

interface Props {
  saved: SavedGame | null;
  onResume: () => void;
  onNew: () => void;
  /** Créer une partie en ligne. */
  onOnline: () => void;
  /** Rejoindre (ou reprendre) un salon par son code. */
  onJoin: (code: string) => void;
  /** Page du compte (niveau, succès, historique). */
  onProfile: () => void;
}

/** Petite cité construite par l'IA, toujours la même, pour illustrer l'accueil. */
function sampleCity(): GameState {
  let s = createGame({ players: ["a", "b"], seed: 20261120 });
  for (let i = 0; i < 16 && s.phase === "tile"; i++) {
    const t = chooseTurn(s, "medium");
    s = apply(apply(s, { type: "place", ...t.place }), { type: "pass" });
  }
  return s;
}

export function Home({ saved, onResume, onNew, onOnline, onJoin, onProfile }: Props) {
  const [rules, setRules] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const city = useMemo(sampleCity, []);
  const [code, setCode] = useState("");
  const last = useMemo(lastOnline, []);
  const current = useMemo(() => (saved ? replay(saved) : null), [saved]);

  const newGame = () => {
    if (!current || current.phase === "end") onNew();
    else setConfirmNew(true);
  };

  return (
    <main className="home">
      {accountsAvailable && <div className="home-account"><AccountButton onProfile={onProfile} /></div>}
      <section className="home-text">
        <header>
          <h1>Aigues-Mortes</h1>
          <Crenels width={168} />
        </header>
        <p className="lede">
          Posez les tuiles une à une, tracez les routes, élevez les remparts des villes
          et placez vos meeples là où ils rapporteront le plus.
        </p>

        {saved && current && current.phase !== "end" && (
          <ResumeCard saved={saved} state={current} onResume={onResume} />
        )}

        <div className="home-actions">
          <button className={saved && current?.phase !== "end" ? "big" : "primary big"} onClick={newGame}>Nouvelle partie</button>
          <button className="big" onClick={() => setRules(true)}>Comment jouer</button>
        </div>
        {onlineAvailable && (
          <section className="home-online" aria-labelledby="online-title">
            <h2 id="online-title">En ligne, entre amis</h2>
            <div className="home-online-row">
              <button onClick={onOnline}>Créer un salon</button>
              <form className="join-code" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) onJoin(code); }}>
                <input value={code} onChange={(e) => setCode(normalizeCode(e.target.value))} placeholder="Code" aria-label="Code du salon" maxLength={6} />
                <button type="submit" disabled={code.length !== 6}>Rejoindre</button>
              </form>
            </div>
            {last && <button className="link" onClick={() => onJoin(last.code)}>Revenir au salon {last.code}</button>}
          </section>
        )}
        <p className="home-foot">De 2 à 6 joueurs, humains ou ordinateur, sur le même écran ou en ligne. La partie est enregistrée à chaque coup.</p>
      </section>

      <div className="home-art">
        <BoardThumb board={city.board} pad={0.4} />
      </div>

      {rules && <Rules onClose={() => setRules(false)} />}
      {confirmNew && (
        <div className="overlay" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={() => setConfirmNew(false)}>
          <div className="dialog confirm" onClick={(e) => e.stopPropagation()}>
            <h2 id="confirm-title">Commencer une autre partie ?</h2>
            <p>Dès que la nouvelle partie commencera, celle-ci ne pourra plus être reprise.</p>
            <div className="actions">
              <button onClick={() => setConfirmNew(false)} autoFocus>Annuler</button>
              <button className="primary" onClick={onNew}>Continuer</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function ResumeCard({ saved, state, onResume }: { saved: SavedGame; state: GameState; onResume: () => void }) {
  const seats = seatsOf(saved);
  const colors = saved.names.map((_, i) => colorHex(saved.colors?.[i] ?? i));
  return (
    <section className="resume" aria-labelledby="resume-title">
      <BoardThumb board={state.board} colors={colors} className="resume-thumb" />
      <div className="resume-body">
        <h2 id="resume-title">Partie en cours</h2>
        <ul>
          {state.players.map((p, i) => (
            <li key={i}>
              <MeepleIcon color={colors[i]!} size={16} />
              <span className="name">{p.name}{seats[i] !== "human" && <span className="ai-mini"> · IA</span>}</span>
              <span className="pts">{p.score}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">{state.deck.length} tuile{state.deck.length > 1 ? "s" : ""} dans la pioche</p>
        <button className="primary" onClick={onResume}>Reprendre</button>
      </div>
    </section>
  );
}
