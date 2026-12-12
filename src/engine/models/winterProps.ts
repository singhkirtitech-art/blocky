// Props for the indoor shots of "Don't Answer The Midnight Knock": the clawfoot bathtub the Tanner twins sleep in,
// the patchwork quilt the narrator hides under, the mayor's valve radio and wingback armchair, the grandfather clock
// striking midnight and a bedside alarm clock, a bedside / standard lamp that lights, Jory's dad's hammer, boards and
// nails, a pedestal basin for the bathroom, and the friendly bear ("I'd hold the door for a bear").
// Also two pose clips so cast actors can lie in a bed or a bath ("lieBack") and sit in the armchair ("sitChair").
// All hand-modelled with the kit; sizes against the 5-stud avatar. Pure functions of params and seed.
import * as THREE from "three";
import { clips } from "../anim/clips";
import { rng } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { reliefMaterial, type Field } from "../tex/relief";
import { boxProjectUv, frameShape, Kit, roundRect, type Profile, type V3 } from "./kit";
import { cloth, glass, glow, metal, paint, wood } from "./mats";
import { capEnv, smooth01, surface, sweep } from "./props";
import { vertical } from "./furniture";
import { models, type Built } from "./registry";

// ================================================================ pose clips for these props
// lieBack: lying on the back, face up, the head propped on a pillow, hands folded on the belly (the arms tuck in, so
// two kids fit side by side in the bath). The body lies along the actor's -z from its feet (actor pos = the feet),
// resting on the actor's `y` (a mattress top, the padding in the bath). Give the actor contactShadow 0.
clips.add("lieBack", { tracks: {
  torsoPitch: [{ f: 0, v: -90 }], rootY: [{ f: 0, v: 0.5 }], headPitch: [{ f: 0, v: 24 }],
  "L.shoulderPitch": [{ f: 0, v: 4 }], "R.shoulderPitch": [{ f: 0, v: 4 }], "L.shoulderRoll": [{ f: 0, v: -42 }], "R.shoulderRoll": [{ f: 0, v: -42 }],
} });
// head turns to layer over any pose (lieBack included): the face turns to the character's left (+) or right (-)
clips.add("headTurnL", { tracks: { headYaw: [{ f: 0, v: 55 }] } });
clips.add("headTurnR", { tracks: { headYaw: [{ f: 0, v: -55 }] } });
// sitChair: seated, thighs level and forward (Roblox sit), hands on the knees. Seat top at the actor's y + 1.65 (the
// armchair's seat); actor pos = the middle of the seat, 0.35 behind its front edge's centre... see armchair anchors.
clips.add("sitChair", { tracks: {
  "L.hipPitch": [{ f: 0, v: 90 }], "R.hipPitch": [{ f: 0, v: 90 }], rootY: [{ f: 0, v: 0.15 }],
  "L.shoulderPitch": [{ f: 0, v: 38 }], "R.shoulderPitch": [{ f: 0, v: 38 }],
} });

// ================================================================ helpers
const D2R = Math.PI / 180;
const mat4 = (pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: number | V3 = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...pos),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R)), typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale));
const cache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (cache.get(key) as M) ?? (cache.set(key, make()).get(key) as M);
const hex = (c: THREE.Color) => "#" + c.getHexString();
const shade = (c: string, k: number) => hex(new THREE.Color(c).multiplyScalar(k));
const mix = (a: string, b: string, t: number) => hex(new THREE.Color(a).lerp(new THREE.Color(b), t));
/** the point of a (y, a, b) profile curve at height y (the curve's x component runs up monotonically) */
const atY = (c: THREE.CatmullRomCurve3, y: number) => {
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (c.getPoint(m).x < y) lo = m; else hi = m; }
  return c.getPoint((lo + hi) / 2);
};
/** superellipse unit point at angle th (n = 2 is an ellipse, larger = squarer) */
const se = (th: number, n: number): [number, number] => {
  const c = Math.cos(th), s = Math.sin(th);
  return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
};
const enamel = (c: string) => once(`enamel ${c}`, () => new THREE.MeshStandardMaterial({ color: c, roughness: 0.14, metalness: 0.02 }));
// polished metals read dark without an environment map: keep metalness moderate so the lights show their shine
const chrome = () => metal("#e9edf3", 0.2, 0.55);
const brass = (c = "#c8a050") => metal(c, 0.3, 0.6);

/** a plump pillow: lens-shaped section, pinched corners, a piped seam round its edge. Size [w (x), h (y), d (z)], centred */
const pillowGeo = (w: number, h: number, d: number, side: 1 | -1) => surface(18, 14, (u, v) => {
  const s = u * 2 - 1, t = v * 2 - 1;
  const x = s * (w / 2) * (1 - 0.07 * (1 - t * t)), z = t * (d / 2) * (1 - 0.07 * (1 - s * s));
  const y = side * (h / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.6)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.6)), 0.5);
  return [x, y, z];
}, { flip: side > 0 });
const pillow = (k: Kit, m: THREE.Material, size: V3, x: THREE.Matrix4) => {
  const [w, h, d] = size;
  k.add(pillowGeo(w, h, d, 1), m, x); k.add(pillowGeo(w, h, d, -1), m, x);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.25), sz = Math.sign(s) * Math.pow(Math.abs(s), 0.25);
    pts.push(new THREE.Vector3(sx * (w / 2) * (1 - 0.07 * (1 - sz * sz)), 0, sz * (d / 2) * (1 - 0.07 * (1 - sx * sx))));
  }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.025, 5, true), m, x);
};

/** a cloth slab (quilt, blanket) built from cross-sections. section(v) gives a polyline across the slab in its plane
 *  (c = across, y), drawn so that its top side is on the left of the walking direction (left hem up, over, down to the
 *  right hem). along(v) = the coordinate along the slab: z (axis "z", section across x) or x (axis "x", across z).
 *  The slab is th thick, rounded shut at its hems and ends; puff(s, a) pushes the top out (quilting); fold(s, a, depth)
 *  ripples the hanging parts. UVs are in studs / tile so a texture keeps its real size. */
type SlabOpts = { nv: number; nu?: number; section: (v: number) => [number, number][]; along: (v: number) => number; axis: "x" | "z"; th: number;
  puff?: (s: number, a: number, up: number) => number; fold?: (s: number, a: number, depth: number) => number; tile: number; endRound?: number; hemRound?: number };
const clothSlab = (o: SlabOpts) => {
  const nu = o.nu ?? 80, ring = 2 * (nu + 1), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let prev: [number, number][] | null = null;
  const cum = new Float64Array(nu + 1); // distance travelled along the slab by each column (keeps patches square over lumps)
  for (let j = 0; j <= o.nv; j++) {
    const v = j / o.nv, a = o.along(v), raw = o.section(v);
    // resample the polyline evenly by arc length
    const L: number[] = [0];
    for (let i = 1; i < raw.length; i++) L.push(L[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
    const total = L[L.length - 1] || 1, P: [number, number][] = [];
    for (let i = 0, k = 1; i <= nu; i++) {
      const s = (i / nu) * total;
      while (k < L.length - 1 && L[k] < s) k++;
      const t = (s - L[k - 1]) / ((L[k] - L[k - 1]) || 1);
      P.push([raw[k - 1][0] + (raw[k][0] - raw[k - 1][0]) * t, raw[k - 1][1] + (raw[k][1] - raw[k - 1][1]) * t]);
    }
    const yTopIdx = P.reduce((b, q, i) => (q[1] > P[b][1] ? i : b), 0), yMax = P[yTopIdx][1];
    const outer: V3[] = [], inner: V3[] = [];
    for (let i = 0; i <= nu; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[Math.min(nu, i + 1)], dc = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dc, dy) || 1;
      const nc = -dy / len, ny = dc / len, s = (i / nu) * total, depth = Math.max(0, yMax - P[i][1]);
      const env = capEnv(i / nu, o.hemRound ?? 0.012) * capEnv(v, o.endRound ?? 0.03);
      const extra = (o.puff ? o.puff(s, a, ny) : 0) + (o.fold ? o.fold(s, a, depth) : 0);
      const ho = (o.th / 2) * env + extra * env, hi = (o.th / 2) * env - (o.fold ? o.fold(s, a, depth) : 0) * env;
      const put = (c: number, y: number): V3 => o.axis === "z" ? [c, y, a] : [a, y, c];
      outer.push(put(P[i][0] + nc * ho, P[i][1] + ny * ho));
      inner.push(put(P[i][0] - nc * hi, P[i][1] - ny * hi));
      void s;
    }
    for (let i = 0; i <= nu; i++) cum[i] = prev ? cum[i] + Math.hypot(P[i][0] - prev[i][0], P[i][1] - prev[i][1], a - o.along((j - 1) / o.nv)) : a;
    prev = P;
    const mid = (total / 2);
    for (let i = 0; i <= nu; i++) { pos.push(...outer[i]); uv.push(((i / nu) * total - mid) / o.tile, cum[i] / o.tile); }
    for (let i = nu; i >= 0; i--) { pos.push(...inner[i]); uv.push(((i / nu) * total - mid) / o.tile, cum[i] / o.tile); }
  }
  for (let j = 0; j < o.nv; j++) for (let i = 0; i < ring; i++) {
    const a = j * ring + i, b = j * ring + ((i + 1) % ring), c = a + ring, d = b + ring;
    if (o.axis === "z") idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};

/** woven wool: a fine twill relief under a drawn pattern (canvas drawn by `draw` on a 512 square) */
const wovenMat = (key: string, draw: (g: CanvasRenderingContext2D, S: number) => void, o: { rough?: number; strength?: number } = {}) => once(`woven ${key}`, () => {
  const S = 512, { canvas, ctx } = makeCanvas(S);
  draw(ctx, S);
  const height: Field = { data: new Float32Array(S * S), size: S };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) height.data[y * S + x] = 0.5 + 0.3 * Math.sin(((x + y) * Math.PI) / 3) * (((x >> 2) + (y >> 2)) % 2 ? 1 : 0.6);
  const n = noiseCanvas({ size: S, seed: 17, dark: "#000000", light: "#ffffff", baseCells: 10, octaves: 4, contrast: 1, grain: 0.35 });
  ctx.globalAlpha = 0.13; ctx.globalCompositeOperation = "overlay"; ctx.drawImage(n, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  return reliefMaterial(canvas, height, { repeat: [1, 1], strength: o.strength ?? 0.7, cavity: 0.06, roughness: o.rough ?? 0.96 });
});
/** a tartan wool blanket: bands of the base, an accent and a thin line, crossing (the overlaps darken) */
const tartan = (base: string, accent: string, line: string) => wovenMat(`tartan ${base} ${accent} ${line}`, (g, S) => {
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  const bands: [number, number, string, number][] = [[0.0, 0.22, accent, 0.75], [0.3, 0.06, shade(base, 0.55), 0.8], [0.44, 0.03, line, 0.9], [0.62, 0.22, accent, 0.75], [0.9, 0.04, line, 0.85]];
  for (const [p, w, c, a] of bands) { g.globalAlpha = a * 0.55; g.fillStyle = c; g.fillRect(p * S, 0, w * S, S); g.fillRect(0, p * S, S, w * S); }
  g.globalAlpha = 0.18; g.fillStyle = "#000"; for (let i = 0; i < S; i += 4) g.fillRect(i, 0, 1, S); // twill lines
  g.globalAlpha = 1;
});

// ================================================================ bathtub
export type BathtubParams = {
  /** painted cast-iron outside, white enamel inside, the claw feet and the taps */
  outside?: string; enamel?: string; feet?: string; taps?: string;
  /** what fills it: "twins" = a padding of folded quilts, two pillows (one at each end) and a tartan blanket over two
   *  sleeping kids (draped over the front rim); "empty" = a bare tub */
  fill?: "twins" | "empty";
  blanket?: string; blanketAccent?: string; blanketLine?: string; pillow?: string; padding?: string;
};
/** a double-ended roll-top cast-iron bath on four claw-and-ball feet: superellipse body flaring to a rolled rim,
 *  sloped backrests at both ends, a glossy enamel inside with a plug hole, a deck mixer with cross-head taps, an
 *  arched spout and a telephone shower in its cradle on the back rim, a ball chain with its plug hanging over the side.
 *  8 long (x) x 4.3 wide (z), the rim 2.95 high. Origin: the floor under its centre; the taps on the back (-z) side.
 *  Anchors (fill "twins"): kidA / kidB = feet of each sleeper for an actor with clip "lieBack" and scale 0.8
 *  (kid A yaw 90: head at the -x end, back half; kid B yaw -90: head at the +x end, front half); headA / headB. */
export const bathtubModel = (p: BathtubParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), A = 4.0, B = 2.15, N = 3.2, rimY = 2.86, rimR = 0.13;
  const OUT = paint(p.outside ?? "#24423a", 0.42), EN = enamel(p.enamel ?? "#f3f0e8"), FEET = metal(p.feet ?? "#c09a48", 0.32, 0.6), CH = p.taps ? metal(p.taps, 0.2, 0.55) : chrome();
  const ring = (u: number, a: number, b: number): [number, number] => { const [cx, sz] = se(u * Math.PI * 2, N); return [cx * a, sz * b]; };
  // outer skin: from the rounded bottom up to just under the roll (y, share of A, share of B)
  const outer = new THREE.CatmullRomCurve3([[0.6, 0.78, 0.66], [0.64, 0.85, 0.77], [0.74, 0.9, 0.85], [0.95, 0.925, 0.89], [1.4, 0.952, 0.925], [2.0, 0.972, 0.955], [2.5, 0.988, 0.982], [2.78, 1.0, 1.0]]
    .map(([y, a, b]) => new THREE.Vector3(y, a, b)));
  k.add(surface(72, 24, (u, v) => { const q = outer.getPoint(v), [x, z] = ring(u, q.y * A, q.z * B); return [x, q.x, z]; }, { closeU: true, flip: true }), OUT);
  // the underside, closing the bottom
  k.add(surface(72, 4, (u, v) => { const [x, z] = ring(u, 0.78 * A * (1 - v), 0.66 * B * (1 - v)); return [x, 0.6 - 0.02 * v, z]; }, { closeU: true }), OUT);
  // the rolled rim: a tube round the top
  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i < 96; i++) { const [x, z] = ring(i / 96, A - 0.06, B - 0.06); rimPts.push(new THREE.Vector3(x, rimY, z)); }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 160, rimR, 10, true), EN);
  // inner skin: from the rim down the sloped ends and sides to the floor (absolute half sizes)
  const inner = new THREE.CatmullRomCurve3([[1.0, A * 0.6, B * 0.55], [1.04, A * 0.67, B * 0.66], [1.16, A * 0.73, B * 0.75], [1.5, A * 0.8, B * 0.83], [2.1, A * 0.88, B * 0.89], [2.6, A - 0.24, B - 0.22], [2.86, A - 0.17, B - 0.17]]
    .map(([y, a, b]) => new THREE.Vector3(y, a, b)));
  k.add(surface(72, 24, (u, v) => { const q = inner.getPoint(v), [x, z] = ring(u, q.y, q.z); return [x, q.x, z]; }, { closeU: true }), EN);
  k.add(surface(72, 4, (u, v) => { const [x, z] = ring(u, A * 0.6 * (1 - v), B * 0.55 * (1 - v)); return [x, 1.0 - 0.015 * v, z]; }, { closeU: true, flip: true }), EN);
  // plug hole near the tap side, and the overflow grate on the back wall below the taps
  k.cyl(0.13, 0.13, 0.02, CH, { pos: [0, 1.0, -0.3] }, 20); k.cyl(0.08, 0.08, 0.025, paint("#141414", 0.6), { pos: [0, 1.0, -0.3] }, 16);
  k.add(new THREE.TorusGeometry(0.15, 0.03, 8, 20), CH, { pos: [0, 2.25, -(B * 0.93) + 0.02], rot: [-12, 0, 0] });
  k.cyl(0.13, 0.13, 0.03, CH, { pos: [0, 2.25, -(B * 0.93) + 0.02], rot: [78, 0, 0] }, 18);
  // four claw-and-ball feet: a ball, three claws gripping it, a flared leg rising into the tub's belly
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const fx = sx * A * 0.62, fz = sz * B * 0.46, ox = sx * 0.16, oz = sz * 0.1;
    k.sphere(0.2, FEET, { pos: [fx + ox, 0.2, fz + oz] }, 16, 12);
    for (let c = -1; c <= 1; c++) {
      const a = Math.atan2(sz, sx) + c * 0.75, dx = Math.cos(a), dz = Math.sin(a);
      k.tube([[fx + ox + dx * 0.05, 0.42, fz + oz + dz * 0.05], [fx + ox + dx * 0.2, 0.34, fz + oz + dz * 0.2], [fx + ox + dx * 0.25, 0.16, fz + oz + dz * 0.25], [fx + ox + dx * 0.17, 0.04, fz + oz + dz * 0.17]], 0.055, FEET, undefined, 10, 6);
      k.sphere(0.06, FEET, { pos: [fx + ox + dx * 0.17, 0.04, fz + oz + dz * 0.17] }, 8, 6);
    }
    k.lathe([[0.17, 0], [0.13, 0.08], [0.1, 0.16], [0.11, 0.24], [0.16, 0.3], [0.24, 0.34], [0.3, 0.37], [0.28, 0.4], [0, 0.42]], FEET, { pos: [fx + ox, 0.32, fz + oz], rot: [-sz * 10, 0, sx * 12] }, 16);
    k.box([0.5, 0.1, 0.42], FEET, { pos: [fx + ox * 0.4, 0.66, fz + oz * 0.4], rot: [-sz * 4, 0, sx * 5] }, 0.04);
  }
  // deck mixer on the back rim: two pillar valves with cross heads, a bridge, an arched spout, a telephone shower
  const tz = -(B - 0.06), ty = rimY + rimR;
  for (const sx of [-1, 1]) {
    k.lathe([[0.13, 0], [0.13, 0.04], [0.09, 0.08], [0.075, 0.3], [0.1, 0.33], [0.1, 0.42], [0.07, 0.45], [0.05, 0.5], [0, 0.5]], CH, { pos: [sx * 0.5, ty, tz] }, 18);
    for (let s = 0; s < 4; s++) { const a = s * 90 + 45; k.cyl(0.025, 0.03, 0.2, CH, { pos: [sx * 0.5 + Math.cos(a * D2R) * 0.1, ty + 0.52, tz + Math.sin(a * D2R) * 0.1], rot: [0, -a, 90] }, 8); k.sphere(0.04, CH, { pos: [sx * 0.5 + Math.cos(a * D2R) * 0.2, ty + 0.52, tz + Math.sin(a * D2R) * 0.2] }, 8, 6); }
    k.cyl(0.055, 0.055, 0.04, enamel("#ffffff"), { pos: [sx * 0.5, ty + 0.55, tz] }, 14);
    k.cyl(0.03, 0.03, 0.005, paint(sx < 0 ? "#c02020" : "#2050c0", 0.4), { pos: [sx * 0.5, ty + 0.573, tz] }, 12);
  }
  k.cyl(0.055, 0.055, 1.0, CH, { pos: [0, ty + 0.3, tz], rot: [0, 0, 90] }, 12);
  k.sphere(0.09, CH, { pos: [0, ty + 0.3, tz] }, 12, 8);
  k.tube([[0, ty + 0.3, tz], [0, ty + 0.75, tz + 0.05], [0, ty + 0.85, tz + 0.35], [0, ty + 0.62, tz + 0.62]], 0.06, CH, undefined, 24, 10);
  k.lathe([[0.06, 0], [0.085, -0.05], [0.07, -0.1], [0, -0.1]], CH, { pos: [0, ty + 0.62, tz + 0.62] }, 14);
  for (const sx of [-1, 1]) k.tube([[sx * 0.22, ty + 0.3, tz], [sx * 0.24, ty + 0.62, tz - 0.02], [sx * 0.2, ty + 0.72, tz - 0.05]], 0.03, CH, undefined, 8, 6); // cradle forks
  k.tube([[-0.42, ty + 0.75, tz - 0.06], [-0.2, ty + 0.73, tz - 0.06], [0.2, ty + 0.73, tz - 0.06], [0.4, ty + 0.78, tz - 0.06]], 0.045, CH, undefined, 12, 8); // handset grip
  k.lathe([[0, 0], [0.07, 0.01], [0.11, 0.08], [0.12, 0.14], [0, 0.15]], CH, { pos: [0.44, ty + 0.8, tz - 0.06], rot: [0, 0, -100] }, 16);  // shower rose
  k.lathe([[0, 0], [0.05, 0], [0.07, 0.06], [0, 0.07]], CH, { pos: [-0.44, ty + 0.76, tz - 0.06], rot: [0, 0, 95] }, 10);
  k.tube([[-0.5, ty + 0.73, tz - 0.06], [-0.75, ty + 0.4, tz - 0.12], [-0.6, ty + 0.05, tz - 0.12], [-0.3, ty + 0.25, tz - 0.02]], 0.03, paint("#d8d8d8", 0.4, 0.5), undefined, 24, 6); // the hose
  // ball chain from the bridge over the front of the rim, the plug dangling outside
  const ch = new THREE.CatmullRomCurve3([[0.12, ty + 0.28, tz + 0.05], [0.4, ty + 0.05, tz - 0.05], [0.75, ty - 0.02, tz - 0.18], [0.95, ty - 0.6, tz - 0.25], [1.05, ty - 1.2, tz - 0.24]].map((q) => new THREE.Vector3(...q)));
  const nBalls = 34, ball = new THREE.SphereGeometry(0.03, 6, 4);
  for (let i = 0; i <= nBalls; i++) { const q = ch.getPointAt(i / nBalls); k.add(ball, CH, { pos: [q.x, q.y, q.z] }); }
  const end = ch.getPointAt(1);
  k.lathe([[0, 0], [0.13, 0], [0.15, 0.03], [0.13, 0.12], [0.11, 0.14], [0, 0.14]], paint("#1c1a1a", 0.55), { pos: [end.x, end.y - 0.17, end.z] }, 16);
  k.add(new THREE.TorusGeometry(0.04, 0.012, 6, 12), CH, { pos: [end.x, end.y - 0.02, end.z] });
  // ---- what is in it
  const anchors: Record<string, V3> = {};
  if ((p.fill ?? "twins") === "twins") {
    const padTop = 1.55, pad = cloth(p.padding ?? "#e8dcc8", { scale: 1.4 });
    // the padding: folded quilts filling the bottom, a soft quilted top tucked to the walls
    const pq = atY(inner, padTop);
    k.add(surface(72, 12, (u, v) => {
      const sh = 1 - v, [x, z] = ring(u, (pq.y - 0.04) * sh, (pq.z - 0.04) * sh);
      return [x, padTop - 0.06 * (1 - smooth01(0, 0.25, v)) + 0.035 * Math.sin(x * 3.1) * Math.sin(z * 2.7) * smooth01(0, 0.3, v), z];
    }, { closeU: true }), pad);
    // the sleepers: kid A (head at -x, back half), kid B (head at +x, front half), 0.8 scale, lying on the padding
    const hx = A - 1.0, zk = 0.55, s = 0.8;
    anchors.kidA = [-hx + 3.65 * s, padTop, -zk]; anchors.kidB = [hx - 3.65 * s, padTop, zk];
    anchors.headA = [-hx, padTop + 0.55, -zk]; anchors.headB = [hx, padTop + 0.55, zk];
    // two pillows, leaning on the sloped ends under the heads
    const PIL = cloth(p.pillow ?? "#f2eee6", { scale: 1.0 });
    pillow(k, PIL, [1.25, 0.5, 2.1], mat4([-(A - 0.72), padTop + 0.42, -zk * 0.55], [0, 0, -38]));
    pillow(k, PIL, [1.25, 0.5, 2.1], mat4([A - 0.72, padTop + 0.42, zk * 0.55], [0, 0, 38]));
    // the blanket: across the middle, over both bodies (lumps), tucked in at the back, over the front rim and down
    const BL = tartan(p.blanket ?? "#2c4a7a", p.blanketAccent ?? "#8a2a2a", p.blanketLine ?? "#e8d8a0");
    const x0 = -hx + 0.62, x1 = hx - 0.62;
    const body = (x: number, z: number) => { // height of the sleepers' bodies above the padding (0..1), soft-edged
      const one = (dir: number, zc: number) => {
        const t = (x - (-dir * hx)) * dir;                      // distance from this kid's head end along the body
        const shoulders = smooth01(0.3, 0.75, t) * (1 - smooth01(4.0, 4.5, t)), w = t < 2.9 ? 1.35 : 0.85;
        return shoulders * (1 - smooth01(w - 0.3, w + 0.3, Math.abs(z - zc))) * (t < 2.9 ? 0.82 : 0.72);
      };
      return Math.max(one(1, -zk), one(-1, zk));
    };
    const wallZ = (x: number, y: number, side: number) => { // inner wall z at x, height y
      const q = atY(inner, y), t = Math.min(0.999, Math.abs(x) / q.y);
      return side * q.z * Math.pow(1 - Math.pow(t, N), 1 / N);
    };
    k.add(clothSlab({ nv: 40, nu: 90, axis: "x", th: 0.09, tile: 3.2, along: (v) => x0 + (x1 - x0) * v,
      section: (v) => {
        const x = x0 + (x1 - x0) * v, pts: [number, number][] = [], yb = padTop + 0.06;
        const zb = wallZ(x, yb + 0.3, -1) + 0.12, zf = wallZ(x, 2.4, 1) - 0.06;
        for (let i = 0; i <= 30; i++) { const z = zb + (zf - zb) * (i / 30), lift = body(x, z) * 0.78 + 0.18 + 0.05 * Math.sin(z * 4 + x * 1.3); pts.push([z, yb + lift * smooth01(0, 0.12, i / 30)]); }
        const rz = wallZ(x, rimY, 1) + 0.1;
        pts.push([zf + 0.08, 2.62], [rz - 0.12, rimY + rimR + 0.06], [rz + 0.05, rimY + rimR + 0.07], [rz + 0.2, rimY + 0.02], [rz + 0.22, 2.4], [rz + 0.2, 1.7 + 0.1 * Math.sin(x * 2.1)]);
        return pts;
      },
      fold: (_s, a, depth) => depth > 0.6 ? 0.04 * smooth01(0.6, 1.4, depth) * Math.sin(a * 3.3 + seed) : 0,
      endRound: 0.04 }), BL);
    // the blanket's turned-down edges at the two ends (a band folded back over itself)
    void r;
  }
  return { object: k.build("bathtub"), anchors };
};
models.add("bathtub", (p, seed) => bathtubModel(p as BathtubParams, seed));

