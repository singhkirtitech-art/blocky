// "Dragons Hatch On Birthdays": the street in the rain (wet sheen, puddles, running gutters) and the roof spots
// where people stand on the flood night. Owned by the flood helper. Wired in sets/index.ts as setParams.wet.
//
// WET STREET (setParams.wet: true or WetParams). Nothing is laid over the ground: every material the street built is
// swapped for a wet copy (the copies are cached, so all shots share them):
//   - the setts, flags and kerbs darken and turn glossy and reflect the sky at a low angle; puddles collect in dips and
//     along the gutters, flat dark mirrors that reflect the sky, the facades opposite and their lit windows, broken by
//     rain rings;
//   - walls, roofs, doors and shutters darken (porous things most, paint less, metal and glass not at all), with dark
//     wet streaks running down the walls and a soaked band at their foot; with the flood, a soaked band above the water;
//   - roofs turn glossy and catch the sky.
// On top: water running in both gutters (towards -z, down to the river), water spilling over the front gutters and
// dripping off the eaves, and gushing out of every downpipe onto the pavement. All animated, pure functions of the frame.
//
// streetLayout(street) rebuilds the street's house plan (the same rules and random draws as townStreet.ts) so the
// flood and the roof spots know every house: facade line, door, heights, roof, chimneys, dormers, downpipe.
// roofSpots(street) lists the places where people can stand or sit on the real roofs.
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import { townhouse, type HousePalette, type TownhouseParams } from "../models/buildings";
import type { Vfx } from "../vfx";
import { FIRE_STREET, type Pane, type TownStreetParams } from "./townStreet";

/** how wet the street is (setParams.wet; true = all defaults) */
export type WetParams = {
  /** overall wetness 0..1: darkening and gloss of every surface (default 1) */
  amount?: number;
  /** puddle cover on the road 0..1 (default 0.55; 0 = none, 1 = the road nearly all under a sheet of water) */
  puddles?: number;
  /** rain on the puddles and gutters 0..1: rain rings, splashing (default 1; 0 = the rain has stopped) */
  rain?: number;
  /** water running in the gutters, 0..1 (default 1) */
  gutters?: number;
  /** drips off the eaves, overflowing gutters and gushing downpipes, 0..1 (default 1) */
  drips?: number;
  /** dark wet streaks down the walls 0..1 (default 1) */
  streaks?: number;
  /** strength of the reflections (sky, facades, lit windows) in puddles and on wet surfaces (default 1) */
  reflect?: number;
  /** colour of the lit windows as seen reflected (default the street's warm candle light) */
  windowColor?: string;
};
const WET_DEFAULTS: Required<Omit<WetParams, "windowColor">> & { windowColor: string } = { amount: 1, puddles: 0.55, rain: 1, gutters: 1, drips: 1, streaks: 1, reflect: 1, windowColor: "#ffc46a" };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
type V3 = [number, number, number];

// ================================================================ the street's plan (mirrors townStreet.ts)
/** the story's street (the geography contract's STREET params merged over fireStreet, as sets/index.ts merges them):
 *  houses both sides, facades at x = +-10, from z = 30 to -150, dressed */
