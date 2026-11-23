/**
 * Parties en ligne entre amis (Supabase). Un salon a un code ; chaque joueur y garde une place,
 * prouvée par un secret propre à ce navigateur. La partie elle-même n'est que la suite des coups :
 * chacun la rejoue avec le même moteur, qui écarte un coup illégal.
 * Le client Supabase n'est chargé qu'à la première partie en ligne.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase, supabaseAvailable } from "./supabase";
import type { AiLevel } from "../ai";
import { type Action, type Extension, type GameState, apply, createGame } from "../engine";

export type SeatKind = "host" | "friend" | AiLevel;

export interface RoomSeat {
  seat: number;
  kind: SeatKind;
  name: string;
  color: number;
  claimed: boolean;
  /** Une IA joue cette place à la place de l'ami (décidé par l'hôte). */
  stand_in: AiLevel | null;
}

export interface Room {
  code: string;
  seed: number;
  extensions: Extension[];
  status: "lobby" | "playing";
  /** Le salon de la revanche, une fois proposée. */
  rematch: string | null;
  seats: RoomSeat[];
}

export interface Move {
  n: number;
  seat: number;
  action: Action;
}

/** Le jeu en ligne est-il configuré ? */
export const onlineAvailable = supabaseAvailable;
const db = supabase;

const SECRET_KEY = "aigues-mortes:secret";
/** Le secret de ce navigateur : il prouve nos places dans les salons. */
export function mySecret(): string {
  try {
    let s = localStorage.getItem(SECRET_KEY);
    if (!s) { s = crypto.randomUUID(); localStorage.setItem(SECRET_KEY, s); }
    return s;
  } catch {
    // Sans stockage : un secret pour cette page seulement.
    return (mySecret as { tmp?: string }).tmp ??= crypto.randomUUID();
  }
}

const NAME_KEY = "aigues-mortes:nom";
export function myName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
}
export function rememberName(n: string) {
  try { localStorage.setItem(NAME_KEY, n); } catch { /* stockage indisponible */ }
}

/** Nos places dans les salons (code → place), et le dernier salon ouvert, pour le reprendre. */
const SEATS_KEY = "aigues-mortes:salons";
const LAST_KEY = "aigues-mortes:en-ligne";
export interface OnlineRef { code: string; seat: number }

function seatMap(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SEATS_KEY) ?? "{}") as Record<string, number>; } catch { return {}; }
}
export function seatIn(code: string): number | null {
  const s = seatMap()[code];
  return typeof s === "number" ? s : null;
}
export function rememberSeat(code: string, seat: number) {
  try {
    // Les 20 derniers salons suffisent.
    const m = Object.entries({ ...seatMap(), [code]: seat }).slice(-20);
    localStorage.setItem(SEATS_KEY, JSON.stringify(Object.fromEntries(m)));
    localStorage.setItem(LAST_KEY, code);
  } catch { /* stockage indisponible */ }
}
export function lastOnline(): OnlineRef | null {
  try {
    const code = localStorage.getItem(LAST_KEY);
    const seat = code ? seatIn(code) : null;
    return code && seat !== null ? { code, seat } : null;
  } catch { return null; }
}
export function forgetLastOnline() {
  try { localStorage.removeItem(LAST_KEY); } catch { /* stockage indisponible */ }
}

/** Code lisible : sans 0/O ni 1/I/L. */
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 6);
export const roomLink = (code: string) => `${location.origin}${location.pathname}?salon=${code}`;

/** Message d'erreur lisible, à partir d'une erreur Postgres levée par nos fonctions. */
function fail(e: { message: string } | null): never {
  throw new Error(e?.message
    .replace(/^conflit: .*/, "Un autre coup vient d'être joué.")
    .replace(/^relevé: .*/, "Une IA joue désormais cette place.") ?? "Erreur réseau");
}

export async function createRoom(seats: Array<Pick<RoomSeat, "kind" | "name" | "color">>, extensions: Extension[]): Promise<string> {
  const { data, error } = await (await db()).rpc("create_room", { p_seats: seats, p_extensions: extensions, p_secret: mySecret() });
  if (error) fail(error);
  return data as string;
}

export async function joinRoom(code: string, name: string): Promise<number> {
  const { data, error } = await (await db()).rpc("join_room", { p_code: code, p_name: name, p_secret: mySecret() });
  if (error) fail(error);
  return data as number;
}

export async function startRoom(code: string): Promise<void> {
  const { error } = await (await db()).rpc("start_room", { p_code: code, p_secret: mySecret() });
  if (error) fail(error);
}