// ================================================================ patchwork quilt
const QUILT_PALETTE = ["#b8362e", "#e2b84e", "#3f6e8c", "#7a9a5a", "#efe4cc", "#2a3a5a", "#c8743e", "#8a5a8a", "#d88a8a", "#5a8a8a"];
/** a patchwork top: 8 x 8 patches per tile, each a different fabric (plain, gingham, stripes, dots, sprigs, half-square
 *  triangles, a little star), joined by seams, with running-stitch quilting inside each patch */
const patchwork = (palette: string[], seed: number) => once(`patch ${palette.join()} ${seed}`, () => {
  const S = 1024, n = 8, w = S / n, { canvas, ctx: g } = makeCanvas(S), r = rng(seed), pick = () => palette[Math.floor(r() * palette.length)];
  const height: Field = { data: new Float32Array(S * S).fill(0.8), size: S };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * w, y = j * w, a = pick(), b = mix(pick(), "#f4ecd8", 0.35), kind = Math.floor(r() * 7);
    g.save(); g.beginPath(); g.rect(x, y, w, w); g.clip();
    g.fillStyle = a; g.fillRect(x, y, w, w);
    if (kind === 1) { g.fillStyle = b; g.globalAlpha = 0.55; for (let q = 0; q < w; q += 16) { g.fillRect(x + q, y, 8, w); g.fillRect(x, y + q, w, 8); } g.globalAlpha = 1; } // gingham
    if (kind === 2) { g.fillStyle = b; for (let q = 0; q < w; q += 14) g.fillRect(x + q, y, 5, w); }                                                      // stripes
    if (kind === 3) { g.fillStyle = b; for (let q = 0; q < 5; q++) for (let t = 0; t < 5; t++) { g.beginPath(); g.arc(x + 13 + q * 26 + (t % 2) * 13, y + 13 + t * 26, 4.5, 0, 7); g.fill(); } } // dots
    if (kind === 4) { // sprigs: little five-petal flowers on a stem with two leaves
      for (let q = 0; q < 6; q++) {
        const fx = x + 14 + r() * (w - 28), fy = y + 14 + r() * (w - 28);
        g.strokeStyle = "#4a6a3a"; g.lineWidth = 2; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + 4, fy + 12); g.stroke();
        g.fillStyle = "#5a7a42"; g.beginPath(); g.ellipse(fx + 6, fy + 8, 4, 2, 0.6, 0, 7); g.fill();
        g.fillStyle = b; for (let pt = 0; pt < 5; pt++) { const an = (pt / 5) * Math.PI * 2; g.beginPath(); g.arc(fx + Math.cos(an) * 4, fy + Math.sin(an) * 4, 3, 0, 7); g.fill(); }
        g.fillStyle = "#e8c84a"; g.beginPath(); g.arc(fx, fy, 2, 0, 7); g.fill();
      }
    }
    if (kind === 5) { g.fillStyle = b; g.beginPath(); if (r() < 0.5) { g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x, y + w); } else { g.moveTo(x + w, y); g.lineTo(x + w, y + w); g.lineTo(x, y); } g.fill(); } // half-square triangles
    if (kind === 6) { g.fillStyle = b; g.beginPath(); for (let q = 0; q < 10; q++) { const an = -Math.PI / 2 + (q * Math.PI) / 5, rr = q % 2 ? 16 : 40; g.lineTo(x + w / 2 + Math.cos(an) * rr, y + w / 2 + Math.sin(an) * rr); } g.fill(); } // star
    // a faint weave and some fading
    g.globalAlpha = 0.07; g.fillStyle = "#000"; for (let q = 0; q < w; q += 3) g.fillRect(x + q, y, 1, w);
    g.globalAlpha = 1; g.restore();
    // running stitches 9 px inside the seam
    g.save(); g.setLineDash([7, 6]); g.strokeStyle = "rgba(250,244,230,0.75)"; g.lineWidth = 2; g.strokeRect(x + 10, y + 10, w - 20, w - 20); g.restore();
  }
  // seams: a dark crease between patches, low in the relief (the quilting pulls them in)
  for (let q = 0; q <= n; q++) {
    const c = Math.round(q * w) % S;
    g.fillStyle = "rgba(30,20,20,0.45)"; g.fillRect(c - 2, 0, 4, S); g.fillRect(0, c - 2, S, 4);
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = Math.min(x % w, w - (x % w)) / (w / 2), dy = Math.min(y % w, w - (y % w)) / (w / 2);
    height.data[y * S + x] = 0.15 + 0.85 * Math.sqrt(Math.min(1, dx * 1.6) * Math.min(1, dy * 1.6));
  }
  return reliefMaterial(canvas, height, { repeat: [1, 1], strength: 1.4, cavity: 0.16, roughness: 0.95 });
});

export type QuiltParams = {
  /** the bed it lies on (as the `bed` model: width, length; the mattress top and the duvet under it) */
  width?: number; length?: number;
  /** height of whatever it rests on (default 2.3: just over the bed model's duvet), and where its sides end */
  rest?: number; hem?: number;
  /** where it starts at the head end (z, bed space; default -1.75, below the pillows; "curled" covers the pillows too) */
  z0?: number;
  /** what is under it: nobody; a sleeper lying on their back (head on the pillow, the quilt up to the chin; place an
   *  actor with clip "lieBack" at anchor "feet"); or a kid curled up hiding, the quilt over his head */
  lump?: "none" | "lying" | "curled";
  /** the sleeper's scale ("lying"); the hiding kid's centre ("curled") */
  scale?: number; lumpX?: number; lumpZ?: number;
  /** "curled": a gap in the quilt where the kid's eyes peek out, facing `peek` degrees (0 = toward the foot, +z;
   *  90 = toward +x); his skin and hair colours; where the eyes look [x, y] (-1..1) */
  eyes?: boolean; peek?: number; skin?: string; hair?: string; look?: [number, number];
  palette?: string[]; binding?: string; backing?: string;
};
/** a patchwork quilt draped over a bed: quilted puffs per patch, a binding round its edge, soft folds where it hangs,
 *  a turned-down edge at the head end. Lies over the `bed` model (same origin and rotation as the bed). Anchors:
 *  "feet" (lying: where the actor's feet go, at the actor's y), "eyes" (curled: the peeking gap). */
