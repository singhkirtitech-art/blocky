// Food made by magic in the street: a slice of bread that toasts (two models, pale and toasted, cross-faded by the
// shot's opacity keys so the browning keeps its detail), a glass of orange juice with ice, and giant lettuces.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, toTexture } from "../tex/textures";
import { noiseField, reliefMaterial, type Field } from "../tex/relief";
import { Kit, type Profile, type V3 } from "./kit";
import { glass, paint, speckled } from "./mats";
import { basis, blade } from "./nature";
import { models, type Built } from "./registry";

const cache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (cache.get(key) as M) ?? (cache.set(key, make()).get(key) as M);
const css = (c: THREE.Color) => "#" + c.getHexString();

/** split a geometry with groups (extrude: 0 = caps, 1 = sides; cylinder: 0 = side, 1 = top, 2 = bottom) into one geometry per group */
export const splitGroups = (geo: THREE.BufferGeometry) => {
  const g = geo.index ? geo.toNonIndexed() : geo;
  return g.groups.map((gr) => {
    const out = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv"]) {
      const a = g.getAttribute(name) as THREE.BufferAttribute | undefined; if (!a) continue;
      out.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
    }
    return out;
  });
};

// ---------------------------------------------------------------- a plate (under the toast, under the glass)
/** a glazed china plate with a foot ring, a shallow well and a rim with a painted band; origin at its foot, top of the
 *  well at y = 0.055 * scale */
const plate = (k: Kit, R: number, band = "#4a6aa8") => {
  const china = paint("#f2efe8", 0.25), B = paint(band, 0.3);
  const prof: Profile = [[0, 0.03], [R * 0.52, 0.03], [R * 0.55, 0], [R * 0.6, 0], [R * 0.62, 0.03], [R * 0.7, 0.045], [R * 0.93, 0.1], [R, 0.125], [R * 0.995, 0.14],
    [R * 0.97, 0.135], [R * 0.9, 0.11], [R * 0.7, 0.065], [R * 0.62, 0.055], [0, 0.055]];
  k.lathe(prof, china, undefined, 48);
  k.add(new THREE.TorusGeometry(R * 0.85, 0.008, 4, 64), B, { pos: [0, 0.098, 0], rot: [90, 0, 0], scale: [1, 1, 0.9] });
  k.add(new THREE.TorusGeometry(R * 0.955, 0.006, 4, 64), B, { pos: [0, 0.128, 0], rot: [90, 0, 0], scale: [1, 1, 0.9] });
};

