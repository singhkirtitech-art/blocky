// Growing things: the magic vine (a wall of them grows across the street and gets eaten by the dark wind) and the
// flowering plants that spring out of the cobbles (daisy, tulip, sunflower). Also the shared plant geometry used by the
// food models: tapered stems (taperTube), bent leaf blades (blade), a coil for tendrils, and basis() to aim a part.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, toTexture } from "../tex/textures";
import { Kit, type V3 } from "./kit";
import { speckled } from "./mats";
import { models, type Built } from "./registry";

// ---------------------------------------------------------------- shared geometry helpers
const v3 = (p: V3) => new THREE.Vector3(...p);

/** a smooth tube through the points whose radius follows radius(t), t = 0 at the first point, 1 at the last.
 *  Its own UVs run once around (u) and one unit per `uvLen` studs along (v), so a streaked texture follows the twist. */
export const taperTube = (pts: V3[], radius: (t: number) => number, seg = 32, radial = 8, uvLen = 1) => {
  const curve = new THREE.CatmullRomCurve3(pts.map(v3), false, "centripetal");
  const fr = curve.computeFrenetFrames(seg, false), len = curve.getLength();
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, p = curve.getPointAt(t), N = fr.normals[i], B = fr.binormals[i], r = Math.max(0.002, radius(t));
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const nx = c * N.x + s * B.x, ny = c * N.y + s * B.y, nz = c * N.z + s * B.z;
      pos.push(p.x + r * nx, p.y + r * ny, p.z + r * nz); nor.push(nx, ny, nz); uv.push(j / radial, (t * len) / uvLen);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
};

export type BladeOpts = {
  /** length along +Y and full width (studs) */ len: number; width: number;
  /** half-width profile along the blade, v 0 (base) .. 1 (tip), in 0..1 */ shape?: (v: number) => number;
  /** fold along the midrib: edges rise toward +Z by cup * half-width */ cup?: number;
  /** bend of the whole blade over its length toward its upper face (+, cupping) or away from it (-, drooping), radians */ curl?: number;
  /** wavy edge: height (studs) and number of waves along each side */ ruffle?: number; waves?: number;
  /** twist about the midrib from base to tip, radians */ twist?: number;
  nu?: number; nv?: number; seed?: number;
};
const DEFAULT_SHAPE = (v: number) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.75)), 0.8);
/** a leaf blade or petal: grows along +Y from the origin (where its stalk joins), upper face toward +Z.
 *  UVs: u across (0 left edge .. 1 right edge), v along (0 base .. 1 tip), for a vein texture. Double-sided materials. */
export const blade = (o: BladeOpts) => {
  const nu = o.nu ?? 4, nv = o.nv ?? 7, shape = o.shape ?? DEFAULT_SHAPE, cup = o.cup ?? 0.3, curl = o.curl ?? 0.4, ruf = o.ruffle ?? 0, waves = o.waves ?? 3;
  const r = rng(o.seed ?? 1), ph = [r() * 6.3, r() * 6.3];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nv; i++) {
    const v = i / nv, hw = (shape(v) * o.width) / 2, tw = (o.twist ?? 0) * v;
    // the midrib follows an arc of total angle `curl`
    const ang = curl * v, s = v * o.len;
    const my = Math.abs(curl) < 1e-4 ? s : (Math.sin(ang) / curl) * o.len, mz = Math.abs(curl) < 1e-4 ? 0 : ((1 - Math.cos(ang)) / curl) * o.len;
    for (let j = 0; j <= 2 * nu; j++) {
      const u = j / nu - 1, au = Math.abs(u);
      let x = u * hw, z = cup * Math.pow(au, 1.6) * hw;
      if (ruf) z += ruf * Math.pow(au, 2.5) * Math.sin(v * waves * Math.PI * 2 + ph[u < 0 ? 0 : 1] + au * 2) * Math.min(1, v * 4);
      // twist about the midrib, then lay the cross-section on the curled midrib (its normal turns with the curl)
      const cx = x * Math.cos(tw) - z * Math.sin(tw), cz = x * Math.sin(tw) + z * Math.cos(tw);
      pos.push(cx, my - cz * Math.sin(ang), mz + cz * Math.cos(ang));
      uv.push((u + 1) / 2, v);
    }
  }
  const row = 2 * nu + 1;
  for (let i = 0; i < nv; i++) for (let j = 0; j < 2 * nu; j++) { const a = i * row + j, b = a + row; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

/** a placement matrix: the part's +Y goes along `dir`, its +Z toward `face` (made square to dir), then scale */
export const basis = (pos: V3 | THREE.Vector3, dir: V3 | THREE.Vector3, face: V3 | THREE.Vector3 = [0, 1, 0], scale = 1) => {
  const y = (Array.isArray(dir) ? v3(dir) : dir.clone()).normalize();
  let f = Array.isArray(face) ? v3(face) : face.clone();
  if (Math.abs(f.clone().normalize().dot(y)) > 0.98) f = new THREE.Vector3(1, 0, 0);
  const x = new THREE.Vector3().crossVectors(y, f).normalize(), z = new THREE.Vector3().crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x.multiplyScalar(scale), y.multiplyScalar(scale), z.multiplyScalar(scale));
  m.setPosition(Array.isArray(pos) ? v3(pos) : pos);
  return m;
};

