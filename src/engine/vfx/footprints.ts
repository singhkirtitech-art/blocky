// "footprints": small boot prints pressed into the snow, for "Don't Answer The Midnight Knock" (an old woman's boots:
// a rounded toe, a narrow waist, a separate heel). One InstancedMesh of flat quads lying on the snow; each quad's
// fragment shader works out the print's height field (a sunken sole with soft crumbling walls, a little rim of snow
// pushed up round it, more at the toe, chevron tread lugs and heel bars on the floor), bends the snow's normal with it,
// lets the rim on the moon's side shade the floor, and tints the floor a little bluer and darker than the snow round it
// (packed snow), so a trail reads at night both close up and from high on the hill (far away a print becomes a small
// blue-grey dash). Cheap enough for hundreds of trails (tens of thousands of prints).
//
// Prints can appear one at a time (a ghost walking: no one there, just the prints pressing in, each with a puff of
// powder) or all be there from the start (static trails). Everything is a pure function of the frame.
//
// The prints sit on the snow of the set they are in: on the street (setParams.snow) they follow the ground snow's height
// field (banks, track, drifts), on the chapel hill hillHeight(), anywhere else y (flat). Points given as [x, y, z] keep
// their own y.
//
// params (all optional except paths or crowd):
//   paths  [[[x, z], [x, z], ...], ...]  polylines, one per trail, walked from first point to last; a point may be [x, y, z].
//          A trail may also be an object { pts, appear, speed, both, stride, gauge, size, depth, old, start, end, seed }
//          overriding the defaults below for that trail.
//   y 0.35        snow top where there is no snow surface in the set (and with ground: "flat")
//   ground "auto" "auto" = follow the set's snow (street ground snow, hill); "flat" = everything at y
//   stride 1.6    distance between successive prints (left, right, left, ...) along the trail, studs
//   gauge 0.6     distance between the left and right feet's lines
//   size 1        print length = 1.0 * size studs (0.4 wide): small boots; 1.3 for a big man's boots
//   depth 0.15    how deep a fresh print is, studs
//   old 0         0 fresh, crisp prints .. 1 old prints half filled with new snow, soft-edged
//   both false    also walk back: a second line of prints coming back the other way beside the first
//   pair 0.85     (both) how far the way back runs beside the way there
//   pause 30      (both, animated) frames between arriving and the first print of the way back
//   appear        frame the first print appears; leave it out for trails that are there from the start
//   speed 2       prints per second (animated trails); 2 = a slow walk
//   press 3       frames a print takes to press in
//   puff 0.5      opacity of the little burst of powder as each print presses in (animated trails; 0 = none)
//   start 0, end  walk only part of the trail: from this distance along it to that one (studs)
//   tint "#a9bcdf" colour of the packed snow at the bottom of a print      color "#eef2f9" the snow round it
//   seed          a different seed gives different small jitters
//   crowd         { doors?: [[x, z], ...], z0: 30, z1: -150, every: 8.5, per: 2, x: 10, spread: 5, to: "chapel" | [x, z],
//                   appear?: frame, stagger: 60, speed: 2.4, size: [0.85, 1.3], seed }: trails from every door of the
//                   street (both rows; doors every `every` studs, or the listed ones) out into the street, up it to the
//                   foot of the chapel path, up the path and out onto the plateau edge (z 92..104). `per` trails a door.
//                   With `appear`, each trail starts within `stagger` frames of it.
//
// "frontDoor" (also here, because a model cannot see the frame): the frontDoor model, animated.
//   Any frontDoor params (color, sign, text, boards, snow, number, ...) plus
//   pos [x, y, z], rotY (degrees: 90 for the left row, -90 for the right row), scale
//   knocks [f, f, ...]   the ring is lifted and dropped: each frame listed is the moment it strikes (it lifts over the 7
//                        frames before). Three knocks a beat apart: [40, 52, 64].
//   pound [[f0, f1], ...] the door shakes in its frame between f0 and f1 (fists on the door): leaf, ring, flap, boards
//   open [[f, v], ...]   keyframes of the door's opening 0..1 (eased between); e.g. [[0, 0], [30, 0], [70, 1]]
//   letterbox [[f, v], ...]  keyframes of the flap 0..1
//   snowDrop f           the snow on the hood over the door slides off and falls at frame f (also falls on the first
//                        knock or pound when it is left out and snowDrop is not false)
//   lit [[f, v], ...]    keyframes of the hall light (0 off .. 1); with open: the light spills out as it opens
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import { frontDoorModel, smoothOpen, FRONT_DOOR, type FrontDoorParams } from "../models/frontDoor";
import { HILL, chapelPath, hillHeight } from "../sets/winterHill";
import { snow as snowMat } from "../models/mats";
import { disc, vfx } from "./index";

type P2 = [number, number] | [number, number, number];
type Trail = { pts: P2[]; appear?: number; speed?: number; both?: boolean; stride?: number; gauge?: number; size?: number; depth?: number; old?: number; start?: number; end?: number; seed?: number; pause?: number; pair?: number };
type Print = { x: number; y: number | null; z: number; yaw: number; side: number; size: number; depth: number; old: number; frame: number; rnd: number };