export const quiltModel = (p: QuiltParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), W = p.width ?? 5, L = p.length ?? 7.6, rest = p.rest ?? 2.3, hem = p.hem ?? 1.24, th = 0.11;
  const lump = p.lump ?? "none", sc = p.scale ?? 1, mTop = 2.0;
  const mz0 = -L / 2 + 0.4, mz1 = L / 2 - 0.4, halfW = W / 2 + 0.02, rc = 0.3;
  const z0 = p.z0 ?? (lump === "curled" ? mz0 - 0.05 : lump === "lying" ? -L / 2 + 0.4 + 0.95 + 0.3 * sc : -1.75), z1 = mz1 - 0.02;
  const anchors: Record<string, V3> = {};
  // ---- the height of the top surface over the bed (x, z), before quilting
  const lx = p.lumpX ?? 0, lz = p.lumpZ ?? (lump === "curled" ? -0.3 : 0);
  const headZ = -L / 2 + 0.4 + 0.95;                               // a sleeper's head centre, on the pillow
  const smax = (a: number, b: number, k0 = 0.12) => { const h = Math.max(0, Math.min(1, 0.5 + (b - a) / (2 * k0))); return a * (1 - h) + b * h + k0 * h * (1 - h); };
  const box = (x: number, z: number, x0: number, x1: number, zA: number, zB: number, soft: number) =>
    (1 - smooth01(-soft, soft, Math.max(x0 - x, x - x1))) * (1 - smooth01(-soft, soft, Math.max(zA - z, z - zB)));
  const H = (x: number, z: number) => {
    let y = rest + th / 2;
    if (lump === "lying") {
      const yb = mTop + 0.12, neck = headZ + 0.6 * sc, hip = neck + 2 * sc, feet = hip + 2 * sc;
      const torso = box(x, z, -1.5 * sc, 1.5 * sc, neck - 0.2, hip, 0.55 * sc), legs = box(x, z, -0.95 * sc, 0.95 * sc, hip - 0.2, feet + 0.35, 0.5 * sc);
      const body = yb + (sc + 0.12) * Math.sqrt(Math.max(torso, legs * 0.97)) + th / 2;
      y = smax(y, body, 0.15);
      anchors.feet = [0, yb, feet];
    }
    if (lump === "curled") {
      const d = Math.hypot((x - lx) / 2.1, (z - lz) / 2.0), h = 2.2 * sc;
      const dome = d < 1 ? Math.pow(1 - d * d, 0.55) : 0;
      const wr = 0.05 * Math.sin(Math.atan2(z - lz, x - lx) * 7 + seed) * smooth01(0.3, 0.9, d) * (1 - smooth01(0.95, 1.1, d));
      y = smax(y, rest + th / 2 + h * dome + wr, 0.3);
      // the pillows under the quilt at the head end
      const pil = box(x, z, -2.0, 2.0, mz0 + 0.05, mz0 + 1.05, 0.35);
      y = smax(y, mTop + 0.68 * pil + th / 2, 0.15);
    }
    return y;
  };
  // ---- cross-section across x at z: up the left side, over the top, down the right
  const section = (z: number): [number, number][] => {
    const pts: [number, number][] = [], fl = 0.06;
    const yl = H(-halfW + rc, z), yr = H(halfW - rc, z);
    pts.push([-halfW - fl, hem]);
    for (let i = 1; i <= 6; i++) pts.push([-halfW - fl * (1 - i / 6), hem + (yl - rc - hem) * (i / 6)]);
    for (let i = 1; i <= 5; i++) { const an = Math.PI - (i / 6) * (Math.PI / 2); pts.push([-halfW + rc + Math.cos(an) * rc, yl - rc + Math.sin(an) * rc]); }
    for (let i = 0; i <= 60; i++) { const x = -halfW + rc + (2 * (halfW - rc) * i) / 60; pts.push([x, H(x, z)]); }
    for (let i = 1; i <= 5; i++) { const an = Math.PI / 2 - (i / 6) * (Math.PI / 2); pts.push([halfW - rc + Math.cos(an) * rc, yr - rc + Math.sin(an) * rc]); }
    for (let i = 0; i <= 6; i++) pts.push([halfW + fl * (i / 6), yr - rc - (yr - rc - hem) * (i / 6)]);
    return pts;
  };
  const tile = 6.4, cell = tile / 8, pal = p.palette ?? QUILT_PALETTE;
  const PW = patchwork(pal, seed % 97);
  k.add(clothSlab({ nv: lump === "curled" ? 90 : 64, nu: 120, axis: "z", th, tile, along: (v) => z0 + (z1 - z0) * v, section: (v) => section(z0 + (z1 - z0) * v),
    puff: (s, a, up) => up > 0.55 ? 0.05 * Math.sqrt(Math.abs(Math.sin((Math.PI * s) / cell)) * Math.abs(Math.sin((Math.PI * (a - z0)) / cell))) : 0.02,
    fold: (_s, a, depth) => 0.07 * smooth01(0.1, 0.9, depth) * (Math.sin(a * 2.4 + seed) * 0.7 + Math.sin(a * 5.1 + seed * 2) * 0.3),
    endRound: 0.012, hemRound: 0.008 }), PW);
  // ---- binding: a rolled strip round the edge (the two hems and the head end)
  const BIND = cloth(p.binding ?? "#7a2a2a", { scale: 1.2 });
  for (const side of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) { const z = z0 + 0.05 + (z1 - z0 - 0.1) * (i / 40), a = z * 2.4 + seed; pts.push(new THREE.Vector3(side * (halfW + 0.06 + 0.07 * Math.sin(a) * 0.7), hem + 0.02, z)); }
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.05, 6, false), BIND);
  }
  for (const zz of [z0 + 0.03, z1 - 0.03]) {
    const sec = section(zz), pts = sec.filter((_, i) => i % 2 === 0).map(([x, y]) => new THREE.Vector3(x, y + 0.01, zz));
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.06, 6, false), BIND);
  }
  // ---- the head end turned down: the plain backing folded back over the top, a band 0.5 wide
  if (lump !== "curled") {
    const BACK = cloth(p.backing ?? "#efe6d0", { scale: 1.3 }), zb0 = z0 + 0.06, zb1 = z0 + 0.55;
    k.add(clothSlab({ nv: 8, nu: 100, axis: "z", th: 0.06, tile: 2, along: (v) => zb0 + (zb1 - zb0) * v,
      section: (v) => section(zb0 + (zb1 - zb0) * v).map(([x, y]) => [x * 1.015, y + th / 2 + 0.06 + 0.04 * Math.sin(v * Math.PI)] as [number, number]).filter(([, y]) => y > hem + 0.45),
      endRound: 0.15, hemRound: 0.03 }), BACK);
  }
  // ---- the hiding kid's eyes peeking out of a gap in the quilt
  if (lump === "curled" && p.eyes !== false) {
    const ph = (p.peek ?? 0) * D2R, dx = Math.sin(ph), dz = Math.cos(ph);
    // find the point on the dome surface in that direction at about half its height
    let best = 0;
    for (let t = 0.3; t < 2.4; t += 0.01) { const y = H(lx + dx * t, lz + dz * t); if (y > rest + 1.25 * sc) best = t; }
    const gx = lx + dx * best, gz = lz + dz * best, gy = H(gx, gz);
    const slope = (H(lx + dx * (best - 0.05), lz + dz * (best - 0.05)) - H(lx + dx * (best + 0.05), lz + dz * (best + 0.05))) / 0.1;
    const elev = Math.PI / 2 - Math.atan(slope);  // the surface normal's elevation there; the gap faces a little lower (out, not up)
    const nrm = new THREE.Vector3(dx * Math.cos(elev), Math.sin(elev), dz * Math.cos(elev));
    const at = new THREE.Matrix4().compose(new THREE.Vector3(gx, gy, gz).addScaledVector(nrm, 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(-elev * 0.7, ph, 0, "YXZ")), new THREE.Vector3(1, 1, 1));
    const put = (m: THREE.Matrix4) => new THREE.Matrix4().multiplyMatrices(at, m);
    const VOID = paint("#0b0a0c", 1), SKIN = paint(p.skin ?? "#f4f2ef", 0.7), HAIR = paint(p.hair ?? "#1a1a20", 0.6), EYE = paint("#0a0a0a", 0.3), SHINE = glow("#ffffff", 1);
    const gw = 1.05 * sc, gh = 0.62 * sc;
    k.add(new THREE.CircleGeometry(1, 32), VOID, put(mat4([0, 0, 0.0], [0, 0, 0], [gw / 2, gh / 2, 1])));
    // the face behind the gap: a pale curve with two black oval eyes (each with a shine), the fringe over them
    k.add(new THREE.CircleGeometry(1, 32, Math.PI * 1.05, Math.PI * 0.9), SKIN, put(mat4([0, 0.06 * sc, 0.01], [0, 0, 0], [gw * 0.44, gh * 0.62, 1])));
    k.add(new THREE.PlaneGeometry(gw * 0.86, gh * 0.24), SKIN, put(mat4([0, -0.02 * sc, 0.008])));
    const [lkx, lky] = p.look ?? [0, 0];
    for (const sx of [-1, 1]) {
      const ex = sx * 0.17 * sc + lkx * 0.04 * sc, ey = -0.04 * sc - lky * 0.03 * sc;
      k.add(new THREE.CircleGeometry(1, 20), EYE, put(mat4([ex, ey, 0.02], [0, 0, 0], [0.075 * sc, 0.12 * sc, 1])));
      k.add(new THREE.CircleGeometry(1, 12), SHINE, put(mat4([ex + 0.025 * sc, ey + 0.05 * sc, 0.025], [0, 0, 0], [0.026 * sc, 0.03 * sc, 1])));
    }
    for (let i = 0; i < 7; i++) { // fringe locks hanging into the gap
      const x = (-0.42 + i * 0.14 + (r() - 0.5) * 0.04) * sc, len = (0.14 + r() * 0.1) * sc;
      k.add(new THREE.ConeGeometry(0.075 * sc, len, 4), HAIR, put(mat4([x, gh * 0.42 - len / 2 + 0.03, 0.03], [0, 0, 180 + (x > 0 ? -12 : 12)])));
    }
    k.add(new THREE.PlaneGeometry(gw * 0.95, gh * 0.22), HAIR, put(mat4([0, gh * 0.42, 0.028])));
    // the quilt's edge rolled round the gap, heavier over the top where it hangs like a hood
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; rim.push(new THREE.Vector3(Math.cos(a) * gw * 0.54, Math.sin(a) * gh * 0.56, 0.02)); }
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 56, 0.075 * sc, 8, true), PW, put(new THREE.Matrix4()));
    const lip: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) { const a = Math.PI * (0.02 + 0.96 * (i / 16)); lip.push(new THREE.Vector3(Math.cos(a) * gw * 0.6, Math.sin(a) * gh * 0.66 - 0.02, 0.08 + 0.06 * Math.sin(a))); }
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip), 32, 0.12 * sc, 8, false), PW, put(new THREE.Matrix4()));
    anchors.eyes = [gx, gy, gz];
  }
  return { object: k.build("quilt"), anchors };
};
models.add("quilt", (p, seed) => quiltModel(p as QuiltParams, seed));

