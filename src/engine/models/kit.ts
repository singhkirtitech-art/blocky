// Hand-modelling kit. A model is built from many shaped parts (bevelled boxes, lathed profiles, extruded outlines,
// tubes), then every part that shares a material is merged into one mesh, so a detailed house or cake still draws in a
// handful of calls. Textured materials get world-scale UVs (each face projected on the plane it faces most), so wood
// grain, stone courses and roof tiles keep one real size across every part of a model.
// Everything here is deterministic: no Math.random, no time; give a seed for variation.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type V3 = [number, number, number];
/** where a part goes: position, rotation in degrees (applied X, then Y, then Z), scale */
export type Xf = { pos?: V3; rot?: V3; scale?: number | V3 };

const D2R = Math.PI / 180;
export const matrixOf = (x?: Xf | THREE.Matrix4) => {
  if (x instanceof THREE.Matrix4) return x;
  const m = new THREE.Matrix4();
  if (!x) return m;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...((x.rot ?? [0, 0, 0]).map((d) => d * D2R) as V3), "XYZ"));
  const s = x.scale === undefined ? new THREE.Vector3(1, 1, 1) : typeof x.scale === "number" ? new THREE.Vector3(x.scale, x.scale, x.scale) : new THREE.Vector3(...x.scale);
  return m.compose(new THREE.Vector3(...(x.pos ?? [0, 0, 0])), q, s);
};

/** world-scale UVs: each triangle is projected on the axis plane its normal faces most; uv = coordinate / scale (studs per texture tile) */
export const boxProjectUv = (g: THREE.BufferGeometry, scale = 1) => {
  const p = g.getAttribute("position"), n = p.count, uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    nn.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c;
      let u: number, w: number;
      if (ay >= ax && ay >= az) { u = v.x; w = v.z; }                    // floors, roofs seen from above: x, z
      else if (ax >= az) { u = nn.x > 0 ? -v.z : v.z; w = v.y; }        // walls facing x: along z, up y
      else { u = nn.z > 0 ? v.x : -v.x; w = v.y; }                       // walls facing z: along x, up y
      uv[(i + k) * 2] = u / scale; uv[(i + k) * 2 + 1] = w / scale;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
};

/** material options read by the kit: userData.uvScale = studs per texture tile (world UVs); absent = keep the part's own UVs */
export const withUvScale = <M extends THREE.Material>(m: M, studsPerTile: number) => { m.userData.uvScale = studsPerTile; return m; };

/** a plain profile as [radius, y] pairs, bottom to top, for lathe parts */
export type Profile = [number, number][];

export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private extra: THREE.Object3D[] = [];
  castShadow = true;
  receiveShadow = true;

  /** add any geometry with a material at a transform */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, x?: Xf | THREE.Matrix4) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    g.applyMatrix4(matrixOf(x));
    const s = mat.userData.uvScale as number | undefined;
    if (s) boxProjectUv(g, s);
    else if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
    g.morphAttributes = {};
    (this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)!).push(g);
    return this;
  }
  /** box w x h x d centred at the transform; r > 0 rounds every edge (bevel radius in studs) */
  box(size: V3, mat: THREE.Material, x?: Xf, r = 0) {
    const [w, h, d] = size, rr = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    return this.add(rr > 0 ? new RoundedBoxGeometry(w, h, d, 2, rr) : new THREE.BoxGeometry(w, h, d), mat, x);
  }
  /** cylinder (or truncated cone) of height h centred at the transform */
  cyl(rTop: number, rBottom: number, h: number, mat: THREE.Material, x?: Xf, seg = 24, open = false) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open), mat, x);
  }
  sphere(r: number, mat: THREE.Material, x?: Xf, seg = 20, rings = 14) { return this.add(new THREE.SphereGeometry(r, seg, rings), mat, x); }
  /** solid of revolution around +Y from a [radius, y] profile (bottom to top); the transform places its y = 0 */
  lathe(profile: Profile, mat: THREE.Material, x?: Xf, seg = 32) {
    return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg), mat, x);
  }
  /** an outline drawn in the XY plane, pushed `depth` along +Z (front face at z = depth); bevel rounds its edges */
  extrude(shape: THREE.Shape | THREE.Shape[], depth: number, mat: THREE.Material, x?: Xf, bevel = 0, curveSegments = 12) {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments });
    return this.add(g, mat, x);
  }
  /** a tube of radius r through the points (smooth curve) */
  tube(points: V3[], r: number, mat: THREE.Material, x?: Xf, seg = 32, radial = 8) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve, seg, r, radial, false), mat, x);
  }
  /** an object that should stay separate (a light, an instanced mesh, something animated) */
  keep(o: THREE.Object3D) { this.extra.push(o); return this; }
  /** merge each material's parts into one mesh */
  build(name = "model") {
    const g = new THREE.Group(); g.name = name;
    for (const [mat, geos] of this.parts) {
      const merged = mergeGeometries(geos, false);
      if (!merged) throw new Error(`model ${name}: could not merge parts`);
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = this.castShadow && !(mat as THREE.MeshStandardMaterial).transparent; m.receiveShadow = this.receiveShadow;
      g.add(m);
    }
    for (const o of this.extra) g.add(o);
    return g;
  }
}

// ---------------------------------------------------------------- outline helpers (for extrude)
/** rectangle with rounded corners, centred */
export const roundRect = (w: number, h: number, r: number) => {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2, rr = Math.min(r, w / 2, h / 2);
  s.moveTo(x + rr, y); s.lineTo(x + w - rr, y); s.quadraticCurveTo(x + w, y, x + w, y + rr);
  s.lineTo(x + w, y + h - rr); s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  s.lineTo(x + rr, y + h); s.quadraticCurveTo(x, y + h, x, y + h - rr);
  s.lineTo(x, y + rr); s.quadraticCurveTo(x, y, x + rr, y);
  return s;
};
/** round-headed arch outline: width w, total height h, bottom at y = 0 */
export const arch = (w: number, h: number) => {
  const s = new THREE.Shape(), r = w / 2;
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0);
  return s;
};
/** a frame: outer outline minus an inner hole (both centred rectangles) */
export const frameShape = (w: number, h: number, t: number, r = 0) => {
  const s = r > 0 ? roundRect(w, h, r) : roundRect(w, h, 0);
  const hole = roundRect(w - 2 * t, h - 2 * t, Math.max(0, r - t));
  s.holes.push(hole as unknown as THREE.Path);
  return s;
};
