// The old stone chapel on the hill of "Don't Answer The Midnight Knock", and the furniture of its hill, modelled by hand:
//   chapel     rubble walls on a moulded plinth, dressed quoins, stepped buttresses, round-arched windows with leaded
//              glass glowing faintly warm, a projecting portal (two orders, hood mould) round a heavy oak door with iron
//              strap hinges, studs and a ring, worn stone steps, gable walls with coping stones and kneelers, a bell-cote
//              with its bell and an iron cross, a stone-slate roof under a heavy blanket of snow with icicles, an apse.
//   snowPine   a spruce: tapered trunk, whorls of drooping branches (each a fan of needles) carrying pads of snow
//   snowRock   a broken boulder with snow lying on its upper faces
//   lychgate   the roofed gateway at the top of the path: oak posts on stone, braces, a snow-laden roof, open gates, a lantern
//   plus the pieces the hill set sweeps along the path: a dry-stone wall with cock-and-hen coping under snow.
// Units are studs (an avatar is 5 tall). Deterministic: variation comes from the seed.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, toTexture } from "../tex/textures";
import { noiseField, reliefMaterial, type Field } from "../tex/relief";
import { Kit, arch, type V3, type Xf } from "./kit";
import { glass, metal, paint, roofTiles, snow, stone, wood } from "./mats";
import { capEnv, surface, sweep } from "./props";
import { annulus, archFrame, bellModel, onFace, spandrel } from "./tower";
import { lanternModel } from "./doors";
import { models, type Built } from "./registry";

const D2R = Math.PI / 180;
const cache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (cache.get(key) as M) ?? (cache.set(key, make()).get(key) as M);

// ---------------------------------------------------------------- materials
/** the chapel's walls: old coursed rubble, grey-brown, deep joints */
/** a little moonlight bounced off the snow, so stone in the shade of the key light still shows its texture */
const lift = (key: string, m: THREE.Material, c: string) => once(`lift ${key}`, () => {
  const n = (m as THREE.MeshStandardMaterial).clone(); n.emissive = new THREE.Color(c); n.emissiveMap = n.map; return n;
});
export const chapelRubble = () => lift("rubble", stone("#c2bcb0", "#8c857a", { courses: { rows: 13, width: [0.9, 2.4], rowVar: 0.45, joint: 0.13, round: 0.34, wobble: 0.2 }, scale: 8, seed: 81, strength: 2.0, mortar: "#6a655d" }), "#3c4252");
/** dressed limestone (quoins, surrounds, copings): pale, fine, two tones so neighbouring blocks differ */
export const chapelDressed = (alt = false) => lift(`dressed ${alt}`, stone(alt ? "#cdc6b8" : "#d8d2c6", alt ? "#a39c8e" : "#aca69a", { courses: { rows: 4, width: [1.6, 2.6], rowVar: 0.05, joint: 0.05, round: 0.1, wobble: 0.02 }, scale: 4, seed: alt ? 84 : 82, strength: 0.9, mortar: "#7c776e" }), "#363c4a");
/** dry-stone walling: irregular stones laid without mortar, dark gaps */
export const dryStone = () => lift("dry", stone("#aeaba4", "#74716c", { cells: 7, scale: 5, seed: 86, strength: 2.6, mortar: "#2e2d32" }), "#2c313e");
export const ironM = () => metal("#2a2a30", 0.55, 0.6);
/** ice: icicles */
export const ice = () => glass("#dfeaf6", 0.62, 0.08);
/** stone slates (seen at the eaves and under the snow) */
const slates = () => roofTiles("#5e5a54", { dark: "#363330", slate: true, scale: 2.4, rows: 9, seed: 83 });
/** wood with its grain running up the part (planks standing upright) */
const vwood = (color: string, o: Parameters<typeof wood>[1] = {}) => once(`vwood ${color} ${JSON.stringify(o)}`, () => {
  const m = (wood(color, o) as THREE.MeshStandardMaterial).clone();
  for (const key of ["map", "normalMap", "roughnessMap"] as const) {
    const t = m[key]; if (!t) continue;
    const c = t.clone(); c.rotation = Math.PI / 2; c.needsUpdate = true; m[key] = c;
  }
  return m;
});
const doorOak = () => vwood("#5a3f2c", { dark: "#2c1e14", scale: 3, seed: 87 });
const timber = () => wood("#6a5040", { dark: "#33261c", scale: 3, seed: 88, rough: 0.85 });
/** leaded glass lit faintly from inside: diamond quarries of warm amber, some paler, some deeper, in dark lead cames.
 *  Not shaded: the light comes from the candles inside. glowK scales the brightness. */
export const leadedGlass = (glowK = 1) => once(`leaded ${glowK}`, () => {
  const S = 256, { canvas, ctx } = makeCanvas(S), r = rng(91), n = 4, a = S / n;
  for (let j = -1; j <= 2 * n; j++) for (let i = -1; i <= n; i++) { // diamonds: centres on a grid, each a rotated square
    const cx = i * a + ((j & 1) * a) / 2, cy = (j * a) / 2;
    const k = 0.62 + r() * 0.5, warm = r();
    const c = new THREE.Color().setRGB(1.0 * k, (0.62 + 0.14 * warm) * k, (0.28 + 0.16 * warm) * k);
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, a * 0.6);
    g.addColorStop(0, "#" + c.clone().multiplyScalar(1.15).getHexString()); g.addColorStop(1, "#" + c.clone().multiplyScalar(0.72).getHexString());
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(cx, cy - a / 2); ctx.lineTo(cx + a / 2, cy); ctx.lineTo(cx, cy + a / 2); ctx.lineTo(cx - a / 2, cy); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = "#1a120c"; ctx.lineWidth = 5;
  for (let s = -S + a / 2; s <= 2 * S; s += a) { ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(s + S, S); ctx.stroke(); ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(s - S, S); ctx.stroke(); }
  const t = toTexture(canvas, [1 / 1.3, 1 / 2.0]);
  return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1, 0.92, 0.85).multiplyScalar(glowK), toneMapped: false });
});
/** a soft warm halo in front of a lit window (the light scattering in the frosty air): additive, unshaded */
export const haloMat = (color = "#ffb860", k = 0.22) => once(`halo ${color} ${k}`, () => {
  const S = 128, { canvas, ctx } = makeCanvas(S), g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,0.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(canvas);
  return new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
});

// ---------------------------------------------------------------- snow shapes
/** a soft cushion of snow lying on a flat top w x d (local x, z), t thick, its edges rounding down a little past the
 *  edges of what it lies on. Origin: the middle of the top it lies on. */
export const snowPillow = (w: number, d: number, t: number, seed = 0, o: { over?: number; lumps?: number; sharp?: number } = {}) => {
  const over = o.over ?? Math.min(0.14, t * 0.6), r = rng(seed * 31 + 7), p0 = r() * 6.3, p1 = r() * 6.3, lumps = o.lumps ?? 0.14, n = o.sharp ?? 4;
  const nu = Math.max(6, Math.min(28, Math.round(w / 0.3))), nv = Math.max(6, Math.min(28, Math.round(d / 0.3)));
  return surface(nu, nv, (u, v) => {
    const a = 2 * u - 1, b = 2 * v - 1;
    const e = Math.sqrt(Math.max(0, 1 - Math.abs(a) ** n)) * Math.sqrt(Math.max(0, 1 - Math.abs(b) ** n));
    const lump = 1 + lumps * Math.sin(a * 3.3 + p0) * Math.sin(b * 2.9 + p1) + lumps * 0.5 * Math.sin(a * 7.1 + b * 5.3 + p1);
    const x = a * (w / 2 + over), z = b * (d / 2 + over), past = Math.max(0, Math.abs(x) - w / 2) + Math.max(0, Math.abs(z) - d / 2);
    return [x, t * e * lump - past * 1.1, z];
  }, { flip: true });
};
/** snow lying on the upper faces of any closed shape: a copy of it, pushed out along its normals where they face up
 *  (by up to t) and pulled inside where they do not. Works on smooth, roughly convex shapes (rocks, posts, balls). */
export const snowOnTop = (g: THREE.BufferGeometry, t: number, from = 0.3, seed = 0) => {
  const s = (g.index ? g.toNonIndexed() : g.clone());
  s.computeVertexNormals();
  const p = s.getAttribute("position"), nrm = s.getAttribute("normal"), c = new THREE.Vector3();
  s.computeBoundingBox(); s.boundingBox!.getCenter(c);
  const sm = new Map<string, THREE.Vector3>(); // average the normals of coincident points, so the cap stays closed
  const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), v = sm.get(k) ?? sm.set(k, new THREE.Vector3()).get(k)!; v.x += nrm.getX(i); v.y += nrm.getY(i); v.z += nrm.getZ(i); }
  for (const v of sm.values()) v.normalize();
  for (let i = 0; i < p.count; i++) {
    const n = sm.get(key(i))!, up = n.y, x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.min(1, Math.max(0, (up - from) / (1 - from)));
    const wob = 1 + 0.25 * Math.sin(x * 2.1 + seed) * Math.sin(z * 1.7 + seed * 2);
    if (k > 0) p.setXYZ(i, x + n.x * t * k * wob * 0.6, y + n.y * t * Math.sqrt(k) * wob + 0.01, z + n.z * t * k * wob * 0.6);
    else p.setXYZ(i, c.x + (x - c.x) * 0.92, c.y + (y - c.y) * 0.92 - 0.02, c.z + (z - c.z) * 0.92);
  }
  s.deleteAttribute("normal"); s.computeVertexNormals();
  return s;
};
/** a drift of snow piled along the foot of a wall: a half-buried elliptical roll following `pts` (ground level),
 *  `a` out from the line, `b` high, both swelling and thinning along the run */
