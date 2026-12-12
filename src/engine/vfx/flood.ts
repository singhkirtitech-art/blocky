// "Dragons Hatch On Birthdays": the flood, and the heavy rain of the nine days and the flood night.
//
// FLOOD ("flood" effect). One sheet of water over the whole town and beyond (it runs through the alleys, the yards and
// round the back row; walls, doorsteps, lamp posts and obstacles meet it with a collar of foam and shed a wake of foam
// downstream), plus everything that happens on it. A pure function of the frame. Params (all optional; f = shot-local
// frames, x/z/y = world studs):
//   level: number | [{f, y}]   the water surface (eased between keys; default 0.6). Ankle-deep 0.4-0.6, up the doors
//                               2-6, the flood night 6-8 (ground floors under, the water just below the first-floor sills).
//   front: [{f, z}]            the river's leading edge (z at the middle of the street, linear between keys) pushing up
//                               the street from -z to +z: a brown churning bore with a breaking, tumbling lip (frontHeight,
//                               default 1.1) and muddy spray, that picks up the debris and climbs the doorsteps; it lags a
//                               little at the walls. Ahead of it the street is dry(ish) (the wet street shows), behind it the
//                               water is at `level` (key `level` to rise after the front has passed: up the doors).
//   waves: [{f, amp}]          the wind dragons' waves (eased between keys): crests about 1.25 x amp high (1-2 = big),
//                               sharp-crested, breaking white, rolling along waveDir (default [0, -1]: down the street,
//                               the wind dragons blowing the water back) with two oblique trains, so crests sweep along the
//                               facades and slap them, throwing sheets of spray up the walls; spindrift blows off the crests.
//                               waveLength (default 15). Calmer behind the houses.
//   flow: number               the current along +z, studs/s (default 1.6): foam streaks, the mud and the debris drift with it
//   rain: 0..1                 rain rings everywhere on the water (default 1)
//   splashes: [{f, pos: [x, z] | [x, y, z], size}]   something dropping in (size 1 = a crate, 3 = a person, 6-8 = a stone
//                               dragon): a crown of water rising and breaking into droplets, a column of water shooting up
//                               after it, muddy mist, rings running out, then bubbles welling up and popping for 8 s
//   steam: [{f0, f1, pos, size, glow}]  where the fire dragon's breath hits the water (from f0 to f1): the water boils and a
//                               big hissing cloud of steam (size = its width at the water, default 8) billows up and drifts
//                               off for a few seconds after; glow (default "#ff8a3c", false for none) lights it from inside
//   debris: number | {count, kinds, area: [x0, x1, z0, z1], seed}   floating barrels, crates, planks, chairs and balls
//                               (default 0; 10-16 fill a street), bobbing on the waves, drifting with the flow, gathered
//                               and tumbled by the front
//   obstacles: [{pos: [x, z], size: [w, d], yaw}]   more things standing in the water for foam collars and wakes (the bus:
//                               size [26.5, 9.4]); the houses, doorsteps and lamp posts of the story street are known already
//   color, color2              the murky water (default "#4a4632", "#3e4636": brown and brown-green; darker at night by itself)
//   foam                       its foam (default by the look: "#d8d0bc" by day, a dim grey-blue at night)
//   streaks: 0..1              foam streaks and patches drawn out along the flow (default 0.7)
//   gloss: 0..1                how much it reflects (default 1); reflect: Fresnel boost (default 1; 1.3-1.6 at night for
//                               long warm window streaks)
//   spray: 0..1                spray off walls, crests, the front and splashes (default 1)
//   from: frames               added to the frame (to carry the same water on across a cut)
// Lit by the look (with shadows), fogged, reflecting the sky, the facades and their lit windows (the reflections of the
// facades need setParams.wet on the street, which builds the facade maps). Sets scene.userData.floodY, so the walls of the
// wet street show a soaked band above the water and their drips stop at it.
//
// DOWNPOUR ("downpour" effect): heavy rain from any camera, no tuning per shot. The drops live in a box that follows the
// camera (wrapping as it moves), thin streaks of varied length, fading out within 1.5 studs of the lens and thinning
// with distance; misty curtains of rain sweep through beyond ~35 studs; little crowns splash on the road, the pavements,
// the roofs of the story street and the flood water (or at splashY). Params: intensity (0..1.5, default 1), wind ([x, z]
// studs/s the rain leans and drifts with, default [2.5, -1.5]), lights (default true: streaks near lit windows catch
// their light; needs setParams.wet), splashes (default true), splashY (a fixed height for the splashes, e.g. a roof or the
// hill), sheets (default 8), and fine tuning: count (7000 at intensity 1), length (1.6), width (0.012), opacity (0.3),
// speed (40 studs/s), color, brightness (1: how much light the streaks catch; at night they are lifted by themselves),
// from (frames added). No lens drops: big soft discs in a frame come from something else (e.g. a "steam" effect near the lens).
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import { models } from "../models";
import { Kit } from "../models/kit";
import { paint, wood } from "../models/mats";
import { LATE_GLSL, LATE_LAYER, LATE_UNIFORMS } from "../post/pipeline";
import { PuffCloud, type Puff } from "../sets/winterHill";
import { Drops, pushLook, sceneLook, STORY_STREET, streetLayout, WET_GLSL, WET_U, type SceneLook, type StreetLayout } from "../sets/wetStreet";
import type { Pane } from "../sets/townStreet";
import { vfx } from "./index";

type V2 = [number, number];
type V3 = [number, number, number];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const G = 35; // gravity, studs/s^2 (9.8 m/s^2 with a stud of 0.28 m)

/** a value from keys at frame f: eased between keys, or linear */
const keyed = (keys: { f: number; v: number }[], f: number, def: number, linear = false) => {
  if (!keys.length) return def;
  if (f <= keys[0].f) return keys[0].v;
  for (let i = 1; i < keys.length; i++) if (f < keys[i].f) {
    const a = keys[i - 1], b = keys[i];
    let u = (f - a.f) / (b.f - a.f);
    if (!linear) u = u * u * (3 - 2 * u);
    return a.v + (b.v - a.v) * u;
  }
  return keys[keys.length - 1].v;
};
const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
/** the root of the scene an object is in (itself if it is not in one yet) */
const rootOf = (o: THREE.Object3D) => { let r = o; while (r.parent) r = r.parent; return r; };
const plCloud = (pc: PuffCloud) => (pc as unknown as { mat: THREE.ShaderMaterial }).mat.uniforms;
/** 0 by day .. 1 at night, from the look's horizon */
const nightOf = (look: SceneLook) => 1 - smooth(0.03, 0.15, lum(look.hor));

// ================================================================ the water surface (GLSL and its JS twin)
const WAVE_A = [1, 0.3, 0.25], WAVE_PH = [0, 1.3, 4.1], WAVE_SUM = 1.55;
type Waves = { d: V2; k: number; w: number }[];
const waveTrains = (dir: V2, len: number): Waves => {
  const l = Math.hypot(dir[0], dir[1]) || 1, d0: V2 = [dir[0] / l, dir[1] / l];
  const rot = (a: number): V2 => [d0[0] * Math.cos(a) - d0[1] * Math.sin(a), d0[0] * Math.sin(a) + d0[1] * Math.cos(a)];
  return [{ d: d0, k: (2 * Math.PI) / len }, { d: rot(0.6), k: (2 * Math.PI) / (len * 0.68) }, { d: rot(-0.55), k: (2 * Math.PI) / (len * 0.77) }]
    .map((w) => ({ ...w, w: Math.sqrt(G * w.k) }));
};
const wave1 = (ph: number) => { const q = 0.5 + 0.5 * Math.sin(ph); return 2 * q * q - 0.75; };
const phaseOf = (W: Waves, i: number, x: number, z: number, t: number) => W[i].k * (W[i].d[0] * x + W[i].d[1] * z) - W[i].w * t + WAVE_PH[i];
/** the waves' shape at (x, z), -0.75..1.25 (before the amplitude and the shelter) */
const waveSum = (W: Waves, x: number, z: number, t: number) => {
  let s = 0;
  for (let i = 0; i < 3; i++) s += WAVE_A[i] * wave1(phaseOf(W, i, x, z, t));
  return s / WAVE_SUM;
};
/** the last few times (s, newest first, <= t) a crest of train i passed (x, z) */
const crestTimes = (W: Waves, i: number, x: number, z: number, t: number, n = 2) => {
  const base = W[i].k * (W[i].d[0] * x + W[i].d[1] * z) + WAVE_PH[i] - Math.PI / 2, m = Math.ceil((base - W[i].w * t) / (2 * Math.PI));
  return Array.from({ length: n }, (_, j) => (base - 2 * Math.PI * (m + j)) / W[i].w);
};
const shelter = (x: number) => Math.max(0.15, 1 - smooth(9, 13, Math.abs(x)));
const frontLine = (x: number, t: number, zf: number) => zf - 3 * (x / 10) ** 2 + 1.3 * Math.sin(x * 0.31 + t * 1.7) + 0.8 * Math.sin(x * 0.73 - t * 2.3) + 0.9 * Math.sin(x * 0.53 + t * 1.1 + 2.0);