export const STORY_STREET: TownStreetParams = {
  ...FIRE_STREET, kerb: null, bowls: null, dress: true,
  houses: { ...FIRE_STREET.houses, sides: ["left", "right"], x: 10, rightX: 10, lit: 0.6, z0: 30, z1: -150, model: true, panes: true },
};
/** pavement top, kerb and gutter lines of the dressed street (townStreet.ts) */
export const PAVE = 0.24, KERB_IN = 8.95, KERB_OUT = 9.32, GUTTER_IN = 8.5;
/** a front-row house in world terms. Facade at |x| = x on side sx (-1 left, +1 right); the house runs from z0 down to z1 */
export type StreetHouse = {
  sx: number; x: number; z0: number; z1: number; W: number; zc: number; H: number; R: number; D: number; J: number;
  front: string; style: string; shop: boolean; pal: HousePalette; base: number;
  /** world z of the door's centre */ door: number;
  /** chimney stacks: [x, z, top y, half x, half z] (world) */ chim: [number, number, number, number, number][];
  /** dormers: world x, z of the dormer front, and the y of the top of its ridge, the x where its ridge meets the roof */
  dormers: { x: number; z: number; ridge: number; backX: number }[];
  /** the downpipe: world x, z of the pipe, the y where it leaves the gutter */ pipe: V3;
  /** every window's glass (centre just in front, world) and size [along the facade, height] */ windows: { pos: V3; size: [number, number] }[];
  /** local frame: world point of a model-space point (model: facade at x = 0 facing +x, z across the facade) */
  toWorld: (lx: number, ly: number, lz: number) => V3;
};
export type StreetLayout = {
  houses: StreetHouse[]; alleys: { sx: number; z0: number; z1: number; x: number }[];
  back: { sx: number; x: number; z0: number; z1: number; D: number; H: number; R: number }[];
  lamps: [number, number][]; zStart: number; zEnd: number; dressed: boolean;
};
const layoutCache = new Map<string, StreetLayout>();
/** the house plan of a model-house street (houses.model), exactly as townStreet.ts lays it out */
export const streetLayout = (p: TownStreetParams): StreetLayout => {
  const key = JSON.stringify({ seed: p.seed, houses: { ...p.houses, lit: 0, panes: 0 }, dress: p.dress, snow: p.snow });
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const h = p.houses, base = p.dress ? PAVE : 0, houses: StreetHouse[] = [], alleys: StreetLayout["alleys"] = [];
  let zStart = -Infinity;
  const snowQ = p.snow ? (p.snow === true ? {} : p.snow) : null;
  if (h.model) for (const side of h.sides) {
    const sx = side === "left" ? -1 : 1, hx = side === "right" ? h.rightX ?? h.x : h.x;
    const r = rng(p.seed * 977 + (sx < 0 ? 3 : 5));
    let z = side === "right" ? h.rightZ0 ?? h.z0 : h.z0, left = 0, prevH = -99, idx = 0;
    zStart = Math.max(zStart, z);
    type Plan = { W: number; H: number; R: number; z: number; first: boolean; last: boolean };
    const plan: Plan[] = [];
    const gaps = (h.gaps ?? []).filter((g) => Math.sign(g[0]) === sx).map((g) => [Math.max(g[1], g[2]), Math.min(g[1], g[2])] as [number, number]);
    while (z > h.z1) {
      let first = false;
      const gap = gaps.find(([a, b]) => z > b && z - h.width[1] - 1 < a);
      if (gap && z - gap[0] < 16) {
        if (plan.length) plan[plan.length - 1].last = true;
        alleys.push({ sx, z0: z, z1: gap[1], x: hx }); z = gap[1]; left = 0; continue;
      }
      if (left <= 0) {
        if (plan.length) { plan[plan.length - 1].last = true; const g = 3.2 + r() * 1.8; alleys.push({ sx, z0: z, z1: z - g, x: hx }); z -= g; }
        left = 2 + Math.floor(r() * 3); first = true;
      }
      let W = h.width[0] + r() * (h.width[1] - h.width[0]);
      if (gap && z - W < gap[0] + 16) W = z - gap[0];
      let H = h.height[0] + r() * (h.height[1] - h.height[0]);
      if (Math.abs(H - prevH) < 1.0) H = H + (H - prevH >= 0 ? 1 : -1) * 1.0, H = Math.min(h.height[1], Math.max(h.height[0], H)), H = Math.abs(H - prevH) < 1.0 ? prevH + (prevH > (h.height[0] + h.height[1]) / 2 ? -1.2 : 1.2) : H;
      const R = h.roof[0] + r() * (h.roof[1] - h.roof[0]);
      plan.push({ W, H, R, z, first, last: false });
      z -= W; left--; prevH = H;
    }
    if (plan.length) plan[plan.length - 1].last = true;
    for (const q of plan) {
      const zc = q.z - q.W / 2;
      let set = hash01(idx * 3 + 1, p.seed + sx) < 0.35 ? hash01(idx * 3 + 2, p.seed + sx) * 0.5 : 0;
      for (const [cx, cz] of h.clear ?? []) if (Math.sign(cx) === sx && cz <= q.z + 0.6 && cz >= q.z - q.W - 0.6) set = Math.max(set, Math.abs(cx) - hx + 1.3);
      const fx = hx + set;
      const wz = (lz: number) => (sx < 0 ? zc + lz : zc - lz), lzOf = (wzz: number) => (sx < 0 ? wzz - zc : zc - wzz);
      const wx = (lx: number) => (sx < 0 ? -fx + lx : fx - lx);
      const dw = (h.doors ?? []).find(([dx, dz]) => Math.sign(dx) === sx && dz < q.z - 2.2 && dz > q.z - q.W + 2.2);
      const ends: [boolean, boolean] = sx < 0 ? [q.last, q.first] : [q.first, q.last];
      const seed = p.seed * 1000 + (sx < 0 ? 0 : 500) + idx;
      const busy = (h.clear ?? []).some(([cx, cz]) => Math.sign(cx) === sx && cz <= q.z + 7 && cz >= q.z - q.W - 7);
      const hp: TownhouseParams = { width: q.W, depth: h.depth, height: q.H, roof: q.R, base, ends, doorZ: dw ? lzOf(dw[1]) : undefined, ...(busy ? { sign: false, lantern: false } : {}),
        ...(snowQ ? { snow: { depth: snowQ.roofs ?? 1.1, icicles: snowQ.icicles ?? 0.55 } } : {}) };
      const near = townhouse(hp, seed), info = near.info, J = info.style === "timber" ? 0.6 : 0;
      const tanT = q.R / (h.depth / 2), dormers: StreetHouse["dormers"] = [];
      for (const g of near.windows) if (g.pos[0] < -1.5) {
        // a dormer's glass: its opening's bottom is the glass centre less half the opening (2.3 tall)
        const y0 = g.pos[1] - 1.15, yE = y0 + 2.3 + 0.5, backX = -(yE + 1.3 - q.H) / tanT - 0.2;
        dormers.push({ x: wx(-1.5), z: wz(g.pos[2]), ridge: yE + 1.3 + 0.26 / Math.cos(Math.atan(1.3 / 1.6)) + 0.23, backX: wx(backX) });
      }
      const eaves = info.front === "eaves", sdp = info.doorZ > 0 ? -1 : 1, gy = eaves ? q.H - 0.9 * tanT - 0.3 : q.H - 0.25 * (q.R / (q.W / 2)) - 0.3;
      houses.push({
        sx, x: fx, z0: q.z, z1: q.z - q.W, W: q.W, zc, H: q.H, R: q.R, D: h.depth, J, front: info.front, style: info.style, shop: info.shop, pal: info.palette, base,
        door: wz(info.doorZ), chim: info.chimneys.map(([cx, cz, top, a, b]) => [wx(cx), wz(cz), top, a, b] as [number, number, number, number, number]),
        dormers, pipe: [wx(0.26 + J), gy, wz(sdp * (q.W / 2 - 0.45))],
        windows: near.windows.map((g) => ({ pos: [wx(g.pos[0]), g.pos[1], wz(g.pos[2])] as V3, size: g.size })),
        toWorld: (lx, ly, lz) => [wx(lx), ly, wz(lz)],
      });
      idx++;
    }
  }
  const zEnd = h.z1, lamps: [number, number][] = [], back: StreetLayout["back"] = [];
  if (h.model && p.dress) {
    const d = typeof p.dress === "object" ? p.dress : {}, clear = h.clear ?? [];
    const z0 = zStart + 2, z1 = zEnd - 6, sides = [...new Set(houses.map((f) => f.sx))];
    const free = (x: number, z: number, rad = 4) => !clear.some(([cx, cz]) => Math.sign(cx) === Math.sign(x) && Math.hypot(cx - x, cz - z) < rad);
    const step = d.lampStep ?? 26;
    let i = 0;
    for (let z = z0 - 8; z > z1 + 4; z -= step / 2, i++) {
      const sx = sides.length > 1 ? (i % 2 ? 1 : -1) : sides[0], x = sx * 9.15;
      if (!sides.includes(sx)) continue;
      if (houses.some((f) => f.sx === sx && Math.abs(f.door - z) < 3.2) || !free(x, z, 4.5) || Math.abs(z - -95) < 6) continue;
      lamps.push([x, z]);
    }
    if (d.backRow !== false) for (const sx of sides) {
      const hx = (sx < 0 ? h.x : h.rightX ?? h.x) + h.depth + 9, r = rng(p.seed * 71 + sx + 2);
      for (let z = zStart + 6; z > zEnd - 20;) {
        const W = 16 + r() * 8, H = 10 + r() * 6, R = 6 + r() * 2.5, set = r() * 3;
        back.push({ sx, x: hx + set, z0: z, z1: z - W, D: 16, H, R });
        z -= W + (r() < 0.3 ? 3 + r() * 4 : 0);
      }
    }
  }
  const L: StreetLayout = { houses, alleys, back, lamps, zStart: Number.isFinite(zStart) ? zStart : h.z0, zEnd, dressed: !!p.dress };
  layoutCache.set(key, L);
  return L;
};

