/**
 * Le salon d'une partie en ligne : le lien à envoyer, les places (prises ou libres, qui est là),
 * le nom à choisir pour un ami qui arrive, et le lancement par l'hôte.
 * Une fois la partie lancée, elle se charge (coups déjà joués compris) et s'affiche.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AI_LABEL } from "../ai";
import { useAccount } from "../account/account";
import { Crenels } from "../ui/Crenels";
import { Game, type OnlineLink } from "../ui/Game";
import { MeepleIcon } from "../ui/Meeple";
import { colorHex } from "../ui/players";
import type { SavedGame } from "../ui/save";
import {
  type Room, fetchMoves, fetchRoom, joinRoom, listen, myName, rememberName, rememberSeat, replayMoves,
  roomLink, seatIn, seatKindToSeat, startRoom,
} from "./net";

interface Props {
  code: string;
  onHome: () => void;
  /** Nouvelle partie en ligne (depuis l'écran de fin). */
  onNew: () => void;
  /** Ouvrir un autre salon (la revanche). */
  onOpen: (code: string) => void;
}

export function OnlineRoom({ code, onHome, onNew, onOpen }: Props) {
  const [room, setRoom] = useState<Room | null | undefined>(undefined);
  const [seat, setSeat] = useState<number | null>(() => seatIn(code));
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRoom(await fetchRoom(code));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [code]);
  useEffect(() => { void reload(); }, [reload]);

  if (room && room.status === "playing" && seat !== null) {
    return <OnlineGame room={room} seat={seat} onHome={onHome} onNew={onNew} onOpen={onOpen} />;
  }
  return <Lobby code={code} room={room} seat={seat} error={error} setError={setError} reload={reload}
    onJoined={(s) => { rememberSeat(code, s); setSeat(s); }} onHome={onHome} />;
}

function Lobby({ code, room, seat, error, setError, reload, onJoined, onHome }: {
  code: string; room: Room | null | undefined; seat: number | null; error: string | null;
  setError: (e: string | null) => void; reload: () => Promise<void>; onJoined: (seat: number) => void; onHome: () => void;
}) {
  const [present, setPresent] = useState<Set<number>>(new Set());
  const account = useAccount();
  const [name, setName] = useState(() => account.name || myName());
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = roomLink(code);

  useEffect(() => listen(code, seat, { onRoom: () => void reload(), onPresence: setPresent, onReconnect: () => void reload() }), [code, seat, reload]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const n = name.trim();
      if (n) rememberName(n);
      onJoined(await joinRoom(code, n));
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await startRoom(code);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* presse-papiers indisponible : le lien reste sélectionnable */ }
  };

  if (room === undefined && !error) return <main className="setup"><div className="setup-card"><p className="muted">Ouverture du salon…</p></div></main>;

  const waiting = room?.seats.filter((s) => s.kind === "friend" && !s.claimed).length ?? 0;
  const isHost = seat === 0;
  return (
    <main className="setup">
      <div className="setup-card lobby">
        <header>
          <h1>Salon {code}</h1>
          <Crenels width={144} />
        </header>

        {room === null ? (
          <p>Ce salon n'existe pas. Vérifiez le lien ou le code.</p>
        ) : room && (
          <>
            {seat === null && room.status === "playing" && <p>La partie a déjà commencé sans vous.</p>}
            {seat === null && room.status === "lobby" && (waiting > 0 ? (
              <form className="join" onSubmit={join}>
                <p className="lede">Vous êtes invité à une partie d'Aigues-Mortes.</p>
                <label>
                  <span>Votre nom</span>
                  <input value={name} maxLength={20} autoFocus required onChange={(e) => setName(e.target.value)} />
                </label>
                <button className="primary big" type="submit" disabled={busy || !name.trim()}>{busy ? "Un instant…" : "Rejoindre"}</button>
              </form>
            ) : <p>Le salon est complet.</p>)}

            {seat !== null && (
              <div className="share">
                <p className="lede">{isHost ? "Envoyez ce lien à vos amis :" : "Vous êtes dans le salon. L'hôte lancera la partie."}</p>
                {isHost && (
                  <div className="share-link">
                    <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Lien du salon" />
                    <button type="button" onClick={copy}>{copied ? "Copié" : "Copier"}</button>
                  </div>
                )}
                {isHost && <p className="muted small">Ou donnez-leur le code <strong>{code}</strong>, à saisir dans l'accueil.</p>}
              </div>
            )}

            <ol className="names lobby-seats">
              {room.seats.map((s) => (
                <li key={s.seat}>
                  <MeepleIcon color={colorHex(s.color)} size={24} />
                  <span className="lobby-name">
                    {s.kind === "friend" && !s.claimed ? <span className="muted">Place libre</span> : s.name}
                    {s.seat === seat && <span className="ai-mini"> · vous</span>}
                  </span>
                  <span className="lobby-state">
                    {s.kind === "host" || s.kind === "friend"
                      ? s.claimed && <span className={`presence${present.has(s.seat) ? " on" : ""}`} title={present.has(s.seat) ? "En ligne" : "Absent"} />
                      : <span className="muted small">IA {AI_LABEL[s.kind]}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <div className="setup-actions">
          <button type="button" onClick={onHome}>Accueil</button>
          {isHost && room?.status === "lobby" && (
            <button className="primary big" onClick={start} disabled={busy || waiting > 0}>
              {waiting > 0 ? `En attente de ${waiting} ami${waiting > 1 ? "s" : ""}` : "Lancer la partie"}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

/** Charge les coups déjà joués, puis affiche la partie. */
function OnlineGame({ room, seat, onHome, onNew, onOpen }: { room: Room; seat: number; onHome: () => void; onNew: () => void; onOpen: (code: string) => void }) {
  const [loaded, setLoaded] = useState<{ saved: SavedGame; rows: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchMoves(room.code).then((moves) => {
      if (cancelled) return;
      const r = replayMoves(room, moves);
      setLoaded({
        rows: r.count,
        saved: {
          version: 1,
          names: room.seats.map((s) => s.name),
          seats: room.seats.map((s) => seatKindToSeat(s.kind)),
          colors: room.seats.map((s) => s.color),
          extensions: room.extensions,
          seed: room.seed,
          actions: r.actions,
        },
      });
    }, (e: Error) => setError(e.message));
    return () => { cancelled = true; };
  }, [room]);
  const online = useMemo<OnlineLink | undefined>(() => (loaded ? { room, mySeat: seat, rows: loaded.rows } : undefined), [loaded, room, seat]);

  if (error) {
    return <main className="setup"><div className="setup-card"><p className="error">{error}</p><button onClick={onHome}>Accueil</button></div></main>;
  }
  if (!loaded || !online) return <main className="setup"><div className="setup-card"><p className="muted">Chargement de la partie…</p></div></main>;
  return <Game key={room.code} saved={loaded.saved} online={online} onHome={onHome} onReplay={onNew} onNew={onNew} onRematch={onOpen} />;
}
