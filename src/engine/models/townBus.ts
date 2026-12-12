// TOWN BUS ("townBus") for "Don't Answer The Midnight Knock": an old rounded small-town bus of the 1950s, cream over a
// deep red, with a chrome bumper and grille, round headlights, a destination blind, a two-leaf folding front door on
// the kerb side with a step inside it, and a lit interior (seats, chrome rails, the driver's seat behind a big wheel).
//
// Local frame: the front faces +x, the kerb (door) side is +z, the origin is on the ground at the footprint's centre.
// 26.5 long (x -13.2 .. 13.3), 9.4 wide (z -4.7 .. 4.7; the mirrors stick out to 5.3), 10.5 tall to the roof
// (about 11 with snow on it). Floor inside at y 2.2; the step inside the door at y 1.15.
//
// In the street (fireStreet, houses at x = +-10, road snow top 0.35, the gutter from |x| 8.5, the kerb 8.95 .. 9.3) a bus
// stopped at the right-hand kerb, heading away from a camera at +z: pos [3.6, 0.15, zc], rotY 90 (local +z = world +x,
// local +x = world -z). Its kerb side is then at x 8.3, just inside the gutter, and the wheels sit 0.2 down in the road
// snow. A local point [x, y, z] lands at world [3.6 + z, 0.15 + y, zc - x]; a local yaw Y becomes world Y + 90.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, toTexture } from "../tex/textures";
import { Kit, type V3 } from "./kit";
import { glass, glow, metal, paint, snow } from "./mats";
import { surface } from "./props";
import { models, type Built } from "./registry";

const D2R = Math.PI / 180;
const cache = new Map<string, unknown>();
const once = <T,>(key: string, make: () => T): T => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key) as T; };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- the plan at the waist
// A closed outline traversed: the kerb side toward +x, round the front toward -z, the far side toward -x, round the
// rear toward +z. Straight sides at z = +-HW from x = XR to XF, rounded corners, a gently bulging front and rear.
const HW = 4.7, XF = 11.4, XR = -11.7, RF = 1.6, RR = 1.3, BULGE_F = 0.3, BULGE_R = 0.2;
type PlanPt = { x: number; z: number; nx: number; nz: number };
const PLAN = (() => {
  const pts: [number, number][] = [], marks: Record<string, number> = {};
  const seg = (name: string, n: number, f: (t: number) => [number, number]) => { marks[name] = pts.length; for (let i = 0; i < n; i++) pts.push(f(i / n)); };
  const zf = HW - RF, zr = HW - RR;
  seg("kerb", 160, (t) => [XR + (XF - XR) * t, HW]);
  seg("cornerFR", 24, (t) => { const a = (90 - 90 * t) * D2R; return [XF + RF * Math.cos(a), zf + RF * Math.sin(a)]; });
  seg("front", 48, (t) => { const z = zf - 2 * zf * t; return [XF + RF + BULGE_F * (1 - (z / zf) ** 2), z]; });
  seg("cornerFL", 24, (t) => { const a = (-90 * t) * D2R; return [XF + RF * Math.cos(a), -zf + RF * Math.sin(a)]; });
  seg("far", 160, (t) => [XF - (XF - XR) * t, -HW]);
  seg("cornerRL", 20, (t) => { const a = (-90 - 90 * t) * D2R; return [XR + RR * Math.cos(a), -zr + RR * Math.sin(a)]; });
  seg("rear", 40, (t) => { const z = -zr + 2 * zr * t; return [XR - RR - BULGE_R * (1 - (z / zr) ** 2), z]; });
  seg("cornerRR", 20, (t) => { const a = (180 - 90 * t) * D2R; return [XR + RR * Math.cos(a), zr + RR * Math.sin(a)]; });
  const n = pts.length, s = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i % n]; s[i] = s[i - 1] + Math.hypot(bx - ax, bz - az); }
  const P: PlanPt[] = pts.map(([x, z], i) => {
    const [px, pz] = pts[(i - 1 + n) % n], [qx, qz] = pts[(i + 1) % n], tx = qx - px, tz = qz - pz, l = Math.hypot(tx, tz);
    return { x, z, nx: -tz / l, nz: tx / l };
  });
  const len = s[n];
  const at = (sv: number): PlanPt => {
    const q = ((sv % len) + len) % len;
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= q) lo = m; else hi = m; }
    const a = P[lo], b = P[(lo + 1) % n], t = (q - s[lo]) / (s[lo + 1] - s[lo]);
    const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, nl = Math.hypot(nx, nz);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: nx / nl, nz: nz / nl };
  };
  const sOf = (name: string) => s[marks[name]];
  /** arc length at a point of the kerb side / far side given x, or of the front / rear face given z */
  const kerbS = (x: number) => sOf("kerb") + (x - XR);
  const farS = (x: number) => sOf("far") + (XF - x);
  const faceS = (name: "front" | "rear", z: number) => {
    const i0 = marks[name], i1 = name === "front" ? marks.cornerFL : marks.cornerRR;
    let best = i0;
    for (let i = i0; i < i1; i++) if (Math.abs(P[i].z - z) < Math.abs(P[best].z - z)) best = i;
    return s[best];
  };
  return { at, len, n, kerbS, farS, faceS, sOf };
})();

