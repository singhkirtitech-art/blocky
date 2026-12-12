// "Don't Answer The Midnight Knock": the chapel hill at the +z end of the street and the snowy mountain at its -z end.
// Called from the street wrapper in sets/index.ts (setParams.hill / setParams.mountain).
//
// GEOGRAPHY (world studs, y up; the street runs along z, houses from z = 30 to z = -150, facades at x = +-10)
//   Hill: the ground starts to rise at z ~ 38 and reaches a flat plateau at y = 24 at z = 90. The plateau is EXACTLY
//     flat (y = 24.0) for |x| <= 26, 90 <= z <= 150; it tilts up gently behind z = 150 into a wooded ridge, and the land
//     rises into wooded slopes either side (|x| > 30). hillHeight(x, z) is the snow surface everywhere (path included).
//   Path: from (0, 0, 41.5) between two gateposts, zigzagging up the front of the hill (hairpins at (-15, 9.2, 60) and
//     (14, 21, 78)), through the lychgate at (9.3, 23.7, 88.5), then curving across the plateau to the foot of the
//     chapel steps at (0, 24, 109.4). No steeper than ~21 degrees. chapelPath() returns it sampled every 0.5 studs as [x, y, z] (y = the snow surface).
//   Chapel: model "chapel" at (0, 24, 125) turned to face -z; its door threshold is at (0, 25.15, 112.9), the top of its
//     steps (0, 25.15, 112.4), the foot of its steps (0, 24, 109.4).
//   Mountain: its foot at z = -185 (x ~ 0), summit (0, 150, -340), about 500 wide with lower shoulders either side and
//     higher peaks behind; valley walls rising beyond |x| ~ 90 along the town, wooded, as are the mountain's lower
//     slopes either side of a bare chute (|x| < ~70) down the middle of the face. Up the face at x = 0: the apron rises to
//     y = 34 at z ~ -232 (its top wandering +-5 along x), a cliff band of broken rock (buttresses of faceted blocks of
//     uneven height, some in two tiers, darker and lighter rock, snow on their ledges, on ledge lines slanting across
//     them and plastered on a few faces; eight snow couloirs of different widths leaving its top at x ~ -76, -53, -34,
//     -16, 10, 29, 47, 64, slanting and dog-legged, four pinching out in the rock, the others pouring snow cones over
//     the apron) to its top at y = 58 +- 3.5 (z ~ -239), then a 35-degree
//     snowfield to y ~ 76 at z ~ -265 and the upper face, ribbed with rock, to the summit. The snow slab lies on that
//     snowfield, |x| < 46, 1-5 thick (thinning out behind into the snowfield), its crest curling over into a scalloped,
//     fluted cornice lip that overhangs the cliff by up to ~4 (z ~ -236, y ~ 63) with icicles under it; the cornice runs
//     on, dwindling, along the cliff top to |x| ~ 64. Its crack runs across it at z ~ -250 (y ~ 70 on top).
//     mountainHeight(x, z) is its surface (and the valley walls'). Everything on the mountain is drawn with its own,
//     thinner haze (param haze) so it stays visible above the roofs at night; the effect "avalanche" breaks the slab.
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import type { Vfx } from "../vfx";
import { boxProjectUv, Kit, type V3 } from "../models/kit";
import { glow, paint, snow } from "../models/mats";
import { makeCanvas, toTexture } from "../tex/textures";
import { chapelDressed, chapelModel, dryStoneWall, haloMat, lychgateModel, pineModel, rockModel, snowPillow, type ChapelParams } from "../models/chapel";
import { putLampPost } from "../models/buildings";
import { blockVariants } from "../models/debris";
import { LATE_GLSL, LATE_LAYER, LATE_UNIFORMS } from "../post/pipeline";

// ---------------------------------------------------------------- noise (2D value noise, ridged, fbm)
const hash2 = (ix: number, iz: number, s: number) => {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(s, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export const vn2 = (x: number, z: number, s: number) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
};
export const fbm2 = (x: number, z: number, s: number, oct = 4) => { let t = 0, a = 1, n = 0; for (let o = 0; o < oct; o++) { t += a * vn2(x, z, s + o * 13); n += a; a *= 0.5; x *= 2.03; z *= 2.03; } return t / n; };
export const ridge2 = (x: number, z: number, s: number, oct = 4) => {
  let t = 0, a = 1, n = 0, w = 1;
  for (let o = 0; o < oct; o++) { const r = 1 - Math.abs(2 * vn2(x, z, s + o * 7) - 1), q = r * r * w; t += a * q; n += a; w = Math.min(1, q * 1.6); a *= 0.5; x *= 2.1; z *= 2.1; }
  return t / n;
};
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** smooth maximum: blends two heights over a band k wide instead of a crease */
const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + (h * h * k) / 4; };
/** smooth maximum with the valley walls (or any surface that is 0 where it is absent): the blend narrows to nothing as
 *  either height goes to 0, so the flat valley floor stays exactly flat */
const smaxV = (h: number, v: number, k: number) => (v <= 0 || h <= 0 ? Math.max(h, v) : smax(h, v, Math.min(k, 0.01 + 1.5 * Math.min(h, v))));

// ---------------------------------------------------------------- the valley walls (shared by the hill and the mountain)
/** the wooded slopes rising either side of the town, beyond |x| ~ 90 (0 in the valley floor) */
export const valleyHeight = (x: number, z: number) => {
  const ax = Math.abs(x), edge = 88 + 14 * Math.sin(z * 0.012 + (x > 0 ? 1.7 : 4.1)) + 8 * Math.sin(z * 0.031 + (x > 0 ? 0.3 : 2.2));
  const d = Math.max(0, ax - edge);
  if (d <= 0) return 0;
  return d * 0.36 * (1 + 0.5 * smooth(0, 120, d)) + 6 * smooth(0, 30, d) * (fbm2(x * 0.02, z * 0.02, 5, 3) - 0.3) * 2;
};

// ---------------------------------------------------------------- the hill
export const HILL = {
  plateau: 24, crestZ: 90,
  chapel: [0, 24, 125] as V3,
  door: [0, 25.15, 112.9] as V3, step: [0, 25.15, 112.4] as V3, stepFoot: [0, 24, 109.4] as V3,
  start: [0, 0, 42] as V3, lychgate: [9.3, 0, 88.5] as V3,
  pathHalfWidth: 2.4,
};
/** the hill before the path is cut into it */
const hillNatural = (x: number, z: number) => {
  if (z < 36) return valleyHeight(x, z);
  const ax = Math.abs(x);
  const z0 = 38 + 5 * (0.5 + 0.5 * Math.sin(x * 0.05 + 1.3)) * smooth(30, 70, ax);
  const t = Math.min(1, Math.max(0, (z - z0) / (90 - z0))), f = t * t * (3 - 2 * t);
  const top = 24 + 16 * smooth(30, 120, ax) + 0.3 * Math.max(0, ax - 110);
  let h = f * top + 26 * smooth(150, 330, z) * (0.6 + 0.4 * smooth(20, 80, ax));
  // rough ground everywhere but the flat plateau
  const flat = (1 - smooth(24, 34, ax)) * smooth(86, 92, z) * (1 - smooth(150, 170, z));
  h += (1 - flat) * Math.min(1, f * 2 + smooth(100, 200, z)) * ((fbm2(x * 0.045, z * 0.045, 11, 4) - 0.5) * 5 + (ridge2(x * 0.02, z * 0.02, 12, 3) - 0.4) * 6 * smooth(40, 120, ax + (z - 90) * 0.5));
  return smaxV(h, valleyHeight(x, z), 8);
};

// the path: a centripetal Catmull-Rom through these (x, z) points, its height the natural ground along it, smoothed
const PATH_PTS: [number, number][] = [[0, 41.5], [-5, 46.5], [-12, 53], [-15, 60], [-11, 65.5], [-2, 69.5], [8, 73], [14, 77.5], [13, 82.5], [9.6, 86.5], [9, 90], [7.2, 96], [2.5, 102], [0, 106], [0, 109.4]];
type PathS = { x: number; z: number; y: number; s: number };
let PATH: PathS[] | null = null;
let GRID: Map<number, number[]> | null = null;
const CELL = 4;
const cellKey = (ix: number, iz: number) => ix * 100003 + iz;
const pathSamples = (): PathS[] => {
  if (PATH) return PATH;
  const curve = new THREE.CatmullRomCurve3(PATH_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal");
  const L = curve.getLength(), n = Math.ceil(L / 0.25), raw: PathS[] = [];
  for (let i = 0; i <= n; i++) { const q = curve.getPointAt(i / n); raw.push({ x: q.x, z: q.z, y: hillNatural(q.x, q.z), s: (i / n) * L }); }
  // smooth the height along the path (a +-6 stud window, twice), pin the ends, never let it go down
  for (let pass = 0; pass < 2; pass++) {
    const src = raw.map((q) => q.y), w = 24;
    for (let i = 0; i < raw.length; i++) { let t = 0, c = 0; for (let j = Math.max(0, i - w); j <= Math.min(raw.length - 1, i + w); j++) { t += src[j]; c++; } raw[i].y = t / c; }
  }
  let m = 0;
  for (const q of raw) {
    if (q.z >= 89) q.y = 24;
    m = Math.max(m, q.y); q.y = m;
  }
  // no steeper than about 21 degrees: cap the climb going up, then make sure it still reaches the plateau
  const G = 0.38;
  raw[0].y = 0;
  for (let i = 1; i < raw.length; i++) raw[i].y = Math.min(raw[i].y, raw[i - 1].y + G * (raw[i].s - raw[i - 1].s));
  for (let i = raw.length - 2; i >= 0; i--) if (raw[i + 1].z >= 89 || raw[i].y < raw[i + 1].y - G * (raw[i + 1].s - raw[i].s)) raw[i].y = Math.max(raw[i].y, raw[i + 1].y - G * (raw[i + 1].s - raw[i].s));
  for (const q of raw) if (q.z >= 89) q.y = 24;
  PATH = raw;
  GRID = new Map();
  raw.forEach((q, i) => { const k = cellKey(Math.floor(q.x / CELL), Math.floor(q.z / CELL)); (GRID!.get(k) ?? GRID!.set(k, []).get(k)!).push(i); });
  return raw;
};
/** nearest point of the path to (x, z): its index, distance and height */
const nearestPath = (x: number, z: number) => {
  const P = pathSamples(), ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
  let best = -1, bd = Infinity;
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const l = GRID!.get(cellKey(ix + a, iz + b)); if (!l) continue;
    for (const i of l) { const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } }
  }
  return best < 0 ? null : { i: best, d: Math.sqrt(bd), y: P[best].y };
};
/** THE SNOW SURFACE of the hill (and of the valley walls beside the town): use it to stand characters and footprints.
 *  y = 0 on the street (z < 36, |x| < ~88). Exactly 24 on the plateau (|x| <= 26, 90 <= z <= 150). */
export const hillHeight = (x: number, z: number) => {
  const h = hillNatural(x, z);
  if (z < 36) return h;
  const n = nearestPath(x, z);
  if (!n) return h;
  const hw = HILL.pathHalfWidth, w = 1 - smooth(hw + 0.4, hw + 4.8, n.d);
  const berm = 0.32 * Math.exp(-(((n.d - hw - 0.9) / 0.55) ** 2)) * smooth(43, 46, z) * (1 - smooth(84, 89, z));
  return h + (n.y - h) * w + berm;
};
/** the path from the street (0, 0, 42) to the foot of the chapel steps, every 0.5 studs: [x, y, z] on the snow */
export const chapelPath = (): V3[] => pathSamples().filter((_, i) => i % 2 === 0).map((q) => [q.x, q.y, q.z]);

export type ChapelHillParams = {
  /** the chapel (true, or its params: glow, lantern, bell) */ chapel?: boolean | ChapelParams;
  /** density of the pines (0 = none, 1 = default) */ trees?: number;
  /** the lamps on the path, the lychgate and the chapel door: lit (default) or dark */ lamps?: "lit" | "dark";
  /** real warm point lights at the chapel door and the lychgate (default true) */ lights?: boolean;
};

