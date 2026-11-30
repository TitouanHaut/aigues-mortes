/** Ce qui s'accumule devant la réserve d'un joueur : cartes de marchandise et tuiles 50 / 100. */
import { useFrame, useThree } from "@react-three/fiber";
import { playFlip, playMeeple, playTile } from "../sound";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { type Good, GOODS } from "../../engine";
import { goodTexture, lapTexture } from "./textures";
import { LAP_SIZE, RESERVE_D, RESERVE_W } from "./layout";

/** Cartes de marchandise : taille, écart entre deux cartes d'un même éventail, et place de chaque sorte. */
export const CARD = 0.34, CARD_FAN = 0.12, CARD_H = 0.012, CARD_DROP = 0.4;
/** Chaque sorte a sa rangée, large d'au plus CARD_ROW : au-delà, l'éventail se resserre. */
export const CARD_ROW = 0.78;
export const CARD_X: Record<Good, number> = { vin: -RESERVE_W / 2 + CARD / 2, ble: -RESERVE_W / 2 + CARD / 2 + CARD_ROW, tissu: -RESERVE_W / 2 + CARD / 2 + 2 * CARD_ROW };
export const CARD_Z = RESERVE_D / 2 + 0.3;
export const fanStep = (n: number) => (n > 1 ? Math.min(CARD_FAN, (CARD_ROW - CARD - 0.04) / (n - 1)) : 0);

/**
 * Les jetons de marchandise d'un joueur, devant sa réserve : une rangée en éventail par sorte
 * (vin, blé, tissu), toujours à la même place, pour qu'on compte d'un coup d'œil.
 * Un jeton gagné pendant la partie tombe sur sa rangée.
 */
export function GoodsCards({ goods, reduced }: { goods: Record<Good, number>; reduced: boolean }) {
  /** Jetons déjà là quand la partie s'affiche : posés sans animation. */
  const atMount = useRef(goods);
  const side = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c9a14e", roughness: 0.8 }), []);
  const faces = useMemo(() => {
    const face = (g: Good) => new THREE.MeshStandardMaterial({ map: goodTexture(g), roughness: 0.7 });
    return { vin: face("vin"), ble: face("ble"), tissu: face("tissu") };
  }, []);
  return (
    <>
      {GOODS.flatMap((g) => Array.from({ length: goods[g] }, (_, k) => (
        <GoodCard key={`${g}${k}`} x={CARD_X[g] + k * fanStep(goods[g])} y={CARD_H / 2 + k * 0.003} materials={[side, side, faces[g], side, side, side]}
          fresh={!reduced && k >= (atMount.current[g] ?? 0)} />
      )))}
    </>
  );
}

export function GoodCard({ x, y, materials, fresh }: { x: number; y: number; materials: THREE.Material[]; fresh: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const start = useRef<number | null>(null);
  const falling = useRef(fresh);
  useLayoutEffect(() => {
    if (ref.current) ref.current.position.y = falling.current ? y + 0.5 : y;
    if (falling.current) invalidate();
  }, [y, invalidate]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m || !falling.current) return;
    start.current ??= clock.elapsedTime;
    const p = Math.min(1, (clock.elapsedTime - start.current) / CARD_DROP);
    m.position.y = y + (1 - p * p) * 0.5;
    if (p >= 1) { falling.current = false; playMeeple(); } else invalidate();
  });
  return (
    <mesh ref={ref} position={[x, y, CARD_Z]} rotation={[0, -0.12, 0]} material={materials} castShadow receiveShadow>
      <boxGeometry args={[CARD, CARD_H, CARD]} />
    </mesh>
  );
}

export const LAP_DROP = 0.5, LAP_FLIP = 0.9;

/**
 * Une tuile 50 / 100. Nouvelle : elle tombe sur la table avec un petit rebond.
 * Au deuxième tour de piste : on la soulève, elle se retourne en l'air et retombe sur « 100 »,
 * qui jette un éclat doré. Déjà là au chargement de la partie : posée telle quelle.
 */
export function LapTile({ x, hundred, fresh, reduced }: { x: number; hundred: boolean; fresh: boolean; reduced: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const invalidate = useThree((st) => st.invalidate);
  const H = 0.04;
  const [mats] = useState(() => {
    const side = new THREE.MeshStandardMaterial({ color: "#b8954f", roughness: 0.8 });
    const fifty = new THREE.MeshStandardMaterial({ map: lapTexture(50), roughness: 0.7 });
    const gold = new THREE.MeshStandardMaterial({ map: lapTexture(100), roughness: 0.55, metalness: 0.2, emissive: new THREE.Color("#ffd36b"), emissiveIntensity: 0 });
    return { list: [side, side, fifty, gold, side, side], gold };
  });
  // Geste en cours : chute à l'arrivée, ou retournement.
  const anim = useRef<{ kind: "drop" | "flip"; start: number | null; from: number; to: number } | null>(
    fresh && !reduced ? { kind: "drop", start: null, from: 0, to: 0 } : null,
  );
  const side = useRef(hundred ? Math.PI : 0);
  const glow = useRef(0);

  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    m.rotation.x = side.current;
    m.position.y = anim.current ? 0.7 : H / 2;
  }, []);
  useEffect(() => {
    const to = hundred ? Math.PI : 0;
    if (to === side.current) return;
    const from = side.current;
    side.current = to;
    if (reduced) { if (ref.current) ref.current.rotation.x = to; invalidate(); return; }
    anim.current = { kind: "flip", start: null, from, to };
    if (to !== 0) playFlip();
    invalidate();
  }, [hundred, reduced, invalidate]);

  useFrame(({ clock }, dt) => {
    const m = ref.current;
    if (!m) return;
    const a = anim.current;
    if (a) {
      a.start ??= clock.elapsedTime;
      const t = clock.elapsedTime - a.start;
      if (a.kind === "drop") {
        const p = Math.min(1, t / LAP_DROP);
        // Chute, puis un petit rebond.
        const fall = p < 0.7 ? 1 - (p / 0.7) ** 2 : Math.sin(((p - 0.7) / 0.3) * Math.PI) * 0.12;
        m.position.y = H / 2 + fall * 0.7;
        if (p >= 1) { anim.current = null; playTile(true); }
      } else {
        const p = Math.min(1, t / LAP_FLIP);
        const e = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
        m.rotation.x = a.from + (a.to - a.from) * e;
        // Assez haut pour que les bords ne touchent pas la table, et un léger rebond à l'arrivée.
        const lift = Math.sin(Math.PI * Math.min(1, p / 0.92)) * 0.6;
        const bounce = p > 0.92 ? Math.sin(((p - 0.92) / 0.08) * Math.PI) * 0.03 : 0;
        m.position.y = H / 2 + Math.max(lift, Math.abs(Math.sin(m.rotation.x)) * (LAP_SIZE / 2 + 0.02)) + bounce;
        if (p >= 1) {
          anim.current = null;
          m.rotation.x = a.to;
          m.position.y = H / 2;
          if (a.to !== 0) glow.current = 1;
        }
      }
    }
    if (glow.current > 0) {
      glow.current = Math.max(0, glow.current - dt / 0.8);
      mats.gold.emissiveIntensity = 0.7 * glow.current * glow.current;
    }
    if (anim.current || glow.current > 0) invalidate();
  });
  return (
    <mesh ref={ref} material={mats.list} position={[x, H / 2, 0]} castShadow receiveShadow>
      <boxGeometry args={[LAP_SIZE, H, LAP_SIZE]} />
    </mesh>
  );
}