export const driftAlong = (pts: V3[], a: number, b: number, seed = 0) => {
  const ph = seed * 1.7;
  const env = (t: number) => capEnv(t, 0.12) * (0.75 + 0.25 * Math.sin(t * 9 + ph) * Math.sin(t * 4.3 + ph * 0.7));
  return sweep(pts, (t) => a * env(t), (t) => b * env(t), () => new THREE.Vector3(0, 1, 0), { segs: Math.max(8, Math.round(pts.length * 3)), radial: 10, off: (t) => -b * 0.35 * env(t) });
};

// ---------------------------------------------------------------- geometry helpers
/** a moulding run round a rectangle (half sizes hx, hz): profile [offset out from the rectangle, y], bottom to top.
 *  Flat faces with true mitres at the corners (the rectangle version of a lathe). */
export const rectRing = (hx: number, hz: number, prof: [number, number][]) => {
  const pos: number[] = [];
  const C = (o: number, y: number): V3[] => [[-hx - o, y, hz + o], [hx + o, y, hz + o], [hx + o, y, -hz - o], [-hx - o, y, -hz - o]];
  for (let i = 1; i < prof.length; i++) {
    const A = C(...prof[i - 1]), B = C(...prof[i]);
    for (let s = 0; s < 4; s++) { const n = (s + 1) % 4; pos.push(...A[s], ...A[n], ...B[n], ...A[s], ...B[n], ...B[s]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
};
/** a prism from a closed outline in the XY plane, `depth` along +Z (no bevel): weatherings, wedges */
const prism = (pts: [number, number][], depth: number) => {
  const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
};
/** annular sector (one arch stone) between radii r0 and r1, angles a0..a1 (radians, counter-clockwise from +x) */
const sector = (r0: number, r1: number, a0: number, a1: number) => {
  const s = new THREE.Shape();
  s.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0); s.lineTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
  s.absarc(0, 0, r1, a0, a1, false); s.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0); s.absarc(0, 0, r0, a1, a0, true);
  return s;
};
/** a box from p0 to p1 (a beam, a rafter, a brace): w across, h up */
const beamXf = (p0: V3, p1: V3) => {
  const A = new THREE.Vector3(...p0), B = new THREE.Vector3(...p1), m = new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0));
  return { m: m.setPosition(A.clone().add(B).multiplyScalar(0.5)), len: A.distanceTo(B) };
};
const beam = (k: Kit, p0: V3, p1: V3, w: number, h: number, mat: THREE.Material, r = 0.03) => {
  const { m, len } = beamXf(p0, p1);
  k.add(r > 0 ? new THREE.BoxGeometry(w, h, len) : new THREE.BoxGeometry(w, h, len), mat, m);
};
/** icicles hanging from a line: tapering cones of ice, irregular lengths */
const icicles = (k: Kit, from: V3, to: V3, n: number, maxLen: number, seed: number) => {
  const r = rng(seed), I = ice();
  for (let i = 0; i < n; i++) {
    const t = (i + 0.2 + r() * 0.6) / n, len = maxLen * (0.15 + Math.pow(r(), 1.6) * 0.85), rad = 0.05 + len * 0.07;
    if (r() < 0.25) continue;
    const p: V3 = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
    k.add(new THREE.ConeGeometry(rad, len, 6, 1), I, { pos: [p[0], p[1] - len / 2, p[2]], rot: [180 + (r() - 0.5) * 6, 0, (r() - 0.5) * 6] });
  }
};

// ---------------------------------------------------------------- the chapel
export type ChapelParams = {
  /** brightness of the candle-lit windows (0 = dark, 1 = a faint warm glow) */ glow?: number;
  /** the lantern by the door: lit (default), dark, or none */ lantern?: "lit" | "dark" | "none";
  /** a point light in the door lantern (intensity; 0 = none) */ lanternLight?: number;
  bell?: boolean;
};
/** chapel dimensions (studs). The model faces +z: door on the +z gable, apse at -z. Origin: the middle of the nave's
 *  footprint on the ground. */
export const CHAPEL = { W: 15, L: 24, wall: 2.0, eaves: 10.5, pitch: 52, apseR: 5, floor: 1.15, stepsTo: 15.4 } as const;

/** the old stone chapel (see the file header). Anchors: door (threshold, middle, outside the door leaf), step (top of
 *  the landing in front of the door), stepFoot (where the bottom step meets the ground), bell (the bell's lip),
 *  lantern (its flame), cross (the top of the bell-cote cross). */
