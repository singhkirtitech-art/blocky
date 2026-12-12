// "Dragons Hatch On Birthdays": the chapel hill above the town in summer and in the rain (grass, not snow).
// Owned by the hill-and-props helper. Wired in sets/index.ts as setParams.greenHill on the street sets.
//
// The same place as the snowy chapel hill of winterHill.ts (its hillHeight, path, chapel and lychgate positions), dressed
// for summer:
//   - grass everywhere (no snow): a tiled blade texture under per-vertex colour (lusher in hollows, drier and yellower on
//     the brows, mown and even in the churchyard, worn beside the path, darker on the wooded valley walls), tufts of
//     longer grass and drifts of wildflowers (daisies, buttercups, clover, campion, poppies, harebells, cow parsley)
//     where the camera goes: the hill front, the path, the plateau edge, the wall feet;
//   - the path: worn earth and gravel with grass encroaching at its edges (puddles in the rain);
//   - dry-stone walls beside the climbing path, gateposts at its foot, the lychgate with short wall stubs either side,
//     the churchyard walls round the sides and back of the plateau (NOT along the crest: the plateau edge is open grass
//     where the town sits), a bench at the crest, a few old headstones beside the chapel;
//   - hedgerows dividing fields on the hill's flanks and on the valley floor round the town, broadleaf trees in the
//     hedges and on the flanks, woods (oak, ash, a few dark pines) on the ridge behind the chapel and up the valley
//     walls; the valley floor round the town is grass too, the road running out of the -z end between fields;
//   - season "rain": everything wet (darker, glossier grass, stone and leaves; puddles on the path);
//   - night: lamps on the path, the lychgate lantern and the chapel lantern lit (warm pools of light on the grass), the
//     chapel windows glowing.
// Fixed seeds: the hill is identical in every shot (the shot seed passed in is ignored).
//
// SITTING AREA: the plateau edge, y = 24.0 exactly, z = 92..103, flat and short-mown, clear of the path. GREEN_HILL_SEATS
// lists 30 spots [x, y, z, yaw] (yaw 180 = facing -z, down at the town) for seated actors (clip sitGround).
import * as THREE from "three";
import { rng } from "../core/rng";
import type { Vfx } from "../vfx";
import { boxProjectUv, Kit, type V3 } from "../models/kit";
import { snow } from "../models/mats";
import { makeCanvas, toTexture } from "../tex/textures";
import { chapelDressed, chapelModel, dryStone, dryStoneWall, haloMat, ice, lychgateModel, pineModel, rockModel, type ChapelParams } from "../models/chapel";
import { putBench, putLampPost } from "../models/buildings";
import { broadleafModel, hedgeGeometry, leafCardMat, setWind, tuftGeometry, wildflowerGeometry, wildflowerMat, windy, type WildKind } from "../models/townProps";
import { stone as stoneMat } from "../models/mats";
import { HILL, chapelPath, fbm2, hillHeight, instanceModel, valleyHeight, vn2 } from "./winterHill";

export type GreenHillParams = {
  /** "summer" (default): sunny, dry; "rain": everything wet */ season?: "summer" | "rain";
  /** night: lamps and lanterns lit, the chapel windows glowing (default false) */ night?: boolean;
  /** override the lamps (default: lit at night, dark by day) */ lamps?: "lit" | "dark";
  /** real warm point lights at the lychgate and the chapel door when lit (default true) */ lights?: boolean;
  /** the chapel (true, or its params) */ chapel?: boolean | ChapelParams;
  /** density of the woods (0 = none, 1 = default) */ trees?: number;
  /** density of the wildflowers (0 = none, 1 = default) */ flowers?: number;
  /** grass the valley floor round the town and the far -z end (default true; false leaves the street's own ground) */ valley?: boolean;
};

const SEED = 5150;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const C = (h: string) => new THREE.Color(h);

// ---------------------------------------------------------------- the path (distance queries)
let PD: { pts: V3[]; grid: Map<number, number[]> } | null = null;
const pathData = () => {
  if (PD) return PD;
  const pts = chapelPath(), grid = new Map<number, number[]>();
  pts.forEach((q, i) => { const k = Math.floor(q[0] / 4) * 100003 + Math.floor(q[2] / 4); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });
  return (PD = { pts, grid });
};
/** distance from (x, z) to the middle of the chapel path (Infinity if more than ~8 away) */
export const pathDist = (x: number, z: number) => {
  const { pts, grid } = pathData(), ix = Math.floor(x / 4), iz = Math.floor(z / 4);
  let bd = Infinity;
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
    const l = grid.get((ix + a) * 100003 + iz + b); if (!l) continue;
    for (const i of l) bd = Math.min(bd, (pts[i][0] - x) ** 2 + (pts[i][2] - z) ** 2);
  }
  return Math.sqrt(bd);
};

// ---------------------------------------------------------------- where people sit
const LYCH = HILL.lychgate, BENCH: V3 = [-15, 24, 91.2];
const seatOk = (x: number, z: number) => pathDist(x, z) > 3.7 && !(Math.abs(x - LYCH[0]) < 4.6 && z < 94) && !(Math.abs(x - BENCH[0]) < 3 && Math.abs(z - BENCH[2]) < 2.2) && Math.abs(x) < 24.5;
/** 30 places to sit on the grass at the plateau edge: [x, y, z, yaw], yaw 180 = facing -z (down at the town). Front row
 *  at z = 93, then 96.2, 99.4, 102.6; staggered, about 2.6 apart, the path left clear. */