// ================================================================ roof spots
/** a place on a real roof where an actor can stand or sit: `at` = [x, y, z, yaw] for the actor ("pos": [x, z], "y", "yaw");
 *  pose "sit" = clip "sitChair" (seat top at y + 1.65; the legs reach 2 studs forward), "stand" = no clip.
 *  kind: "ridge" on the ridge facing the street; "ridgeSit" on the ridge, facing along it; "chimney" sitting on the
 *  ridge with the back to a chimney; "eaves" perched on the eaves edge, legs out over the gutter; "dormer" on the ridge
 *  of a dormer, facing the street; "step" on a crow step of a stepped gable, facing the street */
export type RoofSpot = { at: [number, number, number, number]; pose: "stand" | "sit"; kind: "ridge" | "ridgeSit" | "chimney" | "eaves" | "dormer" | "step" };
export type RoofHouse = { house: number; side: "left" | "right"; z: [number, number]; front: string; eaves: number; ridge: number; spots: RoofSpot[] };
const r2 = (v: number) => Math.round(v * 100) / 100;
/** the safe places on every front-row roof of a model-house street (pass the street's merged params, e.g. FIRE_STREET
 *  with the shot's houses). Spots are at least 2 studs apart, so a family of four fits on every roof. */
export const roofSpots = (p: TownStreetParams = STORY_STREET): RoofHouse[] => {
  const L = streetLayout(p), out: RoofHouse[] = [];
  L.houses.forEach((q, i) => {
    const spots: RoofSpot[] = [], face = q.sx < 0 ? 90 : -90, put = (a: V3, yaw: number, pose: RoofSpot["pose"], kind: RoofSpot["kind"]) => spots.push({ at: [r2(a[0]), r2(a[1]), r2(a[2]), yaw], pose, kind });
    const along = (wzz: number) => (q.sx < 0 ? wzz - q.zc : q.zc - wzz); // world z -> model z
    if (q.front === "eaves") {
      const tan = q.R / (q.D / 2), th = Math.atan(tan), top = q.H + q.R + 0.26 / Math.cos(th) + 0.23;
      // chimneys sit on the ridge near the party walls: free stretches of ridge between them
      const ch = q.chim.map((c) => along(c[1])).sort((a, b) => a - b);
      const lo = Math.max(-q.W / 2 + 1.2, ...ch.filter((c) => c < 0).map((c) => c + 1.1 + 0.9)), hi = Math.min(q.W / 2 - 1.2, ...ch.filter((c) => c > 0).map((c) => c - 1.1 - 0.9));
      const n = Math.max(1, Math.floor((hi - lo) / 2.4) + 1), stepZ = n > 1 ? (hi - lo) / (n - 1) : 0;
      for (let k = 0; k < n; k++) put(q.toWorld(-q.D / 2, top - 0.08, lo + k * stepZ), face, "stand", "ridge");
      // against a chimney: sitting on the ridge, back to the stack, legs along the ridge towards the middle
      for (const c of ch) {
        const z = c < 0 ? c + 1.1 + 0.55 : c - 1.1 - 0.55, toMid = c < 0 ? 1 : -1;
        const dirWorld = (q.sx < 0 ? toMid : -toMid) > 0 ? 0 : 180; // facing world +z (yaw 0) or -z (yaw 180)
        put(q.toWorld(-q.D / 2, top - 1.65 - 0.05, z), dirWorld, "sit", "chimney");
      }
      // perched on the eaves, legs out over the gutter: hips just in front of the facade
      const ey = q.H - 0.3 * tan + 0.26 / Math.cos(th);
      for (let z = -q.W / 2 + 2.2; z <= q.W / 2 - 2.2 + 1e-6; z += 2.6) put(q.toWorld(0.3, ey - 1.65 - 0.02, z), face, "sit", "eaves");
      for (const d of q.dormers) {
        // on the dormer's ridge near where it meets the roof, facing the street, the legs along its ridge
        const hipX = q.sx < 0 ? d.backX + 2.2 : d.backX - 2.2;
        put([hipX, d.ridge - 1.65 - 0.04, d.z], face, "sit", "dormer");
      }
    } else {
      // gable (or stepped gable) to the street: the ridge runs back from the street over the middle of the house
      const tan = q.R / (q.W / 2), th = Math.atan(tan), top = q.H + q.R + 0.26 / Math.cos(th) + 0.23;
      const x0 = q.front === "stepped" ? -1.6 : -1.0 + q.J;
      for (let k = 0, x = x0; x > -q.D + 1.2 && k < 6; x -= 2.8, k++) put(q.toWorld(x, k % 2 ? top - 1.65 - 0.05 : top - 0.08, 0), face, k % 2 ? "sit" : "stand", k % 2 ? "ridgeSit" : "ridge");
      if (q.front === "stepped") {
        // the crow steps: treads on the gable wall, the second and third steps up on each side
        const run = (q.W / 2 - 1.3) / 5, T = 0.7;
        for (const i of [1, 2]) for (const sd of [-1, 1]) {
          const tread = q.H + q.R * (1 - (q.W / 2 - (i + 1) * run) / (q.W / 2)) + 0.75 + 0.22;
          put(q.toWorld(-T / 2 + 0.06, tread - 0.04, sd * (q.W / 2 - i * run - run / 2)), face, "stand", "step");
        }
      }
    }
    const top = q.front === "eaves" ? q.H + q.R : q.H + q.R;
    out.push({ house: i, side: q.sx < 0 ? "left" : "right", z: [r2(q.z1), r2(q.z0)], front: q.front, eaves: r2(q.H), ridge: r2(top), spots });
  });
  return out;
};

// ================================================================ the wet look: shared uniforms and GLSL
/** uniforms shared by every wet material and the flood water (module-level: the shot being drawn sets them each frame) */
export const WET_U = {
  uWetT: { value: 0 }, uWetAmt: { value: 1 }, uWetStreak: { value: 1 }, uWetPud: { value: 0.55 }, uWetRain: { value: 1 }, uWetRefl: { value: 1 },
  uWaterY: { value: -100 },
  uSkyTop: { value: new THREE.Color("#868fa0") }, uSkyHor: { value: new THREE.Color("#9aa1b3") }, uSkyHaze: { value: new THREE.Color("#9aa1b3") },
  uSkyGround: { value: new THREE.Color("#30333a") }, uSkyGrad: { value: 0.5 }, uSkyHazeH: { value: 0.03 },
  uFacAlb: { value: null as THREE.Texture | null }, uFacGlow: { value: null as THREE.Texture | null },
  /** zA, zB, yMax of the facade maps, and whether there are any (1) */ uFacBox: { value: new THREE.Vector4(0, 1, 1, 0) },
  /** facade lines: left |x|, right |x| */ uFacX: { value: new THREE.Vector2(10, 10) },
  uFacLightL: { value: new THREE.Color(0.3, 0.3, 0.3) }, uFacLightR: { value: new THREE.Color(0.3, 0.3, 0.3) }, uGlowK: { value: 1.2 },
  uWetFogCol: { value: new THREE.Color("#8a93a4") }, uWetFogDen: { value: 0.02 },
};
/** GLSL: the shared uniforms, noise, the sky seen in a reflection, the street seen in a reflection (the facades opposite
 *  with their lit windows, ray-traced against the facade planes), and rain rings */
