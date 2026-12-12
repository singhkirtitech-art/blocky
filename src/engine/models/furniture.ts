// Furniture for the narrator's home: kitchen table and chair, the bed, the nightstand, a chest of drawers, a wall shelf
// with books, picture frames, a rug and curtains. All hand-modelled in wood, cloth and brass; sizes are against the
// 5-stud avatar (a seat at 1.65, a table top at 2.75, a mattress top at 2.0, a door about 7.5).
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, toTexture } from "../tex/textures";
import { frameShape, Kit, type Profile, type V3 } from "./kit";
import { cloth, glass, metal, paint, wood } from "./mats";
import { capEnv, smooth01, surface } from "./props";
import { models, type Built } from "./registry";

// ---------------------------------------------------------------- materials
/** the same wood with its grain turned to run up and down (legs, posts, stiles): the kit's world UVs run grain along x / z */
const vCache = new Map<THREE.Material, THREE.Material>();
export const vertical = (m: THREE.Material) => {
  const hit = vCache.get(m); if (hit) return hit;
  const c = (m as THREE.MeshStandardMaterial).clone();
  for (const key of ["map", "normalMap", "roughnessMap"] as const) {
    const t = c[key]; if (!t) continue;
    const r = t.clone(); r.rotation = Math.PI / 2; r.needsUpdate = true; c[key] = r;
  }
  vCache.set(m, c);
  return c;
};
const woods = (color: string, seed = 7, scale = 3) => {
  const h = wood(color, { scale, seed, rough: 0.6 });
  return { h, v: vertical(h) };
};

/** a turned leg or post profile, bottom to top, scaled to height h (designed for 2.0) and thickness k */
const turned = (h: number, k = 1): Profile => ([
  [0, 0], [0.115, 0], [0.13, 0.03], [0.12, 0.07], [0.085, 0.12], [0.078, 0.3], [0.09, 0.5], [0.13, 0.75], [0.14, 0.9], [0.125, 1.05], [0.085, 1.2], [0.074, 1.36],
  [0.1, 1.44], [0.12, 1.48], [0.1, 1.53], [0.085, 1.6], [0.125, 1.72], [0.14, 1.8], [0.15, 1.94], [0.16, 2.0], [0, 2.0],
] as Profile).map(([r, y]) => [r * k, (y * h) / 2]);
/** a ball finial on a collar, bottom at 0 */
const finial = (s = 1): Profile => ([[0, 0], [0.12, 0], [0.12, 0.04], [0.07, 0.07], [0.065, 0.1], [0.11, 0.15], [0.14, 0.22], [0.13, 0.29], [0.09, 0.34], [0.04, 0.37], [0.025, 0.4], [0, 0.41]] as Profile)
  .map(([r, y]) => [r * s, y * s]);

// ---------------------------------------------------------------- kitchen table
export type TableParams = { length?: number; width?: number; height?: number; wood?: string; legWood?: string;
  /** a cloth runner down the middle (colour), hanging over both ends; absent = bare wood */ runner?: string; runnerAccent?: string };
/** a farmhouse table: a top of four planks with rounded edges over a stepped edge moulding, an apron with a bead,
 *  turned legs with square blocks where the apron is jointed in. Length along x. Origin: floor, centre. */
export const tableModel = (p: TableParams, seed: number): Built => {
  const k = new Kit(), L = p.length ?? 4.4, Wd = p.width ?? 2.6, H = p.height ?? 2.75, topT = 0.16, ov = 0.26;
  const top = woods(p.wood ?? "#8a5e3c", seed % 13 + 3), leg = woods(p.legWood ?? p.wood ?? "#7a5236", seed % 13 + 5);
  const n = 4, pw = Wd / n;
  for (let i = 0; i < n; i++) k.box([L, topT, pw - 0.02], top.h, { pos: [0, H - topT / 2, -Wd / 2 + pw * (i + 0.5)] }, 0.04);
  k.box([L - 0.12, 0.05, Wd - 0.12], top.h, { pos: [0, H - topT - 0.02, 0] }, 0.02);           // stepped edge under the top
  const lx = L / 2 - ov - 0.16, lz = Wd / 2 - ov - 0.16, ay = H - topT - 0.04, ah = 0.46;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.box([0.32, ah + 0.02, 0.32], leg.v, { pos: [sx * lx, ay - ah / 2, sz * lz] }, 0.02);      // the block the apron joins
    k.lathe(turned(ay - ah, 1.05), leg.v, { pos: [sx * lx, 0, sz * lz] }, 20);
  }
  for (const s of [-1, 1]) {
    k.box([2 * lx - 0.3, ah, 0.07], top.h, { pos: [0, ay - ah / 2, s * (lz + 0.1)] }, 0.015);
    k.box([0.07, ah, 2 * lz - 0.3], top.h, { pos: [s * (lx + 0.1), ay - ah / 2, 0] }, 0.015);
    k.cyl(0.028, 0.028, 2 * lx - 0.3, top.h, { pos: [0, ay - ah + 0.01, s * (lz + 0.13)], rot: [0, 0, 90] }, 8);
    k.cyl(0.028, 0.028, 2 * lz - 0.3, top.h, { pos: [s * (lx + 0.13), ay - ah + 0.01, 0], rot: [90, 0, 0] }, 8);
  }
  if (p.runner) {
    const C = cloth(p.runner, { pattern: "stripe", accent: p.runnerAccent ?? "#f4efe6", scale: 1.6 }), rw = 1.0, drop = 0.45, t = 0.016;
    k.box([L + 0.02, t, rw], C, { pos: [0, H + t / 2, 0] }, 0.006);
    for (const s of [-1, 1]) {
      k.box([t, drop, rw], C, { pos: [s * (L / 2 + t / 2 + 0.005), H - drop / 2 + 0.01, 0] }, 0.006);
      for (let i = 0; i < 14; i++) k.box([0.012, 0.09, 0.025], C, { pos: [s * (L / 2 + 0.012), H - drop - 0.035, -rw / 2 + 0.04 + (i * (rw - 0.08)) / 13] });
    }
  }
  return { object: k.build("table"), anchors: { top: [0, H + (p.runner ? 0.016 : 0), 0] } };
};
models.add("table", (p, seed) => tableModel(p as TableParams, seed));

