// "Dragons Hatch On Birthdays": the summer town's dressing and the story's small props, modelled by hand.
//   plants     a little library of real-looking garden plants built from leaves and petals (no foliage balls):
//              zonal geraniums (umbels of five-petalled florets over round leaves with a dark horseshoe), petunias
//              (flared trumpets), trailing lobelia, ivy, marigolds, lavender; each takes `wet` (rain: drooping, glossy, dark)
//   flowerBox  a planted window box (painted or natural timber, brackets) with trailing stems over its front
//   hangingBasket  a moss-lined wire basket on three chains from a scrolled wall bracket, planted and trailing
//   plantPot   terracotta pots: geraniums, lavender, a grass, a little clipped bay
//   awning     a striped canvas shop awning with a scalloped valance on iron arms
//   (the bunting is built by the summer street itself: sets/summerTown.ts)
//   small props (see further down): pencil case, pepper pot, fork, water glass, little car, balloons, birthday banner,
//   wall calendar, window view
// Units are studs (an avatar is 5 tall, a hand about 1 x 1). Pure functions of params and seed.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rng, hash01 } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { Kit, matrixOf, roundRect, type V3, type Xf } from "./kit";
import { brick, cloth, glass, glow, metal, paint, plaster, stone, wood } from "./mats";
import { blade, basis, taperTube } from "./nature";
import { capEnv, surface } from "./props";
import { models, type Built } from "./registry";

const D2R = Math.PI / 180;
const cache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (cache.get(key) as M) ?? (cache.set(key, make()).get(key) as M);
const gcache = new Map<string, THREE.BufferGeometry>();
const onceGeo = (key: string, make: () => THREE.BufferGeometry) => gcache.get(key) ?? gcache.set(key, make()).get(key)!;
const col = (c: string) => new THREE.Color(c);
const css = (c: THREE.Color) => "#" + c.getHexString();
const shade = (c: string, k: number) => css(col(c).multiplyScalar(k));
const v3 = (p: V3) => new THREE.Vector3(...p);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ================================================================ gathering parts with vertex colours
/** like the Kit, but keeps a per-part tint as vertex colours (so a hundred leaves of one material can each be a little
 *  different) and builds plain meshes per material. Materials used here must have vertexColors: true. */
export class Gather {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4 | Xf | undefined, tint: THREE.Color | string = "#ffffff") {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
    g.applyMatrix4(m instanceof THREE.Matrix4 ? m : matrixOf(m));
    const c = typeof tint === "string" ? col(tint) : tint, n = g.getAttribute("position").count, ca = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(ca, 3));
    g.morphAttributes = {};
    (this.parts.get(mat) ?? this.parts.set(mat, []).get(mat)!).push(g);
    return this;
  }
  get empty() { return this.parts.size === 0; }
  /** one merged geometry per material */
  geometries() {
    const out: [THREE.Material, THREE.BufferGeometry][] = [];
    for (const [m, gs] of this.parts) { const g = mergeGeometries(gs, false); if (g) { g.computeBoundingSphere(); out.push([m, g]); } }
    return out;
  }
  build(name = "plants", shadow = true) {
    const grp = new THREE.Group(); grp.name = name;
    for (const [m, g] of this.geometries()) { const mesh = new THREE.Mesh(g, m); mesh.castShadow = shadow; mesh.receiveShadow = true; grp.add(mesh); }
    return grp;
  }
}

// ================================================================ plant materials (drawn in code)
/** wet: rain-darkened and glossy */
const wetK = (wet: boolean) => (wet ? 0.62 : 1);
/** a soft leaf: a pale midrib, faint side veins, mottled; vertex colours tint it per leaf */
export const leafMat = (o: { wet?: boolean; zone?: boolean; ivy?: boolean; grey?: boolean } = {}) => once(`tp leaf ${JSON.stringify(o)}`, () => {
  const W = 128, H = 256, { canvas, ctx } = makeCanvas(W, H), r = rng(o.ivy ? 13 : o.zone ? 17 : 11);
  const base = col(o.grey ? "#a8b8a0" : "#ffffff");
  ctx.fillStyle = css(base); ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${0.05 + r() * 0.06})`; ctx.beginPath(); ctx.arc(r() * W, r() * H, 2 + r() * 7, 0, 7); ctx.fill(); }
  const g = ctx.createLinearGradient(0, 0, W, 0); g.addColorStop(0, "rgba(0,0,0,0.28)"); g.addColorStop(0.25, "rgba(0,0,0,0)"); g.addColorStop(0.75, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (o.zone) { // the zonal geranium's dark horseshoe band
    ctx.strokeStyle = "rgba(40,20,10,0.38)"; ctx.lineWidth = 20; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.78, W * 0.3, H * 0.36, 0, Math.PI * 1.1, Math.PI * 1.9, false); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.78, W * 0.3, H * 0.36, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.strokeStyle = o.ivy ? "rgba(235,245,215,0.75)" : "rgba(225,240,200,0.6)"; ctx.lineCap = "round";
  ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.lineTo(W / 2, 6); ctx.stroke();
  const n = o.ivy ? 4 : 6;
  for (let i = 0; i < n; i++) {
    const y = H - (H * (i + 0.7)) / (n + 0.4);
    for (const s of [-1, 1]) { ctx.lineWidth = o.ivy ? 3 : 2; ctx.globalAlpha = o.ivy ? 0.7 : 0.45; ctx.beginPath(); ctx.moveTo(W / 2, y); ctx.quadraticCurveTo(W / 2 + s * W * 0.2, y - H * 0.05, W / 2 + s * W * 0.46, y - H * (o.ivy ? 0.2 : 0.12)); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  const m = new THREE.MeshStandardMaterial({ map: toTexture(canvas), vertexColors: true, side: THREE.DoubleSide, roughness: o.wet ? 0.42 : 0.62, metalness: 0 });
  if (o.wet) { m.color = col("#a8b0a8"); }
  return m;
});
/** a flower's petals, for planar disc UVs (centre of the texture = centre of the flower): an eye of `eye` fading
 *  into the petal colour, fine veins radiating, a slightly paler rim. White texture: tinted by vertex colour. */
export const petalDiscMat = (eye: string, o: { wet?: boolean; veins?: number; eyeR?: number } = {}) => once(`tp petal ${eye} ${JSON.stringify(o)}`, () => {
  const S = 128, { canvas, ctx } = makeCanvas(S), c = S / 2, r = rng(5);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, S, S);
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  const er = o.eyeR ?? 0.22;
  g.addColorStop(0, eye); g.addColorStop(er, eye); g.addColorStop(er + 0.18, "rgba(255,255,255,0)"); g.addColorStop(0.85, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,0.4)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = "rgba(0,0,0,0.13)"; ctx.lineWidth = 1;
  for (let i = 0; i < (o.veins ?? 60); i++) { const a = (i / (o.veins ?? 60)) * Math.PI * 2 + r() * 0.05, l = 0.55 + r() * 0.4; ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + Math.cos(a) * c * l, c + Math.sin(a) * c * l); ctx.stroke(); }
  const t = toTexture(canvas); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide, roughness: o.wet ? 0.3 : 0.55 });
});
/** petunia trumpets: lathe UVs (v along the trumpet: throat at 0, rim at 1): a dark veined throat opening to the colour */
export const trumpetMat = (o: { wet?: boolean } = {}) => once(`tp trumpet ${JSON.stringify(o)}`, () => {
  const W = 128, H = 128, { canvas, ctx } = makeCanvas(W, H);
  const g = ctx.createLinearGradient(0, H, 0, 0); // v = 0 at the canvas bottom
  g.addColorStop(0, "#f2e070"); g.addColorStop(0.18, "#5a2a40"); g.addColorStop(0.45, "#ffffff"); g.addColorStop(1, "#ffffff");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(60,10,40,0.35)"; ctx.lineWidth = 1.5;
  for (let i = 0; i < 20; i++) { const x = (i / 20) * W; ctx.beginPath(); ctx.moveTo(x, H * 0.85); ctx.lineTo(x + 2, H * 0.3); ctx.stroke(); }
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), vertexColors: true, side: THREE.DoubleSide, roughness: o.wet ? 0.3 : 0.5 });
});
/** stems and stalks */
export const stemMat = (wet = false) => once(`tp stem ${wet}`, () => new THREE.MeshStandardMaterial({ color: wet ? "#2e4a22" : "#4a7a34", roughness: wet ? 0.35 : 0.7, vertexColors: true, userData: { plant: true } }));
/** potting compost */
export const soilMat = (wet = false) => once(`tp soil ${wet}`, () => {
  const c = noiseCanvas({ size: 128, seed: 61, dark: wet ? "#140c08" : "#2a1c12", light: wet ? "#3a2618" : "#5a4030", baseCells: 16, octaves: 4, contrast: 1.4, grain: 0.6 });
  return new THREE.MeshStandardMaterial({ map: toTexture(c, [1, 1]), roughness: wet ? 0.35 : 0.95, vertexColors: true });
});

// ================================================================ plant geometry (cached; leaves grow along +Y, face +Z)
/** a flat-ish flower of `lobes` rounded petals, radius R, facing +Y, cupped upward by `cup` (x R), planar UVs */
export const flowerDisc = (lobes: number, cup: number, notch = 0.45, seg = 6) => onceGeo(`disc ${lobes} ${cup} ${notch} ${seg}`, () => {
  const N = lobes * seg, rings = 3, pos: number[] = [0, 0, 0], uv: number[] = [0.5, 0.5], idx: number[] = [];
  for (let j = 1; j <= rings; j++) for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, t = j / rings, lob = (1 - notch) + notch * Math.pow(Math.abs(Math.cos((lobes * a) / 2)), 0.7);
    const rr = t * lob, x = Math.cos(a) * rr, z = Math.sin(a) * rr, y = cup * rr * rr;
    pos.push(x, y, z); uv.push(0.5 + x * 0.5, 0.5 + z * 0.5);
  }
  for (let i = 0; i < N; i++) idx.push(0, 1 + ((i + 1) % N), 1 + i);
  for (let j = 1; j < rings; j++) for (let i = 0; i < N; i++) {
    const a = 1 + (j - 1) * N + i, b = 1 + (j - 1) * N + ((i + 1) % N), c = a + N, d = b + N;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
});
/** a petunia trumpet along +Y: a narrow tube flaring to a five-lobed rim; radius 1 at the rim, length 1 */
export const trumpetGeo = () => onceGeo("trumpet", () => {
  const prof: [number, number][] = [[0.08, 0], [0.14, 0.3], [0.22, 0.6], [0.42, 0.82], [0.75, 0.95], [1, 1.0]];
  const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 25), p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x), rr = Math.hypot(x, z), t = smooth(0.6, 1, y);
    const k = 1 - 0.18 * t * (1 - Math.pow(Math.abs(Math.cos((5 * a) / 2)), 0.6));
    p.setXYZ(i, x * k, y - 0.08 * t * (1 - k) * 4 * rr, z * k);
  }
  g.computeVertexNormals();
  return g;
});
const LEAF_SHAPES = {
  round: (v: number) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + v * 0.92)), 0.55),
  oval: (v: number) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.8)), 0.8),
  narrow: (v: number) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.7)), 1.1) * 0.9,
  ivy: (v: number) => { // three lobes: wide at the base, a pointed middle lobe
    const base = Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + v * 0.85)), 0.5);
    return Math.max(0.05, base * (1 - 0.35 * Math.exp(-(((v - 0.45) / 0.12) ** 2))) * (v > 0.6 ? 1 - (v - 0.6) * 1.2 : 1));
  },
};
/** a leaf blade of a given shape; curl < 0 droops it */
export const leafGeo = (shape: keyof typeof LEAF_SHAPES, curl: number, cup = 0.35, ruffle = 0) =>
  onceGeo(`leaf ${shape} ${curl.toFixed(2)} ${cup} ${ruffle}`, () => blade({ len: 1, width: shape === "narrow" ? 0.35 : shape === "oval" ? 0.62 : 0.95, shape: LEAF_SHAPES[shape], cup, curl, ruffle, waves: 4, nu: 2, nv: 4 }));
const sphereGeo = (seg = 6) => onceGeo(`sph ${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(3, seg - 2)));

// ================================================================ plants
export type PlantKind = "geranium" | "petunia" | "lobelia" | "ivy" | "marigold" | "lavender" | "daisy";
type Plant = { kind: PlantKind; color: string; color2?: string };
/** green tints (vertex colours over the leaf texture) */
const GREENS = ["#4e8a36", "#3f7a2e", "#5c9440", "#467e34", "#3a6e2a"];
const greenTint = (r: () => number, wet: boolean, k = 1) => col(GREENS[Math.floor(r() * GREENS.length)]).multiplyScalar((0.85 + r() * 0.3) * k * wetK(wet));
const petalTint = (c: string, r: () => number, wet: boolean) => col(c).multiplyScalar((0.88 + r() * 0.2) * (wet ? 0.7 : 1));

/** a direction tilted from up by `tilt` radians toward azimuth `az` */
const dirOf = (az: number, tilt: number) => new THREE.Vector3(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt));
/** put a leaf (blade along +Y, face +Z) at p pointing along d, its face turned up-ish */
const leafAt = (G: Gather, mat: THREE.Material, geo: THREE.BufferGeometry, p: THREE.Vector3, d: THREE.Vector3, size: number, tint: THREE.Color, roll = 0) => {
  const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(d.clone().normalize(), roll);
  G.add(geo, mat, basis(p, d, up, size), tint);
};
/** a stalk from a to b with a slight arc */
const stalk = (G: Gather, a: THREE.Vector3, b: THREE.Vector3, r0: number, wet: boolean, bend = 0.15, seed = 0) => {
  const m = a.clone().lerp(b, 0.5).add(new THREE.Vector3(Math.sin(seed) * bend * 0.3, bend * 0.2, Math.cos(seed) * bend * 0.3));
  G.add(taperTube([[a.x, a.y, a.z], [m.x, m.y, m.z], [b.x, b.y, b.z]], (t) => r0 * (1 - 0.4 * t), 5, 4), stemMat(wet), undefined, wet ? "#cfd8c8" : "#ffffff");
};

/** a geranium umbel at c facing d: florets on a dome, a few buds */
const umbel = (G: Gather, c: THREE.Vector3, d: THREE.Vector3, R: number, color: string, r: () => number, wet: boolean) => {
  const mat = petalDiscMat("#ffffff", { wet, eyeR: 0.05 }), disc = flowerDisc(5, wet ? 0.9 : 0.25, 0.4);
  const n = 9 + Math.floor(r() * 6), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r() * 0.4, t = Math.sqrt((i + 0.5) / n), tilt = t * 1.25;
    const nd = dirOf(a, tilt).applyQuaternion(q), p = c.clone().addScaledVector(nd, R);
    const s = R * (0.62 + r() * 0.18) * (wet ? 0.8 : 1);
    G.add(disc, mat, basis(p, nd, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), s), petalTint(color, r, wet));
  }
  for (let i = 0; i < 3; i++) { // buds
    const nd = dirOf(r() * 6.3, 0.9 + r() * 0.5).applyQuaternion(q), p = c.clone().addScaledVector(nd, R * 0.7);
    G.add(sphereGeo(5), stemMat(wet), { pos: [p.x, p.y, p.z], scale: [R * 0.18, R * 0.26, R * 0.18] }, petalTint(color, r, wet).lerp(col("#5a8a3a"), 0.5));
  }
};

/** Grow one plant into G around origin o (soil level), spread over a footprint of half-size [hx, hz] (x is the front,
 *  +x hangs over the edge when trail > 0). trail = how far stems hang down past the front edge. */
export const growPlant = (G: Gather, pl: Plant, o: THREE.Vector3, hx: number, hz: number, height: number, trail: number, seed: number, wet = false) => {
  const r = rng(seed), droop = wet ? 1 : 0;
  const LM = leafMat({ wet, zone: pl.kind === "geranium", ivy: pl.kind === "ivy", grey: pl.kind === "lavender" });
  const rnd = (a: number, b: number) => a + r() * (b - a);
  const pt = (fx = 1) => o.clone().add(new THREE.Vector3(rnd(-hx, hx) * fx, 0, rnd(-hz, hz)));
  const trailFront = (n: number, leafShape: keyof typeof LEAF_SHAPES, flowers: (p: THREE.Vector3, d: THREE.Vector3) => void, leafSize: number) => {
    for (let i = 0; i < n; i++) {
      const z = o.z + rnd(-hz, hz) * 0.95, len = trail * rnd(0.55, 1.1) * (1 + 0.25 * droop), pts: V3[] = [], sw = rnd(-0.15, 0.15);
      const x0 = o.x + hx * rnd(0.3, 0.8);
      pts.push([x0, o.y + 0.05, z], [o.x + hx + 0.12, o.y + 0.08, z + sw * 0.3]);
      for (let k = 1; k <= 4; k++) { const t = k / 4; pts.push([o.x + hx + 0.18 + t * 0.12 + Math.sin(t * 3 + i) * 0.04, o.y - len * t, z + sw * (0.3 + t) + Math.sin(t * 5 + i * 2) * 0.05]); }
      G.add(taperTube(pts, (t) => 0.018 * (1 - 0.5 * t), 14, 4), stemMat(wet), undefined, greenTint(r, wet, 0.8));
      const curve = new THREE.CatmullRomCurve3(pts.map(v3));
      const nl = Math.round(len / 0.075) + 3;
      for (let k = 1; k < nl; k++) {
        const t = k / nl, p = curve.getPointAt(t), tan = curve.getTangentAt(t), side = (k % 2 ? 1 : -1);
        const d = new THREE.Vector3(1, 0.25 - droop * 0.5, 0).add(new THREE.Vector3(0, 0, side * 0.8)).add(tan.clone().multiplyScalar(0.4)).normalize();
        leafAt(G, LM, leafGeo(leafShape, -0.5 - droop * 0.6, 0.3), p, d, leafSize * rnd(0.7, 1.1) * (1 - 0.3 * t), greenTint(r, wet), rnd(-0.4, 0.4));
        if (k % 2 === 0 || pl.kind === "lobelia") flowers(p.clone().add(new THREE.Vector3(0.06, 0, side * 0.04)), d);
      }
    }
  };
  const area = (2 * hx) * (2 * hz);
  /** a mound of leaves: bases spread over the footprint, higher in the middle, the outer ones leaning out over the rim */
  const mound = (n: number, shape: keyof typeof LEAF_SHAPES, size: [number, number], lift: [number, number], tintK: number, leafCurl: number, cup = 0.3, ruffle = 0, extra?: (p: THREE.Vector3, d: THREE.Vector3, e: number) => void) => {
    for (let i = 0; i < n; i++) {
      const fx = rnd(-1, 1), fz = rnd(-1, 1), e = Math.min(1, Math.max(Math.abs(fx), Math.abs(fz)));
      const b = o.clone().add(new THREE.Vector3(fx * hx, 0, fz * hz));
      const az = Math.atan2(fz * hz / Math.max(hz, 0.01), fx) + rnd(-0.7, 0.7), tilt = 0.25 + e * 0.95 + rnd(0, 0.45) + droop * 0.35;
      const L = height * rnd(lift[0], lift[1]) * (1 - 0.4 * e * e) * (1 - 0.25 * droop);
      const p = b.clone().addScaledVector(dirOf(az, tilt * 0.55), L);
      const d = dirOf(az, Math.min(1.75, tilt + 0.25));
      if (L > 0.12 && r() < 0.6) stalk(G, b, p, 0.01, wet, 0.05, i);
      leafAt(G, LM, leafGeo(shape, leafCurl - droop * 0.6, cup, ruffle), p, d, rnd(size[0], size[1]), greenTint(r, wet, tintK * (0.82 + 0.25 * (1 - e))), rnd(-0.4, 0.4));
      extra?.(p, d, e);
    }
  };
  switch (pl.kind) {
    case "geranium": { // a mound of round scalloped leaves on stalks; umbels held up above it on long stalks
      mound(Math.round(area * 150) + 10, "round", [0.16, 0.24], [0.35, 0.75], 1, -0.25, 0.25, 0.02);
      const nu = Math.max(2, Math.round(area * 10));
      for (let i = 0; i < nu; i++) {
        const b = pt(0.7), top = b.clone().add(new THREE.Vector3(rnd(-0.12, 0.12) + (trail ? 0.08 : 0), height * rnd(0.85, 1.15) * (1 - 0.35 * droop), rnd(-0.12, 0.12)));
        if (droop) top.x += 0.15;
        stalk(G, b, top, 0.014, wet, 0.2, i + 50);
        const d = droop ? new THREE.Vector3(0.7, -0.4, rnd(-0.3, 0.3)) : new THREE.Vector3(rnd(-0.2, 0.4), 1, rnd(-0.3, 0.3));
        umbel(G, top, d, rnd(0.1, 0.13), i % 3 === 2 && pl.color2 ? pl.color2 : pl.color, r, wet);
      }
      if (trail > 0) trailFront(Math.max(3, Math.round(hz * 3.4)), "ivy", () => {}, 0.16);
      break;
    }
    case "petunia": { // soft oval leaves in a low mound, trumpets facing out all over it, cascading over the front
      const tm = trumpetMat({ wet }), tg = trumpetGeo();
      const flower = (p: THREE.Vector3, d: THREE.Vector3) => {
        const s = rnd(0.07, 0.095) * (wet ? 0.75 : 1), dd = droop ? d.clone().add(new THREE.Vector3(0, -1.2, 0)).normalize() : d;
        G.add(tg, tm, basis(p, dd, new THREE.Vector3(0, 1, 0), 1).multiply(new THREE.Matrix4().makeScale(s, s * (wet ? 1.5 : 1.15), s)), petalTint(r() < 0.25 && pl.color2 ? pl.color2 : pl.color, r, wet));
      };
      mound(Math.round(area * 170) + 8, "oval", [0.12, 0.18], [0.3, 0.7], 1.08, -0.45, 0.3, 0, (p, d) => { if (r() < 0.32) flower(p.clone().addScaledVector(d, 0.08), d.clone().add(new THREE.Vector3(0, 0.6, 0)).normalize()); });
      if (trail > 0) trailFront(Math.max(4, Math.round(hz * 6)), "oval", (p, d) => { if (r() < 0.6) flower(p, d.clone().setY(d.y + 0.2).normalize()); }, 0.13);
      break;
    }
    case "lobelia": { // fine foliage smothered in tiny blue flowers, spilling down
      const mat = petalDiscMat("#ffffff", { wet, eyeR: 0.12, veins: 20 }), disc = flowerDisc(5, 0.3, 0.55, 4);
      mound(Math.round(area * 150) + 8, "narrow", [0.08, 0.12], [0.2, 0.55], 0.9, -0.5, 0.3, 0, (p, d) => {
        for (let k = 0; k < 2; k++) {
          const fp = p.clone().add(new THREE.Vector3(rnd(-0.05, 0.05), rnd(0, 0.05), rnd(-0.05, 0.05)));
          G.add(disc, mat, basis(fp, d.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), 0.5, rnd(-0.6, 0.6))).normalize(), new THREE.Vector3(0, 0, 1), rnd(0.03, 0.042)), petalTint(r() < 0.15 ? "#f4f2f8" : pl.color, r, wet));
        }
      });
      if (trail > 0) trailFront(Math.max(5, Math.round(hz * 7)), "narrow", (p, d) => {
        for (let k = 0; k < 3; k++) G.add(disc, mat, basis(p.clone().add(new THREE.Vector3(rnd(0, 0.05), rnd(-0.05, 0.05), rnd(-0.06, 0.06))), d.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(-0.3, 0.3), rnd(-0.3, 0.3))).normalize(), new THREE.Vector3(0, 0, 1), rnd(0.03, 0.04)), petalTint(pl.color, r, wet));
      }, 0.09);
      break;
    }
    case "ivy": { // dense stems of ivy leaves cascading
      mound(Math.round(area * 70) + 6, "ivy", [0.14, 0.2], [0.1, 0.35], 0.8, -0.3, 0.2);
      if (trail > 0) trailFront(Math.max(5, Math.round(hz * 6)), "ivy", () => {}, 0.17);
      break;
    }
    case "marigold": case "daisy": { // narrow leaves, pompom or daisy heads on stalks
      mound(Math.round(area * 140) + 8, "narrow", [0.15, 0.22], [0.3, 0.6], 0.95, -0.4, 0.4, 0.02);
      const nf = Math.round(area * 18) + 2, daisy = pl.kind === "daisy";
      const mat = petalDiscMat(daisy ? "#f2c020" : shade(pl.color, 0.7), { wet, eyeR: daisy ? 0.2 : 0.3, veins: 80 });
      for (let i = 0; i < nf; i++) {
        const b = pt(0.8), top = b.clone().add(new THREE.Vector3(rnd(-0.1, 0.1), height * rnd(0.7, 1.05) * (1 - 0.3 * droop), rnd(-0.1, 0.1)));
        stalk(G, b, top, 0.012, wet, 0.15, i);
        const d = droop ? new THREE.Vector3(0.5, -0.2, rnd(-0.3, 0.3)).normalize() : new THREE.Vector3(rnd(-0.2, 0.5), 1, rnd(-0.3, 0.3)).normalize();
        const s = rnd(0.07, 0.1) * (wet ? 0.8 : 1);
        if (daisy) G.add(flowerDisc(16, wet ? 1.2 : 0.15, 0.3, 3), mat, basis(top, d, new THREE.Vector3(1, 0, 0), s), petalTint(pl.color, r, wet));
        else for (let k = 0; k < 3; k++) G.add(flowerDisc(9, 0.5 + k * 0.6, 0.35, 3), mat, basis(top.clone().addScaledVector(d, k * s * 0.18), d, new THREE.Vector3(1, 0, 0), s * (1 - k * 0.22)), petalTint(pl.color, r, wet));
      }
      if (trail > 0) trailFront(Math.max(3, Math.round(hz * 2.5)), "ivy", () => {}, 0.15);
      break;
    }
    case "lavender": { // grey-green needles at the base, a fountain of thin stems each with a spike of tiny purple whorls
      const nl = Math.round(area * 120) + 10;
      for (let i = 0; i < nl; i++) {
        const b = pt(0.7), az = r() * 6.3, tilt = rnd(0.1, 0.7), p = b.clone().addScaledVector(dirOf(az, tilt), height * rnd(0.05, 0.2));
        leafAt(G, LM, leafGeo("narrow", 0.1, 0.2), p, dirOf(az, tilt), rnd(0.14, 0.2), col("#9aac8c").multiplyScalar(rnd(0.8, 1.05) * wetK(wet)));
      }
      const ns = Math.round(area * 70) + 8, spike = petalDiscMat("#ffffff", { wet, eyeR: 0.4, veins: 10 }), whorl = flowerDisc(6, 0.8, 0.5, 2);
      for (let i = 0; i < ns; i++) {
        const b = pt(0.6), az = r() * 6.3, tilt = rnd(0.05, 0.55) + droop * 0.5, L = height * rnd(0.75, 1.05);
        const tip = b.clone().addScaledVector(dirOf(az, tilt), L);
        G.add(taperTube([[b.x, b.y, b.z], [(b.x + tip.x) / 2, (b.y + tip.y) / 2 + 0.02, (b.z + tip.z) / 2], [tip.x, tip.y, tip.z]], () => 0.008, 4, 3), stemMat(wet), undefined, "#b8c4a8");
        const d = tip.clone().sub(b).normalize(), sl = rnd(0.16, 0.24);
        for (let k = 0; k < 7; k++) {
          const p = tip.clone().addScaledVector(d, -sl * (k / 7));
          G.add(whorl, spike, basis(p, d, new THREE.Vector3(1, 0, 0), 0.026 * (1 - k * 0.06)), petalTint(pl.color, r, wet).multiplyScalar(k % 2 ? 0.85 : 1));
        }
      }
      break;
    }
  }
};

