/** Matériaux et textures partagés par la table 3D : tuiles, bois de la table, cases libres. */
import * as THREE from "three";
import { backTexture, edgeTexture, faceTexture } from "./textures";


export const sideMat = new THREE.MeshStandardMaterial({ map: null, color: "#efe4c8", roughness: 0.9 });
export let backMat: THREE.MeshStandardMaterial | null = null;
export const faceMats = new Map<string, THREE.MeshStandardMaterial>();

/** Matériau de la face d'un type de tuile ; l'image arrive un peu plus tard, puis on redessine. */
export function faceMaterial(typeId: string, onReady: () => void): THREE.MeshStandardMaterial {
  let m = faceMats.get(typeId);
  if (!m) {
    const mat = new THREE.MeshStandardMaterial({ color: "#8cc152", roughness: 0.75 });
    faceMats.set(typeId, mat);
    faceTexture(typeId).then((t) => {
      mat.map = t;
      mat.color.set("#ffffff");
      mat.needsUpdate = true;
      onReady();
    }).catch(() => {});
    m = mat;
  }
  return m;
}

export function tileMaterials(typeId: string, onReady: () => void, opacity = 1): THREE.Material[] {
  sideMat.map = edgeTexture(1);
  backMat ??= new THREE.MeshStandardMaterial({ map: backTexture(), roughness: 0.8 });
  const face = faceMaterial(typeId, onReady);
  if (opacity < 1) {
    const ghostFace = face.clone();
    ghostFace.transparent = true;
    ghostFace.opacity = opacity;
    const ghostSide = sideMat.clone();
    ghostSide.transparent = true;
    ghostSide.opacity = opacity;
    return [ghostSide, ghostSide, ghostFace, ghostSide, ghostSide, ghostSide];
  }
  return [sideMat, sideMat, face, backMat, sideMat, sideMat];
}

/** Bois de la table : des lattes avec leur veinage, répétées. */
export const woodTexture = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const planks = 4, ph = 512 / planks;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < planks; k++) {
      const y = k * ph;
      const l = 40 + rnd() * 8;
      g.fillStyle = `hsl(28, 42%, ${l}%)`;
      g.fillRect(0, y, 512, ph);
      // Veinage : de longues ondulations.
      for (let v = 0; v < 26; v++) {
        const vy = y + rnd() * ph, amp = 1 + rnd() * 3, f = 0.006 + rnd() * 0.01, ph0 = rnd() * 6;
        g.strokeStyle = `hsla(24, 45%, ${l - 10 - rnd() * 8}%, ${0.25 + rnd() * 0.35})`;
        g.lineWidth = 0.8 + rnd() * 1.6;
        g.beginPath();
        for (let x = 0; x <= 512; x += 8) {
          const yy = vy + Math.sin(x * f + ph0) * amp;
          if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
        }
        g.stroke();
      }
      // Joint entre deux lattes.
      g.fillStyle = "rgba(40, 22, 10, .55)";
      g.fillRect(0, y, 512, 2);
    }
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(TABLE / 6, TABLE / 6);
    t.anisotropy = 8;
    return t;
  };
})();
export const TABLE = 400;

export const spotTexture = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = "rgba(255,255,255,.25)";
    g.fillRect(6, 6, 116, 116);
    g.strokeStyle = "rgba(31,42,34,.6)";
    g.lineWidth = 4;
    g.setLineDash([12, 10]);
    g.strokeRect(8, 8, 112, 112);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
})();