/** points of a tendril: leaves `from` along `dir`, then winds into a shrinking coil */
export const coilPoints = (from: V3, dir: V3, len: number, turns: number, r0: number, seed: number): V3[] => {
  const d = v3(dir).normalize(), side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0.01)).normalize(), up = new THREE.Vector3().crossVectors(side, d).normalize();
  const pts: V3[] = [], n = Math.round(10 + turns * 10), q = rng(seed)() * 6.3;
  for (let i = 0; i <= n; i++) {
    const t = i / n, rr = r0 * (1 - 0.75 * t) * Math.min(1, t * 3), a = q + t * turns * Math.PI * 2;
    const p = v3(from).addScaledVector(d, len * (1 - Math.pow(1 - t, 1.6))).addScaledVector(side, Math.cos(a) * rr).addScaledVector(up, Math.sin(a) * rr - t * t * len * 0.25);
    pts.push([p.x, p.y, p.z]);
  }
  return pts;
};

// ---------------------------------------------------------------- textures drawn in code
const texCache = new Map<string, THREE.Material>();
const onceMat = <M extends THREE.Material>(key: string, make: () => M): M => (texCache.get(key) as M) ?? (texCache.set(key, make()).get(key) as M);
const col = (c: string) => new THREE.Color(c);
const css = (c: THREE.Color) => "#" + c.getHexString();