// ================================================================ planting schemes (window boxes, baskets, pots)
/** colour schemes: a main plant, a trailing one, sometimes a third; bright, as in a cheerful old town in summer */
export const SCHEMES: Plant[][] = [
  [{ kind: "geranium", color: "#e0262a", color2: "#c81e30" }, { kind: "lobelia", color: "#3a4ad8" }],
  [{ kind: "petunia", color: "#d23c9a", color2: "#f4eef4" }, { kind: "ivy", color: "" }],
  [{ kind: "geranium", color: "#f05a8a" }, { kind: "petunia", color: "#f4f0f6" }],
  [{ kind: "marigold", color: "#f09a1a" }, { kind: "lobelia", color: "#5a3ad0" }],
  [{ kind: "geranium", color: "#f4f2ee" }, { kind: "ivy", color: "" }],
  [{ kind: "petunia", color: "#7a3ab8", color2: "#c86ad8" }, { kind: "lobelia", color: "#f4f2f8" }],
  [{ kind: "geranium", color: "#ff6a48" }, { kind: "ivy", color: "" }],
  [{ kind: "daisy", color: "#fbf8f0" }, { kind: "petunia", color: "#e8304a" }],
];

// ================================================================ window box
export type FlowerBoxParams = {
  /** inside length of the box (along z) */ length?: number;
  /** the planting scheme (index into SCHEMES) */ scheme?: number;
  /** the box: painted colour, or "wood" for natural timber, "terracotta" for a clay trough */ box?: string;
  /** rain: everything wet, drooping and dark */ wet?: boolean;
  /** iron brackets under it (default true) */ brackets?: boolean;
};
/** a window box: origin at the back of its bottom at the middle (the wall face it hangs on is x = 0), it reaches out to
 *  +x (0.7 deep), runs along z. Top of the box at y = 0.6. Anchors: top (middle of the soil). */
export const flowerBoxParts = (p: FlowerBoxParams, seed: number) => {
  const L = p.length ?? 2.8, wet = !!p.wet, k = new Kit(), G = new Gather(), r = rng(seed * 7 + 3);
  const D = 0.66, H = 0.56, bx = 0.06 + D / 2;
  const boxM = p.box === "wood" ? wood("#7a5636", { scale: 2.5, rough: wet ? 0.4 : 0.8, seed: 3 }) : p.box === "terracotta" ? paint(wet ? "#8a4228" : "#b8603e", wet ? 0.4 : 0.9) : paint(wet ? shade(p.box ?? "#2e5a46", 0.75) : p.box ?? "#2e5a46", wet ? 0.3 : 0.55);
  // the box: a tray with a top rim and a moulded foot, end boards, a front panel with a fielded edge
  k.box([D, H, L], boxM, { pos: [bx, H / 2, 0] }, 0.03);
  k.box([D + 0.1, 0.07, L + 0.1], boxM, { pos: [bx + 0.02, H - 0.02, 0] }, 0.02);
  k.box([D + 0.06, 0.06, L + 0.06], boxM, { pos: [bx + 0.01, 0.05, 0] }, 0.02);
  if (p.box !== "terracotta") k.box([0.03, H - 0.22, L - 0.3], boxM, { pos: [bx + D / 2 + 0.01, H / 2, 0] }, 0.01);
  k.box([D - 0.08, 0.04, L - 0.08], soilMat(wet), { pos: [bx, H - 0.06, 0] });
  if (p.brackets !== false) for (const sd of [-1, 1]) { // L brackets with a diagonal strut
    const z = sd * (L / 2 - 0.35), I = metal("#26262a", 0.5, 0.6);
    k.box([0.05, 0.5, 0.06], I, { pos: [0.02, -0.25, z] }); k.box([D * 0.8, 0.05, 0.06], I, { pos: [D * 0.4, -0.01, z] });
    k.tube([[0.04, -0.46, z], [0.25, -0.24, z], [D * 0.75, -0.03, z]], 0.022, I, undefined, 6, 4);
  }
  const sch = SCHEMES[(p.scheme ?? 0) % SCHEMES.length], top = new THREE.Vector3(bx, H - 0.05, 0);
  growPlant(G, sch[0], top.clone().add(new THREE.Vector3(-0.08, 0, 0)), D / 2 - 0.1, L / 2 - 0.15, 0.74, 0, seed * 13 + 1, wet);
  if (sch[1]) growPlant(G, sch[1], top.clone().add(new THREE.Vector3(0.06, 0, 0)), D / 2 - 0.12, L / 2 - 0.12, 0.3, 0.7 + r() * 0.5, seed * 13 + 2, wet);
  return { kit: k, plants: G, anchors: { top: [bx, H - 0.05, 0] as V3 } };
};
models.add("flowerBox", (p, seed) => {
  const b = flowerBoxParts(p as FlowerBoxParams, seed), g = b.kit.build("flowerBox");
  g.add(b.plants.build());
  return { object: g, anchors: b.anchors };
});

// ================================================================ hanging basket
export type BasketParams = { scheme?: number; wet?: boolean; /** the wall bracket (default true) */ bracket?: boolean };
/** a hanging basket on a wall bracket: origin at the bracket's foot on the wall (wall face x = 0), the bracket
 *  reaching 1.2 out along +x; the basket hangs 1.0 below the bracket arm. Total drop about 2.3 with the trailing plants. */
export const basketParts = (p: BasketParams, seed: number) => {
  const wet = !!p.wet, k = new Kit(), G = new Gather(), r = rng(seed * 5 + 1), I = metal("#22232a", 0.5, 0.6);
  const ax = 0.95, R = 0.55, by = -1.0; // basket centre x, radius, rim height below the arm
  if (p.bracket !== false) { // a backplate, a straight arm with a scroll under it, a hook
    k.box([0.06, 0.9, 0.2], I, { pos: [0.03, -0.25, 0] }, 0.01);
    k.box([1.2, 0.06, 0.06], I, { pos: [0.6, 0, 0] });
    const sc: V3[] = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * Math.PI * 1.6; sc.push([0.06 + t * 0.75 + Math.sin(a) * 0.12 * t, -0.6 + t * 0.55 + (1 - Math.cos(a)) * 0.05, 0]); }
    k.tube(sc, 0.022, I, undefined, 20, 4);
    k.add(new THREE.TorusGeometry(0.15, 0.022, 4, 12), I, { pos: [0.42, -0.36, 0], rot: [0, 0, 0] });
    k.add(new THREE.TorusGeometry(0.05, 0.015, 4, 10), I, { pos: [ax, -0.05, 0], rot: [90, 0, 0] });
  }
  // three chains to a ring at the rim
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5, ex = ax + Math.cos(a) * R * 0.95, ez = Math.sin(a) * R * 0.95;
    const n = 9;
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n, x = ax + (ex - ax) * t, y = -0.08 + (by - -0.08) * t, z = ez * t;
      k.add(new THREE.TorusGeometry(0.035, 0.009, 3, 8), I, { pos: [x, y, z], rot: [j % 2 ? 0 : 90, a / D2R, 0] });
    }
  }
  k.add(new THREE.TorusGeometry(R, 0.018, 4, 28), I, { pos: [ax, by, 0], rot: [90, 0, 0] });
  // the wire basket lined with moss: a half shell, ribs of wire over it
  const moss = once(`tp moss ${wet}`, () => {
    const c = noiseCanvas({ size: 128, seed: 71, dark: wet ? "#1e2a14" : "#3a4a22", light: wet ? "#4a5a2a" : "#8a9a4a", baseCells: 22, octaves: 4, contrast: 1.5, grain: 0.7 });
    return new THREE.MeshStandardMaterial({ map: toTexture(c, [3, 2]), roughness: wet ? 0.5 : 1 });
  });
  k.add(new THREE.SphereGeometry(R - 0.02, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), moss, { pos: [ax, by, 0], scale: [1, 0.85, 1] });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, pts: V3[] = [];
    for (let j = 0; j <= 8; j++) { const t = (j / 8) * Math.PI / 2; pts.push([ax + Math.cos(a) * Math.cos(t) * R, by - Math.sin(t) * R * 0.85, Math.sin(a) * Math.cos(t) * R]); }
    k.tube(pts, 0.01, I, undefined, 10, 3);
  }
  k.add(new THREE.CircleGeometry(R - 0.05, 20), soilMat(wet), { pos: [ax, by - 0.03, 0], rot: [-90, 0, 0] });
  const sch = SCHEMES[(p.scheme ?? 1) % SCHEMES.length], c = new THREE.Vector3(ax, by - 0.03, 0);
  growPlant(G, sch[0], c, R * 0.6, R * 0.6, 0.55, 0, seed * 3 + 7, wet);
  // trailing all round: grow the trailing plant into four quarters, each turned to face outward
  for (let q = 0; q < 4; q++) {
    const sub = new Gather(), m = new THREE.Matrix4().makeTranslation(ax, by - 0.03, 0).multiply(new THREE.Matrix4().makeRotationY(q * Math.PI / 2 + r() * 0.3));
    growPlant(sub, sch[1] ?? sch[0], new THREE.Vector3(0, 0, 0), R * 0.55, R * 0.6, 0.3, 0.9 + r() * 0.5, seed * 3 + 11 + q, wet);
    for (const [mat, g] of sub.geometries()) G.add(g, mat, m, "#ffffff");
  }
  return { kit: k, plants: G };
};
models.add("hangingBasket", (p, seed) => {
  const b = basketParts(p as BasketParams, seed), g = b.kit.build("hangingBasket");
  g.add(b.plants.build());
  return { object: g };
});

// ================================================================ plant pot
export type PotParams = { plant?: "geranium" | "lavender" | "grass" | "bay" | "marigold" | "petunia"; color?: string; size?: number; wet?: boolean };
/** a terracotta pot standing on the ground (origin at its foot) with a plant in it */
export const potParts = (p: PotParams, seed: number) => {
  const wet = !!p.wet, k = new Kit(), G = new Gather(), s = p.size ?? 1, r = rng(seed * 11 + 5);
  const clay = once(`tp clay ${wet}`, () => {
    const c = noiseCanvas({ size: 128, seed: 81, dark: wet ? "#6a2e1a" : "#9a4a2e", light: wet ? "#8a4228" : "#c8744a", baseCells: 8, octaves: 4, contrast: 1.1, grain: 0.4 });
    return new THREE.MeshStandardMaterial({ map: toTexture(c, [2, 1]), roughness: wet ? 0.45 : 0.92 });
  });
  const R = 0.55 * s, H = 0.95 * s;
  k.lathe([[0, 0], [R * 0.7, 0], [R * 0.72, 0.04 * s], [R * 0.95, H * 0.82], [R * 1.08, H * 0.84], [R * 1.1, H], [R * 0.98, H], [R * 0.96, H * 0.9], [0, H * 0.9]], clay, undefined, 28);
  const top = new THREE.Vector3(0, H * 0.9, 0);
  k.add(new THREE.CircleGeometry(R * 0.95, 20), soilMat(wet), { pos: [0, H * 0.9, 0], rot: [-90, 0, 0] });
  const plant = p.plant ?? "geranium";
  if (plant === "bay") { // a little standard: a straight stem and a clipped crown of many leaves (no ball)
    const LM = leafMat({ wet }), Hs = 1.6 * s;
    G.add(taperTube([[0, top.y, 0], [0.02, top.y + Hs * 0.5, 0], [0, top.y + Hs, 0]], () => 0.045 * s, 6, 6), stemMat(wet), undefined, "#8a6a4a");
    const cy = top.y + Hs + 0.45 * s, n = 480;
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, a = r() * 6.3, rr = Math.sqrt(1 - u * u), d = new THREE.Vector3(Math.cos(a) * rr, u * 0.9, Math.sin(a) * rr);
      const jag = 0.85 + 0.15 * Math.sin(a * 5 + u * 7) + (r() - 0.5) * 0.2;
      const p0 = new THREE.Vector3(0, cy, 0).addScaledVector(d, 0.5 * s * jag * (0.55 + 0.45 * Math.sqrt(r())));
      leafAt(G, LM, leafGeo("oval", -0.2, 0.3), p0, d.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5)).normalize(), (0.14 + r() * 0.06) * s, col("#2e5a26").multiplyScalar((0.75 + r() * 0.35) * wetK(wet) * (0.75 + 0.25 * (u + 1) / 2)), r() * 3);
    }
  } else if (plant === "grass") {
    const LM = leafMat({ wet });
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.3, b = new THREE.Vector3(Math.cos(a) * r() * R * 0.6, top.y, Math.sin(a) * r() * R * 0.6), tilt = 0.1 + r() * 0.6;
      G.add(blade({ len: 1, width: 0.04, cup: 0.4, curl: -(0.6 + r() * 1.2) * (wet ? 1.6 : 1), nu: 1, nv: 5 }), LM, basis(b, dirOf(a, tilt), new THREE.Vector3(0, 1, 0), (0.9 + r() * 0.7) * s), col(r() < 0.3 ? "#b8b070" : "#7a9a4a").multiplyScalar(wetK(wet)));
    }
  } else {
    const kind = plant as PlantKind, colr = p.color ?? (plant === "lavender" ? "#8a62c8" : plant === "marigold" ? "#f29a18" : plant === "petunia" ? "#d23c9a" : "#e0262a");
    growPlant(G, { kind, color: colr }, top, R * 0.85, R * 0.85, (plant === "lavender" ? 0.9 : 0.7) * s, 0, seed * 7 + 3, wet);
  }
  return { kit: k, plants: G };
};
models.add("plantPot", (p, seed) => {
  const b = potParts(p as PotParams, seed), g = b.kit.build("plantPot");
  g.add(b.plants.build());
  return { object: g };
});

// ================================================================ shop awning
export type AwningParams = { width?: number; /** projection from the wall */ depth?: number; colors?: [string, string]; wet?: boolean; /** sag of the canvas (default by wet) */ sag?: number };
/** a striped canvas awning: origin at the middle of its top edge on the wall (wall face x = 0), sloping down and out to
 *  +x, running along z; a scalloped valance hangs at the front edge; iron arms under it. */
export const awningParts = (p: AwningParams) => {
  const W = p.width ?? 5, Dp = p.depth ?? 2.4, wet = !!p.wet, drop = 1.0, sag = p.sag ?? (wet ? 0.22 : 0.05), k = new Kit();
  const [c1, c2] = p.colors ?? ["#2e7a4a", "#f2ece0"];
  const canvas = once(`tp awning ${c1} ${c2} ${wet}`, () => {
    const S = 256, { canvas: cv, ctx } = makeCanvas(S), n = 8;
    for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? c2 : c1; ctx.fillRect((i * S) / n, 0, S / n, S); }
    const nz = noiseCanvas({ size: S, seed: 91, dark: "#000000", light: "#ffffff", baseCells: 30, octaves: 3, contrast: 1, grain: 0.6 });
    ctx.globalAlpha = wet ? 0.25 : 0.1; ctx.globalCompositeOperation = "overlay"; ctx.drawImage(nz, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    if (wet) { ctx.fillStyle = "rgba(20,24,30,0.38)"; ctx.fillRect(0, 0, S, S); }
    const t = toTexture(cv);
    return new THREE.MeshStandardMaterial({ map: t, roughness: wet ? 0.35 : 0.85, side: THREE.DoubleSide });
  });
  const stripes = Math.max(4, Math.round(W / 0.45)); // stripe pairs per width: each stripe about 0.45 wide
  // the canvas: a gentle curve from the wall to the front bar, sagging between the arms
  const roof = surface(24, 10, (u, v) => {
    const z = (u - 0.5) * W, x = v * Dp, y = -v * drop - sag * Math.sin(v * Math.PI) * (0.6 + 0.4 * Math.abs(Math.sin(u * Math.PI * 3))) + 0.12 * Math.sin(v * Math.PI);
    return [x, y, z];
  });
  { const uv = roof.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * stripes / 8); }
  k.add(roof, canvas);
  // the valance: a scalloped strip hanging from the front bar
  const sc = Math.round(W / 0.45), vH = 0.42;
  const val = new THREE.Shape(); val.moveTo(-W / 2, 0); val.lineTo(W / 2, 0); val.lineTo(W / 2, -vH * 0.6);
  for (let i = sc - 1; i >= 0; i--) { const z0 = -W / 2 + (i + 1) * (W / sc), z1 = -W / 2 + i * (W / sc); val.quadraticCurveTo((z0 + z1) / 2, -vH * 1.25, z1, -vH * 0.6); }
  val.lineTo(-W / 2, 0);
  const vg = new THREE.ShapeGeometry(val, 6); { const uv = vg.getAttribute("uv"), ps = vg.getAttribute("position"); for (let i = 0; i < uv.count; i++) uv.setXY(i, (ps.getX(i) / W + 0.5) * stripes / 8, 0.5); }
  k.add(vg, canvas, { pos: [Dp + 0.02, -drop - (wet ? 0.04 : 0), 0], rot: [0, 90, wet ? -3 : 0] });
  const I = metal("#2a2a30", 0.5, 0.6);
  k.cyl(0.04, 0.04, W, I, { pos: [Dp, -drop, 0], rot: [90, 0, 0] }, 8);
  k.cyl(0.035, 0.035, W, I, { pos: [0.04, 0.02, 0], rot: [90, 0, 0] }, 8);
  for (const sd of [-1, 1]) {
    const z = sd * (W / 2 - 0.05);
    k.tube([[0.05, -drop - 0.9, z], [Dp * 0.5, -drop - 0.4, z], [Dp, -drop, z]], 0.03, I, undefined, 8, 4);
    k.box([0.05, 0.3, 0.12], I, { pos: [0.025, -drop - 0.9, z] });
  }
  return k;
};
models.add("awning", (p) => ({ object: awningParts(p as AwningParams).build("awning") }));

