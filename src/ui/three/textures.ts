/**
 * Textures des tuiles en 3D : la face (nos SVG rendus dans un canvas), le dos et la tranche.
 * Tout est dessiné ici, aucune image externe.
 */
import * as THREE from "three";
import { tileUrl } from "../tileArt";

const SIZE = 512;

function canvas(w = SIZE, h = SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d") as CanvasRenderingContext2D];
}

function toTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const faces = new Map<string, Promise<THREE.Texture>>();

/** Face d'une tuile (son illustration), chargée une seule fois. */
export function faceTexture(typeId: string): Promise<THREE.Texture> {
  let p = faces.get(typeId);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const [c, g] = canvas();
        g.drawImage(img, 0, 0, SIZE, SIZE);
        resolve(toTexture(c));
      };
      img.onerror = () => reject(new Error(`Illustration introuvable : ${typeId}`));
      img.src = tileUrl(typeId);
    });
    faces.set(typeId, p);
  }
  return p;
}

let back: THREE.Texture | null = null;

/** Dos des tuiles : vert sombre, filet clair et frise de créneaux au centre (DESIGN.md). */
export function backTexture(): THREE.Texture {
  if (back) return back;
  const [c, g] = canvas();
  g.fillStyle = "#2c5228";
  g.fillRect(0, 0, SIZE, SIZE);
  // Léger grain, pour que le dos ne soit pas un aplat parfait.
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 2 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.05)";
    g.fillRect((i * 97) % SIZE, (i * 61 + (i >> 3) * 13) % SIZE, 6, 3);
  }
  g.strokeStyle = "#a9c98f";
  g.lineWidth = 6;
  g.strokeRect(30, 30, SIZE - 60, SIZE - 60);
  g.lineWidth = 2;
  g.strokeRect(44, 44, SIZE - 88, SIZE - 88);
  // Frise de créneaux, comme sous le titre du jeu.
  const w = 300, h = 40, x0 = (SIZE - w) / 2, y0 = SIZE / 2 - h / 2;
  g.fillStyle = "#cfe0bd";
  g.beginPath();
  g.moveTo(x0, y0 + h);
  g.lineTo(x0, y0 + h * 0.4);
  for (let x = x0; x + 30 <= x0 + w; x += 30) {
    g.lineTo(x + 15, y0 + h * 0.4);
    g.lineTo(x + 15, y0);
    g.lineTo(x + 30, y0);
    g.lineTo(x + 30, y0 + h * 0.4);
  }
  g.lineTo(x0 + w, y0 + h * 0.4);
  g.lineTo(x0 + w, y0 + h);
  g.closePath();
  g.fill();
  back = toTexture(c);
  return back;
}

const edges = new Map<number, THREE.Texture>();

/** Tranche d'une pile de `n` tuiles : carton clair, un filet sombre entre chaque tuile. */
export function edgeTexture(n: number): THREE.Texture {
  const key = Math.max(1, n);
  const cached = edges.get(key);
  if (cached) return cached;
  const [c, g] = canvas(64, 16);
  g.fillStyle = "#efe4c8";
  g.fillRect(0, 0, 64, 16);
  g.fillStyle = "#2c5228"; // le dos vert déborde un peu sur la tranche
  g.fillRect(0, 13, 64, 3);
  g.fillStyle = "#8cc152"; // et la face verte de l'autre côté
  g.fillRect(0, 0, 64, 2);
  const t = toTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, key);
  edges.set(key, t);
  return t;
}
