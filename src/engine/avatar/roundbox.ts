// Body parts with softly rounded edges. Real Roblox R6 parts are chamfered boxes with smooth shading across the
// chamfer (measured on an exported avatar: 0.065 studs); at video size that reads as "smooth", a hard box reads as
// "blocky". This box keeps BoxGeometry's six material groups (+x, -x, +y, -y, +z front, -z back) and its UV layout,
// so every clothing texture lands exactly where it did on the flat box, only the edges curve away.
import * as THREE from "three";

export const BODY_ROUND = 0.12; // studs; the user asked for "a little bit smoother", about twice Roblox's chamfer

// For each face: outward normal, the direction u grows in, the direction v grows in (as three.js BoxGeometry lays them).
const FACES: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [
  [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)],
  [new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)],
  [new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)],
  [new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)],
  [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)],
  [new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)],
];
const comp = (v: THREE.Vector3, size: THREE.Vector3) => Math.abs(v.x) * size.x + Math.abs(v.y) * size.y + Math.abs(v.z) * size.z;

/** UV of a point on a face: face index, then the point's offsets along the face's u and v directions (centred). */
export type FaceUv = (face: number, U: number, V: number, halfU: number, halfV: number) => [number, number];
const boxUv: FaceUv = (_f, U, V, hu, hv) => [(U + hu) / (2 * hu), (V + hv) / (2 * hv)];

const cache = new Map<string, THREE.BufferGeometry>();
/** a w x h x d box centred on the origin with edges rounded to radius r (steps segments per quarter circle) */
export const roundedBox = (w: number, h: number, d: number, r = BODY_ROUND, steps = 3, uvFn: FaceUv = boxUv, cacheKey?: string) => {
  const key = cacheKey ?? `${w},${h},${d},${r},${steps}`;
  const hit = uvFn === boxUv || cacheKey ? cache.get(key) : undefined;
  if (hit) return hit;
  const size = new THREE.Vector3(w, h, d), half = size.clone().multiplyScalar(0.5);
  const rr = Math.min(r, half.x - 1e-3, half.y - 1e-3, half.z - 1e-3);
  const inner = half.clone().subScalar(rr);
  // grid coordinates along one face axis: dense near both edges (the curve), one wide span across the flat middle
  const ticks = (hl: number) => {
    const t: number[] = [];
    for (let k = 0; k <= steps; k++) t.push(-hl + rr * (1 - Math.cos((k / steps) * (Math.PI / 2))));
    for (let k = steps; k >= 0; k--) t.push(hl - rr * (1 - Math.cos((k / steps) * (Math.PI / 2))));
    return t;
  };
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const g = new THREE.BufferGeometry();
  const p = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  FACES.forEach(([N, A, B], f) => {
    const hu = comp(A, half), hv = comp(B, half), hn = comp(N, half);
    const tu = ticks(hu), tv = ticks(hv), base = pos.length / 3, cols = tu.length;
    for (const V of tv) for (const U of tu) {
      p.copy(N).multiplyScalar(hn).addScaledVector(A, U).addScaledVector(B, V); // the point on the flat box face
      c.set(THREE.MathUtils.clamp(p.x, -inner.x, inner.x), THREE.MathUtils.clamp(p.y, -inner.y, inner.y), THREE.MathUtils.clamp(p.z, -inner.z, inner.z));
      n.subVectors(p, c);
      if (n.lengthSq() < 1e-12) n.copy(N); else n.normalize();
      p.copy(c).addScaledVector(n, rr); // pulled onto the rounded surface
      pos.push(p.x, p.y, p.z); nrm.push(n.x, n.y, n.z);
      uv.push(...uvFn(f, U, V, hu, hv));
    }
    const start = idx.length;
    for (let j = 0; j < tv.length - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = base + j * cols + i, b = a + 1, cc = a + cols + 1, dd = a + cols;
      idx.push(a, b, cc, a, cc, dd);
    }
    g.addGroup(start, idx.length - start, f);
  });
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (uvFn === boxUv || cacheKey) cache.set(key, g);
  return g;
};

/**
 * Rebuild an imported box-shaped body part (a Roblox R6 limb or torso from an OBJ) as a rounded box that shows the
 * same texture: each face's UVs are read off the original flat face (an affine map) and laid onto the new face.
 * Returns null when the part is not a plain box.
 */
let importedCount = 0;
export const roundImportedBox = (src: THREE.BufferGeometry, r = BODY_ROUND, steps = 3) => {
  src.computeBoundingBox();
  const bb = src.boundingBox!, size = bb.getSize(new THREE.Vector3()), centre = bb.getCenter(new THREE.Vector3());
  const P = src.getAttribute("position"), T = src.getAttribute("uv"), Nn = src.getAttribute("normal");
  if (!T || !Nn) return null;
  const half = size.clone().multiplyScalar(0.5);
  const maps: ((U: number, V: number) => [number, number])[] = [];
  for (const [N, A, B] of FACES) {
    // the flat face: triangles whose three vertex normals all point along N
    const pts: { a: number; b: number; u: number; v: number }[] = [];
    for (let t = 0; t + 2 < P.count; t += 3) {
      let ok = true;
      for (let k = 0; k < 3; k++) if (Nn.getX(t + k) * N.x + Nn.getY(t + k) * N.y + Nn.getZ(t + k) * N.z < 0.99) ok = false;
      if (!ok) continue;
      for (let k = 0; k < 3; k++) {
        const q = new THREE.Vector3(P.getX(t + k), P.getY(t + k), P.getZ(t + k)).sub(centre);
        pts.push({ a: q.dot(A), b: q.dot(B), u: T.getX(t + k), v: T.getY(t + k) });
      }
    }
    if (pts.length < 3) return null;
    // least-squares affine fit uv = [a b 1] * M (exact for a rectangle mapped to a rectangle)
    const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Ru = [0, 0, 0], Rv = [0, 0, 0];
    for (const q of pts) { const x = [q.a, q.b, 1]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) S[i][j] += x[i] * x[j]; Ru[i] += x[i] * q.u; Rv[i] += x[i] * q.v; } }
    const m = new THREE.Matrix3().set(S[0][0], S[0][1], S[0][2], S[1][0], S[1][1], S[1][2], S[2][0], S[2][1], S[2][2]);
    if (Math.abs(m.determinant()) < 1e-9) return null;
    m.invert();
    const cu = new THREE.Vector3(...Ru).applyMatrix3(m), cv = new THREE.Vector3(...Rv).applyMatrix3(m);
    maps.push((U, V) => [cu.x * U + cu.y * V + cu.z, cv.x * U + cv.y * V + cv.z]);
  }
  const g = roundedBox(size.x, size.y, size.z, r, steps, (f, U, V) => maps[f](U, V), `imported:${importedCount++}`);
  g.clearGroups(); // one material for the whole part
  return g.translate(centre.x, centre.y, centre.z);
};