// ================================================================ wind (outdoor sets only)
/** the wind's clock and strength, shared by every wind-blown material. An outdoor set's effect sets them every frame
 *  (setWind(frame, amp)): amp ~0.35 for a summer breeze, ~1 for the wind that comes with the rain. Pure function of the frame. */
export const WIND = { uWindT: { value: 0 }, uWindAmp: { value: 0.35 } };
export const setWind = (frame: number, amp: number) => { WIND.uWindT.value = frame / 30; WIND.uWindAmp.value = amp; };
/** how a material's vertices move: tree (crown cards: the whole crown leans and sways with height, the leaves flutter),
 *  hedge (built in world space: a flutter of the leaves), tuft (grass and wildflowers: bend with height), box (window-box
 *  plants: the planting stirs, trailing stems swing), pot (pot plants above the rim), basket (hanging basket: everything
 *  under the bracket swings as a pendulum on the hook at (0.95, -0.05)) */
export type WindMode = "tree" | "hedge" | "tuft" | "box" | "pot" | "basket";
const WIND_FN = /* glsl */ `
uniform float uWindT; uniform float uWindAmp;
// gusts travel along the wind (+x+z); a slow lean that swells and eases, a quicker sway on top, a flutter of the leaves
vec3 windAt(vec3 p, float h, float bendK, float flutK) {
  float t = uWindT, a = uWindAmp;
  float front = dot(p.xz, vec2(0.8, 0.6));
  float gust = 0.5 + 0.3 * sin(t * 0.83 - front * 0.045) + 0.2 * sin(t * 0.31 - front * 0.017 + 1.7);
  float sway = 0.62 * sin(t * 1.55 - front * 0.11 + p.y * 0.05) + 0.38 * sin(t * 2.45 + p.x * 0.19 - p.z * 0.13);
  float bend = a * h * bendK * (0.35 * gust + 0.65 * sway * (0.5 + 0.5 * gust));
  vec3 off = vec3(0.8, 0.0, 0.6) * bend;
  off.y = -abs(bend) * 0.18 * min(h, 1.5);
  off += vec3(sin(t * 6.1 + p.y * 3.1 + p.x * 2.3), 0.35 * sin(t * 5.3 + p.z * 2.7), cos(t * 5.7 + p.z * 2.9 + p.x * 1.1)) * flutK * a * (0.4 + 0.6 * gust) * min(h, 1.0);
  return off;
}`;
const windHeight: Record<WindMode, string> = {
  tree: "clamp(transformed.y / 12.0, 0.0, 1.4)",
  hedge: "0.35",
  tuft: "max(transformed.y, 0.0)",
  box: "clamp((transformed.y - 0.45) * 0.7, 0.0, 0.35) + clamp((0.5 - transformed.y) * 0.8, 0.0, 1.0)",
  pot: "clamp((transformed.y - 0.8) * 0.45, 0.0, 1.0)",
  basket: "0.0",
};
const windK: Record<WindMode, [number, number]> = { tree: [0.6, 0.07], hedge: [0.05, 0.045], tuft: [0.2, 0.03], box: [0.08, 0.025], pot: [0.07, 0.025], basket: [0.0, 0.0] };
const wcache = new Map<string, THREE.Material>();
/** a copy of `m` that moves in the wind (see WindMode). Cached per material and mode. */
export const windy = <M extends THREE.Material>(m: M, mode: WindMode): M => {
  const key = `${m.uuid} ${mode}`;
  let n = wcache.get(key) as M | undefined;
  if (n) return n;
  n = m.clone() as M;
  const [bk, fk] = windK[mode];
  n.onBeforeCompile = (sh) => {
    sh.uniforms.uWindT = WIND.uWindT; sh.uniforms.uWindAmp = WIND.uWindAmp;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + WIND_FN);
    if (mode === "basket") {
      // a pendulum on the hook: swing out from the wall and along it, the period of a 1-stud chain, never quite still
      sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      {
        float ys = mix(-0.66, -0.1, clamp((transformed.x - 0.06) / 0.76, 0.0, 1.0));
        float w = (transformed.x > 0.1 && transformed.y < ys) || (transformed.x > 0.86 && transformed.y < -0.08) ? 1.0 : 0.0;
        vec3 ph = vec3(0.0);
        #ifdef USE_INSTANCING
          ph = instanceMatrix[3].xyz;
        #endif
        float t = uWindT, ph0 = dot(ph, vec3(0.37, 0.11, 0.23));
        float g = 0.6 + 0.4 * sin(t * 0.7 + ph0 * 0.3);
        float ax = uWindAmp * g * (0.05 * sin(t * 2.3 + ph0) + 0.02 * sin(t * 3.7 + ph0 * 1.7));
        float az = uWindAmp * g * (0.06 * sin(t * 2.05 + ph0 * 1.3 + 1.0) + 0.015 * sin(t * 4.1 + ph0));
        vec3 q = transformed - vec3(0.95, -0.05, 0.0);
        q = vec3(q.x * cos(az) - q.y * sin(az), q.x * sin(az) + q.y * cos(az), q.z);
        q = vec3(q.x, q.y * cos(ax) - q.z * sin(ax), q.y * sin(ax) + q.z * cos(ax));
        transformed = mix(transformed, q + vec3(0.95, -0.05, 0.0), w);
      }`);
    } else {
      sh.vertexShader = sh.vertexShader.replace("#include <project_vertex>", `
      float windH = ${windHeight[mode]};
      vec4 mvPosition = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 windW = modelMatrix * mvPosition;
      windW.xyz += windAt(windW.xyz, windH, ${bk.toFixed(4)}, ${fk.toFixed(4)});
      mvPosition = viewMatrix * windW;
      gl_Position = projectionMatrix * mvPosition;`);
    }
  };
  n.customProgramCacheKey = () => `wind ${mode}`;
  n.userData = { ...m.userData, wind: mode };
  wcache.set(key, n);
  return n;
};

// ================================================================ countryside: broadleaf trees, hedges, grass tufts, wildflowers
/** a spray of leaves on a twig, drawn on a transparent canvas: the card texture for tree canopies and hedges.
 *  White-ish greens: the cards' vertex colours give the real colour. */
const leafSprayTex = (kind: "broad" | "small", seed: number) => {
  const S = 256, { canvas, ctx } = makeCanvas(S), r = rng(seed);
  ctx.clearRect(0, 0, S, S);
  const leafShape = (x: number, y: number, a: number, l: number, w: number, tone: number) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const g = ctx.createLinearGradient(-w, 0, w, 0), c = Math.round(150 + tone * 105), c2 = Math.round(110 + tone * 90);
    g.addColorStop(0, `rgb(${c2},${c2 + 20},${c2 - 30})`); g.addColorStop(0.5, `rgb(${c},${Math.min(255, c + 25)},${c - 40})`); g.addColorStop(1, `rgb(${c2 - 10},${c2 + 10},${c2 - 40})`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(w, l * 0.35, 0, l); ctx.quadraticCurveTo(-w, l * 0.35, 0, 0); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,230,0.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(0, l * 0.9); ctx.stroke();
    ctx.restore();
  };
  // twigs from the bottom middle, leaves along them; a dense core so the card reads as a mass at a distance
  // a round cluster: twigs radiating from the middle, small leaves crowded along them (dense in the middle, ragged at the edge)
  const twigs = kind === "broad" ? 14 : 18, step = kind === "broad" ? 15 : 11;
  for (let t = 0; t < twigs; t++) {
    let x = S / 2 + (r() - 0.5) * 20, y = S / 2 + (r() - 0.5) * 20, a = (t / twigs) * Math.PI * 2 + r() * 0.4;
    ctx.strokeStyle = "rgba(70,55,40,0.9)"; ctx.lineWidth = 1.6;
    for (let i = 0; i < 8; i++) {
      const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
      x = nx; y = ny; a += (r() - 0.5) * 0.5;
      const d = Math.hypot(x - S / 2, y - S / 2);
      if (d > S * 0.44 - r() * 20) break;
      const n = kind === "broad" ? 3 : 4;
      for (let k = 0; k < n; k++) {
        const la = a + (k % 2 ? 1 : -1) * (0.5 + r() * 0.9), l = kind === "broad" ? 17 + r() * 10 : 9 + r() * 6;
        leafShape(x, y, la - Math.PI / 2, l, l * (kind === "broad" ? 0.45 : 0.36), r());
      }
    }
  }
  const t = toTexture(canvas); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
};
const leafCardMats = new Map<string, { mat: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial }>();
/** alpha-cut leaf cards (vertex coloured); `wet` = darker and glossy; `night` (with wet) = the gloss kept soft, so a
 *  low moon behind the trees does not frost every leaf */
export const leafCardMat = (kind: "broad" | "small", wet = false, night = false) => {
  const key = kind + wet + (wet && night ? "n" : "");
  let m = leafCardMats.get(key);
  if (!m) {
    const map = leafSprayTex(kind, kind === "broad" ? 31 : 37);
    const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: wet ? (night ? 0.84 : 0.56) : 0.72 });
    if (wet && night) mat.color.setScalar(0.55);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide });
    m = { mat, depth }; leafCardMats.set(key, m);
  }
  return m;
};
/** bark: grey-brown with vertical fissures and lichen flecks, for taperTube UVs (v along the trunk) */
export const barkMat = (color = "#6a5a4a", wet = false) => once(`tp bark ${color} ${wet}`, () => {
  const W = 128, H = 256, { canvas, ctx } = makeCanvas(W, H), r = rng(23), base = col(color);
  ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) { // fissures: dark wavy lines along the trunk, ridges lighter beside them
    const x0 = r() * W, w = 1.5 + r() * 3;
    for (const [c, dx, a] of [[css(base.clone().multiplyScalar(0.45)), 0, 0.7], [css(base.clone().multiplyScalar(1.25)), w + 1, 0.35]] as [string, number, number][]) {
      ctx.strokeStyle = c; ctx.globalAlpha = a; ctx.lineWidth = w; ctx.beginPath();
      for (let y = 0; y <= H; y += 8) { const x = x0 + dx + Math.sin(y * 0.04 + i) * 3; if (y) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(${150 + r() * 40},${170 + r() * 30},${120 + r() * 30},0.35)`; ctx.beginPath(); ctx.arc(r() * W, r() * H, 2 + r() * 5, 0, 7); ctx.fill(); }
  const m = new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: wet ? 0.5 : 0.92 });
  if (wet) m.color = col("#7a7470");
  return m;
});

/** canopy cards: quads at points, normals bent toward "away from the canopy centre" so the crown shades as one soft
 *  mass, vertex colours darker inside and underneath */
const cardGeometry = (cards: { p: THREE.Vector3; n: THREE.Vector3; size: number; roll: number; tint: THREE.Color }[], centre: THREE.Vector3, yLo: number, yHi: number, bend = 0.7) => {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], colr: number[] = [], idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  cards.forEach((c, i) => {
    const n = c.n.clone().normalize();
    let tx = new THREE.Vector3().crossVectors(Math.abs(n.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up, n).normalize();
    tx.applyAxisAngle(n, c.roll); const ty = new THREE.Vector3().crossVectors(n, tx).normalize();
    const h = c.size / 2;
    for (const [a, b, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      const q = c.p.clone().addScaledVector(tx, a * h).addScaledVector(ty, b * h);
      const radial = q.clone().sub(centre).normalize(), nn = n.clone().lerp(radial, bend).normalize();
      const k = THREE.MathUtils.clamp((q.y - yLo) / Math.max(0.1, yHi - yLo), 0, 1), out = THREE.MathUtils.clamp(q.clone().sub(centre).length() / Math.max(0.1, (yHi - yLo) * 0.6), 0, 1);
      const ao = 0.42 + 0.38 * k + 0.25 * out;
      pos.push(q.x, q.y, q.z); nrm.push(nn.x, nn.y, nn.z); uv.push(u, v); colr.push(c.tint.r * ao, c.tint.g * ao, c.tint.b * ao);
    }
    const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
};
const randUnit = (r: () => number) => { const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); return new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s); };

export type TreeParams = {
  /** overall height (default 14) */ height?: number;
  /** "oak": broad, spreading, low crown; "ash": taller, lighter, more open; "thorn": a small bushy hawthorn (default oak) */ kind?: "oak" | "ash" | "thorn";
  /** "far": a cheap version for wooded slopes */ lod?: "near" | "far";
  wet?: boolean;
  /** with wet: night rain (the leaves' gloss kept soft) */ night?: boolean;
  /** leaf colour (default by kind) */ green?: string;
};
/** a broadleaf tree: a flared, leaning trunk dividing into limbs and twigs, and a crown of leafy sprays in clumps at
 *  the ends of the branches (alpha-cut cards with their normals rounded over the crown, darker inside). Origin: the
 *  ground at the trunk's foot. Anchor "crown": the middle of the crown. */
export const broadleafModel = (p: TreeParams, seed: number): Built => {
  const r = rng(seed * 17 + 5), kind = p.kind ?? "oak", H = p.height ?? (kind === "thorn" ? 6 : 14), far = p.lod === "far", wet = !!p.wet;
  const G = new Gather(), BK = barkMat(kind === "ash" ? "#7a7468" : kind === "thorn" ? "#5a4a3e" : "#665646", wet);
  const trunkH = H * (kind === "oak" ? 0.32 : kind === "ash" ? 0.42 : 0.28), R0 = H * (kind === "thorn" ? 0.03 : 0.034);
  const lean = new THREE.Vector3((r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12).normalize();
  const tp: V3[] = []; for (let i = 0; i <= 6; i++) { const t = i / 6, q = lean.clone().multiplyScalar(trunkH * t); tp.push([q.x + Math.sin(t * 5 + seed) * 0.15 * t, q.y, q.z + Math.cos(t * 4 + seed) * 0.15 * t]); }
  const top = v3(tp[6]);
  const addTube = (pts: V3[], rf: (t: number) => number, seg: number, rad: number) => { if (!far || rad > 4) G.add(taperTube(pts, rf, seg, rad, 2), BK, undefined, "#ffffff"); else G.add(taperTube(pts, rf, Math.max(3, seg >> 1), 4, 2), BK, undefined, "#ffffff"); };
  addTube(tp, (t) => R0 * (1.25 - 0.35 * t + 0.9 * Math.pow(Math.max(0, 1 - t * 9), 2)), 14, 10);
  // limbs from the top of the trunk, their twigs; the crown's clumps at their ends
  const clumps: { c: THREE.Vector3; rad: number }[] = [];
  const nL = far ? 4 : kind === "thorn" ? 6 : kind === "ash" ? 5 : 6, crownR = H * (kind === "oak" ? 0.36 : kind === "ash" ? 0.28 : 0.42);
  for (let i = 0; i < nL; i++) {
    const az = i * 2.39996 + r() * 0.5, tilt = (kind === "ash" ? 0.45 : 0.75) + r() * 0.35;
    const start = v3(tp[4 + Math.floor(r() * 3)]);
    const dir = new THREE.Vector3(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt));
    const L = (H - trunkH) * (kind === "ash" ? 0.62 : 0.55) * (0.8 + r() * 0.35);
    const mid = start.clone().addScaledVector(dir, L * 0.5).add(new THREE.Vector3(0, L * 0.08, 0)), end = start.clone().addScaledVector(dir, L).add(new THREE.Vector3(0, L * (kind === "oak" ? 0.05 : 0.2), 0));
    addTube([start.toArray() as V3, mid.toArray() as V3, end.toArray() as V3], (t) => R0 * 0.62 * (1 - 0.75 * t), 8, 6);
    clumps.push({ c: end, rad: crownR * (0.45 + r() * 0.15) });
    clumps.push({ c: mid.clone().add(new THREE.Vector3(0, crownR * 0.2, 0)), rad: crownR * 0.38 });
    for (let j = 0; j < (far ? 1 : 3); j++) {
      const t = 0.45 + j * 0.2 + r() * 0.1, s0 = start.clone().lerp(end, t), sd = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (j % 2 ? 1 : -1) * (0.6 + r() * 0.5)).add(new THREE.Vector3(0, 0.35, 0)).normalize();
      const e = s0.clone().addScaledVector(sd, L * (0.35 + r() * 0.2));
      addTube([s0.toArray() as V3, e.toArray() as V3], (tt) => R0 * 0.3 * (1 - 0.7 * tt), 4, 5);
      clumps.push({ c: e, rad: crownR * (0.32 + r() * 0.12) });
    }
  }
  clumps.push({ c: top.clone().add(new THREE.Vector3(0, (H - trunkH) * 0.55, 0)), rad: crownR * 0.55 }); // the crown's heart over the trunk
  // cards over each clump: on its upper and outer surface mostly
  const cards: { p: THREE.Vector3; n: THREE.Vector3; size: number; roll: number; tint: THREE.Color }[] = [];
  const base = col(p.green ?? (kind === "ash" ? "#7aa048" : kind === "thorn" ? "#5e8a3a" : "#5a8838")).multiplyScalar(wet ? 0.6 : 1);
  let yLo = Infinity, yHi = -Infinity; const cen = new THREE.Vector3();
  for (const c of clumps) { yLo = Math.min(yLo, c.c.y - c.rad); yHi = Math.max(yHi, c.c.y + c.rad); cen.add(c.c); }
  cen.divideScalar(clumps.length);
  for (const c of clumps) {
    const n = Math.round((far ? 12 : 40) * (c.rad / (crownR * 0.5)));
    for (let i = 0; i < n; i++) {
      const d = randUnit(r); d.y = d.y * 0.8 + 0.25; d.normalize();
      const q = c.c.clone().addScaledVector(d, c.rad * (0.35 + 0.65 * Math.sqrt(r())));
      const tint = base.clone().multiplyScalar(0.85 + r() * 0.3); tint.offsetHSL((r() - 0.5) * 0.03, 0, 0);
      cards.push({ p: q, n: d.clone().add(new THREE.Vector3((r() - 0.5) * 0.8, (r() - 0.5) * 0.8, (r() - 0.5) * 0.8)), size: c.rad * (far ? 1.1 : 0.78) * (0.8 + r() * 0.4), roll: r() * 6.3, tint });
    }
  }
  const grp = G.build("tree", true);
  const { mat, depth } = leafCardMat(kind === "thorn" ? "small" : "broad", wet, !!p.night);
  const crown = new THREE.Mesh(cardGeometry(cards, cen, yLo, yHi), mat); crown.customDepthMaterial = depth; crown.castShadow = true; crown.receiveShadow = true; crown.name = "crown";
  grp.add(crown);
  return { object: grp, anchors: { crown: [cen.x, cen.y, cen.z] } };
};
models.add("broadleafTree", (p, seed) => broadleafModel(p as TreeParams, seed));

export type HedgeParams = { /** [x, z] points along the hedge (local) */ path?: [number, number][]; height?: number; width?: number; wet?: boolean; green?: string; far?: boolean };
/** a hedgerow along a path of [x, z] points, standing on y = ground(x, z): a lumpy body clipped flat-ish on top with
 *  leaf sprays standing out all over it (so its outline is leafy, not a smooth blob). */