// ---------------------------------------------------------------- walking a trail
/** a polyline with its running length: the point and heading at a distance along it */
const polyline = (pts: P2[]) => {
  const P = pts.map((q) => (q.length === 3 ? { x: q[0], y: q[1] as number | null, z: q[2] } : { x: q[0], y: null as number | null, z: q[1] }));
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  const at = (s: number) => {
    let i = 1;
    while (i < P.length - 1 && S[i] < s) i++;
    const a = P[i - 1], b = P[i], L = Math.max(1e-6, S[i] - S[i - 1]), t = Math.min(1, Math.max(0, (s - S[i - 1]) / L));
    // heading smoothed over the corner: blend with the next segment near its start
    let hx = b.x - a.x, hz = b.z - a.z;
    if (i + 1 < P.length && t > 0.7) { const c = P[i + 1], u = (t - 0.7) / 0.3 * 0.5; hx = hx / L * (1 - u) + (c.x - b.x) / Math.max(1e-6, S[i + 1] - S[i]) * u; hz = hz / L * (1 - u) + (c.z - b.z) / Math.max(1e-6, S[i + 1] - S[i]) * u; }
    const y = a.y !== null && b.y !== null ? a.y + (b.y - a.y) * t : null;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y, h: Math.atan2(hx, hz) };
  };
  return { at, length: S[S.length - 1] };
};
/** the prints of one trail (and of its way back), in walking order, with the frame each one appears at */
const walk = (tr: Trail, d: Required<Omit<Trail, "pts" | "appear" | "end">> & { appear?: number; end?: number }, seedBase: number, out: Print[]) => {
  const o = { ...d, ...Object.fromEntries(Object.entries(tr).filter(([, v]) => v !== undefined)) } as typeof d & Trail;
  const r = rng(seedBase * 7919 + (o.seed ?? 0) * 131 + 17);
  const pl = polyline(o.pts);
  const s0 = Math.max(0, o.start ?? 0), s1 = Math.min(pl.length, o.end ?? pl.length);
  const sz = o.size, stride = o.stride * (0.9 + 0.2 * Math.min(1, sz)), gauge = o.gauge * sz;
  const step = (frame0: number, dir: 1 | -1, lateral: number) => {
    let s = dir > 0 ? s0 + 0.3 : s1 - 0.3, i = 0, foot = r() < 0.5 ? 1 : -1;
    const n = Math.max(1, Math.floor((s1 - s0 - 0.6) / stride) + 1);
    for (; i < n; i++, foot = -foot) {
      const q = pl.at(s), h = q.h + (dir < 0 ? Math.PI : 0);
      const rx = Math.cos(h), rz = -Math.sin(h); // the walker's right (x, z), for heading h measured from +z toward +x
      const lat = lateral + foot * gauge / 2 + (r() - 0.5) * 0.06 * sz;
      out.push({ x: q.x + rx * lat, y: q.y, z: q.z + rz * lat, yaw: h + foot * 0.12 + (r() - 0.5) * 0.12, side: foot, size: sz * (0.96 + 0.08 * r()),
        depth: o.depth * (0.85 + 0.3 * r()), old: o.old, frame: o.appear === undefined ? -1e9 : frame0 + (i * 30) / o.speed, rnd: r() });
      s += dir * stride * (0.94 + 0.12 * r());
      if ((dir > 0 && s > s1 - 0.2) || (dir < 0 && s < s0 + 0.2)) { i++; break; }
    }
    return frame0 + (i * 30) / o.speed;
  };
  const end = step(o.appear ?? 0, 1, o.both ? -o.pair / 2 : 0);
  if (o.both) step(end + o.pause, -1, -o.pair / 2);
};

// ---------------------------------------------------------------- the crowd: every door up to the chapel
type Crowd = { doors?: [number, number][]; z0?: number; z1?: number; every?: number; per?: number; x?: number; spread?: number; to?: "chapel" | [number, number];
  appear?: number; stagger?: number; speed?: number; size?: [number, number]; seed?: number };
