// The birthday cake: two iced tiers on a porcelain cake stand, white chocolate drips over each top edge, piped
// buttercream rosettes round the base and the edges, rainbow sprinkles, a gold "10" topper and one striped birthday
// candle in a little flower holder in the centre. Also a wrapped gift box for the table.
import * as THREE from "three";
import { rng } from "../core/rng";
import { Kit, type Profile, type V3 } from "./kit";
import { metal, paint, wax } from "./mats";
import { capEnv, smooth01, surface, sweep } from "./props";
import { models, type Built } from "./registry";

export type CakeParams = {
  /** icing of the bottom tier and of the top tier */ icing?: string; icing2?: string;
  /** the drip over the edges, the piped rosettes */ drip?: string; piping?: string;
  /** porcelain stand and its gold rim; stand: false puts the cake straight on the table */ stand?: string | false; rim?: string;
  /** the birthday candle's wax and its two spiral stripes */ candle?: string; stripes?: [string, string];
  /** the topper's text (digits 0-9; "" for none) and where it stands on the top, [x, z] (default to the back left, so a lit
   *  flame seen from the front right does not hide it) */ topper?: string; topperAt?: [number, number];
  /** one tall tier instead of two */ tiers?: 1 | 2;
  /** the flame point's height above the cake's base (the candle is sized to reach it) */ flameY?: number;
};

/** a piped buttercream rosette: a squat dome with swirled star ridges, peaking in a point; r = radius at the base */
const rosetteGeo = (r: number, h: number, ridges = 7) => surface(ridges * 3, 6, (u, v) => {
  const a = u * Math.PI * 2, rise = Math.sin((v * Math.PI) / 2);
  const rho = r * Math.pow(Math.cos((v * Math.PI) / 2), 0.7) * (1 + 0.2 * Math.cos(ridges * a + v * 4.5) * (1 - 0.6 * v));
  return [Math.cos(a) * rho, h * Math.pow(rise, 0.85), Math.sin(a) * rho];
}, { closeU: true, flip: true });

/** an extruded digit outline, 1 unit tall, sitting on y = 0, starting at x = 0; returns [shape, width] */
const digit = (d: string): [THREE.Shape, number] => {
  const s = new THREE.Shape();
  if (d === "1") {
    const p = [[0, 0], [0.46, 0], [0.46, 0.11], [0.32, 0.11], [0.32, 1], [0.2, 1], [0.0, 0.83], [0.06, 0.74], [0.17, 0.83], [0.17, 0.11], [0, 0.11]];
    s.moveTo(p[0][0], p[0][1]); for (const [x, y] of p.slice(1)) s.lineTo(x, y);
    return [s, 0.46];
  }
  if (d === "0" || !/[0-9]/.test(d)) {
    s.absellipse(0.31, 0.5, 0.31, 0.5, 0, Math.PI * 2, false);
    const h = new THREE.Path(); h.absellipse(0.31, 0.5, 0.165, 0.34, 0, Math.PI * 2, true); s.holes.push(h);
    return [s, 0.62];
  }
  // other digits: a rounded tablet with the digit's ring (kept simple; the story only needs "10")
  s.absellipse(0.3, 0.5, 0.3, 0.5, 0, Math.PI * 2, false);
  return [s, 0.6];
};