export const hedgeGeometry = (pts: [number, number][], ground: (x: number, z: number) => number, o: { height?: number; width?: number; wet?: boolean; night?: boolean; green?: string; seed?: number; far?: boolean } = {}) => {
  const Hh = o.height ?? 2.4, Wd = o.width ?? 1.8, r = rng(o.seed ?? 3), wet = !!o.wet;
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal"), Lc = curve.getLength();
  const nv = Math.max(2, Math.round(Lc / 0.6)), prof: [number, number][] = [[-0.5, 0], [-0.55, 0.35], [-0.52, 0.75], [-0.38, 0.95], [0, 1.02], [0.38, 0.95], [0.52, 0.75], [0.55, 0.35], [0.5, 0]];
  const nz = (x: number, y: number, z: number) => Math.sin(x * 1.7 + z * 0.9) * Math.sin(y * 2.3 + x * 0.6) * 0.5 + Math.sin(z * 2.9 - y * 1.1) * 0.3 + Math.sin(x * 4.1 + z * 3.7 + y * 2.9) * 0.2;
  const body = surface(prof.length - 1, nv, (u, v) => {
    const q = curve.getPointAt(v), t = curve.getTangentAt(v), side = new THREE.Vector3(-t.z, 0, t.x).normalize();
    const f = u * (prof.length - 1), i = Math.min(prof.length - 2, Math.floor(f)), k = f - i;
    const a = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * k, b = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * k;
    const end = Math.min(1, v * Lc / 0.9, (1 - v) * Lc / 0.9), ew = 0.4 + 0.6 * Math.sqrt(Math.max(0, end));
    const x = q.x + side.x * a * Wd * ew, z = q.z + side.z * a * Wd * ew, y0 = ground(q.x, q.z);
    const lump = 1 + 0.12 * nz(x, b * Hh, z);
    return [q.x + side.x * a * Wd * ew * lump, y0 - 0.2 + b * Hh * (0.7 + 0.3 * ew) * (0.94 + 0.06 * nz(z, x, b)), q.z + side.z * a * Wd * ew * lump];
  }, { flip: false });
  const hedgeBody = once(`tp hedge body ${wet}`, () => {
    const c = noiseCanvas({ size: 256, seed: 51, dark: wet ? "#0e1a0c" : "#1e3214", light: wet ? "#2e4a22" : "#4e7a30", baseCells: 32, octaves: 4, contrast: 1.6, grain: 0.8 });
    return new THREE.MeshStandardMaterial({ map: toTexture(c, [6, 3]), roughness: wet ? 0.45 : 0.95 });
  });
  const cards: { p: THREE.Vector3; n: THREE.Vector3; size: number; roll: number; tint: THREE.Color }[] = [];
  const base = col(o.green ?? "#4e7a30").multiplyScalar(wet ? 0.62 : 1);
  const nCards = Math.round(Lc * Hh * (o.far ? 8 : 34));
  const bp = body.getAttribute("position"), bn = body.getAttribute("normal");
  for (let i = 0; i < nCards; i++) {
    const k = Math.floor(r() * bp.count), p = new THREE.Vector3().fromBufferAttribute(bp, k), n = new THREE.Vector3().fromBufferAttribute(bn, k);
    if (n.y < -0.3) continue;
    const tint = base.clone().multiplyScalar(0.8 + r() * 0.35);
    cards.push({ p: p.addScaledVector(n, 0.1 + r() * 0.15), n: n.clone().add(randUnit(r).multiplyScalar(0.6)), size: (o.far ? 1.1 : 0.6) * (0.8 + r() * 0.5), roll: r() * 6.3, tint });
  }
  let yLo = Infinity, yHi = -Infinity; for (const c of cards) { yLo = Math.min(yLo, c.p.y); yHi = Math.max(yHi, c.p.y); }
  // normals: bend toward the body's own normal (cards keep their n) rather than one centre: use each card's own point
  const cardGeo = cardGeometry(cards.map((c) => c), new THREE.Vector3(0, -1e4, 0), yLo - 0.3, yHi + 0.2, 0);
  return { body, bodyMat: hedgeBody, cards: cardGeo, cardMat: leafCardMat("small", wet, !!o.night) };
};
models.add("hedge", (p) => {
  const q = p as HedgeParams, h = hedgeGeometry(q.path ?? [[-4, 0], [0, 0.4], [4, 0]], () => 0, { height: q.height, width: q.width, wet: q.wet, green: q.green, far: q.far });
  const grp = new THREE.Group(), b = new THREE.Mesh(h.body, h.bodyMat), c = new THREE.Mesh(h.cards, h.cardMat.mat);
  b.castShadow = true; b.receiveShadow = true; c.castShadow = true; c.receiveShadow = true; c.customDepthMaterial = h.cardMat.depth;
  grp.add(b, c);
  return { object: grp };
});

/** a grass tuft: seven to nine arching blades from a point, about 1 tall (scale it), vertex colours dark at the base */
export const tuftGeometry = (seed: number, blades = 8) => onceGeo(`tuft ${seed} ${blades}`, () => {
  const r = rng(seed), pos: number[] = [], colr: number[] = [], idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + r() * 0.6, lean = 0.25 + r() * 0.45, len = 0.65 + r() * 0.4, w = 0.035 + r() * 0.02, o = pos.length / 3;
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, x0 = dx * r() * 0.08, z0 = dz * r() * 0.08;
    for (let j = 0; j <= 3; j++) {
      const t = j / 3, ww = w * (1 - t * 0.92), h = len * (t - 0.35 * lean * t * t), out = len * lean * t * t;
      for (const s of [-1, 1]) { pos.push(x0 + dx * out + sx * ww * s, h, z0 + dz * out + sz * ww * s); const c = 0.45 + 0.6 * t; colr.push(c, c, c); }
    }
    for (let j = 0; j < 3; j++) { const q = o + j * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  // blades are lit like the ground they grow from: normals mostly up
  const n = g.getAttribute("normal"); for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i) * 0.35, 1, n.getZ(i) * 0.35).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
});