// ================================================================ valve radio
/** the tuning dial: an amber glass scale with stations, figures and ticks, a red needle */
const dialMat = (style: string, strength: number) => once(`dial ${style} ${strength}`, () => {
  const { canvas, ctx: g } = makeCanvas(512, 256);
  const grd = g.createRadialGradient(256, 200, 20, 256, 200, 320); grd.addColorStop(0, "#ffe2a0"); grd.addColorStop(0.6, "#f2b25a"); grd.addColorStop(1, "#b8702a");
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = "#3a1c08"; g.fillStyle = "#3a1c08"; g.lineWidth = 3;
  g.beginPath(); g.arc(256, 330, 250, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
  g.beginPath(); g.arc(256, 330, 205, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
  for (let i = 0; i <= 40; i++) { const a = Math.PI * (1.2 + 0.6 * (i / 40)), r0 = i % 5 ? 232 : 215; g.lineWidth = i % 5 ? 2 : 4; g.beginPath(); g.moveTo(256 + Math.cos(a) * r0, 330 + Math.sin(a) * r0); g.lineTo(256 + Math.cos(a) * 250, 330 + Math.sin(a) * 250); g.stroke(); }
  g.font = "bold 26px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
  [55, 70, 90, 110, 130, 160].forEach((n, i) => { const a = Math.PI * (1.22 + 0.56 * (i / 5)); g.fillText(String(n), 256 + Math.cos(a) * 180, 330 + Math.sin(a) * 180); });
  g.font = "italic 18px Georgia, serif"; g.fillText("KILOCYCLES", 256, 205);
  g.strokeStyle = "#c01a10"; g.lineWidth = 5; g.beginPath(); g.moveTo(256, 330); g.lineTo(256 + Math.cos(Math.PI * 1.62) * 252, 330 + Math.sin(Math.PI * 1.62) * 252); g.stroke();
  const m = new THREE.MeshBasicMaterial({ map: toTexture(canvas), toneMapped: false });
  m.color.setScalar(strength);
  return m;
});
const cathedral = (w: number, ys: number, h: number, y0 = 0) => { // a pointed-arch outline: straight sides up to ys, then two arcs meeting h above
  const s = new THREE.Shape(), R = (w * w / 4 + h * h) / w, a = Math.atan2(h, R - w / 2);
  s.moveTo(-w / 2, y0); s.lineTo(w / 2, y0); s.lineTo(w / 2, y0 + ys);
  s.absarc(w / 2 - R, y0 + ys, R, 0, a, false);
  s.absarc(-w / 2 + R, y0 + ys, R, Math.PI - a, Math.PI, false);
  s.lineTo(-w / 2, y0);
  return s;
};
const knob = (k: Kit, m: THREE.Material, mark: THREE.Material, pos: V3, r0 = 0.12, turn = 0) => {
  k.lathe([[0, 0], [r0, 0], [r0 * 1.05, r0 * 0.25], [r0 * 0.95, r0 * 0.55], [r0 * 0.7, r0 * 0.7], [r0 * 0.66, r0 * 1.0], [r0 * 0.5, r0 * 1.08], [0, r0 * 1.1]], m, { pos, rot: [90, 0, 0] }, 20);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.box([0.02, 0.02, r0 * 0.5], m, { pos: [pos[0] + Math.cos(a) * r0 * 0.66, pos[1] + Math.sin(a) * r0 * 0.66, pos[2] + r0 * 0.82], rot: [0, 0, (a * 180) / Math.PI] }); }
  k.box([0.025, r0 * 0.55, 0.01], mark, { pos: [pos[0] - Math.sin(turn) * r0 * 0.3, pos[1] + Math.cos(turn) * r0 * 0.3, pos[2] + r0 * 1.1], rot: [0, 0, (turn * 180) / Math.PI] });
};
export type RadioParams = {
  /** "table": a cathedral valve set to stand on a table (1.9 wide, 2.35 tall); "console": a floor-standing cabinet (2.8 x 4.6) */
  style?: "table" | "console";
  wood?: string; dark?: string; cloth?: string;
  /** the dial's glow (0 = switched off) and how far the volume knob is turned (0..1, 1 = all the way up) */
  glow?: number; volume?: number;
};
/** a 1930s wooden valve radio: walnut cabinet with mouldings and pilasters, speaker cloth behind wooden fretwork, a
 *  glowing amber dial in a brass escutcheon, fluted bakelite knobs (the volume knob turned as far as `volume` says).
 *  Faces +z. Origin: the bottom centre. Anchors: dial, volume (the volume knob), speaker (middle of the grille), top. */
export const radioModel = (p: RadioParams, seed: number): Built => {
  const k = new Kit(), console_ = p.style === "console", WD = wood(p.wood ?? "#6a3e20", { dark: p.dark ?? "#4a2610", scale: 1.1, seed: 5 + (seed % 5), rough: 0.42, grain: 0.6 });
  const WV = vertical(WD), DK = paint(p.dark ?? "#2e1608", 0.5), CL = cloth(p.cloth ?? "#c8aa74", { dark: "#8a6a3a", scale: 0.35 });
  const KN = paint("#2a1408", 0.32), MARK = paint("#e8d8b0", 0.5), BR = brass("#c8a456"), glowK = p.glow ?? 1, vol = p.volume ?? 0.4;
  const anchors: Record<string, V3> = {};
  if (!console_) {
    const W = 1.9, ys = 1.35, h = 1.0, D = 1.05, fz = D / 2;
    const gy = 1.02, gw = W - 0.62, gs = 0.5, gh = h - 0.32;
    // the cabinet: a solid body, then a front board with the grille opening cut through it
    k.extrude(cathedral(W, ys, h), D - 0.3, WV, { pos: [0, 0.12, -D / 2] }, 0.04, 24);
    const face = cathedral(W, ys, h); face.holes.push(cathedral(gw, gs, gh, gy - 0.12) as unknown as THREE.Path);
    k.extrude(face, 0.2, WV, { pos: [0, 0.12, fz - 0.28] }, 0.04, 24);
    // front moulding round the arch, a band across under the grille, the plinth
    const ring = cathedral(W + 0.02, ys, h + 0.01); ring.holes.push(cathedral(W - 0.22, ys - 0.02, h - 0.14) as unknown as THREE.Path);
    k.extrude(ring, 0.06, WD, { pos: [0, 0.12, fz - 0.06] }, 0.025, 24);
    k.box([W + 0.12, 0.14, D + 0.06], WD, { pos: [0, 0.07, 0] }, 0.04);
    k.box([W + 0.02, 0.05, D - 0.02], DK, { pos: [0, 0.165, 0.01] }, 0.02);
    for (const sx of [-1, 1]) { // pilasters up the front corners with little capitals
      k.cyl(0.07, 0.075, ys - 0.15, WV, { pos: [sx * (W / 2 - 0.02), 0.12 + (ys - 0.15) / 2 + 0.05, fz], rot: [0, 0, 0] }, 12);
      k.box([0.2, 0.06, 0.16], WD, { pos: [sx * (W / 2 - 0.02), ys + 0.03, fz - 0.01] }, 0.02);
      k.box([0.2, 0.06, 0.16], WD, { pos: [sx * (W / 2 - 0.02), 0.2, fz - 0.01] }, 0.02);
      k.lathe([[0, 0], [0.06, 0], [0.05, 0.08], [0, 0.09]], WD, { pos: [sx * (W / 2 - 0.25), 0, D / 2 - 0.15] }, 10); // feet
      k.lathe([[0, 0], [0.06, 0], [0.05, 0.08], [0, 0.09]], WD, { pos: [sx * (W / 2 - 0.25), 0, -D / 2 + 0.15] }, 10);
    }
    // the grille: speaker cloth in a pointed opening, wooden fretwork over it (slats and a crossing arch)
    k.extrude(cathedral(gw + 0.04, gs, gh + 0.02), 0.02, CL, { pos: [0, gy - 0.02, fz - 0.24] }, 0, 20);
    const op = cathedral(gw + 0.1, gs, gh + 0.06); op.holes.push(cathedral(gw, gs, gh) as unknown as THREE.Path);
    k.extrude(op, 0.08, DK, { pos: [0, gy - 0.01, fz - 0.08] }, 0.01, 20);
    const R = (gw * gw / 4 + gh * gh) / gw;
    for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) {
      const ax = Math.abs(x), top = gs + Math.sqrt(Math.max(0, R * R - (ax + R - gw / 2) ** 2)) - 0.02;
      k.box([0.045, top, 0.05], WV, { pos: [x, gy + top / 2, fz - 0.035] }, 0.012);
    }
    const tr = cathedral(gw * 0.6, gs * 0.7, gh * 0.78); tr.holes.push(cathedral(gw * 0.6 - 0.1, gs * 0.7, gh * 0.78 - 0.07) as unknown as THREE.Path);
    k.extrude(tr, 0.05, WD, { pos: [0, gy + 0.06, fz - 0.035] }, 0.008, 16); // a pointed arch in the fretwork
    k.box([gw, 0.05, 0.05], WD, { pos: [0, gy + 0.24, fz - 0.03] }, 0.01);
    // the dial in a brass escutcheon with an arched top, and four knobs under it
    const dy = 0.74, dw = 0.62, dh = 0.3;
    k.extrude(frameShape(dw + 0.1, dh + 0.1, 0.06, 0.05), 0.04, BR, { pos: [0, dy, fz - 0.03] }, 0.012);
    k.add(new THREE.PlaneGeometry(dw, dh), glowK > 0 ? dialMat("amber", 0.55 + 0.5 * glowK) : paint("#8a6a3a", 0.6), { pos: [0, dy, fz - 0.015] });
    k.box([dw, dh, 0.01], glass("#fff0d0", 0.18), { pos: [0, dy, fz]});
    const kx = [-0.6, -0.22, 0.22, 0.6];
    kx.forEach((x, i) => knob(k, KN, MARK, [x, 0.4, fz - 0.02], i === 0 || i === 3 ? 0.13 : 0.1, i === 3 ? -2.4 + 4.6 * vol : (i - 1.5) * 0.7));
    anchors.dial = [0, dy, fz]; anchors.volume = [kx[3], 0.4, fz + 0.12]; anchors.speaker = [0, gy + 0.45, fz]; anchors.top = [0, ys + h + 0.12, 0];
  } else {
    const W = 2.8, H = 4.6, D = 1.5, fz = D / 2, legH = 0.45;
    const top = new THREE.Shape(); top.moveTo(-W / 2, 0); top.lineTo(W / 2, 0); top.lineTo(W / 2, H - legH - 0.55); top.quadraticCurveTo(W / 2, H - legH, W / 2 - 0.55, H - legH);
    top.lineTo(-W / 2 + 0.55, H - legH); top.quadraticCurveTo(-W / 2, H - legH, -W / 2, H - legH - 0.55); top.lineTo(-W / 2, 0);
    k.extrude(top, D - 0.1, WV, { pos: [0, legH, -D / 2] }, 0.05, 16);
    k.box([W + 0.12, 0.16, D + 0.08], WD, { pos: [0, legH + 0.08, 0] }, 0.05);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.lathe([[0.1, 0], [0.13, 0.05], [0.1, 0.15], [0.12, 0.3], [0.16, legH - 0.05], [0.16, legH]], WD, { pos: [sx * (W / 2 - 0.2), 0, sz * (D / 2 - 0.2)] }, 14);
    // speaker: a tall opening with cloth and vertical bars, and a carved arch over it
    const gx0 = -0.85, gx1 = 0.85, gy0 = legH + 0.55, gy1 = legH + 2.75;
    k.box([gx1 - gx0, gy1 - gy0, 0.02], CL, { pos: [0, (gy0 + gy1) / 2, fz - 0.06] });
    k.extrude(frameShape(gx1 - gx0 + 0.24, gy1 - gy0 + 0.24, 0.14, 0.1), 0.1, WD, { pos: [0, (gy0 + gy1) / 2, fz - 0.08] }, 0.02);
    for (let i = 1; i < 8; i++) k.box([0.07, gy1 - gy0, 0.06], WV, { pos: [gx0 + ((gx1 - gx0) * i) / 8, (gy0 + gy1) / 2, fz - 0.04] }, 0.015);
    k.box([gx1 - gx0, 0.08, 0.06], WD, { pos: [0, gy0 + (gy1 - gy0) * 0.66, fz - 0.04] }, 0.015);
    // the control panel: a dial in a brass bezel, five knobs
    const dy = legH + 3.35;
    k.extrude(frameShape(1.36, 0.6, 0.08, 0.12), 0.05, BR, { pos: [0, dy, fz - 0.02] }, 0.015);
    k.add(new THREE.PlaneGeometry(1.2, 0.44), glowK > 0 ? dialMat("amber", 0.55 + 0.5 * glowK) : paint("#8a6a3a", 0.6), { pos: [0, dy, fz - 0.01] });
    k.box([1.2, 0.44, 0.01], glass("#fff0d0", 0.18), { pos: [0, dy, fz + 0.01] });
    const kx = [-0.9, -0.45, 0, 0.45, 0.9];
    kx.forEach((x, i) => knob(k, KN, MARK, [x, legH + 2.98, fz - 0.03], i === 4 ? 0.16 : 0.12, i === 4 ? -2.4 + 4.6 * vol : (i - 2) * 0.6));
    for (const sx of [-1, 1]) k.box([0.12, H - legH - 0.8, 0.12], WV, { pos: [sx * (W / 2 - 0.02), legH + (H - legH - 0.8) / 2 + 0.2, fz - 0.03] }, 0.04); // fluted corner strips
    anchors.dial = [0, dy, fz]; anchors.volume = [kx[4], legH + 2.98, fz + 0.15]; anchors.speaker = [0, (gy0 + gy1) / 2, fz]; anchors.top = [0, H, 0];
  }
  return { object: k.build("radio"), anchors };
};
models.add("radio", (p, seed) => radioModel(p as RadioParams, seed));

// ================================================================ wingback armchair
/** a crocheted lace doily: rings of holes and a scalloped edge (alpha-tested) */
const laceMat = (color: string) => once(`lace ${color}`, () => {
  const S = 256, { canvas, ctx: g } = makeCanvas(S);
  g.fillStyle = "#000"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#fff"; g.beginPath();
  for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, rr = 118 + 8 * Math.cos(a * 16); g.lineTo(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr); }
  g.fill();
  g.fillStyle = "#000";
  for (const [rr, n, d] of [[100, 32, 5], [80, 24, 6], [58, 16, 6], [36, 10, 5]] as const) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; g.beginPath(); g.arc(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr, d, 0, 7); g.fill(); }
  g.beginPath(); g.arc(S / 2, S / 2, 12, 0, 7); g.fill();
  const t = toTexture(canvas);
  return new THREE.MeshStandardMaterial({ color, alphaMap: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 });
});
export type ArmchairParams = { color?: string; /** worn: faded arms and seat front (0..1) */ worn?: number; legs?: string; doily?: boolean; buttons?: boolean };
/** a wingback armchair: a camel-back with button tufting, wings sweeping down into rolled arms with scroll fronts,
 *  a loose piped seat cushion sagging where it is sat in, turned front legs on castors and splayed back legs, a lace
 *  doily over the back. Seat 4.4 wide inside (a sitting avatar fits between the arms), cushion top at 1.65.
 *  Faces +z. Origin: the floor under its centre. Anchors: seat (where an actor with clip "sitChair" stands, y = 0). */
export const armchairModel = (p: ArmchairParams, seed: number): Built => {
  const k = new Kit(), U = cloth(p.color ?? "#6a2a32", { scale: 1.2, seed: 3 }), worn = p.worn ?? 0.5;
  const UW = cloth(mix(p.color ?? "#6a2a32", "#d8c0a0", 0.28 * worn), { scale: 1.2, seed: 4 }), PIPE = cloth(shade(p.color ?? "#6a2a32", 0.72), { scale: 0.6 });
  const LEG = wood(p.legs ?? "#4a2a16", { scale: 1.5, seed: 9, rough: 0.5 }), LV = vertical(LEG);
  const W = 6.0, inW = 4.4, bz = -2.15, fz = 2.2, baseY = 0.55, seatY = 1.2, cushTop = 1.65;
  // base frame with piping and a fringe line
  k.box([W - 0.2, seatY - baseY, fz - bz], U, { pos: [0, (baseY + seatY) / 2, (fz + bz) / 2] }, 0.12);
  k.cyl(0.045, 0.045, W - 0.4, PIPE, { pos: [0, seatY - 0.04, fz - 0.02], rot: [0, 0, 90] }, 8);
  k.cyl(0.045, 0.045, W - 0.4, PIPE, { pos: [0, baseY + 0.05, fz - 0.02], rot: [0, 0, 90] }, 8);
  // legs: turned at the front on brass castors, square and splayed at the back
  for (const sx of [-1, 1]) {
    k.lathe([[0.12, 0], [0.16, 0.1], [0.13, 0.2], [0.17, 0.32], [0.2, 0.42], [0.22, baseY]], LV, { pos: [sx * (W / 2 - 0.42), 0.12, fz - 0.4] }, 16);
    k.sphere(0.1, brass(), { pos: [sx * (W / 2 - 0.42), 0.1, fz - 0.4] }, 12, 8);
    k.box([0.3, baseY + 0.05, 0.3], LV, { pos: [sx * (W / 2 - 0.4), (baseY + 0.05) / 2, bz + 0.3], rot: [-8, 0, sx * -6] }, 0.04);
  }
  // seat cushion: a soft slab with piped edges, dented where it is sat in, faded at the front
  const cw = inW - 0.05, cd = fz - bz - 0.9, cz = fz - cd / 2 - 0.05;
  k.add(surface(24, 20, (u, v) => {
    const x = (u - 0.5) * cw, z = cz + (v - 0.5) * cd, ex = Math.abs(u - 0.5) * 2, ez = Math.abs(v - 0.5) * 2;
    const dome = (1 - Math.pow(ex, 6)) * (1 - Math.pow(ez, 6)), sag = 0.1 * worn * Math.exp(-((x / 1.4) ** 2) - (((z - cz - 0.2) / 1.0) ** 2));
    return [x, seatY + 0.36 + 0.09 * dome - sag, z];
  }, { flip: true }), UW);
  k.box([cw, 0.38, cd], U, { pos: [0, seatY + 0.19, cz] }, 0.1);
  for (const y of [seatY + 0.36, seatY + 0.02]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, [ex, ez] = se(a, 8); pts.push(new THREE.Vector3(ex * cw / 2, y, cz + ez * cd / 2)); }
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.045, 6, true), PIPE);
  }
  // the back: a tufted inner back leaning back, and the outer shell with a camel-back top
  const lean = -9, bh = 4.7, by0 = seatY + 0.2;
  const backX = new THREE.Matrix4().compose(new THREE.Vector3(0, by0, bz + 0.55), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * D2R, 0, 0)), new THREE.Vector3(1, 1, 1));
  k.add(new THREE.BoxGeometry(1, 1, 1), U, new THREE.Matrix4().multiplyMatrices(backX, mat4([0, bh / 2, 0], [0, 0, 0], [inW, bh, 0.6])));
  k.add(surface(30, 40, (u, v) => { // the tufted face: soft cushions between the buttons
    const x = (u - 0.5) * inW, y = v * bh, ex = Math.abs(u - 0.5) * 2, ey = Math.abs(v - 0.5) * 2;
    const tuft = p.buttons === false ? 0 : 0.07 * Math.abs(Math.sin((x / 0.95) * Math.PI)) * Math.abs(Math.sin((y / 0.95) * Math.PI + (Math.floor(x / 0.95) % 2) * 0.0));
    return [x, y, 0.3 + (0.12 + tuft) * (1 - Math.pow(ex, 8)) * (1 - Math.pow(ey, 8))];
  }, { flip: false }), U, backX);
  if (p.buttons !== false) for (let i = -2; i <= 2; i++) for (let j = 1; j <= 4; j++) {
    const x = i * 0.95, y = j * 0.95; if (Math.abs(x) > inW / 2 - 0.3) continue;
    k.add(new THREE.SphereGeometry(0.06, 8, 6), PIPE, new THREE.Matrix4().multiplyMatrices(backX, mat4([x, y, 0.33])));
  }
  const shell = new THREE.Shape(), sw = W - 0.3, sh = 5.55;
  shell.moveTo(-sw / 2, 0); shell.lineTo(sw / 2, 0); shell.lineTo(sw / 2, sh - 0.6);
  shell.bezierCurveTo(sw / 2, sh - 0.1, sw / 4, sh + 0.05, 0, sh + 0.35); shell.bezierCurveTo(-sw / 4, sh + 0.05, -sw / 2, sh - 0.1, -sw / 2, sh - 0.6); shell.lineTo(-sw / 2, 0);
  k.add(new THREE.ExtrudeGeometry(shell, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2, curveSegments: 24 }), U,
    new THREE.Matrix4().multiplyMatrices(mat4([0, baseY, bz - 0.1], [lean * 0.6, 0, 0]), mat4([0, 0, -0.2])));
  // wings and arms: a side panel sweeping from the top of the back down into a rolled arm
  for (const sx of [-1, 1]) {
    const side = new THREE.Shape();
    side.moveTo(bz + 0.1, baseY); side.lineTo(fz - 0.05, baseY); side.lineTo(fz - 0.05, 2.75);
    side.lineTo(0.2, 2.82); side.bezierCurveTo(-0.6, 2.9, -0.9, 4.6, -0.8, 5.35); side.bezierCurveTo(-1.0, 5.8, -1.7, 5.85, bz + 0.1, 5.6); side.lineTo(bz + 0.1, baseY);
    k.extrude(side, 0.62, U, { pos: [sx > 0 ? W / 2 - 0.05 : -(W / 2 - 0.05) + 0.62, 0, 0], rot: [0, -90, 0] }, 0.14, 24);
    // the rolled arm: a soft roll along the top of the arm, its scroll front, faded on top
    const ax = sx * (inW / 2 + 0.42);
    k.cyl(0.46, 0.46, fz - 0.1 + 0.6, UW, { pos: [ax, 2.72, (fz - 0.6) / 2 + 0.05], rot: [90, 0, 0] }, 20);
    k.lathe([[0, 0], [0.42, 0], [0.47, 0.04], [0.47, 0.1], [0, 0.12]], U, { pos: [ax, 2.72, fz + 0.06], rot: [90, 0, 0] }, 22);
    k.add(new THREE.TorusGeometry(0.4, 0.045, 6, 24), PIPE, { pos: [ax, 2.72, fz + 0.18] });
    k.box([0.8, 1.6, 0.14], U, { pos: [ax, 1.95, fz + 0.06] }, 0.07); // arm front panel down to the base
  }
  if (p.doily !== false) { // a lace doily over the top of the back
    const D = laceMat("#f4efe4");
    k.add(new THREE.PlaneGeometry(1.7, 1.7, 8, 8), D, new THREE.Matrix4().multiplyMatrices(backX, mat4([0, bh - 0.55, 0.47], [0, 0, 0])));
  }
  void seed;
  return { object: k.build("armchair"), anchors: { seat: [0, 0, 0.45] } };
};
models.add("armchair", (p, seed) => armchairModel(p as ArmchairParams, seed));