export const cakeModel = (p: CakeParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed);
  const ice1 = paint(p.icing ?? "#f4b2c6", 0.5), ice2 = paint(p.icing2 ?? "#f9d0dc", 0.5);
  const drip = paint(p.drip ?? "#fff4ec", 0.22), pipe = paint(p.piping ?? "#fff8f2", 0.55);
  const two = (p.tiers ?? 2) === 2;
  // ---- the stand: a foot, a slim turned stem, a wide plate with a raised gold-lined rim
  let base = 0;
  if (p.stand !== false) {
    const P = paint(p.stand || "#f2eee8", 0.28), G = paint(p.rim ?? "#d8b050", 0.3, 0.55);
    k.lathe([[0, 0], [0.5, 0], [0.53, 0.015], [0.52, 0.04], [0.42, 0.06], [0.22, 0.09], [0.12, 0.12], [0.085, 0.17], [0.1, 0.205], [0.085, 0.235], [0.16, 0.26],
      [0.98, 0.275], [1.04, 0.295], [1.05, 0.315], [1.02, 0.322], [0.96, 0.305], [0, 0.302]], P, undefined, 48);
    k.add(new THREE.TorusGeometry(1.04, 0.012, 6, 64), G, { pos: [0, 0.31, 0], rot: [90, 0, 0] });
    k.add(new THREE.TorusGeometry(0.505, 0.01, 6, 48), G, { pos: [0, 0.018, 0], rot: [90, 0, 0] });
    base = 0.302;
  }
  // ---- tiers: [radius, bottom, top, icing]
  const R1 = two ? 0.82 : 0.78, h1 = two ? 0.5 : 0.82, R2 = 0.55, h2 = 0.4, cap = 0.032;
  const tiers: [number, number, number, THREE.Material][] = [[R1, base, base + h1, ice1]];
  if (two) tiers.push([R2, base + h1 + cap, base + h1 + cap + h2, ice2]);
  const rose = (rr: number, hh: number) => rosetteGeo(rr, hh);
  tiers.forEach(([R, b, t, ice], ti) => {
    const body: Profile = [[0, b], [R, b], [R, t - 0.05], [R - 0.012, t - 0.012], [R - 0.05, t], [0, t]];
    k.lathe(body, ice, undefined, 56);
    // white chocolate poured on top, rolled over the edge
    k.lathe([[R - 0.012, t - 0.055], [R + 0.009, t - 0.048], [R + 0.016, t - 0.026], [R + 0.008, t + 0.006], [R - 0.022, t + cap - 0.004], [R - 0.09, t + cap], [0, t + cap]], drip, undefined, 56);
    // drips down the side: each a flattened run hugging the icing, ending in a bead
    const n = ti === 0 ? 24 : 17;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.12, len = (t - b) * (0.18 + Math.pow(r(), 1.4) * 0.5), w = 0.032 + r() * 0.022;
      const pts: V3[] = [];
      for (let s = 0; s <= 4; s++) { const y = t - 0.02 - (len * s) / 4, aa = a + Math.sin(s * 1.7 + i) * 0.006; pts.push([Math.cos(aa) * R, y, Math.sin(aa) * R]); }
      const out = (_t: number, q: THREE.Vector3) => new THREE.Vector3(q.x, 0, q.z).normalize();
      k.add(sweep(pts, (u) => w * (1 - 0.3 * smooth01(0.1, 0.55, u) + 0.3 * smooth01(0.7, 0.95, u)) * capEnv(u, 0.05, 0.1),
        (u) => 0.018 * (1 + 0.6 * smooth01(0.7, 0.95, u)) * capEnv(u, 0.05, 0.1), out, { segs: 12, radial: 8, off: () => -0.004 }), drip);
    }
    // piped rosettes round the base of the tier
    const nb = ti === 0 ? 27 : 22, rb = ti === 0 ? 0.1 : 0.082, g = rose(rb, rb * 1.15);
    for (let i = 0; i < nb; i++) {
      const a = ((i + 0.5) / nb) * Math.PI * 2;
      k.add(g, pipe, { pos: [Math.cos(a) * (R + rb * 0.45), b - 0.005, Math.sin(a) * (R + rb * 0.45)], rot: [0, (i * 47) % 360, 0] });
    }
  });
  const [RT, , TT] = tiers[tiers.length - 1], topY = TT + cap;
  // ---- rosettes round the top edge, every other one with a sugar pearl
  const ne = two ? 16 : 20, re = 0.075, ge = rose(re, re * 1.3), pearl = paint("#fffdf8", 0.2, 0.3), pink = paint(p.stripes?.[0] ?? "#e8508a", 0.4);
  for (let i = 0; i < ne; i++) {
    const a = (i / ne) * Math.PI * 2, x = Math.cos(a) * (RT - 0.085), z = Math.sin(a) * (RT - 0.085);
    k.add(ge, pipe, { pos: [x, topY - 0.004, z], rot: [0, (i * 61) % 360, 0] });
    k.sphere(0.026, i % 2 ? pearl : pink, { pos: [x, topY + re * 1.3 + 0.012, z] }, 10, 8);
  }
  // ---- sprinkles: tiny rods lying on the top of each tier
  const SPR = ["#f2d04a", "#5ab0f0", "#ff6a9a", "#7ad06a", "#b07af0", "#ff9a4a"].map((c) => paint(c, 0.4));
  const rod = new THREE.CylinderGeometry(0.009, 0.009, 0.055, 5, 1);
  const scatter = (count: number, r0: number, r1: number, y: number) => {
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r0 * r0 + r() * (r1 * r1 - r0 * r0));
      k.add(rod, SPR[Math.floor(r() * SPR.length)], { pos: [Math.cos(a) * rad, y + 0.008, Math.sin(a) * rad], rot: [0, r() * 360, 90] });
    }
  };
  scatter(two ? 110 : 150, 0.11, RT - 0.17, topY);
  if (two) scatter(60, R2 + 0.17, R1 - 0.07, base + h1 + cap);
  // ---- the "10" topper: gold digits on two picks, at the back of the top
  const txt = p.topper ?? "10";
  if (txt) {
    const gold = paint("#e6bc54", 0.28, 0.6), sc = 0.3, gap = 0.08;
    const ds = [...txt].map(digit), wTot = ds.reduce((s, [, w]) => s + w, 0) + gap * (ds.length - 1);
    const [xT, zT] = p.topperAt ?? [-RT * 0.4, -RT * 0.42], yT = topY + 0.3;
    let x = -wTot / 2 + xT / sc;
    for (const [shape, w] of ds) {
      k.extrude(shape, 0.12, gold, { pos: [x * sc, yT, zT - 0.018], scale: [sc, sc, 0.3] }, 0.025, 16);
      x += w + gap;
    }
    for (const sx of [-0.25, 0.25]) k.cyl(0.011, 0.011, 0.36, gold, { pos: [xT + sx * wTot * sc, topY + 0.14, zT] }, 6);
  }
  // ---- the birthday candle in a little flower holder: white wax with two spiral stripes
  const flameY = p.flameY ?? 1.65, holderY = topY - 0.005;
  const flower = paint(p.stripes?.[1] ?? "#7ab8f0", 0.45);
  k.lathe([[0, 0], [0.05, 0], [0.065, 0.015], [0.06, 0.03], [0.046, 0.045], [0.044, 0.06], [0, 0.06]], flower, { pos: [0, holderY, 0] }, 18);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.sphere(0.045, flower, { pos: [Math.cos(a) * 0.075, holderY + 0.012, Math.sin(a) * 0.075], scale: [1, 0.3, 0.7], rot: [0, -(a * 180) / Math.PI, 0] }, 10, 6); }
  const cb = holderY + 0.025, wickLen = 0.055, ch = Math.max(0.15, flameY - wickLen - cb), cr = 0.036;
  const W = wax(p.candle ?? "#fbf8f2");
  k.lathe([[0, cb], [cr, cb], [cr, cb + ch - 0.012], [cr * 0.85, cb + ch], [0, cb + ch - 0.004]], W, undefined, 16);
  const s0 = paint(p.stripes?.[0] ?? "#e8508a", 0.45), s1 = paint(p.stripes?.[1] ?? "#4a8ae8", 0.45);
  [s0, s1].forEach((m, si) => {
    const pts: V3[] = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * Math.PI * 2 * 2.5 + si * Math.PI, y = cb + 0.02 + t * (ch - 0.05); pts.push([Math.cos(a) * cr * 0.93, y, Math.sin(a) * cr * 0.93]); }
    k.tube(pts, 0.011, m, undefined, 60, 5);
  });
  const ink = paint("#1a1410", 0.9), tip: V3 = [0.006, flameY, 0.003];
  k.tube([[0, cb + ch - 0.01, 0], [0.002, cb + ch + wickLen * 0.6, 0], tip], 0.007, ink, undefined, 6, 4);
  return { object: k.build("cake"), anchors: { flame: tip, top: [0, topY, 0] } };
};
models.add("cake", (p, seed) => cakeModel(p as CakeParams, seed));