/** wildflowers, each a whole small plant (stalk and head) about 0.3 to 1.3 tall, vertex coloured, for instancing */
export type WildKind = "daisy" | "buttercup" | "clover" | "campion" | "poppy" | "harebell" | "parsley";
export const wildflowerGeometry = (kind: WildKind, seed: number) => onceGeo(`wild ${kind} ${seed}`, () => {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [];
  const colourize = (g: THREE.BufferGeometry, f: (p: THREE.Vector3) => THREE.Color) => {
    const gg = g.index ? g.toNonIndexed() : g.clone(), ps = gg.getAttribute("position"), c = new Float32Array(ps.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < ps.count; i++) { const cc = f(v.fromBufferAttribute(ps, i)); c.set([cc.r, cc.g, cc.b], i * 3); }
    gg.setAttribute("color", new THREE.BufferAttribute(c, 3));
    for (const n of Object.keys(gg.attributes)) if (!["position", "normal", "color"].includes(n)) gg.deleteAttribute(n);
    if (!gg.getAttribute("normal")) gg.computeVertexNormals();
    parts.push(gg);
  };
  const STEM = col("#4a7a30"), stemTo = (top: THREE.Vector3, rad = 0.012) => {
    const m = new THREE.Vector3(top.x * 0.4 + (r() - 0.5) * 0.05, top.y * 0.5, top.z * 0.4 + (r() - 0.5) * 0.05);
    colourize(taperTube([[0, 0, 0], [m.x, m.y, m.z], [top.x, top.y, top.z]], () => rad, 4, 3), () => STEM);
  };
  const head = (g: THREE.BufferGeometry, m: THREE.Matrix4, f: (p: THREE.Vector3) => THREE.Color) => { const gg = g.clone(); gg.applyMatrix4(m); colourize(gg, f); };
  const leafG = (n: number, len: number, c = "#4e8034") => { for (let i = 0; i < n; i++) { const a = r() * 6.3; head(leafGeo("narrow", -0.8, 0.3), basis([0, 0.02, 0], dirOf(a, 0.9 + r() * 0.4), new THREE.Vector3(0, 1, 0), len * (0.7 + r() * 0.5)), () => col(c)); } };
  switch (kind) {
    case "daisy": {
      const top = new THREE.Vector3((r() - 0.5) * 0.06, 0.22 + r() * 0.12, (r() - 0.5) * 0.06); stemTo(top, 0.008); leafG(2, 0.14);
      head(flowerDisc(13, 0.15, 0.3, 1), basis(top, new THREE.Vector3(0.1, 1, 0.1), new THREE.Vector3(1, 0, 0), 0.065), (p) => p.clone().sub(top).length() < 0.022 ? col("#f2c41c") : col("#fbfaf4"));
      break;
    }
    case "buttercup": {
      const top = new THREE.Vector3((r() - 0.5) * 0.1, 0.38 + r() * 0.15, (r() - 0.5) * 0.1); stemTo(top, 0.01); leafG(3, 0.16, "#3e7428");
      head(flowerDisc(5, 1.0, 0.2, 2), basis(top, new THREE.Vector3(0.2, 1, 0), new THREE.Vector3(1, 0, 0), 0.06), (p) => p.clone().sub(top).length() < 0.012 ? col("#d8a010") : col("#ffd81e"));
      break;
    }
    case "clover": {
      leafG(3, 0.12, "#3e7a2e");
      const top = new THREE.Vector3(0, 0.14 + r() * 0.06, 0); stemTo(top, 0.008);
      for (let i = 0; i < 8; i++) { const d = randUnit(r); d.y = Math.abs(d.y) * 0.6 + 0.2; head(sphereGeo(4), new THREE.Matrix4().compose(top.clone().addScaledVector(d.normalize(), 0.03), new THREE.Quaternion(), new THREE.Vector3(0.026, 0.034, 0.026)), () => col(i % 3 ? "#e8a8c8" : "#f4e4ec")); }
      break;
    }
    case "campion": {
      for (let k = 0; k < 2; k++) {
        const top = new THREE.Vector3((r() - 0.5) * 0.2, 0.5 + r() * 0.25, (r() - 0.5) * 0.2); stemTo(top, 0.01);
        head(flowerDisc(5, 0.2, 0.55, 2), basis(top, new THREE.Vector3((r() - 0.5), 1, (r() - 0.5)), new THREE.Vector3(1, 0, 0), 0.06), (p) => p.clone().sub(top).length() < 0.01 ? col("#f4d8e4") : col("#e0407a"));
      }
      leafG(4, 0.2);
      break;
    }
    case "poppy": {
      const top = new THREE.Vector3((r() - 0.5) * 0.15, 0.55 + r() * 0.25, (r() - 0.5) * 0.15); stemTo(top, 0.01); leafG(3, 0.2, "#5a8a40");
      head(flowerDisc(4, 1.3, 0.25, 3), basis(top, new THREE.Vector3(0.15, 1, 0.1), new THREE.Vector3(1, 0, 0), 0.1), (p) => p.clone().sub(top).length() < 0.022 ? col("#1a1418") : col("#e02a1a"));
      break;
    }
    case "harebell": {
      for (let k = 0; k < 2; k++) {
        const top = new THREE.Vector3((r() - 0.5) * 0.2, 0.42 + r() * 0.18, (r() - 0.5) * 0.2); stemTo(top, 0.006);
        const g = new THREE.LatheGeometry([[0.0, 0], [0.35, 0.1], [0.55, 0.55], [0.8, 0.95], [0.95, 1.0]].map(([a, b]) => new THREE.Vector2(a, b)), 7); g.scale(0.035, 0.05, 0.035); g.rotateX(Math.PI); // hanging bell
        head(g, new THREE.Matrix4().makeTranslation(top.x, top.y, top.z).multiply(new THREE.Matrix4().makeRotationZ(0.5)), () => col("#7a8ae0"));
      }
      leafG(3, 0.1);
      break;
    }
    case "parsley": { // cow parsley: a tall stalk, an umbel of umbellets of tiny white florets
      const top = new THREE.Vector3((r() - 0.5) * 0.15, 1.0 + r() * 0.35, (r() - 0.5) * 0.15); stemTo(top, 0.016);
      for (let i = 0; i < 4; i++) { const a = r() * 6.3; head(blade({ len: 0.4, width: 0.3, shape: (v) => Math.pow(Math.sin(Math.PI * v), 0.7) * (0.6 + 0.4 * Math.abs(Math.sin(v * 18))), cup: 0.2, curl: -0.6, nu: 2, nv: 6 }), basis([0, 0.05 + i * 0.12, 0], dirOf(a, 1.0), new THREE.Vector3(0, 1, 0), 1), () => col("#4a7a2e")); }
      for (let u = 0; u < 9; u++) {
        const d = dirOf(u * 2.4, 0.35 + r() * 0.5), e = top.clone().addScaledVector(d, 0.13);
        colourize(taperTube([[top.x, top.y, top.z], [e.x, e.y, e.z]], () => 0.005, 2, 3), () => STEM);
        head(sphereGeo(5), new THREE.Matrix4().compose(e.clone().add(new THREE.Vector3(0, 0.01, 0)), new THREE.Quaternion(), new THREE.Vector3(0.045, 0.022, 0.045)), () => col("#f6f4ea"));
      }
      break;
    }
  }
  const g = mergeGeometries(parts, false)!; g.computeBoundingSphere();
  return g;
});
export const wildflowerMat = (wet = false, night = false) => once(`tp wild ${wet} ${wet && night}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: wet ? (night ? 0.82 : 0.55) : 0.65, color: new THREE.Color().setScalar(wet && night ? 0.65 : 1) }));

// ================================================================ small props (sized for 5-stud avatars: a hand is about 1 x 1)
const ceramic = (c: string) => once(`tp ceramic ${c}`, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.12 }));
/** a soft studio surround for small shiny things: a bright sky/ceiling, two window-like panels, a light horizon, a darker
 *  floor. Without it, metal (no environment in most sets) renders nearly black. */
let PROP_ENV: THREE.Texture | null = null;
export const propEnv = () => {
  if (PROP_ENV) return PROP_ENV;
  const { canvas, ctx } = makeCanvas(256, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#ffffff"); g.addColorStop(0.3, "#dfe6ee"); g.addColorStop(0.48, "#b8bec6"); g.addColorStop(0.52, "#6a6660"); g.addColorStop(0.7, "#4a4640"); g.addColorStop(1, "#2a2826");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
  for (const [x, w] of [[30, 34], [150, 22], [200, 40]]) { ctx.fillStyle = "#ffffff"; ctx.fillRect(x, 22, w, 30); }
  ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillRect(0, 60, 256, 3);
  const t = new THREE.CanvasTexture(canvas); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return (PROP_ENV = t);
};
/** polished metal that keeps its sheen in any set: moderate metalness, the prop surround reflected */
export const shinyMetal = (color: string, rough = 0.18, metalness = 0.7, env = 1) => once(`tp shiny ${color} ${rough} ${metalness} ${env}`, () =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness, envMap: propEnv(), envMapIntensity: env }));
const chrome = () => shinyMetal("#e4e7ec", 0.12, 0.72, 1.1);
const steel = () => shinyMetal("#d2d6dc", 0.2, 0.68, 1.0);
/** clear glass for tumblers and car windows: thin, nearly colourless, bright at grazing angles */
const clearGlass = (tint = "#eef6f8", opacity = 0.22) => once(`tp clear ${tint} ${opacity}`, () => {
  const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.04, metalness: 0, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.5, specularIntensity: 1 });
  return m;
});
const latex = (c: string) => once(`tp latex ${c}`, () => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color("#ffffff"), sheenRoughness: 0.5 }));

// ---------------------------------------------------------------- pencils
export type PencilParams = { color?: string; length?: number; eraser?: boolean; sharpened?: boolean };
/** a hexagonal pencil along +x from the origin (its back end) to the graphite tip; radius 0.04 */
const pencilInto = (k: Kit, m: THREE.Matrix4, p: PencilParams) => {
  const L = p.length ?? 1.25, R = 0.042, tip = 0.15, back = p.eraser !== false ? 0.12 : 0;
  const PAINT = paint(p.color ?? "#e8b020", 0.45), WOOD = paint("#e2c08e", 0.8), LEAD = paint("#2a2a2e", 0.5);
  const at = (x: number, xf: Xf = {}) => m.clone().multiply(matrixOf({ ...xf, pos: [x, 0, 0] })).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
  k.add(new THREE.CylinderGeometry(R, R, L - tip - back, 6), PAINT, at(back + (L - tip - back) / 2));
  k.add(new THREE.CylinderGeometry(0.012, R * 0.98, tip * 0.82, 6), WOOD, at(L - tip + tip * 0.41));
  k.add(new THREE.CylinderGeometry(0.0, 0.013, tip * 0.18, 6), LEAD, at(L - tip * 0.09));
  if (back) {
    k.add(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.07, 10), shinyMetal("#c8b070", 0.3, 0.65), at(back - 0.035));
    k.add(new THREE.CylinderGeometry(R * 0.96, R * 0.96, 0.06, 10), paint("#e88a9a", 0.8), at(0.03));
  }
};
models.add("pencil", (p) => { const k = new Kit(); pencilInto(k, new THREE.Matrix4(), p as PencilParams); return { object: k.build("pencil") }; });

/** a (bevelled) box placed by a matrix */
const boxM = (k: Kit, size: V3, mat: THREE.Material, m: THREE.Matrix4, bevel = 0) => k.add(bevel > 0 ? new THREE.ExtrudeGeometry(roundRect(size[0] - 2 * bevel, size[1] - 2 * bevel, bevel * 0.5), { depth: size[2] - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 }).translate(0, 0, -(size[2] - 2 * bevel) / 2) : new THREE.BoxGeometry(...size), mat, m);
// ---------------------------------------------------------------- pencil case
export type PencilCaseParams = {
  /** the fabric (default a denim blue) and the lining */ color?: string; lining?: string;
  /** how far the lid is open, 0..1 (default 1: laid right back) */ open?: number;
  /** pencils lying in the base too (default false: the base is left empty, a bed for Pip) */ fill?: boolean;
  /** pencil colours held in the lid's elastic loops */ pencils?: string[];
};
/** an open zip pencil case: a soft fabric box with rounded corners (outside 1.62 x 0.56 x 0.5; inside 1.5 x 0.44 x 0.45),
 *  zip teeth all round both rims, the slider and its pull tab at a front corner, the lid hinged along the back and laid
 *  open, pencils in elastic loops and an eraser and a sharpener in a mesh pocket inside the lid. The long side runs along x;
 *  the front faces +z. Origin: the middle of its foot. Anchors: bed (the middle of the inside floor, where Pip lies),
 *  lid (the middle of the open lid's inside), zip (the pull tab). */
export const pencilCaseModel = (p: PencilCaseParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed + 3), L = 1.62, W = 0.56, H = 0.5, T = 0.055, LH = 0.17, rad = 0.17;
  const FAB = cloth(p.color ?? "#3a5a8a", { scale: 0.6, seed: 4 }), LIN = cloth(p.lining ?? "#d8dce4", { scale: 0.5, seed: 5 }), TAPE = paint("#22242a", 0.85), TEETH = shinyMetal("#c8ccd2", 0.28, 0.65);
  const ring = (w: number, d: number, rr: number, t: number) => { const s = roundRect(w, d, rr); s.holes.push(roundRect(w - 2 * t, d - 2 * t, Math.max(0.02, rr - t)) as unknown as THREE.Path); return s; };
  // the base: walls and floor (the shape is drawn in x-y, extruded along +z, then laid down so z -> y)
  const lay = (y: number): Xf => ({ pos: [0, y, 0], rot: [-90, 0, 0] });
  k.extrude(ring(L, W, rad, T), H - 0.06, FAB, lay(0.03), 0.03, 10);
  k.extrude(roundRect(L, W, rad), 0.05, FAB, lay(0.0), 0.025, 10);
  k.extrude(roundRect(L - 2 * T, W - 2 * T, rad - T), 0.02, LIN, lay(0.065), 0, 10);
  k.extrude(ring(L - 2 * T + 0.002, W - 2 * T + 0.002, rad - T, 0.012), H - 0.12, LIN, lay(0.07), 0, 10);
  // the zip round a rim: tape and teeth following the rounded-rectangle outline at height y, in a frame m
  const outline = (inset: number) => roundRect(L - inset * 2, W - inset * 2, rad - inset).getSpacedPoints(160);
  const zipRim = (m: THREE.Matrix4, y: number, flip: boolean) => {
    const pts = outline(0.02);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], ang = Math.atan2(b.y - a.y, b.x - a.x), cx = (a.x + b.x) / 2, cz = -(a.y + b.y) / 2;
      boxM(k, [Math.hypot(b.x - a.x, b.y - a.y) + 0.004, 0.012, 0.05], TAPE, m.clone().multiply(matrixOf({ pos: [cx, y, cz], rot: [0, ang / D2R, 0] })));
      if (i % 1 === 0) boxM(k, [0.018, 0.022, 0.034], TEETH, m.clone().multiply(matrixOf({ pos: [cx, y + (flip ? -0.012 : 0.012), cz], rot: [0, ang / D2R, 0] })));
    }
  };
  zipRim(new THREE.Matrix4(), H, false);
  // the slider and pull tab at the front right corner
  const zx = L / 2 - 0.3, zz = W / 2 - 0.01;
  k.box([0.09, 0.05, 0.07], TEETH, { pos: [zx, H + 0.01, zz] }, 0.01);
  k.box([0.04, 0.16, 0.012], shinyMetal("#b8bcc2", 0.25, 0.65), { pos: [zx + 0.02, H - 0.08, zz + 0.05], rot: [10, 0, 6] }, 0.006);
  k.add(new THREE.TorusGeometry(0.022, 0.006, 4, 10), TEETH, { pos: [zx + 0.02, H - 0.16, zz + 0.055] });
  // the lid: a shallow tray hinged along the back top edge, opened back by `open`
  const ang = (p.open ?? 1) * 112 * D2R, lid = new THREE.Matrix4().makeTranslation(0, H, -W / 2).multiply(new THREE.Matrix4().makeRotationX(-ang)).multiply(new THREE.Matrix4().makeTranslation(0, 0, W / 2));
  const lidXf = (x: Xf) => lid.clone().multiply(matrixOf(x));
  k.add(new THREE.ExtrudeGeometry(ring(L, W, rad, T), { depth: LH - 0.05, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 10 }), FAB, lidXf({ pos: [0, 0.03, 0], rot: [-90, 0, 0] }));
  k.add(new THREE.ExtrudeGeometry(roundRect(L, W, rad), { depth: 0.04, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 10 }), FAB, lidXf({ pos: [0, LH - 0.03, 0], rot: [-90, 0, 0] }));
  k.add(new THREE.ExtrudeGeometry(roundRect(L - 2 * T, W - 2 * T, rad - T), { depth: 0.01, bevelEnabled: false, curveSegments: 10 }), LIN, lidXf({ pos: [0, LH - 0.045, 0], rot: [-90, 0, 0] }));
  zipRim(lid, 0, true);
  // inside the lid (its inside faces down when closed, up when laid open): pencils under an elastic band, a mesh pocket
  const cols = p.pencils ?? ["#d83a2a", "#2a6ad8", "#2aa04a", "#f0c020"];
  cols.forEach((c, i) => {
    const z = -W / 2 + 0.11 + i * 0.085;
    pencilInto(k, lid.clone().multiply(new THREE.Matrix4().makeTranslation(-0.58, LH - 0.1, z)).multiply(new THREE.Matrix4().makeRotationX(Math.PI)), { color: c, length: 1.1 + (i % 2) * 0.06, eraser: i % 2 === 0 });
  });
  const EL = paint("#1e1e24", 0.9);
  for (const x of [-0.3, 0.25]) boxM(k, [0.07, 0.012, 0.4], EL, lidXf({ pos: [x, LH - 0.155, -0.01] }));
  // the mesh pocket at the far end of the lid, with an eraser and a sharpener showing through
  const NET = once("tp net", () => { const { canvas, ctx } = makeCanvas(64); ctx.clearRect(0, 0, 64, 64); ctx.strokeStyle = "#202228"; ctx.lineWidth = 2; for (let i = -64; i < 128; i += 8) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 64, 64); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i + 64, 0); ctx.lineTo(i, 64); ctx.stroke(); } const t = toTexture(canvas, [3, 2]); return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 }); });
  boxM(k, [0.38, 0.13, 0.016], NET, lidXf({ pos: [0.52, LH - 0.12, 0.08], rot: [90, 0, 0] }));
  boxM(k, [0.26, 0.012, 0.03], TAPE, lidXf({ pos: [0.52, LH - 0.19, 0.145] }));
  boxM(k, [0.22, 0.07, 0.12], paint("#f4f0ea", 0.9), lidXf({ pos: [0.47, LH - 0.1, 0.06] }), 0.02);
  boxM(k, [0.1, 0.071, 0.121], paint("#3a6ad8", 0.7), lidXf({ pos: [0.53, LH - 0.1, 0.06] }));
  boxM(k, [0.1, 0.07, 0.08], shinyMetal("#b8bcc4", 0.35, 0.6), lidXf({ pos: [0.64, LH - 0.1, 0.02] }), 0.01);
  if (p.fill) {
    cols.slice(0, 3).forEach((c, i) => pencilInto(k, new THREE.Matrix4().makeTranslation(-0.62 + i * 0.05, 0.12 + i * 0.05, -0.08 + i * 0.09).multiply(new THREE.Matrix4().makeRotationY(0.04 * (i - 1))), { color: c, length: 1.15 }));
    k.box([0.24, 0.07, 0.12], paint("#f2a0b0", 0.9), { pos: [0.45, 0.1, 0.05], rot: [0, 20, 0] }, 0.02);
  }
  void r;
  const lidIn = new THREE.Vector3(0, LH - 0.06, 0).applyMatrix4(lid);
  return { object: k.build("pencilCase"), anchors: { bed: [0, 0.085, 0], lid: lidIn.toArray() as V3, zip: [zx + 0.02, H - 0.16, zz + 0.055] } };
};
models.add("pencilCase", (p, seed) => pencilCaseModel(p as PencilCaseParams, seed));

// ---------------------------------------------------------------- pepper pot
export type PepperPotParams = { /** how full of pepper, 0..1 (default 0.7) */ fill?: number };
/** a pepper pot, 0.6 tall: a chunky fluted glass body with ground black pepper inside, a polished screw cap whose holes
 *  are punched in the shape of a P. Origin: the middle of its foot. Anchors: hand (where a fist closes round it: hold it
 *  there), top (the holes: where the pepper comes out; the effect "pepperPuff" starts here). */
export const pepperPotModel = (p: PepperPotParams): Built => {
  const k = new Kit(), M = chrome(), f = THREE.MathUtils.clamp(p.fill ?? 0.7, 0, 1);
  const GL = once("tp pepper glass", () => new THREE.MeshPhysicalMaterial({ color: "#e8f0f0", roughness: 0.05, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, envMap: propEnv(), envMapIntensity: 0.45 }));
  const PEP = once("tp pepper", () => {
    const { canvas, ctx } = makeCanvas(256), r = rng(19);
    ctx.fillStyle = "#100d0b"; ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) { const v = r(); ctx.fillStyle = v < 0.6 ? "#0a0908" : v < 0.85 ? "#3a3026" : v < 0.96 ? "#5a4c3c" : "#8a7a62"; const s = 1 + r() * 2.2; ctx.fillRect(r() * 256, r() * 256, s, s); }
    return new THREE.MeshStandardMaterial({ map: toTexture(canvas, [2, 1]), roughness: 0.95, color: "#b8b0a8" });
  });
  // the glass: a heavy base, twelve flutes up the sides, a threaded neck
  const prof: [number, number][] = [[0, 0], [0.13, 0], [0.145, 0.012], [0.15, 0.04], [0.15, 0.36], [0.142, 0.39], [0.118, 0.405], [0.112, 0.42], [0.112, 0.44]];
  const body = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 48), bp = body.getAttribute("position");
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), z = bp.getZ(i), y = bp.getY(i), a = Math.atan2(z, x), rr = Math.hypot(x, z); if (y > 0.03 && y < 0.37 && rr > 0.12) { const fl = 1 - 0.035 * Math.pow(Math.abs(Math.cos(a * 6)), 0.6); bp.setX(i, x * fl); bp.setZ(i, z * fl); } }
  body.computeVertexNormals();
  k.add(body, GL);
  k.cyl(0.128, 0.13, 0.05, GL, { pos: [0, 0.025, 0] }, 32);                               // the thick glass foot
  // the pepper: a column inside, its top a little heaped
  const py = 0.05 + 0.32 * f;
  k.lathe([[0, 0.05], [0.135, 0.05], [0.136, py - 0.01], [0.09, py + 0.012], [0, py + 0.02]], PEP, undefined, 32);
  // the cap: knurled collar, a flat top with a rolled edge
  k.lathe([[0.118, 0.415], [0.126, 0.418], [0.128, 0.53], [0.124, 0.545], [0.11, 0.552], [0, 0.553]], M, undefined, 40);
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; k.box([0.008, 0.09, 0.012], M, { pos: [Math.cos(a) * 0.129, 0.47, Math.sin(a) * 0.129], rot: [0, -a / D2R, 0] }); }
  // the holes, in the shape of a P (seen from above, readable from the front at +z)
  const HOLE = paint("#0c0c0e", 0.9), P: [number, number][] = [[-0.035, 0.06], [-0.035, 0.03], [-0.035, 0], [-0.035, -0.03], [-0.035, -0.06], [0.0, 0.06], [0.035, 0.045], [0.045, 0.015], [0.01, -0.005]];
  for (const [x, zz] of P) k.cyl(0.016, 0.016, 0.006, HOLE, { pos: [x * 1.15, 0.552, -zz * 1.15] }, 10);
  return { object: k.build("pepperPot"), anchors: { hand: [0, 0.24, 0], top: [0, 0.56, 0] } };
};
models.add("pepperPot", (p) => pepperPotModel(p as PepperPotParams));

// ---------------------------------------------------------------- fork
/** a plain steel table fork, 0.9 long, lying along +z (the tines at +z, curving up a little, the handle's end at -z),
 *  its flat face up. Origin: the middle of the handle where a fist holds it (anchor hand = origin); anchor tines: their tips. */
export const forkModel = (): Built => {
  const k = new Kit(), s = new THREE.Shape();
  // the outline in x (across) and y (along, tines at +y): the handle swelling to a rounded end, a slim neck, the head
  const half: [number, number][] = [[0.0, -0.36], [0.04, -0.355], [0.055, -0.33], [0.058, -0.25], [0.048, -0.05], [0.03, 0.12], [0.022, 0.2], [0.03, 0.26], [0.058, 0.32], [0.068, 0.36]];
  s.moveTo(0, -0.36);
  for (const [x, y] of half.slice(1)) s.lineTo(x, y);
  // four tines from y 0.36 to 0.54, three gaps
  const tw = 0.136 / 4;
  for (let i = 3; i >= 0; i--) {
    const x0 = -0.068 + i * tw, x1 = x0 + tw;
    s.lineTo(x1 - (i === 3 ? 0 : 0.006), 0.36 + (i === 3 ? 0 : 0.012));
    s.lineTo(x1 - 0.007, 0.535); s.quadraticCurveTo((x0 + x1) / 2, 0.548, x0 + 0.007, 0.535);
    s.lineTo(x0 + (i === 0 ? 0 : 0.006), 0.36 + (i === 0 ? 0 : 0.012));
    if (i > 0) s.quadraticCurveTo(x0, 0.39, x0 - 0.006, 0.372);
  }
  for (const [x, y] of half.slice(1).reverse()) s.lineTo(-x, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -0.011);
  // bend: the shape lies in x-y; turn it to lie flat (y -> z) and curve the tines and the handle's end up
  const ps = g.getAttribute("position");
  for (let i = 0; i < ps.count; i++) {
    const x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i);
    const up = 0.5 * Math.max(0, y - 0.22) ** 2 + 0.35 * Math.max(0, -y - 0.15) ** 2 - 0.04 * Math.max(0, 0.2 - Math.abs(y - 0.1));
    ps.setXYZ(i, x, z + up, y);
  }
  g.computeVertexNormals();
  k.add(g, steel());
  return { object: k.build("fork"), anchors: { hand: [0, 0, 0], tines: [0, 0.05, 0.545] } };
};
models.add("fork", () => forkModel());

// ---------------------------------------------------------------- water glass
export type WaterGlassParams = { /** how full, 0..1 (default 0.72) */ fill?: number };
/** a plain glass tumbler, 0.6 tall, 0.34 across at the rim, with a thick base, holding water: a clear body, the water a
 *  faint blue-green column with a bright meniscus. Origin: the middle of its foot. Anchors: hand, rim, water (the
 *  surface's middle). */
export const waterGlassModel = (p: WaterGlassParams): Built => {
  const k = new Kit(), G = clearGlass("#f2f8fa", 0.2), GR = clearGlass("#ffffff", 0.45), f = THREE.MathUtils.clamp(p.fill ?? 0.72, 0, 0.98);
  const H = 0.6, r0 = 0.145, r1 = 0.17, base = 0.07, t = 0.012;
  const rAt = (y: number) => r0 + (r1 - r0) * (y / H);
  // the glass: outside, rim, inside (a closed lathe profile)
  k.lathe([[0, 0], [r0 - 0.01, 0], [r0, 0.012], [rAt(H), H], [rAt(H) - t, H], [rAt(base) - t, base + 0.01], [rAt(base) - t - 0.02, base], [0, base]], G, undefined, 36);
  k.add(new THREE.TorusGeometry(rAt(H) - t / 2, t / 2, 6, 36), GR, { pos: [0, H, 0], rot: [90, 0, 0] });
  k.add(new THREE.TorusGeometry(r0 - 0.006, 0.008, 6, 36), GR, { pos: [0, 0.008, 0], rot: [90, 0, 0] });
  // the water: a column inside, its surface curling up at the wall
  if (f > 0) {
    const WT = once("tp water", () => new THREE.MeshPhysicalMaterial({ color: "#cfe8ea", roughness: 0.02, transparent: true, opacity: 0.32, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide, ior: 1.33 }));
    const WS = once("tp water top", () => new THREE.MeshPhysicalMaterial({ color: "#e6f6f8", roughness: 0.02, transparent: true, opacity: 0.5, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.01, ior: 1.33 }));
    const y1 = base + (H - base - 0.02) * f, ri = rAt(y1) - t - 0.002;
    k.lathe([[0, base + 0.002], [rAt(base) - t - 0.022, base + 0.002], [ri - 0.002, base + 0.012], [ri, y1 + 0.012], [0, y1 + 0.012]], WT, undefined, 36);
    k.lathe([[0, y1], [ri * 0.85, y1 + 0.001], [ri * 0.97, y1 + 0.006], [ri, y1 + 0.016], [ri - 0.004, y1 + 0.014], [0, y1 + 0.002]], WS, undefined, 36);
  }
  return { object: k.build("waterGlass"), anchors: { hand: [0, 0.3, 0], rim: [0, H, 0], water: [0, base + (H - base - 0.02) * f, 0] } };
};
models.add("waterGlass", (p) => waterGlassModel(p as WaterGlassParams));

// ---------------------------------------------------------------- balloons
export type BalloonsParams = { colors?: string[]; /** how many (default 6) */ count?: number; /** string length to the lowest balloon (default 2.6) */ height?: number };
/** a bunch of party balloons on curly strings, tied together at the origin (hold it there, anchor hand; or weight it to
 *  a chair back). Each balloon is a glossy latex teardrop 0.9 tall with a knot. Anchor top: over the bunch. */
export const balloonsModel = (p: BalloonsParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 13 + 7), n = p.count ?? 6, H = p.height ?? 2.6;
  const cols = p.colors ?? ["#e8344a", "#f2c21a", "#2a7ae8", "#3ab85a", "#e85aa8", "#f07a1a", "#8a4ad8"];
  const prof: [number, number][] = []; for (let i = 0; i <= 20; i++) { const t = i / 20, a = t * Math.PI; prof.push([Math.sin(a) * 0.42 * (1 - 0.22 * Math.cos(a) ** 2 * (t < 0.5 ? 1 : 0)) * (0.72 + 0.28 * t ** 0.6), (1 - Math.cos(a)) * 0.47]); }
  prof[0] = [0.03, 0]; prof[20] = [0, 0.94];
  const STR = paint("#f4f2ee", 0.7);
  let topY = 0;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r() * 0.5, rr = 0.25 + 0.45 * Math.sqrt((i + 0.5) / n), h = H + (i % 3) * 0.45 + r() * 0.3;
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr, tilt = new THREE.Vector3(bx, 2.6, bz).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tilt), base = new THREE.Vector3(bx * 1.2, h, bz * 1.2);
    const M = latex(cols[(i + Math.floor(seed)) % cols.length]);
    k.add(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 24), M, new THREE.Matrix4().compose(base, q, new THREE.Vector3(1, 1, 1)));
    k.add(new THREE.CylinderGeometry(0.035, 0.02, 0.07, 8), M, new THREE.Matrix4().compose(base.clone().addScaledVector(tilt, -0.02), q, new THREE.Vector3(1, 1, 1)));
    // the string: curling down from the knot to the tie
    const pts: V3[] = []; const ph = r() * 6;
    for (let j = 0; j <= 24; j++) { const t = j / 24, y = base.y - 0.05 - (base.y - 0.05) * t; const curl = 0.05 * Math.sin(t * 24 + ph) * (1 - t) * (t < 0.35 ? 1 : 0.3); pts.push([base.x * (1 - t) + curl, y, base.z * (1 - t) + 0.05 * Math.cos(t * 24 + ph) * (t < 0.35 ? 1 : 0.3) * (1 - t)]); }
    k.tube(pts, 0.008, STR, undefined, 60, 3);
    topY = Math.max(topY, h + 0.94);
  }
  k.sphere(0.05, STR, { pos: [0, 0, 0] }, 8, 6);
  return { object: k.build("balloons"), anchors: { hand: [0, 0, 0], top: [0, topY, 0] } };
};
models.add("balloons", (p, seed) => balloonsModel(p as BalloonsParams, seed));

// ---------------------------------------------------------------- birthday banner
export type BannerParams = { text?: string; /** span between the two ends (default 7) */ length?: number; /** sag at the middle (default 0.5) */ sag?: number; colors?: string[] };
/** "HAPPY BIRTHDAY" bunting: one card flag per letter (pointed pennants, letters in white with a dark edge), a gap between
 *  words, on a cord with a loop at each end. Hangs from the origin (the left end, seen from +z) to [length, 0, 0];
 *  faces +z. Anchors: left, right, middle (the lowest point of the cord). */
export const bannerModel = (p: BannerParams, seed: number): Built => {
  const text = (p.text ?? "HAPPY BIRTHDAY").toUpperCase(), Ls = p.length ?? 7, sag = p.sag ?? 0.5, k = new Kit();
  const cols = p.colors ?? ["#e8344a", "#f2a81a", "#2a8ae8", "#3ab85a", "#a85ae8", "#e85aa8"];
  const n = text.length, step = Ls / (n + 1), w = Math.min(0.62, step * 0.9), h = w * 1.25;
  const cordY = (x: number) => -sag * 4 * (x / Ls) * (1 - x / Ls);
  const pts: V3[] = []; for (let i = 0; i <= 40; i++) { const x = (i / 40) * Ls; pts.push([x, cordY(x), 0]); }
  k.tube(pts, 0.012, paint("#f0e8d8", 0.8), undefined, 80, 4);
  let ci = 0;
  for (let i = 0; i < n; i++) {
    const ch = text[i]; if (ch === " ") continue;
    const x = step * (i + 1), y = cordY(x), slope = Math.atan2(cordY(x + 0.01) - cordY(x - 0.01), 0.02);
    const c = cols[(ci++ + seed) % cols.length];
    const mat = once(`tp banner ${ch} ${c}`, () => {
      const { canvas, ctx } = makeCanvas(128, 160);
      ctx.fillStyle = c; ctx.fillRect(0, 0, 128, 160);
      for (let j = 0; j < 30; j++) { ctx.fillStyle = `rgba(255,255,255,${0.04})`; ctx.fillRect(0, j * 6, 128, 2); }
      ctx.font = "bold 84px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = 8; ctx.strokeStyle = "rgba(40,20,20,0.55)"; ctx.strokeText(ch, 64, 62); ctx.fillStyle = "#ffffff"; ctx.fillText(ch, 64, 62);
      return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.8, side: THREE.DoubleSide });
    });
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -h * 0.72); s.lineTo(0, -h); s.lineTo(-w / 2, -h * 0.72); s.closePath();
    const g = new THREE.ShapeGeometry(s); const uv = g.getAttribute("uv"), ps = g.getAttribute("position");
    for (let j = 0; j < ps.count; j++) uv.setXY(j, (ps.getX(j) + w / 2) / w, 1 + ps.getY(j) / (h * 1.0));
    // a slight curl: the card bows out a little
    for (let j = 0; j < ps.count; j++) ps.setZ(j, 0.03 * Math.cos((ps.getX(j) / w) * Math.PI));
    g.computeVertexNormals();
    k.add(g, mat, { pos: [x, y - 0.01, 0.005], rot: [0, 0, slope / D2R * 0.5] });
    k.box([w * 0.95, 0.025, 0.02], paint("#f0e8d8", 0.8), { pos: [x, y, 0.012], rot: [0, 0, slope / D2R] });
  }
  for (const x of [0, Ls]) k.add(new THREE.TorusGeometry(0.06, 0.012, 4, 10), paint("#f0e8d8", 0.8), { pos: [x, 0, 0] });
  return { object: k.build("banner"), anchors: { left: [0, 0, 0], right: [Ls, 0, 0], middle: [Ls / 2, -sag, 0] } };
};
models.add("banner", (p, seed) => bannerModel(p as BannerParams, seed));

// ---------------------------------------------------------------- wall calendar
export type CalendarParams = {
  /** days crossed off in red, 1..n (default 0) */ crossed?: number;
  /** a day ringed in red (the birthday), 0 = none */ ring?: number;
  /** month name and its number of days, and the weekday of the 1st (0 = Monday) */ month?: string; days?: number; first?: number;
  /** the picture on the top page: "hills" (green hills and a chapel) or "boats" */ picture?: "hills" | "boats";
};
/** a wall calendar hanging on a nail: a picture page over the month's grid, spiral-bound at the top, the pages curling a
 *  little at the bottom; days 1..crossed have a red cross drawn over them, a day can be ringed. 2.2 wide, 3.3 tall,
 *  flat against the wall (z = 0) facing +z. Origin: the nail. Anchors: day1 .. (not listed) - use dayPos(d) via grid: the
 *  grid is 7 x 6 cells of 0.27 x 0.22 from (-0.945, -1.95) (the top-left cell's centre) */
export const calendarModel = (p: CalendarParams): Built => {
  const crossed = p.crossed ?? 0, ring = p.ring ?? 0, month = (p.month ?? "July").toUpperCase(), days = p.days ?? 31, first = p.first ?? 2;
  const key = `tp cal ${crossed} ${ring} ${month} ${days} ${first} ${p.picture ?? "hills"}`;
  const mat = once(key, () => {
    const W = 512, H = 768, { canvas, ctx } = makeCanvas(W, H), r = rng(77);
    ctx.fillStyle = "#fbf8f0"; ctx.fillRect(0, 0, W, H);
    // the picture: rolling green hills, a little grey chapel, a blue sky with cloud
    const ph = 330;
    const sky = ctx.createLinearGradient(0, 30, 0, ph); sky.addColorStop(0, "#5a9ae0"); sky.addColorStop(1, "#cfe4f4"); ctx.fillStyle = sky; ctx.fillRect(24, 40, W - 48, ph - 40);
    if ((p.picture ?? "hills") === "hills") {
      ctx.fillStyle = "#ffffff"; for (let i = 0; i < 5; i++) { ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.ellipse(120 + i * 30, 110 + (i % 2) * 8, 40, 16, 0, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
      const hill = (y: number, c: string, amp: number, ph2: number) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(24, ph); for (let x = 24; x <= W - 24; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.012 + ph2) * amp); ctx.lineTo(W - 24, ph); ctx.fill(); };
      hill(200, "#7ab05a", 26, 1); hill(240, "#5a9a40", 20, 3); hill(285, "#4a8a34", 14, 5);
      ctx.fillStyle = "#8a8a8a"; ctx.fillRect(330, 170, 50, 36); ctx.beginPath(); ctx.moveTo(325, 172); ctx.lineTo(355, 146); ctx.lineTo(385, 172); ctx.fill(); ctx.fillRect(350, 128, 10, 22);
      for (let i = 0; i < 40; i++) { ctx.fillStyle = ["#ffffff", "#f2d020", "#e04040"][i % 3]; ctx.fillRect(40 + r() * (W - 80), 290 + r() * 30, 3, 3); }
    } else {
      ctx.fillStyle = "#3a7ac0"; ctx.fillRect(24, 220, W - 48, ph - 220);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = ["#e04040", "#f2f2f2", "#f2c020"][i]; ctx.beginPath(); ctx.moveTo(120 + i * 120, 240); ctx.lineTo(160 + i * 120, 140); ctx.lineTo(165 + i * 120, 240); ctx.fill(); ctx.fillStyle = "#6a4a2a"; ctx.fillRect(100 + i * 120, 240, 90, 14); }
    }
    ctx.strokeStyle = "#e8e0d0"; ctx.lineWidth = 3; ctx.strokeRect(24, 40, W - 48, ph - 40);
    // the month
    ctx.fillStyle = "#c8302a"; ctx.font = "bold 46px serif"; ctx.textAlign = "center"; ctx.fillText(month, W / 2, ph + 56);
    const gx = 40, gy = ph + 90, cw = (W - 80) / 7, chh = 56;
    ctx.font = "bold 20px sans-serif"; ctx.fillStyle = "#555";
    ["M", "T", "W", "T", "F", "S", "S"].forEach((d, i) => ctx.fillText(d, gx + cw * (i + 0.5), gy - 10));
    ctx.strokeStyle = "#cfc8b8"; ctx.lineWidth = 1.5;
    for (let i = 0; i <= 7; i++) { ctx.beginPath(); ctx.moveTo(gx + cw * i, gy); ctx.lineTo(gx + cw * i, gy + chh * 6); ctx.stroke(); }
    for (let j = 0; j <= 6; j++) { ctx.beginPath(); ctx.moveTo(gx, gy + chh * j); ctx.lineTo(gx + cw * 7, gy + chh * j); ctx.stroke(); }
    ctx.font = "bold 24px sans-serif"; ctx.textAlign = "left";
    for (let d = 1; d <= days; d++) {
      const c = (d - 1 + first) % 7, row = Math.floor((d - 1 + first) / 7), x = gx + cw * c, y = gy + chh * row;
      ctx.fillStyle = c >= 5 ? "#c8302a" : "#2a2a2a"; ctx.fillText(String(d), x + 6, y + 26);
      if (d <= crossed) { // a red felt-tip cross, a little different each time
        const rr = rng(d * 31);
        ctx.strokeStyle = "rgba(220,30,30,0.92)"; ctx.lineWidth = 6; ctx.lineCap = "round";
        const j = () => (rr() - 0.5) * 8;
        ctx.beginPath(); ctx.moveTo(x + 8 + j(), y + 8 + j()); ctx.lineTo(x + cw - 8 + j(), y + chh - 8 + j()); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + cw - 8 + j(), y + 8 + j()); ctx.lineTo(x + 8 + j(), y + chh - 8 + j()); ctx.stroke();
      }
      if (d === ring) { ctx.strokeStyle = "rgba(220,30,30,0.95)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x + cw / 2, y + chh / 2, cw * 0.46, chh * 0.44, -0.1, 0, 7); ctx.stroke(); }
    }
    return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.75 });
  });
  const k = new Kit(), W = 2.2, H = 3.3, PAPER = paint("#efe9dc", 0.85);
  // the sheet: a slight bow out from the wall, its bottom corners curling forward
  const g = surface(16, 24, (u, v) => { const x = (u - 0.5) * W, y = -0.15 - v * H; const curl = 0.12 * Math.pow(Math.max(0, v - 0.82) / 0.18, 2) * (0.6 + 0.4 * Math.abs(u - 0.5) * 2); return [x, y, 0.02 + 0.03 * Math.sin(u * Math.PI) + curl]; }, { flip: true });
  const uv = g.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  k.add(g, mat);
  // pages underneath, a backing board, the spiral and the hanger
  for (let i = 1; i <= 3; i++) k.box([W - 0.01, H - 0.05 * i, 0.006], PAPER, { pos: [0, -0.15 - (H - 0.05 * i) / 2, 0.012 - i * 0.004] });
  k.box([W, H, 0.02], paint("#8a7a64", 0.9), { pos: [0, -0.15 - H / 2, -0.004] });
  for (let i = 0; i < 18; i++) { const x = -W / 2 + 0.12 + i * ((W - 0.24) / 17); k.add(new THREE.TorusGeometry(0.035, 0.008, 4, 10, Math.PI * 1.6), shinyMetal("#c8ccd2", 0.3, 0.65), { pos: [x, -0.15, 0.015], rot: [0, 90, 0] }); }
  k.tube([[-0.25, -0.13, 0.02], [0, 0.0, 0.01], [0.25, -0.13, 0.02]], 0.01, shinyMetal("#c8ccd2", 0.3, 0.65), undefined, 12, 4);
  k.cyl(0.03, 0.03, 0.08, shinyMetal("#5a5048", 0.4, 0.6), { pos: [0, 0, 0.03], rot: [90, 0, 0] }, 8);
  return { object: k.build("calendar"), anchors: { top: [0, -0.15, 0.03], grid: [-0.945, -1.95, 0.05] } };
};
models.add("calendar", (p) => calendarModel(p as CalendarParams));

// ---------------------------------------------------------------- little car
let ROOFCUT_TEX: THREE.Texture | null = null;
export type LittleCarParams = {
  /** body paint, roof paint (two-tone), seat leather */ color?: string; roof?: string; seats?: string;
  /** "ok" (default), "pushed" (shoved aside: leaning, a dent in the near door, a crooked bumper, a cracked side window,
   *  a front wheel knocked askew), "crushed" (squashed flat under something heavy: roof down to the doors, windows
   *  burst, wings splayed, tyres flat) */ state?: "ok" | "pushed" | "crushed";
  /** headlamps lit (default false) */ lights?: boolean;
};
/** a small, old, round-shouldered town car (1950s, two doors): 10.4 long, 4.6 wide, 4.3 tall (an avatar comes up to its
 *  roof). Rounded wings over the wheels, a raked windscreen, a chrome grille, round headlamps, chrome bumpers, number
 *  plates; see-through windows onto seat backs and a steering wheel. Front at +x. Origin: the ground under its middle.
 *  Anchors: roof (the middle of the roof, the top of the squashed roof when crushed), door (outside the near (+z) door,
 *  on the ground), front, back. */
export const littleCarModel = (p: LittleCarParams, seed: number): Built => {
  const state = p.state ?? "ok", r = rng(seed * 7 + 1), k = new Kit();
  const PAINT = once(`tp car paint ${p.color ?? "#7fb0c4"}`, () => new THREE.MeshPhysicalMaterial({ color: p.color ?? "#7fb0c4", roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.18, envMap: propEnv(), envMapIntensity: 0.35 }));
  const ROOF = once(`tp car roof ${p.roof ?? "#f0ead8"}`, () => new THREE.MeshPhysicalMaterial({ color: p.roof ?? "#f0ead8", roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.18, side: THREE.DoubleSide, envMap: propEnv(), envMapIntensity: 0.35 }));
  const CH = chrome(), RUB = paint("#1a1a1c", 0.85), DARK = paint("#222326", 0.9), SEAT = paint(p.seats ?? "#8a3a2a", 0.6);
  const crushed = state === "crushed", pushed = state === "pushed";
  const GLASS = crushed ? once("tp car glass burst", () => {
    const { canvas, ctx } = makeCanvas(256), rr = rng(5);
    ctx.fillStyle = "rgba(220,230,235,0.5)"; ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 1.2;
    for (let c = 0; c < 4; c++) { const cx = rr() * 256, cy = rr() * 256; for (let i = 0; i < 16; i++) { const a = rr() * 6.3; ctx.beginPath(); ctx.moveTo(cx, cy); let x = cx, y = cy; for (let j = 0; j < 6; j++) { x += Math.cos(a + (rr() - 0.5) * 0.6) * 20; y += Math.sin(a + (rr() - 0.5) * 0.6) * 20; ctx.lineTo(x, y); } ctx.stroke(); } for (let ring = 1; ring < 5; ring++) { ctx.beginPath(); ctx.arc(cx, cy, ring * 22 + rr() * 8, 0, 7); ctx.stroke(); } }
    return new THREE.MeshStandardMaterial({ map: toTexture(canvas, [2, 1]), transparent: true, opacity: 0.85, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false });
  }) : clearGlass("#cfe0e8", 0.3);
  const L = 10.4, hl = L / 2, WB = 3.35, TR = 1.72, RW = 0.88;
  // ---- the body: a loft of rounded sections along x
  const half = (x: number) => 2.3 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / hl, 10)), 0.25);
  const top = (x: number) => x > 0 ? 2.5 - 0.75 * Math.pow(Math.max(0, (x - 3.6) / 1.6), 2.2) : 2.52 - 0.6 * Math.pow(Math.max(0, (-x - 3.4) / 1.8), 2.0);
  const arch = (x: number) => { let a = 0; for (const xw of [-WB, WB]) a = Math.max(a, Math.sqrt(Math.max(0, 1 - ((x - xw) / 1.12) ** 2))); return a; };
  const bot = (x: number) => 0.62 + 0.35 * Math.pow(Math.abs(x) / hl, 6);
  const sec = (x: number, a: number): V3 => {
    const c = Math.cos(a), sn = Math.sin(a), n = 3.4, cz = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), sy = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
    const y0 = bot(x), y1 = top(x), yc = (y0 + y1) / 2, hh = (y1 - y0) / 2, yy = yc + hh * sy;
    const wing = 1 + 0.07 * Math.exp(-(((yy - 1.9) / 0.5) ** 2));               // the wings bulge a little at mid-height
    let y = yy;
    const ar = arch(x) * 1.12 + 0.68;                                              // cut the arches out of the side's foot
    if (Math.abs(cz) > 0.55 && y < ar) y = Math.max(y, ar - (1 - Math.abs(cz)) * 0.6);
    return [x, y, half(x) * cz * wing * (1 - 0.05 * (yy - 1.6))];
  };
  const body = surface(48, 80, (u, v) => sec(-hl + v * L, -Math.PI / 2 + u * Math.PI * 2), { flip: false });
  k.add(body, PAINT);
  // the interior seen through the windows: a dark trim laid over the top of the body inside the cabin
  {
    const yAt = (x: number, z: number) => { let lo = 0, hi = Math.PI / 2; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (Math.abs(sec(x, m)[2]) > Math.abs(z)) lo = m; else hi = m; } return sec(x, (lo + hi) / 2)[1]; };
    k.add(surface(12, 20, (u, v) => { const x = -2.3 + v * 4.0, z = (u - 0.5) * 3.8; return [x, yAt(x, z) + 0.015, z]; }, { flip: true }), paint("#2a2220", 0.9));
  }
  // ---- the cabin: sides and roof from the beltline, the windscreen and rear window raked
  const belt = 2.47, roofY = 4.28, cabW = (h: number) => 2.08 - 0.28 * h;
  const xr = (h: number) => -2.35 + 0.85 * Math.pow(h, 0.8), xf = (h: number) => 1.75 - 1.1 * Math.pow(h, 0.9);
  const cab = (u: number, v: number, inset: number): V3 => {
    const a = Math.PI - u * Math.PI, c = Math.cos(a), sn = Math.sin(a), n = 5, cz = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), h = Math.pow(Math.abs(sn), 2 / n);
    const y = belt + (roofY - belt) * h - inset, x = xr(h) + (xf(h) - xr(h)) * v;
    return [x, y, (cabW(h) - inset) * cz];
  };
  // the roof and pillars: an opaque skin with the windows cut away; a glass skin just inside it
  const skin = surface(36, 28, (u, v) => cab(u, v, 0));
  const ROOFCUT = (ROOFCUT_TEX ??= (() => {
    const { canvas, ctx } = makeCanvas(256); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 256, 256); ctx.fillStyle = "#000";
    // u (across, 0 = the left belt .. 1 = the right) runs along the canvas x, v (rear..front) along y
    for (const [u0, u1] of [[0.035, 0.31], [0.69, 0.965]]) for (const [v0, v1] of [[0.07, 0.46], [0.54, 0.93]]) { const x0 = u0 * 256, x1 = u1 * 256, y0 = v0 * 256, y1 = v1 * 256; ctx.beginPath(); ctx.roundRect(x0, y0, x1 - x0, y1 - y0, 10); ctx.fill(); }
    const t = new THREE.CanvasTexture(canvas); t.flipY = false; return t;
  })());
  const ROOFM = once(`tp car roofskin ${p.roof ?? "#f0ead8"}`, () => { const m = (ROOF as THREE.MeshPhysicalMaterial).clone(); m.alphaMap = ROOFCUT; m.alphaTest = 0.5; return m; });
  k.add(skin, ROOFM);
  k.add(surface(36, 28, (u, v) => cab(u, v, 0.04)), GLASS);
  // the windscreen and the rear window: fans closing each end of the cabin
  for (const v of [0, 1]) {
    const pos: number[] = [], uv: number[] = [];
    const ring = Array.from({ length: 37 }, (_, i) => cab(i / 36, v, 0.02)), c = ring.reduce((a, q) => [a[0] + q[0] / 37, a[1] + q[1] / 37, a[2] + q[2] / 37], [0, 0, 0]);
    for (let i = 0; i < 36; i++) { pos.push(...c, ...ring[i], ...ring[i + 1]); uv.push(0.5, 0.5, i / 36, 0, (i + 1) / 36, 0); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    k.add(g, GLASS);
    // a chrome surround
    k.tube(ring.map((q) => [q[0] + (v ? 0.02 : -0.02), q[1], q[2]] as V3), 0.035, CH, undefined, 48, 4);
  }
  // chrome trim along the belt, the gutters over the doors
  for (const sz of [-1, 1]) {
    const pts: V3[] = []; for (let i = 0; i <= 20; i++) { const x = -4.8 + i * 0.48; pts.push([x, top(x) - 0.12, sz * (half(x) * 1.0 + 0.0)]); }
    k.tube(pts, 0.03, CH, undefined, 40, 4);
  }
  // door gaps and handles, on both sides
  for (const sz of [-1, 1]) for (const xd of [-1.75, 1.5]) {
    k.add(surface(1, 14, (u, v) => { const a = sz > 0 ? -0.95 + v * 1.9 : Math.PI - 0.95 + v * 1.9, q = sec(xd + (u - 0.5) * 0.035, a); return [q[0], q[1], q[2] * 1.004 + sz * 0.004]; }, { flip: sz < 0 }), DARK);
    if (xd < 0) k.box([0.32, 0.06, 0.08], CH, { pos: [xd + 0.35, 2.15, sz * (half(xd + 0.35) + 0.08)] }, 0.02);
  }
  // ---- wheels: tyres, chrome hubcaps, dark inner wings over them
  const wheels: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const c = new THREE.Vector3(sx * WB, RW, sz * TR); wheels.push(c);
    const steer = pushed && sx > 0 && sz > 0 ? 22 : 0;
    const wm = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationY(steer * D2R));
    k.add(new THREE.TorusGeometry(0.64, 0.25, 12, 28), RUB, wm.clone().multiply(new THREE.Matrix4().makeScale(1, 1, 1.25)));
    k.add(new THREE.CylinderGeometry(0.64, 0.64, 0.5, 24), DARK, wm.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
    const hub = new THREE.LatheGeometry([[0, 0.1], [0.3, 0.08], [0.5, 0.03], [0.56, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 24); hub.rotateX(sz * Math.PI / 2);
    k.add(hub, CH, wm.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, sz * 0.28)));
    const inner = new THREE.CylinderGeometry(1.1, 1.1, 0.9, 20, 1, true, -Math.PI / 2, Math.PI); inner.rotateX(Math.PI / 2); inner.rotateZ(Math.PI / 2);
    k.add(inner, paint("#141416", 0.9), { pos: [c.x, 0.7, sz * (TR - 0.15)], rot: [0, 0, 0] });
  }
  // ---- the front: grille, headlamps, bumper, plate; the back: tail lamps, bumper, plate
  const fx = hl - 0.12;
  k.box([0.1, 0.72, 1.3], DARK, { pos: [fx - 0.05, 1.55, 0] }, 0.04);
  for (let i = 0; i < 9; i++) k.box([0.06, 0.66, 0.04], CH, { pos: [fx + 0.02, 1.55, -0.56 + i * 0.14] });
  k.add(new THREE.TorusGeometry(0.72, 0.045, 6, 24, Math.PI), CH, { pos: [fx + 0.03, 1.55, 0], rot: [0, 90, 0], scale: [1, 0.55, 1] });
  const LAMP = p.lights ? glow("#fff2d0", 1.6) : clearGlass("#f4f2e8", 0.6);
  for (const sz of [-1, 1]) {
    const lp: V3 = [hl - 0.35, 2.02, sz * 1.48];
    k.cyl(0.34, 0.36, 0.3, PAINT, { pos: [lp[0] - 0.1, lp[1], lp[2]], rot: [0, 0, 90] }, 20);
    k.add(new THREE.TorusGeometry(0.3, 0.045, 6, 22), CH, { pos: [lp[0] + 0.06, lp[1], lp[2]], rot: [0, 90, 0] });
    const lens = new THREE.SphereGeometry(0.29, 18, 8, 0, Math.PI * 2, 0, Math.PI / 3.2); lens.rotateZ(-Math.PI / 2);
    k.add(lens, LAMP, { pos: [lp[0] - 0.12, lp[1], lp[2]] });
    k.add(new THREE.CircleGeometry(0.26, 18), CH, { pos: [lp[0] + 0.02, lp[1], lp[2]], rot: [0, 90, 0] });
    k.box([0.18, 0.14, 0.32], glass("#f0a030", 0.85, 0.2), { pos: [hl - 0.08, 1.32, sz * 1.25] }, 0.03);  // indicators
    k.box([0.2, 0.36, 0.26], glass("#c81e1e", 0.9, p.lights ? 0.8 : 0.1), { pos: [-hl + 0.12, 1.95, sz * 1.6] }, 0.04);   // tail lamps
  }
  for (const sx of [-1, 1]) {
    const pts: V3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16, z = (t - 0.5) * 4.3, x = sx * (hl + 0.28 - 0.22 * Math.pow(Math.abs(z) / 2.15, 3)); pts.push([x, 1.05, z]); }
    if (pushed && sx > 0) for (const q of pts) if (q[2] > 0.8) { q[0] -= (q[2] - 0.8) * 0.28; q[1] += (q[2] - 0.8) * 0.1; }
    k.tube(pts, 0.13, CH, undefined, 32, 10);
    const plate = once(`tp plate ${sx}`, () => { const { canvas, ctx } = makeCanvas(256, 64); ctx.fillStyle = sx > 0 ? "#f4f2ea" : "#f2c81e"; ctx.fillRect(0, 0, 256, 64); ctx.fillStyle = "#111"; ctx.font = "bold 44px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("PIP 27", 128, 34); return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.5 }); });
    k.add(new THREE.PlaneGeometry(1.2, 0.3), plate, { pos: [sx * (hl + 0.03), 0.74, 0], rot: [0, sx * 90, 0] });
  }
  // ---- inside: seat backs and head rests, a steering wheel, the dashboard
  for (const [x, w] of [[-0.35, 1.5], [-1.85, 3.4]] as [number, number][]) for (const sz of w > 2 ? [0] : [-1, 1]) {
    k.box([0.32, 1.05, w * (w > 2 ? 1 : 0.6)], SEAT, { pos: [x, belt + 0.45, sz * 0.82], rot: [0, 0, 12] }, 0.1);
  }
  k.box([0.5, 0.36, 3.7], DARK, { pos: [1.4, belt + 0.12, 0] }, 0.08);
  k.add(new THREE.TorusGeometry(0.36, 0.035, 6, 24), paint("#2a2420", 0.5), { pos: [1.05, belt + 0.55, -0.82], rot: [0, 90, -25] });
  k.tube([[1.05, belt + 0.55, -0.82], [1.35, belt + 0.25, -0.82]], 0.03, DARK, undefined, 4, 4);
  // the bonnet's chrome strip and mascot
  k.tube([[1.8, top(1.8) + 0.01, 0], [3.4, top(3.4) + 0.01, 0], [4.6, top(4.6) + 0.01, 0], [5.0, top(5.0), 0]], 0.04, CH, undefined, 20, 4);
  const grp = k.build("littleCar");
  // ---- damage
  const anchors: Record<string, V3> = { roof: [-0.3, roofY, 0], door: [-0.5, 0, 3.1], front: [hl + 0.4, 1.2, 0], back: [-hl - 0.4, 1.2, 0] };
  if (crushed || pushed) {
    const nz = (x: number, y: number, z: number) => Math.sin(x * 2.1 + z * 1.3 + seed) * Math.sin(y * 3.1 + x * 0.7) + 0.5 * Math.sin(z * 4.3 - x * 2.2);
    const dent = new THREE.Vector3(-0.6, 1.95, 2.3);
    grp.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const g = m.geometry.clone(), ps = g.getAttribute("position");
      for (let i = 0; i < ps.count; i++) {
        let x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i);
        if (crushed) {
          const t = THREE.MathUtils.smoothstep(y, 1.0, 2.2);
          const ny = y <= 1.0 ? y * (y < 0.4 ? 0.72 : 0.9) + (y < 0.4 ? 0 : 0) : 0.9 + (y - 1.0) * 0.32;
          const bulge = 1 + 0.1 * t + 0.04 * nz(x, y, z);
          y = Math.max(0.02, ny + 0.06 * nz(x * 1.3, y, z) * t - 0.12 * Math.exp(-(x * x) / 6) * t);
          z *= bulge; x *= 1 + 0.03 * t;
          if (y < 0.5 && Math.abs(z) > 1.3) z *= 1.08;   // the tyres splay
        } else {
          const d = new THREE.Vector3(x, y, z).distanceTo(dent);
          if (d < 1.4 && z > 0.5) { const f = (1 - d / 1.4) ** 2; z -= 0.42 * f; y -= 0.06 * f; }
        }
        ps.setXYZ(i, x, y, z);
      }
      g.computeVertexNormals(); m.geometry = g;
    });
    if (pushed) { grp.rotation.x = -4.5 * D2R; grp.position.y = 0.12; anchors.roof = [-0.3, roofY - 0.1, -0.33]; }
    if (crushed) anchors.roof = [-0.3, 0.9 + (roofY - 1.0) * 0.32, 0];
  }
  void r;
  const out = new THREE.Group(); out.add(grp);
  out.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return { object: out, anchors };
};
models.add("littleCar", (p, seed) => littleCarModel(p as LittleCarParams, seed));

// ---------------------------------------------------------------- the view out of a window
export type WindowViewParams = {
  /** "sun": a summer garden under a blue sky; "rain": the same, grey, misty and dim under low cloud; "night": the rainy
   *  night, the houses dark with warm lit windows, a street lamp */ view?: "sun" | "rain" | "night"; width?: number; height?: number;
};
/** a painted backdrop for a window, softly out of focus as a real view is when the camera is on the room: the green hill
 *  with its chapel far off, the backs of the houses opposite (slate roofs, chimneys and pots, sash windows), a garden
 *  hedge, a lilac tree, a fence and the lawn. A plane facing +z, unlit (it is the light outside), origin at its middle.
 *  Put it just outside the window glass. */
export const windowViewModel = (p: WindowViewParams): Built => {
  const v = p.view ?? "sun", W = p.width ?? 16, H = p.height ?? 10;
  const mat = once(`tp view2 ${v}`, () => {
    const S = 1024, Hc = 640, { canvas, ctx } = makeCanvas(S, Hc), r = rng(91), rain = v === "rain", night = v === "night";
    // grade: everything is drawn in daylight colours and pulled towards the weather's air with distance
    const air = night ? [22, 28, 44] : rain ? [150, 156, 164] : [196, 214, 232], dim = night ? 0.22 : rain ? 0.62 : 1;
    const tone = (c: [number, number, number], far: number) => {
      const k = Math.min(1, far * (night ? 0.55 : rain ? 0.75 : 0.45));
      return `rgb(${c.map((x, i) => Math.round((x * dim) * (1 - k) + air[i] * k)).join(",")})`;
    };
    const blob = (x: number, y: number, rx: number, ry: number, c: string, a = 1) => { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1; };
    // sky and clouds
    const sky = ctx.createLinearGradient(0, 0, 0, Hc * 0.62);
    if (night) { sky.addColorStop(0, "#0a0e18"); sky.addColorStop(1, "#283246"); } else if (rain) { sky.addColorStop(0, "#6e7782"); sky.addColorStop(1, "#a6adb6"); } else { sky.addColorStop(0, "#3f82d8"); sky.addColorStop(1, "#cfe3f4"); }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, S, Hc);
    ctx.filter = "blur(6px)";
    for (let i = 0; i < (rain || night ? 22 : 9); i++) {
      const x = r() * S, y = 30 + r() * Hc * 0.3, w = 80 + r() * 140;
      for (let j = 0; j < 5; j++) blob(x + (j - 2) * w * 0.3, y - Math.sin(j / 4 * Math.PI) * w * 0.18, w * 0.32, w * 0.2, night ? "#3a4458" : rain ? "#8a929c" : "#ffffff", night ? 0.35 : rain ? 0.55 : 0.85);
      if (!rain && !night) blob(x, y + w * 0.08, w * 0.6, w * 0.08, "#c8d4e4", 0.5);
    }
    // the far hill: green, hedgerow lines, a little chapel on the top, a wood behind
    ctx.filter = "blur(3px)";
    const hill = (x: number) => Hc * 0.47 - Math.exp(-(((x - 640) / 260) ** 2)) * 70 - Math.sin(x * 0.006) * 14;
    ctx.fillStyle = tone([92, 140, 70], 1); ctx.beginPath(); ctx.moveTo(0, Hc); for (let x = 0; x <= S; x += 8) ctx.lineTo(x, hill(x)); ctx.lineTo(S, Hc); ctx.fill();
    for (let i = 0; i < 70; i++) { const x = 420 + r() * 480; blob(x, hill(x) - 4, 10 + r() * 12, 8 + r() * 8, tone([52, 84, 48], 1)); }
    ctx.strokeStyle = tone([60, 96, 52], 0.95); ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) { ctx.beginPath(); const y0 = hill(0) + 20 + i * 14; ctx.moveTo(0, y0); for (let x = 0; x <= S; x += 32) ctx.lineTo(x, Math.max(hill(x) + 6, y0 + Math.sin(x * 0.01 + i) * 6)); ctx.stroke(); }
    ctx.fillStyle = tone([170, 164, 150], 0.9); ctx.fillRect(626, hill(640) - 26, 26, 24); ctx.fillRect(650, hill(640) - 16, 30, 14);
    ctx.beginPath(); ctx.moveTo(624, hill(640) - 26); ctx.lineTo(639, hill(640) - 46); ctx.lineTo(654, hill(640) - 26); ctx.fill();
    if (night) blob(639, hill(640) - 12, 7, 6, "#ffcc7a", 0.9);
    // the backs of the houses opposite
    ctx.filter = "blur(2px)";
    for (let i = 0; i < 7; i++) {
      const x = i * 160 - 40 + r() * 30, w = 136 + r() * 24, y = Hc * 0.53 + r() * 16, hh = Hc * 0.24;
      const wall = ([[196, 176, 146], [210, 196, 170], [176, 150, 124]] as [number, number, number][])[i % 3];
      ctx.fillStyle = tone(wall, 0.5); ctx.fillRect(x, y, w, hh);
      ctx.fillStyle = tone([70, 74, 84], 0.5); ctx.beginPath(); ctx.moveTo(x - 8, y + 2); ctx.lineTo(x + w * 0.5, y - 52); ctx.lineTo(x + w + 8, y + 2); ctx.fill();
      ctx.fillStyle = tone([96, 100, 110], 0.5); ctx.beginPath(); ctx.moveTo(x + w * 0.5, y - 52); ctx.lineTo(x + w + 8, y + 2); ctx.lineTo(x + w * 0.6, y + 2); ctx.fill();
      ctx.fillStyle = tone([150, 100, 80], 0.5); ctx.fillRect(x + w * 0.72, y - 66, 18, 40); ctx.fillStyle = tone([170, 90, 60], 0.5); ctx.fillRect(x + w * 0.72 + 3, y - 74, 5, 9); ctx.fillRect(x + w * 0.72 + 10, y - 72, 5, 7);
      for (let j = 0; j < 3; j++) for (let k2 = 0; k2 < 2; k2++) {
        const wx = x + 16 + j * 42, wy = y + 16 + k2 * 56, litW = night && hash01(i * 7 + j * 3 + k2, 5) < 0.45;
        ctx.fillStyle = tone([236, 232, 220], 0.5); ctx.fillRect(wx - 3, wy - 3, 24, 34);
        ctx.fillStyle = litW ? "#ffc46a" : tone(rain ? [80, 92, 104] : [90, 116, 140], 0.5); ctx.fillRect(wx, wy, 18, 28);
        if (litW) { ctx.filter = "blur(10px)"; blob(wx + 9, wy + 14, 22, 26, "#ffb050", 0.35); ctx.filter = "blur(2px)"; }
        ctx.fillStyle = tone([236, 232, 220], 0.5); ctx.fillRect(wx, wy + 13, 18, 2);
      }
    }
    // the garden: a hedge, a tree each side (soft, lit from the upper left), a fence, the lawn
    ctx.filter = "blur(1.5px)";
    const hedgeY = Hc * 0.74;
    for (let j = 0; j < 140; j++) { const x = r() * S; blob(x, hedgeY + r() * 8, 12 + r() * 12, 10 + r() * 8, tone([46 + r() * 20, 84 + r() * 24, 40 + r() * 14], 0.2)); }
    for (const tx of [110, 900]) {
      ctx.fillStyle = tone([86, 66, 50], 0.15); ctx.fillRect(tx - 9, Hc * 0.4, 18, Hc * 0.4);
      for (let j = 0; j < 70; j++) {
        const a2 = r() * Math.PI * 2, rr = Math.sqrt(r()), x = tx + Math.cos(a2) * rr * 120, y = Hc * 0.33 + Math.sin(a2) * rr * 90, lit = 0.6 + 0.4 * Math.max(0, (-(x - tx) - (y - Hc * 0.33)) / 150);
        blob(x, y, 18 + r() * 20, 16 + r() * 16, tone([(48 + r() * 30) * lit, (92 + r() * 34) * lit, (38 + r() * 20) * lit], 0.15));
      }
      if (!rain && !night) for (let j = 0; j < 24; j++) blob(tx + (r() - 0.5) * 200, Hc * 0.33 + (r() - 0.5) * 150, 5, 5, "#c8a0e0", 0.7);
    }
    for (let x = -10; x < S; x += 30) {
      ctx.fillStyle = tone([186, 160, 120], 0.1); ctx.fillRect(x, Hc * 0.76, 24, Hc * 0.13);
      ctx.beginPath(); ctx.moveTo(x, Hc * 0.76); ctx.lineTo(x + 12, Hc * 0.74); ctx.lineTo(x + 24, Hc * 0.76); ctx.fill();
      ctx.fillStyle = tone([130, 108, 80], 0.1); ctx.fillRect(x + 18, Hc * 0.76, 6, Hc * 0.13);
    }
    ctx.fillStyle = tone([150, 126, 92], 0.1); ctx.fillRect(0, Hc * 0.79, S, 6); ctx.fillRect(0, Hc * 0.85, S, 6);
    const lawn = ctx.createLinearGradient(0, Hc * 0.88, 0, Hc);
    lawn.addColorStop(0, tone([96, 146, 66], 0.05)); lawn.addColorStop(1, tone([70, 118, 50], 0));
    ctx.fillStyle = lawn; ctx.fillRect(0, Hc * 0.88, S, Hc * 0.12);
    if (!rain && !night) for (let j = 0; j < 70; j++) blob(r() * S, Hc * 0.9 + r() * 50, 3, 3, ["#e84a5a", "#f4d23a", "#ffffff", "#c070e0"][j % 4], 0.9);
    if (night) { ctx.filter = "blur(14px)"; blob(760, Hc * 0.6, 40, 40, "#ffc070", 0.5); ctx.filter = "blur(1px)"; blob(760, Hc * 0.6, 6, 6, "#fff0c0", 1); ctx.fillStyle = "#14161c"; ctx.fillRect(758, Hc * 0.61, 4, Hc * 0.2); }
    ctx.filter = "none";
    if (rain || night) { ctx.fillStyle = night ? "rgba(30,38,54,0.25)" : "rgba(170,176,186,0.3)"; ctx.fillRect(0, 0, S, Hc); }   // the rain's mist
    return new THREE.MeshBasicMaterial({ map: toTexture(canvas), toneMapped: false, fog: false, color: new THREE.Color(rain ? "#d4d8dc" : "#ffffff") });
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
  const g = new THREE.Group(); g.add(m);
  return { object: g };
};
models.add("windowView", (p) => windowViewModel(p as WindowViewParams));

// ================================================================ Mrs. Pell's cats
// Toy-proportioned cats to sit beside Pip and the blocky cast: chubby bodies, big round heads, big glossy dark eyes with a
// white highlight, a small pink triangle nose and a little "w" mouth. The meshes are modelled in Blender (blender/cats.py ->
// public/models/catSit|catStand|catCurl.glb) with continuous coat fields per vertex (stripes, white, pink ear insides,
// eye rims) that this material thresholds per pixel, so each coat is one material and the edges stay crisp.
export type CatCoat = "ginger" | "black" | "white" | "tabby";
export type CatParams = {
  /** "sit" (upright, tail round the paws), "stand" (four-square, tail up), "curl" (asleep in a crescent, tail round the front) */ pose?: "sit" | "stand" | "curl";
  /** the coat (alias: color) */ coat?: CatCoat;
  /** iris ring colour (default by coat; the eyes read dark and glossy whatever it is) */ eyes?: string;
  /** overall size (default 1: sitting 1.15 studs to the ear tips, standing 1.2 nose to rump) */ size?: number;
};
type Coat = { base: string; base2: string; stripe: string; stripeK: number; white: number; ear: string; nose: string; eyes: string; whisk: string; sheen: string; mouth: string };
const COATS: Record<CatCoat, Coat> = {
  ginger: { base: "#e3893a", base2: "#f0a457", stripe: "#b85f22", stripeK: 1.0, white: 0.5, ear: "#f2a8a0", nose: "#ef8f98", eyes: "#c88a1c", whisk: "#fbf6ee", sheen: "#ffd2a0", mouth: "#5a2e1e" },
  black: { base: "#2a2a2e", base2: "#323238", stripe: "#222226", stripeK: 0.0, white: 0.0, ear: "#5a4448", nose: "#7a4e58", eyes: "#b8a020", whisk: "#e8e4de", sheen: "#7d93c8", mouth: "#121114" },
  white: { base: "#f2efe9", base2: "#fbf9f5", stripe: "#e8e2da", stripeK: 0.0, white: 0.0, ear: "#f6aeb0", nose: "#f396a2", eyes: "#3e86c8", whisk: "#ffffff", sheen: "#ffffff", mouth: "#9a6a6a" },
  tabby: { base: "#8a8a86", base2: "#a3a39e", stripe: "#3a3936", stripeK: 1.0, white: 0.62, ear: "#dca4a0", nose: "#d98890", eyes: "#7a9a2e", whisk: "#f8f4ec", sheen: "#dcdcd8", mouth: "#2a2420" },
};
const furMat = (coat: CatCoat) => once(`tp fur ${coat}`, () => {
  const c = COATS[coat], m = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.74, sheen: 0.8, sheenRoughness: 0.45, sheenColor: col(c.sheen).multiplyScalar(coat === "black" ? 0.55 : 0.35) });
  const u = { cBase: { value: col(c.base) }, cBase2: { value: col(c.base2) }, cStripe: { value: col(c.stripe) }, kStripe: { value: c.stripeK }, kWhite: { value: c.white },
    cEar: { value: col(c.ear) }, cWhite: { value: col("#f6f3ee") }, cRim: { value: col(coat === "black" ? "#0c0c0e" : "#2a201c") } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    // glTF stores texture v flipped: the masks were written as (a, b) and arrive as (a, 1 - b)
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aM0; attribute vec2 aM1; varying vec2 vM0; varying vec2 vM1; varying vec3 vFurP;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvM0 = vec2(aM0.x, 1.0 - aM0.y); vM1 = vec2(aM1.x, 1.0 - aM1.y); vFurP = position;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      uniform vec3 cBase; uniform vec3 cBase2; uniform vec3 cStripe; uniform float kStripe; uniform float kWhite; uniform vec3 cEar; uniform vec3 cWhite; uniform vec3 cRim;
      varying vec2 vM0; varying vec2 vM1; varying vec3 vFurP;
      float fh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float fn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      {
        // a soft plush: faint fine strands and a gentle mottle, not a pelt
        float strands = fn3(vFurP * vec3(240.0, 80.0, 240.0)) * 0.6 + fn3(vFurP * 480.0) * 0.4;
        float mottle = fn3(vFurP * 22.0);
        vec3 coat = mix(cBase, cBase2, clamp(smoothstep(0.3, 0.9, strands) * 0.35 + (mottle - 0.5) * 0.35 + 0.15, 0.0, 1.0));
        float edge = 0.06 + 0.05 * strands;   // a slightly feathered edge to stripes and patches
        float w = kWhite > 0.0 ? smoothstep(1.0 - kWhite - edge, 1.0 - kWhite + edge, vM0.y) : 0.0;
        float st = smoothstep(0.5 - edge, 0.5 + edge, vM0.x) * kStripe * (1.0 - w);
        coat = mix(coat, cStripe, st);
        coat = mix(coat, cWhite * (0.96 + 0.04 * strands), w);
        coat = mix(coat, cEar, smoothstep(0.35, 0.7, vM1.x));
        coat = mix(coat, cRim, smoothstep(0.42, 0.58, vM1.y) * 0.8);
        coat *= 0.95 + 0.1 * strands;
        diffuseColor.rgb = coat;
      }`);
  };
  m.customProgramCacheKey = () => "tp fur";
  return m;
});
/** a big glossy dark eye: a wide black pupil, a dark iris ring of the coat's eye colour (lighter low down), the "white"
 * never shows (the socket hides it) */