// trodden snow: compacted, blue-grey, scuffed, with soft edges fading into the fresh snow
const pathMat = () => {
  const W = 128, H = 512, { canvas, ctx } = makeCanvas(W, H), r = rng(301);
  ctx.fillStyle = "#c3ccd9"; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 420; i++) { // scuffs and old prints, darker along the middle where most feet go
    const x = W / 2 + (r() - 0.5) * W * 0.72 * (0.4 + r() * 0.6), y = r() * H, rx = 3 + r() * 6, ry = 6 + r() * 9;
    ctx.fillStyle = `rgba(${120 + r() * 40},${130 + r() * 40},${150 + r() * 40},${0.12 + r() * 0.2})`;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, (r() - 0.5) * 0.5, 0, Math.PI * 2); ctx.fill();
    if (y < 14 || y > H - 14) { ctx.beginPath(); ctx.ellipse(x, y + (y < 14 ? H : -H), rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  for (let i = 0; i < 160; i++) { const x = r() * W, y = r() * H; ctx.fillStyle = `rgba(240,245,252,${0.15 + r() * 0.25})`; ctx.fillRect(x, y, 2 + r() * 5, 2 + r() * 4); }
  // fade the edges to nothing
  const img = ctx.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.abs(x / (W - 1) * 2 - 1), a = 1 - smooth(0.62, 1.0, u + 0.08 * Math.sin(y * 0.09)); img.data[(y * W + x) * 4 + 3] = Math.round(a * 255); }
  ctx.putImageData(img, 0, 0);
  const t = toTexture(canvas, [1, 1]);
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.emissive = new THREE.Color("#141a26"); m.emissiveIntensity = 1;
  return m;
};

/** a mesh draped on the hill: a grid of [x0, x1] x [z0, z1] following hillHeight (plus `lift`) */
const draped = (x0: number, x1: number, z0: number, z1: number, n: number, lift: number) => {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, n, n); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setY(i, hillHeight(p.getX(i), p.getZ(i)) + lift);
  g.computeVertexNormals();
  return g;
};
/** a soft pool of lamplight on the snow (additive) */
const poolMat = (color: string, k: number) => {
  const S = 128, { canvas, ctx } = makeCanvas(S), g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,255,255,0.5)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), color: new THREE.Color(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
};
const halo = (pos: V3, size: number, k: number) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: (haloMat() as THREE.MeshBasicMaterial).map, color: new THREE.Color("#ffbe70").multiplyScalar(k), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  s.position.set(...pos); s.scale.setScalar(size);
  return s;
};

/** instance a built model at many matrices (one InstancedMesh per mesh of the model) */
export const instanceModel = (scene: THREE.Scene, obj: THREE.Object3D, mats: THREE.Matrix4[], o: { shadow?: boolean; material?: (m: THREE.Material) => THREE.Material } = {}) => {
  if (!mats.length) return;
  obj.updateMatrixWorld(true);
  obj.traverse((c) => {
    const mesh = c as THREE.Mesh; if (!mesh.isMesh) return;
    const mat = o.material ? o.material(mesh.material as THREE.Material) : (mesh.material as THREE.Material);
    const im = new THREE.InstancedMesh(mesh.geometry, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(mesh.matrixWorld)));
    im.castShadow = o.shadow ?? false; im.receiveShadow = true; im.computeBoundingSphere();
    scene.add(im);
  });
};

let PINES: { near: THREE.Object3D[]; far: THREE.Object3D[] } | null = null;
export const pineVariants = () => (PINES ??= {
  near: [0, 1, 2, 3].map((i) => pineModel({ height: 16, spread: 0.3 + i * 0.02, snow: 1 }, 700 + i).object),
  far: [0, 1, 2].map((i) => pineModel({ height: 16, spread: 0.3 + i * 0.025, snow: 1, lod: "far" }, 720 + i).object),
});

export const buildChapelHill = (scene: THREE.Scene, pIn: ChapelHillParams | true, seed: number): Vfx[] => {
  const p: ChapelHillParams = pIn === true ? {} : pIn, lit = (p.lamps ?? "lit") === "lit", fx: Vfx[] = [];
  // ---- the ground: a non-uniform grid, fine where people walk
  const axis = (pts: [number, number, number][]) => { const out: number[] = []; for (const [a, b, st] of pts) for (let v = a; v < b - 1e-6; v += st) out.push(v); out.push(pts[pts.length - 1][1]); return out; };
  const xs = axis([[-320, -100, 8], [-100, -40, 2.5], [-40, 40, 1], [40, 100, 2.5], [100, 320, 8]]);
  const zs = axis([[34, 170, 1], [170, 250, 3], [250, 420, 8]]);
  const pos = new Float32Array(xs.length * zs.length * 3);
  zs.forEach((z, j) => xs.forEach((x, i) => { const k = (j * xs.length + i) * 3; pos[k] = x; pos[k + 1] = hillHeight(x, z) - (z < 36 ? 0.05 : 0); pos[k + 2] = z; }));
  const idx: number[] = [];
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) { const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1; idx.push(a, c, b, b, c, d); }
  let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nrm = g.getAttribute("normal");
  g = g.toNonIndexed(); boxProjectUv(g, (snow().userData.uvScale as number) ?? 12);
  // keep the smooth normals (toNonIndexed copies them)
  void nrm;
  const ground = new THREE.Mesh(g, snow()); ground.receiveShadow = true; ground.name = "hillGround";
  scene.add(ground);

  // ---- the path: a ribbon of trodden snow following the ground
  const P = pathSamples(), hw = HILL.pathHalfWidth + 0.5, rp: number[] = [], ruv: number[] = [], ri: number[] = [];
  const step = 2;
  for (let i = 0, n = 0; i < P.length; i += step, n++) {
    const a = P[Math.max(0, i - step)], b = P[Math.min(P.length - 1, i + step)], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
    for (let s = 0; s <= 6; s++) { const u = s / 6, o = (u * 2 - 1) * hw, x = P[i].x + nx * o, z = P[i].z + nz * o; rp.push(x, hillHeight(x, z) + 0.05, z); ruv.push(u, P[i].s / 9); }
    if (n > 0) for (let s = 0; s < 6; s++) { const a0 = (n - 1) * 7 + s, b0 = a0 + 1, c0 = n * 7 + s, d0 = c0 + 1; ri.push(a0, b0, c0, b0, d0, c0); }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3)); pg.setAttribute("uv", new THREE.Float32BufferAttribute(ruv, 2)); pg.setIndex(ri); pg.computeVertexNormals();
  const pathMesh = new THREE.Mesh(pg, pathMat()); pathMesh.receiveShadow = true; pathMesh.renderOrder = 1;
  if (pathMesh.geometry.getAttribute("normal").getY(0) < 0) { pg.setIndex(ri.map((_, k) => ri[k - (k % 3) + [0, 2, 1][k % 3]])); pg.computeVertexNormals(); }
  scene.add(pathMesh);

  // ---- dry-stone walls along both sides of the climbing path, gateposts at its foot; the churchyard wall
  const k = new Kit();
  const gateS = P.findIndex((q) => q.z >= HILL.lychgate[2] - 2.6), off = HILL.pathHalfWidth + 1.25;
  for (const sd of [-1, 1]) {
    let run: V3[] = [];
    const flush = () => { if (run.length > 4) dryStoneWall(k, run, 1.7, 1.0, seed + run.length + sd * 31); run = []; };
    let last: V3 | null = null;
    for (let i = 12; i < gateS; i += 4) {
      const a = P[Math.max(0, i - 4)], b = P[Math.min(P.length - 1, i + 4)], tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1;
      const x = P[i].x - (tz / l) * off * sd, z = P[i].z + (tx / l) * off * sd;
      const nn = nearestPath(x, z);
      const ok = nn !== null && Math.abs(nn.d - off) < 0.35 && (!last || Math.hypot(x - last[0], z - last[2]) > 0.25);
      if (!ok) { flush(); last = null; continue; }
      const pt: V3 = [x, hillHeight(x, z), z]; run.push(pt); last = pt;
    }
    flush();
  }
  // gateposts at the foot of the path: square stone piers with caps and balls, snow on top
  const DR = chapelDressed(), DR2 = chapelDressed(true), S = snow();
  for (const sx of [-1, 1]) {
    const x = sx * (HILL.pathHalfWidth + 1.3), z = 43.2;
    k.box([1.3, 4.2, 1.3], DR2, { pos: [x, 1.9, z] }, 0.05);
    k.box([1.7, 0.4, 1.7], DR, { pos: [x, 4.1, z] }, 0.05);
    k.sphere(0.48, DR, { pos: [x, 4.75, z] }, 14, 10);
    k.add(snowPillow(1.6, 1.6, 0.22, 7 + sx), S, { pos: [x, 4.3, z] });
    k.sphere(0.36, S, { pos: [x, 5.03, z], scale: [1, 0.45, 1] }, 12, 8);
  }
  // the churchyard wall along the crest (either side of the lychgate) and round the plateau
  const LGX = HILL.lychgate[0], LGZ = HILL.lychgate[2];
  for (const sx of [-1, 1]) {
    const pts: V3[] = [], span = sx < 0 ? LGX + 27.5 : 27.5 - LGX;
    for (let t = 3.3; t <= span + 0.01; t += 1.5) { const x = LGX + sx * Math.min(t, span), z = LGZ + 7.5 * (Math.min(t, span) / span) ** 2; pts.push([x, hillHeight(x, z), z]); }
    for (let z = 98; z <= 152; z += 2) pts.push([sx * (27.5 + Math.sin(z * 0.08) * 0.4), hillHeight(sx * 27.5, z), z]);
    dryStoneWall(k, pts, 1.6, 0.95, seed + sx * 5 + 2);
  }
  dryStoneWall(k, Array.from({ length: 28 }, (_, i) => { const x = -27 + i * 2; return [x, hillHeight(x, 154), 154] as V3; }), 1.6, 0.95, seed + 9);
  // lamp posts: at the foot of the path and at two bends
  const lamps: V3[] = [[5.9, 0, 42.4], [-20.4, 0, 59.6], [19.0, 0, 78.2]];
  for (const l of lamps) { l[1] = hillHeight(l[0], l[2]); putLampPost(k, new THREE.Matrix4().makeTranslation(l[0], l[1] - 0.2, l[2]), { lit }); }
  scene.add(k.build("hill walls"));
  // glow round each lit lamp, and a pool of its light on the snow
  if (lit) for (const l of lamps) {
    scene.add(halo([l[0], l[1] + 7.9, l[2]], 2.4, 0.4));
    const pool = new THREE.Mesh(draped(l[0] - 7, l[0] + 7, l[2] - 7, l[2] + 7, 14, 0.08), poolMat("#ffb066", 0.35)); pool.renderOrder = 2; scene.add(pool);
  }

  // ---- the lychgate at the top of the path
  const lg = lychgateModel({ lantern: lit ? "lit" : "dark" }, seed + 21);
  {
    const gi = P.findIndex((q) => q.z >= LGZ), a = P[Math.max(0, gi - 8)], b = P[Math.min(P.length - 1, gi + 8)];
    lg.object.position.set(LGX, hillHeight(LGX, LGZ), LGZ); lg.object.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  }
  scene.add(lg.object); lg.object.updateMatrixWorld(true);
  const lgPos = new THREE.Vector3(...lg.anchors!.lantern).applyMatrix4(lg.object.matrixWorld).toArray() as V3;
  if (lit) {
    const pool = new THREE.Mesh(draped(lgPos[0] - 6, lgPos[0] + 6, lgPos[2] - 7, lgPos[2] + 4, 12, 0.08), poolMat("#ffb066", 0.3)); pool.renderOrder = 2; scene.add(pool);
    if (p.lights !== false) { const L = new THREE.PointLight("#ffb070", 14, 16, 1.6); L.position.set(...lgPos); scene.add(L); }
  }

  // ---- the chapel, facing down the street
  if (p.chapel !== false) {
    const cp: ChapelParams = typeof p.chapel === "object" ? p.chapel : {};
    const ch = chapelModel({ lantern: lit ? "lit" : "dark", ...cp }, seed + 31);
    ch.object.position.set(...HILL.chapel); ch.object.rotation.y = Math.PI;
    scene.add(ch.object);
    const la = ch.anchors!.lantern;
    if (la && lit) {
      const wp: V3 = [HILL.chapel[0] - la[0], HILL.chapel[1] + la[1], HILL.chapel[2] - la[2]];
      if (p.lights !== false) { const L = new THREE.PointLight("#ffb070", 26, 22, 1.5); L.position.set(wp[0], wp[1] - 0.3, wp[2] - 0.9); scene.add(L); }
      const pool = new THREE.Mesh(draped(wp[0] - 7, wp[0] + 7, wp[2] - 9, wp[2] + 3, 12, 0.08), poolMat("#ffb066", 0.28)); pool.renderOrder = 2; scene.add(pool);
    }
    // faint warm light from the side windows on the snow
    if ((cp.glow ?? 1) > 0) for (const sx of [-1, 1]) for (const z of [-7, 0, 7]) {
      const x = HILL.chapel[0] + sx * 10.5, zz = HILL.chapel[2] - z;
      const pool = new THREE.Mesh(draped(x - 3.5, x + 3.5, zz - 3, zz + 3, 6, 0.06), poolMat("#ffaa55", 0.16 * (cp.glow ?? 1))); pool.renderOrder = 2; scene.add(pool);
    }
  }

  // ---- pines: scattered with clumps, never on the path or the plateau's churchyard; near ones fully modelled
  const density = p.trees ?? 1;
  if (density > 0) {
    const V = pineVariants(), near: THREE.Matrix4[][] = V.near.map(() => []), far: THREE.Matrix4[][] = V.far.map(() => []);
    const r = rng(seed + 41), cell = 6.5;
    for (let gz = 40; gz < 410; gz += cell) for (let gx = -230; gx < 230; gx += cell) {
      const x = gx + r() * cell, z = gz + r() * cell, ax = Math.abs(x);
      const clump = fbm2(x * 0.03, z * 0.03, 77, 3);
      let d = 0.25 + 0.9 * smooth(0.42, 0.62, clump);
      if (z < 90) d *= ax < 20 ? 0.45 : 0.75;                // the front of the hill: clumps either side of the path
      if (z < 47) d = 0;                                       // the street end stays clear
      if (ax < 33 && z > 82 && z < 160) d = 0;                // the churchyard and its wall
      if (ax < 46 && z > 82 && z < 160) d *= 0.35;
      const pn = nearestPath(x, z); if (pn && pn.d < 8) d = 0;
      if (Math.hypot(x - LGX, z - LGZ) < 10) d = 0;
      if (ax < 16 && z > 46 && z < 92) d = 0;                // keep the chapel in view from the street, and the street from the plateau
      d *= density;
      if (r() > d * 0.85) continue;
      const h = hillHeight(x, z), sc = 0.62 + r() * 0.62, dist = Math.hypot(x, z - 95);
      const m = new THREE.Matrix4().makeRotationY(r() * Math.PI * 2).scale(new THREE.Vector3(sc, sc * (0.9 + r() * 0.25), sc)).setPosition(x, h - 0.3, z);
      const vi = Math.floor(r() * 4);
      if (dist < 75) near[vi].push(m); else far[vi % 3].push(m);
    }
    V.near.forEach((o, i) => instanceModel(scene, o, near[i], { shadow: true }));
    V.far.forEach((o, i) => instanceModel(scene, o, far[i]));
  }
  // rocks breaking through the snow on the hill's face and sides
  {
    const r = rng(seed + 51), rocks = [0, 1, 2].map((i) => rockModel({ size: 4, snow: 1, flat: 0.55 + i * 0.08 }, 800 + i).object), at: THREE.Matrix4[][] = [[], [], []];
    // outcrops: a big stone with a few smaller ones round it, half buried; more of them out on the flanks
    for (let c = 0, n = 0; c < 60 && n < 26; c++) {
      const cx = (r() - 0.5) * 160, cz = 46 + r() * 70;
      if (Math.abs(cx) < 18 && r() < 0.6) continue;
      for (let i = 0, m = 2 + Math.floor(r() * 4); i < m; i++) {
        const x = cx + (i ? (r() - 0.5) * 7 : 0), z = cz + (i ? (r() - 0.5) * 5 : 0), pn = nearestPath(x, z);
        if ((pn && pn.d < 6.5) || (Math.abs(x) < 33 && z > 84) || hillHeight(x, z) < 1.5) continue;
        const sc = i ? 0.3 + r() * 0.45 : 0.8 + r() * 0.9;
        at[(c + i) % 3].push(new THREE.Matrix4().makeRotationY(r() * 6.3).scale(new THREE.Vector3(sc, sc * (0.8 + r() * 0.3), sc)).setPosition(x, hillHeight(x, z) - 0.35 * sc, z));
        if (!i) n++;
      }
    }
    rocks.forEach((o, i) => instanceModel(scene, o, at[i], { shadow: true }));
  }
  void hash01; void glow; void paint;
  return fx;
};