// ---------------------------------------------------------------- toast
export type ToastParams = {
  /** 0 = fresh bread, 1 = toasted golden brown (the shot fades a toasted copy in over a pale one) */ toasted?: number;
  /** stand the slice on a china plate (the slice then sits on the plate's well) */ plate?: boolean;
  /** slice thickness (studs) */ thick?: number;
};
/** the slice outline: a square loaf bottom and a domed, overhanging crown (x across, y along; crown toward +y) */
const sliceOutline = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.38, -0.6); s.lineTo(0.38, -0.6); s.quadraticCurveTo(0.45, -0.6, 0.45, -0.52);
  s.lineTo(0.44, 0.16); s.bezierCurveTo(0.44, 0.22, 0.54, 0.24, 0.54, 0.36);
  s.bezierCurveTo(0.54, 0.6, 0.3, 0.7, 0.12, 0.66); s.quadraticCurveTo(0, 0.64, -0.12, 0.66);
  s.bezierCurveTo(-0.3, 0.7, -0.54, 0.6, -0.54, 0.36); s.bezierCurveTo(-0.54, 0.24, -0.44, 0.22, -0.44, 0.16);
  s.lineTo(-0.45, -0.52); s.quadraticCurveTo(-0.45, -0.6, -0.38, -0.6);
  return s;
};
const SPAN = 1.5; // the crumb texture covers outline coordinates -0.75 .. 0.75
/** the cut face of the slice: crust ring, open crumb with pores (relief), browned for toast */
const crumbMat = (t: number) => once(`crumb ${t}`, () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(77), px = (x: number) => (x / SPAN + 0.5) * S, py = (y: number) => (0.5 - y / SPAN) * S;
  const pale = new THREE.Color("#f2e2b8"), toast = new THREE.Color("#c27a32"), crust0 = new THREE.Color("#b8763a"), crust1 = new THREE.Color("#6a3412");
  const crumb = pale.clone().lerp(toast, t), crust = crust0.clone().lerp(crust1, t);
  ctx.fillStyle = css(crust); ctx.fillRect(0, 0, S, S);
  const out = sliceOutline(), pts = out.getPoints(40);
  const path = () => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(px(p.x), py(p.y)) : ctx.moveTo(px(p.x), py(p.y)))); ctx.closePath(); };
  // crumb inside a crust ring about 0.035 studs wide
  ctx.save(); path(); ctx.clip();
  ctx.lineWidth = (0.07 / SPAN) * S; ctx.strokeStyle = css(crust); path(); ctx.stroke();
  ctx.restore();
  ctx.save(); path(); ctx.clip();
  const inner = ctx.createRadialGradient(S / 2, S * 0.48, S * 0.05, S / 2, S * 0.48, S * 0.42);
  inner.addColorStop(0, css(crumb.clone().multiplyScalar(t ? 1.08 : 1.02))); inner.addColorStop(0.75, css(crumb)); inner.addColorStop(1, css(crumb.clone().lerp(crust, 0.35 + t * 0.3)));
  ctx.fillStyle = inner;
  ctx.beginPath(); pts.forEach((p, i) => { const q = p.clone().multiplyScalar(0.93); if (i) ctx.lineTo(px(q.x), py(q.y + 0.01)); else ctx.moveTo(px(q.x), py(q.y + 0.01)); }); ctx.closePath(); ctx.fill();
  ctx.restore();
  // pores: many small dark holes, a few larger ones, stretched a little toward the crown as dough rises
  const height: Field = { data: new Float32Array(S * S).fill(0.7), size: S };
  const n = noiseField(S, 5, 24, 3);
  for (let i = 0; i < S * S; i++) height.data[i] = 0.55 + 0.3 * n.data[i];
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, big = r() < 0.025, rx = big ? 2.5 + r() * 3.5 : 0.6 + r() * 1.6, ry = rx * (1.1 + r() * 0.7);
    ctx.fillStyle = css(crumb.clone().multiplyScalar(0.7 - t * 0.12)); ctx.globalAlpha = 0.35 + r() * 0.35;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, r() * 0.6 - 0.3, 0, 7); ctx.fill();
    for (let yy = Math.max(0, Math.floor(y - ry)); yy < Math.min(S, y + ry); yy++) for (let xx = Math.max(0, Math.floor(x - rx)); xx < Math.min(S, x + rx); xx++) {
      const d = ((xx - x) / rx) ** 2 + ((yy - y) / ry) ** 2; if (d < 1) height.data[yy * S + xx] = Math.min(height.data[yy * S + xx], 0.1 + 0.5 * d);
    }
  }
  ctx.globalAlpha = 1;
  if (t > 0) { // toasting: uneven browning, darker toward the crust and in patches, a few scorched specks
    for (let i = 0; i < 90; i++) {
      const x = r() * S, y = r() * S, rad = 10 + r() * 40, g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(110,50,14,${0.22 * t})`); g.addColorStop(1, "rgba(110,50,14,0)"); ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 70; i++) { ctx.fillStyle = `rgba(60,24,6,${0.5 * t})`; ctx.beginPath(); ctx.arc(r() * S, r() * S, 1 + r() * 2, 0, 7); ctx.fill(); }
  }
  const m = reliefMaterial(canvas, height, { repeat: [1 / SPAN, 1 / SPAN], strength: 1.6, cavity: 0.12, roughness: t ? 0.75 : 0.9 });
  for (const tx of [m.map, m.normalMap, m.roughnessMap]) if (tx) tx.offset.set(0.5, 0.5);
  return m;
});
/** the crust round the edge: baked, a little glossy and blistered */
const crustMat = (t: number) => once(`crust ${t}`, () => {
  const a = new THREE.Color("#c07a38").lerp(new THREE.Color("#6a3412"), t), b = new THREE.Color("#8a4c1e").lerp(new THREE.Color("#3a1a08"), t);
  return speckled(css(a), css(b), { scale: 0.6, seed: 13 + Math.round(t * 10), cells: 40, rough: 0.55 }) as THREE.MeshStandardMaterial;
});

/** a slice of sandwich bread lying flat: crumb faces with pores and a crust ring, a domed overhanging crown, crust all
 *  round the edge. Origin: the bottom of the slice (or of the plate) at its centre; the crown points to -Z. */
export const toastModel = (p: ToastParams, _seed: number): Built => {
  const k = new Kit(), t = Math.max(0, Math.min(1, p.toasted ?? 0)), th = p.thick ?? 0.2, bev = 0.035, y0 = p.plate ? 0.055 : 0;
  if (p.plate) plate(k, 0.92);
  const g = new THREE.ExtrudeGeometry(sliceOutline(), { depth: th, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 10 });
  const [caps, sides] = splitGroups(g);
  // lie it down: extrusion (+Z) becomes up, the crown (+Y of the outline) points to -Z; lift the bevel onto y0
  const x = { pos: [0, y0 + bev, 0] as V3, rot: [-90, 0, 0] as V3 };
  k.add(caps, crumbMat(t), x).add(sides, crustMat(t), x);
  return { object: k.build("toast"), anchors: { top: [0, y0 + th + 2 * bev, 0] } };
};
models.add("toast", (p, seed) => toastModel(p as ToastParams, seed));

// ---------------------------------------------------------------- juice glass
export type JuiceParams = {
  /** how full, 0..1 of the glass height */ fill?: number; juice?: string;
  /** ice cubes floating (0 to 3) */ ice?: number;
  /** an orange wheel on the rim */ slice?: boolean;
  /** stand it on a small china saucer */ saucer?: boolean;
  height?: number;
};
const orangeWheel = () => once("orangeWheel", () => {
  const S = 256, { canvas, ctx } = makeCanvas(S), c = S / 2, r = rng(4);
  ctx.fillStyle = "#e8820e"; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = "#f6e8c8"; ctx.beginPath(); ctx.arc(c, c, S * 0.44, 0, 7); ctx.fill(); // pith
  for (let i = 0; i < 10; i++) { // segments with juicy vesicles
    const a0 = (i / 10) * Math.PI * 2 + 0.03, a1 = ((i + 1) / 10) * Math.PI * 2 - 0.03;
    ctx.fillStyle = "#f59a1a"; ctx.beginPath(); ctx.moveTo(c + Math.cos((a0 + a1) / 2) * 8, c + Math.sin((a0 + a1) / 2) * 8); ctx.arc(c, c, S * 0.4, a0, a1); ctx.closePath(); ctx.fill();
    for (let j = 0; j < 30; j++) {
      const a = a0 + r() * (a1 - a0), d = 14 + r() * S * 0.36; ctx.fillStyle = r() < 0.5 ? "#ffb43a" : "#e07a0a";
      ctx.beginPath(); ctx.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, 2, 5, a, 0, 7); ctx.fill();
    }
  }
  ctx.fillStyle = "#f8ecd0"; ctx.beginPath(); ctx.arc(c, c, 9, 0, 7); ctx.fill();
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.45 });
});
/** a glass tumbler of orange juice: thick-bottomed tumbler, juice with a meniscus climbing the wall, floating ice
 *  cubes, beads of condensation, an orange wheel on the rim. Origin: the bottom of the glass (or saucer). Anchor "top". */
export const juiceModel = (p: JuiceParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), H = p.height ?? 1.0, fill = p.fill ?? 0.8, y0 = p.saucer ? 0.055 : 0;
  if (p.saucer) plate(k, 0.5, "#c8a040");
  const rb = 0.34, rt = 0.41, wall = 0.028, base = 0.1;
  const outer = (y: number) => rb + (rt - rb) * (y / H), inner = (y: number) => outer(y) - wall;
  const G = glass("#e4f4ff", 0.13, 0.03), G2 = glass("#cfe8f2", 0.4, 0.05), DROP = glass("#f4fbff", 0.35, 0.05);
  // the glass: a solid of revolution through the heel, up the outside, over a rounded lip, down the inside
  const prof: Profile = [[0, 0], [rb - 0.03, 0], [rb - 0.004, 0.012], [rb, 0.04]];
  for (let i = 1; i <= 6; i++) prof.push([outer((i / 6) * (H - 0.01)), (i / 6) * (H - 0.01)]);
  prof.push([rt - 0.004, H], [rt - wall / 2, H + 0.006], [inner(H) + 0.004, H], [inner(H - 0.01), H - 0.01]);
  for (let i = 5; i >= 0; i--) { const y = base + ((H - 0.02 - base) * i) / 6; prof.push([inner(y), y]); }
  prof.push([inner(base) - 0.03, base - 0.006], [0, base - 0.012]);
  k.lathe(prof, G, { pos: [0, y0, 0] }, 48);
  k.lathe([[0, 0.004], [rb - 0.035, 0.004], [rb - 0.02, base * 0.8], [0, base * 0.85]], G2, { pos: [0, y0, 0] }, 40); // the thick, greener bottom
  k.add(new THREE.TorusGeometry(rt - wall / 2, wall * 0.55, 6, 56), G2, { pos: [0, y0 + H, 0], rot: [90, 0, 0] }); // the lip catches light
  // juice: fills to `fill`, climbing the wall in a meniscus
  const hj = base + (H - base) * fill, J = p.juice ?? "#f88a08";
  const JM = once(`juice ${J}`, () => { const m = speckled(J, css(new THREE.Color(J).multiplyScalar(0.88)), { scale: 0.25, seed: 9, cells: 20, rough: 0.2 }).clone() as THREE.MeshStandardMaterial;
    m.emissive = new THREE.Color(J); m.emissiveIntensity = 0.2; return m; });
  const jr = (y: number) => inner(y) - 0.004;
  k.lathe([[0, base - 0.008], [jr(base) - 0.02, base - 0.006], [jr(base + 0.02), base + 0.02], [jr(hj * 0.5), hj * 0.5], [jr(hj), hj + 0.006], [jr(hj) - 0.004, hj + 0.024], [jr(hj) - 0.02, hj + 0.012],
    [jr(hj) - 0.06, hj + 0.003], [jr(hj) * 0.5, hj], [0, hj]], JM, { pos: [0, y0, 0] }, 48);
  // ice cubes, bobbing at the surface, tilted
  const ICE = glass("#d8f0ff", 0.42, 0.12), nIce = p.ice ?? 2;
  for (let i = 0; i < nIce; i++) {
    const s = 0.24 - i * 0.03, a = r() * Math.PI * 2, d = 0.13 * (i ? 1 : 0.4);
    k.box([s, s, s * 0.95], ICE, { pos: [Math.cos(a) * d, y0 + hj + s * 0.12, Math.sin(a) * d], rot: [10 + r() * 25, r() * 90, 8 + r() * 20] }, 0.035);
  }
  // condensation beads below the juice line
  for (let i = 0; i < 46; i++) {
    const a = r() * Math.PI * 2, y = base + r() * (hj - base - 0.05), rr = 0.007 + r() * 0.01, R = outer(y) + rr * 0.3;
    k.sphere(rr, DROP, { pos: [Math.cos(a) * R, y0 + y, Math.sin(a) * R], scale: [1, 1.3, 0.6] }, 6, 4);
  }
  if (p.slice ?? true) { // an orange wheel slotted on the rim at the back
    const wg = new THREE.CylinderGeometry(0.2, 0.2, 0.045, 28), [side, top, bottom] = splitGroups(wg), a = -2.2;
    // stand the wheel on edge across the rim: its flat faces look along the tangent of the rim
    const m = basis([Math.cos(a) * (rt - 0.02), y0 + H + 0.07, Math.sin(a) * (rt - 0.02)], [-Math.sin(a), 0, Math.cos(a)], [0, 1, 0]);
    k.add(side, paint("#e8820e", 0.5), m).add(top, orangeWheel(), m).add(bottom, orangeWheel(), m);
  }
  return { object: k.build("juiceGlass"), anchors: { top: [0, y0 + H, 0] } };
};
models.add("juiceGlass", (p, seed) => juiceModel(p as JuiceParams, seed));

// ---------------------------------------------------------------- lettuce
export type LettuceParams = {
  /** radius of the head (the old placeholder sphere's): it is about 2 x size wide and 1.5 x size tall */ size?: number;
  color?: string;
};
/** a lettuce leaf drawn for blade() UVs: a broad pale midrib fanning into pale veins, the blade greening toward its
 *  frilled top edge */
const lettuceLeaf = (color: string, inner: boolean) => once(`lettuce ${color} ${inner}`, () => {
  const W = 256, H = 256, { canvas, ctx } = makeCanvas(W, H), r = rng(inner ? 8 : 7), c = new THREE.Color(color);
  const pale = c.clone().lerp(new THREE.Color("#f2f8d0"), inner ? 0.75 : 0.6), deep = c.clone().multiplyScalar(inner ? 0.95 : 0.78);
  const g = ctx.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, css(pale)); g.addColorStop(0.35, css(c.clone().lerp(pale, 0.3))); g.addColorStop(0.8, css(c)); g.addColorStop(1, css(deep));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 400; i++) { ctx.fillStyle = css(c.clone().multiplyScalar(0.85 + r() * 0.3)); ctx.globalAlpha = 0.12; ctx.beginPath(); ctx.arc(r() * W, r() * H * 0.8, 3 + r() * 9, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1; ctx.strokeStyle = css(pale.clone().multiplyScalar(1.05)); ctx.lineCap = "round";
  // midrib: broad at the base, narrowing up the leaf
  ctx.fillStyle = css(pale.clone().multiplyScalar(1.06)); ctx.beginPath(); ctx.moveTo(W / 2 - 22, H); ctx.quadraticCurveTo(W / 2 - 6, H * 0.4, W / 2 - 1, 10); ctx.lineTo(W / 2 + 1, 10); ctx.quadraticCurveTo(W / 2 + 6, H * 0.4, W / 2 + 22, H); ctx.fill();
  for (let i = 0; i < 9; i++) { // main veins fanning out from the rib, each forking twice
    const y = H - (H * (i + 0.5)) / 9.5;
    for (const s of [-1, 1]) {
      const vein = (x0: number, y0: number, ang: number, len: number, w: number, depth: number) => {
        const x1 = x0 + Math.cos(ang) * len * s, y1 = y0 - Math.sin(ang) * len;
        ctx.lineWidth = w; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2 + s * 4, (y0 + y1) / 2 + 6, x1, y1); ctx.stroke();
        if (depth > 0) { vein(x1, y1, ang + 0.35, len * 0.55, w * 0.6, depth - 1); vein(x1, y1, ang - 0.3, len * 0.5, w * 0.6, depth - 1); }
      };
      vein(W / 2, y, 0.55 + r() * 0.15, W * 0.22, 4.5 - i * 0.25, 2);
    }
  }
  ctx.globalAlpha = 1;
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.48, side: THREE.DoubleSide });
});
const LETTUCE_SHAPE = (v: number) => Math.sqrt(Math.max(0, 1 - ((v - 0.52) / 0.5) ** 2)) * (0.4 + 0.6 * Math.min(1, v * 2.2)); // broad, round-tipped

/** a lettuce head: a rosette of broad, cupped, frilled leaves with pale ribs and veins, outer leaves falling open,
 *  inner leaves closing into a tight pale heart. Origin: the ground under its centre. */
export const lettuceModel = (p: LettuceParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), R = p.size ?? 1.3, C = p.color ?? "#6ac04a";
  const OUT = lettuceLeaf(C, false), IN = lettuceLeaf(css(new THREE.Color(C).lerp(new THREE.Color("#d8f080"), 0.4)), true);
  // the heart: a pale core the inner leaves wrap around
  k.sphere(R * 0.55, IN, { pos: [0, R * 0.74, 0], scale: [1, 0.95, 1] }, 18, 12);
  k.cyl(R * 0.16, R * 0.2, R * 0.2, paint("#dfe8b0", 0.6), { pos: [0, R * 0.1, 0] }, 12);
  // rings of leaves from the outside in: [count, lean from vertical (deg), length, width, cup, curl, ruffle, material]
  const rings: [number, number, number, number, number, number, number, THREE.Material][] = [
    [7, 64, 1.2, 1.3, 0.55, -0.8, 0.1, OUT],
    [6, 44, 1.15, 1.2, 0.75, -0.3, 0.09, OUT],
    [6, 26, 1.1, 1.1, 0.95, 0.3, 0.07, OUT],
    [5, 13, 1.0, 1.0, 1.15, 0.9, 0.05, IN],
    [4, 5, 0.85, 0.85, 1.3, 1.35, 0.035, IN],
  ];
  rings.forEach(([n, lean, len, wid, cup, curl, ruf, M], ri) => {
    const off = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.4, th = ((lean + (r() - 0.5) * 10) * Math.PI) / 180;
      const g = blade({ len: len * R * (0.92 + r() * 0.16), width: wid * R * (0.9 + r() * 0.2), shape: LETTUCE_SHAPE, cup, curl, ruffle: ruf * R, waves: 6 + Math.floor(r() * 3),
        twist: (r() - 0.5) * 0.4, nu: 6, nv: ri < 3 ? 16 : 10, seed: seed * 7 + ri * 31 + i });
      const dir: V3 = [Math.cos(a) * Math.sin(th), Math.cos(th), Math.sin(a) * Math.sin(th)];
      const face: V3 = [-Math.cos(a) * Math.cos(th), Math.sin(th), -Math.sin(a) * Math.cos(th)]; // the concave side looks in and up
      const rr = R * (0.1 + ri * 0.02);
      k.add(g, M, basis([Math.cos(a) * rr, R * (0.04 + ri * 0.06), Math.sin(a) * rr], dir, face));
    }
  });
  return { object: k.build("lettuce") };
};
models.add("lettuce", (p, seed) => lettuceModel(p as LettuceParams, seed));