export const chapelModel = (p: ChapelParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed);
  const RUB = chapelRubble(), DR = chapelDressed(), DR2 = chapelDressed(true), S = snow(), IR = ironM(), SL = slates(), DOOR = doorOak(), TIM = timber();
  const GL = leadedGlass(p.glow ?? 1), DARK = paint("#0c0b0e", 1);
  const { W, L, wall: T, eaves: EH } = CHAPEL, hw = W / 2, hl = L / 2, pitch = CHAPEL.pitch * D2R, tanP = Math.tan(pitch), cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  const FL = CHAPEL.floor, RY = EH + hw * tanP; // ridge line of the wall planes (19.6)
  const dv = 1.7 / cosP;                          // the gables stand this far (vertically) above the roof line
  const roofT = 0.45;                              // slates and boarding
  const anchors: Record<string, V3> = {};

  // ---- plinth (moulded, chamfered top), round the nave; a lathe ring round the apse
  k.add(rectRing(hw, hl, [[-0.3, -0.3], [0.38, -0.3], [0.38, 0.85], [0.3, 0.95], [0.12, 1.12], [0.0, 1.15], [-0.3, 1.15]]), DR);
  const apseZ = -hl, R = CHAPEL.apseR;
  const apsePlinth = new THREE.LatheGeometry([[R - 0.3, -0.3], [R + 0.38, -0.3], [R + 0.38, 0.85], [R + 0.3, 0.95], [R + 0.12, 1.12], [R, 1.15], [R - 0.3, 1.15]].map(([a, b]) => new THREE.Vector2(a, b)), 28, Math.PI / 2, Math.PI);
  k.add(apsePlinth, DR, { pos: [0, 0, apseZ] });

  // ---- walls with their openings. Side walls run between the gable walls; openings are real holes through the wall.
  type Hole = { at: number; w: number; sill: number; spring: number };
  const wallRun = (f: number, out: number, a0: number, a1: number, y0: number, y1: number, holes: Hole[]) => {
    let a = a0;
    for (const h of [...holes].sort((x, y) => x.at - y.at)) {
      const l = h.at - h.w / 2;
      if (l > a) k.box([l - a, y1 - y0, T], RUB, onFace(f, out - T / 2, (a + l) / 2, (y0 + y1) / 2));
      if (h.sill > y0) k.box([h.w + 0.02, h.sill - y0, T], RUB, onFace(f, out - T / 2, h.at, (y0 + h.sill) / 2));
      k.extrude(spandrel(h.w + 0.4, y1 - h.spring, h.w / 2), T, RUB, onFace(f, out - T, h.at, h.spring), 0, 18);
      a = h.at + h.w / 2;
    }
    if (a1 > a) k.box([a1 - a, y1 - y0, T], RUB, onFace(f, out - T / 2, (a + a1) / 2, (y0 + y1) / 2));
  };
  // dressed surround of a round-headed opening on face f: alternating jamb stones, voussoirs with a keystone, a sill
  const surround = (f: number, out: number, h: Hole, depth: number, sillSnow: boolean) => {
    const rr = h.w / 2, jw = 0.55;
    for (let y = h.sill, j = 0; y < h.spring - 0.05; j++) {
      const hh = Math.min(0.78, h.spring - y), long = j % 2 === 0;
      for (const sd of [-1, 1]) k.box([long ? jw + 0.25 : jw, hh - 0.04, 0.2 + depth * 0], (j + (sd > 0 ? 1 : 0)) % 2 ? DR : DR2, onFace(f, out + 0.02, h.at + sd * (rr + (long ? jw + 0.25 : jw) / 2), y + hh / 2), 0.04);
      y += hh;
    }
    const nv = Math.max(5, Math.round((Math.PI * (rr + 0.3)) / 0.62)) | 1;
    for (let i = 0; i < nv; i++) {
      const a0 = (i / nv) * Math.PI + 0.012, a1 = ((i + 1) / nv) * Math.PI - 0.012, key = i === (nv - 1) / 2;
      k.extrude(sector(rr - 0.01, rr + (key ? 0.78 : 0.62), a0, a1), 0.2, i % 2 ? DR : DR2, onFace(f, out - 0.08, h.at, h.spring, { pos: [0, 0, 0] }), 0.025, 4);
    }
    // the reveal's arched soffit and jambs in dressed stone (a thin lining just inside the opening)
    k.extrude(archFrame(h.w + 0.01, h.spring - h.sill + rr + 0.01, h.w - 0.16, h.spring - h.sill + rr - 0.08), depth - 0.05, DR, onFace(f, out - depth, h.at, h.sill), 0, 16);
    // the sill: projecting, its top weathered (sloping out)
    k.box([h.w + 0.7, 0.28, depth + 0.42], DR, onFace(f, out - depth / 2 + 0.2, h.at, h.sill - 0.14, { rot: [4, 0, 0] }), 0.04);
    if (sillSnow) k.add(snowPillow(h.w + 0.62, 0.62, 0.22, h.at * 7 + f), S, onFace(f, out + 0.12, h.at, h.sill + 0.02, { rot: [4, 0, 0] }));
    // the glass, set back in the wall, and a faint halo of warm light in front of it
    k.add(new THREE.ShapeGeometry(arch(h.w, h.spring - h.sill + rr), 12), GL, onFace(f, out - depth, h.at, h.sill));
    if ((p.glow ?? 1) > 0) k.add(new THREE.PlaneGeometry(h.w * 3.2, (h.spring - h.sill + rr) * 1.9), haloMat("#ffb45a", 0.16 * (p.glow ?? 1)), onFace(f, out + 0.35, h.at, (h.sill + h.spring) / 2 + rr * 0.3));
  };
  // side windows and buttresses: windows at z = -7, 0, 7, buttresses between them
  const sideHoles: Hole[] = [-7, 0, 7].map((z) => ({ at: z, w: 1.7, sill: 4.4, spring: 7.3 }));
  for (const f of [1, 3]) {
    wallRun(f, hw, -(hl - T), hl - T, -0.2, EH, sideHoles);
    for (const h of sideHoles) surround(f, hw, h, 1.35, true);
    for (const z of [-3.5, 3.5]) {
      // a stepped buttress: deep foot, a sloping weathering, a narrower upper stage with a sloping cap
      const xf = (out: number, y: number, extra: Xf = {}) => onFace(f, out, z, y, extra);
      k.box([1.7, 3.9, 1.55], RUB, xf(hw + 0.77, 1.95));
      k.add(prism([[0, 0], [1.55, 0], [0, 1.1]], 1.7), DR, xf(hw, 3.9, { pos: [0.85, 0, 0], rot: [0, -90, 0] }));
      k.box([1.5, 3.5, 1.0], RUB, xf(hw + 0.5, 3.9 + 0.1 + 1.75));
      k.add(prism([[0, 0], [1.0, 0], [0, 0.9]], 1.5), DR, xf(hw, 7.5, { pos: [0.75, 0, 0], rot: [0, -90, 0] }));
      for (const [y, o, d] of [[3.9, hw + 1.55, 1.55], [7.5, hw + 1.0, 1.0]] as const) { // snow on each weathering, sloping like it
        const ang = Math.atan2(y === 3.9 ? 1.1 : 0.9, d) / D2R;
        k.add(snowPillow(1.75, Math.hypot(d, y === 3.9 ? 1.1 : 0.9) - 0.2, 0.26, z * 3 + y), S, xf(o - d / 2 - 0.05, y + (y === 3.9 ? 0.55 : 0.45) + 0.05, { rot: [ang, 0, 0] }));
      }
    }
  }
  // quoins at the four corners of the nave, alternately long and short each way
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (let j = 0, y = 1.15; y < EH - 0.05; j++) {
      const qh = Math.min(0.86, EH - y), lx = j % 2 ? 0.9 : 1.55, lz = j % 2 ? 1.55 : 0.9, m = (j + (sx > 0 ? 1 : 0)) % 2 ? DR : DR2;
      k.box([lx, qh - 0.04, lz], m, { pos: [sx * (hw + 0.05 - lx / 2), y + qh / 2, sz * (hl + 0.05 - lz / 2)] }, 0.05);
      y += qh;
    }
  }

  // ---- the front gable wall (+z) with the portal, and the back gable wall (-z) over the apse
  const doorW = 4.2, doorSpring = FL + 5.3, doorH: Hole = { at: 0, w: doorW, sill: -0.3, spring: doorSpring };
  wallRun(0, hl, -hw, hw, -0.2, EH, [doorH]);
  wallRun(2, hl, -hw, hw, -0.2, EH, []);
  const ocY = EH + 2.8;
  const gable = (f: number) => {
    const sh = new THREE.Shape();
    ([[-hw, 0], [hw, 0], [hw, dv], [0, hw * tanP + dv], [-hw, dv]] as [number, number][]).forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    if (f === 0) { const hole = new THREE.Path(); hole.absarc(0, ocY - EH, 1.07, 0, Math.PI * 2, true); sh.holes.push(hole); }
    k.add(new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 24 }), RUB, onFace(f, hl - T, 0, EH));
    // coping stones on the gable's two slopes, a kneeler at each foot
    const len = hw / cosP + 0.2, n = 7;
    for (const sd of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const t0 = (i + 0.5) / n, x = sd * (hw - hw * t0), y = EH + dv + hw * t0 * tanP + 0.24 / cosP;
        k.box([len / n - 0.05, 0.48, T + 0.36], i % 2 ? DR : DR2, onFace(f, hl - T / 2, x, y, { rot: [0, 0, -sd * CHAPEL.pitch] }), 0.04);
        k.add(snowPillow(len / n + 0.04, T + 0.2, 0.26, i * 5 + f + sd), S, onFace(f, hl - T / 2, x - sd * 0.2 * sinP, y + 0.24 / cosP + 0.02, { rot: [0, 0, -sd * CHAPEL.pitch] }));
      }
      k.box([1.4, 1.2, T + 0.5], DR, onFace(f, hl - T / 2, sd * (hw - 0.3), EH + dv - 0.1), 0.05);
      k.add(snowPillow(1.5, T + 0.5, 0.3, sd * 3 + f), S, onFace(f, hl - T / 2, sd * (hw - 0.3), EH + dv + 0.5));
    }
  };
  gable(0); gable(2);
  // the portal: two projecting orders round the door, a hood mould with label stops, snow on the hood
  const pFace = hl;
  k.extrude(archFrame(6.6, doorSpring + 3.3 + 0.3, 5.4, doorSpring + 2.7 + 0.3), 0.55, DR, onFace(0, pFace, 0, -0.3), 0.03, 20);
  k.extrude(archFrame(5.4, doorSpring + 2.7 + 0.3, doorW, doorSpring + 2.1 + 0.3), 0.3, DR2, onFace(0, pFace, 0, -0.3), 0.03, 20);
  for (const sd of [-1, 1]) for (let y = FL; y < doorSpring - 0.5; y += 0.9) k.box([0.6, 0.035, 0.03], DARK, onFace(0, pFace + 0.555, sd * 3.0, y + 0.9));
  const vs = 13;
  for (let i = 0; i < vs; i++) { // the outer order's voussoir joints, cut into its face
    const a = ((i + 0.5) / vs) * Math.PI; if (i === 0 || i === vs - 1) continue;
    k.box([0.05, 0.62, 0.04], DARK, onFace(0, pFace + 0.56, Math.cos(a) * 3.0, doorSpring + Math.sin(a) * 3.0, { rot: [0, 0, a / D2R - 90] }));
  }
  k.extrude(sector(3.3, 3.62, 0.0, Math.PI), 0.42, DR, onFace(0, pFace, 0, doorSpring), 0.04, 24);
  for (const sd of [-1, 1]) k.box([0.55, 0.42, 0.46], DR, onFace(0, pFace + 0.21, sd * 3.75, doorSpring - 0.1), 0.04);
  { // snow along the top of the hood mould: a roll following the arc
    const pts: V3[] = []; for (let a = 28; a <= 152; a += 8) pts.push([Math.cos(a * D2R) * 3.48, doorSpring + Math.sin(a * D2R) * 3.48 + 0.18, pFace + 0.22]);
    k.add(sweep(pts, (t) => 0.28 * capEnv(t, 0.15), (t) => 0.16 * capEnv(t, 0.15), (_t, q) => new THREE.Vector3(q.x, q.y - doorSpring, 0).normalize(), { segs: 30, radial: 8 }), S);
  }
  // the door: oak planks in an arched leaf, set back in the reveal; strap hinges with curled ends, studs, a ring
  const dz = hl - 1.05, dH = doorSpring - FL + doorW / 2;
  k.extrude(arch(doorW, dH), 0.22, DOOR, onFace(0, dz - 0.22, 0, FL), 0.02, 18);
  const doorTop = (x: number) => FL + (doorSpring - FL) + Math.sqrt(Math.max(0, (doorW / 2) ** 2 - x * x));
  for (const x of [-1.4, -0.7, 0, 0.7, 1.4]) { const y1 = doorTop(x) - 0.06; k.box([0.05, y1 - FL - 0.02, 0.03], DARK, onFace(0, dz + 0.01, x, (FL + y1) / 2)); }
  for (const yy of [1.0, 3.2, 5.4]) for (const sd of [-1, 1]) {
    const y = FL + yy, x0 = sd * (doorW / 2 - 0.1), x1 = sd * 0.1, wd = Math.min(doorW / 2 - 0.2, Math.sqrt(Math.max(0, (doorW / 2) ** 2 - Math.max(0, y - doorSpring) ** 2)) - 0.1);
    void x0; void x1;
    k.box([wd, 0.16, 0.05], IR, onFace(0, dz + 0.03, sd * (doorW / 2 - wd / 2 - 0.05), y));
    // the curled end of the strap (a little scroll) and the hinge knuckle at the jamb
    k.add(new THREE.TorusGeometry(0.13, 0.035, 5, 12, Math.PI * 1.5), IR, onFace(0, dz + 0.05, sd * (doorW / 2 - wd - 0.12), y + 0.06, { rot: [0, 0, sd > 0 ? 200 : -20] }));
    k.cyl(0.08, 0.08, 0.36, IR, onFace(0, dz + 0.02, sd * (doorW / 2 + 0.02), y), 8);
    for (let q = 0; q < 4; q++) k.sphere(0.045, IR, onFace(0, dz + 0.06, sd * (doorW / 2 - 0.35 - q * (wd - 0.4) / 3), y, { scale: [1, 1, 0.6] }), 6, 4);
  }
  for (let j = 0; j < 4; j++) for (const x of [-1.05, -0.35, 0.35, 1.05]) k.sphere(0.05, IR, onFace(0, dz + 0.03, x, FL + 2.1 + j * 1.1, { scale: [1, 1, 0.5] }), 6, 4);
  k.cyl(0.24, 0.24, 0.05, IR, onFace(0, dz + 0.04, 0.85, FL + 3.6, { rot: [90, 0, 0] }), 12);
  k.add(new THREE.TorusGeometry(0.3, 0.045, 6, 18), IR, onFace(0, dz + 0.14, 0.85, FL + 3.3, { rot: [-12, 0, 0] }));
  k.box([doorW + 0.2, 0.18, 1.0], DR, onFace(0, dz + 0.4, 0, FL - 0.09), 0.03); // threshold
  anchors.door = [0, FL, hl + 0.05];
  // steps: three worn stone steps down from the threshold, a thin even layer of snow on each tread
  const steps = [[7.6, 3.4], [6.6, 2.3], [5.6, 1.2]];
  steps.forEach(([w, d], i) => {
    const yt = (i + 1) * (FL / 3), m = i % 2 ? DR : DR2;
    k.box([w, yt + 0.3, d], m, { pos: [(r() - 0.5) * 0.08, (yt - 0.3) / 2, hl + d / 2], rot: [(r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.5] }, 0.1);
    const front = i === 2 ? d : d - steps[i + 1][1];
    k.add(snowPillow(w - 0.1, Math.max(0.5, front - 0.1), 0.1, 40 + i, { lumps: 0.3, over: 0.06 }), S, { pos: [0, yt + 0.01, hl + d - front / 2] });
    for (const sd of [-1, 1]) k.add(snowPillow(0.9, front + 0.2, 0.28, 50 + i * 2 + sd), S, { pos: [sd * (w / 2 - 0.4), yt + 0.02, hl + d - front / 2] });
  });
  anchors.step = [0, FL, hl + 0.6];
  anchors.stepFoot = [0, 0, hl + 3.6];
  // a round window (oculus) in the front gable over the portal: a ring of dressed stones round leaded glass
  for (let i = 0; i < 10; i++) k.extrude(sector(1.05, 1.62, (i / 10) * Math.PI * 2 + 0.02, ((i + 1) / 10) * Math.PI * 2 - 0.02), 0.22, i % 2 ? DR : DR2, onFace(0, hl - 0.05, 0, ocY), 0.03, 4);
  k.add(new THREE.CircleGeometry(1.06, 24), GL, onFace(0, hl - 0.75, 0, ocY));
  k.add(new THREE.ExtrudeGeometry(annulus(1.0, 1.1), { depth: 0.7, bevelEnabled: false, curveSegments: 24 }), DR, onFace(0, hl - 0.74, 0, ocY));
  k.add(new THREE.CircleGeometry(1.1, 24), DARK, onFace(0, hl - 0.8, 0, ocY));
  if ((p.glow ?? 1) > 0) k.add(new THREE.PlaneGeometry(4.4, 4.4), haloMat("#ffb45a", 0.14 * (p.glow ?? 1)), onFace(0, hl + 0.3, 0, ocY));
  k.add(snowPillow(1.3, 0.3, 0.14, 61, { over: 0.05 }), S, onFace(0, hl + 0.05, 0, ocY + 1.64));
  // the lantern beside the door, on its scrolled bracket
  if ((p.lantern ?? "lit") !== "none") {
    const lit = (p.lantern ?? "lit") === "lit";
    const ln = lanternModel({ mount: "wall", lit, width: 0.7, height: 1.15, light: lit ? p.lanternLight ?? 0 : 0 }, seed + 3);
    ln.object.position.set(4.75, FL + 6.6, pFace + 0.02 + 0.75);
    k.keep(ln.object);
    const fl = ln.anchors!.flame;
    anchors.lantern = [fl[0] + 4.75, fl[1] + FL + 6.6, fl[2] + pFace + 0.77];
    if (lit) k.add(new THREE.PlaneGeometry(3.2, 3.2), haloMat("#ffc070", 0.3), { pos: anchors.lantern });
  }

  // ---- eaves: a corbel table under a projecting cornice on both side walls; the roof; its snow
  const corbel = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.12, 0); s.quadraticCurveTo(0.5, 0.1, 0.52, 0.62); s.lineTo(0, 0.62); s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: false, curveSegments: 4 }); g.rotateY(-Math.PI / 2); g.translate(0.18, 0, 0); return g; })();
  for (const f of [1, 3]) {
    for (let z = -hl + 1.4; z <= hl - 1.4 + 1e-6; z += 1.3) k.add(corbel, DR, onFace(f, hw, z, EH - 1.4));
    k.box([L + 0.6, 0.42, 0.78], DR, onFace(f, hw + 0.05, 0, EH - 0.55), 0.04);
  }
  // roof slabs (slates on boarding) from the ridge to an eave overhang, between the gable walls
  const ov = 1.0, slopeLen = (hw + ov) / cosP, rl = L - 2 * T + 0.1;
  for (const sd of [-1, 1]) {
    const mid = slopeLen / 2 - 0.05, cx = sd * (Math.cos(pitch) * mid), cy = RY + roofT / 2 / cosP - Math.sin(pitch) * mid + 0.02;
    k.box([slopeLen + 0.1, roofT, rl], SL, { pos: [cx, cy, 0], rot: [0, 0, -sd * CHAPEL.pitch] });
    // rafter feet under the overhang, and a dark band of shadow under the eave boards
    for (let z = -hl + T + 0.4; z < hl - T; z += 1.1) {
      const x0 = sd * (hw - 0.2), x1 = sd * (hw + ov - 0.15), y0 = RY - (hw - 0.2) * tanP - 0.15, y1 = RY - (hw + ov - 0.15) * tanP - 0.15;
      beam(k, [x0, y0, z], [x1, y1, z], 0.22, 0.3, TIM, 0);
    }
  }
  k.box([0.5, 0.5, rl], paint("#3c3632", 0.8), { pos: [0, RY + roofT / cosP + 0.05, 0], rot: [0, 0, 45] });
  // the snow blanket: one surface over both slopes and round the eave lips, thick, rounded at the ends, lumpy
  const sT = 1.35, sr = rng(seed + 9), ph = [sr() * 6, sr() * 6, sr() * 6];
  const roofTop = (s: number) => { // the outer roof surface across the building, s = distance down the slope from the ridge (signed)
    const a = Math.abs(s), sd = Math.sign(s) || 1;
    return new THREE.Vector3(sd * a * cosP, RY + roofT / cosP - a * sinP, 0);
  };
  const S0 = slopeLen + 0.05; // to the eave edge
  const blanket = surface(56, 40, (u, v) => {
    // u runs from the left lip's underside, up over the ridge, to the right lip's underside; v along the ridge
    const z = (v - 0.5) * (rl + 2.0), env = capEnv(v, 0.04, 0.04), endDrop = (1 - env) * 0.9;
    const lump = 1 + 0.1 * Math.sin(z * 0.9 + ph[0]) * Math.sin(u * 17 + ph[1]) + 0.06 * Math.sin(z * 2.3 + u * 31 + ph[2]);
    const lipU = 0.1; // the first and last tenth of u wrap round the lips
    const sd = u < 0.5 ? -1 : 1, w = u < 0.5 ? u : 1 - u; // w: 0 at a lip's underside, 0.5 at the ridge
    let P: THREE.Vector3;
    const nOut = new THREE.Vector3(sd * sinP, cosP, 0), down = new THREE.Vector3(sd * cosP, -sinP, 0);
    if (w >= lipU) {
      const s = ((0.5 - w) / (0.5 - lipU)) * S0, t = sT * lump * env, near = Math.min(1, s / 2.2);
      const n = nOut.clone().lerp(new THREE.Vector3(0, 1, 0), 1 - near * near).normalize(); // round over the ridge
      P = roofTop(sd * Math.max(0.0001, s)).addScaledVector(n, t * (0.82 + 0.18 * near));
    } else {
      // the lip: a bulge of snow curling over the eave and hanging below it
      const q = w / lipU, ang = q * Math.PI * 1.15, rad = sT * 0.62 * env;
      const C = roofTop(sd * S0).addScaledVector(nOut, sT * 0.38 * env).addScaledVector(down, 0.1);
      P = C.addScaledVector(nOut, Math.cos(Math.PI - ang) * -rad).addScaledVector(down, Math.sin(ang) * rad * 1.1);
      if (q < 0.12) P = roofTop(sd * (S0 - 0.6)).addScaledVector(nOut, -0.05).lerp(P, q / 0.12);
    }
    P.y -= endDrop;
    return [P.x, P.y, z];
  }, { flip: true });
  k.add(blanket, S);
  for (const sd of [-1, 1]) { // icicles under both lips
    const e = roofTop(sd * S0), y = e.y - sT * 0.35;
    icicles(k, [e.x + sd * 0.25, y, -hl + T + 0.6], [e.x + sd * 0.25, y, hl - T - 0.6], 26, 1.6, seed + (sd > 0 ? 5 : 6));
  }

  // ---- the apse: a half-round wall, a corbel table, a half-cone slate roof under snow, a small window
  const AH = 8.6;
  k.add(new THREE.CylinderGeometry(R, R, AH, 36, 1, true, Math.PI / 2, Math.PI), RUB, { pos: [0, AH / 2, apseZ] });
  for (let i = 0; i < 11; i++) {
    const a = Math.PI / 2 + ((i + 0.5) / 11) * Math.PI;
    k.add(corbel, DR, { pos: [Math.sin(a) * R, AH - 0.9, apseZ + Math.cos(a) * R], rot: [0, a / D2R, 0] });
  }
  k.add(new THREE.LatheGeometry([[R - 0.2, AH - 0.3], [R + 0.45, AH - 0.3], [R + 0.45, AH + 0.1], [R - 0.2, AH + 0.1]].map(([a, b]) => new THREE.Vector2(a, b)), 36, Math.PI / 2, Math.PI), DR, { pos: [0, 0, apseZ] });
  const aRoofTop = RY - 3.2, aRoofR = R + 0.9;
  k.add(new THREE.ConeGeometry(aRoofR, aRoofTop - AH, 36, 1, true, Math.PI / 2, Math.PI), SL, { pos: [0, AH + (aRoofTop - AH) / 2 + 0.05, apseZ] });
  const yR = (q: number) => aRoofTop - (q / aRoofR) * (aRoofTop - AH);
  k.add(new THREE.LatheGeometry(([[0.01, yR(0) + 1.25], [1.2, yR(1.2) + 1.2], [aRoofR * 0.5, yR(aRoofR * 0.5) + 1.25], [aRoofR * 0.85, yR(aRoofR * 0.85) + 1.15], [aRoofR + 0.05, AH + 0.95], [aRoofR + 0.45, AH + 0.55], [aRoofR + 0.42, AH - 0.05], [aRoofR + 0.1, AH - 0.35], [aRoofR - 0.4, AH - 0.1]] as [number, number][])
    .map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 36, Math.PI / 2, Math.PI), S, { pos: [0, 0, apseZ] });
  for (let i = 0; i < 18; i++) { // icicles round the apse eave
    const a = Math.PI / 2 + ((i + 0.3 + r() * 0.4) / 18) * Math.PI, len = 0.3 + Math.pow(r(), 1.5) * 1.2;
    if (r() < 0.3) continue;
    k.add(new THREE.ConeGeometry(0.06 + len * 0.06, len, 6, 1), ice(), { pos: [Math.sin(a) * (aRoofR + 0.3), AH - 0.3 - len / 2, apseZ + Math.cos(a) * (aRoofR + 0.3)], rot: [180, 0, 0] });
  }
  { // the apse window: a narrow round-headed light with a dressed surround (on the curve, so it stands proud)
    const wz = apseZ - R, wy = 3.9;
    k.extrude(archFrame(2.3, 3.9, 1.1, 3.3), 0.3, DR, onFace(2, -wz - 0.1, 0, wy), 0.03, 12);
    k.add(new THREE.ShapeGeometry(arch(1.1, 3.3), 10), GL, onFace(2, -wz + 0.12, 0, wy));
    k.box([1.9, 0.24, 0.6], DR, onFace(2, -wz + 0.05, 0, wy - 0.12), 0.03);
    k.add(snowPillow(1.8, 0.5, 0.18, 71), S, onFace(2, -wz + 0.12, 0, wy));
    if ((p.glow ?? 1) > 0) k.add(new THREE.PlaneGeometry(3.6, 5.6), haloMat("#ffb45a", 0.14 * (p.glow ?? 1)), onFace(2, -wz + 0.5, 0, wy + 1.8));
  }

  // ---- the bell-cote on the front gable: two piers and an arch over the bell, a gabled capping with a cross
  const bz = hl - T / 2, bBase = RY + dv - 1.2, bw = 3.6, bOpen = 1.7, bSpring = RY + dv + 1.5, bTop = bSpring + bOpen / 2 + 1.2;
  for (const sd of [-1, 1]) {
    k.box([(bw - bOpen) / 2, bTop - bBase, T + 0.1], RUB, { pos: [sd * (bOpen / 2 + (bw - bOpen) / 4), (bBase + bTop) / 2, bz] });
    for (let j = 0, y = bBase + 0.6; y < bTop - 0.4; j++, y += 0.72) for (const sz of [-1, 1]) k.box([j % 2 ? 0.7 : 0.95, 0.68, 0.06], j % 2 ? DR : DR2, { pos: [sd * (bw / 2 - (j % 2 ? 0.35 : 0.475) + 0.02), y + 0.34, bz + sz * (T / 2 + 0.06)] }, 0.02);
  }
  k.box([bOpen, bSpring - 1.75 - bBase, T + 0.1], RUB, { pos: [0, (bBase + bSpring - 1.75) / 2, bz] });
  k.extrude(spandrel(bOpen + 0.2, bTop - bSpring, bOpen / 2), T + 0.1, RUB, { pos: [0, bSpring, bz - (T + 0.1) / 2] }, 0, 14);
  for (const sz of [-1, 1]) k.extrude(sector(bOpen / 2, bOpen / 2 + 0.42, 0.02, Math.PI - 0.02), 0.12, DR, { pos: [0, bSpring, bz + sz * ((T + 0.1) / 2 + (sz > 0 ? 0 : 0.12))] }, 0.02, 12);
  k.box([bOpen + 0.1, 0.25, T + 0.4], DR, { pos: [0, bSpring - 1.75 + 0.12, bz] }, 0.03); // the sill of the opening
  k.box([bw + 0.4, 0.35, T + 0.5], DR, { pos: [0, bTop + 0.17, bz] }, 0.04);
  const capH = 1.3;
  for (const sd of [-1, 1]) {
    const ang = Math.atan2(capH, bw / 2 + 0.2), len = Math.hypot(capH, bw / 2 + 0.2);
    k.box([len + 0.1, 0.3, T + 0.5], DR2, { pos: [sd * (bw / 4 + 0.1), bTop + 0.35 + capH / 2, bz], rot: [0, 0, -sd * ang / D2R] }, 0.04);
    k.add(snowPillow(len - 0.1, T + 0.45, 0.32, 80 + sd), S, { pos: [sd * (bw / 4 + 0.1) - sd * 0.15 * Math.sin(ang), bTop + 0.35 + capH / 2 + 0.17 * Math.cos(ang) + 0.02, bz], rot: [0, 0, -sd * ang / D2R] });
  }
  k.add(prism([[-bw / 2 - 0.1, 0], [bw / 2 + 0.1, 0], [0, capH]], T + 0.1), RUB, { pos: [0, bTop + 0.34, bz - (T + 0.1) / 2] });
  { // the iron cross on the apex: a ring-headed cross with ball finials
    const cy = bTop + 0.35 + capH + 0.1;
    k.box([0.14, 2.3, 0.14], IR, { pos: [0, cy + 1.15, bz] });
    k.box([1.25, 0.14, 0.14], IR, { pos: [0, cy + 1.6, bz] });
    k.add(new THREE.TorusGeometry(0.4, 0.045, 6, 20), IR, { pos: [0, cy + 1.6, bz] });
    for (const [x, y] of [[0, 2.32], [-0.64, 1.6], [0.64, 1.6]] as const) k.sphere(0.09, IR, { pos: [x, cy + y, bz] }, 8, 6);
    k.lathe([[0, 0], [0.3, 0], [0.26, 0.12], [0.12, 0.22], [0, 0.24]], DR, { pos: [0, cy - 0.12, bz] }, 10);
    anchors.cross = [0, cy + 2.4, bz];
    k.add(snowPillow(0.8, 0.2, 0.12, 90, { over: 0.04 }), S, { pos: [0, cy + 1.67, bz] });
  }
  if (p.bell !== false) {
    const bell = bellModel({ radius: 0.62, height: 1.15, span: bOpen - 0.05, wheel: 0 }, seed + 4);
    const ax = bell.anchors!.axle[1], lipY = bSpring - 0.1 - ax;
    bell.object.position.set(0, lipY, bz);
    k.keep(bell.object);
    anchors.bell = [0, lipY, bz];
  }
  // a stone cross on the back gable's apex
  { const cy = RY + dv + 0.5, z = -hl + T / 2;
    k.box([0.95, 0.5, 0.95], DR, { pos: [0, cy, z] }, 0.05);
    k.box([0.42, 2.0, 0.36], DR2, { pos: [0, cy + 1.25, z] }, 0.04);
    k.box([1.4, 0.4, 0.36], DR2, { pos: [0, cy + 1.6, z] }, 0.04);
    k.add(snowPillow(0.44, 0.38, 0.14, 91), S, { pos: [0, cy + 2.25, z] });
    k.add(snowPillow(1.4, 0.38, 0.12, 92), S, { pos: [0, cy + 1.8, z] }); }

  // ---- snow piled against the walls (not in front of the steps), and a skin of snow on the plinth's ledge
  const dr = (pts: V3[], a: number, b: number, sd: number) => k.add(driftAlong(pts, a, b, sd), S);
  for (const sx of [-1, 1]) dr([[sx * (hw + 0.2), 0, hl + 0.6], [sx * (hw + 0.4), 0, 4], [sx * (hw + 0.3), 0, -4], [sx * (hw + 0.2), 0, -hl - 0.6]], 1.6, 1.3, sx + 3);
  for (const sx of [-1, 1]) dr([[sx * (hw + 0.4), 0, hl + 0.3], [sx * (hw - 2.2), 0, hl + 0.5], [sx * 4.2, 0, hl + 0.4]], 1.0, 0.9, sx + 7);
  dr([[-hw - 0.2, 0, -hl - 0.4], [-R - 0.3, 0, -hl - 0.6], [-R * 0.72, 0, apseZ - R * 0.75], [0, 0, apseZ - R - 0.6], [R * 0.72, 0, apseZ - R * 0.75], [R + 0.3, 0, -hl - 0.6], [hw + 0.2, 0, -hl - 0.4]], 1.5, 1.2, 11);
  return { object: k.build("chapel"), anchors };
};
models.add("chapel", (p, seed) => chapelModel(p as ChapelParams, seed));

