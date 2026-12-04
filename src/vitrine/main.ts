/**
 * Site vitrine : le plateau se construit au défilement, puis le tour de jeu,
 * les extensions en défilement horizontal et la table 3D qui grandit.
 * Sans animation (mouvements réduits), toutes les sections restent lisibles telles quelles.
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { tileUrl } from "../ui/tileArt";
import { PLAYER_COLORS } from "../ui/players";
import { ABBOT_PATH, BUILDER_PATH, MEEPLE_PATH, PIG_PATH } from "../ui/figurePaths";
import plateau from "./plateau.json";
import "./vitrine.css";

gsap.registerPlugin(ScrollTrigger);

const goods = import.meta.glob("../../design/marchandises/jeu/*.webp", {
  eager: true, query: "?url", import: "default",
}) as Record<string, string>;
const goodUrl = (g: string) => goods[`../../design/marchandises/jeu/${g}.webp`]!;

const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const $$ = <T extends Element = HTMLElement>(sel: string) => Array.from(document.querySelectorAll(sel)) as T[];
const animated = document.documentElement.classList.contains("anim");

/** Trois joueurs de la partie : rouge, bleu, jaune. */
const SEAT_COLORS = [PLAYER_COLORS[0], PLAYER_COLORS[1], PLAYER_COLORS[3]];

function svgFigure(path: string, color: string, cls = "meeple-pin"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("class", cls);
  svg.style.setProperty("--c", color);
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", path);
  svg.append(p);
  return svg;
}

function tileEl(id: string, x: number, y: number, rot: number): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "tile";
  el.style.setProperty("--x", String(x));
  el.style.setProperty("--y", String(y));
  el.style.setProperty("--r", String(rot));
  const img = document.createElement("img");
  img.src = tileUrl(id);
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  el.append(img);
  return el;
}

function pin(el: HTMLElement, x: number, y: number, color: string, path = MEEPLE_PATH) {
  const m = svgFigure(path, color);
  m.style.setProperty("--mx", String(x));
  m.style.setProperty("--my", String(y));
  el.append(m);
  return m;
}

/* ——— Construction du DOM ——— */

interface PlateauTile { id: string; x: number; y: number; rot: number; meeples: { p: number; x: number; y: number }[] }
const board = $("#hero-board");
board.style.setProperty("--cols", String(plateau.cols));
board.style.setProperty("--rows", String(plateau.rows));
const heroTiles = (plateau.tiles as PlateauTile[]).map((t) => {
  const el = tileEl(t.id, t.x, t.y, t.rot);
  const pins = t.meeples.map((m) => pin(el, m.x, m.y, SEAT_COLORS[m.p] ?? "#23262a"));
  board.append(el);
  return { el, pins };
});

function sizeBoard() {
  const w = innerWidth * (innerWidth < 720 ? 0.98 : 0.84);
  const h = innerHeight * 0.8;
  board.style.setProperty("--t", `${Math.floor(Math.min(w / plateau.cols, h / plateau.rows))}px`);
}
sizeBoard();

// Le tour de jeu : une ville de deux tuiles qui se ferme.
const mini = $("#mini");
const MINI: [string, number, number, number][] = [
  ["route-droite_RPRP", 0, 0, 1],
  ["ville-route-droite_VRPR", 1, 0, 2],
  ["route-droite_RPRP", 2, 0, 1],
  ["abbaye_PPPP", 0, 1, 0],
  ["abbaye-route_PPRP", 2, 1, 0],
];
for (const [id, x, y, r] of MINI) mini.append(tileEl(id, x, y, r));
pin(mini.children[3] as HTMLElement, 50, 50, PLAYER_COLORS[0]);
const slot = Object.assign(document.createElement("div"), { className: "slot" });
const glow = Object.assign(document.createElement("div"), { className: "city-glow" });
const points = Object.assign(document.createElement("div"), { className: "points", textContent: "+4" });
mini.prepend(slot);
const newTile = tileEl("ville-1-cote_VPPP", 1, 1, 0);
const newPin = pin(newTile, 50, 20, PLAYER_COLORS[1]);
mini.append(newTile, glow, points);

