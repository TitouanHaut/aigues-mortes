/** Le pion et le prieur en volume : les mêmes dessins que partout ailleurs (Meeple.tsx), extrudés. */
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import type { FigureKind } from "../../engine";
import { ABBOT_PATH, BIG_SCALE, MEEPLE_PATH, figurePath } from "../Meeple";

const cache = new Map<string, THREE.BufferGeometry>();

/**
 * Géométrie partagée : debout, 1 unité de haut, base posée en y = 0,
 * centrée en x et z, face tournée vers +z.
 */
function extruded(path: string): THREE.BufferGeometry {
  const hit = cache.get(path);
  if (hit) return hit;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${path}"/></svg>`;
  const shapes = new SVGLoader().parse(svg).paths.flatMap((p) => SVGLoader.createShapes(p));
  const g = new THREE.ExtrudeGeometry(shapes, {
    depth: 24,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 3,
    bevelSegments: 3,
    curveSegments: 10,
  });
  // Le SVG a l'axe y vers le bas : demi-tour autour de x (sans effet miroir), puis 1 unité de haut.
  g.rotateX(Math.PI);
  g.computeBoundingBox();
  const b = g.boundingBox as THREE.Box3;
  const h = b.max.y - b.min.y;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(1 / h, 1 / h, 1 / h);
  g.computeVertexNormals();
  cache.set(path, g);
  return g;
}

export const meepleGeometry = (): THREE.BufferGeometry => extruded(MEEPLE_PATH);

/** Le prieur : un peu plus haut qu'un pion (voir ABBOT_SCALE). */
export const abbotGeometry = (): THREE.BufferGeometry => extruded(ABBOT_PATH);

/** Taille du prieur par rapport à un pion. */
export const ABBOT_SCALE = 1.15;

/** La géométrie d'une figure (le grand pion est un pion agrandi). */
export const figureGeometry = (kind?: FigureKind) => extruded(figurePath(kind));

/** Échelle d'une figure par rapport à un pion. */
export const figureScale = (kind?: FigureKind) =>
  kind === "abbe" ? ABBOT_SCALE : kind === "grand" ? BIG_SCALE : kind === "batisseur" ? 1.08 : kind === "cochon" ? 0.72 : 1;
