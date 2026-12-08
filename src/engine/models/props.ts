// Small hand props: the candle (held by every character, on the nightstand, on the cake) and the closed lantern.
// Also two geometry helpers the furniture and the cake use: smooth parametric surfaces and swept elliptical tubes.
import * as THREE from "three";
import { rng } from "../core/rng";
import { Kit, type Profile, type V3 } from "./kit";
import { glass, glow, metal, paint, wax } from "./mats";
import { models, type Built } from "./registry";

// ---------------------------------------------------------------- geometry helpers
/** a smooth surface through a grid of points fn(u, v), u and v in [0, 1]; normals point along dP/du x dP/dv
 *  (pass flip to turn them round). closeU joins the last column to the first (a loop round a tube or a slab). */
export const surface = (nu: number, nv: number, fn: (u: number, v: number) => V3, o: { closeU?: boolean; flip?: boolean } = {}) => {
  const cols = o.closeU ? nu : nu + 1, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) { pos.push(...fn(i / nu, j / nv)); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const i1 = o.closeU ? (i + 1) % nu : i + 1, a = j * cols + i, b = j * cols + i1, c = (j + 1) * cols + i, d = (j + 1) * cols + i1;
    if (o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};

/** a tube with an elliptical section swept along a smooth path: half-width a(t) across (perpendicular to the path and
 *  to `out`), half-thickness b(t) along `out(t)` (roughly the outward normal of the surface it lies on); the section's
 *  centre sits off(t) out from the path. Ends close where a and b reach 0, so give them a rounded envelope. */
export const sweep = (path: V3[], a: (t: number) => number, b: (t: number) => number, out: (t: number, p: THREE.Vector3) => THREE.Vector3,
  o: { segs?: number; radial?: number; off?: (t: number) => number } = {}) => {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), segs = o.segs ?? 16, radial = o.radial ?? 8;
  const P: THREE.Vector3[] = [], S: THREE.Vector3[] = [], N: THREE.Vector3[] = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, p = curve.getPointAt(t), T = curve.getTangentAt(t), O = out(t, p);
    const s = new THREE.Vector3().crossVectors(T, O).normalize(), n = new THREE.Vector3().crossVectors(s, T).normalize();
    P.push(p); S.push(s); N.push(n);
  }
  return surface(radial, segs, (u, v) => {
    const j = Math.round(v * segs), t = j / segs, ph = u * Math.PI * 2, off = o.off ? o.off(t) : 0;
    const q = P[j].clone().addScaledVector(S[j], Math.cos(ph) * a(t)).addScaledVector(N[j], Math.sin(ph) * b(t) + off);
    return [q.x, q.y, q.z];
  }, { closeU: true, flip: true });
};
/** 0 at the ends of [0, 1], rising like a quarter circle over the first and last `e` of the length: round end caps */
export const capEnv = (t: number, e0: number, e1 = e0) => {
  const s = Math.min(1, t / e0, (1 - t) / e1);
  return Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, s)) ** 2));
};
export const smooth01 = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** radius of a lathe profile at height y (profile listed bottom to top along its outer side) */
export const profileRadius = (pr: Profile, y: number) => {
  for (let i = 1; i < pr.length; i++) {
    const [r0, y0] = pr[i - 1], [r1, y1] = pr[i];
    if (y1 !== y0 && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return pr[pr.length - 1][0];
};

// ---------------------------------------------------------------- candle
export type CandleParams = {
  /** wax colour */ wax?: string;
  radius?: number; height?: number;
  /** what it stands in: a brass chamberstick with a finger ring, a plain saucer, or nothing */
  holder?: "chamberstick" | "saucer" | "none";
  brass?: string;
  /** how many wax drips run down the side (default 4 to 6) */
  drips?: number;
};

/** a wax candle with a softened, melted top, drips down its side and a charred wick, optionally in a brass holder.
 *  Origin: the bottom of the holder (or of the wax). Anchor "flame": the tip of the wick. The finger ring points to +x. */
export const candleModel = (p: CandleParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed);
  const R = p.radius ?? 0.16, H = p.height ?? 0.85, holder = p.holder ?? "chamberstick";
  const y0 = holder === "none" ? 0 : 0.05, top = y0 + H;
  const W = wax(p.wax ?? "#efe6d2");
  // the body tapers a little; the top edge has slumped into a rounded lip around a shallow pool
  const side: Profile = [[R * 1.04, y0], [R * 1.03, y0 + H * 0.45], [R, top - 0.07], [R * 0.98, top - 0.025], [R * 0.9, top]];
  const body: Profile = [[0, y0], ...side, [R * 0.72, top - 0.012], [R * 0.45, top - 0.03], [0, top - 0.035]];
  k.lathe(body, W, undefined, 28);
  const n = p.drips ?? 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    // a drip: wax that ran out of the pool, over the lip and down the side, thinning, then stopping in a round bead.
    // It is swept along the surface itself (half sunk into it), so it never stands off the body.
    const a0 = (i / n) * Math.PI * 2 + r() * 0.8, len = H * (0.12 + r() * 0.5), wob = 0.05 + r() * 0.05, pts: V3[] = [];
    const at = (rad: number, y: number, a: number): V3 => [Math.cos(a) * rad, y, Math.sin(a) * rad];
    pts.push(at(R * 0.58, top - 0.03, a0), at(R * 0.8, top - 0.008, a0), at(R * 0.93, top - 0.002, a0), at(R * 0.985, top - 0.03, a0));
    for (let s = 1; s <= 6; s++) { const y = top - 0.03 - (len * s) / 6, a = a0 + Math.sin(s * 1.3 + i) * wob; pts.push(at(profileRadius(side, y), y, a)); }
    const w0 = 0.026 + r() * 0.012, th = 0.012 + r() * 0.006;
    const out = (t: number, q: THREE.Vector3) => { const rad = new THREE.Vector3(q.x, 0, q.z).normalize(); return rad.addScaledVector(new THREE.Vector3(0, 1, 0), 2.2 * (1 - smooth01(0.12, 0.3, t))).normalize(); };
    const env = (t: number) => capEnv(t, 0.06, 0.07);
    k.add(sweep(pts, (t) => w0 * (1.25 - 0.45 * smooth01(0.15, 0.5, t) + 0.45 * smooth01(0.72, 0.94, t)) * env(t),
      (t) => th * (1 + 0.9 * smooth01(0.7, 0.94, t)) * env(t), out, { segs: 22, radial: 8, off: (t) => -th * 0.3 }), W);
  }
  // wick: a short charred thread curling at the tip
  const wickTip: V3 = [0.018, top + 0.075, 0.01];
  const ink = paint("#1a1410", 0.9);
  k.tube([[0, top - 0.04, 0], [0.004, top + 0.03, 0], wickTip], 0.011, ink, undefined, 6, 5);
  k.sphere(0.013, ink, { pos: wickTip }, 6, 5);
  if (holder !== "none") {
    const B = metal(p.brass ?? "#b08a3c", 0.32, 0.85);
    if (holder === "chamberstick") {
      // a wide dish with a rolled rim, a cup socket for the candle, a finger ring and a thumb plate on one side
      k.lathe([[0, 0], [0.34, 0], [0.39, 0.012], [0.41, 0.05], [0.395, 0.075], [0.37, 0.06], [0.33, 0.035], [0.22, 0.04], [0.19, 0.055], [R * 1.25, 0.07],
        [R * 1.3, 0.2], [R * 1.42, 0.225], [R * 1.36, 0.24], [R * 1.08, 0.215], [R * 1.06, 0.12], [0, 0.12]], B, undefined, 40);
      k.add(new THREE.TorusGeometry(0.085, 0.022, 8, 24), B, { pos: [0.47, 0.1, 0] });
      k.box([0.15, 0.022, 0.11], B, { pos: [0.5, 0.2, 0], rot: [0, 0, -8] }, 0.008);
    } else {
      k.lathe([[0, 0], [0.3, 0], [0.33, 0.02], [0.34, 0.06], [0.31, 0.065], [0.27, 0.035], [R * 1.1, 0.04], [0, 0.04]], B, undefined, 36);
    }
  }
  return { object: k.build("candle"), anchors: { flame: wickTip } };
};
models.add("candle", (p, seed) => candleModel(p as CandleParams, seed));