export const GREEN_HILL_SEATS: [number, number, number, number][] = (() => {
  const out: [number, number, number, number][] = [];
  [93, 96.2, 99.4, 102.6].forEach((z, row) => {
    for (let x = -21.5 + (row % 2) * 1.3; x <= 22; x += 2.6) if (seatOk(x, z) && out.length < 30) out.push([Math.round(x * 10) / 10, 24, z, 180]);
  });
  return out;
})();

// ---------------------------------------------------------------- materials
const mcache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (mcache.get(key) as M) ?? (mcache.set(key, make()).get(key) as M);
/** close-cropped grass, tileable: thousands of short blade strokes over a darker base. Neutral-green and light: the
 *  vertex colours carry the hue. */
const grassTex = () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(SEED + 1);
  ctx.fillStyle = "#a9b494"; ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) { // soft patches (clover, moss, thinner grass)
    const x = r() * S, y = r() * S, rad = 10 + r() * 40, a = 0.06 + r() * 0.08, c = r() < 0.5 ? "160,175,130" : "120,140,100";
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`); ctx.fillStyle = g; ctx.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2); }
  }
  for (let i = 0; i < 26000; i++) { // blades: short strokes leaning every way, light tips
    const x = r() * S, y = r() * S, a = r() * Math.PI * 2, l = 3 + r() * 7, t = r();
    const c = Math.round(150 + t * 105), g2 = Math.min(255, c + 12), b = Math.round(c * 0.72);
    ctx.strokeStyle = `rgba(${c - 10},${g2},${b},${0.35 + r() * 0.45})`; ctx.lineWidth = 0.8 + r() * 1.1;
    for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
      const x0 = x + dx, y0 = y + dy; if (x0 < -12 || x0 > S + 12 || y0 < -12 || y0 > S + 12) continue;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + Math.cos(a) * l, y0 + Math.sin(a) * l); ctx.stroke();
    }
  }
  const t = toTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
};
let GRASS_TEX: THREE.Texture | null = null;
// night rain: the wet grass keeps only a soft sheen (a glossy lawn under a low moon behind it reads as frost or snow)
const grassMat = (wet: boolean, layer: "hill" | "valley", night = false) => once(`gh grass ${wet} ${layer} ${wet && night}`, () => {
  const m = new THREE.MeshStandardMaterial({ map: (GRASS_TEX ??= grassTex()), vertexColors: true, roughness: wet ? (night ? 0.84 : 0.62) : 0.96, metalness: 0 });
  // sits a hair above the street's cobbled plane where the two meet (the street end, the valley floor)
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = layer === "valley" ? -6 : -2;
  return m;
});
/** the path: trodden earth and fine gravel, paler in the middle, grass creeping in at the edges (which fade out) */
const pathMat = (wet: boolean) => once(`gh path ${wet}`, () => {
  const W = 128, H = 512, { canvas, ctx } = makeCanvas(W, H), r = rng(SEED + 2);
  const rough = makeCanvas(W, H);
  ctx.fillStyle = wet ? "#6a5a48" : "#a8957a"; ctx.fillRect(0, 0, W, H);
  rough.ctx.fillStyle = "#e6e6e6"; rough.ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 1400; i++) { // gravel and grit
    const x = r() * W, y = r() * H, s = 0.8 + r() * 2.4, v = r();
    ctx.fillStyle = wet ? `rgba(${70 + v * 60},${62 + v * 52},${52 + v * 45},0.8)` : `rgba(${140 + v * 90},${128 + v * 80},${108 + v * 70},0.75)`;
    ctx.beginPath(); ctx.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 90; i++) { // darker earth patches and worn hollows
    const x = W / 2 + (r() - 0.5) * W * 0.7, y = r() * H, rx = 4 + r() * 10, ry = 8 + r() * 18;
    ctx.fillStyle = wet ? `rgba(40,32,26,${0.2 + r() * 0.25})` : `rgba(110,92,70,${0.15 + r() * 0.2})`;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, (r() - 0.5) * 0.4, 0, 7); ctx.fill();
  }
  if (wet) for (let i = 0; i < 16; i++) { // puddles: dark and glassy
    const x = W / 2 + (r() - 0.5) * W * 0.45, y = r() * H, rx = 6 + r() * 14, ry = 10 + r() * 26;
    ctx.fillStyle = "rgba(34,38,44,0.75)"; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, (r() - 0.5) * 0.3, 0, 7); ctx.fill();
    rough.ctx.fillStyle = "#101010"; rough.ctx.beginPath(); rough.ctx.ellipse(x, y, rx * 0.92, ry * 0.92, (r() - 0.5) * 0.3, 0, 7); rough.ctx.fill();
  }
  for (let i = 0; i < 2600; i++) { // grass creeping in from both edges, and a little down the middle
    const side = r() < 0.5 ? 0 : 1, edge = Math.pow(r(), 1.8) * W * 0.32, mid = r() < 0.08;
    const x = mid ? W / 2 + (r() - 0.5) * 10 : side ? W - edge : edge, y = r() * H, a = -Math.PI / 2 + (r() - 0.5) * 2.4, l = 3 + r() * 6;
    ctx.strokeStyle = wet ? `rgba(${40 + r() * 30},${70 + r() * 40},${30 + r() * 20},0.85)` : `rgba(${80 + r() * 50},${120 + r() * 50},${50 + r() * 30},0.85)`;
    ctx.lineWidth = 1 + r(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  const img = ctx.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.abs(x / (W - 1) * 2 - 1), a = 1 - smooth(0.6, 0.98, u + 0.12 * Math.sin(y * 0.07) + 0.06 * Math.sin(y * 0.31)); img.data[(y * W + x) * 4 + 3] = Math.round(a * 255); }
  ctx.putImageData(img, 0, 0);
  const m = new THREE.MeshStandardMaterial({ map: toTexture(canvas), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  if (wet) { const rt = new THREE.CanvasTexture(rough.canvas); rt.wrapS = rt.wrapT = THREE.RepeatWrapping; m.roughnessMap = rt; m.roughness = 0.75; }
  return m;
});
const poolMat = (color: string, k: number) => once(`gh pool ${color} ${k}`, () => {
  const S = 128, { canvas, ctx } = makeCanvas(S), g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,255,255,0.5)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), color: new THREE.Color(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
});
/** the stone, slate, oak and iron of the chapel, walls and gate, as the season wants them: the snow-bounce lift taken
 *  down (summer has no snow to bounce moonlight), darker and glossier in the rain. Glowing things are left alone. */
const seasoned = (mIn: THREE.Material, wet: boolean, night: boolean) => {
  let m = mIn;
  if (m === dryStone()) m = summerDryStone();
  const sm = m as THREE.MeshStandardMaterial;
  if (!sm.isMeshStandardMaterial) return m;
  const lifted = !!sm.emissiveMap && sm.emissiveMap === sm.map, dark = sm.emissive.r + sm.emissive.g + sm.emissive.b < 1e-4;
  if (!lifted && !dark) return m;                            // lanterns, lit windows, flames
  if (sm.transparent && !lifted) return m;                    // glass
  return once(`gh season ${m.uuid} ${wet} ${night}`, () => {
    const n = sm.clone();
    if (lifted) { if (night) n.emissive.multiplyScalar(0.55); else n.emissive.set("#34352e"); }      // daylight bounced off the grass
    if (wet) {
      n.color.multiplyScalar(night ? 0.5 : 0.62);
      n.roughness = Math.max(0.34, n.roughness * 0.55);
      if (n.roughnessMap) n.roughness = Math.max(0.36, n.roughness * 0.8);
    }
    return n;
  });
};
/** dry-stone walling for the summer hill: smaller stones laid in rough courses, grey with lichen, deep dark gaps */
const summerDryStone = () => once("gh drystone", () => stoneMat("#b4b0a4", "#6c6a62", { courses: { rows: 9, width: [0.6, 1.6], rowVar: 0.5, joint: 0.16, round: 0.42, wobble: 0.32 }, scale: 3.2, seed: 87, strength: 2.4, mortar: "#24231f" }) as THREE.MeshStandardMaterial);
/** drop the snow and ice from a built object; season its materials */
const unsnow = (o: THREE.Object3D, wet: boolean, night: boolean) => {
  const S = snow(), I = ice(), gone: THREE.Object3D[] = [];
  o.traverse((c) => {
    const mesh = c as THREE.Mesh; if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (mats.some((m) => m === S || m === I)) { gone.push(mesh); return; }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => seasoned(m, wet, night)) : seasoned(mesh.material, wet, night);
  });
  gone.forEach((g) => g.parent?.remove(g));
  return o;
};

// ---------------------------------------------------------------- the ground
/** grass colour at a point (linear RGB): lush, drier on the brows, mown in the churchyard, worn by the path */
const grassColour = (x: number, z: number, y: number, slope: number, wet: boolean, out: THREE.Color, night = false) => {
  const patch = fbm2(x * 0.035, z * 0.035, 91, 3), fine = fbm2(x * 0.16, z * 0.16, 93, 2), micro = vn2(x * 0.45, z * 0.45, 94), ax = Math.abs(x);
  out.copy(C("#5c8a35")).lerp(C("#8aa246"), smooth(0.45, 0.72, patch) * 0.75);             // drier, yellower patches
  out.lerp(C("#3e6e2a"), smooth(0.5, 0.25, patch) * 0.55);                                  // lush, dark-green hollows
  out.lerp(C("#9aa850"), smooth(0.56, 0.78, fine) * 0.32).lerp(C("#3a6a3a"), smooth(0.42, 0.22, fine) * 0.3); // clumps and thin places
  out.multiplyScalar(0.8 + fine * 0.28 + micro * 0.14);
  const yard = (1 - smooth(25, 28, ax)) * smooth(86, 90, z) * (1 - smooth(152, 156, z));      // the mown churchyard and plateau
  out.lerp(C("#679a3c").multiplyScalar(0.94 + fine * 0.12), yard * 0.7);
  if (slope > 0.5) out.lerp(C("#4a6e30"), smooth(0.5, 0.9, slope) * 0.5);                  // steep banks: rougher, darker
  const pd = z > 36 ? pathDist(x, z) : 99;
  if (pd < 6) out.lerp(C("#8c9a5a"), (1 - smooth(2.6, 6, pd)) * 0.45);                      // trodden, thin grass by the path
  const wall = valleyHeight(x, z);
  if (wall > 2) out.lerp(C("#36582a"), smooth(2, 25, wall) * 0.6);                          // the wooded valley walls
  if (y > 30 && z > 150) out.lerp(C("#3c5e2c"), smooth(30, 45, y) * 0.5);                  // the woods behind the chapel
  if (wet) { out.multiplyScalar(0.62); out.lerp(C("#2f5a30"), 0.18); }
  // night rain: deep green-black (the strong blue moon key would turn a daylight green pale and frosty)
  if (wet && night) { out.multiplyScalar(0.5); out.lerp(C("#14301a"), 0.3); }
  return out;
};
const gridMesh = (xs: number[], zs: number[], height: (x: number, z: number) => number, keep: (x: number, z: number) => boolean, wet: boolean, layer: "hill" | "valley", night = false) => {
  const nx = xs.length, pos = new Float32Array(nx * zs.length * 3), colr = new Float32Array(nx * zs.length * 3), c = new THREE.Color();
  zs.forEach((z, j) => xs.forEach((x, i) => { const k = (j * nx + i) * 3; pos[k] = x; pos[k + 1] = height(x, z); pos[k + 2] = z; }));
  const idx: number[] = [];
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2; if (!keep(cx, cz)) continue;
    const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1; idx.push(a, cc, b, b, cc, d);
  }
  let g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nrm = g.getAttribute("normal");
  for (let v = 0; v < nx * zs.length; v++) {
    const slope = 1 - Math.abs(nrm.getY(v));
    grassColour(pos[v * 3], pos[v * 3 + 2], pos[v * 3 + 1], slope * 2.2, wet, c, night);
    colr[v * 3] = c.r; colr[v * 3 + 1] = c.g; colr[v * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colr, 3));
  g = g.toNonIndexed(); boxProjectUv(g, 7);
  const m = new THREE.Mesh(g, grassMat(wet, layer, night)); m.receiveShadow = true; m.name = layer === "hill" ? "greenHill" : "greenValley";
  return m;
};
const axis = (pts: [number, number, number][]) => { const out: number[] = []; for (const [a, b, st] of pts) for (let v = a; v < b - 1e-6; v += st) out.push(v); out.push(pts[pts.length - 1][1]); return out; };
/** the valley floor and walls beyond the town (z < 36): grass, gentle far hills closing the valley at -z */
const valleyGround = (x: number, z: number) => {
  const ax = Math.abs(x), far = smooth(-260, -560, z) * smooth(26, 110, ax) * (26 + 24 * fbm2(x * 0.01, z * 0.01, 95, 3));
  return Math.max(valleyHeight(x, z), far) + 0.04 + 0.25 * (fbm2(x * 0.05, z * 0.05, 97, 2) - 0.5) * smooth(60, 80, ax);
};
const TOWN = { x: 58, z0: -174, z1: 36 }; // the town's footprint (front and back rows of houses) on the street's own ground
const inTown = (x: number, z: number) => Math.abs(x) < TOWN.x && z > TOWN.z0 && z < TOWN.z1;
const onRoad = (x: number, z: number) => Math.abs(x) < 7.5 && z <= TOWN.z0 && z > -330;

// ---------------------------------------------------------------- build
export const buildGreenHill = (scene: THREE.Scene, pIn: GreenHillParams | true, _shotSeed: number): Vfx[] => {
  const p: GreenHillParams = pIn === true ? {} : pIn, wet = p.season === "rain", night = !!p.night;
  const lit = (p.lamps ?? (night ? "lit" : "dark")) === "lit", seed = SEED;
  const root = new THREE.Group(); root.name = "greenHill"; scene.add(root);
  const add = (o: THREE.Object3D) => { root.add(o); return o; };

  // ---- the ground: the hill (z >= 36) on the same fine grid as the snowy hill; the valley floor and walls round the town
  const xs = axis([[-320, -100, 8], [-100, -40, 2.5], [-40, 40, 1], [40, 100, 2.5], [100, 320, 8]]);
  const zs = axis([[36, 170, 1], [170, 250, 3], [250, 420, 8]]);
  add(gridMesh(xs, zs, (x, z) => hillHeight(x, z) + 0.02, () => true, wet, "hill", night));
  if (p.valley !== false) {
    const vx = axis([[-800, -320, 32], [-320, -100, 8], [-100, 100, 3], [100, 320, 8], [320, 800, 32]]);
    const vz = axis([[-800, -420, 32], [-420, -200, 8], [-200, 36, 3]]);
    add(gridMesh(vx, vz, valleyGround, (x, z) => !inTown(x, z) && !onRoad(x, z), wet, "valley", night));
  }
  const ground = (x: number, z: number) => (z >= 36 ? hillHeight(x, z) : valleyGround(x, z));

  // ---- the path: a ribbon of worn earth following the ground
  {
    const P = chapelPath(), hw = HILL.pathHalfWidth + 0.6, rp: number[] = [], ruv: number[] = [], ri: number[] = [];
    let s = 0;
    for (let i = 0, n = 0; i < P.length; i++, n++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], tx = b[0] - a[0], tz = b[2] - a[2], l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
      if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]);
      for (let k = 0; k <= 6; k++) { const u = k / 6, o = (u * 2 - 1) * hw, x = P[i][0] + nx * o, z = P[i][2] + nz * o; rp.push(x, hillHeight(x, z) + 0.06, z); ruv.push(u, s / 9); }
      if (n > 0) for (let k = 0; k < 6; k++) { const a0 = (n - 1) * 7 + k, b0 = a0 + 1, c0 = n * 7 + k, d0 = c0 + 1; ri.push(a0, b0, c0, b0, d0, c0); }
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3)); pg.setAttribute("uv", new THREE.Float32BufferAttribute(ruv, 2)); pg.setIndex(ri); pg.computeVertexNormals();
    if (pg.getAttribute("normal").getY(0) < 0) { pg.setIndex(ri.map((_, k) => ri[k - (k % 3) + [0, 2, 1][k % 3]])); pg.computeVertexNormals(); }
    const pm = new THREE.Mesh(pg, pathMat(wet)); pm.receiveShadow = true; pm.renderOrder = 1; add(pm);
  }

  // ---- stone: walls beside the climbing path, gateposts, the lychgate's wall stubs, the churchyard walls, headstones
  const k = new Kit(), P = chapelPath();
  {
    const gateS = P.findIndex((q) => q[2] >= LYCH[2] - 2.6), off = HILL.pathHalfWidth + 1.25;
    for (const sd of [-1, 1]) {
      let run: V3[] = [], last: V3 | null = null;
      const flush = () => { if (run.length > 4) dryStoneWall(k, run, 1.5, 1.0, seed + run.length + sd * 31); run = []; };
      for (let i = 6; i < gateS; i += 2) {
        const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)], tx = b[0] - a[0], tz = b[2] - a[2], l = Math.hypot(tx, tz) || 1;
        const x = P[i][0] - (tz / l) * off * sd, z = P[i][2] + (tx / l) * off * sd;
        const ok = Math.abs(pathDist(x, z) - off) < 0.35 && (!last || Math.hypot(x - last[0], z - last[2]) > 0.25);
        if (!ok) { flush(); last = null; continue; }
        const pt: V3 = [x, hillHeight(x, z), z]; run.push(pt); last = pt;
      }
      flush();
    }
    // gateposts at the foot of the path: square piers with caps and balls
    const DR = chapelDressed(), DR2 = chapelDressed(true);
    for (const sx of [-1, 1]) {
      const x = sx * (HILL.pathHalfWidth + 1.3), z = 43.2;
      k.box([1.3, 4.2, 1.3], DR2, { pos: [x, 1.9, z] }, 0.05);
      k.box([1.7, 0.4, 1.7], DR, { pos: [x, 4.1, z] }, 0.05);
      k.sphere(0.48, DR, { pos: [x, 4.75, z] }, 14, 10);
    }
    // wall stubs either side of the lychgate, running out along the crest and dying into the grass
    for (const sx of [-1, 1]) {
      const pts: V3[] = [];
      for (let t = 3.3; t <= 8.3; t += 1) { const x = LYCH[0] + sx * t, z = LYCH[2] + 0.15 * t; pts.push([x, hillHeight(x, z), z]); }
      dryStoneWall(k, pts, 1.3, 0.95, seed + sx * 7);
    }
    // the churchyard walls: down both sides of the plateau from behind the sitting area, and across the back
    for (const sx of [-1, 1]) {
      const pts: V3[] = [];
      for (let z = 108; z <= 152; z += 2) pts.push([sx * (27.5 + Math.sin(z * 0.08) * 0.4), hillHeight(sx * 27.5, z), z]);
      dryStoneWall(k, pts, 1.5, 0.95, seed + sx * 5 + 2);
    }
    dryStoneWall(k, Array.from({ length: 28 }, (_, i) => { const x = -27 + i * 2; return [x, hillHeight(x, 154), 154] as V3; }), 1.5, 0.95, seed + 9);
    // field walls on the flanks: old, lower, following the slope
    for (const sx of [-1, 1]) {
      const pts: V3[] = [];
      for (let t = 0; t <= 1.0001; t += 0.04) { const x = sx * (28 + 16 * t), z = 58 + 30 * t + 4 * Math.sin(t * 3); pts.push([x, hillHeight(x, z), z]); }
      dryStoneWall(k, pts, 1.2, 0.9, seed + 40 + sx);
    }
    // headstones beside the chapel: weathered, leaning, a few with rounded heads
    const r = rng(seed + 3), HS = chapelDressed(true);
    for (const sx of [-1, 1]) for (let i = 0; i < 7; i++) {
      const x = sx * (12.5 + (i % 3) * 3.6 + r() * 0.8), z = 118 + Math.floor(i / 3) * 6 + r() * 1.5;
      if (z > 150) continue;
      const h = 1.6 + r() * 1.1, w = 1.2 + r() * 0.5, yaw = 180 + (r() - 0.5) * 10, lean = (r() - 0.5) * 9;
      k.box([w, h, 0.3], HS, { pos: [x, h / 2 - 0.25, z], rot: [lean, yaw, (r() - 0.5) * 5] }, 0.05);
      if (r() < 0.6) k.cyl(w / 2, w / 2, 0.3, HS, { pos: [x, h - 0.25, z], rot: [90 + lean, yaw, 0] }, 14);
    }
    // the bench at the crest, facing down at the town
    putBench(k, new THREE.Matrix4().makeTranslation(BENCH[0], BENCH[1], BENCH[2]).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)));
  }
  // lamp posts: at the foot of the path and at two bends (as in winter)
  const lamps: V3[] = [[5.9, 0, 42.4], [-20.4, 0, 59.6], [19.0, 0, 78.2]];
  for (const l of lamps) { l[1] = hillHeight(l[0], l[2]); putLampPost(k, new THREE.Matrix4().makeTranslation(l[0], l[1] - 0.2, l[2]), { lit }); }
  const stone = k.build("green hill stone"); stone.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  add(unsnow(stone, wet, night));
  const halo = (pos: V3, size: number, kk: number) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: (haloMat() as THREE.MeshBasicMaterial).map, color: new THREE.Color("#ffbe70").multiplyScalar(kk), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    s.position.set(...pos); s.scale.setScalar(size); return s;
  };
  const pool = (x: number, z: number, rx: number, rz0: number, rz1: number, kk: number) => {
    const g = new THREE.PlaneGeometry(2 * rx, rz1 - rz0, 12, 12); g.rotateX(-Math.PI / 2); g.translate(x, 0, z + (rz0 + rz1) / 2);
    const ps = g.getAttribute("position"); for (let i = 0; i < ps.count; i++) ps.setY(i, ground(ps.getX(i), ps.getZ(i)) + 0.1);
    const m = new THREE.Mesh(g, poolMat("#ffb066", kk * (wet ? 1.15 : 1))); m.renderOrder = 2; return m;
  };
  if (lit) for (const l of lamps) { add(halo([l[0], l[1] + 7.9, l[2]], 2.4, 0.4)); add(pool(l[0], l[2], 7, -7, 7, 0.3)); }

  // ---- the lychgate at the top of the path
  {
    const lg = lychgateModel({ lantern: lit ? "lit" : "dark" }, seed + 21), gi = P.findIndex((q) => q[2] >= LYCH[2]), a = P[Math.max(0, gi - 8)], b = P[Math.min(P.length - 1, gi + 8)];
    lg.object.position.set(LYCH[0], hillHeight(LYCH[0], LYCH[2]), LYCH[2]); lg.object.rotation.y = Math.atan2(b[0] - a[0], b[2] - a[2]);
    unsnow(lg.object, wet, night); add(lg.object); lg.object.updateMatrixWorld(true);
    lg.object.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    const lp = new THREE.Vector3(...lg.anchors!.lantern).applyMatrix4(lg.object.matrixWorld);
    if (lit) {
      add(pool(lp.x, lp.z, 6, -7, 4, 0.28));
      if (p.lights !== false) { const L = new THREE.PointLight("#ffb070", 14, 16, 1.6); L.position.copy(lp); add(L); }
    }
  }

  // ---- the chapel, facing down the street
  if (p.chapel !== false) {
    const cp: ChapelParams = typeof p.chapel === "object" ? p.chapel : {};
    const ch = chapelModel({ lantern: lit ? "lit" : "dark", glow: night ? 1 : 0, ...cp }, seed + 31);
    ch.object.position.set(...HILL.chapel); ch.object.rotation.y = Math.PI;
    unsnow(ch.object, wet, night); add(ch.object);
    ch.object.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    const la = ch.anchors!.lantern;
    if (la && lit) {
      const wp: V3 = [HILL.chapel[0] - la[0], HILL.chapel[1] + la[1], HILL.chapel[2] - la[2]];
      if (p.lights !== false) { const L = new THREE.PointLight("#ffb070", 26, 22, 1.5); L.position.set(wp[0], wp[1] - 0.3, wp[2] - 0.9); add(L); }
      add(pool(wp[0], wp[2], 7, -9, 3, 0.26));
    }
    if (night && (cp.glow ?? 1) > 0) for (const sx of [-1, 1]) for (const z of [-7, 0, 7]) add(pool(HILL.chapel[0] + sx * 10.5, HILL.chapel[2] - z, 3.5, -3, 3, 0.14 * (cp.glow ?? 1)));
  }

  // ---- hedgerows: field boundaries on the hill's flanks and on the valley floor beside the town
  {
    const near: [number, number][][] = [
      [[-22, 44.5], [-31, 47], [-43, 49], [-60, 50.5], [-80, 52]], [[23, 44.5], [33, 46.5], [46, 48.5], [64, 50.5], [84, 53]],
      [[-31, 47.5], [-32, 60], [-34, 72]], [[33, 47], [35, 60], [37, 70]],
      [[-35, 73], [-50, 71], [-70, 73], [-90, 76]], [[38, 71], [55, 69], [75, 72], [94, 75]],
    ];
    const far: [number, number][][] = [];
    if (p.valley !== false) for (const sx of [-1, 1]) {
      far.push([[sx * 64, 32], [sx * 63.5, -20], [sx * 64.5, -80], [sx * 63.5, -140], [sx * 64, -190]]);
      for (const z of [-22, -84, -146]) far.push([[sx * 64.5, z], [sx * 74, z + 1.5], [sx * 86, z - 1], [sx * 96, z + 2]]);
      far.push([[sx * 9.5, -180], [sx * 10, -230], [sx * 9.5, -290]]);   // either side of the road out of town
      far.push([[sx * 10, -205], [sx * 40, -207], [sx * 75, -204]]);
    }
    const parts: { body: THREE.BufferGeometry[]; cards: THREE.BufferGeometry[] } = { body: [], cards: [] };
    [...near.map((q) => [q, false] as const), ...far.map((q) => [q, true] as const)].forEach(([pts, isFar], i) => {
      const h = hedgeGeometry(pts, ground, { height: isFar ? 2.8 : 2.4, width: 1.9, wet, night, seed: seed + 60 + i, far: isFar });
      parts.body.push(h.body); parts.cards.push(h.cards);
    });
    const hb = hedgeGeometry([[0, 0], [1, 0]], () => 0, { wet, night }), cm = leafCardMat("small", wet, night);
    for (const g of parts.body) { const m = new THREE.Mesh(g, hb.bodyMat); m.receiveShadow = true; m.castShadow = true; add(m); }
    for (const g of parts.cards) { const m = new THREE.Mesh(g, windy(cm.mat, "hedge")); m.receiveShadow = true; m.castShadow = true; m.customDepthMaterial = windy(cm.depth, "hedge"); add(m); }
  }

  // ---- trees: broadleaf trees on the flanks, in the hedges and in the churchyard (fully modelled); woods further out
  {
    const r = rng(seed + 41), keep = (x: number, z: number) => pathDist(x, z) > 7 && !(Math.abs(x) < 16 && z > 44 && z < 92);
    const nearTrees: [number, number, "oak" | "ash" | "thorn", number][] = [
      [-27, 53, "oak", 13], [26, 56, "ash", 15], [-42, 64, "oak", 15], [46, 62, "oak", 14], [-48, 85, "ash", 17], [50, 84, "oak", 15],
      [-31, 92, "oak", 14], [33, 95, "ash", 16], [-21, 146, "oak", 15], [22, 141, "oak", 13],
      [-19, 47.5, "thorn", 6], [19, 50, "thorn", 5.5], [-24, 69, "thorn", 6.5], [27, 73, "thorn", 6], [-17, 82, "thorn", 5], [31, 83, "thorn", 6],
      [-58, 50.5, "oak", 14], [70, 51, "ash", 15], [-80, 74, "oak", 14], [80, 72, "oak", 13],
    ];
    for (const [x, z, kind, h] of nearTrees) {
      if (!keep(x, z)) continue;
      const t = broadleafModel({ kind, height: h, wet, night }, seed + Math.round(x * 13 + z * 7));
      t.object.position.set(x, ground(x, z) - 0.15, z); t.object.rotation.y = r() * 6.3;
      t.object.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.name === "crown") { m.material = windy(m.material as THREE.Material, "tree"); if (m.customDepthMaterial) m.customDepthMaterial = windy(m.customDepthMaterial, "tree"); } });
      add(t.object);
    }
    // woods: far trees in clumps on the ridge behind the chapel, the outer flanks and up the valley walls
    const density = p.trees ?? 1;
    if (density > 0) {
      const V = [0, 1, 2].map((i) => broadleafModel({ kind: i === 1 ? "ash" : "oak", height: 15, lod: "far", wet, night }, 900 + i).object);
      const PV = [0, 1].map((i) => unsnow(pineModel({ height: 16, spread: 0.3 + i * 0.03, snow: 0, lod: "far", green: "#2c4a34" }, 930 + i).object, wet, night));
      const at: THREE.Matrix4[][] = [[], [], []], pat: THREE.Matrix4[][] = [[], []], cell = 8.5;
      for (let gz = -520; gz < 420; gz += cell) for (let gx = -330; gx < 330; gx += cell) {
        const x = gx + r() * cell, z = gz + r() * cell, ax = Math.abs(x);
        const clump = fbm2(x * 0.025, z * 0.025, 87, 3);
        let d = 0;
        if (z >= 36) {
          d = (0.15 + 0.95 * smooth(0.4, 0.6, clump)) * smooth(40, 60, ax + Math.max(0, z - 150) * 0.6);
          if (z > 165) d = Math.max(d, 0.5 + 0.6 * smooth(0.38, 0.55, clump));   // the ridge behind the chapel
          if (ax < 34 && z < 162) d = 0;
          if (z < 56) d *= 0.3;
        } else {
          const w = valleyHeight(x, z);
          d = w > 3 ? (0.35 + 0.8 * smooth(0.38, 0.58, clump)) * smooth(3, 12, w) : 0;
          if (z < -330 && ax > 70) d = Math.max(d, 0.25 * smooth(0.5, 0.62, clump));
        }
        if (Math.hypot(x, z - 60) > 380) d *= 0.4;
        d *= density;
        if (r() > d * 0.9) continue;
        const sc = 0.75 + r() * 0.55, m = new THREE.Matrix4().makeRotationY(r() * 6.3).scale(new THREE.Vector3(sc, sc * (0.85 + r() * 0.3), sc)).setPosition(x, ground(x, z) - 0.4, z);
        if (r() < 0.18) pat[Math.floor(r() * 2)].push(m); else at[Math.floor(r() * 3)].push(m);
      }
      V.forEach((o, i) => instanceModel(root as unknown as THREE.Scene, o, at[i], { shadow: false, material: (m) => (m === leafCardMat("broad", wet, night).mat ? windy(m, "tree") : m) }));
      PV.forEach((o, i) => instanceModel(root as unknown as THREE.Scene, o, pat[i], { shadow: false }));
      // the instanced crowns keep their alpha-cut depth material for the sun's shadow
      void 0;
    }
  }

  // ---- rocks breaking through the turf on the hill's face and flanks
  {
    const r = rng(seed + 51), rocks = [0, 1, 2].map((i) => unsnow(rockModel({ size: 4, snow: 0, flat: 0.55 + i * 0.08 }, 800 + i).object, wet, night)), at: THREE.Matrix4[][] = [[], [], []];
    for (let c = 0, n = 0; c < 60 && n < 18; c++) {
      const cx = (r() - 0.5) * 150, cz = 50 + r() * 60;
      if (Math.abs(cx) < 22) continue;
      for (let i = 0, m = 2 + Math.floor(r() * 3); i < m; i++) {
        const x = cx + (i ? (r() - 0.5) * 6 : 0), z = cz + (i ? (r() - 0.5) * 4 : 0);
        if (pathDist(x, z) < 6.5 || (Math.abs(x) < 33 && z > 84) || hillHeight(x, z) < 2) continue;
        const sc = i ? 0.25 + r() * 0.35 : 0.6 + r() * 0.6;
        at[(c + i) % 3].push(new THREE.Matrix4().makeRotationY(r() * 6.3).scale(new THREE.Vector3(sc, sc * (0.7 + r() * 0.3), sc)).setPosition(x, hillHeight(x, z) - 0.45 * sc, z));
        if (!i) n++;
      }
    }
    rocks.forEach((o, i) => instanceModel(root as unknown as THREE.Scene, o, at[i], { shadow: true }));
  }

  // ---- longer grass in tufts and wildflowers, where the camera goes close
  {
    const r = rng(seed + 61), tufts: THREE.Matrix4[][] = [[], [], []], tcol: THREE.Color[][] = [[], [], []];
    const KINDS: WildKind[] = ["daisy", "buttercup", "clover", "campion", "poppy", "harebell", "parsley"];
    const fl: THREE.Matrix4[][] = KINDS.map(() => []), fl2: THREE.Matrix4[][] = KINDS.map(() => []);
    const fd = (p.flowers ?? 1) * (wet ? 0.8 : 1), c = new THREE.Color();
    const place = (x: number, z: number, kind: "tuft" | "flower", sc: number, wi = 0) => {
      const y = ground(x, z), m = new THREE.Matrix4().makeRotationY(r() * 6.3);
      m.premultiply(new THREE.Matrix4().makeRotationX((r() - 0.5) * 0.15)).scale(new THREE.Vector3(sc, sc * (wet && kind === "tuft" ? 0.85 : 1), sc)).setPosition(x, y - 0.03, z);
      if (kind === "tuft") {
        const v = Math.floor(r() * 3); tufts[v].push(m);
        grassColour(x, z, y, 0, wet, c, night); tcol[v].push(c.clone().multiplyScalar(0.95 + r() * 0.25));
      } else (r() < 0.5 ? fl : fl2)[wi].push(m);
    };
    // zones: [x0, x1, z0, z1, tufts per 100 sq studs, flowers per 100 sq studs]
    const zones: [number, number, number, number, number, number][] = [
      [-60, 60, 36, 62, 60, 22], [-60, 60, 62, 90, 42, 16], [-34, 34, 86, 110, 22, 7], [-34, 34, 110, 156, 12, 4],
    ];
    for (const [x0, x1, z0, z1, td, fdn] of zones) {
      const area = (x1 - x0) * (z1 - z0);
      for (let i = 0, n = Math.round((area * td) / 100); i < n; i++) {
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), pd = pathDist(x, z), ax = Math.abs(x);
        if (pd < 2.8) continue;
        const sitting = ax < 25 && z > 90.5 && z < 106;
        if (sitting && r() < 0.75) continue;                                  // the sitting area is mown short
        const lush = fbm2(x * 0.08, z * 0.08, 71, 2);
        if (r() > 0.35 + lush) continue;
        place(x, z, "tuft", sitting ? 0.22 + r() * 0.12 : (0.35 + r() * 0.45) * (pd < 4.5 ? 0.6 : 1));
      }
      for (let i = 0, n = Math.round((area * fdn * fd) / 100); i < n; i++) {
        // drifts: each spot's kind comes from a coarse noise, so flowers of a kind grow together
        const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0), pd = pathDist(x, z), ax = Math.abs(x);
        if (pd < 2.9 || (ax < 25 && z > 90.5 && z < 106 && r() < 0.6)) continue;
        const drift = fbm2(x * 0.06, z * 0.06, 73, 2), dens = smooth(0.38, 0.62, fbm2(x * 0.05, z * 0.05, 79, 2));
        if (r() > 0.15 + dens) continue;
        let wi = Math.min(5, Math.floor(drift * 7.5 + (r() - 0.5) * 1.2)); wi = Math.max(0, wi);
        if (ax > 25 && r() < 0.12) wi = 6;                                    // cow parsley along the field edges
        if (wi === 6 && (ax < 22 && z > 86)) wi = 0;
        place(x, z, "flower", 0.85 + r() * 0.4, wi);
      }
    }
    // tufts thick along the foot of every wall and hedge on the hill
    for (const z of [43.2]) for (const sx of [-1, 1]) for (let i = 0; i < 14; i++) place(sx * (HILL.pathHalfWidth + 1.3) + (r() - 0.5) * 2.2, z + (r() - 0.5) * 2.2, "tuft", 0.4 + r() * 0.4);
    for (let i = 0; i < P.length; i += 3) for (const sd of [-1, 1]) {
      const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)], tx = b[0] - a[0], tz = b[2] - a[2], l = Math.hypot(tx, tz) || 1;
      const o = HILL.pathHalfWidth + 0.55 + r() * 0.3 + (r() < 0.5 ? 1.45 : 0), x = P[i][0] - (tz / l) * o * sd, z = P[i][2] + (tx / l) * o * sd;
      if (z < 43 || z > LYCH[2] - 2) continue;
      if (Math.abs(pathDist(x, z) - o) > 0.4) continue;
      place(x, z, "tuft", 0.5 + r() * 0.45);
    }
    const tm = once(`gh tuft ${wet} ${wet && night}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: wet ? (night ? 0.86 : 0.62) : 0.9 }));
    tufts.forEach((ms, v) => {
      if (!ms.length) return;
      const im = new THREE.InstancedMesh(tuftGeometry(SEED + v, 9), windy(tm, "tuft"), ms.length);
      ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, tcol[v][i]); });
      im.receiveShadow = true; im.computeBoundingSphere(); add(im);
    });
    const wm = windy(wildflowerMat(wet, night), "tuft");
    KINDS.forEach((kind, wi) => [fl, fl2].forEach((set, vi) => {
      const ms = set[wi]; if (!ms.length) return;
      const im = new THREE.InstancedMesh(wildflowerGeometry(kind, SEED + wi * 3 + vi), wm, ms.length);
      ms.forEach((m, i) => im.setMatrixAt(i, m)); im.receiveShadow = true; im.computeBoundingSphere(); add(im);
    }));
  }
  const amp = wet ? 1 : 0.35;
  // The wet street (setParams.wet, sets/wetStreet.ts) swaps every standard material in the scene for its wet-cobble copy
  // (glossy, sky-mirroring, puddles in the dips). On the hill that turns the grass, tufts and leaves into a white, snowy
  // sheen at night, so the hill keeps its own materials (its rain season is already wet): they are put back before
  // every frame, which is idempotent and costs nothing once they are in place.
  const own: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) own.push([m, m.material]); });
  const keepOwn = () => { for (const [m, mat] of own) if (m.material !== mat) m.material = mat; };
  return [{ object: new THREE.Group(), update: (f) => { keepOwn(); setWind(f, amp); } }];
};
