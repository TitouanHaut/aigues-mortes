/** Bulle d'information sur une zone : ce que vaut le pion posé (ou à poser). */
import { useEffect, useState } from "react";
import type { ScoreKind } from "../engine";
import { type FeatureInfo, type GameState } from "../engine";
import { MeepleIcon } from "./Meeple";
import { GOOD_LABEL, ROLE_LABEL, playerColor } from "./players";

const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n > 1 ? many : word}`;
const pts = (n: number) => plural(n, "point");

function describe(info: FeatureInfo): string {
  switch (info.type) {
    case "riviere":
      return "Rivière.";
    case "route":
      return `Route de ${plural(info.tiles.length, "tuile")}${info.inn ? " avec auberge" : ""}${info.complete ? ", fermée" : ", pas encore fermée"}.`;
    case "ville": {
      const goods = Object.entries(info.goods).filter(([, n]) => n).map(([g, n]) => `${n} ${GOOD_LABEL[g as keyof typeof GOOD_LABEL].toLowerCase()}`);
      return `Ville de ${plural(info.tiles.length, "tuile")}${info.shields ? ` et ${plural(info.shields, "blason")}` : ""}${info.cathedral ? ", avec collégiale" : ""}${
        info.complete ? ", fermée" : ", pas encore fermée"}.${goods.length ? ` Marchandises : ${goods.join(", ")}, pour qui la fermera.` : ""}`;
    }
    case "abbaye":
      return `Abbaye entourée de ${info.around} tuile${info.around > 1 ? "s" : ""} sur 8.`;
    case "jardin":
      return `Jardin entouré de ${info.around} tuile${info.around > 1 ? "s" : ""} sur 8.`;
    case "pre":
      return info.citiesTouched === 0
        ? "Pré qui ne touche aucune ville."
        : `Pré qui touche ${plural(info.citiesTouched, "ville")}${
            info.citiesDone === 0
              ? info.citiesTouched > 1 ? ", aucune n'est terminée" : ", pas encore terminée"
              : info.citiesDone === info.citiesTouched
                ? info.citiesTouched > 1 ? ", toutes terminées" : ", terminée"
                : `, dont ${info.citiesDone} terminée${info.citiesDone > 1 ? "s" : ""}`}.`;
  }
}

function value(info: FeatureInfo): string {
  switch (info.type) {
    case "riviere":
      return "Ne rapporte pas de points.";
    case "route":
      if (info.inn) return `Auberge : ${pts(info.completePoints)} une fois fermée, mais rien si elle reste ouverte en fin de partie.`;
      return `Vaut ${pts(info.finalPoints)}, une fois fermée ou en fin de partie.`;
    case "ville":
      if (info.cathedral) return `Collégiale : ${pts(info.completePoints)} une fois fermée, mais rien si elle reste ouverte en fin de partie.`;
      return `Fermée : ${pts(info.completePoints)}. Si elle reste ouverte : ${pts(info.finalPoints)} en fin de partie.`;
    case "abbaye":
      return `Entourée : 9 points. Sinon ${pts(info.finalPoints)} en fin de partie.`;
    case "jardin":
      return `Entouré : 9 points. Sinon ${pts(info.finalPoints)} en fin de partie.`;
    case "pre":
      return `Compte seulement en fin de partie : 3 points par ville terminée, soit ${pts(info.finalPoints)} pour l'instant.`;
  }
}

interface Props {
  state: GameState;
  info: FeatureInfo;
  /** Joueur du pion survolé, ou joueur qui s'apprête à poser. */
  player: number;
  /** Vrai si le pion n'est pas encore posé (choix de la zone). */
  preview: boolean;
  left: number;
  top: number;
}

export function ZoneCard({ state, info, player, preview, left, top }: Props) {
  const name = (p: number) => state.players[p]?.name ?? "?";
  const counts = new Map<number, number>();
  // Le grand pion compte pour deux ; le bâtisseur et le cochon ne comptent pas.
  for (const m of info.meeples) if (!m.builder && !m.pig) counts.set(m.player, (counts.get(m.player) ?? 0) + (m.big ? 2 : 1));
  const contested = counts.size > 1;
  const isAbbot = info.type === "jardin" || info.meeples.some((m) => m.abbot);
  const role = isAbbot ? "Prieur" : ROLE_LABEL[info.type as ScoreKind];
  const builder = info.meeples.find((m) => m.builder);
  const pigs = info.meeples.filter((m) => m.pig);

  return (
    <div className="zone-card" style={{ left, top }} role="tooltip">
      <div className="zone-card-head">
        <MeepleIcon color={playerColor(player)} size={18} lying={info.type === "pre"} />
        <strong>{preview ? (isAbbot ? "Poser le prieur" : `Poser un ${role.toLowerCase()}`)
          : `${role}${info.meeples.some((m) => m.big && m.player === player) ? " (grand meeple)" : ""} de ${name(player)}`}</strong>
      </div>
      <p>{describe(info)}</p>
      <p className="zone-card-value">{value(info)}</p>
      {builder && (
        <p className="zone-card-meeples">Bâtisseur de {name(builder.player)} : chaque tuile qui prolonge cette zone lui donne un tour en plus.</p>
      )}
      {pigs.length > 0 && (
        <p className="zone-card-meeples">Cochon de {pigs.map((m) => name(m.player)).join(" et ")} : 4 points par ville terminée au lieu de 3, s'il contrôle le pré.</p>
      )}
      {contested && (
        <p className="zone-card-meeples">
          {[...counts].map(([p, n]) => `${name(p)} ${n}`).join(", ")} :{" "}
          {info.leaders.length > 1
            ? `égalité, ${info.leaders.map(name).join(" et ")} marquent tous les points.`
            : `seul ${name(info.leaders[0]!)} marque.`}
        </p>
      )}
    </div>
  );
}

const CARD_W = 280, MARGIN = 12, TOP_RIGHT = 72;

/**
 * Où mettre la bulle : dans un coin du plateau, du côté opposé à la tuile (rectangle à l'écran),
 * pour ne jamais couvrir la tuile, ses emplacements ni la zone éclairée autour.
 * En haut à gauche, sauf si la tuile y est ; alors en haut à droite, sous le bandeau.
 */
export function besideTile(box: { l: number; t: number; r: number; b: number }, w: number, h: number): { left: number; top: number } {
  const cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2;
  if (cx < w / 2 && cy < h / 2) return { left: Math.max(MARGIN, w - CARD_W - MARGIN), top: TOP_RIGHT };
  return { left: MARGIN, top: MARGIN };
}

/** La valeur, avec un temps de retard pour apparaître (pas pour disparaître) : survoler en passant n'ouvre rien. */
export function useDelayed<T>(value: T | null, ms: number): T | null {
  const [shown, setShown] = useState<T | null>(null);
  useEffect(() => {
    if (value === null) { setShown(null); return; }
    const id = setTimeout(() => setShown(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return value === null ? null : shown;
}
