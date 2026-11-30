/** Règle en bref, pour l'accueil et la partie : un onglet pour le jeu de base et un par extension, avec des exemples. */
import { useEffect, useMemo, useState } from "react";
import { type GameState, figureOf, flyersDeck, meeplesOn, posKey, tileType, tradersDeck } from "../engine";
import { zoneAnchor } from "./anchors";
import { EXAMPLES, type PlayedExample, type RulesTab, playExample } from "./examples";
import { MeepleIcon, MeepleMark } from "./Meeple";
import { ROLE_LABEL, colorHex } from "./players";
import { tileUrl } from "./tileArt";

export type { RulesTab };

const TABS: Array<{ id: RulesTab; label: string }> = [
  { id: "base", label: "Jeu de base" },
  { id: "riviere", label: "Le Rhône" },
  { id: "abbe", label: "Le prieur" },
  { id: "auberges", label: "Tavernes et collégiales" },
  { id: "marchands", label: "Sel et négoce" },
  { id: "ornithopteres", label: "Les ornithoptères" },
];

export function Rules({ onClose, tab: initial = "base" }: { onClose: () => void; tab?: RulesTab }) {
  const [tab, setTab] = useState<RulesTab>(initial);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="rules-title" onClick={onClose}>
      <div className="dialog rules" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })} onClick={(e) => e.stopPropagation()}>
        <h2 id="rules-title">Comment jouer</h2>
        <div className="rules-tabs" role="tablist" aria-label="Règle">
          {TABS.map((t) => (
            <button type="button" key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="rules-body">
          {tab === "base" && <BaseRules />}
          {tab === "riviere" && <RiverRules />}
          {tab === "abbe" && <AbbotRules />}
          {tab === "auberges" && <InnRules />}
          {tab === "marchands" && <TraderRules />}
          {tab === "ornithopteres" && <FlyerRules />}
          <Examples tab={tab} />
        </div>

        <div className="actions">
          <button type="button" className="primary" onClick={onClose}>Compris</button>
        </div>
      </div>
    </div>
  );
}

function BaseRules() {
  return (
    <>
      <section>
        <h3>Votre tour</h3>
        <ol>
          <li><strong>Posez la tuile</strong> piochée à côté d'une tuile déjà posée. Chaque bord doit prolonger celui qu'il touche : route contre route, ville contre ville, pré contre pré.</li>
          <li><strong>Posez un meeple</strong> si vous le voulez, sur une zone de cette tuile où personne n'en a encore.</li>
          <li>Les zones <strong>terminées</strong> par la tuile rapportent tout de suite, et leurs meeples reviennent dans la réserve.</li>
        </ol>
      </section>

      <section>
        <h3>Les zones</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Meeple</th><th>Terminée</th><th>À la fin, si inachevée</th></tr></thead>
            <tbody>
              <tr><td><Role kind="route" /> sur une route</td><td>1 par tuile</td><td>1 par tuile</td></tr>
              <tr><td><Role kind="ville" /> dans une ville</td><td>2 par tuile et par blason</td><td>1 par tuile et par blason</td></tr>
              <tr><td><Role kind="abbaye" /> dans une abbaye</td><td>9 (entourée de 8 tuiles)</td><td>1 + 1 par tuile autour</td></tr>
              <tr><td><Role kind="pre" lying /> dans un pré</td><td>—</td><td>3 par ville terminée qu'il touche</td></tr>
            </tbody>
          </table>
        </div>
        <p>Un paysan reste dans son pré jusqu'à la fin de la partie.</p>
      </section>

      <section>
        <h3>Plusieurs meeples dans une zone</h3>
        <p>
          On ne peut pas poser un meeple dans une zone déjà occupée, mais deux zones peuvent se rejoindre
          plus tard. Le joueur qui y a le plus de meeples marque les points ; en cas d'égalité, chacun
          marque la totalité.
        </p>
      </section>

      <section>
        <h3>Fin de partie</h3>
        <p>Quand la pioche est vide, les zones inachevées et les prés sont comptés. Le plus haut score l'emporte.</p>
      </section>
    </>
  );
}

function RiverRules() {
  return (
    <>
      <section>
        <h3>Ce qui change</h3>
        <ul>
          <li><strong>12 tuiles de rivière.</strong> La source remplace la tuile de départ ; le lac termine la rivière.</li>
          <li>On pose <strong>d'abord toutes les tuiles de rivière</strong>, chacune dans le prolongement de la précédente, puis le jeu de base, tuile de départ comprise.</li>
          <li>La rivière <strong>ne tourne jamais deux fois de suite du même côté</strong> : après un virage à droite, le suivant va à gauche (ou tout droit).</li>
          <li>On pose ses meeples comme d'habitude sur les routes, villes, abbayes et prés de ces tuiles. L'<strong>eau</strong> ne reçoit pas de meeple, ne rapporte rien et <strong>sépare les prés</strong>.</li>
        </ul>
      </section>
    </>
  );
}

function AbbotRules() {
  return (
    <>
      <section>
        <h3>Ce qui change</h3>
        <ul>
          <li>Chaque joueur reçoit un <strong>prieur</strong>, en plus de ses 7 meeples.</li>
          <li><strong>8 tuiles du jeu de base ont un jardin</strong> au milieu d'un pré (et, avec le Rhône, une rivière courbe ; avec les tavernes, 2 tuiles de plus). Ces tuiles sont toujours dans la pioche : sans cette extension, le jardin n'est qu'un décor.</li>
          <li>Au lieu d'un meeple, on peut poser son prieur sur la tuile qu'on vient de poser, <strong>dans une abbaye ou un jardin</strong>. Un jardin n'accueille que le prieur ; un meeple ordinaire n'y va jamais.</li>
          <li>Un <strong>jardin se compte comme une abbaye</strong> : 9 points entouré de 8 tuiles, sinon 1 + 1 par tuile autour en fin de partie.</li>
          <li><strong>Rappeler le prieur</strong> : au lieu de poser un meeple, on peut reprendre son prieur, où qu'il soit. Il rapporte aussitôt 1 point plus 1 par tuile autour de lui, puis revient dans la réserve.</li>
        </ul>
      </section>
    </>
  );
}

function InnRules() {
  return (
    <>
      <section>
        <h3>Ce qui change</h3>
        <ul>
          <li><strong>18 tuiles de plus</strong> se mélangent au jeu de base, dont 6 tavernes au bord d'un lac et 2 collégiales.</li>
          <li>Une <strong>route qui passe par une taverne</strong> rapporte <strong>2 points par tuile</strong> une fois terminée, mais <strong>rien</strong> si elle reste inachevée en fin de partie.</li>
          <li>Une <strong>ville avec une collégiale</strong> rapporte <strong>3 points par tuile et par blason</strong> une fois terminée, mais <strong>rien</strong> si elle reste inachevée.</li>
          <li>Chaque joueur reçoit un <strong>grand meeple</strong>. Il se pose comme un meeple (route, ville, abbaye ou pré) et <strong>compte pour deux</strong> dans les majorités.</li>
        </ul>
      </section>
      <section>
        <h3>Tuiles particulières</h3>
        <ul>
          <li>Au <strong>carrefour sans village</strong>, les trois routes sont indépendantes ; la taverne ne compte que pour les routes de gauche et de droite.</li>
          <li>L'<strong>abbaye</strong> posée sur une route la coupe en deux routes indépendantes.</li>
          <li>Les <strong>quatre villes</strong> d'une même tuile sont indépendantes, autour d'un pré.</li>
          <li>Le <strong>village</strong> entre deux villes coupe la route en deux ; les petites routes vers les portes ne reçoivent pas de meeple et ne servent qu'à séparer les prés.</li>
        </ul>
      </section>
    </>
  );
}

function TraderRules() {
  return (
    <>
      <section>
        <h3>Ce qui change</h3>
        <ul>
          <li><strong>{tradersDeck().length} tuiles de plus</strong> se mélangent au jeu de base. Beaucoup de leurs villes portent une <strong>marchandise</strong> : vin, blé ou tissu.</li>
          <li>Celui qui <strong>termine une ville</strong> prend un jeton par marchandise qu'elle contient, <strong>même sans chevalier dedans</strong>. La ville est comptée comme d'habitude pour ses chevaliers.</li>
          <li>En fin de partie, pour chaque marchandise, celui qui a <strong>le plus de jetons</strong> marque <strong>10 points</strong> (tous en cas d'égalité).</li>
        </ul>
      </section>
      <section>
        <h3>Le bâtisseur</h3>
        <ul>
          <li>Au lieu d'un meeple, on pose son bâtisseur sur une <strong>route ou une ville</strong> de la tuile qu'on vient de poser, <strong>où l'on a déjà un meeple</strong>.</li>
          <li>À un tour suivant, si votre tuile <strong>prolonge la route ou la ville de votre bâtisseur</strong>, vous jouez aussitôt <strong>un tour de plus</strong>. Jamais deux d'affilée.</li>
          <li>Il ne compte pas pour la majorité, et revient dans la réserve quand sa zone est comptée.</li>
        </ul>
      </section>
      <section>
        <h3>Le cochon</h3>
        <ul>
          <li>Au lieu d'un meeple, on pose son cochon dans un <strong>pré où l'on a déjà un paysan</strong>. Il y reste jusqu'à la fin.</li>
          <li>Si vous contrôlez ce pré en fin de partie, chaque ville terminée vous rapporte <strong>4 points au lieu de 3</strong>. Il ne compte pas pour la majorité.</li>
        </ul>
      </section>
      <section>
        <h3>Tuiles particulières</h3>
        <ul>
          <li>Le <strong>pont</strong> n'est pas un carrefour : les deux routes passent l'une sur l'autre sans se couper, et séparent quatre prés.</li>
          <li>Sur la tuile au pont et à la <strong>chaumière</strong>, une route va à la ville, l'autre s'arrête à la chaumière : trois prés.</li>
          <li>L'<strong>abbaye au bout de trois routes</strong> les arrête toutes les trois.</li>
          <li>Les <strong>trois villes</strong> d'une même tuile sont indépendantes ; un paysan peut aller dans le pré du milieu.</li>
        </ul>
      </section>
    </>
  );
}

function FlyerRules() {
  return (
    <>
      <section>
        <h3>Ce qui change</h3>
        <ul>
          <li><strong>{flyersDeck().length} tuiles de plus</strong> se mélangent au jeu de base. Chacune porte une <strong>machine volante</strong> dont la flèche montre un sens de vol : tout droit, ou en diagonale. Elle tourne avec la tuile.</li>
          <li>Après avoir posé une de ces tuiles, au lieu d'y poser un meeple comme d'habitude, vous pouvez le <strong>faire monter dans la machine</strong> (cliquez sur le rond posé sur elle).</li>
          <li>On lance alors le <strong>dé</strong> (faces 1, 1, 2, 2, 3, 3) : le meeple vole d'<strong>autant de tuiles</strong>, en ligne droite, dans le sens de la flèche.</li>
        </ul>
      </section>
      <section>
        <h3>L'atterrissage</h3>
        <ul>
          <li>Le meeple se pose sur la tuile ainsi désignée, dans la zone de votre choix : une <strong>route, une ville ou une abbaye pas encore terminée</strong>, <strong>même déjà occupée</strong>, par vous ou par un autre. Deux meeples peuvent ainsi se retrouver dans la même abbaye.</li>
          <li><strong>Jamais dans un pré</strong>, même vide.</li>
          <li>S'il n'y a <strong>pas de tuile</strong> à l'arrivée, ou seulement des zones terminées et des prés, le meeple <strong>retourne dans la réserve</strong> et votre tour s'arrête là.</li>
        </ul>
      </section>
    </>
  );
}

function Examples({ tab }: { tab: RulesTab }) {
  const list = useMemo(() => EXAMPLES.filter((e) => e.tab === tab).map((e) => ({ e, played: playExample(e) })), [tab]);
  if (!list.length) return null;
  return (
    <section>
      <h3>Exemples</h3>
      <div className="examples">
        {list.map(({ e, played }) => (
          <figure key={e.title} className="example">
            <ExampleBoard state={played.shown} placed={played.placed} />
            <figcaption>
              <strong>{e.title}</strong>
              <span>{e.text}</span>
              <span className="example-result">{played.result}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="muted small">Rouge joue en premier, puis Bleu. La dernière tuile posée est entourée.</p>
    </section>
  );
}

/** Petit plateau d'exemple : les tuiles, les pions, et la dernière tuile posée entourée. */
function ExampleBoard({ state, placed }: { state: GameState; placed: PlayedExample["placed"] }) {
  const T = 66;
  const tiles = Object.values(state.board);
  const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const w = (Math.max(...xs) - minX + 1) * T, h = (Math.max(...ys) - minY + 1) * T;
  const last = [...tiles].reverse().find((t) => posKey(t.x, t.y) === state.lastPlaced) ?? null;
  return (
    <svg className="example-board" viewBox={`-4 -4 ${w + 8} ${h + 8}`} width={Math.min(w + 8, 300)} role="img" aria-label="Exemple">
      {tiles.map((t) => (
        <g key={posKey(t.x, t.y)} transform={`translate(${(t.x - minX) * T} ${(t.y - minY) * T}) rotate(${t.rot * 90} ${T / 2} ${T / 2})`}>
          <image href={tileUrl(t.typeId)} width={T} height={T} />
        </g>
      ))}
      {last && <rect x={(last.x - minX) * T + 1} y={(last.y - minY) * T + 1} width={T - 2} height={T - 2} fill="none" stroke={colorHex(state.current)} strokeWidth={2.5} />}
      {tiles.flatMap((t) => {
        // Les meeples de la tuile (ceux arrivés en machine volante côte à côte), et celui qu'on vient de poser.
        const list = [...meeplesOn(t)];
        if (placed?.key === posKey(t.x, t.y)) {
          if (placed.flyer) list.push(placed);
          else list.splice(0, t.meeple ? 1 : 0, placed);
        }
        const seen = new Map<number, number>();
        return list.map((m, j) => {
          const n = seen.get(m.zone) ?? 0;
          seen.set(m.zone, n + 1);
          const [ax, ay] = zoneAnchor(t.typeId, m.zone, t.rot);
          return (
            <MeepleMark key={`m${posKey(t.x, t.y)}/${j}`} x={(t.x - minX) * T + (ax * T) / 100 + n * 8} y={(t.y - minY) * T + (ay * T) / 100 + n * 3}
              size={19} color={colorHex(m.player)} lying={tileType(t.typeId).zones[m.zone]?.type === "pre"} kind={figureOf(m)} />
          );
        });
      })}
    </svg>
  );
}

function Role({ kind, lying }: { kind: keyof typeof ROLE_LABEL; lying?: boolean }) {
  return (
    <span className="role">
      <MeepleIcon color="var(--meadow)" size={16} lying={lying} />
      {ROLE_LABEL[kind]}
    </span>
  );
}