// ---------------------------------------------------------------- kitchen chair
export type ChairParams = { wood?: string; cushion?: string };
/** a spindle-back kitchen chair: a saddle seat, turned front legs, back posts rising into the back with a curved top
 *  rail, a lower rail and three turned spindles, H stretchers. Faces +z (sit facing +z). Origin: floor, centre. */
export const chairModel = (p: ChairParams, seed: number): Built => {
  const k = new Kit(), W = woods(p.wood ?? "#7a5236", seed % 11 + 2), sy = 1.65, sw = 1.5, sd = 1.4;
  k.box([sw, 0.14, sd], W.h, { pos: [0, sy - 0.07, 0] }, 0.05);
  k.box([sw - 0.1, 0.05, sd - 0.12], W.h, { pos: [0, sy - 0.16, 0.02] }, 0.02);
  const fx = sw / 2 - 0.15, fz = sd / 2 - 0.15;
  for (const s of [-1, 1]) {
    k.lathe(turned(sy - 0.16, 0.8), W.v, { pos: [s * fx, 0, fz] }, 16);
    k.box([0.18, 3.75, 0.2], W.v, { pos: [s * fx, 3.75 / 2, -fz], rot: [-4, 0, 0] }, 0.04);   // back posts run up into the back
    k.lathe(finial(0.6), W.v, { pos: [s * fx, 3.74, -fz - 0.13] }, 12);
    k.cyl(0.04, 0.04, sd - 0.3, W.v, { pos: [s * fx, 0.55, 0], rot: [90, 0, 0] }, 8);
  }
  k.cyl(0.035, 0.035, 2 * fx, W.v, { pos: [0, 0.6, 0], rot: [0, 0, 90] }, 8);
  // back: curved top rail, a lower rail, three spindles
  const rail = (y: number, h: number) => {
    const s = new THREE.Shape(); s.moveTo(-fx, 0); s.quadraticCurveTo(0, -0.18, fx, 0); s.lineTo(fx, h); s.quadraticCurveTo(0, h - 0.18, -fx, h); s.lineTo(-fx, 0);
    k.extrude(s, 0.09, W.h, { pos: [0, y, -fz - 0.05 - (y - sy) * 0.07] }, 0.02);
  };
  rail(3.25, 0.38); rail(2.35, 0.16);
  for (const x of [-0.3, 0, 0.3]) k.lathe([[0.04, 0], [0.055, 0.2], [0.06, 0.5], [0.045, 0.75], [0.04, 0.85]], W.v, { pos: [x, 2.45, -fz + 0.02 - (2.9 - sy) * 0.07 - Math.abs(x) * 0.15], rot: [-4, 0, 0] }, 10);
  if (p.cushion) k.box([sw - 0.2, 0.12, sd - 0.25], cloth(p.cushion, { pattern: "check", scale: 1.2 }), { pos: [0, sy + 0.06, 0.04] }, 0.05);
  return { object: k.build("chair"), anchors: { seat: [0, sy, 0] } };
};
models.add("chair", (p, seed) => chairModel(p as ChairParams, seed));

// ---------------------------------------------------------------- soft furnishings
/** a cloth slab draped over a bed (duvet, folded sheet, throw): flat across the top at yTop (its centre), rounding over
 *  the mattress edge and hanging down both sides to `hem`, from z0 to z1. Quilting puffs the top; the hanging sides
 *  fall in soft folds that deepen towards the hem and flare out over the bed rail below `flare`. */