export const WET_GLSL = /* glsl */ `
  uniform float uWetT, uWetAmt, uWetStreak, uWetPud, uWetRain, uWetRefl, uWaterY, uSkyGrad, uSkyHazeH, uGlowK, uWetFogDen;
  uniform vec3 uSkyTop, uSkyHor, uSkyHaze, uSkyGround, uFacLightL, uFacLightR, uWetFogCol;
  uniform sampler2D uFacAlb; uniform sampler2D uFacGlow; uniform vec4 uFacBox; uniform vec2 uFacX;
  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 wHash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float wFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * wNoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
  vec3 wSky(vec3 R) {
    if (R.y < 0.0) return uSkyGround;
    vec3 c = mix(uSkyHor, uSkyTop, smoothstep(0.0, uSkyGrad, R.y));
    return mix(uSkyHaze, c, smoothstep(0.0, max(uSkyHazeH, 0.001), R.y));
  }
  vec3 wStreetRefl(vec3 P, vec3 R, float blur) {
    vec3 col = wSky(R);
    if (uFacBox.w < 0.5 || R.y <= 0.001 || P.x < -uFacX.x || P.x > uFacX.y) return col;
    float side = R.x > 0.0 ? 1.0 : 0.0;
    float fx = R.x > 0.0 ? uFacX.y : -uFacX.x;
    float t = (fx - P.x) / (R.x > 0.0 ? max(R.x, 1e-4) : min(R.x, -1e-4));
    vec3 H = P + R * t;
    float u = (H.z - uFacBox.x) / (uFacBox.y - uFacBox.x), v = H.y / uFacBox.z;
    if (u < 0.0 || u > 1.0 || v < 0.0 || v >= 1.0) return col;
    float vy = (side + (1.0 - v)) * 0.5, lo = side * 0.5 + 0.003, hi = side * 0.5 + 0.497, st = blur / uFacBox.z * 0.25;
    vec4 a = vec4(0.0); vec3 g = vec3(0.0);
    for (int k = -2; k <= 2; k++) {
      vec2 uv = vec2(u, clamp(vy + float(k) * st, lo, hi));
      a += texture2D(uFacAlb, uv); g += texture2D(uFacGlow, uv).rgb;
    }
    a *= 0.2; g *= 0.2 * uGlowK;
    vec3 refl = mix(col, a.rgb * (side > 0.5 ? uFacLightR : uFacLightL), a.a) + g;
    float fd = uWetFogDen * t;
    return mix(refl, uWetFogCol, 1.0 - exp(-fd * fd));
  }
  // rain rings: the slope (d height / d p) of the ripples of drops landing on still water, p in studs
  vec2 wRings(vec2 p, float t, float cell) {
    vec2 q = p / cell, i = floor(q), g = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(float(x), float(y));
      float tt = t * 1.5 + wHash(c * 1.37 + 3.1) * 4.0, k = floor(tt), a = fract(tt);
      vec2 d = q - (c + 0.15 + 0.7 * wHash2(c + k * 7.31));
      float r = length(d), R = a * 0.8, w = 0.045 + 0.07 * a, x0 = (r - R) / w;
      g += d / max(r, 1e-3) * (-2.0 * x0 * exp(-x0 * x0)) * (1.0 - a) * (1.0 - a) * 0.35 / (w * 6.0);
    }
    return g;
  }
`;

const VERT_DECL = "#include <common>\nvarying vec3 vWetW;";
const VERT_POS = `#include <project_vertex>
  { vec4 wwp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wwp = instanceMatrix * wwp;
  #endif
    vWetW = (modelMatrix * wwp).xyz; }`;