const SURF_GLSL = /* glsl */ `
  uniform float uLevel, uFrontZ, uFrontOn, uAhead, uFrontH, uWaveAmp, uFT;
  uniform vec4 uWv0, uWv1, uWv2; uniform vec3 uWvD;
  uniform vec4 uSpl[6];
  uniform vec4 uStm[4]; uniform float uStmR[4];
  float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), f.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  // the front's surges: 2-3 places where the lip stands 20-40% higher, travelling across the street
  float fSurge(float x, float t) {
    return 1.0 + 0.4 * (exp(-pow((x - 8.0 * sin(t * 0.45)) / 3.0, 2.0)) + exp(-pow((x - 8.0 * sin(t * 0.38 + 2.1)) / 2.6, 2.0)) + 0.7 * exp(-pow((x - 8.0 * sin(t * 0.52 + 4.2)) / 2.8, 2.0)));
  }
  // how far the thin sheet races out ahead of the front (s of its edge: -3.5 .. -7 studs)
  float fSheetEdge(float x, float t) { return -3.5 - 3.5 * fNoise(vec2(x * 0.18 + 2.0, t * 0.6)); }
  float fWave(float ph) { float q = 0.5 + 0.5 * sin(ph); return 2.0 * q * q - 0.75; }
  // whitecap foam by the phase: on the crest and spilling down its face, then trailing behind it
  float fCrest(float ph) { float u = mod(ph - 1.5708 + 3.14159, 6.28318) - 3.14159;
    return exp(-pow((u - 0.2) / 0.42, 2.0)) + 0.45 * smoothstep(-2.4, -0.3, u) * (1.0 - smoothstep(-0.3, 0.2, u)); }
  // the surface point above (p.x, p.y = z): x, y, z (the waves move the water sideways too, sharpening their crests)
  vec3 floodP(vec2 p, out float s, out float wv, out float cr) {
    float h = uLevel; vec2 D = vec2(0.0); s = 100.0; wv = 0.0; cr = 0.0;
    if (uFrontOn > 0.5) {
      float zf = uFrontZ - 3.0 * (p.x / 10.0) * (p.x / 10.0) + 1.3 * sin(p.x * 0.31 + uFT * 1.7) + 0.8 * sin(p.x * 0.73 - uFT * 2.3) + 0.9 * sin(p.x * 0.53 + uFT * 1.1 + 2.0);
      s = zf - p.y;
      // a steep nose of water with a rolling lip standing proud of the water behind, churning lumps behind that, and a
      // thin frothy sheet running out ahead over the setts
      float k = smoothstep(-0.9, 1.6, s), body = exp(-max(s, 0.0) / 7.0) * smoothstep(0.5, 2.0, s);
      float churn = fNoise(vec2(p.x * 0.5 + uFT * 1.2, s * 0.6 + uFT * 4.0)) - 0.5;
      float roll = sin(s * 2.2 + uFT * 9.0 + 3.0 * fNoise(vec2(p.x * 0.25, uFT * 1.2))) * smoothstep(0.6, 1.6, s) * exp(-max(s - 1.0, 0.0) / 2.5);
      float sg = fSurge(p.x, uFT);
      float lip = exp(-pow((s - 1.3) / 1.2, 2.0)) * (0.75 + 0.5 * fNoise(vec2(p.x * 0.35 + 3.0, uFT * 2.0))) * sg;
      float lump = (fNoise(vec2(p.x * 0.9 + 5.0, s * 0.9 + uFT * 5.0)) - 0.5) * 0.7 + (fNoise(vec2(p.x * 2.1, s * 2.0 + uFT * 7.0)) - 0.5) * 0.3;
      h = mix(uAhead, uLevel, k) + uFrontH * lip + churn * 0.7 * body + roll * 0.22 * uFrontH
        + uFrontH * lump * smoothstep(0.2, 1.0, s) * exp(-max(s - 1.5, 0.0) / 3.0);
      // the lip rolls forward: the top of the nose is carried ahead of its foot (a rounded, curling leading edge)
      D.y += 0.6 * uFrontH * sg * exp(-pow((s - 1.1) / 0.7, 2.0)) * (0.8 + 0.4 * fNoise(vec2(p.x * 0.6, uFT * 3.0)));
      // the thin sheet racing out ahead over the setts
      float se = fSheetEdge(p.x, uFT);
      h = max(h, mix(uAhead, 0.06, smoothstep(se - 0.25, se + 0.25, s)) + 0.025 * fNoise(p * 0.9 + uFT * 2.0));
    }
    if (uWaveAmp > 0.0) {
      float sh = max(0.15, 1.0 - smoothstep(9.0, 13.0, abs(p.x)));
      float p0 = uWv0.z * dot(uWv0.xy, p) - uWv0.w * uFT, p1 = uWv1.z * dot(uWv1.xy, p) - uWv1.w * uFT + 1.3, p2 = uWv2.z * dot(uWv2.xy, p) - uWv2.w * uFT + 4.1;
      wv = (fWave(p0) + ${WAVE_A[1]} * fWave(p1) + ${WAVE_A[2]} * fWave(p2)) / ${WAVE_SUM.toFixed(2)};
      h += uWaveAmp * sh * wv;
      D = (uWv0.xy * uWvD.x * cos(p0) + uWv1.xy * uWvD.y * cos(p1) + uWv2.xy * uWvD.z * cos(p2)) * sh;
      cr = max(fCrest(p0), max(0.75 * fCrest(p1), 0.7 * fCrest(p2))) * smoothstep(0.1, 0.6, wv) * smoothstep(0.35, 1.2, uWaveAmp * sh);
    }
    for (int i = 0; i < 6; i++) {
      vec4 sp = uSpl[i]; float age = uFT - sp.z;
      if (sp.w <= 0.0 || age < 0.0 || age > 10.0) continue;
      float r = length(p - sp.xy), R = age * (3.0 + 0.8 * sp.w), w = 0.7 + 0.35 * age;
      h += sp.w * 0.14 * exp(-pow((r - R) / w, 2.0)) * cos((r - R) * 1.4) * exp(-0.5 * age) * smoothstep(0.0, 0.15, age);
      h -= sp.w * 0.25 * exp(-r * r / (sp.w * sp.w * 0.3)) * exp(-age * 2.5) * smoothstep(0.0, 0.1, age);
    }
    for (int i = 0; i < 4; i++) {
      if (uStmR[i] <= 0.0) continue;
      vec4 sm = uStm[i];
      float on = smoothstep(sm.z, sm.z + 0.4, uFT) * (1.0 - smoothstep(sm.w, sm.w + 2.0, uFT));
      float r = length(p - sm.xy);
      h += on * 0.2 * (fNoise(p * 1.4 + vec2(uFT * 4.0, -uFT * 3.0)) - 0.5) * (1.0 - smoothstep(0.2 * uStmR[i], 0.7 * uStmR[i], r));
    }
    return vec3(p.x + D.x, h, p.y + D.y);
  }
`;
const FLOOD_FRAG_DECL = /* glsl */ `
  uniform float uFlow, uRainK, uStreaks, uGloss, uReflK, uNight;
  uniform vec3 uCol1, uCol2, uFoamCol;
  uniform sampler2D uDF; uniform vec4 uDFBox;
  varying vec3 vFW; varying float vFS; varying float vFWave; varying float vFCrest; varying float vFDepth; varying float vFNy;
  // patterns carried by the flow: two copies drifting with the water, each living one cycle, cross-faded so that the
  // pattern drifts AND keeps changing (never a texture sliding by)
  // foam: clumps and flecks, gathered into ragged lines along the flow, broken and of every size
  float fStreakPat(vec2 q) {
    vec2 w = vec2(wNoise(q * 0.05 + 3.1), wNoise(q * 0.05 + 7.7)) - 0.5;
    vec2 r = q + w * 12.0;
    float n = wNoise(vec2(r.x * 0.32, r.y * 0.06));
    float band = smoothstep(0.55, 0.92, 1.0 - abs(2.0 * n - 1.0)) * smoothstep(0.25, 0.65, wNoise(r * vec2(0.12, 0.035) + 9.0));
    float clump = wNoise(vec2(r.x * 1.1, r.y * 0.45) + 2.0) * 0.6 + wNoise(vec2(r.x * 2.6, r.y * 1.3) + 5.0) * 0.4;
    float lines = band * smoothstep(0.42, 0.72, clump);
    float flecks = smoothstep(0.8, 0.92, wNoise(vec2(r.x * 0.9, r.y * 0.4) + 13.0)) * smoothstep(0.4, 0.8, wNoise(r * 0.08 + 4.0)) * 0.7;
    return max(lines, flecks);
  }
  float fStreaks(vec2 q, float t) {
    float C = 6.0, c0 = t / C, p0 = fract(c0), p1 = fract(c0 + 0.5), w0 = 1.0 - abs(2.0 * p0 - 1.0), w1 = 1.0 - w0;
    vec2 o0 = vec2(0.0, uFlow * C * p0) + (wHash2(vec2(floor(c0), 3.0)) - 0.5) * 90.0;
    vec2 o1 = vec2(0.0, uFlow * C * p1) + (wHash2(vec2(floor(c0 + 0.5), 5.0)) - 0.5) * 90.0;
    float a = fStreakPat(q - o0), b = fStreakPat(q - o1);
    return clamp(0.12 + (w0 * (a - 0.12) + w1 * (b - 0.12)) / sqrt(w0 * w0 + w1 * w1), 0.0, 1.0);
  }
  float fMud(vec2 q, float t) {
    float C = 9.0, c0 = t / C, p0 = fract(c0), p1 = fract(c0 + 0.5), w0 = 1.0 - abs(2.0 * p0 - 1.0), w1 = 1.0 - w0;
    vec2 o0 = vec2(0.0, uFlow * C * p0) + wHash2(vec2(floor(c0), 7.0)) * 70.0, o1 = vec2(0.0, uFlow * C * p1) + wHash2(vec2(floor(c0 + 0.5), 9.0)) * 70.0;
    float a = wFbm((q - o0) * vec2(0.05, 0.03)), b = wFbm((q - o1) * vec2(0.05, 0.03));
    return 0.5 + (w0 * (a - 0.5) + w1 * (b - 0.5)) / sqrt(w0 * w0 + w1 * w1);
  }
  // small wind ripples: crests mostly across the street (so lights reflect in long streaks down it)
  float fRip(vec2 q) { return 0.65 * wNoise(q * vec2(0.45, 1.7)) + 0.35 * wNoise(q * vec2(1.3, 1.1) + 7.0); }
  vec2 fRipG(vec2 q) { float e = 0.07, n = fRip(q); return vec2(fRip(q + vec2(e, 0.0)) - n, fRip(q + vec2(0.0, e)) - n) / e; }
  vec2 fChop(vec2 q, float t) {
    float C = 3.0, c0 = t / C, p0 = fract(c0), p1 = fract(c0 + 0.5), w0 = 1.0 - abs(2.0 * p0 - 1.0), w1 = 1.0 - w0;
    vec2 o0 = vec2(0.0, (uFlow + 1.2) * C * p0) + wHash2(vec2(floor(c0), 11.0)) * 50.0, o1 = vec2(0.0, (uFlow + 1.2) * C * p1) + wHash2(vec2(floor(c0 + 0.5), 13.0)) * 50.0;
    return (w0 * fRipG(q - o0) + w1 * fRipG(q - o1)) / sqrt(w0 * w0 + w1 * w1);
  }
  // rain on the water: each cell takes a drop every so often (at its own rate); its ring runs out as a little packet of
  // ripples and fades in half a second
  vec2 fRings(vec2 p, float t, float cell) {
    vec2 q = p / cell, i = floor(q), g = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(float(x), float(y));
      float rate = 1.6 + 1.6 * wHash(c * 2.17 + 5.3), tt = t * rate + wHash(c * 1.37 + 3.1) * 9.0, k = floor(tt), a = fract(tt) / rate;
      if (a > 0.45) continue;
      vec2 d = (q - (c + 0.25 + 0.5 * wHash2(c + k * 7.31))) * cell;
      float r = length(d), R = 0.04 + 0.75 * a, w = 0.03 + 0.07 * a, x0 = (r - R) / w;
      float A = (1.0 - a / 0.45) * (1.0 - a / 0.45) / (1.0 + 6.0 * R) * (0.5 + 0.5 * wHash(c + k * 3.7));
      float dh = (-2.0 * x0 * cos(2.6 * x0) - 2.6 * sin(2.6 * x0)) * exp(-x0 * x0) / w;
      g += d / max(r, 1e-3) * dh * A * 0.022;
    }
    return g;
  }
`;
const FLOOD_COLOR = /* glsl */ `#include <color_fragment>
  vec2 q = vFW.xz;
  float dcam = length(cameraPosition - vFW), fFoam, fFront = 0.0, fFaceK = 0.0;
  // patterns laid out over the surface (x, z) only where it is flattish: on a steep face they would stretch into stripes
  float fFlat = smoothstep(0.3, 0.75, vFNy);
  {
    vec3 wcol = mix(uCol1, uCol2, smoothstep(0.3, 0.72, fMud(q, uFT))) * mix(1.0, 0.5, uNight);
    // between the waves the troughs are darker; the thin water of a crest lets the light through, lighter and greener
    float wk = smoothstep(0.2, 1.2, uWaveAmp);
    wcol *= mix(1.0, mix(0.55, 1.0, smoothstep(-0.7, 0.6, vFWave)), wk);
    wcol = mix(wcol, uCol2 * vec3(1.2, 1.5, 1.05) * mix(1.0, 0.5, uNight), wk * 0.6 * smoothstep(0.55, 1.15, vFWave));
    // drifting streaks of scum: thickest where they collect along walls and round obstacles, thinner in open water
    float sFoam = fStreaks(q, uFT) * uStreaks * fFlat, fNear = 0.0;
    float foam = 0.0;
    // whitecaps: a ragged line along the crest, trailing broken foam behind
    float wc = vFCrest * smoothstep(0.35, 0.8, wNoise(q * vec2(0.7, 1.4) + vec2(uFT * 0.6, 0.0)) * 0.5 + wNoise(q * 2.7 - uFT * 0.9) * 0.3 + vFCrest * 0.35);
    foam = max(foam, wc * (0.6 + 0.4 * fStreakPat(q * 1.7)));
    // collars round walls, posts and obstacles (R) and doorsteps (G); wakes downstream of posts and corners (B)
    vec2 duv = (q - uDFBox.xy) / (uDFBox.zw - uDFBox.xy);
    if (duv.x > 0.0 && duv.x < 1.0 && duv.y > 0.0 && duv.y < 1.0) {
      vec3 dd = texture2D(uDF, duv).rgb;
      float dr = dd.r * 6.0, dg = dd.g * 6.0;
      fNear = 1.0 - smoothstep(1.5, 5.5, dr);
      float wob = wNoise(q * 1.3 + vec2(uFT * 0.9, -uFT * 0.6));
      float cw = 0.25 + 0.6 * wob + 0.7 * min(uWaveAmp, 2.0) * (0.6 + 0.4 * vFWave);
      float collar = 1.0 - smoothstep(0.0, cw, dr);
      collar = max(collar, 0.6 * (1.0 - smoothstep(cw, cw + 1.2, dr)) * smoothstep(0.55, 0.8, fStreakPat(q * 2.5 - vec2(0.0, uFT * uFlow * 2.5))));
      if (uLevel < 1.3) collar = max(collar, (1.0 - smoothstep(0.0, cw * 0.7, dg)) * (1.0 - smoothstep(0.9, 1.3, uLevel)));
      float wake = dd.b * uStreaks * smoothstep(0.45, 0.75, fStreakPat(q * vec2(3.0, 1.2) - vec2(0.0, uFT * uFlow)));
      foam = max(foam, max(collar * (0.55 + 0.45 * wNoise(q * 4.0 - uFT * 1.3)), wake) * fFlat);
    }
    foam = max(foam, sFoam * (0.45 + 0.55 * fNear));
    // the front: a churning band of dirty foam boils behind the breaking lip, and foam left trailing after it
    if (uFrontOn > 0.5) {
      float fs = vFS;
      // the face: glossy murky water with horizontal bands of froth sliding down it; the toe: a churn of cream foam where it
      // hits the street; the lip: patches of foam rolling forward and over; behind it, boils welling up between lumps of
      // brown water, thinning out over 10 studs
      float face = smoothstep(-0.9, -0.3, fs) * (1.0 - smoothstep(0.7, 1.2, fs));
      float toe = smoothstep(-1.4, -0.9, fs) * (1.0 - smoothstep(-0.2, 0.3, fs)) * 1.3 * smoothstep(0.3, 0.55, wNoise(vec2(q.x * 1.5, fs * 2.0 + uFT * 6.0)) * 0.7 + wNoise(q * 3.5 - uFT * 3.0) * 0.3);
      fFaceK = face;
      float lipN = wNoise(vec2(q.x * 1.6, fs * 2.0 + uFT * 7.0)) * 0.6 + wNoise(vec2(q.x * 4.0, fs * 4.0 + uFT * 10.0) + 2.0) * 0.4;
      // a ragged crest line along the top, rolling over
      float lipF = min(1.0, 1.5 * exp(-pow((fs - 1.4 + 0.25 * lipN) / 0.3, 2.0)) * smoothstep(0.25, 0.5, lipN));
      float boilN = wNoise(vec2(q.x * 0.55, fs * 0.65 + uFT * 2.4)) * 0.55 + wNoise(vec2(q.x * 1.7, fs * 1.6 + uFT * 4.4) + 3.0) * 0.3 + wNoise(q * 4.0 + uFT * 3.0) * 0.15;
      float boils = smoothstep(1.8, 2.6, fs) * (1.0 - smoothstep(4.0, 12.0, fs)) * smoothstep(0.52, 0.7, boilN) * fFlat;
      fFront = max(max(lipF, toe), boils);
      float trail = (1.0 - smoothstep(6.0, 45.0, fs)) * smoothstep(3.0, 8.0, fs) * fStreakPat(q * 1.3) * fFlat;
      // the thin sheet racing out ahead: clear dark water with a bright foam line at its edge
      float se = fSheetEdge(q.x, uFT);
      float sheet = exp(-pow((fs - se - 0.15) / 0.3, 2.0)) * (0.7 + 0.3 * wNoise(q * 3.0 + uFT * 3.0)) + (1.0 - smoothstep(se, se + 1.0, fs)) * 0.0;
      foam = max(foam, max(max(fFront, trail * 0.7), sheet * 0.85));
    }
    // a thin film running over the ground at the edges
    if (uFrontOn < 0.5) foam = max(foam, (1.0 - smoothstep(0.02, 0.2, vFDepth)) * 0.5 * smoothstep(0.35, 0.65, wNoise(q * 2.0 - uFT)));
    // splashes: a ring of foam running out, then bubbly foam over the spot
    for (int i = 0; i < 6; i++) {
      vec4 sp = uSpl[i]; float age = uFT - sp.z;
      if (sp.w <= 0.0 || age < 0.0 || age > 12.0) continue;
      float r = length(q - sp.xy), R = age * (3.0 + 0.8 * sp.w);
      foam = max(foam, exp(-pow((r - R) / (0.5 + 0.3 * age), 2.0)) * exp(-age * 0.45) * (0.4 + 0.6 * wNoise(q * 2.0)) * smoothstep(0.0, 0.2, age));
      foam = max(foam, (1.0 - smoothstep(0.25 * sp.w, 0.9 * sp.w, r)) * exp(-age * 0.2) * smoothstep(0.35, 0.7, wNoise(q * 1.8 + uFT * 1.5)) * smoothstep(0.1, 0.5, age));
    }
    // the water boils under the fire dragon's breath
    for (int i = 0; i < 4; i++) {
      if (uStmR[i] <= 0.0) continue;
      vec4 sm = uStm[i];
      float on = smoothstep(sm.z, sm.z + 0.5, uFT) * (1.0 - smoothstep(sm.w, sm.w + 3.0, uFT));
      float r = length(q - sm.xy);
      foam = max(foam, on * (1.0 - smoothstep(0.2 * uStmR[i], 0.7 * uStmR[i], r)) * smoothstep(0.3, 0.6, wNoise(q * 2.2 + uFT * 3.0) * 0.7 + wNoise(q * 6.0 - uFT * 5.0) * 0.3));
    }
    // foam is bubbly and soft-edged, never a flat paint
    // (on steep faces the lace is laid out in x, y instead of x, z)
    vec2 qL = mix(vec2(q.x, vFW.y * 1.3 + uFT * 1.5), q, fFlat);
    float bub = wNoise(qL * 4.5 + vec2(0.0, uFT * 1.3)) * 0.6 + wNoise(qL * 11.0 - vec2(uFT * 2.0, 0.0)) * 0.4;
    // lace: a web of bubbles, so a patch of foam is dense in its middle and breaks into lace and flecks at its edges
    float l1 = 1.0 - abs(2.0 * wNoise(qL * 3.2 + vec2(uFT * 0.4, 0.0)) - 1.0), l2 = 1.0 - abs(2.0 * wNoise(qL * 7.5 - vec2(0.0, uFT * 0.7) + 3.0) - 1.0);
    float lace = max(smoothstep(0.62, 0.9, l1), 0.8 * smoothstep(0.66, 0.92, l2)) * (0.7 + 0.3 * bub);
    fFoam = clamp(foam * mix(lace, 0.85 + 0.3 * bub, smoothstep(0.45, 0.95, foam)) * 1.15, 0.0, 1.0);
    fFoam *= mix(1.0, 0.7, uNight);
    vec3 fc = mix(uFoamCol, uFoamCol * 0.55 + uCol2 * 0.8, 0.35 * (1.0 - bub));
    diffuseColor.rgb = mix(wcol, fc, fFoam);
  }
`;
const FLOOD_NORMAL = /* glsl */ `#include <normal_fragment_maps>
  vec3 fNW = inverseTransformDirection(normal, viewMatrix);
  {
    float near = smoothstep(120.0, 15.0, dcam);
    float gust = 0.55 + 0.9 * wNoise(q * 0.035 + vec2(uFT * 0.25, -uFT * 0.4));
    vec2 g = fChop(q, uFT) * (0.05 + 0.07 * near) * gust * (1.0 + 0.5 * smoothstep(0.3, 1.5, uWaveAmp));
    // wind streaks down the faces of the waves
    if (uWaveAmp > 0.2) {
      vec2 dw = uWv0.xy, qa = vec2(dot(q, dw), dot(q, vec2(-dw.y, dw.x)));
      float e = 0.08, n0 = wNoise(qa * vec2(0.12, 1.6) + vec2(uFT * 0.8, 0.0)), na = wNoise((qa + vec2(e, 0.0)) * vec2(0.12, 1.6) + vec2(uFT * 0.8, 0.0)), nb = wNoise((qa + vec2(0.0, e)) * vec2(0.12, 1.6) + vec2(uFT * 0.8, 0.0));
      vec2 ga = vec2(na - n0, nb - n0) / e;
      g += (dw * ga.x + vec2(-dw.y, dw.x) * ga.y) * 0.06 * smoothstep(0.2, 1.5, uWaveAmp) * near;
    }
    g += (fRings(q, uFT, 0.42) + fRings(q + 13.1, uFT + 3.7, 0.6)) * uRainK * smoothstep(28.0, 4.0, dcam);
    // the churning front
    g += (vec2(wNoise(q * 1.3 + vec2(0.0, uFT * 3.0)), wNoise(q.yx * 1.3 - uFT * 2.5)) - 0.5) * 0.6 * fFront;
    g *= (1.0 - 0.75 * fFoam) * fFlat;
    // on a steep face: streaks of water pouring down it (and forward with the front), slid down every frame
    vec2 qf = vec2(q.x * 1.5, (vFW.y + uFT * 3.2) * 0.55);
    vec2 gf = (vec2(wNoise(qf), wNoise(qf + 5.3)) - 0.5) * 0.5 * (1.0 - fFlat) * (1.0 - 0.6 * fFoam);
    fNW = normalize(fNW + vec3(-g.x + gf.x, gf.y, -g.y));
    normal = normalize((viewMatrix * vec4(fNW, 0.0)).xyz);
  }
`;
const FLOOD_REFL = /* glsl */ `
  {
    vec3 V = normalize(cameraPosition - vFW);
    vec3 R = reflect(-V, fNW); R.y = max(R.y, 0.015); R = normalize(R);
    float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(fNW, V), 0.0, 1.0), 5.0);
    F = clamp(F * uReflK, 0.0, 1.0) * uGloss;
    // the face of the front is a curved, glossy sheet: it catches the sky
    F = mix(F, max(F, 0.32), fFaceK);
    vec3 rc = wStreetRefl(vFW, R, 0.5 + dcam * 0.012 + uRainK * 0.4);
    // foam scatters what it reflects (warm light from lit windows on it), the water mirrors it
    vec3 soft = wStreetRefl(vFW, normalize(vec3(R.x, max(R.y, 0.25), R.z)), 6.0);
    outgoingLight = mix(outgoingLight * (1.0 - F) + rc * F, outgoingLight + diffuseColor.rgb * soft * 0.25, fFoam);
  }
  #include <opaque_fragment>`;

