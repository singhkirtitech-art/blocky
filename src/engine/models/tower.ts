// The bell tower of The Candles Pick Your Magic, modelled by hand: the bronze bell in its oak headstock (straps,
// gudgeons, bearings, wheel and rope), the great candle on its iron dish, the whole tower as seen from the street
// (plinth, pilasters with quoins, string courses, slit windows, a deep portal, clock faces, a corbel table, the open
// belfry with colonnettes and balustrades, a bell-cast slate spire with lucarnes and a weathercock), the little town
// houses seen from the top of the tower, and the pieces of the spiral stairs (steps, sconces).
// Units are studs (a character is 5 tall). Every model is deterministic: variation comes from the seed.
import * as THREE from "three";
import { rng } from "../core/rng";
import { Kit, arch, type Profile, type V3, type Xf } from "./kit";
import { ashlar, glass, metal, paint, roofTiles, stone, wax, wood } from "./mats";
import { models, type Built } from "./registry";

const SQ2 = Math.SQRT2, D2R = Math.PI / 180;

// ---------------------------------------------------------------- shared materials
export const bronze = (c = "#8a6a33") => metal(c, 0.4, 0.85);
export const iron = () => metal("#2c2b2e", 0.62, 0.6);
export const gilt = () => metal("#b8923c", 0.3, 0.9);
export const lead = () => metal("#4c505c", 0.62, 0.45);
export const oak = () => wood("#5c4130", { dark: "#2e2018", scale: 3, seed: 41 });
export const darkOak = () => wood("#3e2b20", { dark: "#1e140e", scale: 2.5, seed: 43 });
export const hemp = () => paint("#a08a62", 0.95);
/** the tower's masonry: coursed rubble for wall faces, dressed ashlar for pilasters and piers, smooth trim for mouldings */
export const towerRubble = (seed = 61) => stone("#a2a5b0", "#717584", { courses: { rows: 12, width: [1.1, 2.6], rowVar: 0.3, joint: 0.13, round: 0.28, wobble: 0.14 }, scale: 8, seed, strength: 2.2, mortar: "#4c4e58" });
export const towerAshlar = (seed = 62) => stone("#b4b6be", "#8a8d98", { courses: { rows: 8, width: [2.2, 3.4], rowVar: 0.05, joint: 0.09, round: 0.12, wobble: 0.02 }, scale: 6, seed, strength: 1.6, mortar: "#686a74" });
export const towerTrim = (seed = 63) => stone("#c6c4c2", "#9c9ca2", { courses: { rows: 4, width: [1.6, 2.6], rowVar: 0.05, joint: 0.06, round: 0.1, wobble: 0.02 }, scale: 4, seed, strength: 1.0, mortar: "#7c7c84" });
/** the inner skin of the stair tower: small, dark, worn rubble */
export const stairRubble = (seed = 64) => stone("#7c7e88", "#555862", { courses: { rows: 16, width: [1.2, 3.0], rowVar: 0.35, joint: 0.12, round: 0.3, wobble: 0.16 }, scale: 8, seed, strength: 1.4, mortar: "#383a42" });
export const slate = () => roofTiles("#4c4e60", { dark: "#272836", slate: true, scale: 2.6, rows: 8, seed: 31 });

// ---------------------------------------------------------------- shape helpers
/** a square solid of revolution: profile [half-width, y] bottom to top, four flat sides facing +-x and +-z (true mitres) */
export const sqLathe = (profile: Profile) => {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r) * SQ2, y)), 4, Math.PI / 4).toNonIndexed();
  g.deleteAttribute("normal"); g.deleteAttribute("uv"); g.computeVertexNormals();
  return g;
};
/** a round-headed arch ring standing on y = 0: outer width/height minus the inner opening (a U, open at the bottom) */
export const archFrame = (wo: number, ho: number, wi: number, hi: number) => {
  const s = new THREE.Shape(), ro = wo / 2, ri = wi / 2;
  s.moveTo(-ro, 0); s.lineTo(-ri, 0); s.lineTo(-ri, hi - ri); s.absarc(0, hi - ri, ri, Math.PI, 0, true); s.lineTo(ri, 0); s.lineTo(ro, 0);
  s.lineTo(ro, ho - ro); s.absarc(0, ho - ro, ro, 0, Math.PI, false); s.lineTo(-ro, 0);
  return s;
};
/** a half annulus (the voussoirs of a round arch), centred on the springing line */
export const archBand = (ri: number, ro: number) => {
  const s = new THREE.Shape();
  s.moveTo(ro, 0); s.absarc(0, 0, ro, 0, Math.PI, false); s.lineTo(-ri, 0); s.absarc(0, 0, ri, Math.PI, 0, true); s.lineTo(ro, 0);
  return s;
};
/** the wall over an arch: a rectangle w wide from y = 0 to h, minus a semicircle of radius r centred at the origin */
export const spandrel = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(-r, 0); s.absarc(0, 0, r, Math.PI, 0, true); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.lineTo(-w / 2, 0);
  return s;
};
/** a flat ring (annulus) in the XY plane */
export const annulus = (ri: number, ro: number) => {
  const s = new THREE.Shape(); s.absarc(0, 0, ro, 0, Math.PI * 2, false);
  const h = new THREE.Path(); h.absarc(0, 0, ri, 0, Math.PI * 2, true); s.holes.push(h);
  return s;
};
/** triangles from corner lists; each is turned to face away from `inside` (works for convex-ish pieces), or toward it */
export const polyGeo = (tris: V3[][], inside: V3, toward = false) => {
  const pos: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), o = new THREE.Vector3(...inside);
  for (const t of tris) {
    a.set(...t[0]); b.set(...t[1]); c.set(...t[2]);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const centre = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    if ((n.dot(centre.sub(o)) < 0) !== toward) pos.push(...t[0], ...t[2], ...t[1]); else pos.push(...t[0], ...t[1], ...t[2]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
};
const quad = (p: V3, q: V3, r: V3, s: V3): V3[][] => [[p, q, r], [p, r, s]];

/** the four faces of a square plan, for parts drawn "front-facing" (outward = +z, along = +x): rotation and axes */
export const FACES = [
  { rot: 0, n: [0, 1], u: [1, 0] }, { rot: 90, n: [1, 0], u: [0, -1] }, { rot: 180, n: [0, -1], u: [-1, 0] }, { rot: -90, n: [-1, 0], u: [0, 1] },
] as const;
/** place a front-facing part on face f: `out` from the centre along the face normal, `along` the face, at height y */
export const onFace = (f: number, out: number, along: number, y: number, extra: Xf = {}): Xf => {
  const F = FACES[f], [ex, ey, ez] = extra.pos ?? [0, 0, 0];
  const al = along + ex, ou = out + ez;
  // the part's own rotation first, then the turn onto the face
  const [rx, ry, rz] = extra.rot ?? [0, 0, 0];
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), F.rot * D2R).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx * D2R, ry * D2R, rz * D2R, "XYZ")));
  const e = new THREE.Euler().setFromQuaternion(q, "XYZ");
  return { pos: [F.n[0] * ou + F.u[0] * al, y + ey, F.n[1] * ou + F.u[1] * al], rot: [e.x / D2R, e.y / D2R, e.z / D2R], scale: extra.scale };
};