const catEyeMat = (iris: string) => once(`tp cateye2 ${iris}`, () => {
  const W = 256, H = 256, { canvas, ctx } = makeCanvas(W, H), img = ctx.createImageData(W, H), ic = col(iris), r = rng(3);
  const streak = Array.from({ length: 96 }, () => r());
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    // SphereGeometry: v = 1 at the pole the eye looks along; rr = 0 there and 1 at the iris's edge (about 60 degrees out)
    const u = px / W, v = 1 - py / H, rr = (1 - v) / 0.34, ang = u * Math.PI * 2, low = Math.max(0, -Math.sin(ang));
    let c: [number, number, number];
    if (rr > 1.0) c = [0.03, 0.025, 0.025];
    else if (rr < 0.62) c = [0.012, 0.011, 0.014];
    else {
      const t = (rr - 0.62) / 0.38, k = 0.75 + streak[Math.floor(u * 96) % 96] * 0.5, br = (0.22 + 0.5 * low) * k * Math.sin(Math.PI * Math.min(1, t * 1.15));
      c = [ic.r * br + 0.01, ic.g * br + 0.01, ic.b * br + 0.012];
    }
    const i = (py * W + px) * 4; img.data[i] = Math.min(255, Math.pow(c[0], 1 / 2.2) * 255); img.data[i + 1] = Math.min(255, Math.pow(c[1], 1 / 2.2) * 255); img.data[i + 2] = Math.min(255, Math.pow(c[2], 1 / 2.2) * 255); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.MeshPhysicalMaterial({ map: toTexture(canvas), roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03, envMap: propEnv(), envMapIntensity: 0.9 });
});
const catShine = () => once("tp catshine", () => new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 0.6, roughness: 0.4 }));
/** a cat (see CatParams). Origin: the ground under the middle of the cat; it faces +z. Anchors: head, nose, top, eyeL/R,
 * hold (the middle of the body, where arms go round it). */