// ---------------------------------------------------------------- body heights
const FLOOR = 2.2, STEP = 1.15, BELT = 4.6, EAVE = 8.6, ROOF_H = 1.9, SKIRT = 0.95, T = 0.14;
const WHEELS = [4.4, -7.6], WR = 1.45, ARCH = 1.88, WY = 1.45;
/** how far the skin sits in from the plan at height y: tucked under at the skirt, leaning in above the waist */
const inset = (y: number) => (y < 1.6 ? 0.18 * ((1.6 - y) / 0.65) ** 2 : 0) + (y > BELT ? 0.35 * ((y - BELT) / (EAVE - BELT)) ** 1.6 : 0);
/** the bottom of the side skin: the skirt, rising over each wheel in an arch */
const skirtAt = (p: PlanPt) => {
  let y = SKIRT;
  if (Math.abs(p.z) > HW - 0.6) for (const xw of WHEELS) { const dx = p.x - xw; if (Math.abs(dx) < ARCH) y = Math.max(y, WY + Math.sqrt(ARCH * ARCH - dx * dx)); }
  return y;
};
// the roof: from the eaves (the top of the window band) over rounded edges to a flat top, the same falloff all round
const RIM = inset(EAVE), CX0 = XR - RR - BULGE_R + RIM + 4.35, CX1 = XF + RF + BULGE_F - RIM - 4.35, MR = 2.6;
const roofPt = (sv: number, v: number, lift = 0, shrink = 0): V3 => {
  const p = PLAN.at(sv), rx = p.x - p.nx * (RIM + shrink), rz = p.z - p.nz * (RIM + shrink), cx = clamp(rx, CX0, CX1);
  const th = (v * Math.PI) / 2, r = Math.pow(Math.cos(th), 2 / MR), h = Math.pow(Math.sin(th), 2 / MR);
  return [cx + (rx - cx) * r, EAVE + (ROOF_H - shrink) * h + lift, rz * r];
};