type Drape = { halfW: number; yTop: number; th: number; hem: number; z0: number; z1: number; rc: number; quilt?: number; cell?: number; folds?: number; flare?: number; flareAmt?: number; seed: number };
const drapeGeo = (d: Drape) => {
  const D = d.yTop - d.rc - d.hem, arc = (Math.PI / 2) * d.rc, T = 2 * (d.halfW - d.rc), Lt = 2 * D + 2 * arc + T, ph = d.seed * 1.7;
  const N = d.quilt ? 64 : 44, NV = Math.max(8, Math.round(Math.abs(d.z1 - d.z0) / (d.quilt ? 0.12 : 0.16)));
  const cell = d.cell ?? 0.85, X = d.halfW;
  // centreline point and outward normal at distance s * Lt from the left hem
  const at = (s: number): [number, number, number, number, number] => { // x, y, nx, ny, depth below the top (0 on top)
    let q = s * Lt;
    if (q < D) return [-X, d.hem + q, -1, 0, D - q];
    q -= D;
    if (q < arc) { const a = Math.PI - (q / arc) * (Math.PI / 2); return [-X + d.rc + Math.cos(a) * d.rc, d.yTop - d.rc + Math.sin(a) * d.rc, Math.cos(a), Math.sin(a), 0]; }
    q -= arc;
    if (q < T) return [-X + d.rc + q, d.yTop, 0, 1, 0];
    q -= T;
    if (q < arc) { const a = Math.PI / 2 - (q / arc) * (Math.PI / 2); return [X - d.rc + Math.cos(a) * d.rc, d.yTop - d.rc + Math.sin(a) * d.rc, Math.cos(a), Math.sin(a), 0]; }
    q -= arc;
    return [X, d.yTop - d.rc - q, 1, 0, q];
  };
  return surface(2 * N, NV, (u, v) => {
    const outer = u < 0.5, s = outer ? u * 2 : 2 - u * 2, z = d.z0 + v * (d.z1 - d.z0);
    const [x, y, nx, ny, depth] = at(s), k = depth / Math.max(0.01, D);
    const env = capEnv(s, 0.025) * capEnv(v, 0.035);
    let off = (outer ? 1 : -1) * (d.th / 2) * env;
    if (outer && ny > 0.7 && d.quilt) { // quilted puffs between stitch lines
      const qx = Math.abs(Math.sin((Math.PI * (x + X)) / cell)), qz = Math.abs(Math.sin((Math.PI * (z - d.z0)) / cell));
      off += d.quilt * Math.sqrt(qx * qz) * env;
    }
    const fold = (d.folds ?? 0.05) * k * (Math.sin(z * 2.6 + ph + (nx > 0 ? 1.3 : 0)) * 0.7 + Math.sin(z * 5.3 + ph * 2) * 0.3);
    const flare = d.flare !== undefined ? (d.flareAmt ?? 0.2) * smooth01(d.flare, d.hem, y) : 0;
    const out = off + fold + flare * Math.abs(nx);
    const yy = y + (depth > 0 ? 0.04 * Math.sin(z * 1.9 + ph) * k : 0);
    return [x + nx * out, yy + ny * out, z];
  }, { closeU: true, flip: true });
};
/** a plump pillow: lens-shaped section, pinched corners, a piped seam round the edge. Size [w, h, d]; centred. */
const pillowGeo = (w: number, h: number, d: number, side: 1 | -1) => surface(18, 14, (u, v) => {
  const s = u * 2 - 1, t = v * 2 - 1;
  const x = s * (w / 2) * (1 - 0.07 * (1 - t * t)), z = t * (d / 2) * (1 - 0.07 * (1 - s * s));
  const y = side * (h / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), 0.5);
  return [x, y, z];
}, { flip: side > 0 });
const pillow = (k: Kit, m: THREE.Material, size: V3, x: THREE.Matrix4) => {
  const [w, h, d] = size;
  k.add(pillowGeo(w, h, d, 1), m, x); k.add(pillowGeo(w, h, d, -1), m, x);
  const pts: V3[] = [];
  for (let i = 0; i <= 48; i++) { // the seam: round the pinched rectangle
    const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.25), sz = Math.sign(s) * Math.pow(Math.abs(s), 0.25);
    pts.push([sx * (w / 2) * (1 - 0.07 * (1 - sz * sz)), 0, sz * (d / 2) * (1 - 0.07 * (1 - sx * sx))]);
  }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), true), 96, 0.025, 5, true), m, x);
};
const mat4 = (pos: V3, rot: V3 = [0, 0, 0]) => new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot.map((d) => (d * Math.PI) / 180) as V3))), new THREE.Vector3(1, 1, 1));

// ---------------------------------------------------------------- bed
export type BedParams = { width?: number; length?: number; wood?: string; sheet?: string; /** colour, or "none" for a bare made-up mattress */ duvet?: string; duvetDark?: string; pillow?: string;
  /** a folded throw over the foot of the bed (colour; "" for none) and its stripe */ throw?: string; throwAccent?: string; /** a small square cushion */ cushion?: string };
/** a wooden bed: headboard and footboard with turned feet, square posts, moulded caps and ball finials, an arched top
 *  rail and moulded panels; side rails; a rounded mattress in its fitted sheet; a quilted duvet hanging over the sides
 *  with the top sheet folded back over it; two plump pillows, a cushion and a throw at the foot.
 *  Length along z, headboard at -z (its back face at z = -length/2). Origin: floor, footprint centre. */