// ---------------------------------------------------------------- the bell
export type BellParams = {
  /** lip radius and height of the bronze (crown included) */ radius?: number; height?: number; bronze?: string;
  /** headstock length (the gudgeons stick out 0.4 further at each end) */ span?: number;
  /** wheel radius (0: no wheel), which end it is on (-1: -x), how far the rope hangs below the axle */ wheel?: number; wheelSide?: number; rope?: number;
};
/** a cast bronze bell (lip, sound bow, waist, shoulder bands, crown with canons, a clapper inside) hung from an oak
 *  headstock with iron straps and bolts, turning on gudgeons in plummer blocks; optionally a wheel with its rope and sally.
 *  Origin: the centre of the lip. Anchors: crown, axle (the gudgeon line), bearing (where a frame beam's top must be). */
export const bellModel = (p: BellParams, _seed: number): Built => {
  const k = new Kit(), R = p.radius ?? 1.4, H = p.height ?? 2.6, s = H / 2.6;
  const BR = bronze(p.bronze), IR = iron(), OAK = oak();
  const P = (pts: [number, number][], rr = R): Profile => pts.map(([r, y]) => [r * rr, y * s]);
  // one closed profile: down the inside from the crown, round the lip, up the outside (so both skins face outward)
  k.lathe(P([[0, 2.36], [0.34, 2.34], [0.49, 2.24], [0.54, 2.0], [0.55, 1.6], [0.58, 1.2], [0.65, 0.86], [0.76, 0.52], [0.86, 0.24], [0.905, 0.07], [0.92, 0],
    [0.99, 0], [1.0, 0.035], [1.0, 0.12], [0.975, 0.25], [0.93, 0.37], [0.86, 0.5], [0.77, 0.74], [0.705, 1.04], [0.675, 1.38], [0.67, 1.72],
    [0.685, 1.9], [0.708, 1.93], [0.708, 1.99], [0.685, 2.02], [0.675, 2.18], [0.66, 2.3], [0.6, 2.42], [0.5, 2.52], [0.3, 2.58], [0, 2.6]]), BR, undefined, 48);
  for (const [y, rr] of [[0.31, 0.953], [0.42, 0.9], [1.78, 0.674]] as const) k.add(new THREE.TorusGeometry(rr * R, 0.013 * R, 5, 48), BR, { pos: [0, y * s, 0], rot: [90, 0, 0] });
  const top = 2.6 * s;
  // canons: four loops round a central argent, the straps pass through them
  for (let i = 0; i < 4; i++) {
    const a = i * 90 + 45;
    k.add(new THREE.TorusGeometry(0.11 * R, 0.04 * R, 6, 10, Math.PI), BR, { pos: [Math.cos(a * D2R) * 0.24 * R, top - 0.03, Math.sin(a * D2R) * 0.24 * R], rot: [0, -a, 0] });
  }
  k.add(new THREE.TorusGeometry(0.14 * R, 0.05 * R, 6, 12, Math.PI), BR, { pos: [0, top - 0.03, 0], rot: [0, 90, 0] });
  // the clapper: crown staple, iron shaft, the ball, a short flight below it
  k.lathe(P([[0, 0.05], [0.04, 0.07], [0.07, 0.18], [0.12, 0.3], [0.17, 0.42], [0.18, 0.5], [0.15, 0.6], [0.07, 0.72], [0.045, 0.8], [0.04, 2.18], [0.08, 2.22], [0.08, 2.36], [0, 2.36]]), IR, undefined, 14);
  // the headstock: deep over the crown, tapering to the gudgeons
  const L2 = (p.span ?? 4.6) / 2, hb = top + 0.16 * s, ht = top + 0.92 * s, ax = top + 0.56 * s, cw = 0.72 * R, dep = 0.62 * s;
  const sh = new THREE.Shape();
  sh.moveTo(-L2, ax - 0.24 * s); sh.lineTo(-cw, hb); sh.lineTo(cw, hb); sh.lineTo(L2, ax - 0.24 * s); sh.lineTo(L2, ax + 0.26 * s); sh.lineTo(cw * 0.9, ht); sh.lineTo(-cw * 0.9, ht); sh.lineTo(-L2, ax + 0.26 * s); sh.lineTo(-L2, ax - 0.24 * s);
  k.extrude(sh, dep, OAK, { pos: [0, 0, -dep / 2] }, 0.03, 2);
  // iron straps from the canons up over the headstock, with bolt heads; end hoops; gudgeons; plummer blocks
  for (const x of [-0.3 * R, 0.3 * R]) {
    for (const z of [-1, 1]) k.box([0.12, ht - top + 0.1, 0.035], IR, { pos: [x, (top - 0.08 + ht) / 2 + 0.03, z * (dep / 2 + 0.05)] });
    k.box([0.12, 0.035, dep + 0.14], IR, { pos: [x, ht + 0.045, 0] });
  }
  for (const x of [-0.55 * R, 0.55 * R, -L2 + 0.5, L2 - 0.5]) for (const z of [-1, 1]) k.cyl(0.055, 0.055, 0.06, IR, { pos: [x, ax, z * (dep / 2 + 0.06)], rot: [90, 0, 0] }, 8);
  for (const sx of [-1, 1]) {
    k.box([0.06, 0.56 * s, dep + 0.08], IR, { pos: [sx * (L2 - 0.04), ax + 0.01, 0] });
    k.cyl(0.08, 0.08, 0.55, IR, { pos: [sx * (L2 + 0.2), ax, 0], rot: [0, 0, 90] }, 10);
    k.box([0.34, 0.2, 0.52], IR, { pos: [sx * (L2 + 0.24), ax - 0.11, 0] }, 0.02);
    k.cyl(0.14, 0.14, 0.3, IR, { pos: [sx * (L2 + 0.24), ax - 0.02, 0], rot: [0, 0, 90] }, 10);
    for (const z of [-0.19, 0.19]) k.cyl(0.04, 0.04, 0.08, IR, { pos: [sx * (L2 + 0.24), ax - 0.0, z] }, 6);
  }
  const anchors: Record<string, [number, number, number]> = { crown: [0, top, 0], axle: [0, ax, 0], bearing: [L2 + 0.24, ax - 0.21, 0] };
  // the wheel: a rim with a rope groove, six spokes, a hub; the rope runs in the groove and drops to the sally
  const Rw = p.wheel ?? 0;
  if (Rw > 0) {
    const side = (p.wheelSide ?? -1) < 0 ? -1 : 1, xw = side * (L2 + 0.62);
    const ring = (ri: number, ro: number, d: number, dx: number, mat: THREE.Material) => k.extrude(annulus(ri, ro), d, mat, { pos: [xw + dx - d / 2, ax, 0], rot: [0, 90, 0] }, 0, 40);
    ring(Rw - 0.15, Rw, 0.14, 0, OAK);
    ring(Rw - 0.04, Rw + 0.06, 0.03, -0.085, OAK); ring(Rw - 0.04, Rw + 0.06, 0.03, 0.085, OAK);
    for (let i = 0; i < 6; i++) { const t = i * 60 + 15; k.box([0.11, Rw - 0.12, 0.12], OAK, { pos: [xw, ax + Math.cos(t * D2R) * (Rw / 2), Math.sin(t * D2R) * (Rw / 2)], rot: [t, 0, 0] }); }
    k.cyl(0.22, 0.22, 0.3, OAK, { pos: [xw, ax, 0], rot: [0, 0, 90] }, 12);
    for (const sx of [-1, 1]) k.add(new THREE.TorusGeometry(0.22, 0.025, 5, 16), IR, { pos: [xw + sx * 0.14, ax, 0], rot: [0, 90, 0] });
    const drop = p.rope ?? 8, rp: V3[] = [];
    for (let t = -40; t <= 90; t += 10) rp.push([xw, ax + Rw * Math.cos(t * D2R) * 0.985, -Rw * Math.sin(t * D2R) * 0.985]);
    rp.push([xw, ax - 0.6, -Rw * 0.985], [xw, ax - drop, -Rw * 0.985]);
    k.tube(rp, 0.045, hemp(), undefined, 60, 6);
    const yb = ax - drop, cols = ["#8e2a2a", "#d8d0bc", "#2a3a6e", "#d8d0bc", "#8e2a2a"];
    cols.forEach((c, i) => k.cyl(0.09, 0.09, 0.26, paint(c, 0.98), { pos: [xw, yb + 2.0 + i * 0.26, -Rw * 0.985] }, 10));
    k.cyl(0.075, 0.09, 0.08, hemp(), { pos: [xw, yb + 1.96, -Rw * 0.985] }, 10); k.cyl(0.09, 0.075, 0.08, hemp(), { pos: [xw, yb + 3.34, -Rw * 0.985] }, 10);
    anchors.ropeEnd = [xw, yb, -Rw * 0.985];
  }
  return { object: k.build("bell"), anchors };
};
models.add("bell", (p, seed) => bellModel(p as BellParams, seed));

