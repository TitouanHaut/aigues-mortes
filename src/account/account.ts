/**
 * Compte du joueur (Supabase Auth, e-mail + mot de passe), facultatif : son profil, son XP,
 * ses succès et l'historique de ses parties. Le client Supabase n'est chargé que si une session
 * existe déjà ou si le joueur ouvre la connexion.
 */
import { useSyncExternalStore } from "react";
import { hasStoredSession, supabase, supabaseAvailable } from "../online/supabase";
import {
  ACHIEVEMENT_XP, type Achievement, type GameContext, type GameMode, type GameStats, gameStats, gameXp, levelOf, newAchievements,
} from "./progress";

export const accountsAvailable = supabaseAvailable;

export interface AccountState {
  status: "loading" | "out" | "in";
  email: string | null;
  name: string | null;
  xp: number;
  achievements: ReadonlySet<string>;
  /** Revenu par le lien « mot de passe oublié » : il faut en choisir un nouveau. */
  recovery: boolean;
}

let state: AccountState = {
  status: hasStoredSession() ? "loading" : "out",
  email: null, name: null, xp: 0, achievements: new Set(), recovery: false,
};
const listeners = new Set<() => void>();
function set(change: Partial<AccountState>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}

export function useAccount(): AccountState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

let started: Promise<void> | null = null;
/** Charge Supabase et suit la session (au démarrage s'il y en a une, sinon à la demande). */
export function startAccount(): Promise<void> {
  started ??= (async () => {
    const db = await supabase();
    db.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") set({ recovery: true });
      if (!session) { set({ status: "out", email: null, name: null, xp: 0, achievements: new Set() }); return; }
      if (state.status !== "in" || state.email !== session.user.email) {
        set({ status: "in", email: session.user.email ?? null });
        // Hors du rappel : Supabase déconseille d'attendre une requête pendant l'événement.
        setTimeout(() => void loadProgress(), 0);
      }
    });
    const { data } = await db.auth.getSession();
    if (!data.session) set({ status: "out" });
    // Le lien de confirmation ou de récupération a fait son travail : on nettoie l'adresse.
    if (/access_token|error_description/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
  })().catch(() => set({ status: "out" }));
  return started;
}
if (accountsAvailable && state.status === "loading") void startAccount();

const fail = (e: { message: string } | null): never => {
  const m = e?.message ?? "Erreur réseau";
  throw new Error(
    /Invalid login credentials/i.test(m) ? "E-mail ou mot de passe incorrect."
      : /Email not confirmed/i.test(m) ? "Confirmez d'abord votre adresse : un lien vous a été envoyé par e-mail."
      : /already registered/i.test(m) ? "Un compte existe déjà avec cette adresse."
      : /Password should be at least/i.test(m) ? "Le mot de passe doit faire au moins 6 caractères."
      : /rate limit|For security purposes/i.test(m) ? "Trop de tentatives : réessayez dans quelques minutes."
      : /invalid format|validate email/i.test(m) ? "Cette adresse e-mail n'est pas valide."
      : m,
  );
};
const here = () => `${location.origin}${location.pathname}`;

/** Crée le compte. Rend `true` s'il faut d'abord confirmer l'adresse (lien par e-mail). */
export async function signUp(email: string, password: string, name: string): Promise<boolean> {
  await startAccount();
  const { data, error } = await (await supabase()).auth.signUp({
    email, password, options: { data: { name: name.trim().slice(0, 20) }, emailRedirectTo: here() },
  });
  if (error) fail(error);
  return !data.session;
}

export async function signIn(email: string, password: string): Promise<void> {
  await startAccount();
  const { error } = await (await supabase()).auth.signInWithPassword({ email, password });
  if (error) fail(error);
}

export async function signOut(): Promise<void> {
  await (await supabase()).auth.signOut();
}

export async function sendPasswordReset(email: string): Promise<void> {
  await startAccount();
  const { error } = await (await supabase()).auth.resetPasswordForEmail(email, { redirectTo: here() });
  if (error) fail(error);
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await (await supabase()).auth.updateUser({ password });
  if (error) fail(error);
  set({ recovery: false });
}