export const bedModel = (p: BedParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), W = p.width ?? 5, L = p.length ?? 7.6, s = 0.38, Wd = woods(p.wood ?? "#6a4630", seed % 9 + 4);
  const px = W / 2 - s / 2, zH = -L / 2 + s / 2, zF = L / 2 - s / 2, inner = W - 2 * s;
  const post = (x: number, z: number, h: number) => {
    k.lathe([[0, 0], [0.15, 0], [0.17, 0.04], [0.15, 0.12], [0.13, 0.2], [0.17, 0.3], [0.19, 0.34], [0, 0.34]], Wd.v, { pos: [x, 0, z] }, 20); // turned bun foot
    k.box([s, h - 0.34, s], Wd.v, { pos: [x, 0.34 + (h - 0.34) / 2, z] }, 0.03);
    k.box([s + 0.1, 0.07, s + 0.1], Wd.h, { pos: [x, h + 0.035, z] }, 0.025);
    k.box([s + 0.02, 0.06, s + 0.02], Wd.h, { pos: [x, h + 0.1, z] }, 0.02);
    k.lathe(finial(1.05), Wd.v, { pos: [x, h + 0.13, z] }, 20);
  };
  const panelled = (z: number, y0: number, y1: number, face: 1 | -1, arch: number) => {
    const ph = y1 - y0, railH = 0.34;
    k.box([inner, railH, 0.22], Wd.h, { pos: [0, y0 + railH / 2, z] }, 0.03);                  // bottom rail
    const sh = new THREE.Shape(); // top rail with a gently arched top
    sh.moveTo(-inner / 2, 0); sh.lineTo(inner / 2, 0); sh.lineTo(inner / 2, railH + 0.06); sh.quadraticCurveTo(0, railH + 0.06 + arch * 2, -inner / 2, railH + 0.06); sh.lineTo(-inner / 2, 0);
    k.extrude(sh, 0.2, Wd.h, { pos: [0, y1 - railH, z - 0.1] }, 0.025, 24);
    const pz = z + face * 0.0, panelH = ph - 2 * railH;
    k.box([inner, panelH + 0.04, 0.08], Wd.h, { pos: [0, y0 + railH + panelH / 2, pz] });       // recessed panel
    const n = 2, fw = inner / n - 0.24, fh = panelH - 0.26;
    for (let i = 0; i < n; i++) {                                                               // applied mouldings
      const x = -inner / 2 + (inner / n) * (i + 0.5);
      k.extrude(frameShape(fw, fh, 0.08, 0.04), 0.04, Wd.h, { pos: [x, y0 + railH + panelH / 2, pz + face * 0.04 + (face < 0 ? -0.04 : 0)] }, 0.015);
      k.box([fw - 0.3, fh - 0.3, 0.05], Wd.h, { pos: [x, y0 + railH + panelH / 2, pz + face * 0.04] }, 0.04);   // raised field
    }
  };
  // headboard (its face looks to +z) and footboard (its outside looks to +z too; the bed side sees its back)
  for (const x of [-px, px]) { post(x, zH, 4.25); post(x, zF, 2.45); }
  panelled(zH, 1.05, 3.95, 1, 0.18);
  panelled(zF, 0.75, 2.4, 1, 0.06);
  // side rails with a bead along the top
  const railL = L - 2 * s;
  for (const x of [-px, px]) {
    k.box([0.16, 0.5, railL], Wd.h, { pos: [x, 0.95, 0] }, 0.025);
    k.cyl(0.035, 0.035, railL, Wd.h, { pos: [x + Math.sign(x) * 0.07, 1.2, 0], rot: [90, 0, 0] }, 8);
  }
  // mattress in its fitted sheet, on slats inside the rails
  const sheet = cloth(p.sheet ?? "#e8e2f0", { scale: 1.2 }), mTop = 2.0, mHalf = inner / 2 - 0.02, mz0 = -L / 2 + s + 0.02, mz1 = L / 2 - s - 0.02;
  k.box([inner - 0.04, mTop - 1.08, mz1 - mz0], sheet, { pos: [0, (mTop + 1.08) / 2, (mz0 + mz1) / 2] }, 0.17);
  // duvet: quilted, from below the pillows to the foot, hanging over both sides
  const td = 0.22, dz0 = mz0 + 1.85, bare = p.duvet === "none"; // "none": just the made-up mattress (a Blender quilt goes on top)
  const duvet = cloth(bare ? "#8a7aa8" : p.duvet ?? "#8a7aa8", { scale: 1.6, dark: p.duvetDark });
  const dHalf = mHalf + td / 2 + 0.03, dTop = mTop + td / 2 + 0.01;
  if (!bare) k.add(drapeGeo({ halfW: dHalf, yTop: dTop, th: td, hem: 1.28, z0: dz0, z1: mz1 - 0.02, rc: 0.17 + td / 2 + 0.03, quilt: 0.06, cell: 0.82, folds: 0.045, seed }), duvet);
  // the top sheet folded back over the duvet's head end
  const tf = 0.09;
  if (!bare) k.add(drapeGeo({ halfW: dHalf + td / 2 + tf / 2 + 0.07, yTop: dTop + td / 2 + tf / 2 + 0.065, th: tf, hem: 1.5, z0: dz0 - 0.08, z1: dz0 + 0.75, rc: 0.4, folds: 0.02, seed: seed + 1 }), sheet);
  // pillows leaning back on the headboard, a cushion in front
  const pil = cloth(p.pillow ?? "#ece6f4", { scale: 1.0 });
  for (const sx of [-1, 1]) pillow(k, pil, [2.0, 0.56, 1.2], mat4([sx * 1.06, mTop + 0.3, mz0 + 0.5], [24, sx * (2 + r() * 3), sx * 1.5]));
  if (p.cushion !== "") pillow(k, cloth(p.cushion ?? "#5a4a7a", { pattern: "check", accent: "#7a6a9a", scale: 0.8 }), [0.95, 0.34, 0.95], mat4([0.25, mTop + 0.45, mz0 + 1.2], [65, -8, 4]));
  // throw folded over the foot
  if (p.throw !== "" && !bare) {
    const thr = cloth(p.throw ?? "#4a3a5a", { pattern: "stripe", accent: p.throwAccent ?? "#c8b8e0", scale: 2.2 }), tt = 0.07;
    k.add(drapeGeo({ halfW: dHalf + td / 2 + tt / 2 + 0.17, yTop: dTop + td / 2 + 0.06 + tt / 2 + 0.02, th: tt, hem: 0.9, z0: mz1 - 1.75, z1: mz1 - 0.45, rc: 0.5, folds: 0.05, seed: seed + 2 }), thr);
  }
  return { object: k.build("bed"), anchors: { pillow: [0, mTop + 0.6, mz0 + 0.7], head: [0, 4.6, -L / 2] } };
};
models.add("bed", (p, seed) => bedModel(p as BedParams, seed));

// ---------------------------------------------------------------- nightstand
export type NightstandParams = { width?: number; depth?: number; height?: number; wood?: string; knob?: string; /** books on the open shelf */ books?: boolean };
/** a bedside table: an overhanging top over a cove moulding, a carcass with a drawer (raised field, brass knob), an
 *  open shelf with two books, a shaped apron and four tapered legs. Faces +z. Origin: floor, centre. Anchor "top". */