/** a leaf with a pale midrib, paired side veins and a darker rim, drawn for blade() UVs (u across, v along) */
export const veinedLeaf = (color: string, o: { rib?: string; veins?: number; rim?: number; rough?: number; seed?: number; sheen?: number; net?: boolean } = {}) =>
  onceMat(`veinleaf ${color} ${JSON.stringify(o)}`, () => {
    const W = 128, H = 256, { canvas, ctx } = makeCanvas(W, H), base = col(color), r = rng(o.seed ?? 3);
    const rib = col(o.rib ?? css(base.clone().lerp(new THREE.Color("#e8f0c8"), 0.38)));
    const grd = ctx.createLinearGradient(0, 0, W, 0), rim = base.clone().multiplyScalar(1 - (o.rim ?? 0.3));
    grd.addColorStop(0, css(rim)); grd.addColorStop(0.3, css(base)); grd.addColorStop(0.5, css(base.clone().multiplyScalar(1.08))); grd.addColorStop(0.7, css(base)); grd.addColorStop(1, css(rim));
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) { // mottling
      ctx.fillStyle = css(base.clone().multiplyScalar(0.85 + r() * 0.3)); ctx.globalAlpha = 0.18;
      ctx.beginPath(); ctx.arc(r() * W, r() * H, 2 + r() * 6, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.strokeStyle = css(rib); ctx.lineCap = "round";
    // canvas y runs down, texture v runs up: the base (v = 0) is the canvas bottom
    ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.lineTo(W / 2, 4); ctx.stroke();
    const n = o.veins ?? 7;
    for (let i = 0; i < n; i++) {
      const y = H - (H * (i + 0.6)) / (n + 0.5), w = 3.2 - (i / n) * 1.8;
      for (const s of [-1, 1]) {
        ctx.lineWidth = w; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(W / 2, y);
        ctx.quadraticCurveTo(W / 2 + s * W * 0.22, y - H * 0.04, W / 2 + s * W * 0.47, y - H * 0.12); ctx.stroke();
        if (o.net) for (let k = 0; k < 3; k++) { // finer veins branching off
          const t = 0.3 + k * 0.22, bx = W / 2 + s * W * 0.47 * t, by = y - H * 0.12 * t * t;
          ctx.lineWidth = 1.2; ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + s * 10, by + 14 + r() * 8); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: o.rough ?? 0.55, side: THREE.DoubleSide, emissive: new THREE.Color(o.sheen ? color : "#000000"), emissiveIntensity: o.sheen ?? 0 });
  });

/** a stem or vine bark: fibrous streaks along the stem (tube v), drawn for taperTube() UVs */
export const stemBark = (color: string, o: { dark?: string; light?: string; seed?: number; rough?: number } = {}) =>
  onceMat(`stembark ${color} ${JSON.stringify(o)}`, () => {
    const W = 128, H = 256, { canvas, ctx } = makeCanvas(W, H), base = col(color), r = rng(o.seed ?? 5);
    const dk = col(o.dark ?? css(base.clone().multiplyScalar(0.6))), lt = col(o.light ?? css(base.clone().multiplyScalar(1.3)));
    ctx.fillStyle = color; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) { // fibres running along the stem, gently wavy
      const x0 = r() * W, w = 1 + r() * 3.5, c = r() < 0.6 ? dk : lt;
      ctx.strokeStyle = css(c); ctx.globalAlpha = 0.25 + r() * 0.45; ctx.lineWidth = w; ctx.beginPath();
      for (let y = 0; y <= H; y += 16) { const x = x0 + Math.sin(y * 0.05 + i) * 2; if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      ctx.beginPath(); for (let y = 0; y <= H; y += 16) { const x = x0 - W + Math.sin(y * 0.05 + i) * 2; if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); // wrap
    }
    for (let i = 0; i < 14; i++) { // little nodes / scars
      ctx.globalAlpha = 0.5; ctx.fillStyle = css(dk); ctx.beginPath(); ctx.ellipse(r() * W, r() * H, 3 + r() * 4, 1.5 + r() * 2, 0, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: o.rough ?? 0.72 });
  });

/** plain double-sided petal colour with a pale base flush (petal blade UVs) */
export const petalMat = (color: string, base?: string, rough = 0.5) =>
  onceMat(`petal ${color} ${base}`, () => {
    const { canvas, ctx } = makeCanvas(64, 128), c = col(color);
    const grd = ctx.createLinearGradient(0, 128, 0, 0);
    grd.addColorStop(0, base ?? css(c.clone().multiplyScalar(0.8))); grd.addColorStop(0.35, color); grd.addColorStop(1, css(c.clone().multiplyScalar(1.04)));
    ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 128);
    ctx.strokeStyle = css(c.clone().multiplyScalar(0.86)); ctx.globalAlpha = 0.5; ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.moveTo(32, 128); ctx.quadraticCurveTo(32 + (i - 3) * 6, 70, 32 + (i - 3) * 9, 6); ctx.stroke(); } // fine veins
    ctx.globalAlpha = 1;
    return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: rough, side: THREE.DoubleSide });
  });

// ---------------------------------------------------------------- vine
export type VineParams = {
  /** height of the main stem (5.5 to 7.5 in the wall) */ height?: number;
  /** how far side shoots reach left and right (the wall spaces vines 1.6 apart; the default 1.25 makes them interlace) */ spread?: number;
  /** leaf density, 1 = normal */ leaves?: number;
  stem?: string; leaf?: string; young?: string;
};
const IVY = (v: number) => (v < 0.3 ? 0.62 + 0.38 * Math.sin((v / 0.3) * Math.PI / 2) : Math.pow(Math.cos(((v - 0.3) / 0.7) * Math.PI / 2), 0.85));

/** one thick, twisting magic vine: a main stem with a thinner stem braided around it, side shoots that reach out to
 *  its neighbours, heart-shaped veined leaves on stalks, leaf clusters, coiled tendrils and a curled tip.
 *  Origin: where it comes out of the ground. Grows along +Y; the wall faces +Z. */