// Les extensions.
interface Ext { name: string; tag: string; text: string; tiles: string[]; figs?: (string | { good: string })[] }
const EXTS: Ext[] = [
  {
    name: "Le Rhône", tag: "12 tuiles",
    text: "La partie commence par le fleuve : douze tuiles posées d'abord, avec ses ponts, son lac et les villes qui le bordent.",
    tiles: ["riviere-lac_APPP", "riviere-ville-pont_VARA", "riviere-abbaye-pont_PARA"],
  },
  {
    name: "Le prieur", tag: "1 pion · des jardins",
    text: "Un pion à part pour les abbayes et les jardins. On peut le rappeler à tout moment pour marquer tout de suite.",
    tiles: ["route-courbe-jardin_PPRR", "ville-angle-jardin_VVPP", "2-villes-opposees-jardin_VPVP"],
    figs: [ABBOT_PATH],
  },
  {
    name: "Tavernes et collégiales", tag: "18 tuiles · grand pion",
    text: "Une taverne fait doubler une route, une collégiale une ville, à condition de les finir. Et un grand pion qui compte pour deux.",
    tiles: ["auberge-route-courbe_PPRR", "cathedrale_VVVV", "ville-angle-route-auberge_VPRV"],
    figs: [MEEPLE_PATH],
  },
  {
    name: "Sel et négoce", tag: "marchandises · bâtisseur · cochon",
    text: "Vin, blé et tissu à collecter en fermant les villes. Le bâtisseur offre un tour de plus, le cochon engraisse un pré.",
    tiles: ["ville-angle-vin_VPPV", "ville-3-cotes-ble_VVPV", "villes-3-tissu_VVVV"],
    figs: [{ good: "vin" }, { good: "ble" }, { good: "tissu" }, BUILDER_PATH, PIG_PATH],
  },
  {
    name: "Les ornithoptères", tag: "machine volante · dé",
    text: "Posez la machine volante, lancez le dé en 3D : votre pion s'envole et atterrit à distance, sur une zone déjà occupée.",
    tiles: ["orni-route-courbe_PPRR", "orni-ferme_PPPP", "orni-jardin_PPPP"],
  },
];
const track = $("#ext-track");
EXTS.forEach((e, i) => {
  const card = document.createElement("article");
  card.className = "ext-card";
  const tiles = document.createElement("div");
  tiles.className = "ext-tiles";
  for (const id of e.tiles) {
    const img = new Image();
    img.src = tileUrl(id);
    img.alt = "";
    img.loading = "lazy";
    tiles.append(img);
  }
  const body = document.createElement("div");
  body.innerHTML = `<p class="ext-num">${String(i + 1).padStart(2, "0")} · ${e.tag}</p><h3></h3><p></p>`;
  body.querySelector("h3")!.textContent = e.name;
  body.querySelector("p:last-of-type")!.textContent = e.text;
  if (e.figs) {
    const figs = document.createElement("div");
    figs.className = "ext-figs";
    for (const f of e.figs) {
      if (typeof f === "string") figs.append(svgFigure(f, "", ""));
      else figs.append(Object.assign(new Image(), { src: goodUrl(f.good), alt: "" }));
    }
    body.append(figs);
  }
  card.append(tiles, body);
  track.append(card);
});

// Les six couleurs de pions.
const meeplesBox = $(".meeples");
for (const c of PLAYER_COLORS) meeplesBox.append(svgFigure(MEEPLE_PATH, c, "card-meeple"));
for (const s of meeplesBox.querySelectorAll("svg")) s.style.fill = s.style.getPropertyValue("--c");

// Des tuiles éparses autour de l'appel final.
const FINAL = [
  ["ville-4-cotes-blason_VVVV", 6, 12, -9], ["abbaye-route_PPRP", 84, 8, 7], ["riviere-pont_ARAR", 12, 70, 5],
  ["route-courbe_PPRR", 78, 66, -6], ["ville-angle-blason_VVPP", 30, 86, 11], ["cathedrale-romane_VVVV", 64, 88, -4],
  ["riviere-source_RRAP", 92, 38, 12], ["carrefour-4-routes_RRRR", 2, 42, -12],
] as const;
const finalBox = $("#final-tiles");
for (const [id, x, y, r] of FINAL) {
  const img = Object.assign(new Image(), { src: tileUrl(id), alt: "", loading: "lazy" as const });
  img.style.left = `${x}%`;
  img.style.top = `${y}%`;
  img.style.rotate = `${r}deg`;
  finalBox.append(img);
}

// La phrase, mot par mot.
const statement = $("#statement");
statement.innerHTML = statement.textContent!.trim().split(/\s+/).map((w) => `<span class="w">${w}</span>`).join(" ");