/** the wet look, injected after the normal is known (diffuse colour, roughness and normal can still change) */
const FRAG_WET = /* glsl */ `#include <normal_fragment_maps>
  vec3 wN = inverseTransformDirection(normal, viewMatrix);
  vec3 wV = normalize(cameraPosition - vWetW);
  float wPor = smoothstep(0.3, 0.8, roughnessFactor) * (1.0 - metalnessFactor);
  float wJnt = smoothstep(0.72, 0.95, roughnessFactor);   // (on the setts the joints are the roughest texels)
  float wFlat = smoothstep(0.55, 0.95, wN.y), wVert = 1.0 - smoothstep(0.45, 0.8, abs(wN.y));
  float wAlong = abs(wN.x) > abs(wN.z) ? vWetW.z : vWetW.x;
  float wS = wNoise(vec2(wAlong * 1.3, vWetW.y * 0.06 + wAlong * 0.07)) * 0.6 + wNoise(vec2(wAlong * 4.3, vWetW.y * 0.2 - wAlong)) * 0.4;
  float wStr = smoothstep(0.5, 0.78, wS) * wVert * uWetStreak;
  float wFoot = (1.0 - smoothstep(0.25, 1.3 + 1.0 * wS, vWetW.y)) * wVert;
  float wLine = uWaterY > -50.0 ? (1.0 - smoothstep(0.0, 0.6 + 1.1 * wS, vWetW.y - uWaterY)) : 0.0;
  float wet = uWetAmt * clamp(0.6 + 0.4 * wStr + 0.4 * wFoot + 0.4 * wFlat + wLine, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - wet * wPor * (0.44 + 0.32 * wStr + 0.12 * wFoot + 0.18 * wLine + 0.14 * wFlat);
  diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 1.0 + 0.3 * wet * wPor), 0.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.74, 0.62), wLine * wPor * 0.6);
  // a ragged line of foam and scum left on the walls at the waterline
  if (uWaterY > -50.0) {
    float wFoam = exp(-pow((vWetW.y - uWaterY - 0.1 + 0.25 * wNoise(vec2(wAlong * 0.6, 3.0))) / 0.16, 2.0)) * wVert * smoothstep(0.35, 0.65, wNoise(vec2(wAlong * 2.2, vWetW.y * 3.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.4, 0.34), wFoam * 0.7);
  }
  roughnessFactor = mix(roughnessFactor, mix(0.5, 0.28, wFlat), wet * 0.8 * (0.4 + 0.6 * wPor));
  float wGloss = wet * (0.25 + 0.75 * wFlat) * (0.4 + 0.6 * wPor);
  float wPud = 0.0;
#ifdef WET_GROUND
  {
    float pd = wFbm(vWetW.xz * 0.085 + 3.7) + 0.1 * wNoise(vWetW.xz * 0.7);
    float ax = abs(vWetW.x);
    pd += 0.16 * smoothstep(4.0, 7.8, ax) * (1.0 - smoothstep(8.3, 8.6, ax));   // the camber: water lies along the gutters
    float thr = mix(0.88, 0.4, uWetPud);
    float pud = smoothstep(thr, thr + 0.035, pd) * step(0.01, uWetAmt);
    float rim = smoothstep(thr - 0.12, thr, pd);
    float dist = length(cameraPosition - vWetW);
    vec2 rg = (wRings(vWetW.xz, uWetT, 0.85) + 0.8 * wRings(vWetW.xz + 13.1, uWetT * 1.13 + 0.4, 0.6)) * uWetRain * smoothstep(50.0, 10.0, dist);
    rg += vec2(wNoise(vWetW.xz * 1.3 + uWetT * 0.5) - 0.5, wNoise(vWetW.zx * 1.3 - uWetT * 0.4) - 0.5) * 0.04;
    vec3 pN = normalize(vec3(-rg.x, 1.0, -rg.y));
    wN = normalize(mix(wN, pN, pud));
    normal = normalize(mix(normal, (viewMatrix * vec4(pN, 0.0)).xyz, pud));
    diffuseColor.rgb *= mix(1.0, 0.32, pud) * mix(1.0, 0.78, rim * uWetAmt) * mix(1.0, 0.5, wJnt * uWetAmt) * mix(1.0, 0.62, uWetAmt);
    roughnessFactor = mix(mix(roughnessFactor, 0.2, wJnt * uWetAmt), 0.04, pud);
    wGloss = mix(wGloss, 1.0, max(pud, max(rim * 0.4, wJnt * 0.6) * uWetAmt));
    wPud = pud;
  }
#endif
`;
const FRAG_REFL = /* glsl */ `
  {
    vec3 R = reflect(-wV, wN);
    float sch = pow(1.0 - clamp(dot(wN, wV), 0.0, 1.0), 5.0);
#ifdef WET_GROUND
    vec3 rc = wStreetRefl(vWetW, R, mix(3.0, 0.25, smoothstep(0.0, 0.3, wPud)));
#else
    vec3 rc = wSky(R);
#endif
    float F = mix((0.04 + 0.96 * sch) * 0.8, 0.3 + 0.7 * sch, wPud) * wGloss * uWetRefl;
    outgoingLight = outgoingLight * (1.0 - F) + rc * F;
  }
  #include <opaque_fragment>`;

const wetCache = new WeakMap<THREE.Material, THREE.Material>();
/** the wet copy of a street material (cached: every shot shares it) */
const wetCopy = (src: THREE.Material, ground: boolean): THREE.Material => {
  const hit = wetCache.get(src);
  if (hit) return hit;
  const m = src.clone();
  const prevCompile = src.onBeforeCompile, prevKey = src.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    prevCompile.call(src, sh, r);
    Object.assign(sh.uniforms, WET_U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", VERT_DECL).replace("#include <project_vertex>", VERT_POS);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vWetW;\n${ground ? "#define WET_GROUND" : ""}\n${WET_GLSL}`)
      .replace("#include <normal_fragment_maps>", FRAG_WET).replace("#include <opaque_fragment>", FRAG_REFL);
  };
  m.customProgramCacheKey = () => `${prevKey}|wet${ground ? "G" : ""}`;
  wetCache.set(src, m);
  return m;
};

// ================================================================ what the reflections see
/** the facades of both sides as two maps (colour and coverage; window light), for the reflections in puddles and water */
const facadeCache = new Map<string, { alb: THREE.Texture; glow: THREE.Texture; box: THREE.Vector4; x: THREE.Vector2 }>();
const PPU = 5, YMAX = 44;
const facadeMaps = (L: StreetLayout, panes: Pane[], street: TownStreetParams, warm: string) => {
  const key = JSON.stringify({ L: L.houses.map((q) => [q.sx, q.x, q.z0, q.W, q.H]), pn: panes.length, p0: panes[0]?.pos, warm });
  const hit = facadeCache.get(key);
  if (hit) return hit;
  const zA = L.zEnd - 14, zB = L.zStart + 14, Wpx = Math.ceil((zB - zA) * PPU), Hs = YMAX * PPU;
  const mk = () => { const c = document.createElement("canvas"); c.width = Wpx; c.height = Hs * 2; return c; };
  const ca = mk(), cg = mk(), A = ca.getContext("2d")!, G = cg.getContext("2d")!;
  G.fillStyle = "#000"; G.fillRect(0, 0, Wpx, Hs * 2);
  const X = (z: number) => (z - zA) * PPU, Y = (side: number, y: number) => side * Hs + (YMAX - y) * PPU;
  const rect = (g: CanvasRenderingContext2D, side: number, za: number, zb: number, y0: number, y1: number, col: string) => {
    g.fillStyle = col; g.fillRect(X(Math.min(za, zb)), Y(side, Math.max(y0, y1)), Math.abs(zb - za) * PPU, Math.abs(y1 - y0) * PPU);
  };
  for (const q of L.houses) {
    const side = q.sx < 0 ? 0 : 1, pal = q.pal;
    const wall = q.style === "stone" ? pal.rubble : q.style === "brick" ? pal.brick : pal.wall;
    // the wall (a little darker at its foot), the eaves or the gable, the chimneys over the roof
    const grd = A.createLinearGradient(0, Y(side, q.H), 0, Y(side, 0));
    grd.addColorStop(0, wall); grd.addColorStop(1, "#" + new THREE.Color(wall).multiplyScalar(0.7).getHexString());
    A.fillStyle = grd; A.fillRect(X(q.z1), Y(side, q.H), q.W * PPU, q.H * PPU);
    if (q.front === "eaves") {
      rect(A, side, q.z1 - 0.4, q.z0 + 0.4, q.H - 0.9, q.H + q.R * 0.3, pal.roofDark);
      rect(A, side, q.z1 - 0.4, q.z0 + 0.4, q.H - 0.95, q.H - 0.5, "#" + new THREE.Color(pal.trim).multiplyScalar(0.6).getHexString());
    } else {
      A.fillStyle = q.front === "stepped" ? new THREE.Color(pal.stone).multiplyScalar(0.8).getStyle() : wall;
      A.beginPath(); A.moveTo(X(q.z1 - 0.3), Y(side, q.H)); A.lineTo(X(q.zc), Y(side, q.H + q.R + (q.front === "stepped" ? 1.5 : 0.3))); A.lineTo(X(q.z0 + 0.3), Y(side, q.H)); A.closePath(); A.fill();
    }
    for (const c of q.chim) rect(A, side, c[1] - c[4], c[1] + c[4], q.H + q.R * 0.3, c[2] - (q.front === "eaves" ? 1.5 : 0), pal.brick);
    // windows: a trim frame round dark glass; the door
    for (const w of q.windows) {
      const [, y, z] = w.pos, [ww, hh] = w.size;
      if (Math.abs(w.pos[0]) > q.x + 1) continue; // dormers sit back on the roof: hidden behind the eaves from below
      rect(A, side, z - ww / 2 - 0.25, z + ww / 2 + 0.25, y - hh / 2 - 0.3, y + hh / 2 + 0.25, pal.trim);
      rect(A, side, z - ww / 2, z + ww / 2, y - hh / 2, y + hh / 2, "#1a2130");
    }
    rect(A, side, q.door - 1.7, q.door + 1.7, q.base + 0.4, q.base + 0.55 + 6.6, pal.trim);
    rect(A, side, q.door - 1.5, q.door + 1.5, q.base + 0.55, q.base + 0.55 + 6.3, pal.door);
  }
  // the lit windows glow (the street's lit panes)
  const wc = new THREE.Color(warm);
  for (const pn of panes) {
    const side = pn.facing > 0 ? 0 : 1, [, y, z] = pn.pos, [w, h] = pn.size, k = 0.85 + 0.3 * hash01(Math.round(z * 10) + Math.round(y * 7), 5);
    G.fillStyle = "#" + wc.clone().multiplyScalar(k).getHexString();
    G.fillRect(X(z - w / 2), Y(side, y + h / 2), w * PPU, h * PPU);
  }
  const tex = (c: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(c);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
    return t;
  };
  const out = { alb: tex(ca), glow: tex(cg), box: new THREE.Vector4(zA, zB, YMAX, 1), x: new THREE.Vector2(street.houses.x, street.houses.rightX ?? street.houses.x) };
  facadeCache.set(key, out);
  return out;
};