// ================================================================ clocks
/** an arched clock dial: a cream chapter ring with Roman hours and a minute track, painted flowers in the corners, a
 *  moon-phase sky in the arch. Drawn 512 wide x 768 tall: the square face is the lower 512 x 512 */
const longcaseDial = () => once("longcase dial", () => {
  const { canvas, ctx: g } = makeCanvas(512, 768), cx = 256, cy = 512;
  g.fillStyle = "#e9dcc0"; g.fillRect(0, 0, 512, 768);
  const sky = g.createLinearGradient(0, 0, 0, 256); sky.addColorStop(0, "#1a2a5a"); sky.addColorStop(1, "#3a5a9a");
  g.fillStyle = sky; g.beginPath(); g.arc(256, 256, 230, Math.PI, 0); g.fill();
  g.fillStyle = "#f4f0d8"; for (let i = 0; i < 26; i++) { const a = Math.PI + (i / 26) * Math.PI, rr = 60 + ((i * 37) % 150); g.beginPath(); g.arc(256 + Math.cos(a) * rr, 256 + Math.sin(a) * rr, 2 + (i % 3), 0, 7); g.fill(); }
  g.fillStyle = "#f2d880"; g.beginPath(); g.arc(256, 150, 62, 0, 7); g.fill();                          // the moon with a sleepy face
  g.strokeStyle = "#8a6a20"; g.lineWidth = 4; g.beginPath(); g.arc(236, 140, 10, 0.2, Math.PI - 0.2); g.stroke(); g.beginPath(); g.arc(276, 140, 10, 0.2, Math.PI - 0.2); g.stroke();
  g.beginPath(); g.arc(256, 168, 16, 0.3, Math.PI - 0.3); g.stroke();
  g.fillStyle = "#e9dcc0"; g.beginPath(); g.arc(120, 256, 110, Math.PI, 0); g.arc(392, 256, 110, Math.PI, 0); g.fill(); // two half-globes hide the moon's path
  g.strokeStyle = "#9a7a3a"; g.lineWidth = 6; g.beginPath(); g.arc(256, 256, 232, Math.PI, 0); g.stroke();
  for (const [x, y] of [[40, 296], [472, 296], [40, 728], [472, 728]]) { // corner flowers
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.fillStyle = "#b8463a"; g.beginPath(); g.arc(x + Math.cos(a) * 14, y + Math.sin(a) * 14, 11, 0, 7); g.fill(); }
    g.fillStyle = "#e8c44a"; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
    g.fillStyle = "#4a7a3a"; g.beginPath(); g.ellipse(x + (x < 256 ? 26 : -26), y + (y < 512 ? 18 : -18), 14, 6, 0.6, 0, 7); g.fill();
  }
  g.fillStyle = "#f6efdc"; g.beginPath(); g.arc(cx, cy, 236, 0, 7); g.fill();
  g.strokeStyle = "#2a2018"; g.lineWidth = 3; for (const rr of [232, 212, 150]) { g.beginPath(); g.arc(cx, cy, rr, 0, 7); g.stroke(); }
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; g.lineWidth = i % 5 ? 2 : 5; g.beginPath(); g.moveTo(cx + Math.sin(a) * 212, cy - Math.cos(a) * 212); g.lineTo(cx + Math.sin(a) * 232, cy - Math.cos(a) * 232); g.stroke(); }
  const ROM = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  g.fillStyle = "#1a140e"; g.font = "bold 44px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
  ROM.forEach((t, i) => { const a = (i / 12) * Math.PI * 2; g.save(); g.translate(cx + Math.sin(a) * 181, cy - Math.cos(a) * 181); g.rotate(a); g.fillText(t, 0, 0); g.restore(); });
  g.font = "italic 26px Georgia, serif"; g.fillText("Wm. Dunn", cx, cy + 70); g.fillText("Knockbridge", cx, cy + 100);
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.55 });
});
/** a clock hand outline pointing up +y from its pivot: "spade" hour hand or a slender "serpent" minute hand */
const handShape = (len: number, kind: "spade" | "serpent" | "plain", w: number) => {
  const s = new THREE.Shape();
  if (kind === "spade") {
    s.moveTo(-w * 0.3, -len * 0.18); s.lineTo(w * 0.3, -len * 0.18); s.lineTo(w * 0.25, len * 0.55); s.quadraticCurveTo(w * 1.3, len * 0.68, 0, len); s.quadraticCurveTo(-w * 1.3, len * 0.68, -w * 0.25, len * 0.55); s.lineTo(-w * 0.3, -len * 0.18);
  } else if (kind === "serpent") {
    s.moveTo(-w * 0.35, -len * 0.15); s.lineTo(w * 0.35, -len * 0.15); s.lineTo(w * 0.2, len * 0.4); s.quadraticCurveTo(w * 0.9, len * 0.48, w * 0.15, len * 0.56); s.lineTo(0, len); s.lineTo(-w * 0.15, len * 0.56); s.quadraticCurveTo(-w * 0.9, len * 0.48, -w * 0.2, len * 0.4); s.lineTo(-w * 0.35, -len * 0.15);
  } else { s.moveTo(-w / 2, -len * 0.12); s.lineTo(w / 2, -len * 0.12); s.lineTo(w * 0.15, len); s.lineTo(-w * 0.15, len); s.lineTo(-w / 2, -len * 0.12); }
  return s;
};
export type GrandfatherClockParams = { wood?: string; dark?: string; /** time shown (default midnight) */ hour?: number; minute?: number;
  /** the pendulum's swing in degrees (pose it per shot) */ swing?: number };
/** a long-case clock, 8.6 tall: a plinth with a panelled base, a trunk door with an arched glass showing the brass
 *  pendulum and two weights on their chains, a hood with turned columns and an arched glazed door over a painted dial
 *  (Roman hours, corner flowers, a sleepy moon), a swan-neck pediment with brass finials. Faces +z.
 *  Origin: the floor under its centre. Anchors: dial (centre of the hands), bell (inside the hood, for the strike). */
export const grandfatherClockModel = (p: GrandfatherClockParams, seed: number): Built => {
  const k = new Kit(), WD = wood(p.wood ?? "#6a2e1a", { dark: p.dark ?? "#3a160a", scale: 1.4, seed: 11 + (seed % 3), rough: 0.4, grain: 0.7 }), WV = vertical(WD);
  const DK = paint(p.dark ?? "#2a1208", 0.5), BR = brass("#d0aa52"), GL = glass("#e8eef4", 0.14), BACK = paint("#1a0e08", 0.9);
  // plinth and base
  k.box([2.25, 0.22, 1.45], WD, { pos: [0, 0.11, 0] }, 0.05);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box([0.32, 0.12, 0.32], WD, { pos: [sx * 0.95, -0.0 + 0.06, sz * 0.58] }, 0.04);
  k.box([2.05, 1.65, 1.25], WV, { pos: [0, 0.22 + 0.825, 0] }, 0.03);
  k.extrude(frameShape(1.5, 1.1, 0.1, 0.04), 0.05, WD, { pos: [0, 1.05, 0.62] }, 0.015);
  k.box([1.3, 0.9, 0.05], WV, { pos: [0, 1.05, 0.63] }, 0.04);
  for (const [w, h, d, y] of [[2.2, 0.1, 1.38, 1.92], [1.95, 0.08, 1.18, 2.01], [1.75, 0.08, 1.1, 2.09]] as const) k.box([w, h, d], WD, { pos: [0, y, 0] }, 0.03);
  // trunk: a hollow case (back, sides, a front with a door) so the pendulum and weights show through its arched glass
  const t0 = 2.13, t1 = 5.45, tw = 1.6, td = 1.0, tz = -0.04, tf = tz + td / 2;
  k.box([tw, t1 - t0, 0.08], WV, { pos: [0, (t0 + t1) / 2, tz - td / 2 + 0.04] }, 0.02);
  for (const sx of [-1, 1]) k.box([0.1, t1 - t0, td], WV, { pos: [sx * (tw / 2 - 0.05), (t0 + t1) / 2, tz] }, 0.02);
  k.box([tw - 0.2, t1 - t0, 0.02], BACK, { pos: [0, (t0 + t1) / 2, tz - td / 2 + 0.09] });
  const front = new THREE.Shape(); front.moveTo(-tw / 2, 0); front.lineTo(tw / 2, 0); front.lineTo(tw / 2, t1 - t0); front.lineTo(-tw / 2, t1 - t0); front.lineTo(-tw / 2, 0);
  const door = new THREE.Shape(); door.moveTo(-0.62, 0); door.lineTo(0.62, 0); door.lineTo(0.62, 2.8); door.absarc(0, 2.8, 0.62, 0, Math.PI, false); door.lineTo(-0.62, 0);
  const win = new THREE.Shape(); win.moveTo(-0.42, 0.55); win.lineTo(0.42, 0.55); win.lineTo(0.42, 2.7); win.absarc(0, 2.7, 0.42, 0, Math.PI, false); win.lineTo(-0.42, 0.55);
  const winHole = new THREE.Path(); winHole.moveTo(-0.42, 0.63); winHole.lineTo(0.42, 0.63); winHole.lineTo(0.42, 2.78); winHole.absarc(0, 2.78, 0.42, 0, Math.PI, false); winHole.lineTo(-0.42, 0.63);
  front.holes.push(winHole);
  k.extrude(front, 0.06, WV, { pos: [0, t0, tf - 0.06] }, 0, 20);
  door.holes.push(win as unknown as THREE.Path);
  k.extrude(door, 0.06, WV, { pos: [0, t0 + 0.08, tf] }, 0.02, 20);
  k.extrude(win, 0.01, GL, { pos: [0, t0 + 0.08, tf + 0.03] }, 0, 20);
  k.box([0.06, 0.16, 0.05], BR, { pos: [0.52, t0 + 1.7, tf + 0.08] }, 0.01); // the door's little brass escutcheon
  const sw = (p.swing ?? 8) * D2R, piv = new THREE.Vector3(0, t1 + 0.2, 0.1), bob = 2.35;
  const at = (q: number) => new THREE.Vector3(piv.x + Math.sin(sw) * q, piv.y - Math.cos(sw) * q, piv.z);
  const rod = at(bob / 2);
  k.box([0.04, bob, 0.03], BR, { pos: [rod.x, rod.y, rod.z], rot: [0, 0, sw / D2R] });
  const b = at(bob);
  k.lathe([[0, -0.04], [0.3, -0.03], [0.34, 0], [0.3, 0.03], [0, 0.04]], BR, { pos: [b.x, b.y, b.z], rot: [90, 0, 0] }, 28);
  for (const sx of [-1, 1]) { // weights on chains
    const wx = sx * 0.33, wy = t0 + 1.95 + sx * 0.25;
    k.cyl(0.012, 0.012, t1 + 0.3 - wy, BR, { pos: [wx, (t1 + 0.3 + wy) / 2, -0.2] }, 4);
    k.lathe([[0, 0], [0.12, 0], [0.125, 0.05], [0.12, 0.62], [0.11, 0.67], [0.03, 0.7], [0, 0.72]], BR, { pos: [wx, wy - 0.72, -0.2] }, 18);
    k.add(new THREE.TorusGeometry(0.04, 0.01, 4, 10), BR, { pos: [wx, wy + 0.02, -0.2] });
  }
  for (const [w, h, d, y] of [[1.8, 0.08, 1.12, t1 + 0.04], [2.0, 0.08, 1.22, t1 + 0.12], [2.2, 0.1, 1.36, t1 + 0.21]] as const) k.box([w, h, d], WD, { pos: [0, y, 0] }, 0.03);
  // hood: a box with turned columns at the front corners and an arched glazed door over the dial
  const h0 = t1 + 0.26, h1 = h0 + 2.25, hw = 2.15, hd = 1.3;
  k.box([hw - 0.2, h1 - h0, hd - 0.15], WV, { pos: [0, (h0 + h1) / 2, -0.06] }, 0.03);
  for (const sx of [-1, 1]) for (const sz of [1, -1]) {
    k.lathe([[0.1, 0], [0.12, 0.05], [0.07, 0.12], [0.065, h1 - h0 - 0.25], [0.1, h1 - h0 - 0.16], [0.11, h1 - h0 - 0.08], [0.1, h1 - h0]], sz > 0 ? WV : WD, { pos: [sx * (hw / 2 - 0.08), h0, sz * (hd / 2 - 0.08)] }, 14);
    k.cyl(0.1, 0.1, 0.06, BR, { pos: [sx * (hw / 2 - 0.08), h0 + 0.03, sz * (hd / 2 - 0.08)] }, 12);
    k.cyl(0.1, 0.1, 0.06, BR, { pos: [sx * (hw / 2 - 0.08), h1 - 0.12, sz * (hd / 2 - 0.08)] }, 12);
  }
  const dw = 1.36, dyc = h0 + 0.95, arcR = dw / 2, hf = -0.06 + (hd - 0.15) / 2; // hf: the hood box's front face
  const hdoor = new THREE.Shape(); hdoor.moveTo(-0.84, -0.86); hdoor.lineTo(0.84, -0.86); hdoor.lineTo(0.84, 1.1); hdoor.lineTo(-0.84, 1.1); hdoor.lineTo(-0.84, -0.86);
  const hwin = new THREE.Shape(); hwin.moveTo(-arcR, -arcR); hwin.lineTo(arcR, -arcR); hwin.lineTo(arcR, arcR - 0.02); hwin.absarc(0, arcR - 0.02, arcR, 0, Math.PI, false); hwin.lineTo(-arcR, -arcR);
  hdoor.holes.push(hwin as unknown as THREE.Path);
  k.extrude(hdoor, 0.08, WD, { pos: [0, dyc, hf] }, 0.02, 24);
  k.extrude(hwin, 0.01, GL, { pos: [0, dyc, hf + 0.07] }, 0, 24);
  // the dial: square face plus the arch, painted; hands at the time; a brass bezel
  k.add(new THREE.PlaneGeometry(dw, dw * 1.5), longcaseDial(), { pos: [0, dyc + dw * 0.25 - 0.01, hf + 0.01] });
  const hr = ((p.hour ?? 12) % 12) + (p.minute ?? 0) / 60, mn = (p.minute ?? 0);
  const HAND = paint("#14141c", 0.35, 0.4);
  k.extrude(handShape(0.4, "spade", 0.09), 0.012, HAND, { pos: [0, dyc - 0.01, hf + 0.02], rot: [0, 0, -hr * 30] }, 0.004);
  k.extrude(handShape(0.6, "serpent", 0.06), 0.012, HAND, { pos: [0, dyc - 0.01, hf + 0.04], rot: [0, 0, -mn * 6] }, 0.004);
  k.cyl(0.035, 0.035, 0.05, BR, { pos: [0, dyc - 0.01, hf + 0.05], rot: [90, 0, 0] }, 10);
  for (const sx of [-1, 1]) k.cyl(0.04, 0.04, 0.02, DK, { pos: [sx * 0.32, dyc - 0.28, hf + 0.012], rot: [90, 0, 0] }, 10); // winding holes
  // cornice and swan-neck pediment with finials
  for (const [w, h, d, y] of [[2.3, 0.12, 1.45, h1 + 0.06], [2.4, 0.08, 1.52, h1 + 0.16]] as const) k.box([w, h, d], WD, { pos: [0, y, -0.02] }, 0.03);
  const ped = new THREE.Shape(); ped.moveTo(-1.15, 0); ped.lineTo(1.15, 0); ped.lineTo(1.15, 0.25); ped.quadraticCurveTo(0.9, 0.85, 0.3, 0.8); ped.lineTo(0.3, 0.55);
  ped.lineTo(-0.3, 0.55); ped.lineTo(-0.3, 0.8); ped.quadraticCurveTo(-0.9, 0.85, -1.15, 0.25); ped.lineTo(-1.15, 0);
  k.extrude(ped, 0.22, WD, { pos: [0, h1 + 0.2, hd / 2 - 0.3] }, 0.03, 20);
  for (const sx of [-1, 1]) {
    k.lathe([[0, 0], [0.09, 0], [0.09, 0.02], [0, 0.03]], BR, { pos: [sx * 0.36, h1 + 0.95, hd / 2 - 0.02], rot: [90, 0, 0] }, 14); // rosettes
    k.lathe([[0, 0], [0.09, 0], [0.07, 0.06], [0.11, 0.18], [0.09, 0.26], [0.03, 0.32], [0.015, 0.5], [0, 0.52]], BR, { pos: [sx * 1.08, h1 + 0.2, hd / 2 - 0.2] }, 14);
  }
  k.box([0.4, 0.3, 0.4], WD, { pos: [0, h1 + 0.9, hd / 2 - 0.25] }, 0.04);
  k.lathe([[0, 0], [0.1, 0], [0.08, 0.06], [0.14, 0.18], [0.11, 0.3], [0.04, 0.36], [0.02, 0.6], [0, 0.62]], BR, { pos: [0, h1 + 1.05, hd / 2 - 0.25] }, 16);
  return { object: k.build("grandfatherClock"), anchors: { dial: [0, dyc, hf + 0.05], bell: [0, h1 - 0.3, 0] } };
};
models.add("grandfatherClock", (p, seed) => grandfatherClockModel(p as GrandfatherClockParams, seed));