/* ——— Animations ——— */

if (!animated) {
  $$(".step").forEach((s) => s.classList.add("on"));
} else {
  addEventListener("resize", sizeBoard);
  ScrollTrigger.addEventListener("refreshInit", sizeBoard);
  const tileSize = () => parseFloat(board.style.getPropertyValue("--t"));
  const mm = gsap.matchMedia();

  // 1. Le plateau qui se construit, tuile après tuile, dans l'ordre de la partie.
  const hero = gsap.timeline({
    defaults: { ease: "none" },
    scrollTrigger: {
      trigger: "#hero", pin: ".hero-stage", start: "top top",
      end: () => `+=${innerHeight * 2.8}`, scrub: 0.7, invalidateOnRefresh: true,
    },
  });
  gsap.set(board, { rotationX: 58, rotationZ: -14, scale: 0.82, y: () => innerHeight * 0.06 });
  hero
    .to("#hero-copy", { y: () => -innerHeight * 0.18, opacity: 0, scale: 0.94, duration: 0.14, ease: "power1.in" }, 0)
    .to("#scroll-hint", { opacity: 0, duration: 0.04 }, 0)
    .to(board, { rotationX: 34, rotationZ: -6, scale: 1, y: () => -innerHeight * 0.04, duration: 1, ease: "power1.inOut" }, 0);
  const span = 0.78;
  const each = span / heroTiles.length;
  heroTiles.forEach(({ el, pins }, i) => {
    const at = 0.06 + i * each;
    hero
      .fromTo(el,
        { z: () => tileSize() * 5, rotationZ: gsap.utils.random(-30, 30, 1) },
        { z: 0, rotationZ: 0, duration: each * 2.4, ease: "power2.in", force3D: true }, at)
      .fromTo(el, { opacity: 0 }, { opacity: 1, duration: each * 0.8 }, at);
    for (const p of pins) {
      hero.fromTo(p, { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: each * 1.5, ease: "back.out(3)" }, at + each * 2.4);
    }
  });
  hero.to("#hero-caption", { opacity: 1, duration: 0.08 }, 0.92).to({}, { duration: 0.06 });

  // 2. Le tour de jeu, en trois temps.
  const steps = $$(".step");
  const setStep = (n: number) => steps.forEach((s, i) => s.classList.toggle("on", i === n));
  setStep(0);
  mm.add("(min-width: 861px)", () => {
    const tour = gsap.timeline({
      scrollTrigger: {
        trigger: ".tour-inner", pin: true, start: "top top", end: () => `+=${innerHeight * 2.2}`, scrub: 0.6,
        onUpdate: (st) => setStep(st.progress < 0.4 ? 0 : st.progress < 0.68 ? 1 : 2),
      },
    });
    buildTour(tour);
  });
  mm.add("(max-width: 860px)", () => {
    const tour = gsap.timeline({
      scrollTrigger: {
        trigger: ".tour-scene", start: "top 70%", end: () => `+=${innerHeight * 1.4}`, scrub: 0.6,
        onUpdate: (st) => setStep(st.progress < 0.4 ? 0 : st.progress < 0.68 ? 1 : 2),
      },
    });
    buildTour(tour);
  });

  // 3. La phrase qui s'éclaire mot à mot, puis les chiffres.
  gsap.fromTo("#statement .w", { opacity: 0.14 }, {
    opacity: 1, stagger: 0.1, ease: "none",
    scrollTrigger: { trigger: "#statement", start: "top 80%", end: "bottom 45%", scrub: true },
  });
  for (const dd of $$<HTMLElement>("[data-count]")) {
    const n = Number(dd.dataset.count);
    const o = { v: 0 };
    gsap.to(o, {
      v: n, duration: 1.4, ease: "power2.out",
      scrollTrigger: { trigger: dd, start: "top 90%", once: true },
      onUpdate: () => (dd.textContent = String(Math.round(o.v))),
    });
  }

  // 4. Les extensions défilent à l'horizontale.
  mm.add("(min-width: 761px)", () => {
    const distance = () => track.scrollWidth - innerWidth;
    const slide = gsap.to(track, {
      x: () => -distance(), ease: "none",
      scrollTrigger: {
        trigger: "#extensions", pin: true, start: "top top",
        end: () => `+=${distance()}`, scrub: 0.6, invalidateOnRefresh: true,
      },
    });
    for (const card of $$(".ext-card")) {
      gsap.from(card.querySelectorAll(".ext-tiles img"), {
        rotate: 0, x: (i) => (1 - i) * 30, y: (i) => (1 - i) * 30, opacity: 0.4, stagger: 0.05, ease: "power2.out",
        scrollTrigger: { trigger: card, containerAnimation: slide, start: "left 95%", end: "left 35%", scrub: true },
      });
    }
  });
  mm.add("(max-width: 760px)", () => {
    for (const card of $$(".ext-card")) {
      gsap.from(card, { y: 50, opacity: 0, duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: card, start: "top 88%" } });
    }
  });

  // 5. La table 3D qui grandit jusqu'à remplir l'écran.
  const shot = gsap.timeline({
    scrollTrigger: { trigger: ".screen-stage", pin: true, start: "top top", end: () => `+=${innerHeight * 1.3}`, scrub: 0.6 },
  });
  shot
    .fromTo("#screen-frame", { scale: 0.62, y: 40, borderRadius: 18 }, { scale: 1, y: 0, borderRadius: 10, ease: "power2.out" }, 0)
    .fromTo("#screen-frame img", { scale: 1.25 }, { scale: 1, ease: "power2.out" }, 0)
    .fromTo(".screen-copy", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.35 }, 0);

  // 6. Les cartes de fonctionnalités entrent par lots.
  gsap.set(".card", { opacity: 0, y: 48 });
  ScrollTrigger.batch(".card", {
    start: "top 88%",
    onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 0.9, stagger: 0.08, ease: "power3.out", overwrite: true }),
  });
  gsap.from(".card-meeple", {
    y: -36, opacity: 0, duration: 0.7, stagger: 0.08, ease: "bounce.out",
    scrollTrigger: { trigger: ".card-players", start: "top 75%" },
  });
  gsap.from(".levels span", {
    opacity: 0, x: -12, duration: 0.5, stagger: 0.12,
    scrollTrigger: { trigger: ".card-ai", start: "top 75%" },
  });
  gsap.from(".room-code span", {
    rotationY: 90, opacity: 0, duration: 0.6, stagger: 0.1, ease: "back.out(2)",
    scrollTrigger: { trigger: ".card-online", start: "top 75%" },
  });

  // 7. Les tuiles de l'appel final dérivent à des vitesses différentes.
  $$("#final-tiles img").forEach((img, i) => {
    gsap.fromTo(img, { y: 80 + (i % 3) * 60 }, {
      y: -60 - (i % 4) * 40, rotate: `+=${(i % 2 ? 1 : -1) * 12}`, ease: "none",
      scrollTrigger: { trigger: ".final", start: "top bottom", end: "bottom top", scrub: true },
    });
  });
  gsap.from(".final h2, .final p, .final .btn, .final .crenels", {
    y: 40, opacity: 0, duration: 0.9, stagger: 0.1, ease: "power3.out",
    scrollTrigger: { trigger: ".final", start: "top 65%" },
  });

  // Les images chargées tard changent les hauteurs : on recalcule les déclencheurs.
  addEventListener("load", () => ScrollTrigger.refresh());
}