export const vineModel = (p: VineParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), H = p.height ?? 6.5, spread = p.spread ?? 1.25, dens = p.leaves ?? 1;
  const bark = stemBark(p.stem ?? "#62903a", { dark: "#34541c", light: "#9cc060", seed: 5 });
  const bark2 = stemBark("#6a9a3a", { dark: "#3a5e1e", light: "#a2c862", seed: 6 });
  const LEAF = veinedLeaf(p.leaf ?? "#3a9a38", { veins: 6, rim: 0.3, seed: 3, net: true });
  const YOUNG = veinedLeaf(p.young ?? "#6cc044", { veins: 5, rim: 0.25, seed: 4 });
  const leafGeos = [0, 1, 2].map((i) => blade({ len: 1, width: 0.95, shape: IVY, cup: 0.25 + i * 0.1, curl: -(0.35 + i * 0.25), twist: (i - 1) * 0.3, ruffle: 0.02, waves: 2, nu: 4, nv: 6, seed: seed + i }));
  const ph = r() * Math.PI * 2, turns = 1.1 + r() * 0.6, lean = (r() - 0.5) * 0.5;
  // main stem: a slow helix that leans and wanders, thick at the root, then a curled tip like a fiddlehead
  const axis = (t: number): V3 => [Math.sin(t * Math.PI * 1.3 + ph) * 0.28 + lean * t, t * H, Math.cos(t * Math.PI * 0.9 + ph) * 0.12];
  const main: V3[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, a = ph + t * turns * Math.PI * 2, rr = 0.16 * (1 - 0.5 * t), c = axis(t);
    main.push([c[0] + Math.cos(a) * rr, c[1], c[2] + Math.sin(a) * rr]);
  }
  const top = main[main.length - 1], tipDir = r() < 0.5 ? 1 : -1;
  for (let i = 1; i <= 7; i++) { // the curl: a shrinking spiral rolling over the top
    const a = (i / 7) * Math.PI * 1.7, rr = 0.42 * (1 - i / 9);
    main.push([top[0] + tipDir * Math.sin(a) * rr, top[1] + (1 - Math.cos(a)) * rr * 0.9 - (i > 4 ? (i - 4) * 0.04 : 0), top[2] + 0.05 * i]);
  }
  const mainR = (t: number) => 0.24 * Math.pow(1 - t, 0.75) + 0.025 + (t < 0.04 ? (0.04 - t) * 3 : 0); // flares at the root
  k.add(taperTube(main, mainR, 110, 10, 0.8), bark);
  const mainCurve = new THREE.CatmullRomCurve3(main.map(v3), false, "centripetal");
  // a thinner stem braided around the main one, and a third that gives up halfway
  for (const [frac, r0, phase] of [[0.86, 0.1, Math.PI], [0.55, 0.07, Math.PI * 0.4]] as const) {
    const pts: V3[] = [];
    for (let i = 0; i <= 22; i++) {
      const t = (i / 22) * frac, c = mainCurve.getPointAt(t * 0.78), a = phase + ph + t * (turns + 2.2) * Math.PI * 2, rr = mainR(t * 0.78) + r0 * 0.7;
      pts.push([c.x + Math.cos(a) * rr, c.y, c.z + Math.sin(a) * rr]);
    }
    k.add(taperTube(pts, (t) => r0 * (1 - 0.7 * t) + 0.015, 70, 7, 0.8), bark2);
  }
  // roots: short buttresses spreading into the ground
  for (let i = 0; i < 4; i++) {
    const a = ph + i * 1.6 + r() * 0.5, len = 0.4 + r() * 0.35;
    k.add(taperTube([[0, 0.35, 0], [Math.cos(a) * len * 0.5, 0.12, Math.sin(a) * len * 0.5], [Math.cos(a) * len, -0.05, Math.sin(a) * len]], (t) => 0.13 * (1 - t) + 0.02, 10, 6), bark);
  }
  // leaves on stalks: aimed outward from the stem, mostly toward the front and the sides; size grows lower down
  const leafAt = (at: THREE.Vector3, out: THREE.Vector3, size: number, young: boolean) => {
    const o = out.clone().setY(0).normalize(), stalk = 0.12 + size * 0.25;
    const tipDirection = o.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.35 + r() * 0.5, 0)).normalize();
    const end = at.clone().addScaledVector(o, stalk).add(new THREE.Vector3(0, stalk * 0.4, 0));
    k.add(taperTube([[at.x, at.y, at.z], [(at.x + end.x) / 2, (at.y + end.y) / 2 + 0.04, (at.z + end.z) / 2], [end.x, end.y, end.z]], (t) => 0.022 * (1 - 0.4 * t), 5, 4), bark2);
    // the blade hangs from the stalk end, face turned out and a little up
    const face = o.clone().add(new THREE.Vector3(0, 0.6, 0)).normalize();
    const drop = tipDirection.clone().add(new THREE.Vector3(0, -0.55 - r() * 0.4, 0)).normalize();
    k.add(leafGeos[Math.floor(r() * 3)], young ? YOUNG : LEAF, basis(end, drop, face, size));
  };
  const nLeaves = Math.round(H * 5 * dens);
  for (let i = 0; i < nLeaves; i++) {
    const t = 0.06 + (i / nLeaves) * 0.86 + r() * 0.02, c = mainCurve.getPointAt(Math.min(0.95, t * 0.8));
    const a = i * 2.4 + r() * 0.8, out = new THREE.Vector3(Math.cos(a) * 1.3, 0, Math.sin(a) * 0.8 + 0.35);
    leafAt(c.clone().add(out.clone().normalize().multiplyScalar(mainR(t * 0.8) * 0.8)), out, (0.48 + r() * 0.22) * (1.15 - t * 0.45), t > 0.75);
  }
  // side shoots reaching out past the neighbours (the wall spaces vines 1.6 apart), weaving in front of and behind
  // them, carrying leaves and ending in a tendril coil
  const shoots = 6;
  for (let i = 0; i < shoots; i++) {
    const t0 = 0.1 + (i / shoots) * 0.72 + r() * 0.05, s = i % 2 ? 1 : -1, c = mainCurve.getPointAt(t0 * 0.8);
    const reach = spread * (0.95 + r() * 0.5), up = 0.5 + r() * 0.9, zf = (r() - 0.4) * 0.7;
    const pts: V3[] = [[c.x, c.y, c.z], [c.x + s * reach * 0.3, c.y + up * 0.55, c.z + zf * 0.6], [c.x + s * reach * 0.6, c.y + up, c.z + zf],
      [c.x + s * reach * 0.85, c.y + up * 0.85, c.z - zf * 0.3], [c.x + s * reach, c.y + up * 0.45, c.z - zf * 0.5]];
    k.add(taperTube(pts, (t) => 0.1 * (1 - 0.65 * t) + 0.016, 34, 6, 0.8), bark2);
    const sc = new THREE.CatmullRomCurve3(pts.map(v3));
    const nl = Math.round(7 * dens);
    for (let j = 1; j <= nl; j++) {
      const q = sc.getPointAt(j / (nl + 1)), a = r() * Math.PI * 2;
      leafAt(q, new THREE.Vector3(s * 0.4 + Math.cos(a) * 0.6, 0, Math.sin(a) * 0.7 + 0.5), 0.42 + r() * 0.16, j > nl - 2);
    }
    k.add(taperTube(coilPoints(pts[4], [s * 0.6, 0.5, 0.2], 0.55, 2.6, 0.12, seed + i * 7), (t) => 0.026 * (1 - 0.6 * t), 40, 4), bark2);
  }
  // free tendrils from the main stem
  for (let i = 0; i < 3; i++) {
    const t = 0.3 + i * 0.22 + r() * 0.05, c = mainCurve.getPointAt(t * 0.8), s = r() < 0.5 ? -1 : 1;
    k.add(taperTube(coilPoints([c.x, c.y, c.z], [s * 0.8, 0.6, 0.3], 0.5, 2.2, 0.1, seed + 40 + i), (t2) => 0.02 * (1 - 0.6 * t2), 32, 4), bark2);
  }
  // leaf clusters: rosettes of leaves bunched where shoots leave the stem, so the wall reads as a solid green mass
  for (let i = 0; i < 3; i++) {
    const t = 0.3 + i * 0.22 + r() * 0.06, c = mainCurve.getPointAt(t * 0.8), n = 7 + Math.floor(r() * 3);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + r() * 0.4, out = new THREE.Vector3(Math.cos(a) * 1.4, 0, Math.sin(a) * 0.9 + 0.5);
      leafAt(c.clone().add(new THREE.Vector3(0, (r() - 0.5) * 0.3, 0)), out, 0.5 + r() * 0.2, false);
    }
  }
  // a few thorns down the main stem
  const THORN = stemBark("#2c3a16", { dark: "#141c0a", seed: 8 });
  for (let i = 0; i < 16; i++) {
    const t = 0.05 + (i / 16) * 0.7, c = mainCurve.getPointAt(t * 0.8), a = i * 2.1 + r(), d = new THREE.Vector3(Math.cos(a), 0.45, Math.sin(a)).normalize();
    k.add(new THREE.ConeGeometry(0.035, 0.13, 5), THORN, basis(c.clone().addScaledVector(d, mainR(t * 0.8) + 0.04), d));
  }
  return { object: k.build("vine"), anchors: { top: [top[0], top[1], top[2]] } };
};
models.add("vine", (p, seed) => vineModel(p as VineParams, seed));