// ---------------------------------------------------------------- the mountain
// Seen from the street it towers over the roofs: a horn-shaped massif with rock ribs and snowfields, a band of cliff
// low on its face, and on the bench above that cliff a heavy slab of snow whose lip overhangs the town. Peaks behind
// it and the valley walls beside the town give it scale; everything out there is drawn with a thinner haze of its own
// (so it reads at night through the street's fog) and a low mist in the valley bottom.

/** where things are on the mountain (world studs). u = how far in from the foot of the face: u = -185 - z. */
export const MOUNTAIN = {
  foot: -185, summit: [0, 150, -340] as V3,
  /** the face at x = 0: the apron rises to y = 34 at u ~ 47, a cliff band to 58 at u ~ 54 (z ~ -239; the top wanders
   *  58 +- 3.5 along x: cliffY); above it a 35-degree snowfield (the slab's bed) rises to ~76 at u ~ 80, then the
   *  upper face to the summit */
  apronTop: 34, cliffTop: 58, bedTop: 76,
  /** the snow slab: |x| < slabHalf on that snowfield, 1-5 thick; its cornice lip overhangs the cliff top by up to ~4
   *  (z ~ -236, y ~ 63), and it cracks across at u ~ 65 (z ~ -250, y ~ 70 on its top) */
  slabHalf: 46,
};
export const faceU = (z: number) => MOUNTAIN.foot - z;
/** u of the cliff top at x */
export const cliffU = (x: number) => cliffU0(x) + couloirBack(x);
/** the cliff top's u, not counting the couloirs (the snowfield above the band lies on this line) */
const cliffU0 = (x: number) => 52 + 2 * Math.sin(x * 0.05 + 0.7) + 1.2 * Math.sin(x * 0.13 + 2.1);
/** snow couloirs cutting down through the cliff band, no two alike: x where they leave the band's top, half-width, the
 *  drift sideways per stud of descent (they slant), a dog-leg (a sideways jog a third of the way down), the lowest y they
 *  reach (<= 34: out onto the apron, where each pours a cone of snow; higher: it pinches out in the rock), and how far the
 *  cliff top bends back into it. None is at x = 0 (the slab's tip-over pivot and the avalanche's start lie there). */
type Couloir = { x: number; hw: number; slant: number; dog: number; y0: number; back: number };
const COULOIRS: Couloir[] = [
  { x: -76, hw: 5.5, slant: 0.3, dog: -3, y0: 30, back: 6 },
  { x: -53, hw: 2, slant: -0.45, dog: 2.5, y0: 44, back: 2 },
  { x: -34, hw: 4.2, slant: -0.4, dog: 0, y0: 30, back: 5 },
  { x: -16, hw: 1.8, slant: 0.5, dog: -2, y0: 48, back: 1.5 },
  { x: 10, hw: 4.8, slant: 0.3, dog: 5, y0: 30, back: 6 },
  { x: 29, hw: 2.6, slant: 0.45, dog: -2, y0: 39, back: 3 },
  { x: 47, hw: 1.6, slant: -0.4, dog: -2.5, y0: 45, back: 1.5 },
  { x: 64, hw: 6, slant: -0.25, dog: 3, y0: 30, back: 6 },
];
/** 1 in the middle of a couloir where it leaves the band's top, 0 outside; `k` scales its width */
export const couloir = (x: number, k = 1) => { let c = 0; for (const q of COULOIRS) c = Math.max(c, 1 - smooth(q.hw * k * 0.4, q.hw * k, Math.abs(x - q.x))); return c; };
/** how far the cliff top bends back into the couloirs at x */
const couloirBack = (x: number) => { let c = 0; for (const q of COULOIRS) c = Math.max(c, q.back * (1 - smooth(q.hw * 0.4, q.hw, Math.abs(x - q.x)))); return c; };
/** a couloir's centre at height y: slanting, dog-legged, wandering */
const couloirX = (q: Couloir, y: number) => { const t = Math.max(0, cliffY(q.x) - y); return q.x + q.slant * t + q.dog * smooth(6, 12, t) + 0.9 * Math.sin(y * 0.4 + q.x); };
/** the couloirs as they cut the band at height y (1 = in one): ragged edges, wider low down, pinching out at y0 */
const couloirAt = (x: number, y: number) => {
  const t = Math.min(1, Math.max(0, (y - 34) / 24)), xr = x + 1.3 * Math.sin(y * 0.6 + x * 0.1) + 0.6 * Math.sin(y * 1.7);
  let c = 0;
  for (const q of COULOIRS) {
    if (y < q.y0) continue;
    const w = q.hw * (1.35 - 0.6 * t) * (q.y0 > 34 ? smooth(q.y0, q.y0 + 6, y) : 1);
    if (w > 0.1) c = Math.max(c, 1 - smooth(w * 0.4, w, Math.abs(xr - couloirX(q, y))));
  }
  return c;
};
/** the cone of snow each couloir reaching the apron has poured out over it (its height at x) */
let FANS: [number, number][] | null = null;
const fanH = (x: number) => {
  FANS ??= COULOIRS.filter((q) => q.y0 <= 34).map((q) => [couloirX(q, 37), q.hw]);
  let f = 0; for (const [cx, hw] of FANS) f = Math.max(f, (hw / 5) ** 0.6 * Math.max(0, 1 - Math.abs(x - cx + 1.5 * Math.sin(x * 0.3)) / (hw * 2.6)) ** 1.6);
  return 7 * f;
};
/** u of the crack across the slab at x (the slab breaks away in front of it) */
export const crackU = (x: number) => cliffU0(x) + 10 + 1.5 * Math.sin(x * 0.11) + 0.8 * Math.sin(x * 0.37 + 1);
const BED = 0.7;   // the slope of the slab's bed (35 degrees)
/** the height of the cliff band's top and foot at x (y): the top wanders a few studs, so the band is no level wall */
export const cliffY = (x: number) => 58 + 2.4 * Math.sin(x * 0.045) + 1.1 * Math.sin(x * 0.12);
const apronY = (x: number) => 34 + 3.5 * Math.sin(x * 0.07 + 1) + 2 * Math.sin(x * 0.19 + 0.4) + 1.2 * Math.sin(x * 0.41) - 3.5 * Math.sin(1) - 2 * Math.sin(0.4)
  + 7 * (vn2(x * 0.09, 2.3, 92) - vn2(0, 2.3, 92));
/** how far the buttresses at x stop short of the band's top (0..~7): some stand lower than their neighbours, with snow
 *  above them (less under the cornice, whose lip needs rock under it) */
const bandDrop = (x: number) => (Math.abs(x) < 64 ? 0.5 : 1) * 8 * Math.max(0, (vn2(x * 0.085, 1.7, 91) - 0.5) * 2) ** 1.2;
/** the buttresses (> 0) and gullies (< 0) of the cliff band, -3..3: shifts the band's foot out or in */
export const cliffRib = (x: number) => 3 * (ridge2(x * 0.09, 3.3, 41, 4) - 0.5) * 2;
/** the centre of the face (|x| < ~60) as a height over u: apron, cliff band (its foot shifted by `rib`), the slab's
 *  bed, the upper face */
