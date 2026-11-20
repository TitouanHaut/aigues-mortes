/** Le pion en volume : le même dessin que partout ailleurs (Meeple.tsx), extrudé. */
import * as THREE from "three";
import { SVGLoader } from "three/examples/jsm/loaders/SVGLoader.js";
import { MEEPLE_PATH } from "../Meeple";

let geometry: THREE.BufferGeometry | null = null;

/**
 * Géométrie partagée par tous les pions : debout, 1 unité de haut, base posée en y = 0,
 * centrée en x et z, face tournée vers +z.
 */
export function meepleGeometry(): THREE.BufferGeometry {
  if (geometry) return geometry;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${MEEPLE_PATH}"/></svg>`;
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
  geometry = g;
  return g;
}