// ---------------------------------------------------------------- flowering plant
export type FlowerParams = {
  kind?: "daisy" | "tulip" | "sunflower";
  /** stem height to the base of the flower head; the head is centred on (0, height, 0) */ height?: number;
  /** petal colour (daisy white, tulip red/pink/yellow, sunflower yellow) */ petals?: string;
  /** which parts: "all" (default), "stem" (stem, leaves, earth mound), "head" (only the flower, built around the origin,
   *  for a separate item placed at [x, height, z] that pops open after the stem has grown) */ part?: "all" | "stem" | "head";
  /** how far the head nods toward +Z, degrees (default by kind) */ nod?: number;
};

const earthMound = (k: Kit, r: () => number, R: number) => {
  // broken earth pushed up between the setts where the plant burst through
  const soil = speckled("#5a4030", "#2e2018", { scale: 0.8, seed: 31, cells: 12 });
  k.lathe([[0, 0], [R, 0], [R * 0.8, R * 0.18], [R * 0.45, R * 0.34], [R * 0.15, R * 0.4], [0, 0.4 * R]], soil, undefined, 14);
  for (let i = 0; i < 6; i++) { // clods
    const a = r() * Math.PI * 2, d = R * (0.6 + r() * 0.6), s = R * (0.12 + r() * 0.1);
    k.box([s * 1.4, s, s * 1.2], soil, { pos: [Math.cos(a) * d, s * 0.35, Math.sin(a) * d], rot: [r() * 40, r() * 90, r() * 40] }, s * 0.35);
  }
};