export const catModel = (p: CatParams, seed: number): Built => {
  // aliases: "curled" / "sitting" / "standing", and "color" for the coat
  const pr = String(p.pose ?? "sit"), pose: "sit" | "stand" | "curl" = pr.startsWith("curl") ? "curl" : pr.startsWith("stand") ? "stand" : "sit";
  const cr = String(p.coat ?? (p as { color?: string }).color ?? "ginger"), coat: CatCoat = cr in COATS ? (cr as CatCoat) : "ginger", c = COATS[coat];
  const b = models.get("cat" + pose[0].toUpperCase() + pose.slice(1))({}, seed), A = b.anchors ?? {};
  const fur = furMat(coat);
  const grp = new THREE.Group(); grp.add(b.object);
  b.object.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const g = m.geometry.clone();
    if (g.getAttribute("uv")) g.setAttribute("aM0", g.getAttribute("uv"));
    if (g.getAttribute("uv1")) g.setAttribute("aM1", g.getAttribute("uv1"));
    m.geometry = g; m.material = fur; m.castShadow = true; m.receiveShadow = true;
  });
  grp.updateMatrixWorld(true);
  const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
  const k = new Kit();
  // the head's frame from its anchors (headF / headU are 0.2 head units along +z / +y); hs = studs per head unit
  const hc = v3(A.head), fwd = v3(A.headF).sub(hc), upv = v3(A.headU).sub(hc), hs = fwd.length() / 0.2;
  fwd.normalize(); upv.normalize(); const side = new THREE.Vector3().crossVectors(upv, fwd).normalize();   // the cat's left
  const local = (x: number, y: number, z: number) => hc.clone().addScaledVector(side, x * hs).addScaledVector(upv, y * hs).addScaledVector(fwd, z * hs);
  // put a point (head-local x, y) onto the face: cast a ray back along -fwd onto the fur
  const ray = new THREE.Raycaster(), meshes: THREE.Object3D[] = [b.object];
  const onFace = (x: number, y: number, lift = 0.0025): [THREE.Vector3, THREE.Vector3] | null => {
    ray.set(local(x, y, 0.5), fwd.clone().negate()); ray.far = 0.8 * hs;
    const hit = ray.intersectObjects(meshes, true)[0]; if (!hit?.face) return null;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return [hit.point.clone().addScaledVector(n, lift), n];
  };
  const eyeR = 0.046 * hs;
  if (pose !== "curl") for (const s of ["L", "R"]) {
    const e = A["eye" + s], l = A["look" + s]; if (!e || !l) continue;
    const ec = v3(e), dir = v3(l).sub(ec).normalize();
    const g = new THREE.SphereGeometry(eyeR, 28, 18); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)); g.translate(ec.x, ec.y, ec.z);
    k.add(g, catEyeMat(p.eyes ?? c.eyes));
    // highlights: a big dot up and to the cat's left, a small one low on the other side (the same on both eyes)
    for (const [du, ds, rad] of [[0.5, 0.36, 0.2], [-0.36, -0.3, 0.09]] as const) {
      const d = dir.clone().addScaledVector(upv, du).addScaledVector(side, ds).normalize();
      const h = new THREE.SphereGeometry(eyeR * rad, 14, 10); h.scale(1, 0.35, 1);
      h.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); const at = ec.clone().addScaledVector(d, eyeR * 0.99); h.translate(at.x, at.y, at.z);
      k.add(h, catShine());
    }
  }
  const dark = paint(c.mouth, 0.6);
  if (pose === "curl") {
    // closed eyes: a soft downward curve on each side, where the eyes would be
    for (const sx of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 8; i++) { const t = -1 + i / 4, x = sx * 0.064 + t * 0.034, y = 0.0 - 0.014 * (1 - t * t); const q = onFace(x, y, 0.003); if (q) pts.push(q[0]); }
      if (pts.length > 4) k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0042 * hs, 5, false), dark);
    }
  }
  // the nose: a small rounded pink triangle, point down, on the end of the nose
  const nz = onFace(0, -0.04, 0.001);
  if (nz) {
    const sh = new THREE.Shape(), w = 0.026 * hs, h = 0.022 * hs, rr = 0.006 * hs;
    sh.moveTo(-w + rr, h * 0.5); sh.lineTo(w - rr, h * 0.5); sh.quadraticCurveTo(w, h * 0.5, w - rr * 0.8, h * 0.5 - rr * 0.9);
    sh.lineTo(rr * 0.6, -h * 0.5 + rr * 0.4); sh.quadraticCurveTo(0, -h * 0.5 - rr * 0.2, -rr * 0.6, -h * 0.5 + rr * 0.4);
    sh.lineTo(-w + rr * 0.8, h * 0.5 - rr * 0.9); sh.quadraticCurveTo(-w, h * 0.5, -w + rr, h * 0.5);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.008 * hs, bevelEnabled: true, bevelThickness: 0.004 * hs, bevelSize: 0.003 * hs, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, -0.008 * hs);
    const n = nz[1].clone().lerp(fwd, 0.5).normalize(), x = new THREE.Vector3().crossVectors(upv, n).normalize(), y = new THREE.Vector3().crossVectors(n, x);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, n).setPosition(nz[0]));
    k.add(g, once(`tp catnose ${c.nose}`, () => new THREE.MeshPhysicalMaterial({ color: c.nose, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 })));
  }
  // the mouth: a short line down from the nose that parts into a little "w"
  const mouth: [number, number][][] = [[[0, -0.052], [0, -0.066]], [[0, -0.066], [0.008, -0.073], [0.018, -0.072], [0.026, -0.066]], [[0, -0.066], [-0.008, -0.073], [-0.018, -0.072], [-0.026, -0.066]]];
  for (const line of mouth) {
    const pts = line.map(([x, y]) => onFace(x, y, 0.002)?.[0]).filter((q): q is THREE.Vector3 => !!q);
    if (pts.length >= 2) k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.0028 * hs, 4, false), dark);
  }
  // whiskers: five a side from the whisker pads, fanning out and drooping, fine and pale
  const WH = paint(c.whisk, 0.5), r = rng(seed + 9);
  for (const sd of [1, -1]) {
    const w0 = onFace(sd * 0.042, -0.07, 0); if (!w0) continue;
    const out = side.clone().multiplyScalar(sd);
    for (let i = 0; i < 5; i++) {
      const d = out.clone().multiplyScalar(0.9).addScaledVector(fwd, 0.2 + (r() - 0.5) * 0.25).addScaledVector(upv, 0.16 - i * 0.075).normalize(), L0 = (0.13 + r() * 0.04) * hs;
      const st = w0[0].clone().addScaledVector(upv, (0.01 - i * 0.005) * hs).addScaledVector(fwd, -0.004 * hs);
      const mid = st.clone().addScaledVector(d, L0 * 0.5), end = st.clone().addScaledVector(d, L0).addScaledVector(upv, -(0.018 + i * 0.005) * hs);
      k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([st, mid, end]), 6, 0.0026, 3, false), WH);
    }
  }
  const extra = k.build("cat face"); grp.add(extra);
  // the size goes on an inner group: whoever places the model sets the outer object's own scale
  const sc = p.size ?? 1, outer = new THREE.Group(); grp.scale.setScalar(sc); outer.add(grp);
  const anchors: Record<string, V3> = {};
  for (const [nm, v] of Object.entries(A)) anchors[nm] = [v[0] * sc, v[1] * sc, v[2] * sc];
  anchors.hold = pose === "curl" ? [0, 0.12 * sc, 0] : pose === "stand" ? [0, 0.5 * sc, 0] : [0, 0.32 * sc, 0];
  return { object: outer, anchors };
};
models.add("cat", (p, seed) => catModel(p as CatParams, seed));