// ---------------------------------------------------------------- materials
const ownMat = (key: string, make: () => THREE.Material) => once("bus " + key, make);
const BLIND_W = 4.0, BLIND_H = 0.78;
const blindMat = (text: string, lit: number) => ownMat(`blind ${text} ${lit}`, () => {
  const W = 1024, H = Math.round((1024 * BLIND_H) / BLIND_W), { canvas, ctx } = makeCanvas(W, H);
  ctx.fillStyle = "#121214"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#f6ecc8"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  let size = Math.round(H * 0.78); ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
  while (ctx.measureText(text).width > W * 0.9 && size > 20) { size -= 4; ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`; }
  ctx.fillText(text, W / 2, H / 2 + size * 0.04);
  const t = toTexture(canvas); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.35 + 0.55 * lit, roughness: 0.5 });
});
const seatCloth = () => ownMat("moquette", () => {
  const { canvas, ctx } = makeCanvas(256), r = rng(12);
  ctx.fillStyle = "#7a2228"; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) { ctx.fillStyle = r() < 0.5 ? "#c89a3a" : "#2a3a6a"; const x = (i % 8) * 32 + 8, y = Math.floor(i / 8) * 32 + 8; ctx.beginPath(); ctx.moveTo(x + 8, y); ctx.lineTo(x + 16, y + 8); ctx.lineTo(x + 8, y + 16); ctx.lineTo(x, y + 8); ctx.fill(); }
  const t = toTexture(canvas, [2, 2]); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 });
});

export type TownBusParams = {
  /** the lower body (default deep red) and the upper body and roof (default cream) */ color?: string; color2?: string;
  /** the folding front door: 0 shut .. 1 folded wide open */ door?: number;
  /** the lights: the saloon lights and lamps inside, the headlights (true / false or 0 .. 1; default on) */ lit?: boolean | number;
  /** snow on the roof, the wheel arches and the window ledges, slush on the bumpers (0 .. 1.5, default 1) */ snow?: number;
  /** the destination blind (default "TOWN SQUARE") */ sign?: string;
};

export const townBusModel = (p: TownBusParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 31 + 7);
  const lit = p.lit === undefined || p.lit === true ? 1 : p.lit === false ? 0 : clamp(p.lit, 0, 1);
  const sn = clamp(p.snow ?? 1, 0, 1.5), doorK = clamp(p.door ?? 0, 0, 1);
  const RED = paint(p.color ?? "#8a1a22", 0.32), CREAM = paint(p.color2 ?? "#efe2c0", 0.34);
  const CHROME = metal("#eef0f4", 0.14, 0.62), RUBBER = paint("#18181a", 0.7), TYRE = paint("#1b1b1d", 0.92), DARK = paint("#121214", 0.95);
  const GLASS = glass("#b4c8d2", 0.26), LINING = paint("#efe6cf", 0.8), PANEL = paint("#7a5638", 0.6), FLOORM = paint("#3e342e", 0.85);
  const LIGHT = lit > 0 ? glow("#fff1cf", 0.8 + 0.3 * lit) : paint("#e8e4d8", 0.4);
  const WELL = ownMat("well", () => new THREE.MeshStandardMaterial({ color: "#101012", roughness: 1, side: THREE.DoubleSide }));
  const SNOW = snow({ scale: 5 }), SLUSH = snow({ color: "#cfcbc4", dark: "#8e8a84", scale: 3, seed: 44 });

  // ---- the skin: everything between the skirt and the eaves, cut by the windows, the windscreen and the door
  type Hole = { s0: number; s1: number; y0: number; y1: number; door?: boolean };
  const holes: Hole[] = [];
  const W0 = 5.0, W1 = 8.2;
  const panes = [[-11.0, -8.75], [-8.35, -6.1], [-5.7, -3.45], [-3.05, -0.8], [-0.4, 1.85], [2.25, 4.5], [4.9, 6.4]];
  for (const [a, b] of panes) { holes.push({ s0: PLAN.kerbS(a), s1: PLAN.kerbS(b), y0: W0, y1: W1 }); holes.push({ s0: PLAN.farS(b), s1: PLAN.farS(a), y0: W0, y1: W1 }); }
  const DX0 = 6.8, DX1 = 11.2, DOOR_TOP = 8.4;
  holes.push({ s0: PLAN.kerbS(DX0), s1: PLAN.kerbS(DX1), y0: STEP - 0.15, y1: DOOR_TOP, door: true });
  holes.push({ s0: PLAN.farS(11.0), s1: PLAN.farS(6.8), y0: W0, y1: W1 }); // the driver's window
  holes.push({ s0: PLAN.faceS("front", 2.95), s1: PLAN.faceS("front", 0.1), y0: 4.95, y1: 8.3 });
  holes.push({ s0: PLAN.faceS("front", -0.1), s1: PLAN.faceS("front", -2.95), y0: 4.95, y1: 8.3 });
  holes.push({ s0: PLAN.faceS("rear", -2.3), s1: PLAN.faceS("rear", 2.3), y0: 5.9, y1: 8.2 });
  // curved corner windows either side of the windscreen (the driver and a kid on the step show through them)
  holes.push({ s0: PLAN.sOf("cornerFR") + 0.3, s1: PLAN.sOf("front") - 0.12, y0: 4.95, y1: 8.3 });
  holes.push({ s0: PLAN.sOf("cornerFL") + 0.12, s1: PLAN.sOf("far") - 0.12, y0: 4.95, y1: 8.3 });
  const cuts = [...new Set([0, PLAN.len, ...holes.flatMap((h) => [h.s0, h.s1])])].sort((a, b) => a - b);
  const skin = (s0: number, s1: number, y0: number | null, y1: number, mat: THREE.Material, inner: THREE.Material) => {
    const nu = Math.max(2, Math.ceil((s1 - s0) / 0.2)), nv = 10;
    for (const [flip, extra, m] of [[false, 0, mat], [true, T, inner]] as const) k.add(surface(nu, nv, (u, v) => {
      const s = s0 + (s1 - s0) * u, q = PLAN.at(s), ya = y0 ?? skirtAt(q), y = ya + (y1 - ya) * v, d = inset(y) + extra;
      return [q.x - q.nx * d, y, q.z - q.nz * d];
    }, { flip }), m);
  };
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1]; if (b - a < 1e-4) continue;
    const mid = (a + b) / 2, h = holes.find((o) => o.s0 <= mid && mid <= o.s1);
    const spans: [number | null, number][] = h ? [[null, h.y0], [h.y1, EAVE]] : [[null, EAVE]];
    for (const [ya, yb] of spans) {
      // red up to the waist, cream above it
      if (ya === null) { if (h && h.y0 <= BELT) { if (h.y0 > SKIRT + 0.1) skin(a, b, null, h.y0, RED, PANEL); } else { skin(a, b, null, BELT, RED, PANEL); skin(a, b, BELT, yb, CREAM, LINING); } }
      else if (ya < BELT) { skin(a, b, ya, BELT, RED, PANEL); skin(a, b, BELT, yb, CREAM, LINING); }
      else if (yb - ya > 0.01) skin(a, b, ya, yb, CREAM, LINING);
    }
  }
  // reveals round each opening (rubber round the windows), glass in the windows
  const edgeS = (s: number, y0: number, y1: number, m: THREE.Material, flip: boolean) => k.add(surface(1, 8, (u, v) => {
    const q = PLAN.at(s), y = y0 + (y1 - y0) * v, d = inset(y) + T * u; return [q.x - q.nx * d, y, q.z - q.nz * d];
  }, { flip }), m);
  const edgeY = (s0: number, s1: number, y: number, m: THREE.Material, flip: boolean) => k.add(surface(Math.max(2, Math.ceil((s1 - s0) / 0.2)), 1, (u, v) => {
    const q = PLAN.at(s0 + (s1 - s0) * u), d = inset(y) + T * v; return [q.x - q.nx * d, y, q.z - q.nz * d];
  }, { flip }), m);
  for (const h of holes) {
    const m = h.door ? CREAM : RUBBER;
    edgeS(h.s0, h.y0, h.y1, m, false); edgeS(h.s1, h.y0, h.y1, m, true);
    edgeY(h.s0, h.s1, h.y1, m, true); if (!h.door) edgeY(h.s0, h.s1, h.y0, m, false);
    if (!h.door) k.add(surface(Math.max(2, Math.ceil((h.s1 - h.s0) / 0.25)), 6, (u, v) => {
      const q = PLAN.at(h.s0 + (h.s1 - h.s0) * u), y = h.y0 + (h.y1 - h.y0) * v, d = inset(y) + 0.05; return [q.x - q.nx * d, y, q.z - q.nz * d];
    }), GLASS);
  }
  // the roof, its lining, and the lights and rails under it
  const NU = 220;
  k.add(surface(NU, 18, (u, v) => roofPt(u * PLAN.len, v), { closeU: true }), CREAM);
  k.add(surface(NU, 18, (u, v) => roofPt(u * PLAN.len, v, 0, T), { closeU: true, flip: true }), LINING);
  // chrome: the waist strip and a rub strip, broken at the door; the drip rail over the windows
  const strip = (y: number, out: number, rad: number, m: THREE.Material, skipDoor: boolean) => {
    const runs: [number, number][] = skipDoor ? [[PLAN.kerbS(DX1) + 0.05, PLAN.len + PLAN.kerbS(DX0) - 0.05]] : [[0, PLAN.len]];
    for (const [a, b] of runs) {
      const pts: THREE.Vector3[] = [], n = Math.ceil((b - a) / 0.5);
      for (let i = 0; i <= (skipDoor ? n : n - 1); i++) { const q = PLAN.at(a + ((b - a) * i) / n), d = inset(y) - out; pts.push(new THREE.Vector3(q.x - q.nx * d, y, q.z - q.nz * d)); }
      k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, !skipDoor), n * 2, rad, 6, !skipDoor), m);
    }
  };
  strip(BELT, 0.04, 0.06, CHROME, true); strip(3.7, 0.03, 0.045, CHROME, true); strip(EAVE - 0.05, 0.05, 0.05, CREAM, false);

  // ---- wheels, wheel wells, the underbody
  for (const xw of WHEELS) for (const sz of [-1, 1]) {
    const zc = sz * (HW - 0.58);
    k.add(new THREE.TorusGeometry(WR - 0.38, 0.38, 14, 32), TYRE, { pos: [xw, WY, zc], scale: [1, 1, 1.35] });
    k.cyl(0.78, 0.78, 0.5, RED, { pos: [xw, WY, zc + sz * 0.02], rot: [90, 0, 0] }, 28);
    k.add(new THREE.SphereGeometry(0.46, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), CHROME, { pos: [xw, WY, zc + sz * 0.22], rot: [sz * 90, 0, 0], scale: [1, 0.45, 1] });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.cyl(0.05, 0.05, 0.08, CHROME, { pos: [xw + Math.cos(a) * 0.6, WY + Math.sin(a) * 0.6, zc + sz * 0.27], rot: [90, 0, 0] }, 6); }
    if (xw < 0) k.add(new THREE.TorusGeometry(WR - 0.4, 0.36, 10, 28), TYRE, { pos: [xw, WY, zc - sz * 1.0], scale: [1, 1, 1.3] }); // twin rear tyres
    k.add(surface(16, 2, (u, v) => { const a = u * Math.PI; return [xw + ARCH * Math.cos(a), WY + ARCH * Math.sin(a), sz * (HW - 0.05 - 1.9 * v)]; }), WELL);
    // mud flaps behind the wheels
    k.box([0.06, 0.9, 1.0], RUBBER, { pos: [xw - ARCH + 0.05, 0.95, sz * (HW - 0.6)] });
  }
  k.box([25.6, 1.3, 4.6], DARK, { pos: [0, 1.35, 0] });
  for (const xw of WHEELS) for (const sz of [-1, 1]) { // the wheel boxes inside, over the tyres
    k.box([2 * ARCH + 0.3, WY + ARCH + 0.12 - FLOOR, 2.0], PANEL, { pos: [xw, (WY + ARCH + 0.12 + FLOOR) / 2, sz * (HW - 1.15)] }, 0.12);
  }

  // ---- the floor, the step well inside the door, the interior
  const back = XR - RR, frontIn = XF + RF - 0.2;
  k.box([DX0 - back, 0.2, 2 * HW - 0.3], FLOORM, { pos: [(back + DX0) / 2, FLOOR - 0.1, 0] });
  k.box([DX1 - DX0, 0.2, HW - 0.15 + 2.95], FLOORM, { pos: [(DX0 + DX1) / 2, FLOOR - 0.1, (2.95 - (HW - 0.15)) / 2] });
  k.box([frontIn - DX1, 0.2, 2 * HW - 0.4], FLOORM, { pos: [(DX1 + frontIn) / 2, FLOOR - 0.1, 0] });
  k.box([DX1 - DX0 - 0.1, STEP - 0.95, HW - 3.0], FLOORM, { pos: [(DX0 + DX1) / 2, (STEP + 0.95) / 2, (3.0 + HW) / 2] });
  k.box([DX1 - DX0 - 0.1, 0.06, 0.12], CHROME, { pos: [(DX0 + DX1) / 2, STEP, HW - 0.1] });
  k.box([DX1 - DX0, FLOOR - STEP, 0.12], PANEL, { pos: [(DX0 + DX1) / 2, (FLOOR + STEP) / 2, 2.95] });
  k.box([DX1 - DX0 - 0.1, 0.06, 0.12], CHROME, { pos: [(DX0 + DX1) / 2, FLOOR, 3.0] });
  for (const x of [DX0 + 0.06, DX1 - 0.06]) k.box([0.12, FLOOR - 0.9, HW - 2.95], PANEL, { pos: [x, (FLOOR + 0.9) / 2, (2.95 + HW) / 2] });
  // grab poles either side of the entrance
  for (const x of [DX0 + 0.25, DX1 - 0.25]) k.cyl(0.06, 0.06, EAVE + 1.2 - STEP, CHROME, { pos: [x, (EAVE + 1.2 + STEP) / 2, 3.1] }, 10);
  // seats: pairs facing forward either side of the aisle, a bench across the back
  const CL = seatCloth();
  const seat = (x: number, z0: number, z1: number) => {
    const w = z1 - z0, zc = (z0 + z1) / 2, top = FLOOR + 1.65;
    k.box([1.45, 0.34, w - 0.1], CL, { pos: [x + 0.05, top - 0.17, zc] }, 0.1);
    k.box([0.32, 2.3, w - 0.1], CL, { pos: [x - 0.75, top + 1.05, zc], rot: [0, 0, 8] }, 0.1);
    k.box([0.06, 0.06, w], CHROME, { pos: [x - 0.62, top + 2.25, zc] });
    k.cyl(0.07, 0.07, w - 0.1, CHROME, { pos: [x - 0.6, top + 2.25, zc], rot: [90, 0, 0] }, 10);
    k.box([1.3, top - 0.34 - FLOOR, 0.1], CHROME, { pos: [x, (FLOOR + top - 0.34) / 2, zc], }, 0.03);
    k.cyl(0.05, 0.05, top - 0.34 - FLOOR, CHROME, { pos: [x + 0.55, (FLOOR + top - 0.34) / 2, Math.abs(z0) < Math.abs(z1) ? z0 + 0.1 : z1 - 0.1] }, 8);
  };
  for (const x of [5.4, 2.8, 0.2, -2.4, -5.0, -7.6]) { seat(x, 1.15, HW - 0.35); seat(x, -(HW - 0.35), -1.15); }
  seat(-10.6, -(HW - 0.35), HW - 0.35);
  // poles at the aisle, rails along the ceiling, the saloon lights
  for (const x of [5.9, 0.7, -4.5]) for (const z of [-1.1, 1.1]) k.cyl(0.055, 0.055, EAVE + 1.65 - FLOOR, CHROME, { pos: [x, (EAVE + 1.65 + FLOOR) / 2, z] }, 10);
  for (const z of [-1.35, 1.35]) k.cyl(0.06, 0.06, 19, CHROME, { pos: [-1.5, EAVE + 0.95, z], rot: [0, 0, 90] }, 10);
  for (const z of [-0.75, 0.75]) for (let x = -10; x <= 8; x += 3) k.box([1.1, 0.08, 0.36], LIGHT, { pos: [x, EAVE + ROOF_H - T - 0.1, z] }, 0.03);
  // ---- the driver's place: a seat on a pedestal, the big wheel on its column, the dashboard, a fare box
  const DS: V3 = [9.6, FLOOR, -2.45], seatTop = FLOOR + 1.65;
  k.box([1.6, 0.4, 1.8], paint("#3a2a24", 0.6), { pos: [DS[0] + 0.1, seatTop - 0.2, DS[2]] }, 0.12);
  k.box([0.34, 2.4, 1.8], paint("#3a2a24", 0.6), { pos: [DS[0] - 0.78, seatTop + 1.1, DS[2]], rot: [0, 0, 10] }, 0.12);
  k.cyl(0.18, 0.28, seatTop - 0.4 - FLOOR, CHROME, { pos: [DS[0], (FLOOR + seatTop - 0.4) / 2, DS[2]] }, 12);
  const WC = new THREE.Vector3(11.0, 5.75, DS[2]), tilt = 35 * D2R;
  const wm = new THREE.Matrix4().compose(WC, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0)), new THREE.Vector3(1, 1, 1));
  const wheelM = paint("#e9dfc6", 0.35);
  k.add(new THREE.TorusGeometry(0.95, 0.08, 10, 44), wheelM, wm);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + Math.PI / 2; const g = new THREE.BoxGeometry(0.9, 0.08, 0.05); g.translate(0.45, 0, 0); g.rotateZ(a); k.add(g, CHROME, wm); }
  k.add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 14).rotateX(Math.PI / 2), CHROME, wm);
  const colTop = WC.clone(), colBot = new THREE.Vector3(12.3, FLOOR + 0.6, DS[2]), colMid = colTop.clone().add(colBot).multiplyScalar(0.5);
  k.add(new THREE.CylinderGeometry(0.1, 0.13, colTop.distanceTo(colBot), 10), paint("#2a2624", 0.5),
    new THREE.Matrix4().compose(colMid, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), colBot.clone().sub(colTop).normalize()), new THREE.Vector3(1, 1, 1)));
  k.box([0.9, 0.18, 2 * HW - 1.4], paint("#2e2826", 0.5), { pos: [12.45, 4.85, -0.3] }, 0.06);
  k.box([0.6, 2.4, 2 * HW - 1.4], PANEL, { pos: [12.75, FLOOR + 1.2, -0.3] });
  for (const z of [-3.2, -2.2]) k.cyl(0.16, 0.16, 0.05, paint("#e8e4d8", 0.4), { pos: [12.35, 5.0, z], rot: [0, 0, 70] }, 16); // the speedometer and a gauge
  k.box([0.55, 0.85, 0.6], CHROME, { pos: [10.6, 4.25, -0.85] }, 0.08); k.cyl(0.07, 0.07, 3.82 - FLOOR, CHROME, { pos: [10.6, (FLOOR + 3.82) / 2, -0.85] }, 8);
  k.box([0.06, 0.7, 1.6], paint("#2a2a2c", 0.4), { pos: [12.3, 8.1, -2.4], rot: [0, 0, -12] }, 0.03); // the inside mirror

  // ---- the folding door: two leaves of two glazed panels each, folding into the bus (hinged at the jambs)
  const zD = HW - 0.32, pw = (DX1 - DX0) / 4, ph = DOOR_TOP - STEP - 0.08, al = doorK * 84 * D2R;
  const panel = (m: THREE.Matrix4) => {
    const add = (g: THREE.BufferGeometry, mat: THREE.Material) => k.add(g, mat, m);
    const box = (w: number, h: number, d: number, x: number, y: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, 0); add(g, CREAM); };
    box(pw, 0.22, 0.1, pw / 2, 0.11); box(pw, 0.22, 0.1, pw / 2, ph - 0.11); box(0.14, ph, 0.1, 0.07, ph / 2); box(0.14, ph, 0.1, pw - 0.07, ph / 2);
    box(pw, 0.14, 0.1, pw / 2, 2.0);
    const lo = new THREE.BoxGeometry(pw - 0.2, 1.8, 0.06); lo.translate(pw / 2, 1.1, 0); add(lo, RED);
    const gl = new THREE.BoxGeometry(pw - 0.24, ph - 2.35, 0.03); gl.translate(pw / 2, 2.07 + (ph - 2.35) / 2, 0); add(gl, GLASS);
    const kick = new THREE.BoxGeometry(pw - 0.1, 0.25, 0.11); kick.translate(pw / 2, 0.35, 0); add(kick, CHROME);
    const rail = new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8); rail.translate(pw - 0.2, 3.6, 0.08); add(rail, CHROME);
  };
  const leafM = (x: number, z: number, yaw: number) => new THREE.Matrix4().compose(new THREE.Vector3(x, STEP + 0.04, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
  for (const side of [1, -1]) { // side 1: the rear leaf, hinged at DX0; -1: the front leaf at DX1
    const hx = side > 0 ? DX0 : DX1, base = side > 0 ? 0 : Math.PI;
    const aYaw = base + side * al, ax = hx + side * pw * Math.cos(al), az = zD - pw * Math.sin(al);
    panel(leafM(hx, zD, aYaw));
    panel(leafM(ax, az, base - side * al));
  }
  // the rubber seal along the top of the doorway
  k.box([DX1 - DX0, 0.12, 0.2], RUBBER, { pos: [(DX0 + DX1) / 2, DOOR_TOP - 0.06, zD] });

  // ---- the front: windscreen pillar and wipers, the destination blind, grille, headlights, bumper, mirrors
  const fx = (z: number) => XF + RF + BULGE_F * (1 - (z / (HW - RF)) ** 2);
  k.box([0.2, 3.4, 0.22], CREAM, { pos: [fx(0) - inset(6.6) - 0.05, 6.62, 0], rot: [0, 0, 3] });
  for (const z of [-1.5, 1.5]) k.box([0.05, 1.4, 0.05], RUBBER, { pos: [fx(z) - 0.32, 5.6, z + 0.25], rot: [25 * Math.sign(z), 0, 0] });
  const bX = 13.1, bY = 9.25;
  k.box([1.3, 1.35, BLIND_W + 0.7], CREAM, { pos: [bX - 0.7, bY, 0] }, 0.25);
  k.box([0.12, BLIND_H + 0.22, BLIND_W + 0.22], CHROME, { pos: [bX - 0.04, bY, 0] }, 0.05);
  k.add(new THREE.PlaneGeometry(BLIND_W, BLIND_H), blindMat(p.sign ?? "TOWN SQUARE", lit), { pos: [bX + 0.03, bY, 0], rot: [0, 90, 0] });
  // grille: a chrome surround, horizontal bars over a dark mouth; a badge
  k.box([0.3, 2.0, 3.6], DARK, { pos: [fx(0) - 0.08, 2.7, 0] });
  k.box([0.34, 0.14, 3.8], CHROME, { pos: [fx(0) - 0.02, 3.72, 0] }, 0.05); k.box([0.34, 0.14, 3.8], CHROME, { pos: [fx(0) - 0.02, 1.68, 0] }, 0.05);
  for (const z of [-1.86, 1.86]) k.box([0.34, 2.18, 0.14], CHROME, { pos: [fx(1.8) - 0.04, 2.7, z] }, 0.05);
  for (let i = 0; i < 6; i++) k.box([0.12, 0.09, 3.6], CHROME, { pos: [fx(0) + 0.02, 1.95 + i * 0.3, 0] }, 0.03);
  k.cyl(0.26, 0.26, 0.1, CHROME, { pos: [fx(0) + 0.12, 4.15, 0], rot: [0, 0, 90] }, 20);
  k.cyl(0.18, 0.18, 0.04, RED, { pos: [fx(0) + 0.18, 4.15, 0], rot: [0, 0, 90] }, 20);
  const HEAD = lit > 0 ? glow("#fff4d8", 1.2) : glass("#f4f2ea", 0.9);
  for (const z of [-3.05, 3.05]) {
    const x = fx(z * 0.98) + 0.02;
    k.cyl(0.52, 0.56, 0.36, CHROME, { pos: [x, 3.05, z], rot: [0, 0, 90] }, 24);
    k.add(new THREE.SphereGeometry(0.44, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), HEAD, { pos: [x + 0.16, 3.05, z], rot: [0, 0, -90], scale: [1, 0.35, 1] });
    k.cyl(0.14, 0.14, 0.12, paint("#e8902a", 0.3), { pos: [x, 4.1, z * 0.96], rot: [0, 0, 90] }, 12);
  }
  // bumpers: a fat chrome bar wrapping round the front corners (and the rear), overriders
  const bumper = (s0: number, s1: number, y: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) { const q = PLAN.at(s0 + ((s1 - s0) * i) / 40); pts.push(new THREE.Vector3(q.x + q.nx * 0.28, y, q.z + q.nz * 0.28)); }
    k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.27, 10, false), CHROME);
    return pts;
  };
  const fb = bumper(PLAN.kerbS(10.4), PLAN.farS(10.4), 1.3);
  const rb = bumper(PLAN.farS(-10.8), PLAN.kerbS(-10.8) + PLAN.len, 1.3);
  for (const z of [-1.9, 1.9]) { k.box([0.22, 1.1, 0.28], CHROME, { pos: [fx(z) + 0.42, 1.55, z] }, 0.09); k.box([0.22, 1.1, 0.28], CHROME, { pos: [XR - RR - BULGE_R - 0.4, 1.55, z] }, 0.09); }
  for (const sz of [-1, 1]) { // mirrors on arms at the front corners
    k.tube([[11.9, 7.4, sz * 4.55], [12.6, 7.9, sz * 5.0], [12.9, 7.9, sz * 5.25]], 0.05, CHROME, undefined, 12, 6);
    k.box([0.18, 1.0, 0.6], RUBBER, { pos: [12.95, 7.6, sz * 5.3] }, 0.06);
  }
  // ---- the rear: the engine louvres, tail lights
  const rx = XR - RR - BULGE_R;
  k.box([0.2, 1.9, 4.2], DARK, { pos: [rx + 0.02, 2.8, 0] });
  for (let i = 0; i < 7; i++) k.box([0.12, 0.08, 4.0], CREAM, { pos: [rx - 0.04, 2.0 + i * 0.27, 0] });
  for (const z of [-3.6, 3.6]) { k.box([0.2, 0.7, 0.45], glow("#d8201a", 0.9), { pos: [XR - RR * 0.55 - 0.05, 3.2, z] }, 0.06); k.box([0.16, 0.3, 0.38], paint("#e8902a", 0.3), { pos: [XR - RR * 0.55 - 0.05, 3.8, z] }, 0.05); }

  // ---- snow and slush
  if (sn > 0) {
    // the roof: a blanket, thickest in the middle, thinning out over the rounded edges, a little lumpy
    const bump = (x: number, z: number) => 0.06 * Math.sin(x * 1.7 + seed) * Math.sin(z * 2.3 + seed * 0.7) + 0.04 * Math.sin(x * 4.1 - z * 3.3);
    k.add(surface(NU, 16, (u, v) => {
      const vv = 0.3 + 0.7 * v, q = roofPt(u * PLAN.len, vv), th = sn * (0.42 * smooth(0.3, 0.75, vv) + 0.05) + bump(q[0], q[2]) * smooth(0.3, 0.8, vv) * sn;
      return [q[0], q[1] + th, q[2]];
    }, { closeU: true }), SNOW);
    // the window ledges along the waist, the tops of the wheel arches, a cap on the blind and the mirrors
    for (const sz of [-1, 1]) {
      const a = sz > 0 ? PLAN.kerbS(-11.2) : PLAN.farS(6.6), b = sz > 0 ? PLAN.kerbS(DX0 - 0.1) : PLAN.farS(-11.2);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 60; i++) { const q = PLAN.at(a + ((b - a) * i) / 60); pts.push(new THREE.Vector3(q.x + q.nx * 0.05, BELT + 0.1, q.z + q.nz * 0.05)); }
      k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.07 * Math.min(1, sn), 6, false), SNOW);
      for (const xw of WHEELS) {
        const arc: V3[] = [];
        for (let i = 0; i <= 10; i++) { const an = (30 + 120 * (i / 10)) * D2R; arc.push([xw + (ARCH + 0.06) * Math.cos(an), WY + (ARCH + 0.08) * Math.sin(an), sz * (HW + 0.02)]); }
        k.tube(arc, 0.11 * sn, SNOW, undefined, 24, 6);
        for (let i = 0; i < 4; i++) { const an = (40 + r() * 100) * D2R; k.sphere(0.16 + r() * 0.12, SNOW, { pos: [xw + (ARCH - 0.1) * Math.cos(an), WY + (ARCH - 0.1) * Math.sin(an), sz * (HW - 0.25 - r() * 0.4)], scale: [1.4, 0.6, 1] }, 10, 6); }
      }
      k.box([0.24, 0.1 * sn, 0.6], SNOW, { pos: [12.95, 8.1 + 0.05 * sn, sz * 5.3] }, 0.04);
    }
    k.box([1.2, 0.18 * sn, BLIND_W + 0.6], SNOW, { pos: [bX - 0.72, bY + 0.67 + 0.09 * sn, 0] }, 0.08);
    // slush on the bumpers: grey lumps along the top, a few splashes
    for (const pts of [fb, rb]) for (let i = 2; i < pts.length - 2; i += 2) if (r() < 0.75) {
      const q = pts[i];
      k.sphere(0.14 + r() * 0.12, SLUSH, { pos: [q.x, 1.52 + r() * 0.04, q.z], scale: [1.6, 0.55 * Math.min(1, sn), 1.3] }, 10, 6);
    }
  }

  // ---- lights inside: warm saloon light that shows through the windows
  if (lit > 0) for (const x of [6.5, -1.5, -8.5]) { const l = new THREE.PointLight("#ffe2b0", 7 * lit, 12, 2); l.position.set(x, EAVE + 0.6, 0); k.keep(l); }

  return {
    object: k.build("townBus"),
    anchors: {
      // an actor with clip "sitChair" (pos = this x, z; "y" = 2.2) sits on the driver's seat behind the wheel facing the
      // front: local yaw 90, i.e. world yaw = rotY + 90. Layer "headTurnR" to have him look round at the door.
      driverSeat: [DS[0], FLOOR, DS[2]],
      // a kid standing on the step inside the open door ("y" = 1.15), looking in at the driver: local yaw 175 squarely
      // (world rotY + 175); 160 .. 165 turns them a little toward a camera at the front corner. The step runs x 6.8 .. 11.2.
      doorStep: [9.3, STEP, HW - 0.85],
      wheel: [WC.x, WC.y, WC.z],
      door: [(DX0 + DX1) / 2, 4.6, HW], blind: [bX + 0.3, bY, 0],
    },
  };
};
models.add("townBus", (p, seed) => townBusModel(p as TownBusParams, seed));
