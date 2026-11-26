/**
 * Les bruits de la table, synthétisés à la volée (Web Audio) : aucun fichier à charger.
 * Bois contre bois pour les tuiles et les pions, petites cloches pour les points.
 * Le son se coupe (choix retenu) ; il ne démarre qu'après un premier geste du joueur,
 * comme l'exigent les navigateurs.
 */
import { useSyncExternalStore } from "react";

const KEY = "aigues-mortes:son";

let muted = (() => {
  try { return localStorage.getItem(KEY) === "coupe"; } catch { return false; }
})();
const listeners = new Set<() => void>();

export function isMuted() { return muted; }

export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(KEY, m ? "coupe" : "actif"); } catch { /* stockage indisponible */ }
  listeners.forEach((l) => l());
  if (!m) unlock();
}

export function toggleMuted() { setMuted(!muted); }

/** Le son est-il coupé ? (et de quoi le basculer) */
export function useMuted(): [boolean, () => void] {
  const m = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, isMuted);
  return [m, toggleMuted];
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  master = ctx.createGain();
  master.gain.value = 0.55;
  // Un compresseur doux : plusieurs pions qui rentrent ensemble ne saturent pas.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

/** Réveille l'audio au premier geste (clic, touche) : avant, le navigateur le garde muet. */
function unlock() {
  const c = audio();
  if (c && c.state === "suspended") void c.resume();
}
if (typeof window !== "undefined") {
  const once = () => { unlock(); window.removeEventListener("pointerdown", once); window.removeEventListener("keydown", once); };
  window.addEventListener("pointerdown", once);
  window.addEventListener("keydown", once);
}

/** Le contexte prêt à jouer, ou rien (son coupé, audio absent, pas encore de geste). */
function ready(): AudioContext | null {
  if (muted) return null;
  const c = audio();
  return c && c.state === "running" && master ? c : null;
}

/** Un même bruit déclenché plusieurs fois à l'instant ne sonne qu'une fois (un peu plus fort). */
const lastAt = new Map<string, number>();
function throttled(name: string, ms = 45): boolean {
  const now = performance.now();
  if (now - (lastAt.get(name) ?? -1e9) < ms) return true;
  lastAt.set(name, now);
  return false;
}

