/** Une partie : à plusieurs sur le même écran, ou en ligne entre amis. Plateau + panneau latéral. */
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AI_LABEL, type AiLevel, chooseLanding, figureAction } from "../ai";
import { askAi } from "../ai/client";
import {
  type Action, type FigureKind, GOODS, type GameState, type ScoreEvent, apply, canPlace, hasFigureChoice, isRiverTile, legalAbbot, legalFly, legalMeeples, legalRecall, meeplesOn, ranking, surroundingCount,
} from "../engine";
import { figureSpots, meepleAction } from "./figures";
import { DIE_ROLL, currentFlight } from "./flight";
import { Board, type BoardProps, type Pending, type Popup } from "./Board";
import { MeepleIcon } from "./Meeple";
import { GoodIcon } from "./GoodIcon";
import { Crenels } from "./Crenels";
import { GOOD_LABEL, KIND_LABEL, playerColor, setPlayerColors } from "./players";
import { Rules } from "./Rules";
import { type SavedGame, replay, seatsOf, storeGame } from "./save";
import { Pile } from "./Pile";
import { ScoreTrack } from "./ScoreTrack";
import { tileUrl } from "./tileArt";
import { type Finale, buildFinale, pendingAbbot, pendingBig, pendingFigure, pendingMeeples, shownScore } from "./finale";
import { RewardPanel } from "../account/AccountUI";
import { type Reward, recordGame, useAccount } from "../account/account";
import {
  type Move, type Room, acceptMove, fetchMoves, fetchRoom, listen, playMoves, rematchRoom, rememberSeat, replayMoves, setStandIn,
} from "../online/net";
import { playDraw, playEndHorn, playFanfare, playMeeple, playReturn, playRotate, playScore, playTile, playYourTurn, useMuted } from "./sound";
import { callAttention } from "./attention";
import { ENDING_MS, EndBanner } from "./EndBanner";

interface Props {
  saved: SavedGame;
  /** Retour à l'accueil (la partie reste enregistrée). */
  onHome: () => void;
  /** Nouvelle partie avec les mêmes joueurs. */
  onReplay: () => void;
  /** Nouvelle partie à configurer. */
  onNew: () => void;
  /** Partie en ligne : le salon, notre place, et le nombre de coups déjà en ligne. */
  online?: OnlineLink;
  /** En ligne : ouvrir le salon de la revanche. */
  onRematch?: (code: string) => void;
}

export interface OnlineLink {
  room: Room;
  mySeat: number;
  /** Coups déjà en ligne (écartés compris). */
  rows: number;
}

/** Qui joue une place sur cet écran : nous, une IA que l'on fait jouer, ou quelqu'un à distance. */
type Control = "local" | "ai" | "remote";

let popupId = 0;

/** Couper ou remettre le son (touche M). */
function SoundButton({ className }: { className: string }) {
  const [muted, toggle] = useMuted();
  return (
    <button className={className} onClick={toggle} aria-pressed={muted}
      title={muted ? "Remettre le son (M)" : "Couper le son (M)"} aria-label={muted ? "Remettre le son" : "Couper le son"}>
      {muted ? <SpeakerIcon off /> : <SpeakerIcon />}
    </button>
  );
}

function SpeakerIcon({ off = false }: { off?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 6h2.5l3.5-3v10l-3.5-3h-2.5z" fill="currentColor" />
      {off ? <path d="M11 6l3.5 4M14.5 6L11 10" /> : <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4" />}
    </svg>
  );
}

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

const PANEL_KEY = "aigues-mortes:panneau";

/** Panneau de droite affiché ou masqué (choix retenu), touche P. */
function usePanel() {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(PANEL_KEY) !== "masque"; } catch { return true; }
  });
  const toggle = useCallback(() => {
    setOpen((o) => {
      try { localStorage.setItem(PANEL_KEY, o ? "masque" : "affiche"); } catch { /* stockage indisponible */ }
      return !o;
    });
  }, []);
  return { open, toggle };
}

const Board3D = lazy(() => import("./three/Board3D"));
const VIEW_KEY = "aigues-mortes:vue";

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Vue 2D ou 3D selon le choix du joueur (retenu), en 2D si la 3D n'est pas possible. */
function useView3d() {
  const webgl = useMemo(hasWebGL, []);
  const [view3d, setView3d] = useState(() => {
    // 3D par défaut ; la 2D seulement si le joueur l'a choisie (ou sans WebGL).
    try { return localStorage.getItem(VIEW_KEY) !== "2d"; } catch { return true; }
  });
  const toggle = () => {
    setView3d(!view3d);
    try { localStorage.setItem(VIEW_KEY, view3d ? "2d" : "3d"); } catch { /* stockage indisponible */ }
  };
  return { webgl, on: webgl && view3d, toggle };
}

/**
 * Le plateau 2D, ou la table 3D. En 3D, la pioche et la piste de score sont sur la table :
 * la piste du plateau 2D (children) n'est pas affichée.
 */
