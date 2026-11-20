/** Plateau en miniature, non interactif (accueil, reprise de partie). */
import { type Board, tileType } from "../engine";
import { zoneAnchor } from "./anchors";
import { MeepleMark } from "./Meeple";
import { tileUrl } from "./tileArt";

const T = 100;

interface Props {
  board: Board;
  /** Couleur du pion de chaque joueur ; sans elle, les pions ne sont pas dessinés. */
  colors?: string[];
  className?: string;
  /** Marge autour des tuiles, en tuiles. */
  pad?: number;
}

export function BoardThumb({ board, colors, className, pad = 0.15 }: Props) {
  const tiles = Object.values(board);
  const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) + 1 + pad - x0, h = Math.max(...ys) + 1 + pad - y0;
  return (
    <svg className={className} viewBox={`${x0 * T} ${y0 * T} ${w * T} ${h * T}`} aria-hidden="true">
      {tiles.map((t) => (
        <g key={`${t.x},${t.y}`} transform={`translate(${t.x * T} ${t.y * T}) rotate(${t.rot * 90} ${T / 2} ${T / 2})`}>
          <image href={tileUrl(t.typeId)} width={T} height={T} />
        </g>
      ))}
      {colors && tiles.filter((t) => t.meeple).map((t) => {
        const m = t.meeple!;
        const [ax, ay] = zoneAnchor(t.typeId, m.zone, t.rot);
        return (
          <MeepleMark key={`m${t.x},${t.y}`} x={t.x * T + ax} y={t.y * T + ay} size={24}
            color={colors[m.player] ?? "#888"} lying={tileType(t.typeId).zones[m.zone]?.type === "pre"} />
        );
      })}
    </svg>
  );
}