const alarmDial = () => once("alarm dial", () => {
  const S = 256, { canvas, ctx: g } = makeCanvas(S), c = S / 2;
  g.fillStyle = "#f8f4ea"; g.fillRect(0, 0, S, S);
  g.strokeStyle = "#1a1a1a"; g.fillStyle = "#1a1a1a";
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; g.lineWidth = i % 5 ? 1.5 : 4; g.beginPath(); g.moveTo(c + Math.sin(a) * (i % 5 ? 112 : 104), c - Math.cos(a) * (i % 5 ? 112 : 104)); g.lineTo(c + Math.sin(a) * 120, c - Math.cos(a) * 120); g.stroke(); }
  g.font = "bold 34px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(String(i), c + Math.sin(a) * 84, c - Math.cos(a) * 84); }
  g.fillStyle = "#7ac85a"; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.arc(c + Math.sin(a) * 100, c - Math.cos(a) * 100, 3, 0, 7); g.fill(); }
  g.font = "italic 14px Georgia, serif"; g.fillStyle = "#8a2a2a"; g.fillText("WAKE-UP", c, c + 40);
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.4 });
});
export type AlarmClockParams = { color?: string; hour?: number; minute?: number; /** the hammer between the bells, mid-ring */ ringing?: boolean };
/** a twin-bell wind-up alarm clock: a round case with a chrome bezel and glass, a cream dial with bold numbers, two
 *  bells on stalks with the striker between them, a carry handle, splayed feet, winding keys at the back.
 *  About 1 tall. Faces +z. Origin: the bottom of its feet. Anchor "dial". */
export const alarmClockModel = (p: AlarmClockParams, seed: number): Built => {
  const k = new Kit(), C = paint(p.color ?? "#b8302a", 0.3, 0.15), CH = chrome(), R = 0.34, D = 0.24, cy = 0.5;
  k.cyl(R, R, D, C, { pos: [0, cy, 0], rot: [90, 0, 0] }, 32);
  k.add(new THREE.TorusGeometry(R, 0.05, 10, 36), CH, { pos: [0, cy, D / 2] });
  k.add(new THREE.TorusGeometry(R * 0.96, 0.03, 8, 32), CH, { pos: [0, cy, -D / 2] });
  k.add(new THREE.CircleGeometry(R - 0.03, 32), alarmDial(), { pos: [0, cy, D / 2 + 0.004] });
  k.add(new THREE.SphereGeometry(R * 1.6, 24, 8, 0, Math.PI * 2, 0, 0.22), glass("#ffffff", 0.14), { pos: [0, cy, D / 2 - R * 1.6 + 0.07], rot: [90, 0, 0] });
  const hr = ((p.hour ?? 12) % 12) + (p.minute ?? 0) / 60, mn = p.minute ?? 0, HAND = paint("#111", 0.4);
  k.extrude(handShape(0.17, "spade", 0.05), 0.008, HAND, { pos: [0, cy, D / 2 + 0.01], rot: [0, 0, -hr * 30] });
  k.extrude(handShape(0.25, "plain", 0.03), 0.008, HAND, { pos: [0, cy, D / 2 + 0.02], rot: [0, 0, -mn * 6] });
  k.sphere(0.022, CH, { pos: [0, cy, D / 2 + 0.03] }, 8, 6);
  const tilt = p.ringing ? 16 : 0;
  for (const sx of [-1, 1]) {
    const bx = sx * 0.24, by = cy + R + 0.12;
    k.cyl(0.02, 0.02, 0.18, CH, { pos: [sx * 0.15, cy + R + 0.02, 0], rot: [0, 0, sx * 35] }, 6);
    k.add(new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), CH, { pos: [bx, by, 0], rot: [0, 0, -sx * 28] });
    k.lathe([[0.16, 0], [0.17, 0.01], [0.155, 0.02]], CH, { pos: [bx, by, 0], rot: [0, 0, -sx * 28] }, 20);
    k.cyl(0.045, 0.06, 0.12, C, { pos: [sx * 0.24, 0.07, 0], rot: [0, 0, sx * 22] }, 10);  // feet
    k.sphere(0.055, CH, { pos: [sx * 0.27, 0.03, 0] }, 8, 6);
    k.add(new THREE.TorusGeometry(0.05, 0.012, 6, 12), CH, { pos: [sx * 0.12, cy - 0.05, -D / 2 - 0.04], rot: [0, 0, 0] }); // winding keys
    k.box([0.02, 0.1, 0.05], CH, { pos: [sx * 0.12, cy - 0.05, -D / 2 - 0.02] });
  }
  k.cyl(0.012, 0.012, 0.22, CH, { pos: [Math.sin(tilt * D2R) * 0.1, cy + R + 0.11, 0], rot: [0, 0, -tilt] }, 6); // striker
  k.sphere(0.035, CH, { pos: [Math.sin(tilt * D2R) * 0.22, cy + R + 0.22, 0] }, 8, 6);
  k.add(new THREE.TorusGeometry(0.16, 0.022, 8, 20, Math.PI), CH, { pos: [0, cy + R + 0.08, 0], rot: [0, 0, 0] }); // handle
  void seed;
  return { object: k.build("alarmClock"), anchors: { dial: [0, cy, D / 2] } };
};
models.add("alarmClock", (p, seed) => alarmClockModel(p as AlarmClockParams, seed));

// ================================================================ lamps
export type NightLampParams = {
  /** "bedside": a ginger-jar lamp with a pleated shade, 1.7 tall; "standard": a floor lamp on a turned pole, 6.4 tall */
  style?: "bedside" | "standard";
  lit?: boolean; base?: string; shade?: string;
  /** the light: colour, intensity (default 7 bedside, 12 standard) and reach */
  light?: string; intensity?: number; reach?: number;
};
/** a lamp that lights: a glazed ceramic (bedside) or turned brass pole (standard) base, a pleated fabric shade that
 *  glows warm when lit, a bulb inside, a pull chain, and a warm point light at the bulb. Origin: its base on the floor
 *  or table. Anchor "bulb". */
export const nightLampModel = (p: NightLampParams, seed: number): Built => {
  const k = new Kit(), std = p.style === "standard", lit = p.lit !== false, BR = brass("#c8a456");
  const shadeCol = p.shade ?? (std ? "#e8d2a8" : "#f0e0c4"), warm = new THREE.Color(p.light ?? "#ffc27a");
  const SH = once(`shade ${shadeCol} ${lit}`, () => new THREE.MeshStandardMaterial({ color: shadeCol, roughness: 0.9, side: THREE.DoubleSide,
    emissive: lit ? new THREE.Color("#ffb060") : new THREE.Color(0), emissiveIntensity: lit ? 0.85 : 0 }));
  let bulbY: number, shTop: number, shBot: number, rTop: number, rBot: number, shY: number;
  if (!std) {
    const BASE = enamel(p.base ?? "#3a6a8a");
    k.lathe([[0, 0], [0.22, 0], [0.24, 0.03], [0.22, 0.06], [0.26, 0.12], [0.34, 0.3], [0.36, 0.45], [0.32, 0.6], [0.2, 0.7], [0.14, 0.74], [0, 0.74]], BASE, undefined, 28);
    k.lathe([[0, 0], [0.24, 0], [0.25, 0.02], [0.23, 0.04], [0, 0.04]], BR, { pos: [0, -0.0, 0] }, 24);
    k.lathe([[0.14, 0], [0.09, 0.04], [0.07, 0.12], [0.1, 0.16], [0.06, 0.2], [0.05, 0.3], [0, 0.31]], BR, { pos: [0, 0.74, 0] }, 16);
    // a band of painted flowers round the jar: little raised dots
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.add(new THREE.SphereGeometry(0.03, 8, 6), enamel("#f2ece0"), { pos: [Math.cos(a) * 0.358, 0.42, Math.sin(a) * 0.358], scale: [1, 1, 0.4], rot: [0, -a / D2R + 90, 0] }); }
    k.add(new THREE.TorusGeometry(0.335, 0.012, 6, 40), enamel("#e8d088"), { pos: [0, 0.28, 0], rot: [90, 0, 0] });
    k.add(new THREE.TorusGeometry(0.34, 0.012, 6, 40), enamel("#e8d088"), { pos: [0, 0.56, 0], rot: [90, 0, 0] });
    bulbY = 1.2; shBot = 0.98; shTop = 1.58; rBot = 0.52; rTop = 0.3; shY = 0;
    k.cyl(0.02, 0.02, 0.4, BR, { pos: [0, 1.25, 0] }, 6);
  } else {
    k.lathe([[0, 0], [0.62, 0], [0.64, 0.05], [0.58, 0.1], [0.4, 0.16], [0.3, 0.24], [0.14, 0.3], [0, 0.3]], BR, undefined, 32);
    k.lathe([[0.07, 0], [0.12, 0.1], [0.07, 0.25], [0.06, 1.8], [0.1, 1.9], [0.06, 2.0], [0.05, 5.0], [0.08, 5.05], [0, 5.08]], BR, { pos: [0, 0.3, 0] }, 16);
    bulbY = 5.6; shBot = 5.25; shTop = 6.25; rBot = 0.85; rTop = 0.5; shY = 0;
  }
  void shY;
  // pleated shade: a cone with pleats folded round it, a bound rim top and bottom
  const pleats = std ? 36 : 28;
  k.add(surface(pleats * 4, 6, (u, v) => {
    const a = u * Math.PI * 2, rr = (rBot + (rTop - rBot) * v) * (1 + 0.035 * Math.abs(Math.sin(u * pleats * Math.PI)));
    return [Math.cos(a) * rr, shBot + (shTop - shBot) * v, Math.sin(a) * rr];
  }, { closeU: true, flip: true }), SH);
  for (const [y, rr] of [[shBot, rBot * 1.035], [shTop, rTop * 1.035]] as const) k.add(new THREE.TorusGeometry(rr, 0.022, 6, 40), SH, { pos: [0, y, 0], rot: [90, 0, 0] });
  if (std) for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; k.cyl(0.018, 0.012, 0.2, SH, { pos: [Math.cos(a) * rBot * 1.04, shBot - 0.1, Math.sin(a) * rBot * 1.04] }, 4); } // fringe
  // harp, bulb, finial, pull chain
  k.add(new THREE.TorusGeometry(rTop * 0.9, 0.015, 4, 20, Math.PI), BR, { pos: [0, shTop - 0.1, 0], rot: [0, 90, 0], scale: [1, 0.6, 1] });
  k.sphere(0.05, BR, { pos: [0, shTop + 0.07, 0] }, 10, 8);
  k.cyl(0.07, 0.07, 0.16, BR, { pos: [0, bulbY - 0.18, 0] }, 12);
  k.lathe([[0, 0], [0.06, 0.02], [0.1, 0.1], [0.12, 0.2], [0.1, 0.28], [0, 0.32]], lit ? glow("#fff2d0", 1.6) : glass("#f4f0e8", 0.6), { pos: [0, bulbY - 0.1, 0] }, 16);
  const chain = new THREE.SphereGeometry(0.014, 5, 4);
  for (let i = 0; i < 14; i++) k.add(chain, BR, { pos: [0.08, bulbY - 0.12 - i * 0.03, 0.03] });
  k.lathe([[0, 0], [0.025, 0.01], [0.02, 0.06], [0, 0.07]], BR, { pos: [0.08, bulbY - 0.6, 0.03] }, 8);
  if (lit) {
    const L = new THREE.PointLight(warm, p.intensity ?? (std ? 12 : 7), p.reach ?? (std ? 22 : 16), 2);
    L.position.set(0, bulbY, 0); k.keep(L);
  }
  void seed;
  return { object: k.build("nightLamp"), anchors: { bulb: [0, bulbY, 0] } };
};
models.add("nightLamp", (p, seed) => nightLampModel(p as NightLampParams, seed));

// ================================================================ hammer, boards, nails
/** the same material without the kit's world UVs: parts keep the UVs they were given (so a rotated board keeps its
 *  grain running along it) */
const ownUv = (m: THREE.Material) => once(`ownuv ${m.uuid}`, () => { const c = (m as THREE.MeshStandardMaterial).clone(); c.userData = {}; return c; });
const localUv = (g: THREE.BufferGeometry, studsPerTile: number) => { const n = g.index ? g.toNonIndexed() : g; boxProjectUv(n, studsPerTile); return n; };

export type HammerParams = { /** lying on its side on the floor (default) or standing on its head, handle up */ pose?: "lying" | "upright"; handle?: string };
/** a claw hammer: an oval hickory handle swelling at the grip, a forged steel head with a round striking face, the eye
 *  wedged over the handle, a curved split claw. 1.35 long. Origin: on the floor under it ("lying"), or under its head.
 *  Anchors: grip (where a hand holds it), face (the striking face). */
export const hammerModel = (p: HammerParams, seed: number): Built => {
  const k = new Kit(), HW = wood(p.handle ?? "#c8945a", { dark: "#8a5a2a", scale: 1.2, seed: 13, rough: 0.5, grain: 0.6 }), ST = metal("#8c9098", 0.34, 0.55), STD = metal("#5a5e66", 0.5, 0.5);
  const Lh = 1.15, top = Lh + 0.1;
  // handle along +y from the grip end: an oval section, thick at the grip, slim at the neck
  k.add(sweep([[0, 0, 0], [0, Lh * 0.5, 0], [0, Lh, 0]], (t) => (0.07 - 0.022 * smooth01(0.25, 0.75, t) + 0.012 * smooth01(0.85, 1, t)) * capEnv(t, 0.03, 0.001),
    (t) => (0.048 - 0.012 * smooth01(0.25, 0.75, t)) * capEnv(t, 0.03, 0.001), () => new THREE.Vector3(0, 0, 1), { segs: 20, radial: 12 }), HW);
  // head: the eye block, the striking face (-x), the claw (+x) split in two curved tines
  k.box([0.16, 0.2, 0.14], ST, { pos: [0, top, 0] }, 0.025);
  k.cyl(0.06, 0.07, 0.12, ST, { pos: [-0.14, top, 0], rot: [0, 0, 90] }, 18);
  k.cyl(0.085, 0.075, 0.12, ST, { pos: [-0.26, top, 0], rot: [0, 0, 90] }, 20);
  k.cyl(0.08, 0.085, 0.02, metal("#b8bcc4", 0.2, 0.6), { pos: [-0.33, top, 0], rot: [0, 0, 90] }, 20);
  for (const sz of [-1, 1]) {
    const claw = new THREE.Shape(); claw.moveTo(0.07, -0.07); claw.quadraticCurveTo(0.3, -0.05, 0.4, -0.2); claw.lineTo(0.42, -0.19); claw.quadraticCurveTo(0.36, 0.06, 0.07, 0.08); claw.lineTo(0.07, -0.07);
    k.extrude(claw, 0.045, ST, { pos: [0, top, sz * 0.04 - (sz > 0 ? 0.045 : 0) + (sz > 0 ? 0 : 0)] }, 0.006);
  }
  k.cyl(0.028, 0.028, 0.15, STD, { pos: [0, top + 0.03, 0], rot: [0, 0, 0] }, 8); // the wedge in the eye
  const grp = new THREE.Group(), built = k.build("hammer");
  grp.add(built);
  if ((p.pose ?? "lying") === "lying") { built.rotation.set(Math.PI / 2, 0, 0); built.position.set(0, 0.09, -0.55); }
  else { built.rotation.set(Math.PI, 0, 0); built.position.set(0, top + 0.08, 0); }
  void seed;
  return { object: grp, anchors: p.pose === "upright" ? { grip: [0, top + 0.08, 0], face: [-0.34, 0.08, 0] } : { grip: [0, 0.09, -0.55], face: [-0.34, 0.09, top - 0.55] } };
};
models.add("hammer", (p, seed) => hammerModel(p as HammerParams, seed));