export const nightstandModel = (p: NightstandParams, seed: number): Built => {
  const k = new Kit(), W = p.width ?? 2.0, D = p.depth ?? 1.7, H = p.height ?? 2.4, Wd = woods(p.wood ?? "#6a4a36", seed % 7 + 6);
  const brass = metal(p.knob ?? "#c8a050", 0.3, 0.7);
  k.box([W + 0.12, 0.1, D + 0.1], Wd.h, { pos: [0, H - 0.05, 0.02] }, 0.035);
  k.box([W + 0.02, 0.06, D + 0.0], Wd.h, { pos: [0, H - 0.13, 0.0] }, 0.025);
  const legH = 0.42, cy0 = legH, cy1 = H - 0.16, ch = cy1 - cy0, t = 0.09;
  for (const sx of [-1, 1]) k.box([t, ch, D - 0.04], Wd.v, { pos: [sx * (W / 2 - t / 2), cy0 + ch / 2, 0] }, 0.02);
  k.box([W - 2 * t, ch, 0.05], Wd.v, { pos: [0, cy0 + ch / 2, -D / 2 + 0.05] });
  k.box([W - 2 * t + 0.02, 0.08, D - 0.08], Wd.h, { pos: [0, cy0 + 0.04, 0] }, 0.015);
  // drawer
  const dy0 = cy1 - 0.62, dh = 0.56;
  k.box([W - 0.08, 0.07, D - 0.06], Wd.h, { pos: [0, dy0 - 0.03, 0.0] }, 0.02);                    // rail under the drawer
  k.box([W - 2 * t - 0.03, dh, 0.07], Wd.h, { pos: [0, dy0 + 0.03 + dh / 2, D / 2 - 0.035] }, 0.02);
  k.box([W - 2 * t - 0.4, dh - 0.22, 0.05], Wd.h, { pos: [0, dy0 + 0.03 + dh / 2, D / 2 + 0.0] }, 0.05);
  k.lathe([[0, 0], [0.05, 0], [0.04, 0.04], [0.035, 0.07], [0.08, 0.1], [0.085, 0.14], [0.05, 0.17], [0, 0.175]], brass, { pos: [0, dy0 + 0.03 + dh / 2, D / 2 + 0.02], rot: [90, 0, 0] }, 16);
  // open shelf: two books lying one on the other
  if (p.books !== false) {
    const r = rng(seed + 3), cols = ["#7a2a32", "#2a4a6a", "#3a5a3a"], y = cy0 + 0.08;
    let yy = y;
    for (let i = 0; i < 2; i++) {
      const bw = 0.95 - i * 0.12, bd = 0.7 - i * 0.06, bt = 0.13 + r() * 0.04;
      book(k, [bt, bw, bd], cols[i], [-(W / 2) + 0.25 + bw / 2 + r() * 0.08, yy + bt / 2, 0.12], [0, (r() - 0.5) * 12, 90], seed + i);
      yy += bt;
    }
  }
  // shaped apron and tapered legs
  const ap = new THREE.Shape(), aw = W - 0.3;
  ap.moveTo(-aw / 2, 0.18); ap.lineTo(aw / 2, 0.18); ap.lineTo(aw / 2, 0.02); ap.quadraticCurveTo(aw / 4, 0.02, 0.15, -0.0); ap.quadraticCurveTo(0, -0.08, -0.15, 0.0); ap.quadraticCurveTo(-aw / 4, 0.02, -aw / 2, 0.02); ap.lineTo(-aw / 2, 0.18);
  k.extrude(ap, 0.06, Wd.h, { pos: [0, legH - 0.18, D / 2 - 0.09] }, 0.012);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl(0.09, 0.055, legH + 0.02, Wd.v, { pos: [sx * (W / 2 - 0.11), (legH + 0.02) / 2, sz * (D / 2 - 0.11)], rot: [0, 45, 0] }, 4);
  return { object: k.build("nightstand"), anchors: { top: [0, H, 0] } };
};
models.add("nightstand", (p, seed) => nightstandModel(p as NightstandParams, seed));

/** one book: cloth-bound covers with a rounded spine, a cream page block, two gilt bands on the spine.
 *  size [thickness, height, depth] before rotation; the spine faces +z before rotation. */
const book = (k: Kit, size: V3, color: string, pos: V3, rot: V3, seed: number) => {
  const [t, h, d] = size, x = mat4(pos, rot), cover = paint(color, 0.7), pages = paint("#efe6cf", 0.9), gilt = paint("#d8b458", 0.35, 0.5);
  const at = (q: V3) => new THREE.Matrix4().multiplyMatrices(x, mat4(q));
  k.add(new THREE.BoxGeometry(t, h, d - 0.02), cover, at([0, 0, -0.01]));
  k.add(new THREE.CylinderGeometry(t / 2, t / 2, h, 10, 1), cover, at([0, 0, d / 2 - 0.03]));
  k.add(new THREE.BoxGeometry(t - 0.035, h - 0.035, d - 0.03), pages, at([0, 0, -0.025]).multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.008)));
  if (hashBit(seed)) for (const yy of [-h * 0.32, h * 0.32]) k.add(new THREE.CylinderGeometry(t / 2 + 0.006, t / 2 + 0.006, 0.025, 10, 1), gilt, at([0, yy, d / 2 - 0.03]));
};
const hashBit = (n: number) => ((n * 2654435761) >>> 0) % 3 !== 0;