/** the water grid: dense across the street, coarser behind the houses, coarse far away */
const gridCache = new Map<number, THREE.BufferGeometry>();
const waterGrid = (E: number) => {
  const hit = gridCache.get(E);
  if (hit) return hit;
  const span = (parts: [number, number][]) => {
    const out: number[] = [];
    for (let i = 0; i + 1 < parts.length; i++) {
      const [a, st] = parts[i], b = parts[i + 1][0], n = Math.max(1, Math.round((b - a) / st));
      for (let k = 0; k <= n; k++) { const v = a + ((b - a) * k) / n; if (!out.length || v > out[out.length - 1] + 1e-6) out.push(v); }
    }
    return out;
  };
  const xs = span([[-E, 40], [-70, 1.5], [-14, 0.45], [14, 1.5], [70, 40], [E, 0]]), zs = span([[-E, 40], [-240, 0.36], [80, 4], [160, 40], [E, 0]]);
  const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3), nrm = new Float32Array(nx * nz * 3), idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; pos.set([xs[i], 0, zs[j]], k * 3); nrm.set([0, 1, 0], k * 3); }
  let n = 0;
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i, b = a + nx; idx.set([a, b, a + 1, a + 1, b, b + 1], n); n += 6; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  gridCache.set(E, g);
  return g;
};

