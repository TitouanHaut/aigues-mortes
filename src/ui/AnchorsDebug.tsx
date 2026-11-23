/** Page de contrôle (?ancres) : chaque type de tuile avec l'emplacement des pions. */
import { useState } from "react";
import { TILE_TYPES } from "../engine";
import { nonFieldAnchors, zoneAnchor } from "./anchors";
import { type FieldAnchors, computeFieldAnchors } from "./computeFieldAnchors";
import { MeepleMark } from "./Meeple";
import { tileUrl } from "./tileArt";

const COLORS = { route: "#c4302b", ville: "#2f5fb8", pre: "#e8c22e", abbaye: "#c77fc4", jardin: "#3a8f3a", riviere: "#3f8fd0" } as const;

export function AnchorsDebug() {
  const [fresh, setFresh] = useState<FieldAnchors | null>(null);
  const at = (id: string, i: number): readonly [number, number] => fresh?.[id]?.[i] ?? zoneAnchor(id, i, 0);
  return (
    <main style={{ padding: 16 }}>
      <p style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <button onClick={async () => setFresh(await computeFieldAnchors(nonFieldAnchors))}>Recalculer les prés</button>
        {fresh ? "Nouveaux emplacements affichés ; JSON ci-dessous, à copier dans src/ui/fieldAnchors.json." : "Emplacements actuels."}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {[...TILE_TYPES.values()].map((t) => (
          <figure key={t.id} style={{ margin: 0, width: 180 }}>
            <svg viewBox="0 0 100 100" width={180} height={180}>
              <image href={tileUrl(t.id)} width={100} height={100} />
              {t.zones.map((z, i) => {
                const [x, y] = at(t.id, i);
                return (
                  <g key={i}>
                    <MeepleMark x={x} y={y} size={20} color={COLORS[z.type]} lying={z.type === "pre"} />
                    <text x={x + 9} y={y - 7} fontSize={8} fontWeight={700} fill="#000" stroke="#fff" strokeWidth={2} paintOrder="stroke">{i}</text>
                  </g>
                );
              })}
            </svg>
            <figcaption style={{ fontSize: 11 }}>{t.id}</figcaption>
          </figure>
        ))}
      </div>
      {fresh && <pre id="field-json" style={{ fontSize: 11 }}>{JSON.stringify(fresh, null, 1)}</pre>}
    </main>
  );
}