/** Envoie des coups joués à la suite ; `n` est le nombre de coups déjà en ligne. */
export async function playMoves(code: string, n: number, moves: Array<{ seat: number; action: Action }>): Promise<void> {
  const { error } = await (await db()).rpc("play_moves", { p_code: code, p_n: n, p_moves: moves, p_secret: mySecret() });
  if (error) fail(error);
}

/** Revanche : le salon suivant, avec les mêmes joueurs (créé par le premier qui la demande). */
export async function rematchRoom(code: string): Promise<string> {
  const { data, error } = await (await db()).rpc("rematch_room", { p_code: code, p_secret: mySecret() });
  if (error) fail(error);
  return data as string;
}

/** Confie la place d'un ami à une IA (l'hôte), ou la lui rend (`null`, l'hôte ou l'ami). */
export async function setStandIn(code: string, seat: number, level: AiLevel | null): Promise<void> {
  const { error } = await (await db()).rpc("set_stand_in", { p_code: code, p_seat: seat, p_level: level, p_secret: mySecret() });
  if (error) fail(error);
}

export async function fetchRoom(code: string): Promise<Room | null> {
  const c = await db();
  const [room, seats] = await Promise.all([
    c.from("rooms").select("code, seed, extensions, status, rematch").eq("code", code).maybeSingle(),
    c.from("room_seats").select("seat, kind, name, color, claimed, stand_in").eq("code", code).order("seat"),
  ]);
  if (room.error) fail(room.error);
  if (seats.error) fail(seats.error);
  if (!room.data) return null;
  return { ...(room.data as Omit<Room, "seats">), seats: seats.data as RoomSeat[] };
}

export async function fetchMoves(code: string): Promise<Move[]> {
  const { data, error } = await (await db()).from("moves").select("n, seat, action").eq("code", code).order("n").limit(1000);
  if (error) fail(error);
  return data as Move[];
}

export interface Listeners {
  onRoom?: () => void;
  onMove?: (m: Move) => void;
  /** Places dont le joueur a la page ouverte. */
  onPresence?: (seats: Set<number>) => void;
  /** Reconnecté après une coupure : de quoi tout relire. */
  onReconnect?: () => void;
}

/** Écoute un salon (places, lancement, coups, présence). Rend de quoi arrêter. */
export function listen(code: string, mySeat: number | null, l: Listeners): () => void {
  let channel: RealtimeChannel | null = null;
  let stopped = false;
  let subscribedOnce = false;
  void db().then((c) => {
    if (stopped) return;
    channel = c.channel(`salon:${code}`, { config: { presence: { key: String(mySeat ?? "spectateur") } } })
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms", filter: `code=eq.${code}` }, () => l.onRoom?.())
      .on("postgres_changes", { event: "*", schema: "public", table: "room_seats", filter: `code=eq.${code}` }, () => l.onRoom?.())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "moves", filter: `code=eq.${code}` }, (p) => {
        const r = p.new as Move;
        l.onMove?.({ n: r.n, seat: r.seat, action: r.action });
      })
      .on("presence", { event: "sync" }, () => {
        const st = channel?.presenceState() ?? {};
        l.onPresence?.(new Set(Object.keys(st).map(Number).filter((n) => !Number.isNaN(n))));
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (mySeat !== null) void channel?.track({ at: Date.now() });
        // Ce qui a pu arriver pendant la connexion (ou une coupure) : on relit tout.
        if (subscribedOnce) l.onReconnect?.();
        else { subscribedOnce = true; l.onReconnect?.(); }
      });
  });
  return () => {
    stopped = true;
    if (channel) void db().then((c) => c.removeChannel(channel!));
  };
}

/** Qui joue chaque place, pour le moteur et l'interface : un humain, ou une IA. */
export const seatKindToSeat = (k: SeatKind): "human" | AiLevel => (k === "host" || k === "friend" ? "human" : k);

/**
 * Rejoue les coups en ligne. Un coup qui n'est pas celui du joueur dont c'est le tour,
 * ou que le moteur refuse, est écarté : tous les navigateurs écartent les mêmes.
 */
export function replayMoves(room: Room, moves: Move[]): { state: GameState; actions: Action[]; count: number } {
  let state = createGame({ players: room.seats.map((s) => s.name), seed: room.seed, extensions: room.extensions });
  const actions: Action[] = [];
  let count = 0;
  for (const m of moves) {
    if (m.n !== count) break; // trou : la suite arrivera
    count++;
    const next = acceptMove(state, m);
    if (next) { state = next; actions.push(m.action); }
  }
  return { state, actions, count };
}

/** L'état après ce coup, ou null s'il est écarté. */
export function acceptMove(state: GameState, m: Move): GameState | null {
  if (state.phase === "end" || m.seat !== state.current) return null;
  try { return apply(state, m.action); } catch { return null; }
}