const crowdTrails = (c: Crowd): Trail[] => {
  const r = rng(9001 + (c.seed ?? 0) * 31), X = c.x ?? 10, every = c.every ?? 8.5, z0 = c.z0 ?? 30, z1 = c.z1 ?? -150;
  const doors: [number, number][] = c.doors ?? [];
  if (!c.doors) for (const sx of [-1, 1]) for (let z = z0 - 3 - r() * 3; z > z1 + 2; z -= every * (0.8 + 0.4 * r())) doors.push([sx * X, z]);
  const path = chapelPath(), foot = path[0];
  const out: Trail[] = [];
  doors.forEach(([dx, dz], di) => {
    for (let k = 0; k < (c.per ?? 2); k++) {
      const sx = Math.sign(dx) || 1, lane = (r() - 0.5) * 2 * (c.spread ?? 5), wob = [r() * 6.28, r() * 6.28], pts: P2[] = [];
      // off the doorstep, out across the pavement into the street
      pts.push([dx - sx * 2.3, dz]);
      pts.push([dx - sx * 4.2, dz + 1.5 + r() * 1.5]);
      const zEnd = foot[2] - 3;
      for (let z = dz + 5; z < zEnd; z += 4) {
        const t = Math.min(1, (z - dz) / 12), w = Math.sin(z / 9 + wob[0]) * 0.9 + Math.sin(z / 3.7 + wob[1]) * 0.35;
        pts.push([lane * t + (dx - sx * 4.2) * (1 - t) + w * t, z]);
      }
      // up the path, keeping to a lane of it, then out onto the plateau
      const pl = (r() - 0.5) * 3.2;
      for (let i = 0; i < path.length; i += 3) {
        const a = path[i], b = path[Math.min(path.length - 1, i + 1)], hx = b[0] - a[0], hz = b[2] - a[2], L = Math.hypot(hx, hz) || 1;
        if (a[2] > HILL.crestZ + 1.5) break;
        pts.push([a[0] + (hz / L) * pl, a[2] - (hx / L) * pl]);
      }
      const dest: [number, number] = c.to && c.to !== "chapel" ? [c.to[0] + (r() - 0.5) * 6, c.to[1] + (r() - 0.5) * 4] : [(r() - 0.5) * 40, 93 + r() * 11];
      pts.push(dest);
      const sz = c.size ?? [0.85, 1.3];
      out.push({ pts, appear: c.appear === undefined ? undefined : c.appear + r() * (c.stagger ?? 60), speed: c.speed ?? 2.4, size: sz[0] + (sz[1] - sz[0]) * r(), seed: di * 7 + k });
    }
  });
  return out;
};

// ---------------------------------------------------------------- the snow surface under the prints
/** the street's ground snow ("ground snow" mesh, a regular grid): bilinear height lookup, or null outside it */
const gridOf = (m: THREE.Mesh) => {
  const pos = m.geometry.getAttribute("position") as THREE.BufferAttribute, n = pos.count;
  let nx = 1;
  while (nx < n && Math.abs(pos.getZ(nx) - pos.getZ(0)) < 1e-6) nx++;
  const nz = Math.floor(n / nx), xs = Float64Array.from({ length: nx }, (_, i) => pos.getX(i)), zs = Float64Array.from({ length: nz }, (_, j) => pos.getZ(j * nx));
  const find = (a: Float64Array, v: number) => { let lo = 0, hi = a.length - 1; if (v < a[lo] || v > a[hi]) return -1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (a[mid] <= v) lo = mid; else hi = mid; } return lo; };
  return (x: number, z: number): number | null => {
    const i = find(xs, x), j = find(zs, z);
    if (i < 0 || j < 0) return null;
    const tx = (x - xs[i]) / (xs[i + 1] - xs[i] || 1), tz = (z - zs[j]) / (zs[j + 1] - zs[j] || 1);
    const y = (ii: number, jj: number) => pos.getY(jj * nx + ii);
    return (y(i, j) * (1 - tx) + y(i + 1, j) * tx) * (1 - tz) + (y(i, j + 1) * (1 - tx) + y(i + 1, j + 1) * tx) * tz;
  };
};

// ---------------------------------------------------------------- the shader
const GLSL = /* glsl */ `
  float fpEll(vec2 p, vec2 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-4); }
  float fpBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  float fpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float fpNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fpHash(i), fpHash(i + vec2(1.0, 0.0)), f.x), mix(fpHash(i + vec2(0.0, 1.0)), fpHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float fpSmin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
  float fpSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
  // the outline of the boot's sole (print units: x across with the big toe side at +x, y along with the toe at +y)
  float fpSole(vec2 p, float rnd, float soft) {
    float fore = fpEll(p - vec2(0.03, 0.17), vec2(0.19, 0.3));
    float heel = fpBox(p - vec2(0.0, -0.335), vec2(0.14, 0.12), 0.07);
    float waist = fpSeg(p, vec2(0.0, -0.25), vec2(0.035, 0.02)) - 0.105;
    float s = fpSmin(fpSmin(fore, heel, 0.05), waist, 0.07);
    // crumbling edges: lumps broken off the wall, more round the toe where the boot lifted out
    s += (0.026 + 0.03 * soft) * (fpNoise(p * 13.0 + rnd * 31.0) - 0.5) + 0.016 * (fpNoise(p * 31.0 + rnd * 7.0) - 0.5);
    return s;
  }
  // the snow's height (print units, 0 = the untouched surface)
  float fpHeight(vec2 p, float D, float rnd, float old, float aa) {
    float wall = 0.018 + 0.05 * old + aa;
    float s = fpSole(p, rnd, old);
    float inside = 1.0 - smoothstep(-wall, wall * 0.7, s);
    float waist = 1.0 - 0.16 * exp(-pow((p.y + 0.09) / 0.08, 2.0));             // the waist carries no weight
    float h = -D * inside * waist * (1.0 - 0.15 * smoothstep(0.1, 0.45, p.y));     // the toe rolls out a little shallower
    float lip = D * (0.22 - 0.12 * old) * exp(-pow((s - wall * 1.4 - 0.02) / (0.04 + 0.03 * old), 2.0)) * (1.0 + 1.2 * smoothstep(0.05, 0.45, p.y));
    h += lip;
    // tread: chevron lugs under the forefoot, bars across the heel; gone when far away (aa) or filled in (old)
    float wob = 0.25 * (fpNoise(p * 9.0 + rnd * 13.0) - 0.5);
    float fore = smoothstep(-0.05, 0.05, p.y + 0.05), lugs = fract(p.y * 8.0 + abs(p.x - 0.03) * 3.5 + wob), bars = fract(p.y * 10.0 + wob);
    float t = fore * (smoothstep(0.3, 0.45, lugs) - smoothstep(0.65, 0.8, lugs)) + (1.0 - fore) * (smoothstep(0.3, 0.42, bars) - smoothstep(0.62, 0.74, bars));
    float floorK = 1.0 - smoothstep(-0.07, -0.025, s);                                // only on the floor, not up the walls
    h += D * 0.07 * (t - 0.5) * floorK * (1.0 - smoothstep(0.008, 0.025, aa)) * (1.0 - old) * (0.6 + 0.8 * fpNoise(p * 5.0 + rnd * 3.0));
    return h;
  }`;