// ---------------------------------------------------------------- the great candle
export type GreatCandleParams = { radius?: number; height?: number; wax?: string; dish?: boolean; drips?: number };
/** a thick church candle burnt down a little: slumped rim round a pool, heavy runs of wax with beads, a puddle where
 *  they reached the base, a charred wick, standing in a wrought-iron drip dish.
 *  Origin: the bottom of the wax (the dish floor). Anchor "flame": just above the wick. */
export const greatCandleModel = (p: GreatCandleParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), R = p.radius ?? 0.62, H = p.height ?? 2.2, W = wax(p.wax ?? "#e8dcc4");
  k.lathe([[0, 0], [R * 1.05, 0], [R * 1.04, 0.15], [R * 1.02, H * 0.5], [R, H - 0.16], [R * 0.985, H - 0.07], [R * 0.95, H - 0.02], [R * 0.86, H],
    [R * 0.76, H - 0.025], [R * 0.6, H - 0.075], [R * 0.3, H - 0.1], [0, H - 0.105]], W, undefined, 36);
  // lumps where the rim has slumped over
  for (let i = 0; i < 4; i++) { const a = r() * Math.PI * 2; k.sphere(R * 0.16, W, { pos: [Math.cos(a) * R * 0.9, H - 0.04, Math.sin(a) * R * 0.9], scale: [1.3, 0.55, 1.0] }, 10, 6); }
  const n = p.drips ?? 9;
  for (let i = 0; i < n; i++) { // a run of wax: wide where it spilled over the rim, thinning as it ran, a bead where it stopped
    const a = (i / n) * Math.PI * 2 + r() * 0.5, long = i % 3 === 0, len = long ? H * (0.9 + r() * 0.08) : H * (0.12 + r() * 0.5), th = 0.038 + r() * 0.025;
    const pts: V3[] = [], steps = 8;
    for (let t = 0; t <= steps; t++) {
      const u = t / steps, y = H - 0.04 - len * u, aa = a + Math.sin(u * 5 + a * 5) * 0.05, rr = R * (1.0 + 0.04 * Math.min(1, (H - y) / H)) - th * 0.25;
      pts.push([Math.cos(aa) * rr, y, Math.sin(aa) * rr]);
    }
    // a smooth run (a tube pressed into the wax) with a fatter start at the rim
    k.tube(pts, th, W, undefined, 24, 7);
    k.sphere(th * 1.35, W, { pos: [pts[0][0] * 0.99, pts[0][1] + 0.015, pts[0][2] * 0.99], rot: [0, -a / D2R, 0], scale: [0.45, 0.9, 1.5] }, 10, 6);
    const e = pts[pts.length - 1];
    if (long) k.sphere(th * 3.0, W, { pos: [e[0] * 1.14, 0.03, e[2] * 1.14], scale: [1.5, 0.3, 1.5] }, 12, 6); // puddled on the dish
    else k.sphere(th * 1.2, W, { pos: [e[0], e[1] - th * 0.5, e[2]], rot: [0, -a / D2R, 0], scale: [0.7, 1.6, 1.0] }, 8, 6);
  }
  k.lathe([[R, 0.0], [R * 1.3, 0.0], [R * 1.36, 0.025], [R * 1.26, 0.06], [R * 1.1, 0.09], [R * 1.02, 0.13]], W, undefined, 36);
  k.tube([[0, H - 0.11, 0], [0.01, H - 0.02, 0], [0.03, H + 0.06, 0.01], [0.06, H + 0.1, 0.02]], 0.03, paint("#141010", 0.9), undefined, 8, 6);
  if (p.dish !== false) {
    const I = iron();
    k.lathe([[0, -0.07], [R * 1.55, -0.07], [R * 1.66, -0.045], [R * 1.74, 0.06], [R * 1.78, 0.13], [R * 1.72, 0.15], [R * 1.66, 0.07], [R * 1.58, 0.0], [0, 0.0]], I, undefined, 40);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.sphere(0.035, I, { pos: [Math.cos(a) * R * 1.76, 0.15, Math.sin(a) * R * 1.76] }, 6, 4); }
  }
  return { object: k.build("greatCandle"), anchors: { flame: [0, H + 0.05, 0] } };
};
models.add("greatCandle", (p, seed) => greatCandleModel(p as GreatCandleParams, seed));

// ---------------------------------------------------------------- the bell tower (street view)
export type BellTowerParams = { width?: number; height?: number; wax?: string; clock?: boolean };
/** the old bell tower: plinth, corner pilasters with quoins, two string courses, arched slit windows, a three-order
 *  portal with an iron-strapped double door up four steps (street side +z), clock faces, a corbel table under a moulded
 *  cornice, the open belfry (arches with archivolts, hood moulds, colonnettes and balustrades on all four sides) with
 *  the bell in its frame and the great candle on a pedestal, a bell-cast slate spire with lucarnes and a gilt weathercock.
 *  Origin: the centre of the footprint on the ground. Anchors: flame (= (0, H + 3.2, 0.18 W)), bell. */
