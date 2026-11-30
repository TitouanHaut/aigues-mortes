/**
 * Page ?ancres : régler à la main l'emplacement des pions sur chaque tuile.
 * Glisser un pion (ou cliquer sur la tuile, ou les flèches) le déplace ; « Enregistrer »
 * écrit src/ui/anchorOverrides.json par le serveur de développement (vite.config.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { TILE_TYPES, type TileType, type ZoneType } from "../engine";
import { MANUAL, type Overrides, autoAnchors, inheritsFrom, manualFor, nonFieldAnchors } from "./anchors";
import { computeFieldAnchors, zoneRegions } from "./computeFieldAnchors";
import fieldData from "./fieldAnchors.json";
import { MeepleMark } from "./Meeple";
import { tileUrl } from "./tileArt";

/** Première zone où l'on peut poser un pion (aucun sur la rivière). */
const firstZone = (t: TileType) => Math.max(0, t.zones.findIndex((z) => z.type !== "riviere"));

const COLORS: Record<ZoneType, string> = { route: "#c4302b", ville: "#2f5fb8", pre: "#e8c22e", abbaye: "#c77fc4", jardin: "#3a8f3a", riviere: "#3f8fd0" };
const NAMES: Record<ZoneType, string> = { route: "Route", ville: "Ville", pre: "Pré", abbaye: "Abbaye", jardin: "Jardin", riviere: "Rivière" };
const GROUPS: Record<string, string> = { base: "Jeu de base", riviere: "La rivière", auberges: "Auberges et cathédrales", marchands: "Marchands et bâtisseurs", ornithopteres: "Les ornithoptères" };

const all = [...TILE_TYPES.values()];
const folderOf = (t: TileType) => /\/tiles\/([^/]+)\//.exec(tileUrl(t.id))?.[1] ?? "autres";
/** Copies remplacées par une version avec jardin (toujours dans la pioche). */
const gardened = (t: TileType) => all.filter((g) => g.base === t.id).reduce((n, g) => n + g.exemplaires, 0);
/** Seules les tuiles qui sortent vraiment en partie : pas celles dont toutes les copies ont un jardin. */
const TILES = all.filter((t) => t.exemplaires > gardened(t));
/**
 * Extension d'une tuile. L'abbé n'apporte que son pion : une tuile avec jardin appartient
 * à l'extension de sa tuile de base (jeu de base, rivière, auberges).
 */
