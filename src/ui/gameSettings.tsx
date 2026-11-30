/** Réglages d'une partie, retenus d'une fois sur l'autre : son, vitesse des IA, panneau masqué, vue 2D ou 3D. */
import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { Board, type BoardProps } from "./Board";
import { useMuted } from "./sound";

export function SoundButton({ className }: { className: string }) {
  const [muted, toggle] = useMuted();
  return (
    <button className={className} onClick={toggle} aria-pressed={muted}
      title={muted ? "Remettre le son (M)" : "Couper le son (M)"} aria-label={muted ? "Remettre le son" : "Couper le son"}>
      {muted ? <SpeakerIcon off /> : <SpeakerIcon />}
    </button>
  );
}

export function SpeakerIcon({ off = false }: { off?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.5 6h2.5l3.5-3v10l-3.5-3h-2.5z" fill="currentColor" />
      {off ? <path d="M11 6l3.5 4M14.5 6L11 10" /> : <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.8 3.8a6 6 0 0 1 0 8.4" />}
    </svg>
  );
}

/** Pause entre les gestes d'une IA, selon la vitesse choisie. */
export const SPEEDS = { lente: 1200, normale: 650, rapide: 150 } as const;
export type Speed = keyof typeof SPEEDS;
export const SPEED_KEY = "aigues-mortes:vitesse";

export function loadSpeed(): Speed {
  try {
    const v = localStorage.getItem(SPEED_KEY);
    if (v && v in SPEEDS) return v as Speed;
  } catch { /* stockage indisponible */ }
  return "normale";
}

export const PANEL_KEY = "aigues-mortes:panneau";

/** Panneau de droite affiché ou masqué (choix retenu), touche P. */
export function usePanel() {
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

export const Board3D = lazy(() => import("./three/Board3D"));
export const VIEW_KEY = "aigues-mortes:vue";

export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Vue 2D ou 3D selon le choix du joueur (retenu), en 2D si la 3D n'est pas possible. */
export function useView3d() {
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
export function BoardView({ is3d, webgl, toggle, ...props }: BoardProps & { is3d: boolean; webgl: boolean; toggle: () => void }) {
  const flat = <Board {...props} onToggleView={webgl ? toggle : undefined} />;
  if (!is3d) return flat;
  return (
    <Suspense fallback={flat}>
      <Board3D {...props} onToggleView={toggle} />
    </Suspense>
  );
}
