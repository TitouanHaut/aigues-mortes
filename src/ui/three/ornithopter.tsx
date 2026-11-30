/** Extension des ornithoptères en 3D : rond sur la machine volante et dé de vol. */
import { useFrame, useThree } from "@react-three/fiber";
import { playDice } from "../sound";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { PlacedTile } from "../../engine";
import { DIE_ROLL, PIPS } from "../flight";
import { figurePath } from "../Meeple";
import { TH } from "./layout";
import { machinePose, MeepleBody } from "./meeples";

/** Rond sur la machine volante : un meeple et une flèche orange. */
export const flyIcons = new Map<string, THREE.Texture>();
export function flyIcon(color: string): THREE.Texture {
  const hit = flyIcons.get(color);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2);
  g.fillStyle = "rgba(255,255,255,.92)"; g.fill();
  g.lineWidth = 9; g.strokeStyle = color; g.stroke();
  g.save();
  g.translate(58, 68); g.scale(0.52, 0.52); g.translate(-50, -50);
  g.fillStyle = color; g.fill(new Path2D(figurePath("pion")));
  g.restore();
  g.strokeStyle = "#E8642C"; g.lineWidth = 9; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(70, 46); g.lineTo(96, 30); g.moveTo(80, 28); g.lineTo(96, 30); g.lineTo(92, 46); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  flyIcons.set(color, t);
  return t;
}

export function FlySpot({ tile, color, onPick }: { tile: PlacedTile; color: string; onPick: () => void }) {
  const [hover, setHover] = useState(false);
  const { x, z } = machinePose(tile);
  return (
    <group>
      {hover ? <MeepleBody x={x} z={z} lying={false} color={color} opacity={0.85} /> : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, TH + 0.006, z]} raycast={() => null}>
          <planeGeometry args={[0.26, 0.26]} />
          <meshBasicMaterial map={flyIcon(color)} transparent depthWrite={false} />
        </mesh>
      )}
      <mesh position={[x, TH + 0.1, z]}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); }}
        onPointerOut={() => setHover(false)}
        onClick={(e) => { e.stopPropagation(); onPick(); }}>
        <cylinderGeometry args={[0.14, 0.14, 0.2, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Faces du dé, dans l'ordre de three.js (+x, -x, +y, -y, +z, -z) : 1, 1, 2, 2, 3, 3. */
export const DIE_FACES = [1, 1, 2, 2, 3, 3];
export const DIE = 0.21;
export let dieMats: THREE.Material[] | null = null;
export function dieMaterials(): THREE.Material[] {
  if (dieMats) return dieMats;
  dieMats = DIE_FACES.map((v) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "#e9dcbc"; g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#fbf6e8";
    g.beginPath(); g.roundRect(5, 5, 118, 118, 26); g.fill();
    g.fillStyle = "#3a2a1c";
    for (const [px, py] of PIPS[v]!) { g.beginPath(); g.arc(64 + px * 64, 64 + py * 64, 13, 0, Math.PI * 2); g.fill(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
  });
  return dieMats;
}

/** Orientation finale : la face du résultat vers le haut, tournée un peu au hasard. */
export function dieRest(roll: number, yaw: number): THREE.Quaternion {
  const face = new THREE.Quaternion();
  if (roll === 1) face.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  else if (roll === 3) face.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(face);
}

/** Le dé de vol : lancé depuis la place du joueur, il roule, rebondit et s'arrête sur son résultat. */
export function Die3D({ roll, x, z, from, reduced }: { roll: number; x: number; z: number; from: [number, number]; reduced: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const start = useRef<number | null>(null);
  const done = useRef(false);
  const invalidate = useThree((st) => st.invalidate);
  const rest = useMemo(() => dieRest(roll, (x * 7.3 + z * 3.1) % (Math.PI / 2) - Math.PI / 4), [roll, x, z]);
  const axis = useMemo(() => new THREE.Vector3(z - from[1], 0, from[0] - x).normalize(), [x, z, from]);
  useEffect(() => { invalidate(); if (!reduced) playDice(); }, [invalidate, reduced]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m || done.current) return;
    start.current ??= clock.elapsedTime;
    const p = reduced ? 1 : Math.min(1, (clock.elapsedTime - start.current) / DIE_ROLL);
    // Il arrive vite, puis ralentit ; trois rebonds de plus en plus petits.
    const e = 1 - (1 - p) ** 3;
    const bounce = Math.abs(Math.sin(Math.PI * p * 3)) * (1 - p) ** 1.6 * 0.5;
    m.position.set(from[0] + (x - from[0]) * e, TH + DIE / 2 + bounce, from[1] + (z - from[1]) * e);
    const spin = new THREE.Quaternion().setFromAxisAngle(axis, -(1 - e) * 6 * Math.PI);
    m.quaternion.copy(spin.multiply(rest));
    if (p >= 1) done.current = true;
    else invalidate();
  });
  return (
    <mesh ref={ref} material={dieMaterials()} position={[from[0], TH + DIE / 2, from[1]]} castShadow raycast={() => null}>
      <boxGeometry args={[DIE, DIE, DIE]} />
    </mesh>
  );
}