/** a daisy, tulip or sunflower: a stem with leaves out of a little mound of earth, and a modelled flower head.
 *  Origin: the ground at the stem's foot; the head sits at (0, height, 0) facing +Z (nodding up). Anchor "head". */
export const flowerModel = (p: FlowerParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), kind = p.kind ?? "daisy", H = p.height ?? (kind === "sunflower" ? 3.2 : 2.4), part = p.part ?? "all";
  const G = stemBark(kind === "sunflower" ? "#4f7a2a" : "#3f8a32", { dark: "#24501c", light: "#7cb84a", seed: 9 });
  const LEAF = veinedLeaf(kind === "sunflower" ? "#3e7a26" : kind === "tulip" ? "#4a8a48" : "#3f8a32", { veins: kind === "tulip" ? 0 : 6, rim: 0.25, seed: 12, net: kind === "sunflower" });
  const sr = kind === "sunflower" ? 0.11 : kind === "tulip" ? 0.06 : 0.045;
  const nod = ((p.nod ?? (kind === "sunflower" ? 35 : kind === "daisy" ? 40 : 8)) * Math.PI) / 180;
  if (part !== "head") {
    // stem: a gentle S that returns to the axis at the top so a separate head item can sit on (0, H, 0)
    const sw = (r() - 0.5) * 0.35, pts: V3[] = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([Math.sin(t * Math.PI) * sw, t * H, Math.sin(t * Math.PI * 2) * 0.08 + Math.sin(t * Math.PI) * 0.06]); }
    k.add(taperTube(pts, (t) => sr * (1.25 - 0.45 * t), 40, 8, 0.6), G);
    const curve = new THREE.CatmullRomCurve3(pts.map(v3));
    earthMound(k, r, kind === "sunflower" ? 0.5 : 0.38);
    if (kind === "tulip") { // long strap leaves from the base, wrapping the stem and arching out
      for (let i = 0; i < 3; i++) {
        const a = ph3(i, r), g = blade({ len: H * (0.5 + r() * 0.15), width: 0.36, shape: (v) => Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.08)), 0.6), cup: 0.55, curl: -(0.9 + r() * 0.3), twist: 0.4, nu: 3, nv: 8, seed: seed + i });
        k.add(g, LEAF, basis([Math.cos(a) * 0.05, 0.12, Math.sin(a) * 0.05], [Math.cos(a) * 0.18, 1, Math.sin(a) * 0.18], [-Math.cos(a), 0, -Math.sin(a)]));
      }
    } else {
      const n = kind === "sunflower" ? 5 : 6;
      for (let i = 0; i < n; i++) {
        const t = kind === "sunflower" ? 0.18 + (i / n) * 0.62 : i < 4 ? 0.02 : 0.3 + (i - 4) * 0.2; // daisies keep a rosette at the base
        const c = curve.getPointAt(t), a = i * 2.4 + r() * 0.5, o = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        const size = kind === "sunflower" ? 1.0 - t * 0.4 : i < 4 ? 0.55 : 0.4;
        const shape = kind === "sunflower" ? IVY : (v: number) => Math.pow(Math.sin(Math.PI * Math.pow(v, 0.6)), 1.2);
        const g = blade({ len: 1, width: kind === "sunflower" ? 0.85 : 0.32, shape, cup: 0.3, curl: -0.7, ruffle: kind === "sunflower" ? 0.03 : 0.01, nu: 4, nv: 7, seed: seed + 20 + i });
        const stalk = kind === "sunflower" ? 0.25 : 0.02, end = c.clone().addScaledVector(o, stalk + sr).add(new THREE.Vector3(0, stalk * 0.5, 0));
        if (stalk > 0.05) k.add(taperTube([[c.x, c.y, c.z], [end.x, end.y, end.z]], () => 0.03, 4, 5), G);
        k.add(g, LEAF, basis(end, o.clone().add(new THREE.Vector3(0, i < 4 && kind === "daisy" ? 0.25 : 0.55, 0)), new THREE.Vector3(0, 1, 0).addScaledVector(o, -0.3), size));
      }
    }
  }
  if (part !== "stem") {
    // the head is built facing +Y around the origin, then nodded toward +Z and lifted to the stem top
    const place = new THREE.Matrix4().makeRotationX(nod).setPosition(0, part === "head" ? 0 : H, 0);
    const at = (m?: THREE.Matrix4) => place.clone().multiply(m ?? new THREE.Matrix4());
    const lathe = (prof: [number, number][], m: THREE.Material, seg = 28, planar = 0) => {
      const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), seg);
      if (planar) planarUv(g, planar);
      k.add(g, m, at());
    };
    const sepal = paintLeaf("#3f7a2a");
    if (kind === "daisy") {
      const P = petalMat(p.petals ?? "#f6f4ee", "#e8e2c8"), D = floretDisc("#f2c230", "#c07a10", "#8a5208", 0.17);
      lathe([[0, -0.08], [0.1, -0.06], [0.16, -0.02], [0.17, 0.02], [0.14, 0.07], [0.08, 0.1], [0, 0.11]], D, 24, 0.17);
      lathe([[0, -0.16], [0.05, -0.15], [0.14, -0.06], [0.17, -0.02], [0, -0.02]], sepal, 16);
      const n = 22;
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) {
        const a = ((i + ring * 0.5) / n) * Math.PI * 2 + (r() - 0.5) * 0.08, len = 0.42 + r() * 0.08 - ring * 0.05;
        const g = blade({ len, width: 0.1, shape: (v) => Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.15)), 0.5), cup: 0.4, curl: -0.4 - r() * 0.3, nu: 2, nv: 5, seed: i });
        k.add(g, P, at(basis([Math.cos(a) * 0.13, 0.01 - ring * 0.02, Math.sin(a) * 0.13], [Math.cos(a), 0.12 + ring * 0.12, Math.sin(a)], [0, 1, 0])));
      }
    } else if (kind === "sunflower") {
      const P = petalMat(p.petals ?? "#f6c21c", "#e08a10"), D = floretDisc("#2a1406", "#6a4016", "#a8701e", 0.46);
      lathe([[0, -0.05], [0.42, -0.04], [0.46, 0.0], [0.44, 0.05], [0.3, 0.1], [0.14, 0.12], [0, 0.125]], D, 40, 0.46);
      lathe([[0, -0.22], [0.1, -0.2], [0.34, -0.12], [0.46, -0.04], [0.47, -0.01], [0, -0.01]], sepal, 28);
      for (let i = 0; i < 18; i++) { // green bracts behind the petals
        const a = (i / 18) * Math.PI * 2 + 0.1, g = blade({ len: 0.26, width: 0.12, cup: 0.3, curl: -0.3, nu: 2, nv: 4, seed: 70 + i });
        k.add(g, sepal, at(basis([Math.cos(a) * 0.4, -0.08, Math.sin(a) * 0.4], [Math.cos(a), -0.15, Math.sin(a)], [0, 1, 0])));
      }
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 20; i++) {
        const a = ((i + ring * 0.5) / 20) * Math.PI * 2 + (r() - 0.5) * 0.1, len = 0.5 + r() * 0.12 - ring * 0.06;
        const g = blade({ len, width: 0.19, shape: (v) => Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.08)), 0.7), cup: 0.35, curl: -0.3 + r() * 0.5, twist: (r() - 0.5) * 0.6, nu: 2, nv: 5, seed: 90 + i });
        k.add(g, P, at(basis([Math.cos(a) * 0.42, 0.02 - ring * 0.03, Math.sin(a) * 0.42], [Math.cos(a), 0.08 + ring * 0.12, Math.sin(a)], [0, 1, 0])));
      }
    } else { // tulip: six cupped petals, three outer and three inner, closing in at the lips
      const P = petalMat(p.petals ?? "#e8384a", "#a81830");
      lathe([[0, -0.12], [0.08, -0.1], [0.1, -0.02], [0.06, 0.04], [0, 0.05]], sepal, 14);
      for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 3; i++) {
        const a = ((i + ring * 0.5) / 3) * Math.PI * 2, g = blade({ len: 0.62 - ring * 0.04, width: 0.42, shape: (v) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.88)), 0.55), cup: 0.9, curl: 0.55, nu: 4, nv: 8, seed: 50 + i + ring * 3 });
        // the petal's upper (concave) face looks in at the axis, so the six close into a cup
        k.add(g, P, at(basis([Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06], [Math.cos(a) * 0.32, 1, Math.sin(a) * 0.32], [-Math.cos(a), 0.2, -Math.sin(a)])));
      }
    }
  }
  return { object: k.build("flower"), anchors: { head: [0, H, 0] } };
};
models.add("flowerPlant", (p, seed) => flowerModel(p as FlowerParams, seed));
const ph3 = (i: number, r: () => number) => (i / 3) * Math.PI * 2 + r() * 0.6;
const paintLeaf = (color: string) => onceMat(`paintleaf ${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide }));
/** UVs projected straight down (x, z) over a disc of radius R: the texture's centre is the disc's centre */
export const planarUv = (g: THREE.BufferGeometry, R: number) => {
  const p = g.getAttribute("position"), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / (2 * R) + 0.5; uv[i * 2 + 1] = -p.getZ(i) / (2 * R) + 0.5; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
};
/** a composite flower's disc: florets packed in golden-angle spirals, `centre` colour in the middle, `rim` toward the edge */
const floretDisc = (bg: string, centre: string, rim: string, R: number) => onceMat(`floret ${bg} ${centre} ${rim} ${R}`, () => {
  const S = 256, { canvas, ctx } = makeCanvas(S), N = Math.round(R * 2600);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
  const a = new THREE.Color(centre), b = new THREE.Color(rim);
  for (let i = 0; i < N; i++) {
    const t = Math.sqrt(i / N), ang = i * 2.39996, x = S / 2 + Math.cos(ang) * t * S * 0.5, y = S / 2 + Math.sin(ang) * t * S * 0.5;
    const c = a.clone().lerp(b, t * t);
    ctx.fillStyle = "#" + c.getHexString(); ctx.beginPath(); ctx.arc(x, y, (S * 0.45) / Math.sqrt(N) + 0.5, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.arc(x + 0.8, y + 0.8, 0.9, 0, 7); ctx.fill();
  }
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.85 });
});