/** Un souffle de bruit filtré (choc, frottement). */
function burst(c: AudioContext, t: number, { freq, q = 1, dur, gain, type = "bandpass", sweep }: {
  freq: number; q?: number; dur: number; gain: number; type?: BiquadFilterType; sweep?: number;
}) {
  const src = c.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.006, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

/** Une note qui s'éteint (corps du bois, cloche). */
function tone(c: AudioContext, t: number, { freq, to, dur, gain, type = "sine", attack = 0.004 }: {
  freq: number; to?: number; dur: number; gain: number; type?: OscillatorType; attack?: number;
}) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const jitter = (x: number, r = 0.06) => x * (1 + (Math.random() * 2 - 1) * r);

/** Une tuile de carton épais posée sur la table : un « clac » sec et mat. */
export function playTile(soft = false) {
  const c = ready();
  if (!c || throttled("tile")) return;
  const t = c.currentTime + 0.005, k = soft ? 0.45 : 1;
  burst(c, t, { freq: jitter(1700), q: 1.2, dur: 0.05, gain: 0.5 * k });
  burst(c, t, { freq: jitter(420), q: 0.9, dur: 0.09, gain: 0.45 * k });
  tone(c, t, { freq: jitter(190), to: 120, dur: 0.1, gain: 0.35 * k });
}

/** La tuile qu'on tire de la pioche : un frottement bref. */
export function playDraw() {
  const c = ready();
  if (!c || throttled("draw", 120)) return;
  burst(c, c.currentTime + 0.005, { freq: 2500, q: 0.6, dur: 0.22, gain: 0.12, sweep: 900 });
}

/** On fait pivoter la tuile : un petit cliquetis. */
export function playRotate() {
  const c = ready();
  if (!c || throttled("rotate", 30)) return;
  const t = c.currentTime + 0.003;
  burst(c, t, { freq: jitter(3200), q: 2, dur: 0.03, gain: 0.22 });
  burst(c, t + 0.035, { freq: jitter(2600), q: 2, dur: 0.025, gain: 0.12 });
}

/** Un pion de bois posé sur sa tuile : « toc », creux et plus aigu que la tuile. */
export function playMeeple() {
  const c = ready();
  if (!c || throttled("meeple")) return;
  const t = c.currentTime + 0.005;
  tone(c, t, { freq: jitter(780), to: 520, dur: 0.12, gain: 0.32, type: "triangle" });
  tone(c, t, { freq: jitter(1650), dur: 0.05, gain: 0.08 });
  burst(c, t, { freq: jitter(2200), q: 3, dur: 0.03, gain: 0.3 });
}

/** Le dé de la machine volante qui roule sur la table : quelques chocs de bois de plus en plus proches. */
export function playDice() {
  const c = ready();
  if (!c || throttled("dice", 300)) return;
  const t = c.currentTime + 0.005;
  [0, 0.22, 0.38, 0.5, 0.58, 0.63].forEach((dt, i) => {
    const g = 0.28 * (1 - i * 0.12);
    burst(c, t + dt, { freq: jitter(2600), q: 4, dur: 0.025, gain: g });
    tone(c, t + dt, { freq: jitter(980), to: 700, dur: 0.05, gain: g * 0.5, type: "triangle" });
  });
}

/** Le pion qui retombe dans la réserve, parmi les autres : un « toc » plus grave, doublé. */
export function playReturn() {
  const c = ready();
  if (!c || throttled("return", 60)) return;
  const t = c.currentTime + 0.005;
  tone(c, t, { freq: jitter(560), to: 380, dur: 0.11, gain: 0.26, type: "triangle" });
  burst(c, t, { freq: jitter(1500), q: 2.5, dur: 0.03, gain: 0.22 });
  tone(c, t + 0.07, { freq: jitter(620), to: 430, dur: 0.07, gain: 0.1, type: "triangle" });
}

/** Des points marqués : une petite cloche ; plus de points, plus de notes. */
export function playScore(points: number, final = false) {
  const c = ready();
  if (!c || throttled("score", 90)) return;
  const t = c.currentTime + 0.01;
  // Gamme pentatonique, du sol au mi suivant.
  const notes = [784, 880, 1047, 1175, 1319];
  const n = points >= 10 ? 4 : points >= 5 ? 3 : points >= 2 ? 2 : 1;
  for (let i = 0; i < n + (final ? 1 : 0); i++) {
    const f = notes[Math.min(notes.length - 1, i + (final ? 0 : 1))]!;
    const at = t + i * 0.085;
    tone(c, at, { freq: f, dur: 0.9, gain: 0.16, attack: 0.003 });
    tone(c, at, { freq: f * 2.76, dur: 0.25, gain: 0.04 });
  }
}

/** La tuile 50 qu'on retourne en 100 : un souffle, puis la retombée et un éclat de cloche. */
export function playFlip() {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + 0.01;
  burst(c, t, { freq: 600, q: 0.7, dur: 0.5, gain: 0.12, sweep: 3000 });
  burst(c, t + 0.78, { freq: 1500, q: 1.2, dur: 0.05, gain: 0.4 });
  tone(c, t + 0.78, { freq: 200, to: 130, dur: 0.1, gain: 0.25 });
  for (const [i, f] of [1047, 1319, 1568].entries()) tone(c, t + 0.82 + i * 0.07, { freq: f, dur: 1.1, gain: 0.13 });
}

/** La fin de partie, après le décompte : une courte fanfare. */
export function playFanfare() {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + 0.02;
  const seq: Array<[number, number, number]> = [[523, 0, 0.3], [659, 0.15, 0.3], [784, 0.3, 0.3], [1047, 0.48, 1.4]];
  for (const [f, at, dur] of seq) {
    tone(c, t + at, { freq: f, dur, gain: 0.14, type: "triangle", attack: 0.01 });
    tone(c, t + at, { freq: f * 2, dur: dur * 0.7, gain: 0.04 });
  }
}

/** En ligne, c'est à nous de jouer : deux notes claires, comme une clochette de comptoir. */
export function playYourTurn() {
  const c = ready();
  if (!c || throttled("turn", 1500)) return;
  const t = c.currentTime + 0.01;
  for (const [i, f] of [988, 1319].entries()) {
    tone(c, t + i * 0.14, { freq: f, dur: 0.8, gain: 0.15, attack: 0.003 });
    tone(c, t + i * 0.14, { freq: f * 2.76, dur: 0.2, gain: 0.035 });
  }
}

/** La partie s'achève : un appel de cor (trois notes montantes), avant le décompte. */
export function playEndHorn() {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + 0.02;
  const seq: Array<[number, number, number]> = [[392, 0, 0.32], [523, 0.26, 0.32], [659, 0.52, 1.1]];
  for (const [f, at, dur] of seq) {
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f * 0.985, t + at);
    o.frequency.exponentialRampToValueAtTime(f, t + at + 0.06);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(700, t + at);
    lp.frequency.exponentialRampToValueAtTime(1900, t + at + 0.08);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(0.09, t + at + 0.05);
    g.gain.setValueAtTime(0.09, t + at + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
    o.connect(lp).connect(g).connect(master!);
    o.start(t + at);
    o.stop(t + at + dur + 0.02);
  }
}