export async function rename(name: string): Promise<void> {
  const db = await supabase();
  const { data } = await db.auth.getUser();
  const n = name.trim().slice(0, 20);
  if (!data.user || !n) return;
  const { error } = await db.from("profiles").update({ name: n }).eq("id", data.user.id);
  if (error) fail(error);
  set({ name: n });
}

/** Profil, XP totale et succès. */
async function loadProgress(): Promise<void> {
  const db = await supabase();
  const [profile, xp, ach] = await Promise.all([
    db.from("profiles").select("name").maybeSingle(),
    db.from("game_results").select("xp"),
    db.from("achievements").select("code"),
  ]);
  set({
    name: (profile.data as { name: string } | null)?.name ?? null,
    xp: ((xp.data ?? []) as Array<{ xp: number }>).reduce((t, r) => t + r.xp, 0),
    achievements: new Set(((ach.data ?? []) as Array<{ code: string }>).map((r) => r.code)),
  });
}

export interface PlayerSummary { name: string; kind: string; color: number; score: number }

export interface GameRecord {
  id: number;
  played_at: string;
  mode: GameMode;
  players: PlayerSummary[];
  my_seat: number;
  score: number;
  rank: number;
  xp: number;
  achievements: string[];
  stats: Partial<GameStats>;
}

export async function fetchHistory(limit = 30): Promise<GameRecord[]> {
  const { data, error } = await (await supabase()).from("game_results")
    .select("id, played_at, mode, players, my_seat, score, rank, xp, achievements, stats")
    .order("played_at", { ascending: false }).limit(limit);
  if (error) fail(error);
  return data as GameRecord[];
}

/** Parties terminées et victoires, au total. */
export async function fetchTotals(): Promise<{ games: number; wins: number }> {
  const db = await supabase();
  const [games, wins] = await Promise.all([
    db.from("game_results").select("id", { count: "exact", head: true }),
    db.from("game_results").select("id", { count: "exact", head: true }).eq("rank", 1),
  ]);
  return { games: games.count ?? 0, wins: wins.count ?? 0 };
}

export interface Reward {
  xp: number;
  achievements: Achievement[];
  before: ReturnType<typeof levelOf>;
  after: ReturnType<typeof levelOf>;
}

/**
 * Enregistre une partie terminée pour le joueur connecté. Rend ce qu'elle rapporte,
 * ou null si elle était déjà enregistrée (page rechargée sur l'écran de fin…).
 */
export async function recordGame(ctx: GameContext & { key: string; players: PlayerSummary[] }): Promise<Reward | null> {
  if (state.status !== "in") return null;
  const db = await supabase();
  const stats = gameStats(ctx);
  const totals = await fetchTotals();
  const history = { games: totals.games + 1, wins: totals.wins + (stats.won ? 1 : 0) };
  const unlocked = newAchievements(stats, history, state.achievements);
  const xp = gameXp(stats) + ACHIEVEMENT_XP * unlocked.length;
  const { data, error } = await db.from("game_results").upsert({
    game_key: ctx.key,
    mode: ctx.mode,
    players: ctx.players,
    my_seat: ctx.seat,
    score: stats.score,
    rank: stats.rank,
    stats,
    xp,
    achievements: unlocked.map((a) => a.code),
  }, { onConflict: "user_id,game_key", ignoreDuplicates: true }).select("id");
  if (error) fail(error);
  if (!data?.length) return null; // déjà comptée
  if (unlocked.length) {
    await db.from("achievements").upsert(unlocked.map((a) => ({ code: a.code })), { onConflict: "user_id,code", ignoreDuplicates: true });
  }
  const before = levelOf(state.xp);
  set({ xp: state.xp + xp, achievements: new Set([...state.achievements, ...unlocked.map((a) => a.code)]) });
  return { xp, achievements: unlocked, before, after: levelOf(state.xp) };
}