export const faceProfile = (u: number, x: number, rib = 0) => {
  if (u <= 0) return 0;
  // buttresses (rib > 0) push the band's foot out and down, gullies (rib < 0) pull it in and let the snow up higher
  const cw = couloir(x), uc0 = cliffU0(x), uc = cliffU(x), ua = uc0 - 7 - 1.5 * rib * (1 - cw), yA = apronY(x) + fanH(x) - 2.5 * rib * (1 - cw), yC = cliffY(x), yT = yC + BED * (uc - uc0);
  if (u < ua) return yA * Math.pow(u / ua, 1.35);
  if (u < uc) { const t = (u - ua) / (uc - ua); return yA + (yT - yA) * (t + 0.08 * Math.sin(t * Math.PI)); }
  const ub = uc0 + 26 + 5 * Math.sin(x * 0.08 + 0.5) + 3 * Math.sin(x * 0.21), yb = yC + BED * (ub - uc0);
  if (u < ub) return yC + BED * (u - uc0);
  return yb + 0.97 * (u - ub);
};
const faceDetail = (x: number, u: number) => {
  const ap = smooth(2, 12, u) * (1 - smooth(36, 44, u)), up = smooth(80, 96, u), uc = cliffU(x), bed = smooth(uc + 1, uc + 5, u) * (1 - smooth(uc + 22, uc + 30, u));
  // the loaded snowfield above the band: wind drifts and shallow runnels down its fall line
  return (bed > 0 ? bed * (0.45 * Math.sin(x * 0.42 + 1.6 * Math.sin(u * 0.09 + x * 0.02)) + (fbm2(x * 0.11, u * 0.07, 55, 3) - 0.5) * 1.6) : 0)
    + ap * ((ridge2(x * 0.07, u * 0.012, 51, 3) - 0.45) * 3.5 + (fbm2(x * 0.05, u * 0.05, 52, 3) - 0.5) * 2.5)
    + up * ((ridge2(x * 0.03, u * 0.01, 53, 4) - 0.4) * 14 + (fbm2(x * 0.06, u * 0.06, 54, 3) - 0.5) * 4);
};
/** [x, z, height, radius, x stretch]: the summit above the town, its shoulders, and the higher peaks behind */
const PEAKS: [number, number, number, number, number][] = [
  [0, -340, 150, 155, 1.3], [-178, -322, 108, 120, 1.15], [190, -362, 122, 140, 1.2], [-85, -470, 176, 190, 1.3],
  [115, -530, 198, 230, 1.25], [-320, -500, 160, 230, 1.2], [350, -470, 148, 220, 1.2], [10, -760, 265, 330, 1.45],
  [-540, -690, 215, 330, 1.2], [580, -720, 230, 330, 1.2],
];
const massif = (x: number, z: number) => {
  let h = 0;
  for (let i = 0; i < PEAKS.length; i++) {
    const [px, pz, H, R, ax] = PEAKS[i], dx = (x - px) / ax, dz = z - pz, r = Math.hypot(dx, dz), t = 1 - r / R;
    if (t <= 0) continue;
    // ribs and gullies running down from each top: ridged noise stretched along the fall line
    const rib = ridge2(Math.atan2(dx, dz) * 3.2 + i * 3.1, r * 0.011, 300 + i * 5, 3);
    const p = Math.max(0, H * Math.pow(t, i === 0 ? 1.0 : 1.3) + H * 0.17 * (rib - 0.42) * Math.min(1, t * 2.5) * Math.min(1, (1 - t) * 4));
    h = smaxV(h, p, 26);
  }
  if (h <= 0) return 0;
  h += (fbm2(x * 0.018, z * 0.018, 31, 4) - 0.5) * 12 * smooth(4, 40, h) + (ridge2(x * 0.05, z * 0.05, 33, 3) - 0.4) * 5 * smooth(10, 50, h);
  return Math.max(0, h);
};
/** THE MOUNTAIN'S SURFACE (and the valley walls'): 0 on the valley floor */
export const mountainHeight = (x: number, z: number) => {
  const u = faceU(z);
  let h = massif(x, z);
  const wc = u > -3 ? (1 - smooth(50, 98, Math.abs(x) + 6 * Math.sin(u * 0.035))) * (1 - smooth(84, 106, u)) : 0;
  if (wc > 0) h += (faceProfile(u, x, cliffRib(x)) + faceDetail(x, u) - h) * wc;
  return smaxV(h, valleyHeight(x, z), 18);
};

// ---- haze: the mountain's own, thinner than the street's fog, plus a low mist in the valley bottom
const HAZE = { uHazeColor: { value: new THREE.Color("#2a3962") }, uSceneDen: { value: 0.0034 }, uHazeDen: { value: 0.0017 }, uMist: { value: 0.3 } };
/** copy the scene's fog colour and density into the haze (call every frame: the look may change) */
export const syncHaze = (root: THREE.Object3D | null, density?: number, mist?: number) => {
  const f = (root as THREE.Scene | null)?.fog as THREE.FogExp2 | null | undefined;
  if (f) { HAZE.uHazeColor.value.copy(f.color); HAZE.uSceneDen.value = f.density ?? 0.003; }
  if (density !== undefined) HAZE.uHazeDen.value = density;
  if (mist !== undefined) HAZE.uMist.value = mist;
};
export const HAZE_DECL = "uniform vec3 uHazeColor; uniform float uSceneDen; uniform float uHazeDen; uniform float uMist;";
/** GLSL: haze `col` (a vec3 l-value) seen from cameraPosition at world point `w`. Near the town (z > -150) it is the
 *  scene's own fog; out on the mountain (z < -240) the thinner haze, with mist low down far away. */