const VERT_HEAD = /* glsl */ `
  attribute vec4 aFp;   // appear frame, side (+1 right foot / -1 left), random, old
  attribute float aFpD; // depth in print units
  uniform float uFpF, uFpPress; uniform vec3 uFpLight;
  varying vec2 vFpUv;
  varying vec2 vFpP; varying vec3 vFpT; varying vec3 vFpB; varying vec3 vFpN; varying vec3 vFpL; varying vec4 vFpA; varying float vFpK;`;
const FRAG_HEAD = /* glsl */ `
  uniform vec3 uFpTint, uFpShade; uniform float uFpTintK; uniform sampler2D uFpSnow; uniform float uFpUseSnow;
  varying vec2 vFpUv;
  varying vec2 vFpP; varying vec3 vFpT; varying vec3 vFpB; varying vec3 vFpN; varying vec3 vFpL; varying vec4 vFpA; varying float vFpK;
  ${GLSL}`;
const FRAG_BODY = /* glsl */ `
  {
    float side = vFpA.y, rnd = vFpA.z, old = vFpA.w, D = vFpA.x * vFpK;
    vec2 p = vec2(vFpP.x * side, vFpP.y);
    float aa = length(fwidth(vFpP));
    float e = max(0.006, aa * 0.5);
    float h0 = fpHeight(p, D, rnd, old, aa);
    float gx = (fpHeight(p + vec2(e, 0.0), D, rnd, old, aa) - fpHeight(p - vec2(e, 0.0), D, rnd, old, aa)) / (2.0 * e);
    float gy = (fpHeight(p + vec2(0.0, e), D, rnd, old, aa) - fpHeight(p - vec2(0.0, e), D, rnd, old, aa)) / (2.0 * e);
    normal = normalize(vFpN - side * gx * vFpT - gy * vFpB);
    // the rim on the light's side shades the floor: march toward the light over the height field
    vec2 lh = vec2(vFpL.x * side, vFpL.z); float lhl = max(length(lh), 1e-3); lh /= lhl;
    float tanE = vFpL.y / lhl, sh = 0.0;
    for (int i = 1; i <= 4; i++) {
      float t = 0.045 * float(i);
      sh = max(sh, smoothstep(0.0, 0.025, fpHeight(p + lh * t, D, rnd, old, aa) - (h0 + t * tanE)));
    }
    float wall = 0.018 + 0.05 * old + aa;
    float s = fpSole(p, rnd, old), inside = 1.0 - smoothstep(-wall, wall * 0.7, s);
    float depthK = clamp(-h0 / max(vFpA.x, 1e-4), 0.0, 1.0);
    // packed snow at the bottom: bluer and darker; darker still in the angle at the foot of the wall; far away the
    // whole print reads as a small blue-grey dash
    float far = smoothstep(0.015, 0.09, aa);
    vec3 col = mix(diffuseColor.rgb, texture2D(uFpSnow, vFpUv).rgb * 0.995, uFpUseSnow);
    col = mix(col, uFpTint, clamp(uFpTintK * (0.35 + 0.65 * depthK) * inside * (1.0 - 0.4 * old), 0.0, 1.0));
    col = mix(col, uFpShade, far * inside * 0.55 * vFpK * (1.0 - 0.5 * old));
    col *= 1.0 - 0.22 * inside * exp(-pow(s / 0.05, 2.0)) * (1.0 - old) * vFpK;
    col = mix(col, uFpShade, 0.55 * sh * inside * vFpK);
    diffuseColor.rgb = col;
    float edge = min(0.39 - abs(vFpP.x), 0.65 - abs(vFpP.y));               // never reach the quad's border
    diffuseColor.a *= (1.0 - smoothstep(wall * 1.2 + 0.04, wall * 1.2 + 0.11, s)) * smoothstep(0.0, 0.05, edge) * smoothstep(0.0, 0.25, vFpK);
    if (diffuseColor.a < 0.004) discard;
  }`;