/** R: distance (0..6 studs as 0..1) to the nearest wall, post or obstacle; G: to the nearest doorstep; B: the wake of foam
 *  trailing downstream (+z) of posts, obstacles and the corners of the houses */
const DF_RES = 0.25;
const dfCache = new Map<string, { tex: THREE.DataTexture; box: THREE.Vector4 }>();
const distanceField = (L: StreetLayout, obstacles: { pos: V2; size: V2; yaw?: number }[]) => {
  const key = JSON.stringify([L.zStart, L.zEnd, L.houses.map((h) => [h.sx, h.z0, h.z1, h.door]), obstacles]);
  const hit = dfCache.get(key);
  if (hit) return hit;
  const x0 = -66, x1 = 66, z0 = L.zEnd - 24, z1 = L.zStart + 24, nx = Math.ceil((x1 - x0) / DF_RES), nz = Math.ceil((z1 - z0) / DF_RES);
  const tall = new Float32Array(nx * nz).fill(1e6), low = new Float32Array(nx * nz).fill(1e6), post = new Uint8Array(nx * nz);
  const rect = (A: Float32Array, xa: number, xb: number, za: number, zb: number, isPost = false) => {
    const lo = [Math.min(xa, xb), Math.min(za, zb)], hi = [Math.max(xa, xb), Math.max(za, zb)];
    const i0 = Math.max(0, Math.floor((lo[0] - x0) / DF_RES)), i1 = Math.min(nx - 1, Math.ceil((hi[0] - x0) / DF_RES));
    const j0 = Math.max(0, Math.floor((lo[1] - z0) / DF_RES)), j1 = Math.min(nz - 1, Math.ceil((hi[1] - z0) / DF_RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * DF_RES, z = z0 + (j + 0.5) * DF_RES;
      if (x >= lo[0] && x <= hi[0] && z >= lo[1] && z <= hi[1]) { A[j * nx + i] = 0; if (isPost) post[j * nx + i] = 1; }
    }
  };
  for (const q of L.houses) {
    rect(tall, q.sx * q.x, q.sx * (q.x + q.D), q.z1, q.z0);
    rect(low, q.sx * q.x, q.sx * (q.x - 1.15), q.door - 1.7, q.door + 1.7);
    // the corners of a row shed wakes
    rect(tall, q.sx * q.x, q.sx * (q.x + 1.5), q.z0 - 0.6, q.z0, true);
  }
  for (const b of L.back) rect(tall, b.sx * b.x, b.sx * (b.x + b.D), b.z1, b.z0);
  for (const [lx, lz] of L.lamps) rect(tall, lx - 0.25, lx + 0.25, lz - 0.25, lz + 0.25, true);
  for (const o of obstacles) {
    const c = Math.cos(((o.yaw ?? 0) * Math.PI) / 180), s = Math.sin(((o.yaw ?? 0) * Math.PI) / 180), [w, d] = o.size, R = Math.hypot(w, d) / 2;
    const i0 = Math.max(0, Math.floor((o.pos[0] - R - x0) / DF_RES)), i1 = Math.min(nx - 1, Math.ceil((o.pos[0] + R - x0) / DF_RES));
    const j0 = Math.max(0, Math.floor((o.pos[1] - R - z0) / DF_RES)), j1 = Math.min(nz - 1, Math.ceil((o.pos[1] + R - z0) / DF_RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = x0 + (i + 0.5) * DF_RES - o.pos[0], dz = z0 + (j + 0.5) * DF_RES - o.pos[1];
      // the obstacle's long side along its own x (yaw turns it about +y, as for an actor or a model)
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) { tall[j * nx + i] = 0; post[j * nx + i] = 1; }
    }
  }
  const chamfer = (A: Float32Array) => {
    const a = DF_RES, b = DF_RES * Math.SQRT2;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let v = A[j * nx + i];
      if (i > 0) v = Math.min(v, A[j * nx + i - 1] + a);
      if (j > 0) { v = Math.min(v, A[(j - 1) * nx + i] + a); if (i > 0) v = Math.min(v, A[(j - 1) * nx + i - 1] + b); if (i < nx - 1) v = Math.min(v, A[(j - 1) * nx + i + 1] + b); }
      A[j * nx + i] = v;
    }
    for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
      let v = A[j * nx + i];
      if (i < nx - 1) v = Math.min(v, A[j * nx + i + 1] + a);
      if (j < nz - 1) { v = Math.min(v, A[(j + 1) * nx + i] + a); if (i < nx - 1) v = Math.min(v, A[(j + 1) * nx + i + 1] + b); if (i > 0) v = Math.min(v, A[(j + 1) * nx + i - 1] + b); }
      A[j * nx + i] = v;
    }
  };
  chamfer(tall); chamfer(low);
  // wakes: carried downstream, fading over ~14 studs and spreading a little
  const wake = new Float32Array(nx * nz), decay = Math.exp(-DF_RES / 14);
  for (let i = 0; i < nx; i++) { let w = 0; for (let j = 0; j < nz; j++) { w = Math.max(w * decay, post[j * nx + i]); wake[j * nx + i] = tall[j * nx + i] > 0 ? w : 0; } }
  const wk = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const ii = Math.min(nx - 1, Math.max(0, i + k)); s += wake[j * nx + ii]; n++; } wk[j * nx + i] = s / n; }
  const data = new Uint8Array(nx * nz * 4);
  for (let k = 0; k < nx * nz; k++) {
    data[k * 4] = Math.min(255, Math.round((tall[k] / 6) * 255)); data[k * 4 + 1] = Math.min(255, Math.round((low[k] / 6) * 255));
    data[k * 4 + 2] = Math.min(255, Math.round(Math.min(1, wk[k] * 1.6) * 255)); data[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat);
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  const out = { tex: t, box: new THREE.Vector4(x0, z0, x0 + nx * DF_RES, z0 + nz * DF_RES) };
  dfCache.set(key, out);
  return out;
};

// ================================================================ debris
const ballModel = (seed: number) => {
  const k = new Kit(), cols = ["#d8322c", "#f2efe6", "#2f6cc8", "#f2c230", "#f2efe6", "#3a9a4a"], o = Math.floor(hash01(seed, 3) * 6);
  for (let i = 0; i < 6; i++) k.add(new THREE.SphereGeometry(0.45, 6, 14, (i * Math.PI) / 3, Math.PI / 3), paint(cols[(i + o) % 6], 0.45));
  k.sphere(0.07, paint("#f2efe6", 0.5), { pos: [0, 0.45, 0] }, 8, 6); k.sphere(0.07, paint("#f2efe6", 0.5), { pos: [0, -0.45, 0] }, 8, 6);
  return k.build("ball");
};
const plankModel = (seed: number) => {
  const k = new Kit(), L = 2.6 + hash01(seed, 5) * 1.2, W = wood("#8a6a48", { scale: 3, rough: 0.85, seed: 5 });
  k.box([L, 0.14, 0.5], W, { pos: [0, 0, 0] }, 0.03);
  if (hash01(seed, 6) < 0.5) { k.box([L * 0.8, 0.14, 0.45], wood("#7a5a3a", { scale: 3, rough: 0.85, seed: 6 }), { pos: [0.1, 0, 0.5] }, 0.03); k.box([0.4, 0.1, 1.0], W, { pos: [L * 0.25, 0.12, 0.25] }, 0.02); }
  return k.build("plank");
};
type Floater = { holder: THREE.Group; x: number; z: number; sp: number; ph: number; u: number; yaw: number; spin: number; kind: string; draft: number };
const floater = (kind: string, seed: number): { g: THREE.Group; draft: number } => {
  const holder = new THREE.Group(), inner = new THREE.Group();
  holder.add(inner);
  let m: THREE.Object3D, draft = 0.3;
  if (kind === "barrel") { m = models.get("barrel")({}, seed).object; inner.rotation.z = Math.PI / 2; inner.position.set(0.74, -0.15, 0); draft = 0.4; }
  else if (kind === "crate") { const s = 1.0 + hash01(seed, 2) * 0.3; m = models.get("crate")({ size: s }, seed).object; inner.position.y = -0.5 * s; draft = 0.45 * s; }
  else if (kind === "chair") { m = models.get("chair")({}, seed).object; inner.rotation.x = -Math.PI / 2; inner.position.set(0, -0.2, 1.8); draft = 0.25; }
  else if (kind === "ball") { m = ballModel(seed); inner.position.y = 0.2; draft = 0.15; }
  else { m = plankModel(seed); inner.position.y = 0.0; draft = 0.1; }
  inner.add(m);
  holder.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  return { g: holder, draft };
};