/** the look's sky, fog and lights as the reflections need them (read once from the built scene) */
export type SceneLook = { top: THREE.Color; hor: THREE.Color; haze: THREE.Color; grad: number; hazeH: number; ground: THREE.Color; fog: THREE.Color; fogDen: number;
  keyDir: THREE.Vector3; keyCol: THREE.Color; hemiSky: THREE.Color; hemiGround: THREE.Color };
export const sceneLook = (scene: THREE.Object3D): SceneLook => {
  const s: SceneLook = { top: new THREE.Color("#868fa0"), hor: new THREE.Color("#9aa1b3"), haze: new THREE.Color("#9aa1b3"), grad: 0.5, hazeH: 0.03, ground: new THREE.Color(),
    fog: new THREE.Color("#8a93a4"), fogDen: 0.01, keyDir: new THREE.Vector3(0, 1, 0), keyCol: new THREE.Color(0, 0, 0), hemiSky: new THREE.Color(0.5, 0.5, 0.5), hemiGround: new THREE.Color(0.2, 0.2, 0.2) };
  const fog = (scene as THREE.Scene).fog as THREE.FogExp2 | null;
  if (fog) { s.fog.copy(fog.color); s.fogDen = fog.density ?? 0.01; }
  let key: THREE.DirectionalLight | null = null, hemi: THREE.HemisphereLight | null = null;
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m && (m as THREE.ShaderMaterial).isShaderMaterial && m.uniforms?.uTop && m.uniforms?.uHaze) {
      s.top.copy(m.uniforms.uTop.value); s.hor.copy(m.uniforms.uHorizon.value); s.haze.copy(m.uniforms.uHaze.value);
      s.grad = m.uniforms.uGradientHeight.value; s.hazeH = m.uniforms.uHazeHeight.value;
    }
    if ((o as THREE.DirectionalLight).isDirectionalLight && !key) key = o as THREE.DirectionalLight;
    if ((o as THREE.HemisphereLight).isHemisphereLight && !hemi) hemi = o as THREE.HemisphereLight;
  });
  const k = key as THREE.DirectionalLight | null, h = hemi as THREE.HemisphereLight | null;
  if (k) { s.keyDir.copy(k.position).sub(k.target.position).normalize(); s.keyCol.copy(k.color).multiplyScalar(k.intensity); }
  if (h) { s.hemiSky.copy(h.color).multiplyScalar(h.intensity); s.hemiGround.copy(h.groundColor).multiplyScalar(h.intensity); }
  // what a reflection sees below the horizon: the dark ground and the far, foggy town
  s.ground.copy(s.fog).multiplyScalar(0.35);
  return s;
};
/** write a scene's look (and its facade maps, if any) into the shared uniforms */
export const pushLook = (s: SceneLook, fac: { alb: THREE.Texture; glow: THREE.Texture; box: THREE.Vector4; x: THREE.Vector2 } | null) => {
  const U = WET_U;
  U.uSkyTop.value.copy(s.top); U.uSkyHor.value.copy(s.hor); U.uSkyHaze.value.copy(s.haze); U.uSkyGround.value.copy(s.ground);
  U.uSkyGrad.value = s.grad; U.uSkyHazeH.value = s.hazeH; U.uWetFogCol.value.copy(s.fog); U.uWetFogDen.value = s.fogDen;
  // the facades as lit by the sky and the key light (left facades face +x, right ones -x)
  const hemiMix = s.hemiSky.clone().lerp(s.hemiGround, 0.5);
  U.uFacLightL.value.copy(hemiMix).add(s.keyCol.clone().multiplyScalar(Math.max(0, s.keyDir.x))).multiplyScalar(1 / Math.PI);
  U.uFacLightR.value.copy(hemiMix).add(s.keyCol.clone().multiplyScalar(Math.max(0, -s.keyDir.x))).multiplyScalar(1 / Math.PI);
  if (fac) { U.uFacAlb.value = fac.alb; U.uFacGlow.value = fac.glow; U.uFacBox.value.copy(fac.box); U.uFacX.value.copy(fac.x); }
  else U.uFacBox.value.w = 0;
};

// ================================================================ running water: gutters, overflowing gutters, downpipes
/** a ribbon of water: lit by the look, reflecting the sky and the street, streaked by its flow (vertex attr aFlow =
 *  [distance along the flow, across 0..1, speed, alpha]) */