// ---------------------------------------------------------------- a wrapped present
export type GiftParams = { size?: V3; paper?: string; ribbon?: string; spots?: string };
/** a box in wrapping paper with a lid, a ribbon tied round both ways and a looped bow on top. Origin: bottom centre. */
export const giftModel = (p: GiftParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), [w, h, d] = p.size ?? [0.9, 0.7, 0.9];
  const paper = paint(p.paper ?? "#4a7ad8", 0.6), rib = paint(p.ribbon ?? "#f2d04a", 0.35, 0.2), dot = paint(p.spots ?? "#f4f0ff", 0.6);
  k.box([w, h * 0.86, d], paper, { pos: [0, h * 0.43, 0] }, 0.02);
  k.box([w + 0.04, h * 0.2, d + 0.04], paper, { pos: [0, h * 0.9, 0] }, 0.025);
  for (let i = 0; i < 18; i++) { // paper spots on the sides
    const s = Math.floor(r() * 4), u = (r() - 0.5) * 0.8, v = 0.1 + r() * 0.62, rad = 0.035;
    const pos: V3 = s === 0 ? [u * w, v * h, d / 2 + 0.003] : s === 1 ? [u * w, v * h, -d / 2 - 0.003] : s === 2 ? [w / 2 + 0.003, v * h, u * d] : [-w / 2 - 0.003, v * h, u * d];
    k.cyl(rad, rad, 0.006, dot, { pos, rot: s < 2 ? [90, 0, 0] : [0, 0, 90] }, 10);
  }
  k.box([0.12, h + 0.012, d + 0.05], rib, { pos: [0, h / 2 + 0.003, 0] });
  k.box([w + 0.05, h + 0.012, 0.12], rib, { pos: [0, h / 2 + 0.003, 0] });
  // bow: two loops, two tails, a knot
  for (const s of [-1, 1]) {
    k.add(new THREE.TorusGeometry(0.12, 0.035, 6, 16), rib, { pos: [s * 0.12, h + 0.1, 0], rot: [0, 0, s * 25], scale: [1, 0.8, 0.45] });
    k.tube([[0, h + 0.02, 0], [s * 0.1, h + 0.01, 0.08], [s * 0.2, h + 0.005, 0.2]], 0.022, rib, undefined, 8, 5);
  }
  k.sphere(0.055, rib, { pos: [0, h + 0.05, 0], scale: [1, 0.8, 1] }, 10, 8);
  return { object: k.build("gift") };
};
models.add("gift", (p, seed) => giftModel(p as GiftParams, seed));