export const hazeGlsl = (col: string, w: string) => `{
  float hzD = length(${w} - cameraPosition);
  float zk = smoothstep(-150.0, -240.0, ${w}.z);
  float den = mix(uSceneDen, uHazeDen, zk);
  float hz = 1.0 - exp(-den * den * hzD * hzD);
  float mist = uMist * zk * exp(-max(${w}.y, 0.0) / 32.0) * smoothstep(120.0, 520.0, hzD);
  hz = clamp(hz + mist * (1.0 - hz), 0.0, 1.0);
  ${col} = mix(${col}, uHazeColor, hz);
}`;
/** switch a built-in material from the scene fog to the mountain haze */
export const hazed = <M extends THREE.Material>(m: M, key = "hazed"): M => {
  (m as unknown as { fog: boolean }).fog = false;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, HAZE);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vHzW;").replace("#include <project_vertex>", `#include <project_vertex>
  { vec4 hzp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    hzp = instanceMatrix * hzp;
  #endif
    vHzW = (modelMatrix * hzp).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vHzW;\n${HAZE_DECL}`)
      .replace("#include <fog_fragment>", hazeGlsl("gl_FragColor.rgb", "vHzW"));
  };
  m.customProgramCacheKey = () => key;
  return m;
};

// ---- shared 3D noise: a tileable 64^3 value-noise texture (two octaves), sampled in world space by the mountain's rock
// and snow (no stretching on steep faces) and in sprite space by the powder
let NOISE3: THREE.Data3DTexture | null = null;
export const noise3Tex = () => {
  if (NOISE3) return NOISE3;
  const N = 64, data = new Uint8Array(N * N * N);
  const lat = (P: number, s: number) => { const L = new Float32Array(P * P * P); for (let i = 0; i < L.length; i++) L[i] = hash01(i, s); return L; };
  const oct = [[16, lat(16, 9301), 0.65], [32, lat(32, 9302), 0.35]] as const;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (const [P, L, w] of oct) {
      const c = N / P, fx = x / c, fy = y / c, fz = z / c, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      const sx = fx - ix, sy = fy - iy, sz = fz - iz, ux = sx * sx * (3 - 2 * sx), uy = sy * sy * (3 - 2 * sy), uz = sz * sz * (3 - 2 * sz);
      const g = (a: number, b: number, d: number) => L[((d % P) * P + (b % P)) * P + (a % P)];
      const x0 = g(ix, iy, iz) * (1 - ux) + g(ix + 1, iy, iz) * ux, x1 = g(ix, iy + 1, iz) * (1 - ux) + g(ix + 1, iy + 1, iz) * ux;
      const x2 = g(ix, iy, iz + 1) * (1 - ux) + g(ix + 1, iy, iz + 1) * ux, x3 = g(ix, iy + 1, iz + 1) * (1 - ux) + g(ix + 1, iy + 1, iz + 1) * ux;
      v += w * ((x0 * (1 - uy) + x1 * uy) * (1 - uz) + (x2 * (1 - uy) + x3 * uy) * uz);
    }
    data[(z * N + y) * N + x] = Math.round(v * 255);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return (NOISE3 = t);
};

// ---- powder: soft, lit sprites of snow dust (the slab's crack, the avalanche's cloud), drawn after the ambient
// occlusion (post LATE_LAYER) and faded where they meet geometry, so they never cut hard lines into the houses
/** a puff: centre, radius, opacity, roll, variant (0-2 billows, 3 wisps of spray), shade (1 = fully lit, lower = in the
 *  cloud's own shadow); `stretch` (default 1) elongates it along its roll */
export type Puff = { x: number; y: number; z: number; r: number; a: number; rot: number; v: number; shade: number; stretch?: number };
let PUFF_TEX: THREE.DataTexture | null = null;
/** four soft shapes in a 2x2 atlas: rgb = the normal of the smoothed density (gentle shading, no hard spheres),
 *  a = the density: a dense core breaking up into curls and wisps at the rim; variant 3 is spray: a small curl of
 *  feathered puffs, thinning out along it */
const puffAtlas = () => {
  if (PUFF_TEX) return PUFF_TEX;
  const S = 256, N = S * 2, data = new Uint8Array(N * N * 4);
  for (let v = 0; v < 4; v++) {
    const r = rng(9100 + v * 7), spray = v === 3;
    // billows: a core and lobes round it (gaussians); spray: round puffs along a curling arc, big and dense at its root,
    // small and faint towards its tip, with a few loose feathers off its outside
    const blobs = spray
      ? Array.from({ length: 22 }, (_, i) => {
        if (i < 15) { const s0 = i / 14, th = 3.6 - 2.6 * s0, rho = 0.27 - 0.13 * s0; return { x: 0.5 + Math.cos(th) * rho + (r() - 0.5) * 0.03, y: 0.5 + Math.sin(th) * rho * 0.85 + (r() - 0.5) * 0.03, rx: 0.11 - 0.05 * s0 + r() * 0.02, k: 0.8 - 0.6 * s0 }; }
        const s0 = r(), th = 3.6 - 2.6 * s0, rho = 0.33 - 0.13 * s0 + r() * 0.05;
        return { x: 0.5 + Math.cos(th) * rho, y: 0.5 + Math.sin(th) * rho * 0.85, rx: 0.04 + r() * 0.03, k: 0.2 + r() * 0.2 };
      })
      : Array.from({ length: 8 }, (_, i) => {
        const a = r() * Math.PI * 2, d = i === 0 ? 0 : 0.1 + r() * 0.16;
        return { x: 0.5 + Math.cos(a) * d, y: 0.47 + Math.sin(a) * d * 0.8, rx: i === 0 ? 0.17 : 0.06 + r() * 0.09, k: i === 0 ? 1.2 : 0.8 + r() * 0.5 };
      });
    const D = new Float32Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      let x = (i + 0.5) / S, y = (j + 0.5) / S;
      // domain warp, coarse and fine: curls and torn edges
      x += (fbm2(x * 4 + v * 5, y * 4, 9200 + v, 3) - 0.5) * 0.18 + (fbm2(x * 13, y * 13 + v, 9240 + v, 2) - 0.5) * 0.05;
      y += (fbm2(x * 4 + 7, y * 4 + v * 3, 9210 + v, 3) - 0.5) * 0.18 + (fbm2(x * 13 + 3, y * 13, 9250 + v, 2) - 0.5) * 0.05;
      let d = 0;
      for (const b of blobs) d += b.k * Math.exp(-(((x - b.x) / b.rx) ** 2 + ((y - b.y) / b.rx) ** 2) * 1.3);
      const fine = fbm2(x * 16 + v * 9, y * 16, 9220 + v, 4), mid = fbm2(x * 6, y * 6 + v * 4, 9230 + v, 3);
      const x0 = (i + 0.5) / S - 0.5, y0 = (j + 0.5) / S - 0.5, edge = 1 - smooth(0.34, 0.49, Math.hypot(x0, y0));
      // the rim is eaten away most: thin, torn, translucent; the core stays dense
      const rim = 1 - smooth(0.3, 1.4, d);
      D[j * S + i] = Math.max(0, (d * (0.6 + 0.7 * mid) - rim * 0.55 * (1 - fine) - 0.04) * edge);
    }
    // the shading normal comes from a blurred copy (the billow's broad form, not its fine wisps)
    const B = new Float32Array(S * S), R = 6;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let t = 0, n = 0; for (let k = -R; k <= R; k += 2) { const ii = Math.min(S - 1, Math.max(0, i + k)); t += D[j * S + ii]; n++; } B[j * S + i] = t / n; }
    const C = new Float32Array(S * S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let t = 0, n = 0; for (let k = -R; k <= R; k += 2) { const jj = Math.min(S - 1, Math.max(0, j + k)); t += B[jj * S + i]; n++; } C[j * S + i] = t / n; }
    const ox = (v % 2) * S, oy = Math.floor(v / 2) * S;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const hx = C[j * S + Math.min(S - 1, i + 1)] - C[j * S + Math.max(0, i - 1)], hy = C[Math.min(S - 1, j + 1) * S + i] - C[Math.max(0, j - 1) * S + i];
      const n = new THREE.Vector3(-hx * (spray ? 3 : 7), -hy * (spray ? 3 : 7), 1).normalize();
      const a = spray ? 0.85 * smooth(0, 1.3, D[j * S + i]) : smooth(0, 1.5, D[j * S + i]), k = ((oy + j) * N + ox + i) * 4;
      data[k] = Math.round((n.x * 0.5 + 0.5) * 255); data[k + 1] = Math.round((n.y * 0.5 + 0.5) * 255); data[k + 2] = Math.round((n.z * 0.5 + 0.5) * 255); data[k + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return (PUFF_TEX = t);
};
/** the moon (directional) and sky (hemisphere) lights of a scene, as uniforms */
export const sceneLights = (root: THREE.Object3D, u: Record<string, THREE.IUniform>) => {
  let key: THREE.DirectionalLight | null = null, hemi: THREE.HemisphereLight | null = null;
  root.traverse((o) => { if ((o as THREE.DirectionalLight).isDirectionalLight && !key) key = o as THREE.DirectionalLight; if ((o as THREE.HemisphereLight).isHemisphereLight && !hemi) hemi = o as THREE.HemisphereLight; });
  const k = key as THREE.DirectionalLight | null, h = hemi as THREE.HemisphereLight | null;
  if (k) { u.uKeyDir.value.copy(k.position).sub(k.target.position).normalize(); u.uKeyCol.value.copy(k.color).multiplyScalar(k.intensity); }
  if (h) { u.uSky.value.copy(h.color).multiplyScalar(h.intensity); u.uGround.value.copy(h.groundColor).multiplyScalar(h.intensity); }
};
export const powderUniforms = (albedo: string) => ({
  uKeyDir: { value: new THREE.Vector3(-0.35, 0.6, 0.8).normalize() }, uKeyCol: { value: new THREE.Color(2, 2.2, 2.5) },
  uSky: { value: new THREE.Color(0.25, 0.3, 0.6) }, uGround: { value: new THREE.Color(0.1, 0.12, 0.25) }, uAlbedo: { value: new THREE.Color(albedo) }, uEmit: { value: new THREE.Color("#18202e") },
  uNoise3: { value: noise3Tex() }, uTime: { value: 0 },
});
/** a cloud of up to `max` puffs drawn as one instanced mesh, sorted back to front every frame */
export class PuffCloud {
  readonly mesh: THREE.Mesh;
  /** how deep the camera is inside the cloud (0..1), after the last set() */
  immersion = 0;
  private geo: THREE.InstancedBufferGeometry;
  private pos: THREE.InstancedBufferAttribute;
  private prm: THREE.InstancedBufferAttribute;
  private ext: THREE.InstancedBufferAttribute;
  private mat: THREE.ShaderMaterial;
  private lit = false;
  constructor(readonly max: number, albedo = "#eef2fa") {
    const q = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setIndex(q.getIndex()); this.geo.setAttribute("position", q.getAttribute("position"));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.pos.setUsage(THREE.DynamicDrawUsage);
    this.prm = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.prm.setUsage(THREE.DynamicDrawUsage);
    this.ext = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); this.ext.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("iPos", this.pos); this.geo.setAttribute("iP", this.prm); this.geo.setAttribute("iX", this.ext);
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, fog: false,
      uniforms: { ...HAZE, ...LATE_UNIFORMS, ...powderUniforms(albedo), uMap: { value: puffAtlas() } },
      vertexShader: `
        attribute vec3 iPos; attribute vec4 iP; attribute vec2 iX;
        varying vec2 vUv; varying vec2 vLoc; varying float vA; varying float vShade; varying vec3 vW; varying vec3 vR; varying vec3 vU; varying vec3 vF;
        varying float vDist; varying float vRad; varying float vUp; varying float vSeed;
        void main() {
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float c = cos(iP.z), s = sin(iP.z);
          vec2 p = position.xy * vec2(iX.y, 1.0);
          vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
          vec3 w = iPos + (right * q.x + up * q.y) * iP.x;
          vR = right * c + up * s; vU = -right * s + up * c; vF = normalize(cameraPosition - iPos);
          float v = mod(iP.w, 4.0);
          vec2 cell = vec2(mod(v, 2.0), floor(v / 2.0)) * 0.5;
          vUv = cell + (0.01 + (position.xy + 0.5) * 0.98) * 0.5;
          vLoc = position.xy; vSeed = fract(iP.w * 0.137 + iP.z * 0.31);
          vA = iP.y; vShade = iX.x; vW = w; vRad = iP.x * 0.5;
          vUp = (w.y - iPos.y) / iP.x;
          vec4 mv = viewMatrix * vec4(w, 1.0);
          vDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform highp sampler3D uNoise3; uniform float uTime;
        uniform vec3 uKeyDir; uniform vec3 uKeyCol; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uAlbedo; uniform vec3 uEmit;
        ${HAZE_DECL}
        ${LATE_GLSL}
        varying vec2 vUv; varying vec2 vLoc; varying float vA; varying float vShade; varying vec3 vW; varying vec3 vR; varying vec3 vU; varying vec3 vF;
        varying float vDist; varying float vRad; varying float vUp; varying float vSeed;
        void main() {
          vec4 t = texture2D(uMap, vUv);
          if (t.a * vA < 0.003) discard;
          // the powder boils: the density is eaten away by drifting noise, most at the rim
          float n1 = texture(uNoise3, vec3(vLoc * 0.85 + vSeed * 7.0, uTime * 0.09 + vSeed * 3.0)).r;
          float n2 = texture(uNoise3, vec3(vLoc * 2.6 - vSeed * 5.0, uTime * 0.21 + vSeed)).r;
          float den = t.a * (0.45 + 1.1 * n1) * (0.75 + 0.5 * n2);
          float a = smoothstep(0.0, 1.0, den) * vA;
          // soft particle: fade where it meets the scene behind it, and where it nears the lens
          float sd = lateSceneDist();
          a *= clamp((sd - vDist) / max(0.45 * vRad, 0.6), 0.0, 1.0) * smoothstep(0.4, 2.5, vDist);
          if (a < 0.003) discard;
          vec3 n = t.rgb * 2.0 - 1.0;
          vec3 N = normalize(vR * n.x + vU * n.y + vF * max(n.z, 0.25));
          float dif = max(0.0, (dot(N, uKeyDir) + 0.55) / 1.55);
          // brighter tops, greyer undersides; thin edges a touch brighter (light scattered through them)
          float vk = smoothstep(1.0, 3.5, vDist / vRad);   // a billow filling the view keeps an even tone
          float vert = mix(mix(0.82, 0.58, vk), mix(0.98, 1.12, vk), smoothstep(-0.42, 0.38, vUp + 0.12 * (n2 - 0.5)));
          float thin = 1.0 + 0.18 * (1.0 - smoothstep(0.1, 0.6, den));
          vec3 col = uAlbedo * vShade * vert * thin * (uKeyCol * dif + mix(uGround, uSky, N.y * 0.5 + 0.5)) * 0.3183 + uEmit * vShade;
          ${hazeGlsl("col", "vW")}
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.mesh.layers.set(LATE_LAYER);
  }
  /** draw these puffs this frame (`time` in seconds drives their boiling) */
  set(puffs: Puff[], camera: THREE.Camera, time = 0) {
    const u = this.mat.uniforms;
    if (!this.lit) { let root: THREE.Object3D = this.mesh; while (root.parent) root = root.parent; sceneLights(root, u); this.lit = root !== this.mesh; }
    u.uTime.value = time;
    const cp = camera.position, list = puffs.filter((p) => p.a > 0.004 && p.r > 0.05).map((p) => ({ p, d: (p.x - cp.x) ** 2 + (p.y - cp.y) ** 2 + (p.z - cp.z) ** 2 }));
    list.sort((a, b) => b.d - a.d);
    const n = Math.min(this.max, list.length), P = this.pos.array as Float32Array, Q = this.prm.array as Float32Array, X = this.ext.array as Float32Array;
    let imm = 0;
    for (let i = 0; i < n; i++) {
      const { p, d } = list[list.length - n + i], dist = Math.sqrt(d);
      // inside a puff the sprite would fill the lens: it hands over to the whiteout (see immersion)
      const near = smooth(0.35 * p.r, 1.1 * p.r, dist);
      imm += Math.min(1, p.a) * (1 - smooth(0.6 * p.r, 1.25 * p.r, dist)) * (p.v === 3 ? 0.15 : 0.6);
      P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z;
      Q[i * 4] = p.r * 2; Q[i * 4 + 1] = Math.min(1, p.a) * near; Q[i * 4 + 2] = p.rot; Q[i * 4 + 3] = p.v;
      X[i * 2] = p.shade; X[i * 2 + 1] = p.stretch ?? 1;
    }
    this.immersion = Math.min(1, imm);
    this.geo.instanceCount = n;
    this.pos.needsUpdate = true; this.prm.needsUpdate = true; this.ext.needsUpdate = true;
    this.mesh.visible = n > 0;
  }
}

// ---- the slab of snow on the snowfield above the cliff band: wind-loaded, a few studs thick, thinning out behind into
// the snowfield and out to the sides into a smaller cornice that runs on along the cliff top; at the cliff edge it builds
// a crest and curls over into a scalloped cornice lip that overhangs the rock, hollow underneath, hung with icicles
const slabEnv = (x: number) => { const a = Math.abs(x) / MOUNTAIN.slabHalf; return a >= 1 ? 0 : Math.pow(1 - a * a, 0.7) * (0.88 + 0.12 * Math.sin(x * 0.21 + 1.3)); };
/** the lip's scallops along x: rounded lobes with cusps between them, 0.5..1 */
const scallop = (x: number) => 0.5 + 0.5 * Math.pow(Math.abs(Math.sin(x * 0.36 + 0.8 * Math.sin(x * 0.11))), 0.55);
/** the cornice runs on along the cliff top to |x| = CORNICE, dwindling */
const CORNICE = 64;
/** the slab at x: envelope e (1 mid-slab, 0 at its ends), thickness T, overhang O and droop D of the lip, cliff-top u
 *  and y, the u where it has thinned out into the snowfield (ub), the crack's u, and its top surface y(u) */
export const slabAt = (x: number) => {
  const e = slabEnv(x), ax = Math.abs(x), side = ax <= MOUNTAIN.slabHalf ? 1 : 1 - smooth(MOUNTAIN.slabHalf, CORNICE, ax);
  const sc = scallop(x), T = (0.9 + 3.1 * e) * side * (0.75 + 0.5 * vn2(x * 0.16, 3.1, 88)) + 0.05, O = (0.9 + 3.3 * e) * (0.4 + 0.6 * sc) * side + 0.05;
  const D = (0.3 + 1.3 * e) * sc * sc * side * (0.6 + 0.8 * vn2(x * 0.23, 5.3, 89));
  const uc = cliffU(x), bed = (u: number) => mountainHeight(x, MOUNTAIN.foot - u), yc = bed(uc + 0.01), ub = cliffU0(x) + 19, uk = crackU(x);
  const crest = (0.15 + 0.65 * e) * side * (0.7 + 0.3 * sc);
  const top = (u: number) => bed(u) + T * smooth(ub, ub - 10, u) + crest * Math.exp(-(((u - uc - 1.2) / 2.4) ** 2))
    + e * (0.22 * Math.sin(u * 0.8 + x * 0.27) + 0.4 * (vn2(x * 0.17, u * 0.17, 77) - 0.5)) * smooth(ub, ub - 6, u);
  return { e, T, O, D, uc, yc, ub, uk, top, bed };
};
/** the slab's outline at x in (u, y): from behind, over the top and the crest, round the lip and its curl, back up into
 *  the hollow under it and down to the cliff just below the top */
const slabOutline = (x: number) => {
  const { T, O, D, uc, yc, ub, top, bed } = slabAt(x), V = (u: number, y: number) => new THREE.Vector3(u, y, 0);
  const pts = [V(ub + 1, bed(ub + 1) - 0.4)];
  for (let u = ub; u > uc + 0.6; u -= 1) pts.push(V(u, top(u)));
  // wind flutes down the lip's front: shallow vertical grooves a couple of studs apart
  const y0 = top(uc), fl = Math.min(0.5, 0.16 * T) * (0.5 + 0.5 * Math.cos(x * 2.4 + 2 * Math.sin(x * 0.45))), F = (u: number) => u + fl;
  pts.push(V(uc - 0.3 * O, y0 - 0.02 * T), V(uc - 0.62 * O, y0 - 0.1 * T), V(F(uc - 0.86 * O), y0 - 0.26 * T), V(F(uc - 0.98 * O), y0 - 0.55 * T), V(F(uc - O), y0 - 0.95 * T - 0.25 * D),
    V(uc - 0.9 * O, y0 - T - 0.75 * D), V(uc - 0.74 * O, y0 - T - D), V(uc - 0.6 * O, y0 - T - 0.7 * D), V(uc - 0.42 * O, yc + 0.3 * T), V(uc - 0.15 * O, yc + 0.12 * T), V(uc + 0.3, yc - 0.6));
  return new THREE.CatmullRomCurve3(pts, false, "centripetal").getSpacedPoints(300);
};
const resample = (pts: THREE.Vector3[], n: number) => {
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const out: THREE.Vector3[] = [];
  for (let k = 0, j = 1; k < n; k++) {
    const s = (k / (n - 1)) * L[L.length - 1];
    while (j < pts.length - 1 && L[j] < s) j++;
    const t = (s - L[j - 1]) / Math.max(1e-6, L[j] - L[j - 1]); out.push(pts[j - 1].clone().lerp(pts[j], Math.min(1, Math.max(0, t))));
  }
  return out;
};
/** loft (u, y) sections placed at xs into a mesh (z = foot - u), its faces turned outwards */
const loft = (xs: number[], secs: THREE.Vector3[][]) => {
  const m = secs[0].length, pos: number[] = [], idx: number[] = [];
  xs.forEach((x, i) => secs[i].forEach((p) => pos.push(x, p.y, MOUNTAIN.foot - p.x)));
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
};
const flipIfDown = (g: THREE.BufferGeometry, probe: number) => {
  if (g.getAttribute("normal").getY(probe) >= 0) return g;
  const I = g.getIndex()!.array as Uint32Array | Uint16Array, a = Array.from(I);
  for (let k = 0; k < a.length; k += 3) { const t = a[k + 1]; a[k + 1] = a[k + 2]; a[k + 2] = t; }
  g.setIndex(a); g.computeVertexNormals();
  return g;
};
/** the slab as two pieces split at the crack: front (crack to lip, the part that breaks away) and back, the two faces of
 *  the crack (dark, only seen once it opens), and the cornice running on along the cliff top either side */
const slabPieces = () => {
  const H = MOUNTAIN.slabHalf, xs: number[] = [];
  for (let x = -H; x <= H + 1e-6; x += 0.5) xs.push(x);
  const NF = 64, NB = 20, front: THREE.Vector3[][] = [], back: THREE.Vector3[][] = [], cutF: THREE.Vector3[][] = [], cutB: THREE.Vector3[][] = [];
  for (const x of xs) {
    const o = slabOutline(x), { uk, top, bed } = slabAt(x);
    let k = o.findIndex((p) => p.x < uk); if (k < 1) k = 1;
    const at = new THREE.Vector3(uk, top(uk), 0), foot = new THREE.Vector3(uk, bed(uk) - 0.5, 0);
    front.push(resample([at, ...o.slice(k)], NF)); back.push(resample([...o.slice(0, k), at], NB));
    cutF.push([foot, at]); cutB.push([at, foot]);
  }
  const fg = flipIfDown(loft(xs, front), Math.floor(xs.length / 2) * NF + 2), bg = flipIfDown(loft(xs, back), Math.floor(xs.length / 2) * NB + 10);
  const sides = [-1, 1].map((sd) => {
    const sx: number[] = []; for (let x = H; x <= CORNICE + 1e-6; x += 0.8) sx.push(x * sd);
    if (sd < 0) sx.reverse();
    const g = loft(sx, sx.map((x) => resample(slabOutline(x), 70)));
    return flipIfDown(g, Math.floor(sx.length / 2) * 70 + 5);
  });
  return { xs, fg, bg, cf: loft(xs, cutF), cb: loft(xs, cutB), sides };
};

export type MountainParams = {
  /** the slab on the bench (default true) */ slab?: boolean;
  /** the crack across the slab: 0..1 (how far it has opened), or [f0, f1] frames over which it opens (default 0) */ crack?: number | [number, number];
  /** puffs of snow where the crack opens and off the lip (default true) */ puffs?: boolean;
  /** haze density out on the mountain (default 0.0017; the street's NIGHT_SNOW fog is 0.0034) */ haze?: number;
  /** mist in the valley bottom far away, 0..1 (default 0.3) */ mist?: number;
  /** pines on the valley walls and the lower slopes (default 1 = full density, 0 = none) */ trees?: number;
};
// ---- the mountain's material: rock and snow worked out per pixel in world space (3D noise, so steep faces never
// stretch): snow where the surface is gentle enough to hold it (ledges, the tops of blocks, gullies), grey-blue rock in
// broken strata with dark joints where it is steep, rime in between; rock is shaded in flat facets. The vertex (or
// instance) colours carry no colour, only: r = lit by the side moon (its shadows), g = snow bias (0.5 none, more =
// snowier, > 0.9 always snow), b = occlusion.
const ALPINE = {
  uNoise3: { value: null as THREE.Data3DTexture | null },
  uRockA: { value: new THREE.Color("#202329") }, uRockB: { value: new THREE.Color("#4c505a") }, uSnowC: { value: new THREE.Color("#d9e2ef") },
  uSide: { value: new THREE.Vector3(-0.72, 0.5, 0.42).normalize() },
};
const ALPINE_GLSL = /* glsl */ `{
    vec3 sN = normalize(vAN);
    vec3 fN = normalize(cross(dFdx(vHzW), dFdy(vHzW)));
    if (dot(fN, sN) < 0.0) fN = -fN;
    vec3 P = vHzW;
    float n1 = texture(uNoise3, P * 0.021).r, n2 = texture(uNoise3, P * 0.083 + 0.31).r, n3 = texture(uNoise3, P * 0.29 + 0.67).r, n4 = texture(uNoise3, P * 1.13 + 0.13).r;
    float bias = (vColor.g - 0.5) * 2.0;
    vec3 N = normalize(mix(sN, fN, 0.5 * uFacet));
    float sn = N.y + bias + (n2 - 0.5) * 0.34 + (n3 - 0.5) * 0.16 + (n4 - 0.5) * 0.06;
    float snowK = max(smoothstep(0.55, 0.66, sn), smoothstep(0.9, 0.95, vColor.g));
    // rock: strata warped and broken, dark joints and fissures, a fine grain
    float strata = sin(P.y * 1.7 + (n1 - 0.5) * 9.0 + (n2 - 0.5) * 3.0);
    float tone = clamp(0.45 + 0.2 * strata + (n1 - 0.5) * 0.7 + (n3 - 0.5) * 0.35, 0.0, 1.0);
    vec3 rock = mix(uRockA, uRockB, tone);
    rock *= 1.0 - 0.5 * smoothstep(0.03, 0.0, abs(n3 - 0.5)) - 0.25 * smoothstep(0.05, 0.0, abs(n2 - 0.5));
    rock *= 0.8 + 0.4 * n4;
    vec3 snowc = uSnowC * (0.95 + 0.1 * (n2 - 0.5) + 0.05 * (n4 - 0.5));
    // snow caught on the small ledges of steep rock: broken, wavy, roughly level lines
    float ledge = smoothstep(0.84, 0.95, sin(P.y * 0.85 + (n1 - 0.5) * 6.0 + (n2 - 0.5) * 2.5)) * smoothstep(0.42, 0.62, n3) * smoothstep(-0.2, 0.15, N.y + bias);
    snowK = max(snowK, ledge * 0.9);
    float rime = smoothstep(0.66, 0.84, n4 * 0.55 + n3 * 0.45 + (sn - 0.3) * 0.5) * (1.0 - snowK);
    vec3 alb = mix(mix(rock, snowc * 0.85, rime * 0.55), snowc, snowK);
    aRockK = 1.0 - snowK;
    // the side moon's light (its shadows baked in vColor.r) and the baked occlusion (vColor.b)
    vec3 Ns = normalize(mix(sN, fN, uFacet * mix(0.4, 1.0, aRockK)));
    diffuseColor.rgb *= alb * (0.3 + 0.7 * max(0.0, dot(Ns, uSide)) * vColor.r) * vColor.b;
  }`;
/** the mountain material; facet 0..1 = how much the rock is shaded in flat facets */
const alpine = (key: string, facet: number) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, emissive: new THREE.Color("#121826") });
  (m as unknown as { fog: boolean }).fog = false;
  const facetU = { value: facet };
  m.onBeforeCompile = (sh) => {
    ALPINE.uNoise3.value = noise3Tex();
    Object.assign(sh.uniforms, HAZE, ALPINE, { uFacet: facetU });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vHzW;\nvarying vec3 vAN;").replace("#include <project_vertex>", `#include <project_vertex>
  { vec4 hzp = vec4(transformed, 1.0); vec3 an = objectNormal;
  #ifdef USE_INSTANCING
    mat3 aim = mat3(instanceMatrix);
    hzp = instanceMatrix * hzp; an = aim * (an / vec3(dot(aim[0], aim[0]), dot(aim[1], aim[1]), dot(aim[2], aim[2])));
  #endif
    vHzW = (modelMatrix * hzp).xyz; vAN = normalize(mat3(modelMatrix) * an); }`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vHzW; varying vec3 vAN;
uniform highp sampler3D uNoise3; uniform vec3 uRockA; uniform vec3 uRockB; uniform vec3 uSnowC; uniform vec3 uSide; uniform float uFacet;
${HAZE_DECL}
float aRockK = 0.0;`)
      .replace("#include <color_fragment>", ALPINE_GLSL)
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
  { vec3 fNv = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, fNv, uFacet * aRockK)); }`)
      .replace("#include <fog_fragment>", hazeGlsl("gl_FragColor.rgb", "vHzW"));
  };
  m.customProgramCacheKey = () => key;
  return m;
};

export const buildMountain = (scene: THREE.Scene, pIn: MountainParams | true, seed: number): Vfx[] => {
  const p: MountainParams = pIn === true ? {} : pIn;
  syncHaze(scene, p.haze ?? 0.0017, p.mist ?? 0.3);
  // the moon's direction, for the shadows baked into the rock and snow colours
  let keyDir = new THREE.Vector3(-0.35, 0.6, 0.8).normalize();
  scene.traverse((o) => { const l = o as THREE.DirectionalLight; if (l.isDirectionalLight) keyDir = l.position.clone().sub(l.target.position).normalize(); });
  // a coarse raster of the heights, for the shadows and the ridge/gully test
  const RS = 6, rx0 = -1100, rz0 = -1320, rnx = Math.ceil(2200 / RS) + 1, rnz = Math.ceil(1380 / RS) + 1, RH = new Float32Array(rnx * rnz);
  for (let j = 0; j < rnz; j++) for (let i = 0; i < rnx; i++) RH[j * rnx + i] = mountainHeight(rx0 + i * RS, rz0 + j * RS);
  const rh = (x: number, z: number) => {
    const fx = Math.min(rnx - 1.001, Math.max(0, (x - rx0) / RS)), fz = Math.min(rnz - 1.001, Math.max(0, (z - rz0) / RS)), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
    const k = j * rnx + i; return (RH[k] * (1 - a) + RH[k + 1] * a) * (1 - b) + (RH[k + rnx] * (1 - a) + RH[k + rnx + 1] * a) * b;
  };
  // the moon is behind the camera for most shots, which would light the face flat: the mountain also carries the light
  // of a moon from the left (its shading per pixel, its shadows baked), so the ridges, gullies and blocks read
  const side = new THREE.Vector3(keyDir.x < -0.3 ? keyDir.x : -0.72, 0.5, 0.42).normalize();
  ALPINE.uSide.value.copy(side);
  const sideLit = (x: number, y: number, z: number) => {
    let lit = 1;
    for (let t = 5; t < 360; t *= 1.18) { const hy = rh(x + side.x * t, z + side.z * t) - (y + side.y * t + 0.8); if (hy > 0) { lit = Math.min(lit, Math.max(0, 1 - hy / (0.06 * t + 1))); if (lit <= 0) break; } }
    return lit;
  };
  /** under the cornice: the band of cliff just below its lip lies in its shadow (1 = none) */
  const underLip = (x: number, y: number, u: number) => Math.abs(x) < CORNICE && u < cliffU(x) + 0.5 ? 1 - 0.5 * (1 - smooth(MOUNTAIN.slabHalf - 6, CORNICE, Math.abs(x)) * 0.7) * smooth(-9, -0.5, y - cliffY(x)) * (1 - smooth(-0.5, 1.5, y - cliffY(x))) : 1;
  const terrainMat = alpine("alpine-terrain", 0.7);
  const surfaceMesh = (xs: number[], zs: number[], name: string) => {
    const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3; pos[k] = xs[i]; pos[k + 1] = mountainHeight(xs[i], zs[j]); pos[k + 2] = zs[j]; }
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) < 0.05) continue; // the valley floor is the street's
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const col = new Float32Array(nx * nz * 3);
    for (let v = 0; v < nx * nz; v++) {
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], u = faceU(z);
      const lap = y - (rh(x + 6, z) + rh(x - 6, z) + rh(x, z + 6) + rh(x, z - 6)) / 4;   // > 0 on ridges, < 0 in gullies
      // snow bias: the band's gullies and the loaded snowfield above it hold snow, the apron too; exposed ribs blow clear
      const onFace = (1 - smooth(55, 95, Math.abs(x))) * (u > -3 ? 1 : 0), uc = cliffU(x);
      let bias = -0.12 * smooth(0.5, 3, lap);
      // in the band: snow in the gullies and couloirs and above the buttresses that stop short of the top; none on the
      // gentler strip the cliff top's bend into a couloir leaves where a slanting couloir has moved off it
      const cw = couloirAt(x, y), inBand = smooth(uc - 24, uc - 17, u) * (1 - smooth(uc - 1, uc + 1, u)), top = cliffY(x) - bandDrop(x);
      bias += onFace * (Math.max(0.15 * smooth(-0.6, -2, cliffRib(x)), 0.45 * smooth(0.25, 0.6, cw), 0.4 * smooth(top - 0.3, top + 1.2, y)) * inBand
        - 0.3 * couloir(x) * (1 - smooth(0.15, 0.5, cw)) * inBand
        + 0.25 * smooth(uc - 0.5, uc + 1, u) * (1 - smooth(uc + 30, uc + 36, u)) + 0.12 * (1 - smooth(uc - 12, uc - 8, u)));
      const g01 = y < 0.5 ? 1 : 0.5 + 0.5 * Math.max(-0.8, Math.min(0.38, bias));
      const ao = (1 - 0.3 * smooth(0.3, 4, -lap)) * (0.55 + 0.45 * smooth(4, 85, y)) * underLip(x, y, u) * (1 - 0.16 * cw * onFace * smooth(uc - 20, uc - 12, u))
        * (1 - onFace * inBand * 0.3 * (1 - fbm2(x * 0.06, y * 0.09, 61, 3) * 1.6));
      col[v * 3] = sideLit(x, y, z); col[v * 3 + 1] = g01; col[v * 3 + 2] = ao;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(g, terrainMat); mesh.name = name; mesh.receiveShadow = false;
    scene.add(mesh);
    return mesh;
  };
  const axis = (pts: [number, number, number][]) => { const out: number[] = []; for (const [a, b, st] of pts) for (let v = a; v < b - 1e-6; v += st) out.push(v); out.push(pts[pts.length - 1][1]); return out; };
  surfaceMesh(axis([[-1100, -400, 25], [-400, -260, 8], [-260, -110, 2], [-110, 110, 1], [110, 260, 2], [260, 400, 8], [400, 1100, 25]]), axis([[-1320, -700, 25], [-700, -430, 8], [-430, -250, 2], [-250, -222, 0.75], [-222, -150, 2]]), "mountain");
  for (const sd of [-1, 1]) {
    const xs = axis([[60, 300, 4], [300, 1100, 25]]).map((x) => x * sd); if (sd < 0) xs.reverse();
    surfaceMesh(xs, axis([[-150, 36, 3]]), "valley wall");
  }

  // ---- rock: buttresses of broken blocks stacked up the cliff band (snow lies on their tops, the gullies between them
  // are snow), boulders half buried in the apron, crags on the steep ribs of the upper face
  const ROCKV = blockVariants(8, 5100, 0.75).map((g0) => { const g = g0.clone(); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3)); return g; });
  const rocks: { v: number; m: THREE.Matrix4; c: THREE.Color }[] = [], rr = rng(seed + 81), q4 = new THREE.Quaternion(), eu = new THREE.Euler();
  const addRock = (x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, tx: number, tz: number, bias: number, ao: number) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q4.setFromEuler(eu.set(tx, yaw, tz)), new THREE.Vector3(w, h, d));
    rocks.push({ v: Math.floor(rr() * ROCKV.length), m, c: new THREE.Color(sideLit(x, y + h * 0.4, z + d * 0.3), 0.5 + 0.5 * bias, ao) });
  };
  /** u of the face at height y (bisection up the slope) */
  const faceUAt = (x: number, y: number) => { let lo = 1, hi = cliffU(x) + 24; for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (mountainHeight(x, MOUNTAIN.foot - mid) < y) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  // ledge systems across the buttresses ([x0, x1, y at x0, rise per stud]): lines of snow slanting across them, and a
  // few long, nearly level ones (tiers) above which the buttress steps back, so it stands in two tiers
  const rq = rng(seed + 83), RAMPS: { x0: number; x1: number; y0: number; s: number; tier: boolean }[] = [];
  for (let i = 0; i < 9; i++) { const x0 = -96 + rq() * 172, s = (rq() < 0.5 ? -1 : 1) * (0.18 + rq() * 0.32); RAMPS.push({ x0, x1: x0 + 12 + rq() * 26, y0: 39 + rq() * 13, s, tier: false }); }
  for (let i = 0; i < 6; i++) { const x0 = -92 + rq() * 160, s = (rq() - 0.5) * 0.16; RAMPS.push({ x0, x1: x0 + 10 + rq() * 18, y0: 42 + rq() * 8, s, tier: true }); }
  /** the rock's tone in patches (darker and lighter), and the faces plastered with snow */
  const patch = (x: number, y: number) => 0.66 + 0.62 * fbm2(x * 0.07, y * 0.1, 61, 3);
  const plaster = (x: number, y: number) => smooth(0.6, 0.68, fbm2(x * 0.09 + 3, y * 0.12, 62, 3));
  for (let x = -94; x < 94;) {
    const W = 3.5 + rr() * 6, xc = x + W / 2, rib = cliffRib(xc), wc = 1 - smooth(52, 94, Math.abs(xc));
    x += W + (rib < 0 ? 1 + rr() * 4 : rr() * 1.2);
    if (wc < 0.2) continue;
    const gully = rib < -0.9 && rr() < 0.8;   // a gully: a recessed, shadowed groove (its blocks set back, a few missing)
    // its top: some buttresses stop short (snow above them); its toe: some run further down the apron
    const yTop = cliffY(xc) - bandDrop(xc) - (rr() < 0.2 ? 1 + rr() * 3 : 0.4), toe = 6 * Math.max(0, vn2(xc * 0.13, 4.1, 93) - 0.4);
    const yBot = Math.max(apronY(xc) - 2.5 * Math.max(0, rib) - toe - (rib > 0 ? 1 + rr() * 5 : 0.5 + rr() * 2), apronY(xc) + fanH(xc) - 2);
    const lines = RAMPS.filter((r) => xc > r.x0 && xc < r.x1).map((r) => ({ y: r.y0 + r.s * (xc - r.x0), tier: r.tier })).filter((l) => l.y > yBot + 2 && l.y < yTop - 2.5).sort((a, b) => a.y - b.y);
    let ri = 0, back = 0;
    for (let y = yBot; y < yTop - 0.5;) {
      const L = ri < lines.length ? lines[ri] : null, nr = L ? L.y : 1e9;
      if (L && y > nr - 1.4) {
        // a ledge: the snow on it shows from below as a white line across the band; above a tier the rock stands back
        const uL = faceUAt(xc, nr), sh = (L.tier ? 1.5 : 1.1) + rr() * 0.8, out = (2.6 + rr() * 2.4) * wc - back;
        if (couloirAt(xc, nr) < 0.15) addRock(xc + (rr() - 0.5) * 0.8, nr - sh * 0.35, MOUNTAIN.foot - uL + out - 2, W * (1 + rr() * 0.25), sh, L.tier ? 5 : 4, (rr() - 0.5) * 0.3, -0.2 - rr() * 0.15, (rr() - 0.5) * 0.15, 0.8, 0.92);
        if (L.tier) back += 2.2 + rr() * 1.5;
        y = nr + 0.5 + rr() * 0.6; ri++; continue;
      }
      const h = Math.min(2.4 + rr() * 4.6, yTop - y + 0.8, nr - 0.3 - y), cx = xc + (rr() - 0.5) * W * 0.45, yc = y + h / 2, bw = W * (0.65 + rr() * 0.5);
      const uF = faceUAt(cx, yc), zF = MOUNTAIN.foot - uF, out = Math.max(0.3, (1.4 + rr() * 3.4) * (rib > 0 ? 1.3 : 0.85) * (gully ? 0.35 : 1) * wc - back), dep = 4.5 + rr() * 4;
      if (Math.max(couloirAt(cx, yc), couloirAt(cx - bw * 0.35, yc), couloirAt(cx + bw * 0.35, yc)) > 0.2 || (gully && rr() < 0.25)) { y += h * 0.8; continue; }
      const ao = underLip(cx, yc + h * 0.3, uF) * (0.85 + 0.15 * rr()) * patch(cx, yc) * (gully ? 0.72 : 1), sb = -0.1 + 0.9 * plaster(cx, yc) * (rr() < 0.8 ? 1 : 0.4);
      addRock(cx, yc, zF + out - dep * 0.5, bw, h * (1 + rr() * 0.15), dep, (rr() - 0.5) * 0.5, -0.12 + (rr() - 0.5) * 0.2, (rr() - 0.5) * 0.22, sb, ao);
      if (rr() < 0.55) { const s = 0.35 + rr() * 0.35; addRock(cx + (rr() - 0.5) * W * 0.6, y + h * (0.2 + rr() * 0.7), zF + out + 0.2, W * s, h * s, dep * 0.5, (rr() - 0.5) * 0.8, (rr() - 0.5) * 0.4, (rr() - 0.5) * 0.4, sb, ao * 0.95); }
      y += h * (0.78 + rr() * 0.22);
    }
  }
  for (let i = 0; i < 40; i++) {
    const x = (rr() - 0.5) * 2 * 88, u = cliffU(x) - 7 - couloirBack(x) - 2 - 12 * rr() ** 1.5, z = MOUNTAIN.foot - u, gy = mountainHeight(x, z), s = (1 + 3 * rr() ** 2) * (Math.abs(x) < 45 ? 0.7 : 1);
    if (couloir(x) > 0.3) continue;
    addRock(x, gy - s * 0.1, z, s * (1 + rr() * 0.6), s * (0.55 + rr() * 0.5), s * (0.9 + rr() * 0.5), rr() * 6.3, (rr() - 0.5) * 0.5, (rr() - 0.5) * 0.5, 0.12, 0.85);
  }
  const mh = mountainHeight, tv = new THREE.Vector3(), nv = new THREE.Vector3(), bv = new THREE.Vector3();
  const addRib = (x: number, z: number, len: number, wid: number, hgt: number, sink: number, bias: number) => {
    const h = mh(x, z), gx = (mh(x + 2, z) - mh(x - 2, z)) / 4, gz = (mh(x, z + 2) - mh(x, z - 2)) / 4, g = Math.max(1e-3, Math.hypot(gx, gz));
    tv.set(gx / g, g, gz / g).normalize(); nv.set(-gx, 1, -gz).normalize(); bv.crossVectors(nv, tv).normalize();
    const m = new THREE.Matrix4().makeBasis(bv, nv, tv).scale(new THREE.Vector3(wid, hgt, len)).setPosition(x + nv.x * hgt * (0.5 - sink), h + nv.y * hgt * (0.5 - sink), z + nv.z * hgt * (0.5 - sink));
    rocks.push({ v: Math.floor(rr() * ROCKV.length), m, c: new THREE.Color(sideLit(x, h + hgt * 0.4, z), 0.5 + 0.5 * bias, 0.92) });
  };
  for (let gz = -440; gz < -258; gz += 5) for (let gx = -170; gx < 170; gx += 5) {
    const x = gx + rr() * 5, z = gz + rr() * 5, h = mh(x, z), sl = Math.hypot(mh(x + 2, z) - mh(x - 2, z), mh(x, z + 2) - mh(x, z - 2)) / 4;
    const lap = h - (rh(x + 6, z) + rh(x - 6, z) + rh(x, z + 6) + rh(x, z - 6)) / 4, pick = rr();
    if (h < 42 || faceU(z) < cliffU(x) + 26 || pick > 0.75 * smooth(0.75, 1.3, sl) * smooth(-0.3, 2.2, lap)) continue;
    // a rib of rock breaking through the snow along the crest, and loose blocks beside it
    addRib(x, z, 5 + rr() * 11, 2.2 + rr() * 4, 1.8 + rr() * 2.6, 0.55 + rr() * 0.2, -0.1);
    if (rr() < 0.3) { const s2 = 1.5 + rr() * 2.5; addRock(x + (rr() - 0.5) * 6, mh(x, z) - s2 * 0.2, z + (rr() - 0.5) * 6, s2 * (1 + rr() * 0.5), s2 * (0.6 + rr() * 0.4), s2, rr() * 6.3, (rr() - 0.5) * 0.6, (rr() - 0.5) * 0.6, -0.05, 0.9); }
  }
  const rockMat = alpine("alpine-rock", 1);
  ROCKV.forEach((g, v) => {
    const mine = rocks.filter((r) => r.v === v); if (!mine.length) return;
    const im = new THREE.InstancedMesh(g, rockMat, mine.length); im.name = "mountain rock"; im.frustumCulled = false;
    mine.forEach((r, i) => { im.setMatrixAt(i, r.m); im.setColorAt(i, r.c); });
    scene.add(im);
  });

  // ---- the slab, its crack, and puffs
  const fx: Vfx[] = [];
  const S = alpine("alpine-slab", 0.1), DARK = hazed(new THREE.MeshStandardMaterial({ color: "#aebbd2", roughness: 0.9, emissive: new THREE.Color("#121826") }), "hazed-std");
  // (transparent, so the ambient-occlusion pass leaves it out: it would draw a black line over anything in front of it)
  const crackMat = hazed(new THREE.MeshBasicMaterial({ color: "#121a2e", transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), "hazed-basic-t");
  let front: THREE.Group | null = null, ribbon: THREE.Mesh | null = null;
  const slab = slabPieces();
  if (p.slab !== false) {
    // always snow; where it is cut steep (the lip, the crown) it shows faint bands of older, greyer snow, and the hollow
    // under the lip is darker
    const vc = (g: THREE.BufferGeometry) => {
      const P = g.getAttribute("position"), N = g.getAttribute("normal"), c = new Float32Array(P.count * 3);
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), u = faceU(P.getZ(i)), ny = N.getY(i), steep = 1 - Math.abs(ny), d = y - mountainHeight(x, MOUNTAIN.foot - Math.max(u, cliffU(x) - 0.01));
        const band = 0.5 + 0.5 * Math.sin(d * 3.4 + 1.3 * Math.sin(x * 0.15) + 0.6 * Math.sin(d * 9.1));
        const k = (1 - smooth(0.25, 0.75, steep) * (0.06 + 0.12 * band) - 0.08 * smooth(0.4, 1, steep) * smooth(1.5, -1, d)) * (1 - 0.32 * smooth(-0.1, -0.6, ny));
        c[i * 3] = 1; c[i * 3 + 1] = 1; c[i * 3 + 2] = k;
      }
      g.setAttribute("color", new THREE.BufferAttribute(c, 3));
      return g;
    };
    front = new THREE.Group(); front.name = "mountainSlab";
    front.add(new THREE.Mesh(vc(slab.fg), S), new THREE.Mesh(slab.cf, DARK));
    const back = new THREE.Group(); back.name = "mountainSlabBack";
    back.add(new THREE.Mesh(vc(slab.bg), S), new THREE.Mesh(slab.cb, DARK), ...slab.sides.map((g) => new THREE.Mesh(vc(g), S)));
    // icicles hanging from the lip's curl, longest under the big lobes
    const iceGeo = new THREE.ConeGeometry(1, 1, 5, 1); iceGeo.rotateX(Math.PI); iceGeo.translate(0, -0.5, 0);
    const iceMat = hazed(new THREE.MeshStandardMaterial({ color: "#d3e3f6", roughness: 0.3, metalness: 0, emissive: new THREE.Color("#1c2740") }), "hazed-ice");
    const iceF: THREE.Matrix4[] = [], iceB: THREE.Matrix4[] = [], rI = rng(seed + 91);
    for (let x = -CORNICE + 1; x <= CORNICE - 1;) {
      x += 0.25 + rI() * 0.7;
      const s = slabAt(x); if (s.T < 0.5 || rI() > 0.8) continue;
      const o = slabOutline(x); let kmin = 0;
      for (let k = 0; k < o.length; k++) if (o[k].x < s.uc && o[k].y < o[kmin].y) kmin = k;
      const pt = o[Math.max(0, Math.min(o.length - 1, kmin + Math.round((rI() - 0.25) * 14)))];
      const L = (0.25 + 2.6 * rI() ** 2.3) * (0.35 + 0.65 * scallop(x)) * (0.4 + 0.6 * Math.min(1, s.T / 4)), rad = 0.05 + 0.08 * Math.sqrt(L);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, pt.y + 0.3, MOUNTAIN.foot - pt.x), q4.setFromEuler(eu.set((rI() - 0.5) * 0.12, rI() * 6.3, (rI() - 0.5) * 0.12)), new THREE.Vector3(rad, L + 0.3, rad));
      (Math.abs(x) < MOUNTAIN.slabHalf ? iceF : iceB).push(m);
    }
    for (const [list, grp] of [[iceF, front], [iceB, back]] as [THREE.Matrix4[], THREE.Group][]) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(iceGeo, iceMat, list.length); im.frustumCulled = false; list.forEach((m, i) => im.setMatrixAt(i, m)); grp.add(im);
    }
    scene.add(front, back);
    // the crack line on top: a dark ribbon, as long and as wide as the crack has opened
    const n = slab.xs.length, rg = new THREE.BufferGeometry();
    rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
    const ri: number[] = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; ri.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    rg.setIndex(ri);
    ribbon = new THREE.Mesh(rg, crackMat); ribbon.frustumCulled = false; ribbon.name = "mountainCrack";
    scene.add(ribbon);
  }
  const puffs = p.slab !== false && p.puffs !== false ? new PuffCloud(40) : null;
  if (puffs) scene.add(puffs.mesh);
  const r = rng(seed + 61);
  const crackPuffs = Array.from({ length: 16 }, (_, i) => ({ born: 0.1 + 0.85 * r(), x: (r() - 0.5) * 2 * MOUNTAIN.slabHalf * 0.85, lip: i % 2 === 1, rot: r() * 6.3, v: Math.floor(r() * 4), s: 0.5 + r() * 0.5 }));
  const crackAt = (f: number) => { const c = p.crack ?? 0; return typeof c === "number" ? c : smooth(c[0], c[1], f); };
  const crackSecs = (() => { const c = p.crack; return Array.isArray(c) ? Math.max(0.5, (c[1] - c[0]) / 30) : 3; })();
  const apply = (f: number, camera: THREE.PerspectiveCamera) => {
    let root: THREE.Object3D = scene; while (root.parent) root = root.parent;
    syncHaze(root);
    if (!front || !ribbon) return;
    const c = crackAt(f), slip = smooth(0.55, 1, c);
    // the front piece slips a little down its bed as the crack opens; the avalanche (updated before the set) may hand
    // over a matrix that tips it over the cliff (userData.tip), and hides it once it has broken up
    const tip = front.userData.tip as THREE.Matrix4 | null | undefined;
    front.matrixAutoUpdate = false;
    front.matrix.makeTranslation(0, -0.9 * slip, 1.3 * slip); if (tip) front.matrix.premultiply(tip);
    front.matrixWorldNeedsUpdate = true;
    // the ribbon: grows from the middle out, widens as it opens
    const L = MOUNTAIN.slabHalf * Math.min(1, c * 1.5), P = ribbon.geometry.getAttribute("position") as THREE.BufferAttribute;
    slab.xs.forEach((x, i) => {
      const { uk, top } = slabAt(x), u = uk + 0.45 * Math.sin(x * 1.7) + 0.3 * Math.sin(x * 3.1 + 1);
      const w = c <= 0 || Math.abs(x) >= L ? 0 : (0.7 + 3.3 * c) * Math.sqrt(1 - (x / L) ** 2) * (0.7 + 0.3 * Math.sin(x * 0.9));
      P.setXYZ(i * 2, x, top(u - w / 2) + 0.14, MOUNTAIN.foot - (u - w / 2)); P.setXYZ(i * 2 + 1, x, top(u + w / 2) + 0.14, MOUNTAIN.foot - (u + w / 2));
    });
    P.needsUpdate = true; ribbon.visible = c > 0 && !ribbon.userData.released;
    if (puffs) {
      const list: Puff[] = [];
      for (const q of crackPuffs) {
        const age = (c - q.born) * crackSecs; if (age <= 0 || Math.abs(q.x) > L + 2) continue;
        const s = slabAt(q.x), base: V3 = q.lip ? [q.x, s.yc + s.T * 0.4 - 7 * age * age, MOUNTAIN.foot - (s.uc - s.O) + 1.5 * age] : [q.x, s.top(s.uk) + 0.6 + 1.2 * age, MOUNTAIN.foot - s.uk + 0.6 * age];
        list.push({ x: base[0], y: base[1], z: base[2], r: q.s * (1.2 + 3.5 * (1 - Math.exp(-age / 1.1))) * (q.lip ? 1.4 : 1), a: smooth(0, 0.12, age) * (1 - smooth(0.5, 1.8, age)) * 0.75, rot: q.rot + age * 0.2, v: q.v, shade: 0.95 });
      }
      puffs.set(list, camera, f / 30);
    }
  };
  fx.push({ object: new THREE.Group(), update: apply });

  // ---- pines on the valley walls and the lower slopes of the mountain (far models, hazed)
  const density = p.trees ?? 1;
  if (density > 0) {
    const V = pineVariants().far, at: THREE.Matrix4[][] = V.map(() => []), rt = rng(seed + 71), cell = 7;
    for (let gz = -420; gz < 36; gz += cell) for (let gx = -300; gx < 300; gx += cell) {
      const x = gx + rt() * cell, z = gz + rt() * cell, h = mountainHeight(x, z);
      if (h < 2 || h > 80) continue;
      if (Math.abs(x) < 70 + 10 * Math.sin(z * 0.05) && z < -150) continue;   // the avalanche's track stays bare: a white chute through the forest
      const clump = fbm2(x * 0.025, z * 0.025, 79, 3), d = (0.15 + 0.85 * smooth(0.45, 0.62, clump)) * (1 - smooth(45, 80, h)) * density;
      if (rt() > d * 0.8) continue;
      const nx = (mountainHeight(x + 2, z) - mountainHeight(x - 2, z)) / 4, nz = (mountainHeight(x, z + 2) - mountainHeight(x, z - 2)) / 4;
      if (Math.hypot(nx, nz) > 1.0) continue;                                 // too steep: rock
      const sc = 0.6 + rt() * 0.55;
      at[Math.floor(rt() * V.length)].push(new THREE.Matrix4().makeRotationY(rt() * 6.3).scale(new THREE.Vector3(sc, sc * (0.9 + rt() * 0.25), sc)).setPosition(x, h - 0.4, z));
    }
    V.forEach((o, i) => instanceModel(scene, o, at[i], { material: (m) => hazed((m as THREE.MeshStandardMaterial).clone(), `hazed-pine-${m.uuid}`) }));
  }
  return fx;
};