// ---------------------------------------------------------------- chest of drawers
export type DresserParams = { width?: number; depth?: number; height?: number; wood?: string; knob?: string };
/** a chest of drawers: two small drawers over three long ones, each with a moulded edge and knobs, a top with a
 *  rounded overhang, a plinth on bracket feet. Faces +z. Origin: floor, centre. Anchor "top". */
export const dresserModel = (p: DresserParams, seed: number): Built => {
  const k = new Kit(), W = p.width ?? 3.0, D = p.depth ?? 1.5, H = p.height ?? 3.0, Wd = woods(p.wood ?? "#6a4a36", seed % 7 + 8), brass = metal(p.knob ?? "#c8a050", 0.3, 0.7);
  k.box([W + 0.14, 0.12, D + 0.1], Wd.h, { pos: [0, H - 0.06, 0.03] }, 0.045);
  k.box([W + 0.02, 0.06, D + 0.02], Wd.h, { pos: [0, H - 0.15, 0.0] }, 0.025);
  const y0 = 0.42, y1 = H - 0.18;
  k.box([W, y1 - y0, D], Wd.v, { pos: [0, (y0 + y1) / 2, 0] }, 0.03);
  k.box([W + 0.08, 0.14, D + 0.06], Wd.h, { pos: [0, y0 - 0.02, 0.01] }, 0.03);                     // plinth moulding
  const foot = (m: number) => { const f = new THREE.Shape(); f.moveTo(0, 0); f.lineTo(0.36 * m, 0); f.quadraticCurveTo(0.12 * m, 0.08, 0.1 * m, 0.36); f.lineTo(0, 0.36); f.lineTo(0, 0); return f; };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                                                 // bracket feet
    k.extrude(foot(-sx), 0.12, Wd.h, { pos: [sx * (W / 2 + 0.03), 0, sz > 0 ? D / 2 - 0.1 : -D / 2 - 0.02] }, 0.012);
    k.extrude(foot(sz), 0.12, Wd.h, { pos: [sx > 0 ? W / 2 - 0.09 : -W / 2 - 0.03, 0, sz * (D / 2 + 0.02)], rot: [0, 90, 0] }, 0.012);
  }
  const front = D / 2, rows = [[2, 0.5], [1, 0.62], [1, 0.66], [1, 0.7]] as const, gap = 0.07;
  let y = y1 - gap;
  for (const [n, h] of rows) {
    const w = (W - 0.16 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + 0.08 + w / 2 + i * (w + gap);
      k.box([w, h, 0.07], Wd.h, { pos: [x, y - h / 2, front + 0.02] }, 0.03);
      k.box([w - 0.16, h - 0.16, 0.04], Wd.h, { pos: [x, y - h / 2, front + 0.06] }, 0.04);
      for (const kx of n === 1 ? [-w * 0.27, w * 0.27] : [0]) k.lathe([[0, 0], [0.045, 0], [0.035, 0.04], [0.03, 0.06], [0.07, 0.09], [0.075, 0.12], [0.045, 0.15], [0, 0.155]], brass, { pos: [x + kx, y - h / 2, front + 0.07], rot: [90, 0, 0] }, 14);
    }
    y -= h + gap;
  }
  return { object: k.build("dresser"), anchors: { top: [0, H, 0] } };
};
models.add("dresser", (p, seed) => dresserModel(p as DresserParams, seed));

// ---------------------------------------------------------------- wall shelf with books
export type ShelfParams = { length?: number; depth?: number; wood?: string; /** how many books stand on it */ books?: number; palette?: string[] };
/** a wall shelf: a moulded board on two shaped brackets, with a row of books (some leaning), a small stack lying flat
 *  and a little jar. Origin: the middle of the board's top surface at the wall (the shelf reaches out to +z). */
export const shelfModel = (p: ShelfParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), L = p.length ?? 3.2, D = p.depth ?? 0.8, Wd = woods(p.wood ?? "#7a5236", seed % 7 + 9);
  k.box([L, 0.1, D], Wd.h, { pos: [0, -0.05, D / 2] }, 0.03);
  k.box([L - 0.06, 0.04, 0.08], Wd.h, { pos: [0, -0.11, D - 0.06] }, 0.015);
  const br = new THREE.Shape(); br.moveTo(0, 0); br.lineTo(D * 0.85, 0); br.quadraticCurveTo(D * 0.5, -0.12, D * 0.18, -0.55); br.lineTo(0, -0.62); br.lineTo(0, 0);
  for (const sx of [-1, 1]) k.extrude(br, 0.09, Wd.h, { pos: [sx * (L / 2 - 0.35) + 0.045, -0.1, 0], rot: [0, -90, 0] }, 0.012);
  const pal = p.palette ?? ["#7a2a32", "#2a4a6a", "#3a5a3a", "#8a6a2a", "#4a2a5a", "#a84a3a", "#2a5a5a", "#5a3a2a"];
  let x = -L / 2 + 0.15;
  const n = p.books ?? 11, stackAt = Math.floor(n * 0.62);
  for (let i = 0; i < n && x < L / 2 - 0.3; i++) {
    const c = pal[Math.floor(r() * pal.length)];
    if (i === stackAt) { // a stack lying flat
      let yy = 0;
      for (let j = 0; j < 3; j++) { const bt = 0.1 + r() * 0.05; book(k, [bt, 0.8 - j * 0.07, 0.6 - j * 0.04], pal[Math.floor(r() * pal.length)], [x + 0.4, yy + bt / 2, D / 2 - 0.02], [0, (r() - 0.5) * 14, 90], seed + 40 + j); yy += bt; }
      x += 0.8; continue;
    }
    const t = 0.13 + r() * 0.12, h = 0.62 + r() * 0.36, d = 0.5 + r() * 0.16, lean = i === n - 1 || r() < 0.12 ? -14 - r() * 8 : 0;
    const lx = lean ? x + Math.sin((-lean * Math.PI) / 180) * h * 0.5 : x + t / 2;
    book(k, [t, h, d], c, [lx, Math.cos((lean * Math.PI) / 180) * h / 2 + 0.002, d / 2 + 0.05], [0, 0, lean], seed + i);
    x += t + 0.012 + (lean ? h * 0.3 : 0);
  }
  // a small glass jar with a cork at the end
  if (x < L / 2 - 0.3) {
    k.lathe([[0, 0], [0.13, 0], [0.15, 0.04], [0.15, 0.3], [0.11, 0.36], [0.1, 0.4], [0, 0.4]], glass("#b8d0c8", 0.5), { pos: [L / 2 - 0.25, 0, D / 2] }, 18);
    k.cyl(0.085, 0.09, 0.1, paint("#a8885a", 0.9), { pos: [L / 2 - 0.25, 0.43, D / 2] }, 12);
  }
  return { object: k.build("shelf") };
};
models.add("shelf", (p, seed) => shelfModel(p as ShelfParams, seed));