export type PlanksParams = {
  /** "loose": a few boards dropped in a crooked pile; "lean": leaning on a wall (+z is the room, the wall at z = 0);
   *  "nailed": three boards nailed across a doorway (origin = floor at the door's centre, boards in front of z = 0);
   *  "cross": two boards nailed in an X and one across */
  layout?: "loose" | "lean" | "nailed" | "cross";
  count?: number; length?: number; color?: string;
};
/** rough sawn boards: each its own shade, grain along the board, splintered ends, knots and old nail holes; nailed
 *  boards carry nail heads at each end. Origin: see layout. Anchors b0, b1... (centre of each board's face). */
export const planksModel = (p: PlanksParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), layout = p.layout ?? "loose", L = p.length ?? (layout === "nailed" || layout === "cross" ? 4.4 : 4.0), Wb = 0.72, T = 0.13;
  const NAIL = metal("#6a6a70", 0.45, 0.5), HOLE = paint("#1e140c", 0.9), anchors: Record<string, V3> = {};
  const boardGeo = (len: number, i: number) => { // outline in x (length) and y (width) with ragged sawn ends
    const s = new THREE.Shape(), e = (side: number) => { const pts: [number, number][] = []; for (let j = 0; j <= 6; j++) pts.push([side * (len / 2 - (r() * 0.06 + (j % 3 === 1 ? 0.05 : 0))), -Wb / 2 + (Wb * j) / 6]); return pts; };
    const right = e(1), left = e(-1).reverse();
    s.moveTo(left[left.length - 1][0], -Wb / 2);
    right.forEach(([x, y]) => s.lineTo(x, y)); left.forEach(([x, y]) => s.lineTo(x, y));
    void i;
    const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 4 });
    g.translate(0, 0, -T / 2);
    return localUv(g, 2.6);
  };
  const shades = ["#9a7650", "#a8845c", "#8a6844", "#b08e66", "#957048"];
  const board = (i: number, m: THREE.Matrix4, nails: boolean) => {
    const col = p.color ? mix(p.color, shades[i % shades.length], 0.3) : shades[Math.floor(r() * shades.length)];
    const W = ownUv(wood(col, { dark: shade(col, 0.6), scale: 2.6, seed: 31 + i, rough: 0.85, grain: 1.2 }));
    k.add(boardGeo(L, i), W, m);
    for (let h = 0; h < 2; h++) k.add(new THREE.CylinderGeometry(0.022, 0.022, 0.01, 6), HOLE, new THREE.Matrix4().multiplyMatrices(m, mat4([(r() - 0.5) * L * 0.7, (r() - 0.5) * Wb * 0.5, T / 2 + 0.001], [90, 0, 0])));
    if (nails) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const nm = new THREE.Matrix4().multiplyMatrices(m, mat4([sx * (L / 2 - 0.3 - r() * 0.1), sy * Wb * 0.22, T / 2 + 0.012], [90 + (r() - 0.5) * 14, 0, (r() - 0.5) * 14]));
      k.add(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 10), NAIL, nm);
    }
    const c = new THREE.Vector3(0, 0, T / 2).applyMatrix4(m); anchors[`b${i}`] = [c.x, c.y, c.z];
  };
  const n = p.count ?? (layout === "loose" ? 4 : 3);
  if (layout === "loose") {
    for (let i = 0; i < n; i++) board(i, mat4([(r() - 0.5) * 0.6, T / 2 + i * T * 0.9 + 0.005, (i - n / 2) * 0.5 + (r() - 0.5) * 0.3], [-90 + (r() - 0.5) * 6, (r() - 0.5) * 50, 0]), false);
  } else if (layout === "lean") {
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.82; board(i, mat4([x, L / 2 * Math.cos(0.2) , 0.45 + 0.05 * i], [-12, 0, 90 + (r() - 0.5) * 5]), false); }
  } else if (layout === "nailed") {
    const ys = [1.4, 3.5, 5.6];
    for (let i = 0; i < Math.min(n, 3); i++) board(i, mat4([(r() - 0.5) * 0.2, ys[i], T / 2 + 0.02], [0, 0, (i === 1 ? 5 : -3) + (r() - 0.5) * 3]), true);
  } else {
    board(0, mat4([0, 3.5, T / 2 + 0.02], [0, 0, 52]), true);
    board(1, mat4([0, 3.5, T * 1.5 + 0.04], [0, 0, -52]), true);
    board(2, mat4([0, 1.5, T / 2 + 0.02], [0, 0, 3]), true);
  }
  return { object: k.build("planks"), anchors };
};
models.add("planks", (p, seed) => planksModel(p as PlanksParams, seed));

const nailLabel = () => once("nail label", () => {
  const { canvas, ctx: g } = makeCanvas(256, 128);
  g.fillStyle = "#c8a46a"; g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#2a2a6a"; g.fillRect(20, 24, 216, 80);
  g.fillStyle = "#f2e6c8"; g.font = "bold 46px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("NAILS", 128, 58);
  g.font = "16px Arial, sans-serif"; g.fillText("2 INCH  •  ROUND WIRE", 128, 92);
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.85 });
});
export type NailsParams = { spilled?: number };
/** a small cardboard box of nails: open flaps, a printed label, a heap of round wire nails inside and a few spilled
 *  on the floor. 0.9 x 0.4 x 0.6. Origin: the floor under the box. */
export const nailsModel = (p: NailsParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), CB = paint("#b8925a", 0.9), CBD = paint("#9a7644", 0.9), N = metal("#9a9ea6", 0.35, 0.55);
  const w = 0.9, h = 0.4, d = 0.6, t = 0.02;
  k.box([w, t, d], CB, { pos: [0, t / 2, 0] });
  for (const sz of [-1, 1]) k.box([w, h, t], CB, { pos: [0, h / 2, sz * (d / 2 - t / 2)] });
  for (const sx of [-1, 1]) k.box([t, h, d], CB, { pos: [sx * (w / 2 - t / 2), h / 2, 0] });
  k.add(new THREE.PlaneGeometry(0.7, 0.3), nailLabel(), { pos: [0, h / 2, d / 2 + 0.002] });
  for (const sz of [-1, 1]) k.box([w, t, 0.32], CBD, { pos: [0, h + 0.1, sz * (d / 2 + 0.12)], rot: [sz * -58, 0, 0] }); // flaps falling open
  for (const sx of [-1, 1]) k.box([0.3, t, d * 0.95], CBD, { pos: [sx * (w / 2 + 0.1), h + 0.08, 0], rot: [0, 0, sx * 62] });
  const nail = (m: THREE.Matrix4) => { k.add(new THREE.CylinderGeometry(0.013, 0.01, 0.34, 5), N, m); k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 8), N, new THREE.Matrix4().multiplyMatrices(m, mat4([0, 0.17, 0]))); };
  for (let i = 0; i < 70; i++) { // the heap inside, highest in the middle
    const x = (r() - 0.5) * (w - 0.12), z = (r() - 0.5) * (d - 0.12), y = h * 0.55 + 0.18 * (1 - Math.min(1, Math.hypot(x / (w / 2), z / (d / 2)))) + r() * 0.06;
    nail(mat4([x, y, z], [r() * 180, r() * 180, 90 + (r() - 0.5) * 50]));
  }
  for (let i = 0; i < (p.spilled ?? 7); i++) { const a = r() * Math.PI * 2, rr = 0.55 + r() * 0.5; nail(mat4([Math.cos(a) * rr, 0.015, Math.sin(a) * rr], [0, r() * 180, 90])); }
  return { object: k.build("nails"), anchors: { top: [0, h, 0] } };
};
models.add("nails", (p, seed) => nailsModel(p as NailsParams, seed));

// ================================================================ bathroom basin
/** a mirror without an environment to reflect: a cool silvered gradient with soft diagonal streaks of light */
const mirrorMat = () => once("mirror", () => {
  const { canvas, ctx: g } = makeCanvas(256);
  const grd = g.createLinearGradient(0, 0, 256, 256); grd.addColorStop(0, "#c8d4e0"); grd.addColorStop(0.5, "#8a98a8"); grd.addColorStop(1, "#5a6878");
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  g.globalAlpha = 0.35; g.fillStyle = "#ffffff";
  for (const [o, w] of [[40, 26], [90, 10], [150, 40]] as const) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + w, 0); g.lineTo(o + w - 120, 256); g.lineTo(o - 120, 256); g.fill(); }
  g.globalAlpha = 1;
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.08, metalness: 0.2 });
});
export type BasinParams = { china?: string; mirror?: boolean; towel?: string };
/** a pedestal washbasin: a fluted china pedestal, a deep basin with a rolled front rim and soap ledges, a splashback,
 *  two cross-head pillar taps, an oval bevelled mirror on the wall above and a hand towel on a rail at the side.
 *  Back against the wall at z = 0, faces +z. Origin: the floor at the wall. */
export const basinModel = (p: BasinParams, seed: number): Built => {
  const k = new Kit(), C = enamel(p.china ?? "#f4f1ea"), CH = chrome();
  k.lathe([[0.42, 0], [0.4, 0.06], [0.3, 0.14], [0.24, 0.4], [0.22, 1.6], [0.26, 2.1], [0.36, 2.3], [0, 2.3]], C, { pos: [0, 0, 0.75] }, 28);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; k.cyl(0.03, 0.03, 1.4, C, { pos: [Math.cos(a) * 0.225, 1.0, 0.75 + Math.sin(a) * 0.225] }, 6); } // flutes
  // basin: an outer bowl, a rolled rim, the inner hollow (enamel), a plug, soap ledges
  const bw = 1.55, bd = 1.15, by = 2.3;
  k.add(surface(48, 10, (u, v) => { const [x, z] = se(u * Math.PI * 2, 2.6); const s = 0.55 + 0.45 * Math.sin((v * Math.PI) / 2); return [x * bw / 2 * s, by - 0.05 + v * 0.62, 0.75 + z * bd / 2 * s]; }, { closeU: true, flip: true }), C);
  const rim: THREE.Vector3[] = []; for (let i = 0; i < 64; i++) { const [x, z] = se((i / 64) * Math.PI * 2, 2.6); rim.push(new THREE.Vector3(x * bw / 2, by + 0.6, 0.75 + z * bd / 2)); }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 100, 0.07, 8, true), C);
  k.add(surface(48, 8, (u, v) => { const [x, z] = se(u * Math.PI * 2, 2.6); const s = 0.85 * (1 - 0.65 * v); return [x * bw / 2 * s, by + 0.6 - v * 0.42, 0.75 + z * bd / 2 * s]; }, { closeU: true }), C);
  k.cyl(0.07, 0.07, 0.01, CH, { pos: [0, by + 0.19, 0.78] }, 12);
  k.box([bw + 0.1, 0.5, 0.12], C, { pos: [0, by + 0.85, 0.06] }, 0.05); // splashback
  k.box([bw, 0.06, 0.4], C, { pos: [0, by + 0.63, 0.25] }, 0.03);
  for (const sx of [-1, 1]) {
    k.lathe([[0.08, 0], [0.06, 0.05], [0.05, 0.25], [0.07, 0.28], [0.04, 0.32], [0, 0.33]], CH, { pos: [sx * 0.42, by + 0.66, 0.3] }, 14);
    k.tube([[sx * 0.42, by + 0.85, 0.3], [sx * 0.42, by + 0.86, 0.48], [sx * 0.42, by + 0.76, 0.56]], 0.035, CH, undefined, 10, 8);
    for (let s = 0; s < 4; s++) { const a = s * 90 + 45; k.cyl(0.018, 0.02, 0.15, CH, { pos: [sx * 0.42 + Math.cos(a * D2R) * 0.07, by + 1.0, 0.3 + Math.sin(a * D2R) * 0.07], rot: [0, -a, 90] }, 6); }
    k.cyl(0.04, 0.04, 0.03, enamel("#ffffff"), { pos: [sx * 0.42, by + 1.01, 0.3] }, 10);
  }
  if (p.mirror !== false) {
    const MW = paint("#e8e4dc", 0.4), M = mirrorMat();
    k.add(new THREE.TorusGeometry(0.85, 0.09, 10, 40), MW, { pos: [0, 5.3, 0.12], scale: [1, 1.3, 1] });
    k.add(new THREE.CircleGeometry(0.84, 40), M, { pos: [0, 5.3, 0.11], scale: [1, 1.3, 1] });
    k.box([0.1, 0.4, 0.06], CH, { pos: [0, 6.55, 0.06] });
  }
  if (p.towel !== "") { // towel rail on the right with a hand towel folded over it
    const T = cloth(p.towel ?? "#e8ecf0", { scale: 0.8 }), tx = bw / 2 + 0.75;
    for (const sz of [0.05]) void sz;
    k.cyl(0.03, 0.03, 0.9, CH, { pos: [tx, by + 0.4, 0.35], rot: [0, 0, 90] }, 8);
    for (const sx of [-1, 1]) k.cyl(0.025, 0.025, 0.32, CH, { pos: [tx + sx * 0.42, by + 0.4, 0.19], rot: [90, 0, 0] }, 6);
    for (const sz of [-1, 1]) k.box([0.72, 0.95, 0.04], T, { pos: [tx, by + 0.4 - 0.47, 0.35 + sz * 0.045] }, 0.02);
    k.cyl(0.07, 0.07, 0.72, T, { pos: [tx, by + 0.42, 0.35], rot: [0, 0, 90] }, 10);
    for (const sz of [-1, 1]) k.box([0.72, 0.05, 0.05], cloth("#7a9ab8", { scale: 0.5 }), { pos: [tx, by - 0.4, 0.35 + sz * 0.07] }, 0.02);
  }
  void seed;
  return { object: k.build("basin"), anchors: { tap: [0.42, by + 0.76, 0.56] } };
};
models.add("basin", (p, seed) => basinModel(p as BasinParams, seed));