// ================================================================ the fire family's fireplace, photo frames
export type FireplaceParams = {
  /** the chimney breast: width, height (up to the ceiling), how far it stands out of the wall; colour ("" = no plaster:
   *  the breast is bare brick) */ width?: number; height?: number; depth?: number; breast?: string;
  /** the raised stone hearth in front: [width, depth] (kept clear: it is a place to sit) */ hearth?: [number, number];
  stone?: string; stoneDark?: string; mantel?: string;
  /** logs on the grate, and how hot the embers under them glow (0 = a cold grate) */ logs?: boolean; glow?: number;
  /** a log basket and a stand of fire irons beside the hearth */ irons?: boolean;
};
/** a stone fireplace on a chimney breast: an arched firebox lined with sooty brick, a cast-iron grate with logs on a bed
 *  of embers, a dressed-stone surround, an oak beam mantel, a wide raised flagstone hearth in front, a log basket and
 *  fire irons to the sides. Faces +z; origin: the floor at the middle of the breast's front face (the wall is behind at
 *  z = -depth). Anchors: hearth (the middle of the hearth's top), fire (the middle of the grate), mantel (its top). */
export const fireplaceModel = (p: FireplaceParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed);
  const W = p.width ?? 7.4, H = p.height ?? 10.5, D = p.depth ?? 1.3, [hw, hd] = p.hearth ?? [9, 4];
  const ow = 3.4, oh = 2.5, oa = 3.05, sw = 5.9, sh = 4.5, glowK = p.glow ?? 0.8;
  const stoneM = stone(p.stone ?? "#d2c09e", p.stoneDark ?? "#9a8466", { courses: { rows: 8, width: [2.2, 3.4], rowVar: 0.05, joint: 0.12, round: 0.12, wobble: 0.02 }, scale: 2.4, seed: 31, strength: 2.2 });
  const flags = stone(p.stone ?? "#c4b292", p.stoneDark ?? "#8e7a5e", { cells: 5, scale: 4.5, seed: 33, strength: 1.6 });
  const soot = brick("#5a4038", { dark: "#2a1c18", mortar: "#2c2420", scale: 2.2, seed: 7 });
  const breastM = p.breast === "" ? brick("#a8664a", { dark: "#7a4432", mortar: "#b8aa98", scale: 3, seed: 9 }) : plaster(p.breast ?? "#ebdfca", { scale: 8 });
  const oak = wood(p.mantel ?? "#6a4428", { dark: "#3e2614", scale: 2, seed: 5 });
  const iron = metal("#2a2826", 0.55, 0.6), brass = shinyMetal("#d8b060", 0.3, 0.62, 0.8);
  // the arched opening as a notch in the bottom edge of each outline (a hole touching the edge does not triangulate):
  // up the left jamb, over the arch, down the right jamb, margin m outside the opening itself
  const arch = (m: number) => {
    const c = new THREE.QuadraticBezierCurve(new THREE.Vector2(-ow / 2 - m, oh), new THREE.Vector2(0, oa + m + (oa - oh) * 0.9), new THREE.Vector2(ow / 2 + m, oh));
    return [new THREE.Vector2(-ow / 2 - m, 0), ...c.getPoints(24), new THREE.Vector2(ow / 2 + m, 0)];
  };
  const slab = (w: number, h: number, m: number) => new THREE.Shape([new THREE.Vector2(-w / 2, 0), ...arch(m), new THREE.Vector2(w / 2, 0), new THREE.Vector2(w / 2, h), new THREE.Vector2(-w / 2, h)]);
  // the breast with the firebox cut through it, the sooty lining of the opening (a band round the arch), the back and floor of the firebox
  k.extrude(slab(W, H, 0.16), D, breastM, { pos: [0, 0, -D] }, 0, 16);
  k.extrude([new THREE.Shape([...arch(0.16), ...arch(0).reverse()])], D - 0.05, soot, { pos: [0, 0, -D + 0.05] }, 0, 16);
  k.box([ow + 0.4, oa + 0.6, 0.1], soot, { pos: [0, (oa + 0.6) / 2, -D + 0.1] });
  k.box([ow + 0.3, 0.2, D], flags, { pos: [0, 0.1, -D / 2] }, 0.02);
  // the dressed-stone surround and its keystone, the oak beam mantel on two small corbels
  k.extrude(slab(sw, sh, 0), 0.3, stoneM, { pos: [0, 0, 0] }, 0.03, 16);
  k.box([0.62, 0.72, 0.36], stoneM, { pos: [0, oa + 0.18, 0.03] }, 0.04);
  for (const sx of [-1, 1]) k.box([0.4, 0.34, 0.42], oak, { pos: [sx * (sw / 2 - 0.35), sh - 0.17, 0.2] }, 0.04);
  k.box([sw + 1.0, 0.4, 0.95], oak, { pos: [0, sh + 0.2, 0.22] }, 0.06);
  k.box([sw + 0.7, 0.1, 0.8], oak, { pos: [0, sh - 0.04, 0.17] }, 0.03);
  // the raised hearth: flagstones with a moulded edge, a step up of 0.22
  k.box([hw, 0.22, hd], flags, { pos: [0, 0.11, hd / 2] }, 0.05);
  // the grate: a cast-iron basket on legs, bars along the front, firedogs either side
  const gz = -D * 0.48;
  k.box([2.0, 0.07, 0.8], iron, { pos: [0, 0.42, gz] }, 0.02);
  for (let i = 0; i < 4; i++) k.cyl(0.03, 0.03, 2.1, iron, { pos: [0, 0.5 + i * 0.13, gz + 0.42], rot: [0, 0, 90] }, 8);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.box([0.08, 0.42, 0.08], iron, { pos: [sx * 0.92, 0.21, gz + sz * 0.36] }, 0.01);
    k.cyl(0.045, 0.06, 0.95, iron, { pos: [sx * 1.15, 0.47, gz + 0.38] }, 10); k.sphere(0.09, brass, { pos: [sx * 1.15, 0.98, gz + 0.38] }, 14, 10);
  }
  // logs on the grate, crossed, over a bed of glowing embers
  if (p.logs !== false) {
    const bark = wood("#4e3a2a", { dark: "#241a12", scale: 0.6, seed: 13, rough: 0.95 }), cut = paint("#b89068", 0.85), char = paint("#141110", 0.95);
    const L: [number, number, number, number, number][] = [[-0.12, 0.62, gz + 0.05, 8, 1.9], [0.1, 0.63, gz - 0.2, -6, 1.8], [0.05, 0.92, gz - 0.06, 22, 1.6]];
    for (const [x, y, z, yaw, len] of L) {
      const rad = 0.15 + r() * 0.04;
      k.cyl(rad, rad * 1.05, len, bark, { pos: [x, y, z], rot: [0, yaw, 90] }, 12);
      for (const e of [-1, 1]) { const a = THREE.MathUtils.degToRad(yaw), ex = x + Math.cos(a) * e * len / 2, ez = z - Math.sin(a) * e * len / 2;
        k.cyl(rad * 0.92, rad * 0.92, 0.02, glowK > 0 ? char : cut, { pos: [ex, y, ez], rot: [0, yaw, 90] }, 12); }
    }
    if (glowK > 0) {
      const ember = glow("#ff5a14", 1.4 * glowK), ember2 = glow("#ffb040", 1.8 * glowK);
      for (let i = 0; i < 26; i++) k.sphere(0.06 + r() * 0.07, r() < 0.3 ? ember2 : ember, { pos: [(r() - 0.5) * 1.7, 0.47 + r() * 0.06, gz + (r() - 0.5) * 0.6], scale: [1.4, 0.5, 1.2] }, 8, 6);
    } else for (let i = 0; i < 20; i++) k.sphere(0.06 + r() * 0.06, paint("#7a7672", 0.95), { pos: [(r() - 0.5) * 1.7, 0.46, gz + (r() - 0.5) * 0.6], scale: [1.4, 0.4, 1.2] }, 8, 6);
  }
  if (p.irons !== false) {
    // a wicker log basket to the left of the hearth, fire irons on a stand to the right
    const wick = cloth("#a07a48", { dark: "#6a4a28", scale: 0.25, seed: 4, pattern: "check", accent: "#8a6438" });
    const bx = -hw / 2 - 0.85, bz = 0.9;
    k.box([1.3, 0.85, 0.95], wick, { pos: [bx, 0.43, bz] }, 0.12);
    k.box([1.36, 0.08, 1.0], wood("#7a5a34", { scale: 1, seed: 6 }), { pos: [bx, 0.86, bz] }, 0.03);
    const bark2 = wood("#5a4434", { dark: "#2e2218", scale: 0.6, seed: 15, rough: 0.95 });
    for (let i = 0; i < 5; i++) k.cyl(0.13, 0.14, 1.25, bark2, { pos: [bx + (i % 3 - 1) * 0.32, 1.0 + Math.floor(i / 3) * 0.22, bz + (r() - 0.5) * 0.2], rot: [0, 8 * (r() - 0.5), 90] }, 10);
    const ix = hw / 2 + 0.6, iz = 0.8;
    k.cyl(0.2, 0.26, 0.08, iron, { pos: [ix, 0.04, iz] }, 16); k.cyl(0.035, 0.035, 2.3, iron, { pos: [ix, 1.2, iz] }, 8);
    k.cyl(0.05, 0.05, 0.6, iron, { pos: [ix, 2.1, iz], rot: [90, 0, 0] }, 8); k.sphere(0.07, brass, { pos: [ix, 2.38, iz] }, 12, 8);
    for (const [dx, dz, tip] of [[-0.12, 0.2, "poker"], [0.12, 0.15, "brush"], [0, -0.2, "shovel"]] as const) {
      k.cyl(0.025, 0.025, 1.9, iron, { pos: [ix + dx, 1.1, iz + dz] }, 6); k.sphere(0.06, brass, { pos: [ix + dx, 2.08, iz + dz] }, 10, 8);
      if (tip === "brush") k.cyl(0.07, 0.09, 0.3, paint("#2a2018", 0.95), { pos: [ix + dx, 0.2, iz + dz] }, 10);
      else if (tip === "shovel") k.box([0.22, 0.26, 0.03], iron, { pos: [ix + dx, 0.18, iz + dz] }, 0.01);
      else k.cyl(0.02, 0.02, 0.2, iron, { pos: [ix + dx + 0.05, 0.2, iz + dz], rot: [0, 0, 35] }, 6);
    }
  }
  return { object: k.build("fireplace"), anchors: { hearth: [0, 0.22, hd / 2], fire: [0, 0.75, gz], mantel: [0, sh + 0.4, 0.22] } };
};
models.add("fireplace", (p, seed) => fireplaceModel(p as FireplaceParams, seed));

export type PhotoFrameParams = {
  width?: number; height?: number; frame?: string;
  /** what the photograph shows: "family" (three by the sea), "couple" (a wedding, sepia), "kids" (two children on a
   *  green hill), "pip" (a little purple dragon), "portrait" (one face, sepia) */ photo?: "family" | "couple" | "kids" | "pip" | "portrait";
  /** standing on a strut (a table, a mantel) or flat on the wall */ stand?: boolean;
};
const photoMat = (kind: string, seed: number) => once(`tp photo ${kind} ${seed}`, () => {
  const Wc = 200, Hc = 250, { canvas, ctx } = makeCanvas(Wc, Hc), r = rng(seed), sepia = kind === "couple" || kind === "portrait";
  const sky = ctx.createLinearGradient(0, 0, 0, Hc);
  sky.addColorStop(0, sepia ? "#d8c4a0" : "#8ec0ea"); sky.addColorStop(0.55, sepia ? "#e8dcc0" : "#d8ecf6");
  sky.addColorStop(0.56, sepia ? "#a89070" : kind === "family" ? "#3e7aa8" : "#6aa04a"); sky.addColorStop(1, sepia ? "#7a6448" : kind === "family" ? "#e0d0a4" : "#4a8034");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, Wc, Hc);
  if (kind === "family") { ctx.fillStyle = "#e6d6aa"; ctx.fillRect(0, Hc * 0.72, Wc, Hc * 0.28); }
  const person = (x: number, s: number, shirt: string, skin: string, hair: string) => {
    const base = Hc * 0.9;
    ctx.fillStyle = "#3a3a4a"; ctx.fillRect(x - 13 * s, base - 40 * s, 11 * s, 40 * s); ctx.fillRect(x + 2 * s, base - 40 * s, 11 * s, 40 * s);
    ctx.fillStyle = shirt; ctx.fillRect(x - 15 * s, base - 82 * s, 30 * s, 44 * s); ctx.fillRect(x - 25 * s, base - 82 * s, 10 * s, 38 * s); ctx.fillRect(x + 15 * s, base - 82 * s, 10 * s, 38 * s);
    ctx.fillStyle = skin; ctx.fillRect(x - 10 * s, base - 104 * s, 20 * s, 22 * s);
    ctx.fillStyle = hair; ctx.fillRect(x - 11 * s, base - 108 * s, 22 * s, 7 * s);
    ctx.fillStyle = "#1a1414"; ctx.fillRect(x - 5 * s, base - 96 * s, 2.5 * s, 3 * s); ctx.fillRect(x + 3 * s, base - 96 * s, 2.5 * s, 3 * s);
  };
  if (kind === "family") { person(60, 1.1, "#c84a4a", "#f2c49a", "#4a3020"); person(105, 1.15, "#3a6aa8", "#e8b890", "#2a1e18"); person(146, 0.75, "#e8c040", "#f2c49a", "#6a4020"); }
  else if (kind === "couple") { person(78, 1.2, "#f4f0e6", "#e0c8a8", "#5a4430"); person(124, 1.25, "#2a2420", "#dcc4a4", "#3a2a1e"); }
  else if (kind === "kids") { person(72, 0.85, "#e86a8a", "#f2c49a", "#2a1e18"); person(126, 0.9, "#4aa06a", "#c89070", "#1a1414"); }
  else if (kind === "portrait") {
    ctx.fillStyle = "#5a4a38"; ctx.fillRect(40, 150, 120, 100); ctx.fillStyle = "#e4ccaa"; ctx.fillRect(62, 64, 76, 84); ctx.fillStyle = "#e8e4dc"; ctx.fillRect(58, 52, 84, 22);
    ctx.fillStyle = "#2a2018"; ctx.fillRect(80, 96, 8, 8); ctx.fillRect(112, 96, 8, 8); ctx.fillRect(86, 124, 28, 5);
  } else {
    ctx.fillStyle = "#a996e6"; ctx.beginPath(); ctx.ellipse(100, 170, 46, 40, 0, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.ellipse(100, 112, 40, 36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#c8f0e4"; ctx.beginPath(); ctx.ellipse(100, 180, 26, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#14101c"; for (const ex of [84, 116]) { ctx.beginPath(); ctx.arc(ex, 108, 11, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#ffffff"; for (const ex of [80, 112]) { ctx.beginPath(); ctx.arc(ex, 104, 3.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#f4ead2"; ctx.beginPath(); ctx.moveTo(78, 82); ctx.lineTo(84, 62); ctx.lineTo(90, 82); ctx.fill(); ctx.beginPath(); ctx.moveTo(110, 82); ctx.lineTo(116, 62); ctx.lineTo(122, 82); ctx.fill();
  }
  // a photographic finish: soft vignette and grain
  const v = ctx.createRadialGradient(Wc / 2, Hc / 2, Hc * 0.25, Wc / 2, Hc / 2, Hc * 0.7);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, sepia ? "rgba(60,40,20,0.45)" : "rgba(0,0,0,0.25)"); ctx.fillStyle = v; ctx.fillRect(0, 0, Wc, Hc);
  for (let i = 0; i < 1400; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},0.06)`; ctx.fillRect(r() * Wc, r() * Hc, 1, 1); }
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.35 });
});
/** a framed photograph: a moulded frame, a cream mount, the photo behind glass; standing on a strut (leaning back 12
 *  degrees) or flat. Faces +z. Origin: the middle of its bottom edge. */
export const photoFrameModel = (p: PhotoFrameParams, seed: number): Built => {
  const k = new Kit(), w = p.width ?? 0.8, h = p.height ?? 1.0, f = 0.09, kind = p.photo ?? "family";
  const fr = p.frame ? paint(p.frame, 0.45) : shinyMetal("#c8a050", 0.3, 0.6, 0.8);
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  for (const [sx, sy, px, py] of [[w, f, 0, f / 2], [w, f, 0, h - f / 2], [f, h, -w / 2 + f / 2, h / 2], [f, h, w / 2 - f / 2, h / 2]] as const) k.box([sx, sy, 0.07], fr, { pos: [px, py, 0] }, 0.02);
  k.box([w - 2 * f, h - 2 * f, 0.02], paint("#efe6d2", 0.8), { pos: [0, h / 2, -0.005] });
  k.add(new THREE.PlaneGeometry(w - 2 * f - 0.12, h - 2 * f - 0.14), photoMat(kind, seed % 5), { pos: [0, h / 2 + 0.01, 0.007] });
  k.box([w - 0.04, h - 0.04, 0.03], paint("#6a5a48", 0.8), { pos: [0, h / 2, -0.035] });
  if (p.stand !== false) k.box([0.12, h * 0.75, 0.025], paint("#6a5a48", 0.8), { pos: [0, h * 0.36, -0.2], rot: [-22, 0, 0] });
  const b = k.build("photoFrame"); inner.add(b);
  if (p.stand !== false) { inner.rotation.x = THREE.MathUtils.degToRad(-12); inner.position.z = 0.05; }
  return { object: g };
};
models.add("photoFrame", (p, seed) => photoFrameModel(p as PhotoFrameParams, seed));

// ================================================================ re-export helpers other files use
export { smooth as smoothStep, capEnv };
void hash01; void glass; void cloth; void roundRect;