const groupOf = (t: TileType): string => {
  const b = t.base ? TILE_TYPES.get(t.base) : undefined;
  return folderOf(b ?? t);
};
const inGroup = (t: TileType, g: string) => g === "tout" || groupOf(t) === g;
/** Voile sombre sur toute la tuile sauf la zone (image 100 × 100 en data URL). */
function spotlight(region: Uint8Array): string {
  const c = document.createElement("canvas");
  c.width = c.height = 100;
  const g = c.getContext("2d")!;
  const img = g.createImageData(100, 100);
  for (let i = 0; i < region.length; i++) img.data[i * 4 + 3] = region[i] ? 0 : 150;
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const clean = (ov: Overrides): Overrides =>
  Object.fromEntries(Object.entries(ov).filter(([, z]) => Object.keys(z).length));
const same = (a: Overrides, b: Overrides) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

async function save(file: "manuels" | "pres", data: Overrides): Promise<void> {
  const r = await fetch(`/__ancres/${file}`, { method: "POST", body: JSON.stringify(data) });
  if (!r.ok) throw new Error(r.status === 404 ? "Enregistrement possible seulement avec le serveur de développement (npm run dev)." : await r.text());
}

export function AnchorsDebug() {
  const [ov, setOv] = useState<Overrides>(() => structuredClone(MANUAL));
  const [saved, setSaved] = useState<Overrides>(MANUAL);
  const [group, setGroup] = useState(() => {
    const g = new URLSearchParams(location.search).get("ext");
    return g && g in GROUPS ? g : "tout";
  });
  const [tileId, setTileId] = useState(() => {
    const asked = TILE_TYPES.get(new URLSearchParams(location.search).get("tuile") ?? "");
    return (asked && inGroup(asked, group) ? asked : TILES.find((t) => inGroup(t, group)) ?? TILES[0]!).id;
  });
  const [zone, setZone] = useState(() => firstZone(TILE_TYPES.get(tileId) ?? TILES[0]!));
  const [status, setStatus] = useState("");
  const [hover, setHover] = useState<number | null>(null);
  const [regions, setRegions] = useState<{ id: string; masks: Map<number, string> } | null>(null);
  const drag = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const tile = TILE_TYPES.get(tileId) ?? TILES[0]!;
  const auto = useMemo(() => autoAnchors(tile), [tile]);
  const fix = manualFor(tile, ov);
  const base = inheritsFrom(tile);
  const inherited = !ov[tile.id] && base && ov[base] ? base : null;
  const points = auto.map((p, i) => fix[i] ?? p);
  const dirty = !same(ov, saved);
  /** Zone mise en évidence : celle survolée, sinon celle choisie. */
  const focus = hover ?? zone;
  const mask = regions?.id === tile.id ? regions.masks.get(focus) : undefined;

  // Étendue de chaque pré et de chaque route, lue dans le dessin, pour surligner la zone choisie.
  useEffect(() => {
    let live = true;
    void zoneRegions(tile).then((m) => {
      if (live) setRegions({ id: tile.id, masks: new Map([...m].filter(([, r]) => r.some(Boolean)).map(([i, r]) => [i, spotlight(r)])) });
    });
    return () => { live = false; };
  }, [tile]);

  // Mémorise la tuile dans l'adresse, pour y revenir après un rechargement.
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set("tuile", tile.id);
    if (group === "tout") url.searchParams.delete("ext");
    else url.searchParams.set("ext", group);
    history.replaceState(null, "", url);
  }, [tile.id, group]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const move = (i: number, x: number, y: number) =>
    setOv((o) => ({ ...o, [tile.id]: { ...manualFor(tile, o), [i]: [clamp(x), clamp(y)] } }));
  const reset = (i?: number) =>
    setOv((o) => {
      const z = { ...manualFor(tile, o) };
      if (i === undefined) for (const k of Object.keys(z)) delete z[k];
      else delete z[i];
      return { ...o, [tile.id]: z };
    });

  const toTile = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100] as const;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || (e.target as HTMLElement).tagName === "SELECT") return;
      e.preventDefault();
      const step = e.shiftKey ? 5 : 1, p = points[zone];
      if (p) move(zone, p[0] + d[0]! * step, p[1] + d[1]! * step);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const onSave = async () => {
    try {
      const data = clean(ov);
      await save("manuels", data);
      setSaved(data);
      setStatus("Enregistré dans src/ui/anchorOverrides.json.");
    } catch (e) {
      setStatus(String((e as Error).message ?? e));
    }
  };
  const onRecompute = async () => {
    if (dirty && !confirm("Les corrections non enregistrées seront perdues au rechargement. Continuer ?")) return;
    setStatus("Calcul des prés…");
    try {
      // Une tuile avec jardin dessinée comme sa tuile de base en reprend les prés : on ne lui en ajoute pas.
      const fresh = await computeFieldAnchors(nonFieldAnchors);
      const out: Overrides = { ...(fieldData as unknown as Overrides) };
      for (const [id, zones] of Object.entries(fresh)) {
        const t = TILE_TYPES.get(id);
        if (id in out || (t && !inheritsFrom(t) && Object.keys(zones).length)) out[id] = zones;
      }
      await save("pres", out);
      setStatus("Prés recalculés et enregistrés dans src/ui/fieldAnchors.json.");
    } catch (e) {
      setStatus(String((e as Error).message ?? e));
    }
  };

  const list = TILES.filter((t) => inGroup(t, group));
  const edited = (t: TileType) => Object.keys(manualFor(t, ov)).length > 0;
  // Changer d'extension ouvre sa première tuile si la tuile affichée n'en fait pas partie.
  const pickGroup = (g: string) => {
    setGroup(g);
    const first = TILES.find((t) => inGroup(t, g));
    if (first && !inGroup(tile, g)) { setTileId(first.id); setZone(firstZone(first)); setHover(null); }
  };

  return (
    <main className="ancres">
      <style>{CSS}</style>
      <header>
        <h1>Emplacement des pions</h1>
        <span className="spacer" />
        <span className="status" role="status">{status || (dirty ? "Modifications non enregistrées." : "")}</span>
        <button onClick={onRecompute} title="Recalcule l'emplacement automatique des paysans d'après le dessin des tuiles">Recalculer les prés</button>
        <button className="primary" onClick={onSave} disabled={!dirty}>Enregistrer</button>
        <div className="exts" role="group" aria-label="Extension">
          {([["tout", "Toutes"], ...Object.entries(GROUPS)] as [string, string][]).map(([k, v]) => {
            const tiles = k === "tout" ? TILES : TILES.filter((t) => inGroup(t, k));
            const fixed = tiles.filter(edited).length;
            return (
              <button key={k} aria-pressed={group === k} onClick={() => pickGroup(k)} title={`${fixed} tuile(s) corrigée(s) à la main`}>
                {v} <span className="count">{tiles.length}</span>
              </button>
            );
          })}
        </div>
      </header>

      <nav aria-label="Tuiles">
        {list.map((t) => (
          <button key={t.id} className={t.id === tile.id ? "on" : ""} onClick={() => { setTileId(t.id); setZone(firstZone(t)); setHover(null); }} title={t.nom}>
            <img src={tileUrl(t.id)} alt="" loading="lazy" />
            {edited(t) && <span className="dot" aria-label="corrigée" />}
          </button>
        ))}
      </nav>

      <section className="stage">
        <svg
          ref={svgRef}
          viewBox="0 0 100 100"
          onPointerDown={(e) => { const [x, y] = toTile(e); move(zone, x, y); drag.current = true; svgRef.current!.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (drag.current) { const [x, y] = toTile(e); move(zone, x, y); } }}
          onPointerUp={() => (drag.current = false)}
        >
          <image href={tileUrl(tile.id)} width={100} height={100} />
          {[25, 50, 75].map((v) => (
            <g key={v} className="grid"><line x1={v} y1={0} x2={v} y2={100} /><line x1={0} y1={v} x2={100} y2={v} /></g>
          ))}
          {mask && <image href={mask} width={100} height={100} className="veil" preserveAspectRatio="none" />}
          {tile.ornithoptere && <circle className="orni" cx={tile.ornithoptere.centre[0]} cy={tile.ornithoptere.centre[1]} r={6} />}
          {tile.zones.map((z, i) => {
            if (z.type === "riviere") return null;
            const [x, y] = points[i]!;
            return (
              <g
                key={i}
                className={`pin${i === zone ? " on" : ""}${i !== focus ? " dim" : ""}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onPointerDown={(e) => { e.stopPropagation(); setZone(i); drag.current = true; svgRef.current!.setPointerCapture(e.pointerId); }}
              >
                {i === zone && <circle cx={x} cy={y} r={8} className="halo" />}
                <MeepleMark x={x} y={y} size={14} color={COLORS[z.type]} lying={z.type === "pre"} />
                <text x={x + 6} y={y - 5}>{i}</text>
              </g>
            );
          })}
        </svg>
        <p className="hint">Glisse un pion, ou choisis une zone puis clique sur la tuile. Flèches : 1 unité (Maj : 5).</p>
      </section>

      <aside>
        <h2>{tile.nom}</h2>
        <code>{tile.id}</code>
        {inherited && <p className="note">Corrections reprises de la tuile de base <code>{inherited}</code>. Les modifier ici crée celles de cette tuile.</p>}
        <ol className="zones">
          {tile.zones.map((z, i) => {
            if (z.type === "riviere") return null;
            const [x, y] = points[i]!;
            const manual = fix[i] !== undefined;
            return (
              <li key={i} className={i === zone ? "on" : ""} onClick={() => setZone(i)} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <span className="swatch" style={{ background: COLORS[z.type] }} />
                <b>{i}</b> {NAMES[z.type]}
                <span className="xy">{Math.round(x)}, {Math.round(y)}</span>
                {manual ? (
                  <button onClick={(e) => { e.stopPropagation(); reset(i); }} title="Revenir à l'emplacement automatique">Auto</button>
                ) : (
                  <span className="auto">auto</span>
                )}
              </li>
            );
          })}
        </ol>
        {Object.keys(fix).length > 0 && <button onClick={() => reset()}>Tout remettre en automatique</button>}
      </aside>
    </main>
  );
}

const CSS = `
.ancres { display:grid; grid-template-columns: 220px minmax(0,1fr) 300px; grid-template-rows:auto 1fr; gap:16px; padding:16px; min-height:100vh; color:var(--fg); background:var(--bg); font-family:var(--body); }
.ancres header { grid-column:1/-1; display:flex; gap:12px; align-items:center; flex-wrap:wrap; }
.ancres h1 { font-family:var(--display); font-size:20px; margin:0; }
.ancres .spacer { flex:1; }
.ancres .status { color:var(--muted); font-size:14px; }
.ancres .exts { flex-basis:100%; display:flex; gap:6px; flex-wrap:wrap; }
.ancres .exts button { padding:4px 10px; font-size:13px; }
.ancres .exts button[aria-pressed="true"] { background:var(--meadow); border-color:var(--meadow); color:var(--on-accent); }
.ancres .exts .count { opacity:.7; font-size:12px; margin-left:2px; }
.ancres button, .ancres select { font:inherit; font-size:14px; padding:6px 12px; border-radius:6px; border:1px solid var(--line); background:var(--surface); color:var(--fg); cursor:pointer; }
.ancres button.primary { background:var(--meadow); border-color:var(--meadow); color:var(--on-accent); }
.ancres button:disabled { opacity:.5; cursor:default; }
.ancres nav { display:grid; grid-template-columns:repeat(3,1fr); grid-auto-rows:max-content; gap:6px; align-content:start; overflow:auto; max-height:calc(100vh - 90px); }
.ancres nav button { position:relative; padding:0; border:2px solid transparent; border-radius:4px; overflow:hidden; background:none; }
.ancres nav button.on { border-color:var(--meadow); }
.ancres nav img { width:100%; aspect-ratio:1; display:block; }
.ancres nav .dot { position:absolute; top:3px; right:3px; width:9px; height:9px; border-radius:50%; background:#e8c22e; border:1.5px solid #fff; }
.ancres .stage svg { width:100%; max-width:min(640px, calc(100vh - 140px)); display:block; margin:0 auto; touch-action:none; cursor:crosshair; border-radius:6px; }
.ancres .grid line { stroke:rgba(255,255,255,.35); stroke-width:.25; stroke-dasharray:1 1; pointer-events:none; }
.ancres .pin { cursor:grab; transition:opacity .15s; }
.ancres .pin.dim { opacity:.5; }
.ancres .veil { pointer-events:none; filter:blur(.6px); }
.ancres .pin text { font:bold 5px system-ui,sans-serif; fill:#000; stroke:#fff; stroke-width:1.2px; paint-order:stroke; pointer-events:none; }
.ancres .halo { fill:rgba(255,255,255,.35); stroke:#fff; stroke-width:.6; }
.ancres .orni { fill:none; stroke:#fff; stroke-width:.6; stroke-dasharray:1.5 1; pointer-events:none; }
.ancres .hint { text-align:center; color:var(--muted); font-size:13px; }
.ancres aside h2 { font-size:17px; margin:0 0 2px; }
.ancres aside code { font-size:12px; color:var(--muted); word-break:break-all; }
.ancres .note { font-size:13px; color:var(--muted); }
.ancres .zones { list-style:none; padding:0; margin:12px 0; display:grid; gap:4px; }
.ancres .zones li { display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; border:1px solid var(--line); cursor:pointer; font-size:14px; }
.ancres .zones li.on { border-color:var(--meadow); background:var(--meadow-soft); }
.ancres .zones .swatch { width:12px; height:12px; border-radius:3px; flex:none; }
.ancres .zones .xy { margin-left:auto; font-variant-numeric:tabular-nums; color:var(--muted); font-size:13px; }
.ancres .zones .auto { font-size:12px; color:var(--muted); width:44px; text-align:center; }
.ancres .zones button { padding:2px 8px; font-size:12px; width:44px; }
@media (max-width: 900px) {
  .ancres { grid-template-columns:1fr; }
  .ancres nav { grid-template-columns:repeat(6,1fr); max-height:180px; }
}
`;