export const bellTowerModel = (p: BellTowerParams, seed: number): Built => {
  const W = p.width ?? 10, H = p.height ?? 34, a = W / 2, k = new Kit();
  const RUB = towerRubble(seed + 61), ASH = towerAshlar(seed + 62), TRIM = towerTrim(seed + 63), DARK = paint("#0c0d13", 1), OAK = oak(), IR = iron();
  const pil = a + 0.3, pw = 2.2;                 // pilaster face and width
  const topPil = H - 1.6, FL = H + 0.6;           // pilasters end under the corbel table; belfry floor
  // plinth, wall, pilasters
  k.add(sqLathe([[a - 0.1, -0.3], [a + 0.62, -0.3], [a + 0.62, 1.12], [a + 0.56, 1.2], [a + 0.38, 1.32], [a + 0.38, 1.46], [a + 0.33, 1.52], [a + 0.33, 1.8], [a - 0.1, 1.8]]), ASH);
  k.box([W, topPil + 1.4 - 1.2, W], RUB, { pos: [0, (1.2 + topPil + 1.4) / 2, 0] });
  const quoinH = 0.92;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.box([pw, topPil - 1.8, pw], ASH, { pos: [sx * (pil - pw / 2), (1.8 + topPil) / 2, sz * (pil - pw / 2)] });
    for (let j = 0, y = 1.8; y + quoinH <= topPil + 0.01; j++, y += quoinH + 0.04) {
      const lx = j % 2 ? 1.0 : 1.55, lz = j % 2 ? 1.55 : 1.0;
      k.box([lx, quoinH, lz], TRIM, { pos: [sx * (pil + 0.05 - lx / 2), y + quoinH / 2, sz * (pil + 0.05 - lz / 2)] });
    }
  }
  const course = (y: number) => k.add(sqLathe([[a - 0.1, y], [pil + 0.22, y], [pil + 0.27, y + 0.08], [pil + 0.27, y + 0.22], [pil + 0.2, y + 0.32], [pil + 0.08, y + 0.44], [pil, y + 0.5], [a - 0.1, y + 0.5]]), TRIM);
  course(H * 0.35); course(H * 0.69);
  // arched slit windows: a dark slit in a splayed reveal, a chamfered surround and a sill
  const slit = (f: number, y: number, along = 0) => {
    k.extrude(arch(0.56, 2.7), 0.03, DARK, onFace(f, a, along, y));
    k.extrude(archFrame(0.92, 2.95, 0.56, 2.7), 0.08, ASH, onFace(f, a, along, y), 0.02, 10);
    k.extrude(archFrame(1.5, 3.35, 0.92, 2.95), 0.16, TRIM, onFace(f, a, along, y - 0.02), 0.03, 10);
    k.box([1.8, 0.18, 0.34], TRIM, onFace(f, a + 0.12, along, y - 0.1));
  };
  const lowY = H * 0.35 + 2.4, midY = H * 0.35 - 7.6;
  slit(0, lowY); slit(1, lowY); slit(3, lowY); slit(2, lowY); slit(1, midY); slit(3, midY); slit(2, midY); slit(2, H * 0.69 + 2.2);
  // the portal on the street side (+z): four steps up to a three-order arch with a hood mould, an oak double door
  for (let i = 0; i < 4; i++) {
    const front = a + 2.5 - i * 0.5, back = a - 0.3, w = 5.6 - i * 0.3;
    k.box([w, 0.45, front - back], ASH, { pos: [0, i * 0.45 + 0.225, (front + back) / 2] }, 0.03);
  }
  const T0 = 1.8, dW = 2.8, dH = 5.3;
  k.extrude(archFrame(5.0, 6.9, 4.2, 6.3), 0.5, ASH, onFace(0, a, 0, T0), 0.02, 16);
  k.extrude(archFrame(4.2, 6.3, 3.4, 5.75), 0.34, TRIM, onFace(0, a, 0, T0), 0.02, 16);
  k.extrude(archFrame(3.4, 5.75, dW, dH), 0.2, ASH, onFace(0, a, 0, T0), 0.02, 16);
  k.extrude(archBand(2.5, 2.74), 0.62, TRIM, onFace(0, a, 0, T0 + 6.9 - 2.5), 0.03, 20);
  for (const sx of [-1, 1]) k.box([0.42, 0.28, 0.66], TRIM, onFace(0, a + 0.33, sx * 2.62, T0 + 6.9 - 2.5 - 0.1));
  for (const sx of [-1, 1]) for (const [w, d] of [[0.8, 0.52], [0.8, 0.36], [0.6, 0.22]] as const) k.box([w, 0.32, d * 2], TRIM, onFace(0, a, sx * (dW / 2 + 0.8 * (d / 0.52)), T0 + 0.16)); // bases of the orders
  const DOOR = darkOak();
  k.extrude(arch(dW, dH), 0.1, DOOR, onFace(0, a - 0.02, 0, T0));
  const doorTop = (x: number) => T0 + dH - dW / 2 + Math.sqrt(Math.max(0, (dW / 2) ** 2 - x * x));
  for (const x of [-1.12, -0.56, 0, 0.56, 1.12]) { const y1 = doorTop(x) - 0.04; k.box([x === 0 ? 0.06 : 0.035, y1 - T0, 0.03], DARK, onFace(0, a + 0.09, x, (T0 + y1) / 2)); }
  for (const sx of [-1, 1]) for (const yy of [0.7, 2.5, 4.2]) {
    k.box([1.22, 0.12, 0.04], IR, onFace(0, a + 0.1, sx * 0.72, T0 + yy));
    k.cyl(0.11, 0.11, 0.04, IR, onFace(0, a + 0.1, sx * 1.34, T0 + yy, { rot: [90, 0, 0] }), 10);
    for (let q = 0; q < 5; q++) k.box([0.07, 0.07, 0.05], IR, onFace(0, a + 0.11, sx * (0.2 + q * 0.26), T0 + yy));
  }
  for (const sx of [-1, 1]) {
    k.cyl(0.12, 0.12, 0.04, IR, onFace(0, a + 0.1, sx * 0.3, T0 + 2.9, { rot: [90, 0, 0] }), 10);
    k.add(new THREE.TorusGeometry(0.17, 0.026, 6, 16), IR, onFace(0, a + 0.15, sx * 0.3, T0 + 2.72));
  }
  // clock faces (street side and both flanks): moulded square frame, cream dial, gilt chapter ring, iron hands at 11:52
  if (p.clock !== false) {
    const cy = (H * 0.69 + 0.5 + topPil) / 2, Rc = 1.75, G = gilt(), DIAL = paint("#d9d0b6", 0.6), INK = paint("#17171e", 0.5);
    const hand = (len: number, w: number) => { const s = new THREE.Shape(); s.moveTo(-w / 2, -0.3); s.lineTo(w / 2, -0.3); s.lineTo(w / 2, len - 0.3); s.lineTo(w * 1.6, len - 0.18); s.lineTo(0, len); s.lineTo(-w * 1.6, len - 0.18); s.lineTo(-w / 2, len - 0.3); s.lineTo(-w / 2, -0.3); return s; };
    for (const f of [0, 1, 3]) {
      k.box([4.3, 4.3, 0.24], TRIM, onFace(f, a + 0.1, 0, cy), 0.05);
      k.extrude(annulus(Rc + 0.02, Rc + 0.28), 0.12, ASH, onFace(f, a + 0.2, 0, cy), 0.02, 40);
      k.cyl(Rc + 0.02, Rc + 0.02, 0.1, DIAL, onFace(f, a + 0.27, 0, cy, { rot: [90, 0, 0] }), 40);
      k.extrude(annulus(Rc - 0.42, Rc - 0.06), 0.02, G, onFace(f, a + 0.32, 0, cy), 0, 40);
      k.extrude(annulus(Rc - 0.36, Rc - 0.12), 0.025, DIAL, onFace(f, a + 0.325, 0, cy), 0, 40);
      for (let i = 0; i < 12; i++) k.box([i % 3 ? 0.07 : 0.13, 0.26, 0.03], INK, onFace(f, a + 0.35, Math.sin(i * 30 * D2R) * (Rc - 0.24), cy + Math.cos(i * 30 * D2R) * (Rc - 0.24), { rot: [0, 0, -i * 30] }));
      k.extrude(hand(1.0, 0.1), 0.03, INK, onFace(f, a + 0.36, 0, cy, { rot: [0, 0, -356] }));
      k.extrude(hand(1.42, 0.07), 0.03, INK, onFace(f, a + 0.39, 0, cy, { rot: [0, 0, -312] }));
      k.cyl(0.09, 0.09, 0.08, G, onFace(f, a + 0.43, 0, cy, { rot: [90, 0, 0] }), 12);
      for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.sphere(0.16, G, onFace(f, a + 0.24, cx * 1.78, cy + cz * 1.78, { scale: [1, 1, 0.45] }), 10, 6);
    }
  }
  // corbel table, band and cornice under the belfry
  const corbel = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.12, 0); s.quadraticCurveTo(0.62, 0.12, 0.64, 0.8); s.lineTo(0, 0.8); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: false, curveSegments: 5 }); g.rotateY(-Math.PI / 2); g.translate(0.21, 0, 0); return g; })();
  for (let f = 0; f < 4; f++) for (let i = -4; i <= 4; i++) k.add(corbel, TRIM, onFace(f, a, i * 1.05, topPil));
  k.add(sqLathe([[a - 0.1, topPil + 0.8], [a + 0.66, topPil + 0.8], [a + 0.66, topPil + 1.2], [a + 0.7, topPil + 1.3], [a + 0.74, topPil + 1.52], [a + 0.86, topPil + 1.78],
    [a + 0.94, topPil + 1.88], [a + 0.94, FL], [a - 0.9, FL]]), TRIM);
  // ---- the belfry: corner piers, arches on all four sides, colonnettes, balustrades
  const span = (pil - pw) * 2 /* = 5.6 */, ra = span / 2, ys = FL + 4.0, top = ys + ra + 1.0, wallIn = a - 0.7, wallOut = a + 0.1;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    k.box([pw + 0.3, top - FL, pw + 0.3], ASH, { pos: [sx * (pil - (pw + 0.3) / 2), (FL + top) / 2, sz * (pil - (pw + 0.3) / 2)] });
    for (let j = 0, y = FL + 0.1; y + quoinH <= top - 0.3; j++, y += quoinH + 0.04) {
      const lx = j % 2 ? 1.0 : 1.55, lz = j % 2 ? 1.55 : 1.0;
      k.box([lx, quoinH, lz], TRIM, { pos: [sx * (pil + 0.05 - lx / 2), y + quoinH / 2, sz * (pil + 0.05 - lz / 2)] });
    }
  }
  const baluster = new THREE.LatheGeometry(([[0, 0], [0.14, 0], [0.14, 0.05], [0.1, 0.08], [0.085, 0.12], [0.13, 0.22], [0.155, 0.3], [0.12, 0.4], [0.065, 0.48], [0.07, 0.52], [0.12, 0.55], [0.12, 0.6], [0, 0.6]] as [number, number][]).map(([x, y]) => new THREE.Vector2(x, y)), 8);
  const capital = new THREE.LatheGeometry(([[0, 0], [0.17, 0], [0.2, 0.06], [0.27, 0.18], [0.29, 0.28], [0, 0.28]] as [number, number][]).map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const base = new THREE.LatheGeometry(([[0, 0], [0.3, 0], [0.3, 0.08], [0.24, 0.12], [0.2, 0.2], [0.24, 0.24], [0.17, 0.32], [0, 0.32]] as [number, number][]).map(([x, y]) => new THREE.Vector2(x, y)), 10);
  for (let f = 0; f < 4; f++) {
    k.extrude(spandrel(span + 0.3, top - ys, ra), wallOut - wallIn, ASH, onFace(f, wallIn, 0, ys), 0, 24);
    k.extrude(archBand(ra, ra + 0.45), 0.12, TRIM, onFace(f, wallOut, 0, ys), 0.015, 24);
    k.extrude(archBand(ra + 0.45, ra + 0.64), 0.24, TRIM, onFace(f, wallOut, 0, ys), 0.02, 24);
    k.box([0.5, 0.72, 0.3], TRIM, onFace(f, wallOut + 0.12, 0, ys + ra + 0.24));
    for (const sx of [-1, 1]) {
      k.box([0.36, 0.3, wallOut - wallIn + 0.4], TRIM, onFace(f, (wallIn + wallOut) / 2 + 0.1, sx * (ra - 0.1), ys - 0.15));        // impost
      k.box([0.7, 0.2, 0.3], TRIM, onFace(f, wallOut + 0.12, sx * (ra + 0.85), ys - 0.1));                                      // hood return
      const cx = sx * (ra - 0.24), co = wallOut - 0.06;
      k.add(base, TRIM, onFace(f, co, cx, FL));
      k.cyl(0.15, 0.17, ys - 0.3 - 0.28 - FL - 0.32, ASH, onFace(f, co, cx, (FL + 0.32 + ys - 0.58) / 2), 10);
      k.add(capital, TRIM, onFace(f, co, cx, ys - 0.58));
    }
    // the balustrade in the opening
    const bo = (wallIn + wallOut) / 2;
    k.box([span - 0.7, 0.22, wallOut - wallIn - 0.1], TRIM, onFace(f, bo, 0, FL + 0.11));
    for (let i = 0; i < 6; i++) k.add(baluster, TRIM, onFace(f, bo, -1.75 + i * 0.7, FL + 0.22));
    k.box([span - 0.6, 0.2, wallOut - wallIn + 0.04], TRIM, onFace(f, bo, 0, FL + 0.92), 0.04);
  }
  // inside: floor, ceiling and joists, the bell frame, the bell, the candle on its pedestal
  k.box([W - 0.6, 0.5, W - 0.6], ashlar("#7e808a", "#4e505a", 4, seed + 7), { pos: [0, FL - 0.25, 0] });
  k.box([2 * wallIn + 0.2, top - (ys + ra + 0.3), 2 * wallIn + 0.2], darkOak(), { pos: [0, (ys + ra + 0.3 + top) / 2, 0] });
  for (let i = -2; i <= 2; i++) k.box([2 * wallIn, 0.32, 0.34], OAK, { pos: [0, ys + ra + 0.14, i * 1.6] });
  const bellR = 1.25, bellH = 2.3, axY = ys + ra - 0.5;
  const bell = bellModel({ radius: bellR, height: bellH, span: 4.8 }, seed + 3);
  const lip = axY - bell.anchors!.axle[1];
  bell.object.position.set(0, lip, 0); k.keep(bell.object);
  const bTop = axY + bell.anchors!.bearing[1] - bell.anchors!.axle[1];
  for (const sx of [-1, 1]) k.box([0.5, 0.5, 2 * a - 0.4], OAK, { pos: [sx * bell.anchors!.bearing[0], bTop - 0.25, 0] }, 0.03);
  const cz = W * 0.18, ped = H + 1.2;
  k.add(sqLathe([[0.8, FL], [0.8, FL + 0.12], [0.66, FL + 0.2], [0.6, FL + 0.2], [0.6, ped - 0.12], [0.68, ped - 0.08], [0.74, ped], [0, ped]]), TRIM, { pos: [0, 0, cz] });
  const candle = greatCandleModel({ radius: 0.55, height: H + 3.15 - ped, wax: p.wax }, seed + 5);
  candle.object.position.set(0, ped, cz); k.keep(candle.object);
  // ---- eaves cornice and the spire
  k.add(sqLathe([[a - 0.6, top - 0.4], [pil + 0.02, top - 0.4], [pil + 0.1, top - 0.32], [pil + 0.3, top - 0.12], [pil + 0.4, top - 0.06], [pil + 0.4, top + 0.12], [a - 0.6, top + 0.12]]), TRIM);
  const r0 = top + 0.12, apex = r0 + 12.6, SL = slate();
  const roof: Profile = [[a - 0.5, r0], [a + 0.95, r0], [a + 0.95, r0 + 0.12], [a + 0.62, r0 + 0.48], [a + 0.18, r0 + 1.1], [a - 0.32, r0 + 2.05], [0.42, apex - 0.2], [0.3, apex - 0.06], [0, apex]];
  k.add(sqLathe(roof), SL);
  const LD = lead();
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.tube(roof.slice(2, 7).map(([hw, y]) => [sx * (hw + 0.04), y + 0.07, sz * (hw + 0.04)] as V3), 0.11, LD, undefined, 40, 6);
  // lucarnes: small slate-hung dormers with a timber front, louvres and a little gable
  const slope = (a - 0.32 - 0.42) / (apex - 0.2 - (r0 + 2.05)), hwAt = (y: number) => a - 0.32 - (y - (r0 + 2.05)) * slope;
  const ly0 = r0 + 4.6, lw = 1.5, lf = hwAt(ly0) + 0.85, le = ly0 + 2.2, lr = le + 0.85, lb = hwAt(lr) - 0.2;
  for (let f = 0; f < 4; f++) {
    k.box([lw, le - (ly0 - 0.7), lf - lb], SL, onFace(f, (lf + lb) / 2, 0, (le + ly0 - 0.7) / 2));
    k.box([lw + 0.06, 1.95, 0.1], OAK, onFace(f, lf + 0.03, 0, ly0 + 1.05));
    k.box([1.0, 1.45, 0.04], DARK, onFace(f, lf + 0.09, 0, ly0 + 1.05));
    for (let i = 0; i < 4; i++) k.box([1.04, 0.07, 0.3], OAK, onFace(f, lf + 0.08, 0, ly0 + 0.5 + i * 0.36, { rot: [38, 0, 0] }));
    const tri = new THREE.Shape(); tri.moveTo(-lw / 2 - 0.05, 0); tri.lineTo(lw / 2 + 0.05, 0); tri.lineTo(0, lr - le); tri.lineTo(-lw / 2 - 0.05, 0);
    k.extrude(tri, 0.1, OAK, onFace(f, lf - 0.02, 0, le));
    const sl = Math.hypot(lw / 2 + 0.15, lr - le + 0.1), ang = Math.atan2(lr - le + 0.1, lw / 2 + 0.15) / D2R;
    for (const sx of [-1, 1]) k.box([sl, 0.09, lf - lb + 0.2], SL, onFace(f, (lf + lb) / 2 + 0.1, sx * (lw / 2 + 0.15) / 2, (le + lr) / 2 + 0.02, { rot: [0, 0, -sx * ang] }));
    k.cyl(0.08, 0.08, lf - lb + 0.2, LD, onFace(f, (lf + lb) / 2 + 0.1, 0, lr + 0.06, { rot: [90, 0, 0] }), 6);
  }
  // finial: lead collar, gilt ball, iron spike, compass arms, arrow and weathercock
  const G = gilt();
  k.lathe([[0.5, apex - 0.3], [0.46, apex - 0.1], [0.3, apex + 0.12], [0.14, apex + 0.4], [0.13, apex + 0.85], [0.26, apex + 1.0], [0.28, apex + 1.12], [0.12, apex + 1.3], [0, apex + 1.32]], LD, undefined, 16);
  k.sphere(0.34, G, { pos: [0, apex + 1.62, 0] }, 16, 12);
  k.cyl(0.05, 0.07, 3.0, IR, { pos: [0, apex + 3.2, 0] }, 8);
  for (const rz of [0, 90]) k.box([1.9, 0.05, 0.05], IR, { pos: [0, apex + 2.7, 0], rot: [0, rz, 0] });
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.sphere(0.08, G, { pos: [dx * 0.95, apex + 2.7, dz * 0.95] }, 8, 6);
  k.box([1.7, 0.05, 0.04], G, { pos: [0, apex + 3.25, 0] });
  const head = new THREE.Shape(); head.moveTo(0, -0.16); head.lineTo(0.3, 0); head.lineTo(0, 0.16); head.lineTo(0, -0.16);
  k.extrude(head, 0.04, G, { pos: [0.85, apex + 3.25, -0.02] });
  const tail = new THREE.Shape(); tail.moveTo(0, 0); tail.lineTo(-0.35, 0.26); tail.lineTo(-0.5, 0.26); tail.lineTo(-0.3, 0); tail.lineTo(-0.5, -0.26); tail.lineTo(-0.35, -0.26); tail.lineTo(0, 0);
  k.extrude(tail, 0.04, G, { pos: [-0.72, apex + 3.25, -0.02] });
  const cock = new THREE.Shape(); // a cockerel in profile: tail, back, neck, comb, beak, breast, legs
  ([[-0.62, 0.05], [-0.7, 0.42], [-0.52, 0.62], [-0.42, 0.34], [-0.22, 0.3], [0.08, 0.34], [0.2, 0.56], [0.22, 0.72], [0.3, 0.8], [0.36, 0.74], [0.42, 0.68], [0.5, 0.62],
    [0.4, 0.58], [0.38, 0.46], [0.42, 0.3], [0.3, 0.12], [0.1, 0.0], [0.05, -0.18], [0.12, -0.24], [-0.02, -0.24], [-0.06, 0.0], [-0.3, 0.0], [-0.62, 0.05]] as [number, number][])
    .forEach(([x, y], i) => (i ? cock.lineTo(x * 1.3, y * 1.3) : cock.moveTo(x * 1.3, y * 1.3)));
  k.extrude(cock, 0.05, G, { pos: [0, apex + 3.66, -0.025] });
  return { object: k.build("bellTower"), anchors: { flame: [0, H + 3.2, cz], bell: [0, lip, 0] } };
};
models.add("bellTower", (p, seed) => bellTowerModel(p as BellTowerParams, seed));