let waterRibbonMat: THREE.ShaderMaterial | null = null;
const ribbonMaterial = () => waterRibbonMat ??= new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uAmt: { value: 1 } }]), ...WET_U },
  vertexShader: /* glsl */ `
    #include <fog_pars_vertex>
    attribute vec4 aFlow; attribute vec3 aNrm;
    varying vec4 vFlow; varying vec3 vW; varying vec3 vN;
    void main() {
      vFlow = aFlow; vN = aNrm;
      vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
      vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */ `
    #include <fog_pars_fragment>
    uniform float uAmt;
    ${WET_GLSL}
    varying vec4 vFlow; varying vec3 vW; varying vec3 vN;
    void main() {
      float s = vFlow.x - uWetT * vFlow.z, a = vFlow.y;
      float n1 = wNoise(vec2(a * 3.0, s * 1.1)), n2 = wNoise(vec2(a * 7.0 + 3.0, s * 2.7));
      float streak = smoothstep(0.55, 0.9, n1 * 0.6 + n2 * 0.4);
      vec3 N = normalize(vN + vec3((n1 - 0.5) * 0.5, 0.0, (n2 - 0.5) * 0.5));
      vec3 V = normalize(cameraPosition - vW), R = reflect(-V, N);
      float F = 0.25 + 0.75 * pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 4.0);
      vec3 col = mix(vec3(0.05, 0.045, 0.035), wStreetRefl(vW, R, 0.3), F) + streak * 0.35 * (uSkyHor + uFacLightL) * 0.5;
      float edge = smoothstep(0.0, 0.18, a) * smoothstep(1.0, 0.75, a);
      float alpha = vFlow.w * uAmt * edge * (0.65 + 0.35 * streak);
      gl_FragColor = vec4(col, alpha);
      #include <fog_fragment>
    }`,
});
type Rib = { pos: number[]; flow: number[]; nrm: number[]; idx: number[] };
/** add a ribbon along points (each with a side vector giving the half-width and orientation, and a normal) */
const ribbon = (R: Rib, pts: V3[], side: (i: number) => V3, nrm: (i: number) => V3, speed: number, alpha: number) => {
  const base = R.pos.length / 3;
  let s = 0;
  pts.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]);
    const sd = side(i), n = nrm(i);
    for (const k of [-1, 1]) { R.pos.push(p[0] + sd[0] * k, p[1] + sd[1] * k, p[2] + sd[2] * k); R.flow.push(s, (k + 1) / 2, speed, alpha); R.nrm.push(...n); }
    if (i) { const a = base + (i - 1) * 2; R.idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  });
};
const ribbonMesh = (R: Rib, name: string) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(R.pos, 3));
  g.setAttribute("aFlow", new THREE.Float32BufferAttribute(R.flow, 4));
  g.setAttribute("aNrm", new THREE.Float32BufferAttribute(R.nrm, 3));
  g.setIndex(R.idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, ribbonMaterial());
  m.name = name; m.renderOrder = 2;
  return m;
};

/** drops: short falling streaks (camera-facing quads), set every frame from a list of heads and velocities */
export class Drops {
  readonly mesh: THREE.Mesh;
  private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute;
  private geo: THREE.InstancedBufferGeometry;
  readonly mat: THREE.ShaderMaterial;
  constructor(readonly max: number, color = "#dfe6ee", opacity = 0.7) {
    const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0);
    this.geo = new THREE.InstancedBufferGeometry(); this.geo.setIndex(q.getIndex()); this.geo.setAttribute("position", q.getAttribute("position"));
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("iA", this.a); this.geo.setAttribute("iB", this.b); this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uCol: { value: new THREE.Color(color) }, uOp: { value: opacity } }]),
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        attribute vec4 iA; attribute vec4 iB; varying vec2 vQ; varying float vA;
        void main() {
          // iA = head xyz, width; iB = tail offset xyz (from the head), alpha
          vec3 head = iA.xyz, tail = head + iB.xyz;
          vec3 mid = mix(head, tail, position.y);
          vec3 dir = tail - head; if (length(dir) < 1e-4) dir = vec3(0.0, 1e-4, 0.0);
          vec3 side = normalize(cross(dir, mid - cameraPosition)) * iA.w;
          vQ = position.xy; vA = iB.w * smoothstep(1.5, 5.0, length(mid - cameraPosition));
          vec4 mvPosition = viewMatrix * vec4(mid + side * position.x * 2.0, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        uniform vec3 uCol; uniform float uOp; varying vec2 vQ; varying float vA;
        void main() {
          float a = vA * uOp * (1.0 - 4.0 * vQ.x * vQ.x) * (1.0 - vQ.y * 0.7);
          if (a < 0.004) discard;
          gl_FragColor = vec4(uCol, a);
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  private n = 0;
  begin() { this.n = 0; }
  /** a streak from head back along `tail` (an offset), width w, alpha a */
  push(hx: number, hy: number, hz: number, tx: number, ty: number, tz: number, w: number, a: number) {
    if (this.n >= this.max) return;
    const i = this.n++, A = this.a.array as Float32Array, B = this.b.array as Float32Array;
    A[i * 4] = hx; A[i * 4 + 1] = hy; A[i * 4 + 2] = hz; A[i * 4 + 3] = w; B[i * 4] = tx; B[i * 4 + 1] = ty; B[i * 4 + 2] = tz; B[i * 4 + 3] = a;
  }
  end() { this.geo.instanceCount = this.n; this.a.needsUpdate = true; this.b.needsUpdate = true; this.mesh.visible = this.n > 0; }
}

// ================================================================ the wet street
export const buildWetStreet = (scene: THREE.Scene, pIn: WetParams | true, street: TownStreetParams, panes: Pane[], seed: number): Vfx[] => {
  const P = { ...WET_DEFAULTS, ...(pIn === true ? {} : pIn) };
  const L = streetLayout(street), look = sceneLook(scene);
  // every street material becomes its wet copy (the sky, glows and see-through glass stay as they are)
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (m: THREE.Material) => {
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial || m.transparent) return m;
      const g = mesh.geometry as THREE.PlaneGeometry;
      return wetCopy(m, g.type === "PlaneGeometry" && g.parameters?.width === 1600);
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
  const fac = L.houses.length ? facadeMaps(L, panes, street, P.windowColor) : null;
  const objs = new THREE.Group(); objs.name = "wet street";
  scene.add(objs);
  const r = rng(seed * 31 + 7);
  // ---- the gutters: a ribbon of running water on each, spreading a little onto the setts
  const rib: Rib = { pos: [], flow: [], nrm: [], idx: [] };
  if (L.dressed && P.gutters > 0) for (const sx of [...new Set(L.houses.map((q) => q.sx))]) {
    const pts: V3[] = [];
    for (let z = L.zStart + 1.5; z >= L.zEnd - 5; z -= 1.5) pts.push([sx * 8.66, 0.068, z]);
    ribbon(rib, pts, () => [0.3, 0, 0], () => [0, 1, 0], 3.2, 0.9 * P.gutters);
  }
  // ---- downpipes gushing onto the pavement, and over the kerb into the gutter; overflowing front gutters
  type Fall = { x: number; z: number; y0: number; y1: number; out: number; sx: number; w: number; k: number };
  const falls: Fall[] = [];
  if (P.drips > 0) for (const q of L.houses) {
    const [px, , pz] = q.pipe, yb = q.base + 0.35, sx = q.sx;
    // the shoe at the bottom of the pipe throws a short gush forward onto the flags, which runs to the kerb
    const sh: V3 = [px - sx * 0.3, yb - 0.25, pz], land = q.x - 1.0;
    const arc: V3[] = [sh, [sh[0] - sx * 0.25, sh[1] - 0.04, pz], [sx * land, q.base + 0.02, pz]];
    ribbon(rib, arc, () => [0, 0, 0.14], () => [-sx * 0.5, 0.8, 0], 2.5, 0.95 * P.drips);
    const run: V3[] = [];
    for (let x = land; x > KERB_OUT - 0.05; x -= 0.12) run.push([sx * x, q.base + 0.018, pz + Math.sin(x * 3.1 + pz) * 0.04]);
    run.push([sx * (KERB_IN + 0.05), q.base + 0.07, pz], [sx * (KERB_IN - 0.05), 0.2, pz], [sx * (KERB_IN - 0.18), 0.07, pz]);
    ribbon(rib, run, (i) => [0, 0, 0.13 + 0.04 * Math.min(1, i / 5)], () => [0, 1, 0], 2.0, 0.9 * P.drips);
    // an overflowing front gutter: one or two spouts falling over the lip to the pavement
    if (q.front === "eaves") {
      const tan = q.R / (q.D / 2), gy = q.H - 0.9 * tan - 0.05;
      const n = r() < 0.55 ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const lz = (r() - 0.5) * (q.W - 4), [x, , z] = q.toWorld(1.23 + 0.22 + q.J, 0, lz);
        falls.push({ x, z, y0: gy, y1: q.base, out: 0.9, sx, w: 0.07 + r() * 0.06, k: r() });
      }
    }
  }
  if (rib.pos.length) objs.add(ribbonMesh(rib, "running water"));
  // the spouts: ribbons facing the camera are drawn as drops (fast streaks) plus a steady thin stream
  const drops = new Drops(2600, "#d9e1ea", 0.55);
  objs.add(drops.mesh);
  // drip lines: points along every front gutter
  const drip: { x: number; z: number; y0: number; y1: number; ph: number; sp: number }[] = [];
  if (P.drips > 0) for (const q of L.houses) {
    if (q.front !== "eaves") continue;
    const tan = q.R / (q.D / 2), gy = q.H - 0.9 * tan - 0.3, n = Math.round(q.W * 0.55 * P.drips);
    for (let i = 0; i < n; i++) {
      const [x, , z] = q.toWorld(1.23 + 0.05 + q.J, 0, (r() - 0.5) * (q.W - 0.6));
      drip.push({ x, z, y0: gy, y1: q.base, ph: r(), sp: 0.5 + r() * 0.9 });
    }
  }
  const G = 60; // studs / s^2 (a stud is about 0.28 m: 9.8 m/s^2)
  const update = (f: number, cam: THREE.PerspectiveCamera) => {
    const t = f / 30;
    const U = WET_U;
    U.uWetT.value = t; U.uWetAmt.value = P.amount; U.uWetStreak.value = P.streaks; U.uWetPud.value = P.puddles; U.uWetRain.value = P.rain; U.uWetRefl.value = P.reflect;
    U.uWaterY.value = (scene.userData.floodY as number | undefined) ?? -100;
    pushLook(look, fac);
    drops.begin();
    const cx = cam.position.x, cz = cam.position.z, near = (x: number, z: number) => (x - cx) ** 2 + (z - cz) ** 2 < 120 * 120;
    const fy = (scene.userData.floodY as number | undefined) ?? -100;
    for (const d of drip) {
      if (!near(d.x, d.z)) continue;
      const T = Math.sqrt((2 * (d.y0 - d.y1)) / G), per = T + 0.6 / d.sp, a = ((t + d.ph * per) % per) / per * per;
      if (a > T) continue;
      const y = d.y0 - 0.5 * G * a * a, v = G * a;
      if (y < fy) continue;
      drops.push(d.x, y, d.z, 0, Math.min(1.4, v * 0.03 + 0.15), 0, 0.022, 0.8);
    }
    for (const s of falls) {
      if (!near(s.x, s.z)) continue;
      // a steady stream: many drops along one parabola, re-randomised every frame (a falling rope of water)
      const T = Math.sqrt((2 * (s.y0 - s.y1)) / G);
      for (let i = 0; i < 28; i++) {
        const u = (i + hash01(i + Math.floor(f) * 37, Math.round(s.k * 1000))) / 28, a = u * T, y = s.y0 - 0.5 * G * a * a;
        if (y < fy) continue;
        const x = s.x - s.sx * s.out * a * 1.2, v = G * a;
        drops.push(x, y, s.z + (hash01(i * 3 + f * 11, 9) - 0.5) * 0.08, s.sx * 0.05, Math.min(2.2, 0.25 + v * 0.035), 0, s.w, 0.9);
      }
      // the splash where it lands
      const yl = Math.max(s.y1, fy);
      for (let i = 0; i < 6; i++) {
        const h = (k: number) => hash01(i * 7 + k + Math.floor(f) * 53, Math.round(s.k * 977));
        const ang = h(1) * Math.PI * 2, rr = 0.1 + h(2) * 0.35, up = 0.15 + h(3) * 0.35;
        drops.push(s.x - s.sx * s.out * T * 1.2 + Math.cos(ang) * rr, yl + up, s.z + Math.sin(ang) * rr, -Math.cos(ang) * 0.1, -up * 0.7, -Math.sin(ang) * 0.1, 0.02, 0.6);
      }
    }
    drops.end();
  };
  update(0, new THREE.PerspectiveCamera());
  scene.userData.wet = { layout: L, look, fac, panes };
  return [{ object: objs, update }];
};