// ================================================================ the crown of a splash: a sheet of water rising in a ring and
// breaking at its rim into fingers that shed drops
let CROWN_TEX: THREE.DataTexture | null = null;
const crownTex = () => {
  if (CROWN_TEX) return CROWN_TEX;
  const W = 256, H = 128, d = new Uint8Array(W * H * 4), r = rng(77), NF = 34;
  const fh = Array.from({ length: NF }, () => r()), fo = Array.from({ length: NF }, () => r() - 0.5);
  const vn = (x: number, y: number, s: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, h = (a: number, b: number) => hash01((((a % 64) + 64) % 64) * 131 + b * 17, s);
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return (h(i, j) * (1 - su) + h(i + 1, j) * su) * (1 - sv) + (h(i, j + 1) * (1 - su) + h(i + 1, j + 1) * su) * sv; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H;
    let top = 0.55;
    for (let k = 0; k < NF; k++) { let du = Math.abs(u - (k + 0.5 + 0.5 * fo[k]) / NF); du = Math.min(du, 1 - du); top = Math.max(top, 0.55 + (0.2 + 0.25 * fh[k]) * Math.exp(-(((du * NF) / 0.28) ** 2))); }
    const streak = 0.55 + 0.45 * vn(u * 64, v * 3, 5) * 0.7 + 0.3 * vn(u * 64 * 3, v * 9, 6);
    const holes = v > 0.35 ? smooth(0.25, 0.5, vn(u * 40, v * 10, 8) + (0.55 - v) * 0.8) : 1;
    const a = (v < top ? smooth(0, 0.04, top - v) : 0) * Math.min(1, streak) * holes * smooth(0, 0.08, v + 0.02);
    const k4 = (j * W + i) * 4, b = Math.round(Math.min(1, a) * 255);
    d[k4] = b; d[k4 + 1] = b; d[k4 + 2] = b; d[k4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return (CROWN_TEX = t);
};

// ================================================================ the flood
type FloodParams = {
  level?: number | { f: number; y: number }[]; front?: { f: number; z: number }[]; frontHeight?: number;
  waves?: { f: number; amp: number }[]; waveDir?: V2; waveLength?: number; flow?: number; rain?: number;
  splashes?: { f: number; pos: V2 | V3; size?: number }[]; steam?: { f0: number; f1: number; pos: V2 | V3; size?: number; glow?: string | false }[];
  debris?: number | { count?: number; kinds?: string[]; area?: [number, number, number, number]; seed?: number };
  obstacles?: { pos: V2; size: V2; yaw?: number }[];
  color?: string; color2?: string; foam?: string; streaks?: number; gloss?: number; reflect?: number; spray?: number; extent?: number; from?: number;
};
const xz = (p: V2 | V3): V2 => (p.length === 3 ? [p[0], p[2]] : [p[0], p[1]]);

vfx.add("flood", (p: FloodParams, seed) => {
  const group = new THREE.Group(); group.name = "flood";
  const levelKeys = typeof p.level === "number" ? [{ f: 0, v: p.level }] : (p.level ?? [{ f: 0, y: 0.6 }]).map((k) => ({ f: k.f, v: k.y }));
  const frontKeys = (p.front ?? []).map((k) => ({ f: k.f, v: k.z })), hasFront = frontKeys.length > 0;
  const waveKeys = (p.waves ?? []).map((k) => ({ f: k.f, v: k.amp }));
  const W = waveTrains(p.waveDir ?? [0, -1], p.waveLength ?? 15), flow = p.flow ?? 1.6, frontH = p.frontHeight ?? 1.1, sprayK = p.spray ?? 1, from = p.from ?? 0;
  const splashes = (p.splashes ?? []).map((s) => ({ t0: s.f / 30, p: xz(s.pos), size: s.size ?? 2 }));
  const steams = (p.steam ?? []).map((s) => ({ t0: s.f0 / 30, t1: s.f1 / 30, p: xz(s.pos), size: s.size ?? 8, glow: s.glow === false ? null : new THREE.Color(s.glow ?? "#ff8a3c") }));
  const frontZ = (f: number) => keyed(frontKeys, f, 0, true);
  const at = (f: number) => ({ t: f / 30, level: keyed(levelKeys, f, 0.6), zf: hasFront ? frontZ(f) : 1e5, amp: keyed(waveKeys, f, 0) });
  type State = ReturnType<typeof at>;
  /** the water's height at (x, z) (the JS twin of floodP, without its noise and sideways motion) */
  const surf = (x: number, z: number, s: State) => {
    let h = s.level;
    if (hasFront) {
      const d = frontLine(x, s.t, s.zf) - z, k = smooth(-0.9, 1.6, d);
      const sg = 1 + 0.4 * (Math.exp(-(((x - 8 * Math.sin(s.t * 0.45)) / 3) ** 2)) + Math.exp(-(((x - 8 * Math.sin(s.t * 0.38 + 2.1)) / 2.6) ** 2)) + 0.7 * Math.exp(-(((x - 8 * Math.sin(s.t * 0.52 + 4.2)) / 2.8) ** 2)));
      h = -0.6 + (s.level + 0.6) * k + frontH * sg * Math.exp(-(((d - 1.3) / 1.2) ** 2));
    }
    if (s.amp > 0) h += s.amp * waveSum(W, x, z, s.t) * shelter(x);
    return h;
  };

  // ---- the water
  const U = {
    uLevel: { value: 0.6 }, uFrontZ: { value: 1e5 }, uFrontOn: { value: hasFront ? 1 : 0 }, uAhead: { value: -0.6 }, uFrontH: { value: frontH }, uWaveAmp: { value: 0 }, uFT: { value: 0 },
    uWv0: { value: new THREE.Vector4(W[0].d[0], W[0].d[1], W[0].k, W[0].w) }, uWv1: { value: new THREE.Vector4(W[1].d[0], W[1].d[1], W[1].k, W[1].w) },
    uWv2: { value: new THREE.Vector4(W[2].d[0], W[2].d[1], W[2].k, W[2].w) }, uWvD: { value: new THREE.Vector3() },
    uSpl: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uStm: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uStmR: { value: [0, 0, 0, 0] },
    uFlow: { value: flow }, uRainK: { value: p.rain ?? 1 }, uStreaks: { value: p.streaks ?? 0.7 }, uGloss: { value: p.gloss ?? 1 }, uReflK: { value: p.reflect ?? 1 }, uNight: { value: 0 },
    uCol1: { value: new THREE.Color(p.color ?? "#4a4632") }, uCol2: { value: new THREE.Color(p.color2 ?? "#3e4636") }, uFoamCol: { value: new THREE.Color(p.foam ?? "#d8d0bc") },
    uDF: { value: null as THREE.Texture | null }, uDFBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, WET_U, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${SURF_GLSL}\nvarying vec3 vFW; varying float vFS; varying float vFWave; varying float vFCrest; varying float vFDepth; varying float vFNy;`)
      .replace("#include <beginnormal_vertex>", `
        vec3 fP0 = (modelMatrix * vec4(position, 1.0)).xyz;
        float fS, fWv, fCr, fS2, fWv2, fCr2;
        vec3 fA = floodP(fP0.xz, fS, fWv, fCr);
        vec3 fB = floodP(fP0.xz + vec2(0.25, 0.0), fS2, fWv2, fCr2), fC = floodP(fP0.xz + vec2(0.0, 0.25), fS2, fWv2, fCr2);
        vec3 objectNormal = normalize(cross(fC - fA, fB - fA));
        vFW = fA; vFS = fS; vFWave = fWv; vFCrest = fCr; vFNy = objectNormal.y;
        float fAx = abs(fA.x);
        vFDepth = fA.y - (fAx > 8.95 && fAx < 10.6 ? 0.24 : 0.0);
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace("#include <begin_vertex>", "vec3 transformed = fA;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${WET_GLSL}\n${SURF_GLSL.replace(/float fWave[\s\S]*$/, "")}\n${FLOOD_FRAG_DECL}`)
      .replace("#include <color_fragment>", FLOOD_COLOR)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n  roughnessFactor = mix(0.1, 0.8, fFoam);")
      .replace("#include <normal_fragment_maps>", FLOOD_NORMAL)
      .replace("#include <opaque_fragment>", FLOOD_REFL);
  };
  mat.customProgramCacheKey = () => "flood-water-2";
  const water = new THREE.Mesh(waterGrid(p.extent ?? 700), mat);
  water.frustumCulled = false; water.receiveShadow = true; water.name = "flood water";
  group.add(water);

  // ---- spray, mud, steam, drops, crowns, bubbles, debris
  const spray = new PuffCloud(900, "#e2ddd2"), mud = new PuffCloud(500, "#a8977a"), steam = new PuffCloud(500, "#f4f4f2");
  group.add(spray.mesh, mud.mesh, steam.mesh);
  const drops = new Drops(4000, "#d8d2c4", 0.8);
  group.add(drops.mesh);
  const crownMat = new THREE.MeshStandardMaterial({ color: "#cbbf9f", roughness: 0.3, metalness: 0, transparent: true, alphaMap: crownTex(), side: THREE.DoubleSide, depthWrite: false });
  const crownGeo = new THREE.CylinderGeometry(1.35, 1, 1, 56, 6, true); crownGeo.translate(0, 0.5, 0);
  const crowns = Array.from({ length: 3 }, () => { const m = new THREE.Mesh(crownGeo, crownMat.clone()); m.visible = false; m.renderOrder = 3; group.add(m); return m; });
  // sheets of white water flung up the walls by the waves (a pool, nearest slaps first)
  const sheetGeo = new THREE.PlaneGeometry(1, 1, 1, 1); sheetGeo.translate(0, 0.5, 0);
  const sheetMat = new THREE.MeshStandardMaterial({ color: "#ece8de", roughness: 0.35, metalness: 0, transparent: true, alphaMap: crownTex(), side: THREE.DoubleSide, depthWrite: false });
  const wallSheets = Array.from({ length: 24 }, () => { const m = new THREE.Mesh(sheetGeo, sheetMat.clone()); m.visible = false; m.renderOrder = 3; group.add(m); return m; });
  type Slap = { x: number; y: number; z: number; a: number; v0: number; str: number; sx: number; k: number; d: number };
  const slaps: Slap[] = [];
  const bubbleMat = new THREE.MeshStandardMaterial({ color: "#8a7d60", roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false });
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), bubbleMat, 96);
  bubbles.frustumCulled = false; bubbles.count = 0;
  group.add(bubbles);
  const dcfg = typeof p.debris === "number" ? { count: p.debris } : p.debris ?? { count: 0 };
  const kinds = dcfg.kinds ?? ["barrel", "crate", "plank", "chair", "ball", "crate", "plank", "barrel", "plank", "crate"];
  const area = dcfg.area ?? [-7, 7, -160, 40];
  const dr = rng((dcfg.seed ?? seed) * 13 + 5);
  const floaters: Floater[] = Array.from({ length: dcfg.count ?? 0 }, (_, i) => {
    const kind = kinds[i % kinds.length], { g, draft } = floater(kind, seed * 7 + i * 31);
    group.add(g);
    return { holder: g, kind, draft, x: area[0] + dr() * (area[1] - area[0]), z: area[2] + dr() * (area[3] - area[2]), sp: 0.6 + dr() * 0.7, ph: dr() * 6.28, u: dr(), yaw: dr() * 360, spin: (dr() - 0.5) * 14 };
  });

  // set up on the first update, when the scene is known
  let ready = false, look: SceneLook | null = null, L: StreetLayout | null = null, hasWet = false, night = 0;
  const setup = () => {
    const root = rootOf(group);
    if (root === group) return;
    ready = true;
    const wet = root.userData.wet as { layout: StreetLayout; look: SceneLook } | undefined;
    hasWet = !!wet;
    look = wet?.look ?? sceneLook(root);
    L = wet?.layout ?? streetLayout(STORY_STREET);
    const df = distanceField(L, p.obstacles ?? []);
    U.uDF.value = df.tex; U.uDFBox.value.copy(df.box);
    // night: foam dim and grey-blue, spray darker
    night = nightOf(look);
    U.uNight.value = night;
    if (!p.foam) U.uFoamCol.value.set("#d8d0bc").lerp(new THREE.Color("#8a8e96"), night);
    // the spray and steam follow this scene's fog (they were made for the mountain's haze), lit by the look
    for (const pc of [spray, mud, steam]) {
      const u = plCloud(pc);
      u.uHazeColor = { value: look.fog.clone() }; u.uSceneDen = { value: look.fogDen }; u.uHazeDen = { value: look.fogDen }; u.uMist = { value: 0 };
      u.uEmit = { value: look.fog.clone().multiplyScalar(0.1) };
    }
    // drops are unlit: tint them by the look's light
    const lit = look.hemiSky.clone().lerp(look.hemiGround, 0.3).add(look.keyCol.clone().multiplyScalar(0.35)).multiplyScalar(1 / Math.PI);
    drops.mat.uniforms.uCol.value.set("#e2dccd").multiply(lit).multiplyScalar(1.5);
  };

  const puffsS: Puff[] = [], puffsM: Puff[] = [], puffsT: Puff[] = [];
  const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), one = new THREE.Vector3(), pv = new THREE.Vector3(), e = new THREE.Euler();
  const update = (f0: number, cam: THREE.PerspectiveCamera) => {
    if (!ready) setup();
    const f = f0 + from, S = at(f), t = S.t;
    if (look && !hasWet) pushLook(look, null);
    rootOf(group).userData.floodY = S.level + 0.7 * S.amp;
    U.uFT.value = t; U.uLevel.value = S.level; U.uFrontZ.value = S.zf; U.uWaveAmp.value = S.amp;
    U.uWvD.value.set(...([0, 1, 2].map((i) => Math.min(((S.amp * WAVE_A[i]) / WAVE_SUM) * 1.7, 0.75 / W[i].k)) as V3));
    // the most recent splashes and steams
    const live = splashes.filter((s) => t - s.t0 > -0.1 && t - s.t0 < 12).slice(-6);
    for (let i = 0; i < 6; i++) { const s = live[i]; U.uSpl.value[i].set(s ? s.p[0] : 0, s ? s.p[1] : 0, s ? s.t0 : 0, s ? s.size : 0); }
    const liveS = steams.filter((s) => t > s.t0 - 0.1 && t < s.t1 + 6).slice(-4);
    for (let i = 0; i < 4; i++) { const s = liveS[i]; U.uStm.value[i].set(s ? s.p[0] : 0, s ? s.p[1] : 0, s ? s.t0 : 0, s ? s.t1 : 0); U.uStmR.value[i] = s ? s.size : 0; }
    puffsS.length = 0; puffsM.length = 0; puffsT.length = 0; drops.begin();
    const H = (n: number, k: number) => hash01(n * 977 + k, seed);
    const cz = cam.position.z;
    const dk = 1 - 0.45 * night; // spray reads dimmer at night

    // ---- waves slapping the facades: each crest of an oblique train runs along the wall it meets, throwing a sheet of
    // spray up the wall that falls back in drops
    if (S.amp > 0.1 && sprayK > 0) for (const sx of [-1, 1]) for (let z = Math.round(cz / 2) * 2 - 80; z <= cz + 36; z += 2) {
      if (z < (L?.zEnd ?? -150) || z > (L?.zStart ?? 30)) continue;
      const x = sx * 9.75;
      for (let i = 0; i < 3; i++) {
        if (i > 0 && Math.sign(W[i].d[0]) !== sx) continue;
        for (const tc of crestTimes(W, i, x, z, t, 2)) {
          const age = t - tc, ampC = keyed(waveKeys, tc * 30, 0), hC = waveSum(W, x, z, tc);
          const str = Math.min(1.3, Math.max(0, hC - 0.3) * 1.6) * Math.min(1.6, ampC) * (i === 0 ? 0.75 : 1);
          if (str < 0.08 || age > 2.2) continue;
          const ev = (Math.round(z / 2) * 7 + i) * 2 + (sx > 0 ? 1 : 0), eh = (k: number) => H(ev * 131 + Math.round(tc * 30), k);
          const y0 = S.level + ampC * hC * 0.8, top = (1.5 + 3.5 * str) * (0.8 + 0.4 * eh(1)) * sprayK, v0 = Math.sqrt(2 * G * top);
          // a sheet of white water flung up the wall, tearing into drops within ~0.4 s; the drops arc back down
          if (age < 0.55) slaps.push({ x, y: y0, z, a: age, v0, str, sx, k: eh(2), d: (x - cam.position.x) ** 2 + (z - cz) ** 2 });
          for (let j = 0; j < 9; j++) {
            const h = (k: number) => eh(10 + j * 7 + k), a = age - 0.012 * j, life = 0.32 + 0.16 * h(1);
            if (a < 0 || a > life) continue;
            const vy = v0 * (0.35 + 0.65 * (j / 8)) * (0.85 + 0.3 * h(2)), y = y0 + vy * a - 0.5 * G * a * a;
            puffsS.push({ x: x - sx * (0.3 + 1.2 * a + 0.3 * h(3)), y: Math.max(y, S.level), z: z + (h(4) - 0.5) * 2.0 + W[i].d[1] * 2 * a,
              r: (0.3 + 0.35 * str + 0.9 * a) * (0.8 + 0.4 * h(5)), a: 0.95 * dk * smooth(0, 0.03, a) * (1 - a / life) ** 1.2 * Math.min(1, str * 2), rot: h(6) * 6.28 + a * 3, v: 3, shade: 1.3, stretch: 0.7 });
          }
          for (let j = 0; j < 26; j++) {
            const h = (k: number) => eh(60 + j * 5 + k), vy = v0 * (0.3 + 0.75 * h(1)), vx = -sx * (1.5 + 5 * h(2)), vz = (h(3) - 0.5) * 5, a = age - 0.06 * h(4);
            const y = y0 + vy * a - 0.5 * G * a * a;
            if (a < 0 || y < S.level) continue;
            drops.push(x + vx * a, y, z + vz * a + (h(4) - 0.5) * 2.2, -vx * 0.018, -(vy - G * a) * 0.018, -vz * 0.018, 0.04 + 0.04 * h(5), 0.95);
          }
        }
      }
    }
    slaps.sort((a, b) => a.d - b.d);
    wallSheets.forEach((m, i) => {
      const sl = slaps[i];
      m.visible = !!sl;
      if (!sl) return;
      const top = Math.max(0.2, sl.v0 * Math.min(sl.a, sl.v0 / G) - 0.5 * G * Math.min(sl.a, sl.v0 / G) ** 2), w = (1.4 + 1.6 * sl.str) * (1 + 1.3 * sl.a);
      m.position.set(sl.x - sl.sx * (0.3 + 0.6 * sl.a), sl.y - 0.3, sl.z);
      m.rotation.set(0, sl.sx < 0 ? Math.PI / 2 : -Math.PI / 2, sl.sx * 0.15 * sl.a);
      m.scale.set(w * (sl.k > 0.5 ? 1 : -1), top + 0.5, 1);
      (m.material as THREE.MeshStandardMaterial).opacity = 0.92 * dk * smooth(0, 0.04, sl.a) * (1 - smooth(0.22, 0.52, sl.a)) * Math.min(1, sl.str * 2);
    });
    slaps.length = 0;
    // ---- spindrift: the wind tears spray off the biggest crests
    if (S.amp > 0.6 && sprayK > 0) for (let x = -8; x <= 8.01; x += 2.6) for (let z = Math.round(cz / 3) * 3 - 70; z <= cz + 10; z += 3) {
      if ((x - cam.position.x) ** 2 + (z - cz) ** 2 < 64) continue;
      for (const tc of crestTimes(W, 0, x, z, t, 2)) {
        const age = t - tc, ampC = keyed(waveKeys, tc * 30, 0), hC = waveSum(W, x, z, tc), str = Math.max(0, hC - 0.55) * ampC;
        if (str < 0.12 || age > 1.6) continue;
        const ev = Math.round(x * 5) * 9001 + Math.round(z / 3) * 31 + Math.round(tc * 30) * 7;
        for (let j = 0; j < 2; j++) {
          const h = (k: number) => H(ev + j * 13, k), a = age - 0.1 * j, life = 0.5 + 0.3 * h(1);
          if (a < 0 || a > life) continue;
          const y0 = S.level + ampC * hC;
          puffsS.push({ x: x + (h(2) - 0.5) * 2.4 + 1.5 * a, y: y0 + (1.2 + 1.5 * h(3)) * a - 1.2 * a * a, z: z + W[0].d[1] * (3 + 4 * h(4)) * a,
            r: 0.3 + 0.8 * a + 0.3 * str, a: 0.45 * dk * smooth(0, 0.12, a) * (1 - a / life) ** 1.5 * Math.min(1, str * 2), rot: h(5) * 6.28 + a * 0.6, v: 3, shade: 1.15 });
        }
      }
    }
    // ---- the front: the breaking lip throws muddy droplets forward and a little low spray, here and there
    if (hasFront && sprayK > 0) {
      const v = (frontZ(f + 1) - frontZ(f - 1)) * 15, per = 0.3;
      for (let x = -9.3; x <= 9.31; x += 1.55) {
        if (Math.abs(frontLine(x, t, S.zf) - cz) > 110) continue;
        const ix = Math.round(x * 10);
        for (let k = 0; k < 4; k++) {
          const tb = Math.floor(t / per) * per - k * per + H(ix, 3) * per, a = t - tb;
          if (a < 0 || a > 1.1) continue;
          const ev = ix * 1000 + Math.round(tb * 100), h = (n: number) => H(ev, n);
          const xb = x + (h(1) - 0.5) * 1.4, zb = frontLine(xb, tb, frontZ(tb * 30)) - 1.2, yb = surf(xb, zb, at(tb * 30)) - 0.1;
          if (h(9) > 0.55) puffsS.push({ x: xb + (h(8) - 0.5) * 0.6 * a, y: yb + (0.8 + 1.4 * h(2)) * a - 2.5 * a * a, z: zb + (v + 0.8 + 1.5 * h(3)) * a,
            r: (0.22 + 0.4 * a) * (0.7 + 0.6 * h(4)), a: 0.45 * dk * smooth(0, 0.1, a) * (1 - a / 1.1) ** 2, rot: h(5) * 6.28 + a * 2.5, v: 3, shade: 1.25 + 0.2 * h(7) });
          for (let i = 0; i < 6; i++) {
            const g = (n: number) => H(ev + 3, i * 5 + n), vy = 2.5 + 6 * g(1), vz = v + 1.5 + 4 * g(2), aa = a - 0.04 * i, y = yb + vy * aa - 0.5 * G * aa * aa;
            if (aa > 0 && y > 0) drops.push(xb + (g(3) - 0.5) * 1.4, y, zb + vz * aa, 0, -(vy - G * aa) * 0.02, -vz * 0.02, 0.05, 0.85);
          }
        }
      }
    }
    // ---- splashes: a crown that rises and breaks into drops, a column shooting up after it, mist, then bubbles
    let nb = 0, nc = 0;
    for (const s of splashes) {
      const a = t - s.t0;
      if (a < 0 || a > 10) continue;
      const k = Math.sqrt(s.size / 3), ev = Math.round(s.t0 * 30) * 17 + Math.round(s.p[0] * 3), lv = S.level;
      const Hc = 0.85 * s.size, v0 = Math.sqrt(2 * G * Hc), tp = v0 / G, life = 2 * tp, R0 = 0.4 * s.size;
      const crownR = (u: number) => R0 * (1 + 1.3 * (1 - Math.exp(-u * 2.5)));
      const crownH = (u: number) => Math.max(0, v0 * u - 0.5 * G * u * u);
      if (a < life && nc < crowns.length) {
        const m = crowns[nc++], R = crownR(a), h = crownH(a) + 0.3;
        m.visible = true; m.position.set(s.p[0], lv - 0.3, s.p[1]); m.scale.set(R, h, R); m.rotation.y = H(ev, 1) * 6.28;
        (m.material as THREE.MeshStandardMaterial).opacity = 0.85 * smooth(0, 0.05, a) * (1 - smooth(0.55 * life, life, a));
      }
      // drops shed from the rim's fingers as it rises
      const nd = Math.round((40 + 30 * s.size) * Math.min(1, sprayK + 0.3));
      for (let i = 0; i < nd; i++) {
        const h = (n: number) => H(ev, i * 7 + n), tl = h(1) * tp * 1.1, aa = a - tl;
        if (aa < 0) continue;
        const ang = h(2) * 6.283, R = crownR(tl) * 1.3, y0 = lv + crownH(tl), vr = (1.5 + 4 * h(3)) * k, vy = Math.max(0, v0 - G * tl) * (0.7 + 0.6 * h(4)) + 2 * h(5);
        const y = y0 + vy * aa - 0.5 * G * aa * aa;
        if (y < lv - 0.1) continue;
        drops.push(s.p[0] + Math.cos(ang) * (R + vr * aa), y, s.p[1] + Math.sin(ang) * (R + vr * aa), -Math.cos(ang) * vr * 0.03, -(vy - G * aa) * 0.03, -Math.sin(ang) * vr * 0.03, 0.03 + 0.025 * k, 0.9);
      }
      // the column (a Worthington jet) shoots up as the crown falls, then collapses
      if (s.size >= 2) {
        const tj = life * 0.75, Hj = 1.1 * s.size, vj = Math.sqrt(2 * G * Hj), aj = a - tj, lj = (2 * vj) / G;
        if (aj > 0 && aj < lj + 0.8) {
          const top = Math.max(0, vj * aj - 0.5 * G * aj * aj), n = Math.ceil(top / (0.45 * k)) + 1;
          for (let i = 0; i < n; i++) {
            const u = i / Math.max(1, n - 1), hh = (m: number) => H(ev + 5, i * 5 + m);
            puffsS.push({ x: s.p[0] + (hh(1) - 0.5) * 0.4 * k, y: lv + top * u, z: s.p[1] + (hh(2) - 0.5) * 0.4 * k, r: (0.35 + 0.25 * u) * k * (1 + 0.6 * Math.max(0, aj - lj * 0.6)),
              a: 0.85 * dk * (1 - smooth(lj * 0.7, lj + 0.8, aj)), rot: hh(3) * 6.28, v: 3, shade: 1, stretch: 0.7 });
          }
          for (let i = 0; i < 24; i++) {
            const hh = (m: number) => H(ev + 9, i * 5 + m), tl = (0.4 + 0.6 * hh(1)) * lj * 0.5, b = aj - tl;
            if (b < 0) continue;
            const y0 = lv + Math.max(0, vj * tl - 0.5 * G * tl * tl), ang = hh(2) * 6.283, vr = (0.8 + 2 * hh(3)) * k, vy = Math.max(0, vj - G * tl) * 0.6 + 2 * hh(4), y = y0 + vy * b - 0.5 * G * b * b;
            if (y < lv) continue;
            drops.push(s.p[0] + Math.cos(ang) * vr * b, y, s.p[1] + Math.sin(ang) * vr * b, -Math.cos(ang) * vr * 0.03, -(vy - G * b) * 0.03, -Math.sin(ang) * vr * 0.03, 0.04 * k, 0.9);
          }
        }
      }
      // mist and spray round the rim
      const np = Math.round(10 + 5 * s.size);
      for (let i = 0; i < np; i++) {
        const h = (n: number) => H(ev + 11, i * 7 + n), tb = h(1) * 0.35, aa = a - tb, life2 = 1.6 + h(2) * 1.4;
        if (aa < 0 || aa > life2) continue;
        const ang = h(3) * 6.283, rr = crownR(tb) * (0.9 + 0.3 * h(4)), up = (2 + 6 * h(5)) * k, out = (1.5 + 2.5 * h(6)) * k;
        const P = { x: s.p[0] + Math.cos(ang) * (rr + out * aa), y: lv + 0.3 + up * aa - 0.5 * 9 * aa * aa * (h(5) > 0.5 ? 1 : 0.3), z: s.p[1] + Math.sin(ang) * (rr + out * aa),
          r: (0.5 + 0.3 * s.size * (0.4 + 0.6 * h(2))) * (0.6 + 0.8 * aa), a: 0.7 * dk * smooth(0, 0.06, aa) * (1 - aa / life2) ** 1.4, rot: h(1) * 6.28 + aa, v: i % 3 === 0 ? Math.floor(h(4) * 3) : 3, shade: 0.95 };
        if (P.y > lv - 0.2) (i % 2 ? puffsS : puffsM).push(P);
      }
      // bubbles welling up and popping over the spot for several seconds, fewer as time goes on
      const NBub = Math.round(10 + 6 * s.size);
      for (let i = 0; i < NBub && nb < 96; i++) {
        const h = (n: number) => H(ev + 23, i * 7 + n), tb = 0.6 + 7.5 * h(1) ** 1.8, aa = a - tb, lifeB = 0.4 + h(2) * 0.7;
        if (aa < 0 || aa > lifeB + 0.12) continue;
        const ang = h(3) * 6.283, rr = Math.sqrt(h(4)) * s.size * 0.55, bx = s.p[0] + Math.cos(ang) * rr, bz = s.p[1] + Math.sin(ang) * rr;
        if (aa > lifeB) {
          // popped: a few droplets
          const b = aa - lifeB;
          for (let j = 0; j < 4; j++) { const ang2 = j * 1.57 + h(5) * 6; drops.push(bx + Math.cos(ang2) * 1.2 * b, lv + 0.05 + 3 * b - 0.5 * G * b * b, bz + Math.sin(ang2) * 1.2 * b, 0, -0.05, 0, 0.02, 0.8); }
          continue;
        }
        const sc = (0.12 + 0.32 * h(5)) * Math.min(1.6, k) * Math.sin(Math.PI * 0.5 * Math.min(1, (aa / lifeB) * 1.6)) * (1 + 0.15 * smooth(0.6 * lifeB, lifeB, aa));
        mtx.compose(pv.set(bx, surf(bx, bz, S) - sc * 0.35, bz), qt.identity(), one.set(sc, sc * 0.85, sc));
        bubbles.setMatrixAt(nb++, mtx);
      }
    }
    for (let i = nc; i < crowns.length; i++) crowns[i].visible = false;
    // ---- steam boiling off where the breath hits the water: born small and dense at the surface, billowing up fast,
    // spreading and thinning as it drifts; little spurts of spray where it boils hardest
    let glow: THREE.Color | null = null, glowK = 0;
    for (const s of steams) {
      if (t < s.t0 || t > s.t1 + 7) continue;
      if (s.glow) { const g = smooth(s.t0, s.t0 + 0.3, t) * (1 - smooth(s.t1, s.t1 + 0.4, t)); if (g > glowK) { glowK = g; glow = s.glow; } }
      const rate = 30, life = 3.6, ev = Math.round(s.t0 * 30) * 31, k = s.size / 8;
      const n0 = Math.max(0, Math.floor((t - life - s.t0) * rate)), n1 = Math.floor((Math.min(t, s.t1) - s.t0) * rate);
      for (let n = n0; n <= n1; n++) {
        const tb = s.t0 + n / rate, a = t - tb;
        if (a < 0 || a > life) continue;
        const h = (m: number) => H(ev + n, m), ang = h(1) * 6.283, rr = Math.sqrt(h(2)) * s.size * 0.42;
        const rise = (4 + 4 * h(3)) * Math.sqrt(k) * a + 1.6 * a * a, drift = 1.5 * a * a;
        puffsT.push({ x: s.p[0] + Math.cos(ang) * rr * (1 + 0.5 * a) + drift, y: S.level + 0.2 + rise, z: s.p[1] + Math.sin(ang) * rr * (1 + 0.5 * a) - drift * 0.4,
          r: s.size * (0.09 + 0.26 * a) * (0.7 + 0.6 * h(4)), a: 0.85 * smooth(0, 0.2, a) * (1 - a / life) ** 1.3, rot: h(5) * 6.28 + a * (h(6) - 0.5) * 1.5, v: Math.floor(h(6) * 3), shade: 0.92 + 0.12 * h(4) });
      }
      // boiling spurts
      if (t < s.t1 + 0.5) for (let n = 0; n < 14; n++) {
        const per = 0.3, tb = Math.floor((t - n * 0.021) / per) * per + n * 0.021, a = t - tb, h = (m: number) => H(ev + 777 + n * 53 + Math.round(tb * 100), m);
        if (a > 0.5 || tb < s.t0) continue;
        const ang = h(1) * 6.283, rr = Math.sqrt(h(2)) * s.size * 0.3;
        puffsS.push({ x: s.p[0] + Math.cos(ang) * rr, y: S.level + (2 + 3 * h(3)) * a - 6 * a * a, z: s.p[1] + Math.sin(ang) * rr, r: 0.3 + 0.8 * a, a: 0.6 * (1 - a / 0.5) * smooth(0, 0.05, a), rot: h(4) * 6.28, v: 3, shade: 1 });
      }
      // boiling bubbles
      if (t > s.t0 + 0.3 && t < s.t1 + 2) for (let n = 0; n < 24 && nb < 96; n++) {
        const per = 0.5 + 0.4 * H(ev + n, 9), ph = H(ev + n, 8) * per, cyc = Math.floor((t + ph) / per), a = ((t + ph) - cyc * per) / per, h = (m: number) => H(ev + n * 7 + cyc * 101, m);
        const ang = h(1) * 6.283, rr = Math.sqrt(h(2)) * s.size * 0.35, bx = s.p[0] + Math.cos(ang) * rr, bz = s.p[1] + Math.sin(ang) * rr, sc = (0.1 + 0.2 * h(3)) * Math.sin(Math.PI * 0.5 * Math.min(1, a * 1.3));
        mtx.compose(pv.set(bx, S.level - sc * 0.3, bz), qt.identity(), one.set(sc, sc * 0.8, sc));
        bubbles.setMatrixAt(nb++, mtx);
      }
    }
    bubbles.count = nb; bubbles.instanceMatrix.needsUpdate = true;
    {
      const u = plCloud(steam);
      if (look) u.uEmit.value.copy(look.fog).multiplyScalar(0.12);
      if (glow) u.uEmit.value.add(glow.clone().multiplyScalar(0.35 * glowK));
    }
    // ---- debris: drifting with the flow, bobbing and rolling on the waves; the front gathers what it reaches and shoves
    // it along (barrels and balls roll as they are pushed, the rest pitch and slew)
    const len = area[3] - area[2];
    for (const d of floaters) {
      const zd = d.z + flow * d.sp * t;
      let z = hasFront ? zd : area[2] + ((((zd - area[2]) % len) + len) % len);
      const x = d.x + 0.8 * Math.sin(0.21 * t + d.ph);
      // without a front the debris goes round the street: it sinks out of sight before it wraps and bobs up after
      const sink = hasFront ? 0 : (1 - smooth(0, 6, z - area[2])) + (1 - smooth(0, 6, area[3] - z));
      let pushed = 0;
      if (hasFront) {
        const zf = frontLine(x, t, S.zf) - (0.8 + 3.5 * d.u);
        if (z > zf) { pushed = z - zf; z = zf; }
      }
      const cap = smooth(0, 2, pushed);
      const y = surf(x, z, S) - sink * (d.draft + 1.2), dx = surf(x + 0.6, z, S) - surf(x - 0.6, z, S), dz = surf(x, z + 0.6, S) - surf(x, z - 0.6, S);
      d.holder.visible = y > d.draft + 0.05 - (pushed > 0 ? 0.3 : 0);
      const bob = 0.06 * Math.sin(t * 2.1 + d.ph) + 0.15 * cap * Math.sin(t * 4.3 + d.ph);
      const rolls = d.kind === "barrel" || d.kind === "ball", roll = rolls ? pushed / (d.kind === "ball" ? 0.45 : 0.6) : cap * 0.4 * Math.sin(t * 2.4 + d.ph);
      // a rolling barrel turns its axis across the push
      const yaw0 = ((d.yaw + d.spin * t) * Math.PI) / 180, yaw = rolls ? yaw0 + (Math.round(yaw0 / Math.PI) * Math.PI - yaw0) * cap : yaw0 + cap * 0.5 * Math.sin(t * 0.9 + d.ph);
      e.set(Math.atan(dz / 1.2) * 0.9 + 0.07 * Math.sin(t * 1.7 + d.ph) + roll, yaw,
        -Math.atan(dx / 1.2) * 0.9 + 0.07 * Math.sin(t * 1.3 + d.ph * 2) + cap * 0.3 * Math.sin(t * 2 + d.ph), "YXZ");
      d.holder.position.set(x, y + bob, z); d.holder.rotation.copy(e);
    }
    spray.set(puffsS, cam, t); mud.set(puffsM, cam, t); steam.set(puffsT, cam, t);
    drops.end();
  };
  return { object: group, update };
});