// ---------------------------------------------------------------- snowy pine (a spruce)
/** needles: a dark blue-green fan of short strokes along the branch (v), with relief; drawn once */
const needles = (color: string, dark: string) => once(`needles ${color} ${dark}`, () => {
  const S = 256, { canvas, ctx } = makeCanvas(S), r = rng(95), height: Field = { data: new Float32Array(S * S).fill(0.3), size: S };
  ctx.fillStyle = dark; ctx.fillRect(0, 0, S, S);
  const a = new THREE.Color(dark), b = new THREE.Color(color);
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = r() * S, len = 6 + r() * 10, ang = (r() - 0.5) * 1.3 + (x < S / 2 ? -0.5 : 0.5), c = a.clone().lerp(b, 0.3 + r() * 0.7);
    ctx.strokeStyle = "#" + c.getHexString(); ctx.lineWidth = 1 + r() * 1.4; ctx.beginPath(); ctx.moveTo(x, y);
    const x1 = x + Math.sin(ang) * len, y1 = y - Math.cos(ang) * len; ctx.lineTo(x1, y1); ctx.stroke();
    for (let s = 0; s <= 6; s++) { const px = Math.floor(x + (x1 - x) * s / 6), py = Math.floor(y + (y1 - y) * s / 6); if (px >= 0 && py >= 0 && px < S && py < S) height.data[py * S + px] = 0.9; }
  }
  const nf = noiseField(S, 96, 8, 3);
  for (let i = 0; i < S * S; i++) height.data[i] = height.data[i] * 0.8 + nf.data[i] * 0.2;
  const m = reliefMaterial(canvas, height, { repeat: [2, 3], strength: 2.2, cavity: 0.35, roughness: 0.85 });
  m.side = THREE.DoubleSide;
  return m;
});
const bark = () => once("pine bark", () => {
  const S = 256, { canvas, ctx } = makeCanvas(S), r = rng(97), height: Field = { data: new Float32Array(S * S).fill(0.6), size: S };
  ctx.fillStyle = "#4a3c34"; ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { // plates of bark: vertical strips with dark furrows between them
    const x = r() * S, w = 3 + r() * 9, c = new THREE.Color("#5a4a40").lerp(new THREE.Color("#2e241e"), r());
    ctx.fillStyle = "#" + c.getHexString(); ctx.fillRect(x, 0, w, S);
    for (let y = 0; y < S; y++) for (let xx = Math.floor(x); xx < Math.min(S, x + w); xx++) height.data[y * S + xx] = 0.55 + r() * 0.1;
  }
  for (let i = 0; i < 60; i++) { const x = Math.floor(r() * S); ctx.fillStyle = "#1c1612"; ctx.fillRect(x, 0, 1.5, S); for (let y = 0; y < S; y++) height.data[y * S + x] = 0.1; }
  return reliefMaterial(canvas, height, { repeat: [1, 2], strength: 2.5, cavity: 0.3, roughness: 0.95 });
});

