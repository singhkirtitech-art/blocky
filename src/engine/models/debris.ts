// Broken blocks: angular pieces with flat fracture faces (convex hulls of a box with its corners knocked off), for
// avalanche debris (compacted snow) and for rock (the mountain's cliffs). Shared by the "avalanche" effect and the
// snowy town's buried street, so the deposit's toe is strewn with the same blocks in both (a cut between them matches).
import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { rng } from "../core/rng";

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** a unit block (about -0.5..0.5 on each axis) broken off something: corners and edges cut away at random into flat
 *  facets, faces slightly out of true. `chip` 0..1: how much is knocked off. Flat normals (non-indexed). */
export const brokenBlock = (seed: number, chip = 0.55): THREE.BufferGeometry => {
  const r = rng(seed), pts: THREE.Vector3[] = [], j = (a: number) => (r() - 0.5) * a;
  for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
    const c = new THREE.Vector3(sx + j(0.16), sy + j(0.16), sz + j(0.16));
    if (r() < chip) {
      // cut the corner: three points back along its edges (a fracture facet)
      const a = 0.12 + r() * 0.3, b = 0.12 + r() * 0.3, d = 0.12 + r() * 0.3;
      pts.push(new THREE.Vector3(c.x - Math.sign(sx) * a, c.y, c.z), new THREE.Vector3(c.x, c.y - Math.sign(sy) * b, c.z), new THREE.Vector3(c.x, c.y, c.z - Math.sign(sz) * d));
      if (r() < 0.4) pts.push(new THREE.Vector3(c.x - Math.sign(sx) * a * 0.4, c.y - Math.sign(sy) * b * 0.4, c.z - Math.sign(sz) * d * 0.4).multiplyScalar(1 - 0.05 * r()));
    } else pts.push(c);
  }
  // a few points on the faces, a little proud or sunk: the faces break into several planes
  for (let i = 0; i < 6; i++) {
    const ax = Math.floor(r() * 3), s = r() < 0.5 ? -0.5 : 0.5, p = new THREE.Vector3(j(0.7), j(0.7), j(0.7));
    p.setComponent(ax, s * (1 + j(0.12)));
    pts.push(p);
  }
  const g = new ConvexGeometry(pts);
  g.computeBoundingBox();
  const bb = g.boundingBox!, size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
  g.translate(-mid.x, -mid.y, -mid.z); g.scale(1 / size.x, 1 / size.y, 1 / size.z);
  g.computeVertexNormals();   // non-indexed: one normal per facet
  return g;
};

const VARIANTS = new Map<string, THREE.BufferGeometry[]>();
/** n broken-block variants (cached) */
export const blockVariants = (n = 10, seed = 7300, chip = 0.55) => {
  const key = `${n} ${seed} ${chip}`;
  let v = VARIANTS.get(key);
  if (!v) VARIANTS.set(key, (v = Array.from({ length: n }, (_, i) => brokenBlock(seed + i * 17, chip))));
  return v;
};

/** a block of avalanche debris resting at the toe: centre x, z (dd = how far behind the toe's front), size w x h x d,
 *  yaw and tilts (degrees, XYZ order: tilt x, yaw, tilt z), variant v, and how much of its height is sunk in the snow */
export type DebrisBlock = { x: number; z: number; dd: number; w: number; h: number; d: number; tx: number; yaw: number; tz: number; v: number; sink: number };
export const DEBRIS_VARIANTS = 10;
/** the debris strewn along an avalanche toe (toeZ(x) = the front's z): mostly near the front and in the middle, of all
 *  sizes (many small, a few big ones out at the front), tilted, half sunk. Callers drop those that land in a house. */
export const toeDebris = (toeZ: (x: number) => number, seed: number, count = 150): DebrisBlock[] => {
  const r = rng(seed), out: DebrisBlock[] = [];
  for (let n = 0; n < count; n++) {
    const central = r() < 0.5, x = (r() - 0.5) * 2 * (central ? 11 : 58), dd = -1.1 + 8.5 * Math.pow(r(), 1.7);
    const s = (0.3 + 2.4 * Math.pow(r(), 2.6)) * (1 - 0.45 * smooth(2.5, 8, dd));
    const flat = 0.45 + 0.4 * r();
    out.push({ x, dd, z: toeZ(x) - dd, w: s * (0.8 + 0.6 * r()), h: s * flat, d: s * (0.75 + 0.55 * r()), tx: (r() - 0.5) * 44, yaw: r() * 360, tz: (r() - 0.5) * 44,
      v: Math.floor(r() * DEBRIS_VARIANTS), sink: 0.22 + 0.3 * r() });
  }
  return out;
};