// ---------------------------------------------------------------- lantern
export type LanternParams = { /** candle wax inside */ wax?: string; iron?: string; /** smoked glass colour and opacity */ glass?: string; opacity?: number;
  /** colour of the light seen through the vent slits */ slit?: string };
/** a closed iron lantern: stepped base, corner posts, smoked glass, a vented top band with slits of light, a pyramid
 *  roof, a chimney cap and a carrying ring; a short candle inside. Footprint about 0.72 square, 1.95 tall.
 *  Origin: the bottom of the base. Anchor "flame": the inner candle's wick tip. */
export const lanternModel = (p: LanternParams, seed: number): Built => {
  const k = new Kit(), I = metal(p.iron ?? "#1c1a1e", 0.5, 0.5), G = glass(p.glass ?? "#2a2620", p.opacity ?? 0.92);
  k.box([0.74, 0.06, 0.74], I, { pos: [0, 0.03, 0] }, 0.02);
  k.box([0.66, 0.06, 0.66], I, { pos: [0, 0.09, 0] }, 0.015);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box([0.06, 0.98, 0.06], I, { pos: [x * 0.3, 0.6, z * 0.3] }, 0.01);
  k.box([0.58, 0.92, 0.58], G, { pos: [0, 0.58, 0] });
  for (let s = 0; s < 4; s++) { // a guard wire across each pane
    const rot: V3 = [0, s * 90, 0], d = 0.305;
    k.box([0.56, 0.025, 0.025], I, { pos: [Math.sin((s * Math.PI) / 2) * d, 0.58, Math.cos((s * Math.PI) / 2) * d], rot });
  }
  // vented top band: an iron box with a slit of light in each face
  k.box([0.68, 0.18, 0.68], I, { pos: [0, 1.13, 0] }, 0.015);
  const L = glow(p.slit ?? "#fff1d0", 1);
  for (let s = 0; s < 4; s++) { const a = (s * Math.PI) / 2; k.box([0.36, 0.045, 0.02], L, { pos: [Math.sin(a) * 0.342, 1.12, Math.cos(a) * 0.342], rot: [0, s * 90, 0] }); }
  k.box([0.78, 0.04, 0.78], I, { pos: [0, 1.24, 0] }, 0.012);
  k.add(new THREE.ConeGeometry(0.5, 0.36, 4, 1), I, { pos: [0, 1.44, 0], rot: [0, 45, 0] });
  k.lathe([[0, 1.6], [0.1, 1.6], [0.09, 1.7], [0.13, 1.71], [0.12, 1.75], [0, 1.77]], I, undefined, 12);
  k.add(new THREE.TorusGeometry(0.13, 0.025, 6, 16), I, { pos: [0, 1.89, 0] });
  const c = candleModel({ wax: p.wax ?? "#2a2430", holder: "none", radius: 0.1, height: 0.42, drips: 3 }, seed + 3);
  c.object.position.y = 0.12;
  k.keep(c.object);
  const f = c.anchors!.flame;
  return { object: k.build("lantern"), anchors: { flame: [f[0], f[1] + 0.12, f[2]] } };
};
models.add("candleLantern", (p, seed) => lanternModel(p as LanternParams, seed));