function BoardView({ is3d, webgl, toggle, ...props }: BoardProps & { is3d: boolean; webgl: boolean; toggle: () => void }) {
  const flat = <Board {...props} onToggleView={webgl ? toggle : undefined} />;
  if (!is3d) return flat;
  return (
    <Suspense fallback={flat}>
      <Board3D {...props} onToggleView={toggle} />
    </Suspense>
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Game({ saved, onHome, onReplay, onNew, online, onRematch }: Props) {
  const view = useView3d();
  const panel = usePanel();
  const [, toggleSound] = useMuted();
  setPlayerColors(saved.colors);
  const seats = useMemo(() => seatsOf(saved), [saved]);
  const [game, setGame] = useState(() => {
    let actions = saved.actions;
    let state = replay(saved);
    // Rechargé entre la tuile et le pion d'une IA : elle rejouera son tour en entier.
    if (!online && state.phase === "meeple" && seats[state.current] !== "human") {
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
  /** Intermède « Fin de la partie », juste avant le décompte. */
  const [ending, setEnding] = useState(false);
  /** Décompte final en cours sur la table 3D (le classement s'affiche ensuite). */
  const [finale, setFinale] = useState<Finale | null>(null);
  const view3dRef = useRef(view.on);
  view3dRef.current = view.on;
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState(false);
  const { state } = game;
  const seat = state.phase === "end" ? "human" : seats[state.current]!;
  /** En ligne : le salon tel qu'il est maintenant (relèves par une IA, revanche proposée). */
  const [room, setRoom] = useState<Room | null>(online?.room ?? null);
  /** L'IA qui tient la place d'un ami absent, s'il y en a une. */
  const standIn = useCallback((i: number): AiLevel | null => room?.seats[i]?.stand_in ?? null, [room]);
  // En ligne, seul l'hôte (place 0) fait jouer les IA, y compris celles qui relèvent un ami ;
  // chacun ne joue que sa place.
  const control = useCallback((i: number): Control => {
    if (!online) return seats[i] === "human" ? "local" : "ai";
    const ai = seats[i] !== "human" || standIn(i) !== null;
    if (i === online.mySeat) return ai ? "remote" : "local";
    return ai && online.mySeat === 0 ? "ai" : "remote";
  }, [online, seats, standIn]);
  /** Le niveau de l'IA qui joue cette place (la sienne, ou celle qui relève l'ami). */
  const aiLevel = (i: number): AiLevel | null => standIn(i) ?? (seats[i] === "human" ? null : seats[i] as AiLevel);
  const ctrl: Control = state.phase === "end" ? "local" : control(state.current);
  /** Ce n'est pas à nous de jouer (IA, ou joueur à distance). */
  const aiTurn = ctrl !== "local";
  const remoteTurn = ctrl === "remote";
  /** En ligne : places dont le joueur a la page ouverte. */
  const [present, setPresent] = useState<Set<number>>(() => new Set(online ? [online.mySeat] : []));

  const showScores = useCallback((events: ScoreEvent[]) => {
    const fresh = events.flatMap((ev) => {
      const pts = ev.tiles.map((k) => k.split(",").map(Number) as [number, number]);
      const x = (pts.reduce((a, p) => a + p[0], 0) / pts.length) * 100 + 50;
      const y = (pts.reduce((a, p) => a + p[1], 0) / pts.length) * 100 + 50;
      return ev.players.map((p, i) => ({ id: ++popupId, x, y: y + i * 26, text: `+${ev.points}`, color: playerColor(p) }));
    });
    if (!fresh.length) return;
    playScore(Math.max(...events.map((e) => e.points)), events.some((e) => e.final));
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
    if (!online) storeGame({ ...saved, actions: g.actions });
  }, [saved, online]);

  // En ligne : nos coups attendent la fin du tour (on peut encore reprendre la tuile), puis partent
  // ensemble. `rows` compte les coups en ligne, pour numéroter les suivants.
  const outbox = useRef<Array<{ seat: number; action: Action }>>([]);
  const rows = useRef(online?.rows ?? 0);
  const sending = useRef(false);
  const resyncRef = useRef<(hard: boolean) => void>(() => {});
  const flush = useCallback(async () => {
    if (!online || sending.current || !outbox.current.length) return;
    sending.current = true;
    const batch = outbox.current.splice(0);
    const n = rows.current;
    rows.current += batch.length;
    try {
      await playMoves(online.room.code, n, batch);
      setError(null);
    } catch (e) {
      rows.current = n;
      if (/autre coup|IA joue/.test((e as Error).message)) {
        // Quelqu'un a joué entre-temps, ou la place a changé de mains : on repart de la partie en ligne.
        resyncRef.current(true);
      } else {
        outbox.current.unshift(...batch);
        setError(`Connexion perdue, nouvel essai… (${(e as Error).message})`);
        setTimeout(() => void flush(), 2500);
      }
    } finally {
      sending.current = false;
    }
  }, [online]);

  const act = useCallback(function act(a: Action, remote = false) {
    const g = live.current;
    let next: GameState;
    try {
      next = apply(g.state, a);
    } catch (e) {
      setError((e as Error).message);
      return;
    }
    setError(null);
    commit({ state: next, actions: [...g.actions, a], prev: a.type === "place" && !remote ? g.state : null });
    if (online && !remote) {
      outbox.current.push({ seat: g.state.current, action: a });
      // Fin du tour (ou de la partie) : on l'envoie.
      if (next.phase !== "meeple") void flush();
    }
    const fresh = next.log.slice(g.state.log.length);
    // En 3D, les bruits des pions (et des tuiles des IA) viennent de la table, à leur arrivée.
    const flat = !view3dRef.current;
    if (a.type === "place" && (flat || control(g.state.current) === "local")) playTile();
    if ((a.type === "meeple" || a.type === "land") && flat) playMeeple();
    if (flat && Object.entries(g.state.board).some(([k, t]) => meeplesOn(t).length > (next.board[k] ? meeplesOn(next.board[k]!).length : 0))) setTimeout(playReturn, 350);
    // Machine volante sans rien où se poser : le meeple rentre, on le dit une fois le dé arrêté.
    const flown = a.type === "fly" ? next.flights?.at(-1) : undefined;
    if (flown && flown.landed === null) {
      const [tx, ty] = flown.to.split(",").map(Number) as [number, number];
      const id = ++popupId;
      setTimeout(() => {
        setPopups((ps) => [...ps, { id, x: tx * 100 + 50, y: ty * 100 + 50, text: "Raté !", color: playerColor(flown.player) }]);
        setTimeout(() => setPopups((ps) => ps.filter((p) => p.id !== id)), 2200);
      }, DIE_ROLL * 1000);
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (next.phase === "end" && g.state.phase !== "end") {
      // Fin de partie : d'abord l'intermède « Fin de la partie », puis le décompte.
      showScores(fresh.filter((e) => !e.final));
      setShowEnd(false);
      setEnding(true);
      setTimeout(playEndHorn, 150);
      const f = view3dRef.current && !reduced ? buildFinale(g.state, a, next) : null;
      if (f && (f.events.length || f.meeples.length)) {
        // En 3D, le décompte se joue pas à pas sur la table (il attend la fin de l'intermède).
        setFinale(f);
      } else {
        const finals = fresh.filter((e) => e.final);
        setTimeout(() => {
          setEnding(false);
          showScores(finals);
          setTimeout(() => { setShowEnd(true); playFanfare(); }, finals.length ? 1600 : 300);
        }, ENDING_MS);
      }
    } else {
      showScores(fresh);
    }
    if (a.type !== "place") setRot(0);
    setPending(null);
    // Aucun pion possible (plus de réserve, ou aucune zone libre) : un joueur humain passe tout seul.
    // Les IA, elles, passent d'elles-mêmes.
    if (!remote && a.type === "place" && next.phase === "meeple" && control(next.current) === "local" && !hasFigureChoice(next)) {
      act({ type: "pass" });
    }
  }, [commit, showScores, control, online, flush]);

  // En ligne : les coups des autres arrivent un par un, au rythme d'une IA « normale ».
  const inbox = useRef<Move[]>([]);
  const draining = useRef(false);
  const drain = useCallback(async () => {
    if (draining.current) return;
    draining.current = true;
    try {
      while (inbox.current.length) {
        const m = inbox.current.shift()!;
        if (m.n < rows.current) continue; // déjà joué (le nôtre, ou reçu deux fois)
        if (m.n > rows.current) { resyncRef.current(false); break; } // un trou : on relit tout
        rows.current++;
        if (!acceptMove(live.current.state, m)) continue;
        act(m.action, true);
        if (m.action.type === "place") await wait(SPEEDS.normale);
      }
    } finally {
      draining.current = false;
    }
  }, [act]);

  /** Relit la partie en ligne : joue ce qui manque, ou repart de zéro si l'on s'est écarté. */
  const resync = useCallback(async (hard: boolean) => {
    if (!online) return;
    let moves: Move[];
    try {
      moves = await fetchMoves(online.room.code);
    } catch (e) {
      setError(`Connexion perdue : ${(e as Error).message}`);
      return;
    }
    const sentOk = !outbox.current.length || live.current.state.phase === "meeple";
    if (!hard && sentOk && moves.length >= rows.current) {
      inbox.current.push(...moves.slice(rows.current));
      void drain();
      return;
    }
    const r = replayMoves(online.room, moves);
    outbox.current = [];
    rows.current = r.count;
    live.current = { state: r.state, actions: r.actions, prev: null };
    setGame(live.current);
    setPending(null);
  }, [online, drain]);
  resyncRef.current = (hard) => void resync(hard);

  useEffect(() => {
    if (!online) return;
    const code = online.room.code;
    const refreshRoom = () => fetchRoom(code).then((r) => { if (r) setRoom(r); }, () => {});
    return listen(code, online.mySeat, {
      onRoom: () => void refreshRoom(),
      onMove: (m) => { inbox.current.push(m); void drain(); },
      onPresence: (p) => setPresent(new Set([...p, online.mySeat])),
      onReconnect: () => { resyncRef.current(false); void refreshRoom(); },
    });
  }, [online, drain]);

  // Tour d'une IA : elle réfléchit (dans un worker), pose sa tuile, puis son pion.
  // Clé du tour, et non de la phase : poser la tuile ne doit pas interrompre la suite.
  const aiKey = ctrl === "ai" ? state.turn : null;
  const level = ctrl === "ai" ? aiLevel(state.current) : null;
  useEffect(() => {
    if (aiKey === null || level === null || live.current.state.phase !== "tile") return;
    let cancelled = false;
    const start = performance.now();
    (async () => {
      let turn;
      try {
        turn = await askAi(live.current.state, level);
      } catch (e) {
        if (!cancelled) setError(`L'IA n'a pas pu jouer : ${(e as Error).message}`);
        return;
      }
      await wait(Math.max(0, SPEEDS[speedRef.current] - (performance.now() - start)));
      if (cancelled) return;
      act({ type: "place", ...turn.place });
      await wait(SPEEDS[speedRef.current]);
      if (cancelled) return;
      act(figureAction(turn));
    })();
    return () => { cancelled = true; };
    // `level` et `act` sont stables pour un même tour.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiKey, level]);

  // Machine volante d'une IA : le dé roule, puis elle choisit où atterrir (aussi après un rechargement).
  const aiLanding = ctrl === "ai" && state.phase === "vol" ? state.turn : null;
  useEffect(() => {
    if (aiLanding === null || level === null) return;
    const t = setTimeout(() => {
      const s = live.current.state;
      if (s.phase === "vol" && s.turn === aiLanding) act({ type: "land", zone: chooseLanding(s, level) });
    }, DIE_ROLL * 1000 + SPEEDS[speedRef.current]);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiLanding, level]);

  // En ligne : c'est à nous. Une clochette (pas au chargement de la page), et le titre de
  // l'onglet clignote tant qu'il est caché.
  const myTurn = !!online && state.phase === "tile" && ctrl === "local";
  const wasMyTurn = useRef(myTurn);
  useEffect(() => {
    const was = wasMyTurn.current;
    wasMyTurn.current = myTurn;
    if (!myTurn) return;
    if (!was) playYourTurn();
    return callAttention("À vous !");
  }, [myTurn]);

  // Décompte : une étape après l'autre (les prés, plus longs à lire, restent un peu plus).
  useEffect(() => {
    if (!finale) return;
    const done = finale.step >= finale.events.length;
    const shown = finale.events[finale.step - 1];
    // La première étape attend la fin de l'intermède « Fin de la partie ».
    const delay = finale.step === 0 ? ENDING_MS + 300 : shown?.kind === "pre" ? 2300 : 1600;
    const t = setTimeout(() => {
      if (finale.step === 0) setEnding(false);
      if (done) { setFinale(null); setShowEnd(true); playFanfare(); return; }
      const ev = finale.events[finale.step];
      if (ev) showScores([ev]);
      setFinale((f) => f && { ...f, step: f.step + 1 });
    }, delay);
    return () => clearTimeout(t);
  }, [finale, showScores]);
  const skipFinale = () => { setFinale(null); setEnding(false); setShowEnd(true); };

  // Partie terminée, joueur connecté : elle compte pour son historique, son XP et ses succès.
  const account = useAccount();
  const [reward, setReward] = useState<Reward | null>(null);
  const [recording, setRecording] = useState(false);
  const recorded = useRef(false);
  useEffect(() => {
    if (state.phase !== "end" || account.status !== "in" || recorded.current) return;
    const me = online ? online.mySeat : seats.indexOf("human");
    if (me < 0) return; // que des IA : personne à créditer
    recorded.current = true;
    setRecording(true);
    recordGame({
      state, seat: me, seats, extensions: saved.extensions,
      mode: online ? "online" : seats.filter((s) => s === "human").length > 1 ? "local" : "ia",
      key: online ? `online:${online.room.code}` : `local:${saved.seed}:${state.players.map((p) => p.name).join("|")}`,
      players: state.players.map((p, i) => ({ name: p.name, kind: seats[i]!, color: saved.colors?.[i] ?? i, score: p.score })),
    }).then(setReward, (e: Error) => {
      recorded.current = false;
      setError(`Partie non enregistrée dans votre compte : ${e.message}`);
    }).finally(() => setRecording(false));
  }, [state, account.status, online, seats, saved]);
  // Pendant l'intermède de fin, les points du décompte ne sont pas encore comptés.
  const counting = finale ?? (ending ? { events: state.log.filter((e) => e.final), meeples: [], step: 0 } : null);
  const score = (i: number) => shownScore(state, counting, i);

  // En ligne : confier la place d'un ami absent à une IA (l'hôte), ou la reprendre.
  const [standBusy, setStandBusy] = useState(false);
  const changeStandIn = async (i: number, lvl: AiLevel | null) => {
    if (!online) return;
    setStandBusy(true);
    try {
      await setStandIn(online.room.code, i, lvl);
      const r = await fetchRoom(online.room.code);
      if (r) setRoom(r);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStandBusy(false);
    }
  };
  const myStandIn = online ? standIn(online.mySeat) : null;
  const isHost = online?.mySeat === 0;

  // Revanche : le même salon de joueurs, une nouvelle partie (le premier qui la demande la crée).
  const [rematching, setRematching] = useState(false);
  const rematch = online && onRematch ? async () => {
    setRematching(true);
    try {
      const code = await rematchRoom(online.room.code);
      rememberSeat(code, online.mySeat);
      onRematch(code);
    } catch (e) {
      setError((e as Error).message);
      setRematching(false);
    }
  } : null;
  const rematchLabel = room?.rematch ? "Rejoindre la revanche" : "Revanche";

  const changeSpeed = (s: Speed) => {
    setSpeed(s);
    try { localStorage.setItem(SPEED_KEY, s); } catch { /* stockage indisponible */ }
  };

  const undo = useCallback(() => {
    const g = live.current;
    if (!g.prev) return;
    if (online) outbox.current.pop();
    commit({ state: g.prev, actions: g.actions.slice(0, -1), prev: null });
  }, [commit]);

  const rotate = useCallback(() => {
    playRotate();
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
    // En 2D la tuile se pose aussitôt ; en 3D elle quitte la main (et sonne en arrivant).
    if (!view3dRef.current) playTile(true);
    else if (!pending) playDraw();
    setPending({ x, y, rot: r });
    setRot(r);
  }, [pending, rot, rotate]);

  // P : masquer ou afficher le panneau (aussi pendant le tour d'une IA).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "p" || e.key === "P") { e.preventDefault(); panel.toggle(); }
      else if (e.key === "m" || e.key === "M") { e.preventDefault(); toggleSound(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel.toggle, toggleSound]);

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
  }, [state, rotate, confirm, act, undo, aiTurn]);

  const current = state.players[state.current]!;
  /** Extension de l'abbé : ce que le joueur peut faire de son abbé ce tour-ci. */
  const abbotExt = saved.extensions?.includes("abbe") ?? false;
  const spots = state.phase === "meeple" ? figureSpots(state) : [];
  const bigsExt = saved.extensions?.includes("auberges") ?? false;
  const tradersExt = saved.extensions?.includes("marchands") ?? false;
  const recallTile = state.phase === "meeple" ? legalRecall(state) : null;
  const recallPoints = (() => {
    if (!recallTile) return 0;
    const t = state.board[recallTile]!;
    const [x, y] = recallTile.split(",").map(Number) as [number, number];
    return t.meeple ? 1 + surroundingCount(state.board, x, y) : 0;
  })();
  const color = playerColor(state.current);
  const shownRot = pending?.rot ?? rot;

  return (
    <div className={`game${panel.open ? "" : " panel-hidden"}`}>
      <BoardView
        is3d={view.on}
        finale={finale}
        shownScores={counting ? state.players.map((_, i) => score(i)) : undefined}
        viewer={online ? online.mySeat : Math.max(0, seats.indexOf("human"))}
        lastAction={game.actions[game.actions.length - 1]}
        webgl={view.webgl}
        toggle={view.toggle}
        state={state}
        rot={rot}
        pending={pending}
        popups={popups}
        onCell={onCell}
        onRotate={rotate}
        onConfirm={confirm}
        onMeeple={(zone, kind) => act(meepleAction(zone, kind))}
        onPass={() => act({ type: "pass" })}
        onRecall={(tile) => act({ type: "recall", tile })}
        onFly={() => act({ type: "fly" })}
        onLand={(zone) => act({ type: "land", zone })}
        interactive={!aiTurn}
      >
        <ScoreTrack
          scores={state.players.map((_, i) => score(i))}
          colors={state.players.map((_, i) => playerColor(i))}
          names={state.players.map((p) => p.name)}
        />
      </BoardView>

      {!panel.open && (
        <MiniBar
          state={state}
          scores={state.players.map((_, i) => score(i))}
          rot={aiTurn ? 0 : shownRot}
          aiTurn={aiTurn}
          onRotate={!aiTurn && state.phase === "tile" ? rotate : undefined}
          onOpen={panel.toggle}
          details={view.on ? null : { abbot: abbotExt, big: bigsExt, traders: tradersExt, finale }}
        />
      )}

      <aside className="panel" hidden={!panel.open}>
        <header className="panel-head">
          <div>
            <h1>Aigues-Mortes</h1>
            <Crenels />
          </div>
          <SoundButton className="panel-sound" />
          <button className="panel-close" onClick={panel.toggle} title="Masquer le panneau (P)" aria-label="Masquer le panneau">»</button>
        </header>

        {state.phase !== "end" ? (
          <section className="turn" style={{ "--player": color } as React.CSSProperties}>
            <div className="turn-who">
              <MeepleIcon color={color} size={22} />
              <span>Au tour de <strong>{current.name}</strong></span>
              {seat !== "human" && <span className="ai-tag">IA {AI_LABEL[seat]}</span>}
              {standIn(state.current) && <span className="ai-tag">relevé par l'IA</span>}
              {remoteTurn && seat === "human" && !standIn(state.current) && <span className="ai-tag">{present.has(state.current) ? "en ligne" : "absent"}</span>}
            </div>
            <Pile
              count={state.deck.length}
              tile={state.phase === "tile" ? state.tile : null}
              rot={aiTurn ? 0 : shownRot}
              drawKey={String(state.turn)}
              onRotate={!aiTurn && state.phase === "tile" ? rotate : undefined}
              flat={view.on}
            />
            {aiTurn && (
              <p className="hint thinking">
                {remoteTurn && seat === "human" && !standIn(state.current) && !present.has(state.current)
                  ? `${current.name} a quitté la partie ; elle reprendra à son retour`
                  : state.phase === "tile"
                    ? remoteTurn && seat === "human" && !standIn(state.current) ? "Choisit où poser sa tuile" : "Réfléchit"
                    : state.phase === "vol"
                      ? `Machine volante, le dé donne ${currentFlight(state)?.roll ?? "?"} : choisit où atterrir`
                      : "Choisit où poser un meeple"}
                <span className="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>
              </p>
            )}
            {isHost && remoteTurn && seat === "human" && !standIn(state.current) && !present.has(state.current) && (
              <div className="actions">
                <button onClick={() => void changeStandIn(state.current, "medium")} disabled={standBusy}>Faire jouer l'IA à sa place</button>
              </div>
            )}
            {myStandIn && (
              <div className="stand-in-note">
                <p className="hint">Une IA joue à votre place depuis votre absence.</p>
                <div className="actions">
                  <button className="primary" onClick={() => void changeStandIn(online!.mySeat, null)} disabled={standBusy}>Reprendre la main</button>
                </div>
              </div>
            )}
            {state.bonus && state.phase === "tile" && (
              <p className="bonus-turn" role="status">
                <MeepleIcon color={color} size={16} kind="batisseur" /> Tour en plus grâce au bâtisseur
              </p>
            )}
            {!aiTurn && state.phase === "tile" && state.tile && (
              <>
                  <p className="hint">
                    {pending
                      ? "Tournez la tuile si besoin, puis validez."
                      : isRiverTile(state.tile)
                        ? "Prolongez la rivière. Elle ne tourne jamais deux fois de suite du même côté."
                        : "Choisissez une case en pointillés."}
                  </p>
                <div className="actions">
                  <button onClick={rotate}>Tourner <kbd>R</kbd></button>
                  <button className="primary" onClick={confirm} disabled={!pending}>Poser <kbd>⏎</kbd></button>
                </div>
              </>
            )}
            {!aiTurn && state.phase === "vol" && (() => {
              const f = currentFlight(state)!;
              return (
                <p className="hint flight-hint">
                  <span className="die-chip" aria-label={`Le dé donne ${f.roll}`}>{f.roll}</span>
                  Votre meeple vole de {f.roll} tuile{f.roll > 1 ? "s" : ""}. Choisissez où il atterrit : une route, une ville ou une abbaye pas encore terminée, même occupée.
                </p>
              );
            })()}
            {!aiTurn && state.phase === "meeple" && (
              <>
                {legalFly(state) && (
                  <button className="recall fly" onClick={() => act({ type: "fly" })}
                    title="Au lieu de poser un meeple ici : il monte dans la machine volante, le dé décide de la distance (1 à 3 tuiles) dans le sens de la flèche">
                    <MeepleIcon color={color} size={16} /> Faire voler un meeple
                  </button>
                )}
                <p className="hint">
                  {spots.length === 0 && legalFly(state)
                    ? "Envoyez un meeple dans la machine volante, ou passez."
                    : spots.length === 0
                    ? recallTile ? "Plus de meeple à poser ici, mais vous pouvez rappeler votre abbé." : "Plus de meeple en réserve."
                    : spots.some((p) => p.kinds.length > 1)
                      ? "Cliquez sur un cercle de la tuile : si plusieurs figures peuvent y aller, choisissez laquelle. Ou passez."
                      : spots.every((p) => p.kinds[0] === "abbe")
                        ? "Posez l'abbé dans le jardin, ou passez."
                        : spots.every((p) => p.kinds[0] === "grand")
                          ? "Posez votre grand meeple sur un des cercles de la tuile, ou passez."
                          : spots.every((p) => p.kinds[0] === "batisseur")
                            ? "Posez votre bâtisseur sur votre route ou votre ville, ou passez."
                            : spots.every((p) => p.kinds[0] === "cochon")
                              ? "Posez votre cochon dans votre pré, ou passez."
                              : "Posez un meeple sur un des cercles de la tuile, ou passez."}
                </p>
                {recallTile && (
                  <button className="recall" onClick={() => act({ type: "recall", tile: recallTile })}
                    title="Au lieu de poser un meeple : l'abbé quitte sa tuile et rapporte ses points tout de suite">
                    <MeepleIcon color={color} size={16} abbot /> Rappeler l'abbé (+{recallPoints} point{recallPoints > 1 ? "s" : ""})
                  </button>
                )}
                <div className="actions">
                  <button onClick={undo} disabled={!game.prev}>Reprendre la tuile</button>
                  <button className="primary" onClick={() => act({ type: "pass" })}>Sans meeple <kbd>⏎</kbd></button>
                </div>
              </>
            )}
            {error && <p className="error" role="alert">{error}</p>}
          </section>
        ) : (
          finale ? (
            <section className="turn finale-card">
              <p><strong>Décompte final</strong> <span className="muted">{Math.min(finale.step, finale.events.length)} / {finale.events.length}</span></p>
              {(() => {
                const ev = finale.events[finale.step - 1];
                if (!ev) return <p className="hint">Les zones inachevées et les prés rapportent leurs derniers points.</p>;
                return (
                  <p className="finale-now" aria-live="polite">
                    {ev.players.map((p) => <MeepleIcon key={p} color={playerColor(p)} size={18} />)}
                    <span>{KIND_LABEL[ev.kind]} : <strong>+{ev.points}</strong> pour {ev.players.map((p) => state.players[p]!.name).join(" et ")}</span>
                  </p>
                );
              })()}
              <div className="actions">
                <button className="primary" onClick={skipFinale}>Voir le classement</button>
              </div>
            </section>
          ) : ending ? (
            <section className="turn">
              <p><strong>Fin de la partie…</strong></p>
              <p className="hint">Le décompte commence.</p>
            </section>
          ) : (
            <section className="turn">
              <p><strong>Partie terminée.</strong></p>
              <div className="actions">
                <button onClick={() => setShowEnd(true)}>Voir le classement</button>
                {!online && <button className="primary" onClick={onReplay}>Rejouer</button>}
                {rematch && <button className="primary" onClick={() => void rematch()} disabled={rematching}>{rematchLabel}</button>}
              </div>
            </section>
          )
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
                  {online && i === online.mySeat && <span className="ai-mini"> · vous</span>}
                  {standIn(i) && <span className="ai-mini" title="Une IA joue à sa place"> · IA</span>}
                  {online && seats[i] === "human" && i !== online.mySeat && (
                    <span className={`presence${present.has(i) ? " on" : ""}`} title={present.has(i) ? "En ligne" : "Absent"} aria-label={present.has(i) ? "en ligne" : "absent"} />
                  )}
                  {isHost && i !== 0 && seats[i] === "human" && state.phase !== "end" && (
                    <button className="link stand-in-toggle" disabled={standBusy}
                      title={standIn(i) ? "Lui rendre sa place" : "Faire jouer une IA à sa place"}
                      onClick={() => void changeStandIn(i, standIn(i) ? null : "medium")}>
                      {standIn(i) ? "rendre" : "relever"}
                    </button>
                  )}
                </span>
                {/* Pendant le décompte, les pions encore sur le plateau ne sont pas rentrés. */}
                <span className="reserve" title={`${p.meeples - pendingMeeples(finale, i)} meeple${p.meeples - pendingMeeples(finale, i) > 1 ? "s" : ""} en réserve`}>
                  {p.meeples - pendingMeeples(finale, i)}<MeepleIcon color="var(--muted)" size={12} />
                  {bigsExt && (
                    <span className={`reserve-abbot${p.bigs > 0 && !pendingBig(finale, i) ? "" : " away"}`}
                      title={p.bigs > 0 && !pendingBig(finale, i) ? "Grand meeple en réserve" : "Grand meeple sur le plateau"}>
                      <MeepleIcon color="var(--muted)" size={16} />
                    </span>
                  )}
                  {abbotExt && (
                    <span className={`reserve-abbot${p.abbots > 0 && !pendingAbbot(finale, i) ? "" : " away"}`}
                      title={p.abbots > 0 && !pendingAbbot(finale, i) ? "Abbé en réserve" : "Abbé sur le plateau"}>
                      <MeepleIcon color="var(--muted)" size={13} abbot />
                    </span>
                  )}
                  {tradersExt && (
                    <>
                      <span className={`reserve-abbot${p.builders > 0 && !pendingFigure(finale, i, "builder") ? "" : " away"}`}
                        title={p.builders > 0 && !pendingFigure(finale, i, "builder") ? "Bâtisseur en réserve" : "Bâtisseur sur le plateau"}>
                        <MeepleIcon color="var(--muted)" size={14} kind="batisseur" />
                      </span>
                      <span className={`reserve-abbot${p.pigs > 0 && !pendingFigure(finale, i, "pig") ? "" : " away"}`}
                        title={p.pigs > 0 && !pendingFigure(finale, i, "pig") ? "Cochon en réserve" : "Cochon sur le plateau"}>
                        <MeepleIcon color="var(--muted)" size={15} kind="cochon" />
                      </span>
                    </>
                  )}
                </span>
                <span className="score">{score(i)}</span>
                {tradersExt && GOODS.some((g) => p.goods[g] > 0) && (
                  <span className="goods" aria-label="Jetons de marchandise">
                    {GOODS.filter((g) => p.goods[g] > 0).map((g) => (
                      <span key={g} className={`good good-${g}`} title={`${GOOD_LABEL[g]} : ${p.goods[g]} jeton${p.goods[g] > 1 ? "s" : ""}`}>
                        <GoodIcon good={g} size={17} />{p.goods[g]}
                      </span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="deck">{state.deck.length} tuile{state.deck.length > 1 ? "s" : ""} dans la pioche</p>
          {seats.some((_, i) => control(i) === "ai") && (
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
              {[...state.log].filter((ev) => !counting || !counting.events.slice(counting.step).includes(ev)).reverse().slice(0, 12).map((ev, i) => (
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

        <footer className="panel-foot">
          <details className="help">
            <summary>Commandes</summary>
            <ul>
              <li>Au doigt : glisser pour déplacer, pincer pour zoomer (et tourner à deux doigts en 3D). Toucher une case pour y poser la tuile.</li>
              <li>Glisser : déplacer le plateau. Molette : zoomer.</li>
              <li><kbd>C</kbd> : voir tout le plateau.</li>
              <li>En 3D : <kbd>Q</kbd> / <kbd>E</kbd>, ou Maj + glisser : tourner autour du plateau.</li>
              <li><kbd>R</kbd> ou clic droit : tourner la tuile.</li>
              <li><kbd>⏎</kbd> : poser la tuile, ou ne pas poser de meeple.</li>
              <li><kbd>Échap</kbd> : annuler la case choisie.</li>
              <li><kbd>P</kbd> : masquer ou afficher ce panneau.</li>
              <li><kbd>M</kbd> : couper ou remettre le son.</li>
            </ul>
          </details>
          {online && <p className="muted small online-code">En ligne · salon <strong>{online.room.code}</strong></p>}
          <div className="foot-links">
            <button className="link" onClick={() => setRules(true)}>Comment jouer</button>
            <button className="link" onClick={onHome}>Menu</button>
          </div>
        </footer>
      </aside>

      {ending && <EndBanner colors={state.players.map((_, i) => playerColor(i))} />}
      {state.phase === "end" && showEnd && (
        <EndScreen state={state} gardens={abbotExt} goods={tradersExt} onClose={() => setShowEnd(false)} onHome={onHome} onNew={onNew}
          onReplay={online ? rematch ?? onReplay : onReplay} replayLabel={online ? rematchLabel : "Rejouer"} replayBusy={rematching}
          reward={<RewardPanel reward={reward} pending={recording} />} />
      )}
      {rules && <Rules onClose={() => setRules(false)} />}
    </div>
  );
}

/** Quand le panneau est masqué : à qui le tour, la tuile en main, les scores, et de quoi le rouvrir. */
function MiniBar({ state, scores, rot, aiTurn, onRotate, onOpen, details }: {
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
function MiniReserve({ state, i, abbot, big, traders, finale }: {
  state: GameState; i: number; abbot: boolean; big: boolean; traders: boolean; finale: Finale | null;
}) {
  const p = state.players[i]!;
  const home = (n: number, away: boolean) => (n > 0 && !away ? "" : " away");
  return (
    <span className="mini-reserve">
      <span title="Meeples en réserve">{p.meeples - pendingMeeples(finale, i)}<MeepleIcon color="var(--muted)" size={10} /></span>
      {big && <span className={`mini-fig${home(p.bigs, pendingBig(finale, i))}`} title="Grand meeple"><MeepleIcon color="var(--muted)" size={12} /></span>}
      {abbot && <span className={`mini-fig${home(p.abbots, pendingAbbot(finale, i))}`} title="Abbé"><MeepleIcon color="var(--muted)" size={11} abbot /></span>}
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

function legalRots(state: GameState, x: number, y: number): number[] {
  const tile = state.tile;
  return tile ? [0, 1, 2, 3].filter((rot) => canPlace(state.board, tile, { x, y, rot }, state.riverTurn)) : [];
}

interface EndProps {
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

function EndScreen({ state, gardens = false, goods = false, onClose, onHome, onReplay, onNew, replayLabel, replayBusy, reward }: EndProps) {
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