// ================================================================ bear
/** short dense fur: thousands of little strokes, lighter tips over darker roots, combed mostly one way */
const furMat = (color: string, seed: number) => once(`fur ${color} ${seed}`, () => {
  const S = 512, { canvas, ctx: g } = makeCanvas(S), r = rng(seed), base = new THREE.Color(color);
  g.fillStyle = hex(base.clone().multiplyScalar(0.78)); g.fillRect(0, 0, S, S);
  const height: Field = { data: new Float32Array(S * S).fill(0.3), size: S };
  for (let i = 0; i < 9000; i++) {
    const x = r() * S, y = r() * S, len = 5 + r() * 9, a = Math.PI / 2 + (r() - 0.5) * 0.9, k = 0.75 + r() * 0.5;
    g.strokeStyle = hex(base.clone().multiplyScalar(k)); g.lineWidth = 1.2 + r() * 1.6; g.globalAlpha = 0.65;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    for (let t = 0; t < len; t += 1) { const px = Math.round(x + Math.cos(a) * t), py = Math.round(y + Math.sin(a) * t); if (px >= 0 && px < S && py >= 0 && py < S) height.data[py * S + px] = 0.3 + 0.7 * (t / len) * k; }
  }
  g.globalAlpha = 1;
  return withScale(reliefMaterial(canvas, height, { repeat: [1, 1], strength: 1.6, cavity: 0.25, roughness: 0.92 }), 1.6);
});
const withScale = <M extends THREE.Material>(m: M, s: number) => { m.userData.uvScale = s; return m; };
const knitMat = (a: string, b: string) => once(`knit ${a} ${b}`, () => {
  const S = 256, { canvas, ctx: g } = makeCanvas(S);
  for (let row = 0; row < 16; row++) { g.fillStyle = Math.floor(row / 4) % 2 ? b : a; g.fillRect(0, row * 16, S, 16); }
  const height: Field = { data: new Float32Array(S * S), size: S };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x % 16) / 16, v = (y % 16) / 16, vee = Math.abs(u - 0.5) * 2; height.data[y * S + x] = 0.3 + 0.7 * Math.max(0, 1 - Math.abs(v - vee * 0.6 - 0.2) * 3); }
  g.globalAlpha = 0.25; g.strokeStyle = "#000"; g.lineWidth = 1.5;
  for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 16) { g.beginPath(); g.moveTo(x, y + 3); g.lineTo(x + 8, y + 12); g.lineTo(x + 16, y + 3); g.stroke(); }
  g.globalAlpha = 1;
  return withScale(reliefMaterial(canvas, height, { repeat: [1, 1], strength: 1.2, cavity: 0.2, roughness: 0.95 }), 1.2);
});
export type BearParams = {
  /** "stand", "walkA" / "walkB" (the two halves of a step: alternate them for a walk), "wave" (right paw up) */
  pose?: "stand" | "walkA" | "walkB" | "wave";
  fur?: string; muzzle?: string; scarf?: string; scarf2?: string;
  /** explicit joint angles in degrees, overriding the pose: shoulders [pitch, roll], hips, head [pitch, yaw] */
  armL?: [number, number]; armR?: [number, number]; legL?: number; legR?: number; head?: [number, number];
};
/** a friendly bear built like our avatars: rounded blocks for legs, a barrel body with a cream belly, block arms with
 *  paw pads, a round-cornered head with a cream muzzle, a shiny black nose, round ears, and a Roblox face (black oval
 *  eyes with a shine, a little smile); a short tail and a striped knitted scarf with fringed ends. About 7.1 tall on its
 *  hind legs. Faces +z. Origin: the floor between its feet. Anchors: head (eye level), paw (right paw), door (where it
 *  stands to be let in, 1.6 in front of it). */
export const bearModel = (p: BearParams, seed: number): Built => {
  const F = furMat(p.fur ?? "#7a4a2a", 61), M = furMat(p.muzzle ?? "#d8b48a", 62), PAD = paint(shade(p.muzzle ?? "#d8b48a", 0.8), 0.8), NOSE = paint("#141010", 0.22);
  const EYE = paint("#0c0c0e", 0.25), SHINE = paint("#f4f4f4", 0.3), SC = knitMat(p.scarf ?? "#c8322e", p.scarf2 ?? "#f2ead8");
  const pose = p.pose ?? "stand";
  const P: Record<string, number[]> = { // shoulderPitch L, roll L, pitch R, roll R, hip L, hip R, head pitch, head yaw
    stand: [0, 7, 0, 7, 0, 0, 0, 0], walkA: [-22, 5, 24, 5, 24, -22, -3, 0], walkB: [24, 5, -22, 5, -22, 24, -3, 0], wave: [0, 8, 168, 26, 0, 0, -6, 8],
  };
  const q = P[pose] ?? P.stand;
  const aL = p.armL ?? [q[0], q[1]], aR = p.armR ?? [q[2], q[3]], lL = p.legL ?? q[4], lR = p.legR ?? q[5], hd = p.head ?? [q[6], q[7]];
  const root = new THREE.Group();
  const part = (build: (k: Kit) => void, name: string) => { const k = new Kit(); build(k); return k.build(name); };
  // legs, pivoting at the hips
  const hipY = 2.15;
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.78, hipY, 0); hip.rotation.x = -(sx > 0 ? lL : lR) * D2R; root.add(hip);
    hip.add(part((k) => {
      k.box([1.3, 2.0, 1.35], F, { pos: [0, -1.0, 0] }, 0.42);
      k.box([1.36, 0.5, 1.7], F, { pos: [0, -1.9, 0.2] }, 0.24);                         // the foot, longer than the leg
      k.add(new THREE.SphereGeometry(0.5, 16, 10), PAD, { pos: [0, -2.15, 0.25], scale: [1.1, 0.12, 1.35] }); // sole pad
      for (let t = -1; t <= 1; t++) k.add(new THREE.SphereGeometry(0.14, 10, 8), PAD, { pos: [t * 0.38, -1.96, 1.04], scale: [1, 0.9, 0.6] }); // toes
    }, "bear leg"));
  }
  // body: a rounded barrel with a cream belly and a tail
  const lean = new THREE.Group(); root.add(lean);
  lean.add(part((k) => {
    k.box([3.0, 2.85, 2.1], F, { pos: [0, 3.4, 0] }, 0.75);
    k.add(new THREE.SphereGeometry(1, 24, 16), M, { pos: [0, 3.2, 0.82], scale: [1.05, 1.2, 0.32] });
    k.sphere(0.38, F, { pos: [0, 2.55, -1.05] }, 14, 10);
  }, "bear body"));
  // arms, pivoting at the shoulders, hanging outside the body like the avatars'
  for (const sx of [-1, 1]) {
    const [pitch, roll] = sx > 0 ? aL : aR;
    const sh = new THREE.Group(); sh.position.set(sx * 1.42, 4.45, 0); sh.rotation.order = "ZXY";
    sh.rotation.set(-pitch * D2R, 0, sx * roll * D2R * (Math.cos(pitch * D2R) >= 0 ? 1 : -1)); lean.add(sh);
    sh.add(part((k) => {
      k.box([1.0, 2.45, 1.1], F, { pos: [sx * 0.45, -1.05, 0] }, 0.38);
      k.add(new THREE.SphereGeometry(0.36, 14, 10), PAD, { pos: [sx * 0.45, -2.2, 0.32], scale: [1, 0.55, 0.6] }); // palm pad
      for (let t = -1; t <= 1; t++) k.add(new THREE.SphereGeometry(0.1, 8, 6), PAD, { pos: [sx * 0.45 + t * 0.28, -2.24, 0.5], scale: [1, 0.7, 0.6] });
    }, "bear arm"));
  }
  // head: a round-cornered block with the muzzle, nose, smile, eyes and ears
  const head = new THREE.Group(); head.position.set(0, 4.75, 0.08); head.rotation.set(hd[0] * D2R, hd[1] * D2R, 0, "YXZ"); lean.add(head);
  head.add(part((k) => {
    k.box([2.35, 2.0, 2.0], F, { pos: [0, 1.05, 0] }, 0.7);
    k.box([1.15, 0.72, 0.62], M, { pos: [0, 0.62, 1.0] }, 0.3);
    k.add(new THREE.SphereGeometry(0.22, 16, 12), NOSE, { pos: [0, 0.86, 1.33], scale: [1.35, 0.85, 0.8] });
    k.sphere(0.05, SHINE, { pos: [0.08, 0.94, 1.48] }, 8, 6);
    k.tube([[-0.26, 0.5, 1.3], [-0.12, 0.4, 1.32], [0, 0.48, 1.33], [0.12, 0.4, 1.32], [0.26, 0.5, 1.3]], 0.03, NOSE, undefined, 16, 6);
    k.tube([[0, 0.66, 1.33], [0, 0.49, 1.34]], 0.028, NOSE, undefined, 4, 6);
    for (const sx of [-1, 1]) {
      k.add(new THREE.SphereGeometry(0.2, 16, 12), EYE, { pos: [sx * 0.43, 1.25, 0.96], scale: [0.62, 1, 0.35] });
      k.sphere(0.05, SHINE, { pos: [sx * 0.43 + 0.04, 1.36, 1.03] }, 8, 6);
      k.cyl(0.46, 0.46, 0.32, F, { pos: [sx * 0.86, 2.0, -0.15], rot: [90, 0, sx * -18] }, 22);
      k.cyl(0.28, 0.28, 0.06, M, { pos: [sx * 0.86 + sx * 0.02, 2.02, 0.02], rot: [90, 0, sx * -18] }, 18);
    }
  }, "bear head"));
  // the scarf: a knitted ring round the neck, its two ends hanging in front with fringes
  lean.add(part((k) => {
    k.add(new THREE.TorusGeometry(1.25, 0.3, 12, 32), SC, { pos: [0, 4.72, 0.05], rot: [90, 0, 0], scale: [1.08, 0.86, 1] });
    for (const [x, rz, len] of [[0.55, -6, 1.5], [0.95, 10, 1.15]] as const) {
      k.box([0.5, len, 0.16], SC, { pos: [x, 4.55 - len / 2, 1.18], rot: [8, 0, rz] }, 0.06);
      for (let f = 0; f < 5; f++) k.cyl(0.03, 0.03, 0.22, SC, { pos: [x - 0.18 + f * 0.09 + Math.sin(rz * D2R) * len / 2, 4.55 - len - 0.1, 1.18 + 0.12], rot: [8, 0, rz] }, 4);
    }
  }, "bear scarf"));
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  void seed;
  return { object: root, anchors: { head: [0, 6.0, 1.0], paw: [-1.9, pose === "wave" ? 6.9 : 2.2, 0.3], door: [0, 0, 1.6] } };
};
models.add("bear", (p, seed) => bearModel(p as BearParams, seed));

// ================================================================ the front door seen from the hall
export type InnerDoorParams = {
  /** the paint inside (default cream) and the trim round it */ color?: string; trim?: string;
  /** the clear opening (as the set's doorway: default the frontDoor's 3.71 x 9.62) */ width?: number; height?: number;
  /** 0 shut .. 1 open 90 degrees, swinging into the hall (hinges on the -x side) */ open?: number;
  /** the bolts: 0 drawn back .. 1 shot home; the chain on (true) or hanging */ bolts?: number; chain?: boolean;
  /** the night glowing through the fanlight (0 = black) */ glow?: number;
};
/** a Victorian front door from inside: a four-panel leaf set in the reveal on a threshold, a rim lock and brass knob,
 *  two barrel bolts, a chain, the letterbox's inner flap, a fanlight with radiating bars showing the night. Stands in
 *  the set's doorway when the frontDoor model is not there. Origin: floor at the middle of the opening, on the wall's
 *  inner face (z = 0); faces +z (into the room). Anchors: knob, bolt (the upper bolt), letterbox, chain. */
export const innerDoorModel = (p: InnerDoorParams, seed: number): Built => {
  const k = new Kit(), w = p.width ?? 3.71, h = p.height ?? 9.62, C = paint(p.color ?? "#ddd4bc", 0.45), TR = paint(p.trim ?? "#e6dece", 0.5);
  const BR = brass("#c8a050"), IRON = paint("#1e1c1c", 0.5), open = Math.min(1, Math.max(0, p.open ?? 0)), bolts = p.bolts ?? 0;
  const zl = -0.32, lw = w - 0.3, th = 0.2, tz = 7.95; // the leaf's inner face, its width; the transom bar's height
  // the reveal lined with boards, a threshold, the frame (jambs, transom bar), the fanlight
  for (const s of [-1, 1]) k.box([0.06, h, 0.62], TR, { pos: [s * (w / 2 - 0.03), h / 2, -0.31] });
  k.box([w, 0.06, 0.62], TR, { pos: [0, h - 0.03, -0.31] });
  k.box([w, 0.1, 0.7], wood("#6a4a30", { scale: 1.5 }), { pos: [0, 0.05, -0.32] }, 0.02);
  for (const s of [-1, 1]) k.box([0.15, h - 0.1, 0.3], C, { pos: [s * (w / 2 - 0.13), h / 2, zl - 0.15] }, 0.02);
  k.box([w - 0.2, 0.22, 0.3], C, { pos: [0, tz + 0.11, zl - 0.15] }, 0.02);
  const fan = new THREE.MeshBasicMaterial({ color: new THREE.Color("#2a3a6a").multiplyScalar(p.glow ?? 1), fog: false });
  const fh = h - tz - 0.3, fw = w - 0.3;
  k.box([fw, fh, 0.02], fan, { pos: [0, tz + 0.22 + fh / 2, zl - 0.25] });
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; k.box([0.04, fh * 0.95, 0.05], C, { pos: [Math.cos(a) * fh * 0.47, tz + 0.22 + Math.sin(a) * fh * 0.47, zl - 0.22], rot: [0, 0, (a * 180) / Math.PI - 90] }); }
  k.add(new THREE.TorusGeometry(0.42, 0.035, 6, 24, Math.PI), C, { pos: [0, tz + 0.22, zl - 0.22] });
  // the leaf (in its own group so it can swing): stiles, rails, four raised and fielded panels
  const leaf = new Kit(), lh = tz - 0.14;
  leaf.box([lw, lh, th], C, { pos: [lw / 2, lh / 2, -th / 2] }, 0.02);
  const panels: [number, number][] = [[0.75, 2.75], [3.25, 7.15]];
  for (const [y0, y1] of panels) for (const s of [0, 1]) {
    const x0 = s ? lw / 2 + 0.2 : 0.42, x1 = s ? lw - 0.42 : lw / 2 - 0.2;
    leaf.box([x1 - x0, y1 - y0, 0.04], paint(shadeC(p.color ?? "#ddd4bc", 0.86), 0.5), { pos: [(x0 + x1) / 2, (y0 + y1) / 2, 0.0] }, 0.01);
    leaf.box([x1 - x0 - 0.28, y1 - y0 - 0.28, 0.08], C, { pos: [(x0 + x1) / 2, (y0 + y1) / 2, 0.03] }, 0.06);
  }
  // rim lock, knob, key; the letterbox flap; bolts top and bottom; the chain
  const lx = lw - 0.55;
  leaf.box([0.7, 0.5, 0.12], IRON, { pos: [lx - 0.1, 3.0, 0.06] }, 0.02);
  leaf.lathe([[0, 0], [0.13, 0], [0.15, 0.05], [0.12, 0.12], [0.05, 0.15], [0.04, 0.3], [0.13, 0.34], [0.14, 0.42], [0.1, 0.47], [0, 0.48]], BR, { pos: [lx - 0.32, 2.95, 0.12], rot: [90, 0, 0] }, 16);
  leaf.box([0.05, 0.12, 0.08], BR, { pos: [lx + 0.1, 3.1, 0.14] });
  leaf.box([0.9, 0.24, 0.05], BR, { pos: [lw / 2, 2.45, 0.025] }, 0.02);
  leaf.cyl(0.03, 0.03, 0.8, BR, { pos: [lw / 2, 2.57, 0.06], rot: [0, 0, 90] }, 8);
  const bolt = (y: number) => {
    leaf.box([0.2, 0.7, 0.05], BR, { pos: [lx + 0.05, y, 0.025] }, 0.01);
    leaf.cyl(0.05, 0.05, 0.7, BR, { pos: [lx + 0.05, y + 0.05 + bolts * 0.35, 0.1] }, 10);
    leaf.box([0.18, 0.05, 0.05], BR, { pos: [lx + 0.12, y - 0.05, 0.16] });
  };
  bolt(6.6); bolt(0.9);
  k.box([0.25, 0.16, 0.06], BR, { pos: [w / 2 - 0.4, 0.2, -0.02] }); // the bolt's keeper in the floor... and the chain's
  const leafObj = leaf.build("door leaf");
  leafObj.position.set(-lw / 2, 0.1, zl + th); leafObj.rotation.y = (-open * Math.PI) / 2;
  k.keep(leafObj);
  // the chain: a slotted plate on the frame and the chain hanging from (or hooked into) it
  const cy = 4.4, cx = w / 2 - 0.2;
  k.box([0.08, 0.5, 0.06], BR, { pos: [cx, cy, zl + 0.05] });
  const links = 10;
  for (let i = 0; i < links; i++) {
    const t = i / (links - 1), on = p.chain !== false && open === 0;
    const x = on ? cx - 0.04 - t * 0.6 : cx - 0.05, y = on ? cy + 0.05 + Math.sin(t * Math.PI) * -0.12 : cy - 0.1 - t * 0.7, z = zl + 0.13;
    k.add(new THREE.TorusGeometry(0.045, 0.012, 4, 10), BR, { pos: [x, y, z], rot: [i % 2 ? 90 : 0, on ? 90 : 0, 0] });
  }
  return { object: k.build("innerDoor"), anchors: { knob: [-lw / 2 + lx - 0.32, 3.05, zl + 0.7], bolt: [-lw / 2 + lx + 0.05, 6.7, zl + 0.4], letterbox: [0, 2.55, zl + 0.3], chain: [cx, cy, zl + 0.2] } };
};
const shadeC = (c: string, f: number) => "#" + new THREE.Color(c).multiplyScalar(f).getHexString();
models.add("innerDoor", (p, seed) => innerDoorModel(p as InnerDoorParams, seed));