// ---------------------------------------------------------------- town houses (seen from the top of the tower)
export type CottageParams = {
  w?: number; d?: number; storeys?: number; roof?: "gable" | "hip"; pitch?: number; chimneys?: number;
  /** 0: full detail (quoins, window frames, mullions, shutters, door hood); 1: distant (glass, sills, door) */ lod?: number;
  wall?: string; wallDark?: string; tile?: string; tileDark?: string; shutter?: string; door?: string;
};
/** a window of a cottage, in the cottage's own space: the centre of its glass (a lit pane goes here), outward normal, size */
export type CottageWindow = { pos: V3; normal: [number, number]; size: [number, number] };
/** a little stone town house: plinth, rubble walls with quoins and a floor band, framed windows with sills, lintels,
 *  mullions and shutters, a panelled door under a tiled hood, a tiled gable or hipped roof with verges, fascias and a
 *  ridge, and brick chimneys with pots. The front (+z) has the door; the back has no openings (nobody sees it).
 *  Origin: the centre of the footprint on the ground. Cheap: plain boxes, under 2,000 triangles. */
export const cottageModel = (p: CottageParams, seed: number): Built & { windows: CottageWindow[] } => {
  const r = rng(seed), k = new Kit(), lod = p.lod ?? 0;
  const w = p.w ?? 12, d = p.d ?? 9, st = p.storeys ?? 2, sh = 5.4, h = 0.6 + st * sh, pitch = p.pitch ?? 0.85, rh = (d / 2) * pitch, ov = 0.55, t = 0.28;
  const WALL = stone(p.wall ?? "#8a90a0", p.wallDark ?? "#555a6a", { courses: { rows: 12, width: [1.2, 3.2], rowVar: 0.4, joint: 0.2, round: 0.35, wobble: 0.2 }, scale: 7, seed: 71 });
  const TRIM = stone("#b8b4ac", "#8a867e", { courses: { rows: 3, width: [1.5, 2.5], rowVar: 0.05, joint: 0.08, round: 0.1, wobble: 0.02 }, scale: 4, seed: 72, strength: 1 });
  const TILE = roofTiles(p.tile ?? "#9a4a40", { dark: p.tileDark ?? "#6a302a", scale: 3.2, seed: 33 }), RIDGE = paint(p.tileDark ?? "#6a302a", 0.85);
  const GLASS = paint("#15171f", 0.25), FRAME = paint("#cfc8b8", 0.7), BOARD = paint("#3a2c24", 0.8), DOOR = paint(p.door ?? "#4a2e26", 0.7);
  const windows: CottageWindow[] = [];
  k.box([w + 0.34, 1.1, d + 0.34], stone("#5e6270", "#3c3f4a", { cells: 14, scale: 5, seed: 73 }), { pos: [0, 0.05, 0] });
  k.box([w, h - 0.5, d], WALL, { pos: [0, (0.5 + h) / 2, 0] });
  if (lod === 0) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let j = 0, y = 0.6; y + 1.0 <= h + 0.01; j++, y += 1.06) {
      const lx = j % 2 ? 0.6 : 1.0, lz = j % 2 ? 1.0 : 0.6;
      k.box([lx, 1.0, lz], TRIM, { pos: [sx * (w / 2 + 0.05 - lx / 2), y + 0.5, sz * (d / 2 + 0.05 - lz / 2)] });
    }
    if (st > 1) k.box([w + 0.16, 0.24, d + 0.16], TRIM, { pos: [0, 0.6 + sh, 0] });
  }
  k.box([w + 0.24, 0.3, d + 0.24], TRIM, { pos: [0, h - 0.15, 0] });
  // windows and the door
  const win = (x: number, y: number, f: number, shutters: boolean) => {
    const F = FACES[f], half = f % 2 === 0 ? d / 2 : w / 2, gw = 1.3, gh = 1.85;
    const at = (out: number, yy: number) => onFace(f, half + out, x, yy);
    k.box([gw, gh, 0.06], GLASS, at(0.06, y + gh / 2));
    k.box([gw + 0.5, 0.14, 0.3], TRIM, at(0.15, y - 0.07));
    if (lod === 0) {
      k.box([gw + 0.24, gh + 0.24, 0.08], FRAME, at(0.03, y + gh / 2));
      k.box([gw + 0.5, 0.3, 0.14], TRIM, at(0.07, y + gh + 0.27));
      k.box([0.07, gh, 0.05], FRAME, at(0.14, y + gh / 2)); k.box([gw, 0.07, 0.05], FRAME, at(0.14, y + gh * 0.66));
      if (shutters) for (const sx of [-1, 1]) k.box([0.66, gh + 0.1, 0.06], paint(p.shutter ?? "#4a6a5a", 0.8), onFace(f, half + 0.07, x + sx * (gw / 2 + 0.5), y + gh / 2));
    }
    windows.push({ pos: [F.n[0] * (half + 0.125) + F.u[0] * x, y + gh / 2, F.n[1] * (half + 0.125) + F.u[1] * x], normal: [F.n[0], F.n[1]], size: [gw - 0.08, gh - 0.08] });
  };
  const nf = Math.max(2, Math.floor((w - 1.2) / 3.1)), ns = Math.max(1, Math.floor((d - 1.6) / 3.6)), doorAt = Math.floor(nf / 2);
  const fx = (j: number, n: number, span: number) => ((j + 0.5) / n - 0.5) * (span - 1.4);
  const shut = r() < 0.5;
  for (let s = 0; s < st; s++) {
    const y = 0.6 + s * sh + 1.45;
    for (let j = 0; j < nf; j++) if (!(s === 0 && j === doorAt)) win(fx(j, nf, w), y, 0, shut && s === st - 1);
    for (const f of [1, 3]) for (let j = 0; j < ns; j++) win(fx(j, ns, d), y, f, false);
  }
  const dx = fx(doorAt, nf, w);
  k.box([2.2, 3.95, 0.12], TRIM, onFace(0, d / 2 + 0.04, dx, 0.6 + 1.97));
  k.box([1.6, 3.55, 0.1], DOOR, onFace(0, d / 2 + 0.07, dx, 0.6 + 1.78));
  k.box([2.6, 0.32, 0.9], TRIM, onFace(0, d / 2 + 0.45, dx, 0.44));
  if (lod === 0) {
    for (const yy of [1.2, 2.6]) k.box([1.2, 1.0, 0.04], BOARD, onFace(0, d / 2 + 0.13, dx, 0.6 + yy));
    k.box([0.1, 0.1, 0.08], metal("#b8923c"), onFace(0, d / 2 + 0.16, dx + 0.55, 0.6 + 1.9));
    for (const sx of [-1, 1]) k.box([1.5, 0.1, 1.1], TILE, onFace(0, d / 2 + 0.5, dx + sx * 0.65, 0.6 + 4.25, { rot: [0, 0, -sx * 28] }));
  }
  // the roof
  const ye = h - ov * pitch, yr = h + rh;
  if (p.roof === "hip") {
    const X = w / 2 + ov, Z = d / 2 + ov, xr = Math.max(0.3, X - Z), yt = yr + t;
    const E: V3[] = [[-X, ye, -Z], [X, ye, -Z], [X, ye, Z], [-X, ye, Z]], Et: V3[] = E.map(([x, y, z]) => [x, y + t, z]);
    const R1: V3 = [-xr, yt, 0], R2: V3 = [xr, yt, 0];
    const tris: V3[][] = [...quad(Et[3], Et[2], R2, R1), ...quad(Et[1], Et[0], R1, R2), [Et[2], Et[1], R2], [Et[0], Et[3], R1], ...quad(E[0], E[1], E[2], E[3])];
    for (let i = 0; i < 4; i++) tris.push(...quad(E[i], E[(i + 1) % 4], Et[(i + 1) % 4], Et[i]));
    k.add(polyGeo(tris, [0, ye + t * 0.5 + 0.05, 0]), TILE);
    const gable = polyGeo([...quad([-w / 2, h, -d / 2], [w / 2, h, -d / 2], [w / 2 - d / 2 + 0.01, yr, 0], [-w / 2 + d / 2 - 0.01, yr, 0]), ...quad([-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2 - d / 2 + 0.01, yr, 0], [-w / 2 + d / 2 - 0.01, yr, 0]),
      [[-w / 2, h, -d / 2], [-w / 2, h, d / 2], [-w / 2 + d / 2, yr, 0]], [[w / 2, h, -d / 2], [w / 2, h, d / 2], [w / 2 - d / 2, yr, 0]]], [0, h + 0.1, 0]);
    k.add(gable, WALL);
    if (lod === 0) {
      k.box([2 * xr + 0.3, 0.2, 0.26], RIDGE, { pos: [0, yt + 0.06, 0] });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const p0 = new THREE.Vector3(sx * X, ye + t, sz * Z), p1 = new THREE.Vector3(sx * xr, yt, 0), mid = p0.clone().add(p1).multiplyScalar(0.5), len = p0.distanceTo(p1);
        const m = new THREE.Matrix4().lookAt(p0, p1, new THREE.Vector3(0, 1, 0)).setPosition(mid.x, mid.y + 0.06, mid.z);
        k.add(new THREE.BoxGeometry(0.2, 0.18, len), RIDGE, m);
      }
    }
  } else {
    const al = Math.atan2(rh, d / 2), L = (d / 2 + ov) / Math.cos(al) + 0.05, ow = w + 0.8;
    const tri = new THREE.Shape(); tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rh); tri.lineTo(-d / 2, 0);
    k.extrude(tri, w, WALL, { pos: [-w / 2, h, 0], rot: [0, 90, 0] });
    for (const sz of [-1, 1]) {
      const zc = sz * ((d / 2 + ov) / 2 - 0.02), yc = yr - ((d / 2 + ov) / 2) * Math.tan(al) + t / (2 * Math.cos(al));
      k.box([ow, t, L], TILE, { pos: [0, yc, zc], rot: [sz * al / D2R, 0, 0] });
      if (lod === 0) {
        for (const sx of [-1, 1]) k.box([0.1, 0.32, L], BOARD, { pos: [sx * (ow / 2 + 0.03), yc - 0.08, zc], rot: [sz * al / D2R, 0, 0] });
        k.box([ow + 0.1, 0.26, 0.08], BOARD, { pos: [0, ye - 0.12, sz * (d / 2 + ov + 0.02)] });
      }
    }
    k.box([ow + 0.1, 0.22, 0.32], RIDGE, { pos: [0, yr + t / Math.cos(al) - 0.02, 0], rot: [45, 0, 0] });
  }
  // chimneys
  const nc = p.chimneys ?? 1;
  for (let i = 0; i < nc; i++) {
    const cx = (i === 0 ? 1 : -1) * (w / 2 - 1.3 - r() * 0.8), cz = p.roof === "hip" ? 0 : (r() < 0.5 ? 0 : -d / 5), y0 = h + rh * 0.3, y1 = yr + 1.7;
    const BR = stone("#7a5a4e", "#4a362e", { courses: { rows: 14, width: [2, 3], rowVar: 0.05, joint: 0.18, round: 0.1, wobble: 0.03 }, scale: 4, seed: 74 });
    k.box([1.1, y1 - y0, 0.85], BR, { pos: [cx, (y0 + y1) / 2, cz] });
    k.box([1.32, 0.2, 1.06], TRIM, { pos: [cx, y1 + 0.1, cz] });
    if (lod === 0) k.box([1.18, 0.14, 0.92], TRIM, { pos: [cx, y1 - 0.5, cz] });
    for (const sx of [-1, 1]) k.cyl(0.13, 0.17, 0.55, paint("#8a4a34", 0.85), { pos: [cx + sx * 0.25, y1 + 0.47, cz] }, 6);
  }
  return { object: k.build("cottage"), windows };
};
models.add("cottage", (p, seed) => cottageModel(p as CottageParams, seed));