const printMaterial = (p: Record<string, any>) => {
  const m = new THREE.MeshStandardMaterial({ color: p.color ?? "#eef2f9", roughness: 0.82, metalness: 0, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.emissive = new THREE.Color("#18202e"); // as the snow: it never goes fully black at night
  const U = { uFpF: { value: 0 }, uFpPress: { value: p.press ?? 3 }, uFpLight: { value: new THREE.Vector3(-0.35, 0.6, 0.8).normalize() },
    uFpTint: { value: new THREE.Color(p.tint ?? "#9fb2da") }, uFpShade: { value: new THREE.Color(p.shade ?? "#5f74a6") }, uFpTintK: { value: p.tintK ?? 0.85 },
    uFpSnow: { value: (snowMat() as THREE.MeshStandardMaterial).map }, uFpUseSnow: { value: p.color ? 0 : 1 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\n" + VERT_HEAD)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vFpP = position.xz; vFpA = vec4(aFpD, aFp.y, aFp.z, aFp.w);
        vFpK = clamp((uFpF - aFp.x) / uFpPress, 0.0, 1.0);
        {
          vec4 fpW = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            fpW = instanceMatrix * fpW;
          #endif
          fpW = modelMatrix * fpW;
          vFpUv = vec2(fpW.x + 0.6 * fpW.y, fpW.z - 0.8 * fpW.y) / 12.0;
        }
        if (uFpF < aFp.x) transformed = vec3(0.0);`)
      .replace("#include <defaultnormal_vertex>", `#include <defaultnormal_vertex>
        {
          mat3 fpIm = mat3(1.0);
          #ifdef USE_INSTANCING
            fpIm = mat3(instanceMatrix);
          #endif
          vFpT = normalize(normalMatrix * (fpIm * vec3(1.0, 0.0, 0.0)));
          vFpB = normalize(normalMatrix * (fpIm * vec3(0.0, 0.0, 1.0)));
          vFpN = normalize(normalMatrix * (fpIm * vec3(0.0, 1.0, 0.0)));
          vFpL = normalize(transpose(fpIm) * uFpLight);
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FRAG_HEAD)
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + FRAG_BODY);
  };
  m.customProgramCacheKey = () => "footprints2";
  return { m, U };
};

/** a quad lying flat (y up) covering a print and its rim, in print units: x across, z toward the toe */
const printQuad = () => { const g = new THREE.PlaneGeometry(0.78, 1.3, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, -0.01); return g; };

vfx.add("footprints", (p, seed) => {
  const defaults = { stride: p.stride ?? 1.6, gauge: p.gauge ?? 0.6, size: p.size ?? 1, depth: p.depth ?? 0.15, old: p.old ?? 0, both: !!p.both, speed: p.speed ?? 2,
    start: p.start ?? 0, end: p.end, seed: 0, pause: p.pause ?? 30, pair: p.pair ?? 0.85, appear: p.appear as number | undefined };
  const trails: Trail[] = [...((p.paths ?? p.trails ?? []) as (P2[] | Trail)[]).map((t) => (Array.isArray(t) ? { pts: t } : t)), ...(p.crowd ? crowdTrails(p.crowd) : [])];
  const prints: Print[] = [];
  trails.forEach((t, i) => { if (t.pts && t.pts.length > 1) walk(t, defaults as never, seed + i, prints); });
  const n = Math.max(1, prints.length), Y = p.y ?? 0.35, flat = p.ground === "flat";
  const { m, U } = printMaterial(p);
  const mesh = new THREE.InstancedMesh(printQuad(), m, n);
  mesh.count = prints.length; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.name = "footprints";
  const aFp = new Float32Array(n * 4), aFpD = new Float32Array(n);
  prints.forEach((q, i) => { aFp.set([q.frame, q.side, q.rnd, q.old], i * 4); aFpD[i] = q.depth / q.size; });
  mesh.geometry.setAttribute("aFp", new THREE.InstancedBufferAttribute(aFp, 4));
  mesh.geometry.setAttribute("aFpD", new THREE.InstancedBufferAttribute(aFpD, 1));
  // the little bursts of powder as animated prints press in
  const puffK = p.puff ?? 0.5, animated = prints.filter((q) => q.frame > -1e8);
  let puff: THREE.Points | null = null;
  const pu = { uF: { value: 0 }, uPx: { value: 960 }, uOpacity: { value: puffK }, uColor: { value: new THREE.Color(p.puffColor ?? "#e6edf9") }, uMap: { value: disc() } };
  if (puffK > 0 && animated.length) {
    const g = new THREE.BufferGeometry(), P = new Float32Array(animated.length * 3 * 3), A = new Float32Array(animated.length * 3 * 3);
    const r = rng(seed * 3 + 5);
    animated.forEach((q, i) => {
      for (let j = 0; j < 3; j++) {
        const k = i * 3 + j, along = (r() - 0.2) * 0.4 * q.size, out = (r() - 0.5) * 0.4 * q.size;
        P.set([q.x + Math.sin(q.yaw) * along + Math.cos(q.yaw) * out, 0, q.z + Math.cos(q.yaw) * along - Math.sin(q.yaw) * out], k * 3);
        A.set([q.frame + r() * 2, r(), q.size], k * 3);
      }
    });
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("aT", new THREE.BufferAttribute(A, 3));
    puff = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pu,
      vertexShader: /* glsl */ `
        attribute vec3 aT; uniform float uF, uPx; varying float vA;
        void main() {
          float t = (uF - aT.x) / 16.0;
          vec3 q = position + vec3((aT.y - 0.5) * 0.3 * t, 0.06 + 0.32 * sqrt(max(t, 0.0)) * aT.z, 0.0);
          vec4 mv = modelViewMatrix * vec4(q, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = (t < 0.0 || t > 1.0) ? 0.0 : smoothstep(0.0, 0.08, t) * (1.0 - t) * (1.0 - t) * (0.6 + 0.4 * aT.y);
          gl_PointSize = vA > 0.0 ? uPx * 0.5 * (0.22 + 0.55 * t) * aT.z * projectionMatrix[1][1] / max(-mv.z, 0.1) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity; varying float vA;
        void main() { float a = texture2D(uMap, gl_PointCoord).a * vA * uOpacity; if (a < 0.003) discard; gl_FragColor = vec4(uColor, a); }`,
    }));
    puff.frustumCulled = false; puff.renderOrder = 3;
    const vp = new THREE.Vector4();
    puff.onBeforeRender = (renderer) => { renderer.getCurrentViewport(vp); pu.uPx.value = vp.w > 0 ? vp.w : renderer.domElement.height; };
  }
  const g = new THREE.Group();
  g.add(mesh); if (puff) g.add(puff);
  // placed on the set's snow at the first frame (the set is built by then)
  let placed = false;
  const place = () => {
    let root: THREE.Object3D = g; while (root.parent) root = root.parent;
    let grid: ((x: number, z: number) => number | null) | null = null, key: THREE.DirectionalLight | null = null, hill = false;
    root.traverse((o) => {
      if (!grid && (o as THREE.Mesh).isMesh && o.name === "ground snow") grid = gridOf(o as THREE.Mesh);
      if (!key && (o as THREE.DirectionalLight).isDirectionalLight) key = o as THREE.DirectionalLight;
      if (/chapel|hill/i.test(o.name)) hill = true;
    });
    if (key) { const k = key as THREE.DirectionalLight; U.uFpLight.value.copy(k.position).sub(k.target.position).normalize(); }
    const height = (x: number, z: number) => {
      if (flat) return Y;
      const gy = grid ? (grid as (x: number, z: number) => number | null)(x, z) : null;
      const hy = hill || z > 36 ? hillHeight(x, z) : -Infinity;
      return Math.max(gy ?? (hill || z > 36 ? -Infinity : Y), hy, gy === null && hy === -Infinity ? Y : -Infinity);
    };
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Qy = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), S = new THREE.Vector3(), P = new THREE.Vector3();
    const ppos = puff ? (puff.geometry.getAttribute("position") as THREE.BufferAttribute) : null;
    let pi = 0;
    prints.forEach((q, i) => {
      const y = q.y ?? height(q.x, q.z), e = 0.35;
      if (q.y === null && !flat) nrm.set(height(q.x - e, q.z) - height(q.x + e, q.z), 2 * e, height(q.x, q.z - e) - height(q.x, q.z + e)).normalize(); else nrm.copy(up);
      Qy.setFromAxisAngle(up, q.yaw); Q.setFromUnitVectors(up, nrm).multiply(Qy);
      P.set(q.x, y + 0.004, q.z); S.setScalar(q.size);
      M.compose(P, Q, S); mesh.setMatrixAt(i, M);
      if (ppos && q.frame > -1e8) { for (let j = 0; j < 3; j++, pi++) ppos.setY(pi, y); }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (ppos) ppos.needsUpdate = true;
    placed = true;
  };
  return {
    object: g,
    update: (f) => {
      if (!placed) place();
      U.uFpF.value = f; pu.uF.value = f;
    },
  };
});