export type PineParams = {
  /** height in studs (default 16) */ height?: number;
  /** width of the lowest branches as a fraction of the height (default 0.32) */ spread?: number;
  /** how much snow lies on the branches, 0..1.5 */ snow?: number;
  /** "near": every branch modelled (about 9k triangles); "far": stacked skirts (about 700) */ lod?: "near" | "far";
  green?: string;
};
/** a spruce heavy with snow: a tapered trunk with a root flare, whorls of drooping branches (each a fan of needles,
 *  arched across, bent down at the tip, its edge ragged) carrying pads of snow, a leader at the top.
 *  Origin: the foot of the trunk on the ground. */
export const pineModel = (p: PineParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), H = p.height ?? 16, spread = p.spread ?? 0.32, sn = p.snow ?? 1, lod = p.lod ?? "near";
  const N = needles(p.green ?? "#2f5a44", "#0e2018"), S = snow(), B = bark();
  const y0 = H * 0.13, top = H, Rb = H * spread;
  // trunk with a root flare
  k.lathe([[0, -0.4], [H * 0.052, -0.4], [H * 0.048, 0.1], [H * 0.036, 0.5], [H * 0.032, 1.2], [H * 0.02, H * 0.55], [H * 0.006, H * 0.97], [0, H]], B, undefined, lod === "near" ? 10 : 6);
  const tiers = Math.round((top - y0) / (lod === "near" ? 0.9 : 1.9));
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y = y0 + (top - 0.6 - y0) * Math.pow(t, 0.95) + (r() - 0.5) * 0.25;
    const R = Rb * Math.pow(1 - (y - y0) / (top - y0), 0.92) * (0.88 + r() * 0.2) + 0.35;
    if (lod === "far") {
      // a skirt: a cone with a ragged hem, and a snow cone on its upper face
      const h = Math.max(0.9, R * 0.75), seg = 14;
      const g = new THREE.ConeGeometry(R, h, seg, 2, true);
      const pos = g.getAttribute("position");
      for (let j = 0; j < pos.count; j++) if (pos.getY(j) < -h / 2 + 0.01) { const a = Math.atan2(pos.getZ(j), pos.getX(j)); pos.setY(j, pos.getY(j) - 0.25 * (1 + Math.sin(a * 7 + i)) * R * 0.15); }
      g.computeVertexNormals();
      k.add(g, N, { pos: [0, y - h / 2 + 0.3, 0], rot: [0, r() * 360, 0] });
      if (sn > 0) k.add(new THREE.ConeGeometry(R * 0.82, h * 0.72, seg, 1, true), S, { pos: [0, y - h * 0.36 + 0.42 + 0.08 * sn, 0], rot: [0, r() * 360, 0] });
      continue;
    }
    const m = Math.max(4, Math.round(4 + R * 1.1)), turn = r() * Math.PI * 2;
    for (let j = 0; j < m; j++) {
      const th = turn + (j / m) * Math.PI * 2 + (r() - 0.5) * 0.5, Lb = R * (0.72 + r() * 0.45), droop = 0.36 + r() * 0.22 + (1 - t) * 0.16, sway = (r() - 0.5) * 0.25;
      const fan = ((2 * Math.PI * Lb) / m) * (0.95 + r() * 0.25), ph = r() * 6.3;
      const cx = Math.cos(th), cz = Math.sin(th), px = -Math.sin(th), pz = Math.cos(th);
      const center = (v: number): V3 => [cx * Lb * v + px * sway * Lb * v * v, y + Lb * (0.2 * v - droop * v * v), cz * Lb * v + pz * sway * Lb * v * v];
      const width = (v: number) => fan * v * Math.sqrt(Math.max(0, 1 - Math.pow(v, 3.2))) * 0.62 + 0.12;
      const at = (u: number, v: number): V3 => { // u in -1..1 across the branch
        const c = center(v), w = width(v) * (1 + 0.13 * Math.sin(v * 23 + ph) * Math.abs(u)), arch_ = -0.22 * width(v) * u * u;
        return [c[0] + px * u * w, c[1] + arch_, c[2] + pz * u * w];
      };
      k.add(surface(5, 6, (u, v) => at(u * 2 - 1, 0.05 + v * 0.95), { flip: false }), N);
      if (sn > 0) {
        // a pad of snow on the branch: lying on its upper face, thickest in the middle of the fan, short of the tip
        const tS = (0.2 + 0.22 * Math.min(1, R / 4)) * sn;
        k.add(surface(4, 5, (u, v) => {
          const vv = 0.1 + v * 0.8, uu = (u * 2 - 1) * 0.72, b = at(uu, vv), e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 2.4))) * Math.sin(Math.PI * Math.pow(v, 0.8));
          return [b[0], b[1] + 0.04 + tS * e * (1 + 0.25 * Math.sin(vv * 13 + ph)), b[2]];
        }, { flip: false }), S);
      }
    }
  }
  // the leader: a slim spire of needles with a little cap of snow
  if (lod === "near") {
    k.add(new THREE.ConeGeometry(0.38, 1.6, 7, 1, true), N, { pos: [0, top - 0.2, 0] });
    if (sn > 0) k.add(new THREE.ConeGeometry(0.3, 0.9, 7, 1, true), S, { pos: [0, top - 0.05, 0] });
  }
  return { object: k.build("snowPine") };
};
models.add("snowPine", (p, seed) => pineModel(p as PineParams, seed));