// ---------------------------------------------------------------- spiral-stair pieces
/** one stone step of a spiral stair, in its own frame: centred on angle 0 (the +x axis; angles grow toward -z), tread
 *  top at y = 0, from radius rin to rout, `deg` wide. The underside slopes up by `rise` from front to back, so a
 *  flight of them makes a smooth helical soffit; the front edge has a rounded nosing over the step below. */
export const stepGeometry = (rin: number, rout: number, deg: number, rise: number, depth = 0.9, segs = 4) => {
  const pt = (r: number, phiDeg: number, y: number): V3 => [Math.cos(phiDeg * D2R) * r, y, -Math.sin(phiDeg * D2R) * r];
  const tris: V3[][] = [], phi = (i: number) => -deg / 2 + (deg * i) / segs, yb = (i: number) => -depth + (rise * i) / segs;
  for (let i = 0; i < segs; i++) {
    tris.push(...quad(pt(rin, phi(i), 0), pt(rout, phi(i), 0), pt(rout, phi(i + 1), 0), pt(rin, phi(i + 1), 0)));
    tris.push(...quad(pt(rin, phi(i), yb(i)), pt(rout, phi(i), yb(i)), pt(rout, phi(i + 1), yb(i + 1)), pt(rin, phi(i + 1), yb(i + 1))));
    tris.push(...quad(pt(rin, phi(i), 0), pt(rin, phi(i + 1), 0), pt(rin, phi(i + 1), yb(i + 1)), pt(rin, phi(i), yb(i))));
    tris.push(...quad(pt(rout, phi(i), 0), pt(rout, phi(i + 1), 0), pt(rout, phi(i + 1), yb(i + 1)), pt(rout, phi(i), yb(i))));
  }
  tris.push(...quad(pt(rin, phi(0), 0), pt(rout, phi(0), 0), pt(rout, phi(0), yb(0)), pt(rin, phi(0), yb(0))));
  tris.push(...quad(pt(rin, phi(segs), 0), pt(rout, phi(segs), 0), pt(rout, phi(segs), yb(segs)), pt(rin, phi(segs), yb(segs))));
  return polyGeo(tris, pt((rin + rout) / 2, 0, -depth / 2 + rise / 4));
};
/** the nosing of a step (a half-round lip along its front edge), in the step's frame */
export const nosingXf = (rin: number, rout: number, deg: number): THREE.Matrix4 => {
  const a = (-deg / 2) * D2R, mid = (rin + rout) / 2;
  const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  const off = new THREE.Vector3(Math.cos(a) * mid, -0.075, -Math.sin(a) * mid).add(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.045));
  return m.setPosition(off);
};

