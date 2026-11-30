/** Petit menu au-dessus d'un emplacement : quelle figure y poser (pion, grand pion, prieur, bâtisseur, cochon). */
import { useEffect } from "react";
import type { FigureKind } from "../engine";
import { FIGURE_LABEL } from "./figures";
import { MeepleIcon } from "./Meeple";

export function FigureMenu({ x, y, kinds, color, onPick, onClose }: {
  /** Position de l'emplacement, en pixels dans le plateau. */
  x: number; y: number; kinds: FigureKind[]; color: string;
  onPick: (k: FigureKind) => void; onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div className="figure-menu" style={{ left: x, top: y }} role="menu" aria-label="Quelle figure poser ?"
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {kinds.map((k, i) => (
        <button key={k} role="menuitem" autoFocus={i === 0} onClick={() => onPick(k)}>
          <MeepleIcon color={color} size={k === "grand" ? 20 : 16} kind={k} />
          {FIGURE_LABEL[k]}
        </button>
      ))}
    </div>
  );
}

/** Étiquette au-dessus du prieur quand on peut le rappeler : ce qu'il rapporterait, et de quoi le faire. */
export function RecallTag({ x, y, points, color, onClick }: {
  x: number; y: number; points: number; color: string; onClick: () => void;
}) {
  return (
    <button className="recall-tag" style={{ left: x, top: y, borderColor: color }}
      title="Au lieu de poser un meeple : le prieur quitte sa tuile et rapporte ses points tout de suite"
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <MeepleIcon color={color} size={14} abbot />
      Rappeler le prieur <strong>+{points}</strong>
    </button>
  );
}