// ---------------------------------------------------------------- snowy rock
export const rockMat = () => lift("rock", stone("#8a8a90", "#55565e", { cells: 3, scale: 6, seed: 98, strength: 1.8, mortar: "#404048" }), "#2a2f3c");
const h3 = (x: number, y: number, z: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 17.3) * 43758.5453; return v - Math.floor(v); };
const vnoise3 = (x: number, y: number, z: number, s: number) => {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => h3(ix + dx, iy + dy, iz + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), sx), L(c(0, 1, 0), c(1, 1, 0), sx), sy), L(L(c(0, 0, 1), c(1, 0, 1), sx), L(c(0, 1, 1), c(1, 1, 1), sx), sy), sz);
};
export type RockParams = { size?: number; snow?: number; flat?: number };
/** a weathered boulder: a lumpy, faceted mass (noise and a few planar breaks), half sunk, with snow lying on its upper
 *  faces. Origin: its foot on the ground. size = its width (default 4). */
export const rockModel = (p: RockParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), sz = p.size ?? 4, flat = p.flat ?? 0.6;
  const g = new THREE.IcosahedronGeometry(1, 3), pos = g.getAttribute("position"), v = new THREE.Vector3();
  const planes = Array.from({ length: 5 }, () => ({ n: new THREE.Vector3(r() - 0.5, r() * 0.8 + 0.1, r() - 0.5).normalize(), d: 0.62 + r() * 0.25 }));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = vnoise3(v.x * 1.6, v.y * 1.6, v.z * 1.6, seed) * 0.55 + vnoise3(v.x * 4, v.y * 4, v.z * 4, seed + 1) * 0.18;
    v.multiplyScalar(0.72 + n);
    for (const pl of planes) { const dd = v.dot(pl.n); if (dd > pl.d) v.addScaledVector(pl.n, pl.d - dd); } // broken faces
    v.y *= flat; v.x *= 1 + (r() - 0.5) * 0.02;
    pos.setXYZ(i, v.x * sz * 0.5, v.y * sz * 0.5, v.z * sz * 0.5 * 0.85);
  }
  g.computeBoundingBox(); const lift = -g.boundingBox!.min.y * 0.62; // sunk a third into the ground
  g.translate(0, lift - g.boundingBox!.max.y * 0 , 0); g.deleteAttribute("normal"); g.computeVertexNormals();
  k.add(g, rockMat());
  if ((p.snow ?? 1) > 0) k.add(snowOnTop(g, 0.28 * sz * 0.12 * (p.snow ?? 1) + 0.12, 0.35, seed), snow());
  return { object: k.build("snowRock") };
};
models.add("snowRock", (p, seed) => rockModel(p as RockParams, seed));