export type SconceParams = { candle?: boolean; wax?: string };
/** a wrought-iron wall sconce: a lobed back plate with rivets, a scrolled arm, a drip pan and socket holding an unlit
 *  candle stub. Origin: the back of the plate (against the wall), the arm reaching out along +z. */
export const sconceModel = (p: SconceParams, seed: number): Built => {
  const k = new Kit(), I = iron(), r = rng(seed);
  const plate = new THREE.Shape(); // a narrow back plate, waisted, with a pointed top and a round foot
  plate.moveTo(0, -0.42); plate.quadraticCurveTo(0.15, -0.4, 0.14, -0.26); plate.quadraticCurveTo(0.07, -0.1, 0.1, 0.12); plate.quadraticCurveTo(0.16, 0.3, 0.06, 0.4); plate.lineTo(0, 0.5);
  plate.lineTo(-0.06, 0.4); plate.quadraticCurveTo(-0.16, 0.3, -0.1, 0.12); plate.quadraticCurveTo(-0.07, -0.1, -0.14, -0.26); plate.quadraticCurveTo(-0.15, -0.4, 0, -0.42);
  k.extrude(plate, 0.035, I, { pos: [0, 0, 0] }, 0.01, 6);
  k.add(new THREE.TorusGeometry(0.07, 0.018, 5, 12), I, { pos: [0, 0.52, 0.03] });
  for (const y of [-0.3, 0.28]) k.sphere(0.03, I, { pos: [0, y, 0.05] }, 6, 4);
  k.tube([[0, -0.15, 0.04], [0, -0.22, 0.22], [0, -0.12, 0.42], [0, 0.05, 0.5]], 0.032, I, undefined, 16, 5);
  k.tube([[0, -0.15, 0.04], [0, -0.32, 0.12], [0, -0.38, 0.24], [0, -0.3, 0.3], [0, -0.24, 0.24]], 0.02, I, undefined, 14, 4);
  k.lathe([[0, 0], [0.2, 0.01], [0.23, 0.05], [0.21, 0.06], [0.06, 0.04], [0.06, 0.16], [0.075, 0.17], [0.07, 0.2], [0, 0.2]], I, { pos: [0, 0.05, 0.5] }, 14);
  if (p.candle !== false) {
    const W = wax(p.wax ?? "#e4dac4"), hh = 0.22 + r() * 0.2;
    k.lathe([[0, 0], [0.065, 0], [0.065, hh - 0.02], [0.055, hh], [0.02, hh - 0.01], [0, hh - 0.01]], W, { pos: [0, 0.22, 0.5] }, 10);
    k.tube([[0.064, 0.22 + hh, 0.5], [0.07, 0.22 + hh * 0.6, 0.51], [0.069, 0.22 + hh * 0.3, 0.52]], 0.015, W, undefined, 6, 4);
    k.tube([[0, 0.21 + hh, 0.5], [0.005, 0.27 + hh, 0.5], [0.015, 0.3 + hh, 0.505]], 0.009, paint("#141010", 0.9), undefined, 5, 4);
  }
  return { object: k.build("sconce") };
};
models.add("sconce", (p, seed) => sconceModel(p as SconceParams, seed));

/** a glass-free moonlit slit seen from inside: just the cold sky colour (used behind the stair windows) */
export const moonGlow = () => glass("#8ea2d8", 1, 1.4);
