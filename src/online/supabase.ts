/**
 * Le client Supabase, partagé par le jeu en ligne et les comptes. Chargé à la demande :
 * le jeu hors ligne, sans compte, ne le télécharge jamais.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

/** Supabase est-il configuré (jeu en ligne, comptes) ? */
export const supabaseAvailable = Boolean(URL && KEY);

let client: Promise<SupabaseClient> | null = null;
export function supabase(): Promise<SupabaseClient> {
  if (!URL || !KEY) return Promise.reject(new Error("Le jeu en ligne n'est pas configuré."));
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }));
  return client;
}

/** Une session est-elle déjà enregistrée, ou un lien de connexion vient-il d'être ouvert ? */
export function hasStoredSession(): boolean {
  try {
    if (/access_token|type=recovery|error_description/.test(location.hash) || new URLSearchParams(location.search).has("code")) return true;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("sb-") && k.endsWith("-auth-token")) return true;
    }
  } catch { /* stockage indisponible */ }
  return false;
}