// ---------------------------------------------------------------- picture frame
export type PictureParams = { width?: number; height?: number; frame?: string; /** what the picture shows */ picture?: "hills" | "moon" | "flowers"; seed?: number };
const pictureCache = new Map<string, THREE.Material>();
const pictureMat = (kind: string, seed: number) => {
  const key = `${kind} ${seed}`, hit = pictureCache.get(key); if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 320), r = rng(seed);
  const sky = ctx.createLinearGradient(0, 0, 0, 320);
  if (kind === "moon") { sky.addColorStop(0, "#1c2450"); sky.addColorStop(1, "#5a5a8a"); } else { sky.addColorStop(0, "#8ab4e0"); sky.addColorStop(1, "#f0e0c0"); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 256, 320);
  if (kind === "flowers") { // a vase of flowers on a table
    ctx.fillStyle = "#e8dcc4"; ctx.fillRect(0, 0, 256, 320); ctx.fillStyle = "#b89a70"; ctx.fillRect(0, 230, 256, 90);
    ctx.fillStyle = "#4a6a8a"; ctx.beginPath(); ctx.ellipse(128, 210, 38, 48, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(108, 150, 40, 20);
    for (let i = 0; i < 9; i++) { const x = 70 + r() * 116, y = 50 + r() * 90; ctx.strokeStyle = "#3a6a3a"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(128, 160); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = ["#e85a6a", "#f2c84a", "#f4f0f0", "#c86ad8"][i % 4]; ctx.beginPath(); ctx.arc(x, y, 12 + r() * 8, 0, Math.PI * 2); ctx.fill(); }
  } else {
    if (kind === "moon") { ctx.fillStyle = "#f4f0d8"; ctx.beginPath(); ctx.arc(180, 80, 30, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.fillStyle = "#fff4c8"; ctx.beginPath(); ctx.arc(70, 90, 24, 0, Math.PI * 2); ctx.fill(); }
    const hill = (y: number, c: string, a: number) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, 320); for (let x = 0; x <= 256; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.02 + a) * 22 + Math.sin(x * 0.05 + a * 2) * 8); ctx.lineTo(256, 320); ctx.fill(); };
    hill(190, kind === "moon" ? "#2a3050" : "#7aa060", r() * 6); hill(230, kind === "moon" ? "#1a2038" : "#5a8a48", r() * 6);
    ctx.fillStyle = kind === "moon" ? "#2a2030" : "#c8a890"; ctx.fillRect(150, 215, 46, 34); ctx.fillStyle = "#8a3a2a"; ctx.beginPath(); ctx.moveTo(144, 217); ctx.lineTo(173, 192); ctx.lineTo(202, 217); ctx.fill();
    ctx.fillStyle = kind === "moon" ? "#f2c26a" : "#4a3a30"; ctx.fillRect(164, 225, 10, 10);
  }
  const m = new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.85 });
  pictureCache.set(key, m);
  return m;
};
/** a framed picture: a moulded wooden frame with a gilt slip, a cream mount, the picture and a pane of glass.
 *  Origin: the back centre (on the wall), facing +z. */
export const pictureModel = (p: PictureParams, seed: number): Built => {
  const k = new Kit(), w = p.width ?? 1.4, h = p.height ?? 1.7, F = paint(p.frame ?? "#3a2a22", 0.5), gilt = paint("#c8a050", 0.35, 0.55);
  k.extrude(frameShape(w, h, 0.16, 0.02), 0.08, F, { pos: [0, 0, 0.01] }, 0.03);
  k.extrude(frameShape(w - 0.3, h - 0.3, 0.035), 0.03, gilt, { pos: [0, 0, 0.05] }, 0.01);
  k.box([w - 0.32, h - 0.32, 0.02], paint("#efe6d2", 0.9), { pos: [0, 0, 0.04] });
  const pw = w - 0.62, ph = h - 0.62;
  k.add(new THREE.PlaneGeometry(pw, ph), pictureMat(p.picture ?? "hills", p.seed ?? seed), { pos: [0, 0.02, 0.052] });
  k.box([w - 0.3, h - 0.3, 0.005], glass("#dfe8f0", 0.12), { pos: [0, 0, 0.075] });
  return { object: k.build("picture") };
};
models.add("picture", (p, seed) => pictureModel(p as PictureParams, seed));