// ---------------------------------------------------------------- the front door, animated
/** keyframes [[f, v], ...] eased in and out between keys; the first key's value before it, the last's after */
const keyed = (keys: [number, number][] | undefined, f: number, dflt: number) => {
  if (!keys || !keys.length) return dflt;
  const k = [...keys].sort((a, b) => a[0] - b[0]);
  if (f <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (f < k[i][0]) { let u = (f - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); u = u * u * (3 - 2 * u); return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * u; }
  return k[k.length - 1][1];
};
/** the knocker ring's lift (0..1) at frame f for strikes at the listed frames: up over 7 frames, then a fast drop */
const knockLift = (knocks: number[], f: number) => {
  let v = 0;
  for (const k of knocks) {
    const d = f - k;
    if (d >= -7 && d < 0) v = Math.max(v, Math.sin(((d + 7) / 7) * Math.PI * 0.5) ** 0.7 * (d > -1.5 ? (-d) / 1.5 : 1));
    else if (d >= 0 && d < 6) v = Math.max(v, 0.12 * Math.exp(-d * 0.7) * Math.abs(Math.cos(d * 2.2))); // a little bounce off the stud
  }
  return Math.min(1, v);
};
vfx.add("frontDoor", (p, seed) => {
  const base: FrontDoorParams = { ...(p as FrontDoorParams) };
  const knocks: number[] = p.knocks ?? [], pound: [number, number][] = p.pound ?? [];
  const firstHit = Math.min(...knocks, ...pound.map((q) => q[0]), Infinity);
  const drop: number | null = p.snowDrop === false ? null : p.snowDrop ?? (Number.isFinite(firstHit) ? firstHit : null);
  const openKeys: [number, number][] | undefined = p.open && Array.isArray(p.open) ? p.open : undefined;
  const lbKeys: [number, number][] | undefined = Array.isArray(p.letterbox) ? p.letterbox : undefined;
  const litKeys: [number, number][] | undefined = Array.isArray(p.lit) ? p.lit : undefined;
  const lit0 = typeof p.lit === "number" ? p.lit : 1;
  // build with the door a little open when it opens at all, so its spot light casts shadows from the start
  const built = frontDoorModel({ ...base, open: openKeys ? Math.max(0.001, keyed(openKeys, 0, 0)) : typeof p.open === "number" ? p.open : 0,
    letterbox: 0, knock: 0, lit: litKeys ? Math.max(...litKeys.map((k) => k[1])) : lit0 }, seed);
  const root = built.object, g = new THREE.Group();
  g.add(root);
  g.position.set(...((p.pos ?? [0, 0, 0]) as [number, number, number]));
  g.rotation.y = ((p.rotY ?? 0) * Math.PI) / 180;
  g.scale.setScalar(p.scale ?? 1);
  const find = (n: string) => root.getObjectByName(n) ?? null;
  const leaf = find("leaf"), ring = find("knockerRing"), flap = find("letterboxFlap"), boards = find("boards");
  const fanSpill = find("fanSpill") as THREE.SpotLight | null;
  const hood = find("hoodSnow"), hallLight = find("hallLight") as THREE.PointLight | null, back = find("hallBack") as THREE.PointLight | null, spill = find("spill") as THREE.SpotLight | null;
  const leafRest = leaf ? leaf.position.clone() : null, boardsRest = boards ? boards.position.clone() : null;
  const I0 = { fan: fanSpill?.intensity ?? 0, hall: hallLight?.intensity ?? 0, back: back?.intensity ?? 0, spill: spill ? (spill.userData.full as number) ?? 0 : 0 };
  const litMax = litKeys ? Math.max(1e-3, ...litKeys.map((k) => k[1])) : 1;
  // the lumps of snow on the hood: where they start, a seeded fall for each
  const lumps = hood ? hood.children.map((c, i) => ({ o: c, p0: c.position.clone(), r0: c.rotation.clone(), vx: (hash01(i, seed) - 0.5) * 0.6, vz: 0.5 + hash01(i + 9, seed) * 0.6, spin: (hash01(i + 3, seed) - 0.5) * 6, delay: i * 1.5 })) : [];
  // a burst of powder where the snow lands on the step
  const powder = Array.from({ length: 10 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: disc(), color: "#e6edf8", transparent: true, depthWrite: false, opacity: 0 }));
    root.add(s);
    return { s, a: hash01(i + 40, seed) * Math.PI * 2, v: 0.6 + hash01(i + 60, seed) * 1.2, up: 0.4 + hash01(i + 80, seed) * 0.9 };
  });
  const top = lumps.length ? Math.max(...lumps.map((l) => l.p0.y)) : 0;
  const landAt = drop === null ? 0 : drop + 4 + Math.sqrt((2 * Math.max(0, top - FRONT_DOOR.STEP2 - 0.15)) / 32) * 30;
  // the snow breaks up as it goes over the edge: a shower of clods of all sizes and a veil of powder falling with them
  const hx = lumps.length ? Math.max(...lumps.map((l) => Math.abs(l.p0.x))) + 0.9 : 2;
  const snowM = snowMat();
  const clods = drop === null || !lumps.length ? [] : Array.from({ length: 40 }, (_, i) => {
    const r = rng(seed * 31 + i * 7), size = 0.035 + Math.pow(r(), 3) * 0.16;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), snowM);
    m.scale.set(1 + r() * 0.5, 0.6 + r() * 0.4, 1 + r() * 0.4); m.castShadow = true; m.visible = false;
    root.add(m);
    const x = (r() - 0.5) * 2 * hx, vz = 0.3 + r() * 1.1, delay = 2 + r() * 7 + Math.abs(x) * 0.8, y0 = top + (r() - 0.3) * 0.3;
    const tl = (fl: number) => Math.sqrt((2 * Math.max(0, y0 - fl)) / 32);
    // where it lands: the top step, the bottom step or the pavement in front of them
    let floor = FRONT_DOOR.STEP2, z = 0.4 + vz * tl(floor);
    if (z > 1.25) { floor = FRONT_DOOR.STEP1; z = 0.4 + vz * tl(floor); if (z > 2.1) floor = 0.12; }
    return { m, x, vx: (r() - 0.5) * 0.5, vz, delay, y0, floor: floor + size * 0.5, spin: (r() - 0.5) * 9 };
  });
  const veil = drop === null || !lumps.length ? [] : Array.from({ length: 14 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: disc(), color: "#e3eaf6", transparent: true, depthWrite: false, opacity: 0 }));
    root.add(s);
    return { s, x: (hash01(i + 120, seed) - 0.5) * 2 * hx * 0.8, h: hash01(i + 140, seed), d: 3 + hash01(i + 160, seed) * 10 };
  });
  const D2R = Math.PI / 180;
  return {
    object: g,
    update: (f) => {
      const shake = pound.some(([a, b]) => f >= a && f <= b) ? 1 : 0;
      const jit = (k: number) => (hash01(Math.floor(f) * 13 + k, seed) - 0.5) * 2;
      const o = openKeys ? keyed(openKeys, f, 0) : typeof p.open === "number" ? p.open : 0;
      if (leaf && leafRest) {
        leaf.rotation.y = o * 95 * D2R + shake * 0.006 * jit(1);
        leaf.position.copy(leafRest);
        if (shake) leaf.position.z += 0.012 * jit(2);
      }
      if (ring) ring.rotation.x = -(knockLift(knocks, f) + shake * 0.25 * Math.abs(jit(3))) * 70 * D2R;
      if (flap) flap.rotation.x = -(lbKeys ? keyed(lbKeys, f, 0) : typeof p.letterbox === "number" ? p.letterbox : 0) * 75 * D2R - shake * 0.12 * Math.abs(jit(4));
      if (boards && boardsRest) { boards.position.copy(boardsRest); if (shake) { boards.position.z += 0.02 * jit(5); boards.position.x += 0.01 * jit(6); } }
      const L = (litKeys ? keyed(litKeys, f, 0) : lit0) / (litKeys ? litMax : 1);
      if (hallLight) hallLight.intensity = I0.hall * L;
      if (back) back.intensity = I0.back * L;
      if (fanSpill) fanSpill.intensity = I0.fan * L;
      if (spill) spill.intensity = I0.spill * L * smoothOpen(o);
      // the hood's snow slides off and drops past the door onto the step
      if (drop !== null) for (const l of lumps) {
        // the drift on the hood slides forward a little, then is gone (it has broken into the clods below)
        const t = f - drop - l.delay;
        l.o.position.copy(l.p0); l.o.rotation.copy(l.r0);
        if (t > 0) { l.o.position.z += Math.min(1, t / 4) * 0.25; l.o.position.y -= Math.min(1, t / 4) * 0.08; }
        l.o.visible = t < 4;
      }
      for (const c of clods) {
        const t = (f - drop! - c.delay) / 30;
        if (t <= 0) { c.m.visible = false; continue; }
        const y = Math.max(c.y0 - 16 * t * t, c.floor), tl = Math.sqrt((2 * (c.y0 - c.floor)) / 32), tc = Math.min(t, tl);
        c.m.position.set(c.x + c.vx * tc, y, 0.4 + c.vz * tc);
        c.m.rotation.set(c.spin * tc, c.spin * 0.7 * tc, 0);
        c.m.visible = true;
      }
      for (const v of veil) {
        const t = drop === null ? -1 : (f - drop - v.d) / 30;
        if (t <= 0 || t > 1.4) { v.s.material.opacity = 0; continue; }
        const y = Math.max(top - 14 * t * t * (0.6 + 0.4 * v.h), FRONT_DOOR.STEP2 + 0.4);
        v.s.position.set(v.x, y, 0.5 + t * 0.9);
        v.s.scale.set(0.35 + 0.8 * t, 0.7 + 1.3 * t, 1);
        v.s.material.opacity = 0.14 * Math.min(1, t * 6) * Math.max(0, 1 - t / 1.4);
      }
      for (const q of powder) {
        const t = drop === null ? -1 : (f - landAt) / 26;
        if (t < 0 || t > 1) { q.s.material.opacity = 0; continue; }
        q.s.position.set(Math.cos(q.a) * q.v * Math.sqrt(t) * 1.4, FRONT_DOOR.STEP2 + 0.25 + q.up * Math.sqrt(t), 1.2 + Math.sin(q.a) * q.v * Math.sqrt(t) * 0.8);
        q.s.scale.setScalar(0.4 + 1.1 * t);
        q.s.material.opacity = 0.32 * Math.min(1, t * 8) * (1 - t) * (1 - t);
      }
    },
  };
});