// ================================================================ downpour
type DownpourParams = { intensity?: number; count?: number; length?: number; width?: number; opacity?: number; speed?: number; wind?: V2; lights?: boolean;
  sheets?: number; splashes?: boolean | number; splashY?: number; color?: string; brightness?: number; from?: number };
/** where rain lands at (x, z) in the story street: the road, the pavements, the roofs (y = -100: nowhere to see) */
const landY = (L: StreetLayout | null, x: number, z: number) => {
  const ax = Math.abs(x);
  if (ax < 8.95) return 0.02;
  if (ax < 10) return 0.3;
  if (!L) return 0.02;
  for (const q of L.houses) {
    if (Math.sign(x) !== q.sx || z > q.z0 || z < q.z1 || ax > q.x + q.D) continue;
    const u = ax - q.x;
    return q.front === "eaves" ? q.H + q.R * (1 - Math.abs(u - q.D / 2) / (q.D / 2)) + 0.3 : q.H + q.R * (1 - Math.abs(z - q.zc) / (q.W / 2)) + 0.3;
  }
  return 0.02;
};
vfx.add("downpour", (p: DownpourParams, seed) => {
  const group = new THREE.Group(); group.name = "downpour";
  const I = Math.max(0, p.intensity ?? 1), N = Math.round((p.count ?? 7000) * Math.min(1.5, I)), box = new THREE.Vector3(34, 26, 40), NL = 16;
  const wind = p.wind ?? [2.5, -1.5], speed = p.speed ?? 40;
  const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0);
  const geo = new THREE.InstancedBufferGeometry(); geo.setIndex(q.getIndex()); geo.setAttribute("position", q.getAttribute("position"));
  const r = rng(seed * 7 + 3), A = new Float32Array(Math.max(1, N) * 4);
  for (let i = 0; i < A.length; i++) A[i] = r();
  geo.setAttribute("iR", new THREE.InstancedBufferAttribute(A, 4)); geo.instanceCount = N;
  const U = {
    uT: { value: 0 }, uBoxC: { value: new THREE.Vector3() }, uBox: { value: box }, uFall: { value: new THREE.Vector3(wind[0], -speed, wind[1]) },
    uLen: { value: p.length ?? 1.6 }, uW: { value: p.width ?? 0.012 }, uOp: { value: (p.opacity ?? 0.3) * Math.min(1.3, 0.6 + 0.4 * I) }, uAmb: { value: new THREE.Color(0.5, 0.5, 0.5) },
    uTint: { value: new THREE.Color(p.color ?? "#e8eef6") }, uH: { value: 960 },
    uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -1000, 0, 1)) }, uLC: { value: Array.from({ length: NL }, () => new THREE.Color(0, 0, 0)) },
  };
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog]), ...U },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec4 iR;
      uniform float uT, uLen, uW, uH; uniform vec3 uBoxC, uBox, uFall, uAmb, uTint;
      uniform vec4 uLP[${NL}]; uniform vec3 uLC[${NL}];
      varying float vA; varying vec2 vQ; varying vec3 vC;
      void main() {
        float sp = 0.75 + 0.5 * iR.w;
        vec3 lo = uBoxC - 0.5 * uBox;
        vec3 head = mod(iR.xyz * uBox + uFall * sp * uT - lo, uBox) + lo;
        // varied lengths: most short, a few long (drops at different distances and speeds, blurred by the shutter)
        float len = uLen * (0.35 + 1.6 * iR.x * iR.x) * sp;
        vec3 tail = head - normalize(uFall) * len;
        vec3 mid = mix(head, tail, position.y);
        float dc = length(mid - cameraPosition);
        // never thinner than about a pixel (a sub-pixel quad drops out into broken dashes): widen it and fade it to match
        float w = uW * (0.6 + 0.8 * iR.y), wMin = dc / (projectionMatrix[1][1] * uH);
        float thin = min(1.0, w / wMin); w = max(w, wMin);
        vec3 side = normalize(cross(tail - head, mid - cameraPosition)) * w;
        vec3 e = abs(head - uBoxC) / (0.5 * uBox);
        float edge = (1.0 - smoothstep(0.7, 1.0, e.x)) * (1.0 - smoothstep(0.7, 1.0, e.y)) * (1.0 - smoothstep(0.7, 1.0, e.z));
        // gone within 1.5 studs of the lens (no fat streaks across a face), thinning out with distance into the mist
        vA = edge * smoothstep(1.5, 4.0, dc) * (0.25 + 0.75 * iR.z) * (1.0 - 0.65 * smoothstep(10.0, 28.0, dc)) * thin;
        // the streaks catch the light of the sky, and of lit windows near them
        vec3 l = vec3(0.0);
        for (int i = 0; i < ${NL}; i++) { vec3 d = head - uLP[i].xyz; l += uLC[i] * exp(-dot(d, d) / (uLP[i].w * uLP[i].w)); }
        vC = (uAmb + l) * uTint; vA *= 1.0 + 2.0 * min(1.0, dot(l, vec3(0.33)));
        vQ = position.xy;
        vec4 mvPosition = viewMatrix * vec4(mid + side * position.x * 2.0, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float uOp; varying float vA; varying vec2 vQ; varying vec3 vC;
      void main() {
        float a = vA * uOp * (1.0 - 4.0 * vQ.x * vQ.x) * smoothstep(0.0, 0.2, vQ.y) * smoothstep(1.0, 0.6, vQ.y);
        if (a < 0.003) discard;
        gl_FragColor = vec4(vC, a);
        #include <fog_fragment>
      }`,
  });
  const streaks = new THREE.Mesh(geo, mat); streaks.frustumCulled = false; streaks.renderOrder = 9; streaks.visible = N > 0;
  const bufSz = new THREE.Vector2();
  streaks.onBeforeRender = (renderer) => { U.uH.value = renderer.getDrawingBufferSize(bufSz).y || 960; };
  group.add(streaks);
  // far curtains of rain: tall sheets of faint falling streaks with gusts sweeping through them, fading where they meet
  // the scene (the distance goes misty)
  const NS = p.sheets ?? 8, SU = { ...LATE_UNIFORMS, uT: { value: 0 }, uCol: { value: new THREE.Color() }, uSpeed: { value: speed }, uWindX: { value: wind[0] }, uI: { value: Math.min(1.5, I) } };
  const sheetMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, fog: false, uniforms: SU,
    vertexShader: /* glsl */ `
      attribute float aK; varying vec2 vUv; varying float vK; varying float vDist; varying vec2 vSz;
      void main() { vUv = uv; vK = aK; vSz = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz)); vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform float uT, uSpeed, uWindX, uI; uniform vec3 uCol;
      ${LATE_GLSL}
      varying vec2 vUv; varying float vK; varying float vDist; varying vec2 vSz;
      float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = h1(i.x + i.y * 57.0), b = h1(i.x + 1.0 + i.y * 57.0), c = h1(i.x + (i.y + 1.0) * 57.0), d = h1(i.x + 1.0 + (i.y + 1.0) * 57.0);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
      float layer(vec2 s, float dens, float k) {
        // s in studs on the sheet; columns of falling dashes, jittered, long enough to read as blurred motion
        float x = s.x * dens, col = floor(x), fx = fract(x) - 0.5 - (h1(col + k) - 0.5) * 0.5;
        float line = exp(-fx * fx * 40.0);
        float dl = 3.0 + 5.0 * h1(col * 1.7 + k);
        float y = (s.y + uT * uSpeed * (0.8 + 0.4 * h1(col * 2.3 + k))) / dl + h1(col * 3.1 + k) * 10.0;
        float seg = smoothstep(0.5, 0.15, abs(fract(y) - 0.5)) * step(0.35, h1(floor(y) * 1.3 + col * 0.7 + k));
        return line * seg;
      }
      void main() {
        vec2 s = vec2(vUv.x * vSz.x + uT * uWindX * 0.3, vUv.y * vSz.y);
        float rain = layer(s, 2.2, vK * 13.0) * 0.6 + layer(s + 17.0, 4.5, vK * 7.0 + 3.0) * 0.4;
        float gust = smoothstep(0.25, 0.85, n2(vec2(s.x * 0.04 - uT * 0.35, s.y * 0.02 + vK * 9.0)));
        float a = (0.03 + 0.13 * rain) * (0.25 + 0.75 * gust) * uI;
        a *= smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.65, vUv.y) * smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
        float sd = lateSceneDist();
        a *= clamp((sd - vDist) / 8.0, 0.0, 1.0);
        if (a < 0.002) discard;
        gl_FragColor = vec4(uCol, a);
      }`,
  });
  const sheets: THREE.Mesh[] = [];
  for (let k = 0; k < NS; k++) {
    const g = new THREE.PlaneGeometry(1, 1); g.setAttribute("aK", new THREE.Float32BufferAttribute(new Array(4).fill(hash01(k, seed)), 1));
    const m = new THREE.Mesh(g, sheetMat); m.frustumCulled = false; m.renderOrder = 6; m.layers.set(LATE_LAYER);
    sheets.push(m); group.add(m);
  }
  const NSp = p.splashes === false ? 0 : Math.round((typeof p.splashes === "number" ? p.splashes : 600) * Math.min(1.5, I)), drops = new Drops(Math.max(1, NSp * 4), "#e4e8ee", 0.7);
  group.add(drops.mesh);
  let ready = false, panes: Pane[] = [], look: SceneLook | null = null, root: THREE.Object3D = group, glowK = 1, glowR = 1, L: StreetLayout | null = null;
  const fwd = new THREE.Vector3();
  return {
    object: group,
    update: (f0, cam) => {
      if (!ready) {
        root = rootOf(group);
        if (root !== group) {
          ready = true;
          look = sceneLook(root);
          const wet = root.userData.wet as { panes?: Pane[]; layout?: StreetLayout } | undefined;
          panes = p.lights === false ? [] : wet?.panes ?? [];
          L = wet?.layout ?? null;
          // the rain lit by the sky: thin water shows mostly the light round it
          const amb = look.hemiSky.clone().multiplyScalar(0.5).add(look.keyCol.clone().multiplyScalar(0.15)).add(look.fog.clone().multiplyScalar(0.8));
          // at night the sky gives the streaks almost nothing: lift them (the eye reads rain against the dark as pale lines)
          const nk = nightOf(look);
          U.uAmb.value.copy(amb).multiplyScalar((1.4 / Math.PI) * (1 + 2.2 * nk) * (p.brightness ?? 1));
          U.uOp.value *= 1 + 0.5 * nk;
          SU.uCol.value.copy(look.fog).lerp(look.hemiSky.clone().multiplyScalar(0.3), 0.3);
          // window light shows more against a dark night, and reaches further out into the rain
          glowK = 0.5 + 1.5 * nk; glowR = 1 + 0.8 * nk;
        }
      }
      const f = f0 + (p.from ?? 0), t = f / 30;
      U.uT.value = t; SU.uT.value = t;
      cam.getWorldDirection(fwd);
      U.uBoxC.value.copy(cam.position).addScaledVector(fwd, box.z * 0.38);
      // the lit windows nearest the rain in view
      const c = U.uBoxC.value, near = panes.map((pn) => ({ pn, d: (pn.pos[0] - c.x) ** 2 + (pn.pos[1] - c.y) ** 2 + (pn.pos[2] - c.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, NL);
      for (let i = 0; i < NL; i++) {
        const n = near[i];
        if (!n) { U.uLP.value[i].set(0, -1000, 0, 1); U.uLC.value[i].setRGB(0, 0, 0); continue; }
        const [x, y, z] = n.pn.pos, s = n.pn.size;
        U.uLP.value[i].set(x + n.pn.facing * 1.5 * glowR, y, z, (1.4 + Math.max(s[0], s[1]) * 0.7) * glowR);
        U.uLC.value[i].set("#ffc46a").multiplyScalar(0.8 * glowK);
      }
      // curtains: a fan in front of the camera, 35 to 110 studs out
      const yaw = Math.atan2(fwd.x, fwd.z);
      sheets.forEach((m, k) => {
        const a = yaw + (hash01(k, seed + 1) - 0.5) * 1.5, d = 35 + 75 * (k / Math.max(1, NS - 1)) ** 1.2, w = 34 + d * 0.9;
        m.position.set(cam.position.x + Math.sin(a) * d, cam.position.y + 6, cam.position.z + Math.cos(a) * d);
        m.scale.set(w, 50, 1);
        m.rotation.set(0, Math.atan2(cam.position.x - m.position.x, cam.position.z - m.position.z), 0);
      });
      // splashes: each slot takes a drop now and then at a new spot in view; its little crown rises and falls in ~0.15 s
      drops.begin();
      const fy = root.userData.floodY as number | undefined, cx = cam.position.x + fwd.x * 11, cz = cam.position.z + fwd.z * 11;
      for (let i = 0; i < NSp; i++) {
        const per = 0.18 + 0.12 * hash01(i, seed + 9), ph = hash01(i, seed + 7) * per, cyc = Math.floor((t + ph) / per), a = t + ph - cyc * per;
        if (a > 0.16) continue;
        const h = (n: number) => hash01(i * 7 + n + cyc * 7919, seed + 5), ang = h(1) * 6.283, rr = 1.5 + Math.sqrt(h(2)) * 24;
        const x = cx + Math.cos(ang) * rr, z = cz + Math.sin(ang) * rr;
        const y = p.splashY ?? Math.max(landY(L, x, z), fy ?? -100);
        for (let j = 0; j < 4; j++) {
          const a2 = h(3) * 6.283 + j * 1.57 + h(4 + j), vy = 2.2 + 2.0 * h(5 + j), vr = 0.6 + 0.8 * h(6), yy = y + vy * a - 0.5 * G * a * a;
          if (yy < y) continue;
          drops.push(x + Math.cos(a2) * vr * a, yy, z + Math.sin(a2) * vr * a, -Math.cos(a2) * vr * 0.02, -(vy - G * a) * 0.02, -Math.sin(a2) * vr * 0.02, 0.01, 0.7);
        }
      }
      drops.end();
      if (look) drops.mat.uniforms.uCol.value.copy(U.uAmb.value).multiplyScalar(1.4);
    },
  };
});