// ---------------------------------------------------------------- rug
export type RugParams = { width?: number; depth?: number; color?: string; accent?: string; border?: string; fringe?: string };
const rugCache = new Map<string, THREE.Material>();
const rugMat = (p: RugParams, seed: number) => {
  const key = JSON.stringify(p) + seed, hit = rugCache.get(key); if (hit) return hit;
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(seed), fg = p.color ?? "#7a2a32", ac = p.accent ?? "#d8b878", bd = p.border ?? "#2a3050";
  ctx.fillStyle = bd; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = ac; ctx.fillRect(22, 22, S - 44, S - 44);
  ctx.fillStyle = bd; ctx.fillRect(30, 30, S - 60, S - 60);
  for (let i = 0; i < 24; i++) { const t = (i + 0.5) / 24; for (const [x, y] of [[t * S, 46], [t * S, S - 46], [46, t * S], [S - 46, t * S]]) { ctx.fillStyle = i % 2 ? ac : fg; ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.fill(); } }
  ctx.fillStyle = ac; ctx.fillRect(64, 64, S - 128, S - 128);
  ctx.fillStyle = fg; ctx.fillRect(70, 70, S - 140, S - 140);
  ctx.fillStyle = ac; ctx.beginPath(); ctx.moveTo(S / 2, 120); ctx.lineTo(S - 150, S / 2); ctx.lineTo(S / 2, S - 120); ctx.lineTo(150, S / 2); ctx.fill();
  ctx.fillStyle = bd; ctx.beginPath(); ctx.moveTo(S / 2, 150); ctx.lineTo(S - 180, S / 2); ctx.lineTo(S / 2, S - 150); ctx.lineTo(180, S / 2); ctx.fill();
  ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(S / 2, S / 2, 46, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(S / 2, S / 2, 20, 0, Math.PI * 2); ctx.fill();
  for (const [x, y] of [[110, 110], [S - 110, 110], [110, S - 110], [S - 110, S - 110]]) { ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = bd; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill(); }
  const img = ctx.getImageData(0, 0, S, S); // wool: a fine speckle and a little wear
  for (let i = 0; i < S * S; i++) { const n = 0.86 + r() * 0.22; img.data[i * 4] *= n; img.data[i * 4 + 1] *= n; img.data[i * 4 + 2] *= n; }
  ctx.putImageData(img, 0, 0);
  const m = new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 1 });
  rugCache.set(key, m);
  return m;
};
/** a woven rug: a patterned pile with a border and centre medallion, bound edges, fringe tassels at both short ends.
 *  Length along x. Origin: floor, centre. */
export const rugModel = (p: RugParams, seed: number): Built => {
  const k = new Kit(), w = p.width ?? 8, d = p.depth ?? 5.5, t = 0.04;
  const g = new THREE.BoxGeometry(w, t, d);
  k.add(g, rugMat(p, seed), { pos: [0, t / 2, 0] });
  const fr = cloth(p.fringe ?? "#e8dcc0", { scale: 0.5 }), n = Math.round(d / 0.12);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const z = -d / 2 + 0.06 + (i * (d - 0.12)) / (n - 1), len = 0.22 + ((i * 7) % 5) * 0.015;
    k.box([len, 0.015, 0.04], fr, { pos: [s * (w / 2 + len / 2 - 0.01), 0.01, z], rot: [0, ((i * 13) % 9) - 4, 0] });
  }
  k.castShadow = false;
  return { object: k.build("rug") };
};
models.add("rug", (p, seed) => rugModel(p as RugParams, seed));

// ---------------------------------------------------------------- curtains
export type CurtainParams = { width?: number; drop?: number; color?: string; /** the height (from the top) where a tie-back gathers it, 0 = hangs straight */ tie?: number; side?: 1 | -1 };
/** one curtain panel hanging in pleats from its top (y = 0, down to -drop), gathered by a tie-back towards `side`
 *  (along x), with a heading tape and a cord. Faces +z. Origin: the middle of its top edge. */
export const curtainModel = (p: CurtainParams, seed: number): Built => {
  const k = new Kit(), w = p.width ?? 1.6, drop = p.drop ?? 6, tie = p.tie ?? drop * 0.58, side = p.side ?? 1, C = cloth(p.color ?? "#5a3a5a", { scale: 1.5 });
  const pleat = 0.32, ph = seed * 0.37;
  k.add(surface(Math.round((w / pleat) * 8), 30, (u, v) => {
    const y = -v * drop, gather = tie > 0 ? 1 - 0.62 * Math.exp(-(((y + tie) / (drop * 0.22)) ** 2)) : 1;
    const x0 = (u - 0.5) * w, x = x0 * gather + side * (1 - gather) * w * 0.32;
    const amp = 0.09 * (1 + (1 - gather) * 1.6) * (0.85 + 0.15 * Math.sin(u * 7 + ph));
    const z = amp * Math.sin((x0 / pleat) * Math.PI * 2 + ph) + 0.03 * v;
    return [x, y, z];
  }, { flip: true }), C);
  k.box([w + 0.04, 0.12, 0.05], C, { pos: [0, -0.06, 0] }, 0.02);                    // heading tape
  if (tie > 0) k.add(new THREE.TorusGeometry(w * 0.2, 0.03, 6, 20), paint("#c8a050", 0.4, 0.4), { pos: [side * w * 0.2, -tie, 0.02], scale: [1, 0.35, 0.6] });
  return { object: k.build("curtain") };
};
models.add("curtain", (p, seed) => curtainModel(p as CurtainParams, seed));