// ---------------------------------------------------------------- dry-stone wall (swept along a line)
/** a dry-stone wall built along ground points `pts` (y = ground): a battered body of mortarless stone sunk a little into
 *  the snow, a row of upright coping stones (cock and hen), and a roll of snow along the top. h = height above the
 *  ground, t = thickness at the foot. Draws into the kit. */
export const dryStoneWall = (k: Kit, pts: V3[], h = 1.7, t = 1.0, seed = 0) => {
  if (pts.length < 2) return;
  const DS = dryStone(), S = snow(), r = rng(seed);
  // resample the line every ~0.6 studs
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)), false, "centripetal"), len = curve.getLength(), n = Math.max(2, Math.ceil(len / 0.6));
  const P: THREE.Vector3[] = [], Nn: THREE.Vector3[] = [], Hh: number[] = [];
  for (let i = 0; i <= n; i++) {
    const q = curve.getPointAt(i / n), tg = curve.getTangentAt(i / n); tg.y = 0; tg.normalize();
    P.push(q); Nn.push(new THREE.Vector3(-tg.z, 0, tg.x)); Hh.push(h * (0.92 + 0.12 * Math.sin(i * 0.37 + seed) * Math.sin(i * 0.11 + seed * 2)));
  }
  const pos: number[] = [], tb = t * 0.62;
  for (let i = 0; i < n; i++) {
    const sec = (j: number) => {
      const b = P[j], nn = Nn[j], yb = b.y - 0.5, yt = b.y + Hh[j] - 0.3;
      return [[b.x - nn.x * t / 2, yb, b.z - nn.z * t / 2], [b.x - nn.x * tb / 2, yt, b.z - nn.z * tb / 2], [b.x + nn.x * tb / 2, yt, b.z + nn.z * tb / 2], [b.x + nn.x * t / 2, yb, b.z + nn.z * t / 2]] as V3[];
    };
    const A = sec(i), Bq = sec(i + 1);
    for (let s = 0; s < 3; s++) pos.push(...A[s], ...Bq[s], ...Bq[s + 1], ...A[s], ...Bq[s + 1], ...A[s + 1]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // the sweep above winds one way or the other depending on the turn of the line: make the faces point outward
  const nA = g.getAttribute("normal"), mid = new THREE.Vector3(nA.getX(0), nA.getY(0), nA.getZ(0));
  if (mid.dot(Nn[0]) > 0) { const pp = g.getAttribute("position"); for (let i = 0; i < pp.count; i += 3) { const x = pp.getX(i + 1), y = pp.getY(i + 1), z = pp.getZ(i + 1); pp.setXYZ(i + 1, pp.getX(i + 2), pp.getY(i + 2), pp.getZ(i + 2)); pp.setXYZ(i + 2, x, y, z); } g.computeVertexNormals(); }
  k.add(g, DS);
  // coping: upright stones along the top, leaning a little this way and that
  for (let i = 0; i <= n; i += 1) {
    if (r() < 0.12) continue;
    const b = P[i], nn = Nn[i], yt = b.y + Hh[i] - 0.3, hh = 0.42 + r() * 0.3, yaw = Math.atan2(nn.x, nn.z) / D2R;
    k.box([tb + 0.12, hh, 0.22 + r() * 0.16], DS, { pos: [b.x, yt + hh / 2 - 0.08, b.z], rot: [(r() - 0.5) * 14, yaw, (r() - 0.5) * 6] }, 0.05);
  }
  // snow along the top
  const top: V3[] = P.map((b, i) => [b.x, b.y + Hh[i] + 0.1, b.z]);
  k.add(sweep(top, (tt) => (tb / 2 + 0.16) * capEnv(tt, 0.02), (tt) => 0.3 * capEnv(tt, 0.02) * (0.85 + 0.3 * Math.sin(tt * 40 + seed)), () => new THREE.Vector3(0, 1, 0), { segs: n * 2, radial: 8 }), S);
};

// ---------------------------------------------------------------- lychgate
export type LychgateParams = { /** the lantern under the roof: lit or dark */ lantern?: "lit" | "dark"; /** clear width of the way through */ width?: number };
/** the roofed gate at the top of the path: two low stone side walls carrying four oak posts, wall plates and tie beams
 *  with curved braces, a steep stone-slate roof (gables facing the path, barge boards, a ridge) under thick snow with
 *  icicles, a pair of oak gates standing open, a lantern hung from the tie beam. The way runs along z.
 *  Origin: the middle of the way on the ground. Anchor "lantern": the flame. */
export const lychgateModel = (p: LychgateParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), OAK = timber(), DS = dryStone(), DR = chapelDressed(), S = snow(), SL = slates(), IR = ironM();
  const cw = p.width ?? 4.6, px = cw / 2 + 0.3, pz = 2.0, ph = 6.2, wallH = 1.4;
  // side walls with dressed copings, posts standing on them
  for (const sx of [-1, 1]) {
    k.box([1.2, wallH, 2 * pz + 1.4], DS, { pos: [sx * (px + 0.25), wallH / 2 - 0.3, 0] });
    k.box([1.45, 0.3, 2 * pz + 1.7], DR, { pos: [sx * (px + 0.25), wallH - 0.15, 0] }, 0.04);
    k.add(snowPillow(1.4, 2 * pz + 1.6, 0.3, 3 + sx), S, { pos: [sx * (px + 0.25), wallH, 0] });
    for (const sz of [-1, 1]) {
      k.box([0.5, ph - wallH, 0.5], OAK, { pos: [sx * px, wallH + (ph - wallH) / 2, sz * pz] }, 0.04);
      // curved braces from post to plate and post to tie beam
      k.tube([[sx * px, ph - 1.5, sz * pz], [sx * px, ph - 0.6, sz * (pz - 0.55)], [sx * px, ph - 0.25, sz * (pz - 1.4)]], 0.11, OAK, undefined, 10, 6);
      k.tube([[sx * px, ph - 1.4, sz * pz], [sx * (px - 0.55), ph - 0.55, sz * pz], [sx * (px - 1.35), ph - 0.25, sz * pz]], 0.11, OAK, undefined, 10, 6);
    }
    k.box([0.55, 0.5, 2 * pz + 1.6], OAK, { pos: [sx * px, ph + 0.25, 0] }, 0.04); // wall plate
  }
  for (const sz of [-1, 1]) k.box([2 * px + 0.9, 0.5, 0.5], OAK, { pos: [0, ph + 0.25, sz * pz] }, 0.04); // tie beams
  // the roof: steep, ridge along z (the gables face up and down the path)
  const pitch = 50 * D2R, ov = 0.9, half = px + ov, rise = half * Math.tan(pitch), ry = ph + 0.5 + (px + 0.2) * Math.tan(pitch), slope = half / Math.cos(pitch), rlen = 2 * pz + 2.6;
  for (const sd of [-1, 1]) {
    const mid = slope / 2, cx = sd * Math.cos(pitch) * mid, cy = ry - Math.sin(pitch) * mid + 0.12;
    k.box([slope + 0.15, 0.32, rlen], SL, { pos: [cx, cy, 0], rot: [0, 0, -sd * 50] });
    for (const sz of [-1, 1]) k.box([slope + 0.15, 0.4, 0.12], OAK, { pos: [cx + sd * 0.05, cy - 0.12, sz * (rlen / 2 + 0.05)], rot: [0, 0, -sd * 50] }); // barge boards
    for (let z = -rlen / 2 + 0.5; z <= rlen / 2 - 0.4; z += 0.9) beam(k, [sd * 0.1, ry - 0.3, z], [sd * (half - 0.1), ry - 0.3 - (half - 0.2) * Math.tan(pitch), z], 0.18, 0.24, OAK, 0);
  }
  k.box([0.45, 0.45, rlen + 0.2], OAK, { pos: [0, ry + 0.12, 0], rot: [0, 0, 45] });
  void rise;
  // gable infill: boards in each gable triangle, above the tie beams
  for (const sz of [-1, 1]) {
    k.add(prism([[-px - 0.2, 0], [px + 0.2, 0], [0, (px + 0.2) * Math.tan(pitch)]], 0.12), OAK, { pos: [0, ph + 0.5, sz * pz - 0.06] });
    for (let x = -px; x <= px; x += 0.55) k.box([0.04, Math.max(0.05, (px + 0.2 - Math.abs(x)) * Math.tan(pitch) - 0.1), 0.03], paint("#1e1612", 1), { pos: [x, ph + 0.5 + Math.max(0.05, (px + 0.2 - Math.abs(x)) * Math.tan(pitch) - 0.1) / 2, sz * (pz + 0.08)] });
  }
  // snow on the roof: a thick blanket over both slopes, rounded over the ridge, a lip at each eave
  const sT = 0.95, cosP = Math.cos(pitch), sinP = Math.sin(pitch);
  const topAt = (s: number) => { const a = Math.abs(s), sd = Math.sign(s) || 1; return new THREE.Vector3(sd * a * cosP, ry + 0.3 - a * sinP, 0); };
  k.add(surface(36, 20, (u, v) => {
    const z = (v - 0.5) * (rlen + 0.2), env = capEnv(v, 0.06), sd = u < 0.5 ? -1 : 1, w = u < 0.5 ? u : 1 - u;
    const nOut = new THREE.Vector3(sd * sinP, cosP, 0), down = new THREE.Vector3(sd * cosP, -sinP, 0);
    let P: THREE.Vector3;
    if (w >= 0.12) {
      const s = ((0.5 - w) / 0.38) * slope, near = Math.min(1, s / 1.2), n = nOut.clone().lerp(new THREE.Vector3(0, 1, 0), 1 - near * near).normalize();
      P = topAt(sd * Math.max(1e-4, s)).addScaledVector(n, sT * env * (0.85 + 0.15 * near) * (1 + 0.1 * Math.sin(z * 2 + u * 20 + seed)));
    } else {
      const q = w / 0.12, ang = q * Math.PI * 1.1, rad = sT * 0.6 * env, C = topAt(sd * slope).addScaledVector(nOut, sT * 0.4 * env);
      P = C.addScaledVector(nOut, Math.cos(Math.PI - ang) * -rad).addScaledVector(down, Math.sin(ang) * rad);
    }
    P.y -= (1 - env) * 0.6;
    return [P.x, P.y, z];
  }, { flip: true }), S);
  for (const sd of [-1, 1]) { const e = topAt(sd * slope); icicles(k, [e.x + sd * 0.2, e.y - 0.15, -rlen / 2 + 0.3], [e.x + sd * 0.2, e.y - 0.15, rlen / 2 - 0.3], 12, 1.0, seed + sd); }
  // the gates: two framed oak leaves with a diagonal brace, standing open against the inner faces of the posts
  for (const sx of [-1, 1]) {
    const gw = cw / 2 - 0.1, hinge: V3 = [sx * (px - 0.3), 0, -pz + 0.3], ang = sx * 72;
    const at = (x: number, y: number, z = 0): Xf => { const a = ang * D2R, xx = -sx * x; return { pos: [hinge[0] + Math.cos(a) * xx + Math.sin(a) * z, hinge[1] + y, hinge[2] - Math.sin(a) * xx + Math.cos(a) * z], rot: [0, ang, 0] }; };
    for (const y of [0.55, 2.6]) k.box([gw, 0.22, 0.14], OAK, at(gw / 2, y), 0.02);
    for (const x of [0.12, gw - 0.12]) k.box([0.2, 2.6, 0.16], OAK, at(x, 1.6), 0.02);
    for (let x = 0.4; x < gw - 0.3; x += 0.36) k.box([0.12, 2.0, 0.08], OAK, at(x, 1.55, 0.02));
    const br = Math.hypot(gw - 0.3, 1.9), ba = Math.atan2(1.9, gw - 0.3) / D2R;
    k.box([br, 0.16, 0.1], OAK, { ...at(gw / 2, 1.55, -0.08), rot: [0, ang, sx * ba] });
    for (const y of [0.55, 2.6]) k.box([0.5, 0.1, 0.03], IR, at(0.2, y, 0.09));
  }
  // the lantern hung from the downhill tie beam
  const lit = (p.lantern ?? "lit") === "lit";
  const ln = lanternModel({ lit, width: 0.6, height: 0.95 }, seed + 5);
  const ly = ph - 2.0;
  ln.object.position.set(0, ly, -pz); k.keep(ln.object);
  k.tube([[0, ph, -pz], [0, ly + 1.75, -pz]], 0.025, IR, undefined, 4, 4);
  const fl = ln.anchors!.flame, lantern: V3 = [fl[0], fl[1] + ly, fl[2] - pz];
  if (lit) k.add(new THREE.PlaneGeometry(2.6, 2.6), haloMat("#ffc070", 0.3), { pos: lantern });
  void r;
  return { object: k.build("lychgate"), anchors: { lantern, top: [0, ry + sT, 0] } };
};
models.add("lychgate", (p, seed) => lychgateModel(p as LychgateParams, seed));
