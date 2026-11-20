/**
 * La pioche affichée dans le panneau : en 3D si le navigateur sait le faire,
 * sinon la tuile en main en image, comme avant. La partie 3D est chargée à part.
 */
import { Component, type ReactNode, Suspense, lazy, useMemo } from "react";
import { tileUrl } from "./tileArt";

const Pile3D = lazy(() => import("./three/Pile3D"));

interface Props {
  count: number;
  tile: string | null;
  rot: number;
  drawKey: string;
  onRotate?: () => void;
  /** Sur la table 3D, la pioche est déjà dans la scène : ici, seulement la tuile en image. */
  flat?: boolean;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function Pile(props: Props) {
  const webgl = useMemo(hasWebGL, []);
  const reduced = useMemo(reducedMotion, []);
  const flat = <FlatHand {...props} />;
  const label = `${props.count} tuile${props.count > 1 ? "s" : ""} dans la pioche`;
  return (
    <div className="pile" role="group" aria-label={label}>
      {webgl && !props.flat ? (
        <Fallback to={flat}>
          <Suspense fallback={flat}>
            <div className="pile-3d">
              <Pile3D {...props} reduced={reduced} />
            </div>
          </Suspense>
        </Fallback>
      ) : flat}
      <span className="pile-count" aria-hidden="true">{props.count}</span>
    </div>
  );
}

/** Repli sans 3D : la tuile en main, cliquable pour tourner. */
function FlatHand({ tile, rot, onRotate }: Props) {
  if (!tile) return <div className="pile-flat" />;
  const img = <img src={tileUrl(tile)} alt="" style={{ transform: `rotate(${rot * 90}deg)` }} />;
  return (
    <div className="pile-flat">
      {onRotate ? (
        <button className="hand-tile" onClick={onRotate} title="Tourner (R ou clic droit)">{img}</button>
      ) : (
        <span className="hand-tile">{img}</span>
      )}
    </div>
  );
}

/** Si la 3D plante (contexte WebGL perdu, pilote…), on revient à l'image. */
class Fallback extends Component<{ to: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.to : this.props.children;
  }
}
