/**
 * Piste de score en 3D, posée en bas à droite du plateau. Repliable (choix retenu).
 * Sans WebGL, rien n'est affiché : les scores restent dans le panneau.
 */
import { Component, type ReactNode, Suspense, lazy, useMemo, useState } from "react";

const ScoreTrack3D = lazy(() => import("./three/ScoreTrack3D"));
const KEY = "aigues-mortes:piste";

interface Props {
  scores: number[];
  colors: string[];
  names: string[];
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

function loadOpen(): boolean {
  try {
    const saved = localStorage.getItem(KEY);
    // Sur un petit écran, la piste cacherait le plateau : fermée tant qu'on ne l'ouvre pas.
    if (saved === null) return !window.matchMedia?.("(max-width: 760px)").matches;
    return saved !== "fermee";
  } catch {
    return true;
  }
}

export function ScoreTrack({ scores, colors, names }: Props) {
  const webgl = useMemo(hasWebGL, []);
  const reduced = useMemo(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, []);
  const [open, setOpen] = useState(loadOpen);
  if (!webgl) return null;

  const toggle = () => {
    setOpen(!open);
    try { localStorage.setItem(KEY, open ? "fermee" : "ouverte"); } catch { /* stockage indisponible */ }
  };
  const summary = names.map((n, i) => `${n} ${scores[i]}`).join(", ");

  return (
    <div className={`score-track${open ? " open" : ""}`} onPointerDown={(e) => e.stopPropagation()}>
      <button className="score-track-toggle" onClick={toggle} aria-expanded={open}>
        {open ? "Masquer la piste" : "Piste de score"}
      </button>
      {open && (
        <div className="score-track-stage" role="img" aria-label={`Piste de score : ${summary}`}>
          <Quiet>
            <Suspense fallback={null}>
              <ScoreTrack3D scores={scores} colors={colors} reduced={reduced} />
            </Suspense>
          </Quiet>
        </div>
      )}
    </div>
  );
}

/** Si la 3D plante, la piste disparaît sans casser la partie. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