/** La tuile arrive en tournant, se pose ; un pion ; la ville se ferme et marque. */
function buildTour(tl: gsap.core.Timeline) {
  tl.fromTo(slot, { opacity: 0 }, { opacity: 0.8, duration: 0.08 }, 0)
    .fromTo(newTile,
      { xPercent: 150, yPercent: 40, rotation: 180, scale: 1.15, opacity: 0 },
      { xPercent: 0, yPercent: 0, rotation: 0, scale: 1, opacity: 1, duration: 0.3, ease: "power2.out" }, 0.05)
    .to(slot, { opacity: 0, duration: 0.05 }, 0.33)
    .fromTo(newPin, { scale: 0, y: -60, opacity: 0 }, { scale: 1, y: 0, opacity: 1, duration: 0.16, ease: "bounce.out" }, 0.42)
    .fromTo(glow, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1.1, duration: 0.1 }, 0.7)
    .fromTo(points, { opacity: 0, y: 0 }, { opacity: 1, y: -50, duration: 0.14, ease: "power2.out" }, 0.74)
    .to(newPin, { y: -80, opacity: 0, scale: 0.6, duration: 0.12, ease: "power2.in" }, 0.84)
    .to(glow, { opacity: 0, duration: 0.1 }, 0.9)
    .to({}, { duration: 0.04 });
}
