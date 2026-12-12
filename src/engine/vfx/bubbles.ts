// Pip's bubbles ("Dragons Hatch On Birthdays"): soap bubbles that never pop.
//
// The look: a thin soap film. Its colour is real thin-film interference, summed over 16 wavelengths, for a film
// whose thickness swirls and drains (thin at the top, thick at the bottom), so rainbow bands drift over the
// surface. The film reflects the world (the sky dome, the key light, the street's facades and lit windows, or the
// walls and window of a room) with Fresnel: clear in the middle, bright at the rim. The shape wobbles (three slow
// shape modes), stretches a little along its motion, can be dented by a poke and springs back. Big ones (3 studs
// across and up) stay round: a gentle heave, a small sag with passengers, a brief squash when they settle onto a stop
// (the scoop) and a stretch as they lift off; they always show a soft window highlight (and its dimmer mirror low on
// the far wall) and a bright, rainbow-edged rim. At night a `glow` (0..1) gives it a soft pale fill and a brighter
// rim, and the warm town lights catch its underside, so far away a sky full of them reads as pale moons.
//
// Everything is a pure function of the frame. One InstancedMesh pair (inside, then outside of the film) per level of
// detail: "hero" (items), "small" (bursts, room) and "sky" (the night sky of moons).
//
// vfx "bubbles" params (sizes are diameters in studs, frames are the shot's local frames):
//   items: [{ f0, from, dir, size, grow, path: [{f, pos: [x,y,z], stop}], ease, pos, wobble, glow, floor, cargo, poke,
//             rise, sway, drift, spin, film, opacity, squash, scoop, jolts, shine, seed }]
//     f0      frame it is born (absent: it is already there, full size, from the first frame)
//     from    where it is born: a point [x,y,z] ON ITS SURFACE (the centre ends up `size`/2 along dir from it), or a
//             dragon's nose: "pip" (also "pip:mouth", "hugo", ...); without from it swells in place round pos. Its surface
//             touches the nose while it swells (following the nose as the head moves), then it lets go. dir = the way
//             it swells out (default: along the snout, tipped up; [0,1,0] for a fixed point)
//     size    diameter (tiny 0.15, grape 0.4, car 8-10, house 20-25); grow = frames to swell (default 8 + 8 sqrt(size))
//     path    keys of the CENTRE after it has swollen. ease "ease" (default): a smooth curve through the keys that
//             starts from rest, settles at the last key and stops dead at keys marked stop: true; "linear": straight
//             lines, exactly like an actor's path. No path: it drifts up (rise, studs/s, 0.3) and sways (sway, studs)
//             plus drift [vx,vy,vz] per second, easing in after it lets go
//     pos     a fixed centre (no path, no drift): pos + a gentle bob
//     wobble  shape wobble, fraction of the radius (default 0.022; moving faster wobbles and stretches more)
//     glow    0..1 night glow (default: the effect's glow)
//     floor   where passengers stand, as a fraction of the radius below the centre (cargo default 0.8; 0.75 for
//             actors, see PASSENGERS). The bubble stays a round sphere: there is no visible floor
//     squash  the steady sag, fraction of the radius (0.025 with cargo or floor, else 0); scoop: the squash when it
//             settles onto a stop key (0.08; it stretches up 0.6 x that as it leaves the stop; 0 = none);
//             jolts: [{f, amount}] extra squashes (> 0 flatter, < 0 taller), e.g. as a followed actor lifts off.
//             The total stays within 10%; each one springs back over about 20 frames
//     shine   the window highlight and bright rim (default 1 at 3 studs across and up, else 0)
//     cargo   model(s) riding inside: {model, params, offset (or pos): [x,y,z] from the centre (default: on the floor),
//             rotY, scale, seed} (e.g. {"model": "cat"}, {"model": "familyGroup", "params": {"count": 3}}: its people
//             sway and one waves)
//     poke    {f, at: [x,y,z] | dir: [x,y,z], depth (studs, 0.35 x radius), press (8 frames), hold (18)}: dents in round
//             the tip, holds, springs back with a round overshoot and wobbles. Never pops.
//   burst | bursts: {f0, from (point or "pip"), dir, count (18), sizes: [min,max] (0.05..0.4), spread (deg, 40),
//             speed (studs/s, 3.2), dur (frames the sneeze lasts, 5), drag (s, 0.38), rise (0.12), glow, seed} — a
//             sneeze spray: they leave the nose over `dur` frames, fly out in a cone, slow down and drift up
//   room:   {count (60), box: [w,h,d] round centre: [x,y,z] (or box: [[x0,y0,z0],[x1,y1,z1]]), sizes: [min,max] (0.2..1.6), from (point or "pip"), f0, fill
//             (frames, 90), glow, seed} — bubbles hanging and bobbing about a room; with from + f0 they stream out of
//             `from` and spread to their places over `fill` frames
//   sky:    {count (120), area: [x0,x1,z0,z1], height: [y0,y1] (35..100), sizes: [min,max] (3..10), glow (1),
//             drift: [vx,vz] studs/s ([0.15,-0.05]), halo (0.28), seed} — the night sky full of "little moons"
//             (area may also be the corners [[x0,y0,z0],[x1,y1,z1]], heights included)
//   poke    (top level) a poke for the first item, as an item's poke
//   rig     the params of the dragon whose nose is `from` (the same as its "dragon" effect, without fOffset): with it,
//           where the nose was at earlier frames (the sneeze spray, the moment a bubble lets go) is exact even while
//           the head moves; without it the nose is taken where it is now. List the dragon effect before this one.
//   glow (0), glowColor ("#fff2dc"), env: {kind: "open"|"street"|"room", ...} (see ENV below), boost (film strength,
//   2), t0 (frames: the effect's clock runs ahead, to carry a bubble on across a cut)
//
// ENV (what the film reflects; the sky colours, key light, fog and up to 4 point lights are read from the scene):
//   "open" (default): the sky dome and the ground (on the hill, in the air)
//   "street": the townhouse street: facades at x = ±halfWidth (10), roofs about `roof` (17) high, houses `house` (7)
//             long, lit windows at night
//   "room": a box room: box [x0,y0,z0,x1,y1,z1] (default the kitchen), wall/floor/ceiling colours, a bright window
//             on the -x wall at window [z0,z1,y0,y1]; bright (0.45) dims the room's reflection
//
// PASSENGERS: people ride a bubble as story actors (their own clips and faces); two ways to keep them together:
//   (A) the bubble leads: for a bubble centre (x, y, z) the actor stands at pos [x + dx, z + dz], y = y - floor * size / 2
//       (floor 0.75, dx and dz within about 0.5 x radius). Actor paths are straight between keys, so sample the
//       bubble's eased path every 2 frames into actor keys (pathAt here; bubpath.rider_path in Python), or give the
//       bubble ease "linear" and the actors the same keys.
//   (B) the actors lead: give the effect "follow": <actor index> (the reel moves the whole effect with that actor's
//       path, from where the actor starts) and the bubble a fixed pos round them (or a path for the scoop, that ends
//       before they move); add a jolt where they lift off.
//   Keep the actors' yaw fixed so they don't turn to face the way they float.

import * as THREE from "three";
import { vfx } from "./index";
import { hash01, rng } from "../core/rng";
import { models } from "../models";
import { buildDragon } from "./dragon";

type V3 = [number, number, number];
type Key = { f: number; pos: V3; stop?: boolean };
type Cargo = { model: string; params?: Record<string, unknown>; offset?: V3; pos?: V3; rotY?: number; scale?: number; seed?: number };
type Poke = { f: number; at?: V3; dir?: V3; depth?: number; press?: number; hold?: number };
type Item = {
  f0?: number; from?: V3 | string; dir?: V3; size?: number; grow?: number; path?: Key[]; ease?: "ease" | "linear"; pos?: V3;
  wobble?: number; glow?: number; floor?: number; cargo?: Cargo | Cargo[]; poke?: Poke; rise?: number; sway?: number;
  drift?: V3; spin?: number; film?: number; opacity?: number; seed?: number;
  squash?: number; scoop?: number; jolts?: { f: number; amount?: number }[]; shine?: number;
};
type Burst = { f0?: number; from?: V3 | string; dir?: V3; count?: number; sizes?: [number, number]; spread?: number; speed?: number; dur?: number; drag?: number; rise?: number; glow?: number; seed?: number };
type Room = { count?: number; box?: V3; centre?: V3; sizes?: [number, number]; from?: V3 | string; f0?: number; fill?: number; glow?: number; seed?: number };
type Sky = { count?: number; area?: [number, number, number, number]; height?: [number, number]; sizes?: [number, number]; glow?: number; drift?: [number, number]; halo?: number; seed?: number };
type Env = { kind?: "open" | "street" | "room"; halfWidth?: number; roof?: number; house?: number; box?: [number, number, number, number, number, number];
  wall?: string; floor?: string; ceiling?: string; window?: [number, number, number, number]; windowColor?: string; bright?: number };

/** one bubble's state at a frame: what the shader needs */
type State = { c: THREE.Vector3; r: number; seed: number; wob: number; rate: number; sq: number; poke: THREE.Vector4;
  glow: number; op: number; film: number; jig: number; stretch: THREE.Vector3; spin: number; shine: number };

// ---------------------------------------------------------------- spectral weights: CIE 1931 (multi-lobe fit) -> linear sRGB
const SPEC_N = 16;
const SPECTRUM = (() => {
  const g = (x: number, mu: number, s1: number, s2: number) => { const t = (x - mu) / (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
  const out: THREE.Vector3[] = [], sum = new THREE.Vector3();
  for (let i = 0; i < SPEC_N; i++) {
    const l = 400 + i * 20;
    const X = 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const Y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    const Z = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
    const v = new THREE.Vector3(3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z);
    out.push(v); sum.add(v);
  }
  for (const v of out) v.divide(sum); // a flat spectrum sums to white
  return out;
})();

// ---------------------------------------------------------------- shaders
const VERT = /* glsl */ `
  attribute vec4 aA; // seed, wobble (fraction of radius), wobble rate (rad/s), squash (> 0 flatter, < 0 taller; a few %)
  attribute vec4 aB; // poke direction, dent depth (fraction of radius; < 0 bulges out)
  attribute vec4 aC; // glow, opacity, film shift (nm), jiggle
  attribute vec4 aD; // stretch axis x amount, pattern spin
  attribute vec4 aE; // shine (the big bubbles' window highlight and bright rim)
  uniform float uT;
  varying vec3 vW; varying vec3 vN; varying vec3 vO; varying vec4 vC; varying float vSeed; varying float vSpin; varying float vAng; varying float vShine;
  float P2(float x) { return 1.5 * x * x - 0.5; }
  float P3(float x) { return 2.5 * x * x * x - 1.5 * x; }
  vec3 ax(float s, float k) { return normalize(vec3(sin(s * 12.989 + k), sin(s * 78.233 + 2.1 * k), sin(s * 37.719 + 3.7 * k))); }
  vec3 shape(vec3 n) {
    float s = aA.x, t = uT * aA.z;
    float w = sin(t + s * 6.283) * P2(dot(n, ax(s, 1.0)))
            + 0.7 * sin(t * 1.37 + s * 3.1) * P2(dot(n, ax(s, 2.0)))
            + 0.45 * sin(t * 1.81 + s * 5.3) * P3(dot(n, ax(s, 3.0)));
    float j = aC.w * (sin(uT * 8.0 + s * 4.0) * P2(dot(n, ax(s, 4.0))) + 0.6 * sin(uT * 11.0 + s) * P3(dot(n, ax(s, 5.0))));
    float r = 1.0 + aA.y * w + j;
    float a = max(0.0, 1.0 - dot(n, aB.xyz));
    float dn = max(aB.w, 0.0), bu = max(-aB.w, 0.0);
    r -= dn * (0.68 * exp(-a / 0.026) + 0.32 * exp(-a / 0.14));     // the dent: a sharp dimple in a soft shoulder
    r += bu * 0.7 * exp(-a / 0.24);                                  // springing back it overshoots into a broad, round swell
    r += dn * 0.045 - bu * 0.03;                                     // the rest bulges (or pulls in) a little
    vec3 p = n * r;
    float sl = length(aD.xyz);
    if (sl > 1e-4) { vec3 sd = aD.xyz / sl; float along = dot(p, sd); p += sd * along * sl - (p - sd * along) * sl * 0.45; }
    float sq = aA.w; // an even squash (volume kept): flatter when > 0, taller when < 0; always a round bubble
    p.y *= 1.0 - sq; p.xz *= 1.0 + 0.5 * sq;
    return p;
  }
  void main() {
    vec3 n = normalize(position);
    vec3 up = abs(n.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 t1 = normalize(cross(n, up)), t2 = cross(n, t1);
    float e = 0.006;
    vec3 p0 = shape(n), p1 = shape(normalize(n + e * t1)), p2 = shape(normalize(n + e * t2));
    vec3 N = normalize(cross(p1 - p0, p2 - p0));
    mat4 M = modelMatrix;
    #ifdef USE_INSTANCING
      M = M * instanceMatrix;
    #endif
    vec4 w = M * vec4(p0, 1.0);
    vW = w.xyz; vN = normalize(mat3(M) * N); vO = n; vC = aC; vSeed = aA.x; vSpin = aD.w; vShine = aE.x;
    vec3 ctr = (M * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vAng = length(mat3(M)[0]) / max(0.01, distance(cameraPosition, ctr)); // angular radius: small far bubbles fill in as moons
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAG = /* glsl */ `
  uniform float uT, uBoost, uSide, uFogD, uUnder, uCover, uEnvK;
  uniform vec3 uSpec[${SPEC_N}];
  uniform vec3 uSkyTop, uSkyHor, uHaze, uCloud, uGround, uKeyDir, uKeyCol, uWarm, uRimCol, uGlowCol;
  uniform int uEnv;
  uniform vec4 uStreet; // half width, roof height, lit fraction, house length
  uniform vec3 uBoxMin, uBoxMax, uWall, uFloorC, uCeil, uWinC;
  uniform vec4 uWin;    // window on the -x wall: z0, z1, y0, y1
  uniform vec3 uPL[4]; uniform vec3 uPLc[4];
  varying vec3 vW; varying vec3 vN; varying vec3 vO; varying vec4 vC; varying float vSeed; varying float vSpin; varying float vAng; varying float vShine;

  float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.02 + 7.13; a *= 0.5; } return s / 0.9375; }

  // film thickness (nm): drains thin at the top, swirls and flows
  float filmD() {
    vec3 o = vO;
    float a = uT * 0.12 * vSpin;
    o.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * o.xz;
    vec3 q = o * 1.6 + vec3(vSeed * 17.0, vSeed * 5.0, 0.0);
    vec3 w = vec3(fbm(q + vec3(0.0, uT * 0.06, 0.0)), fbm(q + vec3(5.2, 1.3 - uT * 0.05, 2.8)), fbm(q + vec3(9.1, 4.7, uT * 0.05)));
    float n = fbm(q * 1.25 + 2.4 * w + vec3(0.0, -uT * 0.1, 0.0));
    float drain = smoothstep(-1.0, 1.0, vO.y + 0.25 * (w.x - 0.5));
    return max(20.0, mix(660.0, 190.0, drain) + 420.0 * (n - 0.5) + vC.z);
  }
  // reflectance of a soap film (n = 1.33) of thickness d, both polarisations, Airy sum, 16 wavelengths -> linear RGB
  vec3 film(float d, float cosI) {
    const float n = 1.33;
    float sin2 = 1.0 - cosI * cosI, cosT = sqrt(max(0.0, 1.0 - sin2 / (n * n)));
    float rs = (cosI - n * cosT) / (cosI + n * cosT), rp = (n * cosI - cosT) / (n * cosI + cosT);
    float s2 = rs * rs, p2 = rp * rp;
    vec3 c = vec3(0.0);
    for (int i = 0; i < ${SPEC_N}; i++) {
      float l = 400.0 + float(i) * 20.0, cd = cos(12.566 * n * d * cosT / l);
      float Rs = 2.0 * s2 * (1.0 - cd) / (1.0 + s2 * s2 - 2.0 * s2 * cd);
      float Rp = 2.0 * p2 * (1.0 - cd) / (1.0 + p2 * p2 - 2.0 * p2 * cd);
      c += 0.5 * (Rs + Rp) * uSpec[i];
    }
    return max(c, vec3(0.0));
  }
  vec3 facade(float k) {
    return k < 0.2 ? vec3(0.42, 0.16, 0.10) : k < 0.4 ? vec3(0.62, 0.52, 0.36) : k < 0.6 ? vec3(0.30, 0.33, 0.40) : k < 0.8 ? vec3(0.58, 0.32, 0.26) : vec3(0.50, 0.46, 0.36);
  }
  float gFar = 0.0;
  vec3 env(vec3 P, vec3 R) {
    float el = R.y;
    vec3 sky = mix(uSkyHor, uSkyTop, smoothstep(0.0, 0.55, el));
    sky = mix(sky, uHaze, (1.0 - smoothstep(0.0, 0.14, el)) * 0.6);
    float cl = smoothstep(0.45, 0.75, n3(vec3(R.xz / max(0.15, el) * 1.3, 2.0))) * uCover * smoothstep(0.0, 0.2, el);
    sky = mix(sky, uCloud, cl * 0.6);
    vec3 c = el > -0.01 ? sky : uGround * (0.5 + 0.5 * smoothstep(-0.7, 0.0, el));
    if (uEnv == 1) {
      float sx = R.x >= 0.0 ? 1.0 : -1.0;
      float t = (sx * uStreet.x - P.x) / (sx * max(abs(R.x), 1e-4));
      vec3 H = P + R * t;
      float house = floor(H.z / uStreet.w + (sx > 0.0 ? 0.37 : 0.0));
      float hk = h21(vec2(house, sx * 3.7));
      float roof = uStreet.y * (0.82 + 0.36 * hk);
      if (t > 0.0 && H.y < roof && H.y > 0.0) {
        float facing = max(0.0, dot(vec3(-sx, 0.0, 0.0), uKeyDir));
        vec3 wall = facade(hk) * (uSkyTop * 0.55 + uKeyCol * facing * 0.3 + uSkyHor * 0.25);
        vec2 g = vec2(H.z / 2.4, (H.y - 1.0) / 3.5), f = fract(g);
        float win = step(0.28, f.x) * step(f.x, 0.72) * step(0.22, f.y) * step(f.y, 0.86);
        float on = step(1.0 - uStreet.z, h21(floor(g) + vec2(house * 3.1, sx * 7.0)));
        wall = mix(wall, mix(uSkyHor * 0.25, uWarm, on), win);
        float roofLine = smoothstep(roof - 0.6, roof, H.y);
        c = mix(wall, wall * 0.5, roofLine);
      }
    } else if (uEnv == 2) {
      vec3 Rs = R + vec3(1e-5);
      vec3 tA = (uBoxMin - P) / Rs, tB = (uBoxMax - P) / Rs, tf = max(tA, tB);
      float t = min(min(tf.x, tf.y), tf.z);
      vec3 H = P + R * t;
      vec3 base = uWall * (0.75 + 0.25 * smoothstep(0.0, uBoxMax.y, H.y));
      if (t == tf.y) base = R.y > 0.0 ? uCeil : uFloorC;
      base *= uEnvK;                                   // the room's surfaces are lit, not lights: keep them dim
      if (t == tf.x && R.x < 0.0 && H.z > uWin.x && H.z < uWin.y && H.y > uWin.z && H.y < uWin.w) {
        vec2 q = vec2((H.z - uWin.x) / (uWin.y - uWin.x), (H.y - uWin.z) / (uWin.w - uWin.z));
        float pane = step(abs(fract(q.x * 2.0) - 0.5) * 2.0, 0.9) * step(abs(fract(q.y * 3.0) - 0.5) * 2.0, 0.9);
        base = mix(uWall * uEnvK * 0.5, uWinC, pane);   // a bright window with glazing bars
      }
      c = base;
    }
    float s = max(dot(R, uKeyDir), 0.0);
    c += uKeyCol * (min(pow(s, 1400.0) * 26.0, mix(12.0, 1.5, gFar)) + pow(s, 90.0) * mix(0.3, 0.12, gFar)); // far away a sharp glint would bloom into a blob
    for (int i = 0; i < 4; i++) {
      vec3 L = uPL[i] - P; float dl = max(length(L), 0.5);
      float sp = max(dot(R, L / dl), 0.0);
      c += uPLc[i] * (pow(sp, 900.0) * 6.0 + pow(sp, 60.0) * 0.12) / (1.0 + dl * 0.05);
    }
    c += uWarm * uUnder * 0.22 * (1.0 - smoothstep(-0.5, 0.05, el)); // the lit town below
    return c;
  }
  void main() {
    vec3 V = normalize(cameraPosition - vW);
    // the inside of the far wall faces the viewer: flip its normal (a BackSide material is drawn with the winding flipped,
    // so gl_FrontFacing is true there and FLIP_SIDED is defined)
    float fd = gl_FrontFacing ? 1.0 : -1.0;
    #ifdef FLIP_SIDED
      fd = -fd;
    #endif
    vec3 N = normalize(vN) * fd;
    float cosI = clamp(dot(N, V), 0.0, 1.0);
    float far = 1.0 - smoothstep(0.012, 0.08, vAng);               // up close the middle stays clear; far away the disc fills in
    gFar = far;
    vec3 F = film(filmD(), max(cosI, 0.03));
    float edge = pow(1.0 - cosI, 3.0);
    float k = mix(1.1, uBoost, 1.0 - smoothstep(0.55, 0.98, cosI)); // the middle stays clear, the colours gather in a ring
    vec3 Fb = min(F * mix(k, 1.0, edge), vec3(1.0));
    vec3 Rw = reflect(-V, N);
    vec3 E = env(vW, Rw);
    vec3 col = E * Fb + uRimCol * pow(1.0 - cosI, 6.0) * 0.35;
    float a = clamp((Fb.r + Fb.g + Fb.b) / 3.0, 0.0, 1.0);
    vec3 hue = F / max(1e-4, (F.r + F.g + F.b) / 3.0);
    float sh = vShine * (1.0 - far);
    if (sh > 0.001) {
      // a big bubble always shows where it is: a soft window highlight up and to the left (seen in the near film; the
      // inside of the far wall mirrors it, dimmer, low on the right), and a bright, rainbow-edged rim
      vec3 Rv = (viewMatrix * vec4(Rw, 0.0)).xyz, H = normalize(vec3(-0.5, 0.62, 0.6));
      vec3 hx = normalize(vec3(H.z, 0.0, -H.x)), hy = cross(H, hx);
      float du = dot(Rv, hx), dv = dot(Rv, hy), q = pow(pow(abs(du) / 0.2, 4.0) + pow(abs(dv - 0.01) / 0.14, 4.0), 0.25);
      float hi = (1.0 - smoothstep(0.7, 1.0, q)) * step(0.0, dot(Rv, H));
      float dot2 = 1.0 - smoothstep(0.6, 1.0, length(vec2(du + 0.25, dv + 0.14)) / 0.05);   // and a small round one beside it
      hi = max(hi, dot2 * 0.75) * (uSide < 0.9 ? 0.3 : 1.0);
      vec3 hc = vec3(1.0, 0.985, 0.96) * mix(vec3(1.0), clamp(hue, 0.0, 2.0), 0.18);
      col += hc * hi * sh * 1.15;
      a = max(a, hi * sh * 0.18);
      col += mix(vec3(1.0), clamp(hue, 0.0, 2.0), 0.55) * pow(1.0 - cosI, 3.5) * sh * (uSide < 0.9 ? 0.12 : 0.42);
    }
    float g = vC.x;
    float fill = mix(0.025, 0.2, far);
    vec3 glow = uGlowCol * g * (fill + mix(0.6, 0.42, far) * pow(1.0 - cosI, mix(2.4, 3.4, sh))) * mix(vec3(1.0), clamp(hue, 0.0, 2.0), 0.4);
    glow += uWarm * g * mix(0.14, 0.24, far) * (1.0 - smoothstep(-0.9, 0.1, normalize(vN).y)) * (fill + pow(1.0 - cosI, 1.5));
    vec3 dv = vW - cameraPosition;
    float fog = exp(-uFogD * uFogD * dot(dv, dv));
    float op = vC.y * uSide;
    col *= fog * op; a *= fog * op; glow *= sqrt(fog) * op;
    gl_FragColor = vec4(col + glow, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ---------------------------------------------------------------- the instanced film
const lin = (hex: string) => new THREE.Color(hex);
type Uniforms = Record<string, THREE.IUniform>;
const makeUniforms = (p: Record<string, any>): Uniforms => {
  const env: Env = p.env ?? {}, box = env.box ?? [-15, 0, -11, 15, 11.5, 30], win = env.window ?? [-8, -3, 6, 9.8];
  return {
    uT: { value: 0 }, uBoost: { value: p.boost ?? 2.0 }, uFogD: { value: 0 }, uUnder: { value: 0 }, uCover: { value: 0 },
    uSpec: { value: SPECTRUM },
    uSkyTop: { value: lin("#8fb4e6") }, uSkyHor: { value: lin("#dfeaf8") }, uHaze: { value: lin("#e8eef6") }, uCloud: { value: lin("#ffffff") },
    uGround: { value: lin("#6a6460") }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Color(0, 0, 0) },
    uWarm: { value: lin("#ffb860").multiplyScalar(1.6) }, uRimCol: { value: lin("#ffffff") }, uGlowCol: { value: lin(p.glowColor ?? "#fff2dc") },
    uEnv: { value: env.kind === "street" ? 1 : env.kind === "room" ? 2 : 0 },
    uStreet: { value: new THREE.Vector4(env.halfWidth ?? 10, env.roof ?? 17, 0, env.house ?? 7) },
    uBoxMin: { value: new THREE.Vector3(box[0], box[1], box[2]) }, uBoxMax: { value: new THREE.Vector3(box[3], box[4], box[5]) },
    uWall: { value: lin(env.wall ?? "#a8927e") }, uFloorC: { value: lin(env.floor ?? "#8a7a6a") }, uCeil: { value: lin(env.ceiling ?? "#b4b0aa") },
    uWinC: { value: lin(env.windowColor ?? "#eef4ff").multiplyScalar(2.2) }, uWin: { value: new THREE.Vector4(...win) },
    uPL: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -1000, 0)) }, uPLc: { value: [0, 1, 2, 3].map(() => new THREE.Color(0, 0, 0)) },
    uSide: { value: 1 }, uEnvK: { value: env.bright ?? 0.45 },
  };
};
const material = (u: Uniforms, side: THREE.Side) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: FRAG, side, transparent: true, depthWrite: false, fog: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  uniforms: { ...u, uSide: { value: side === THREE.BackSide ? 0.8 : 1 } },
});

class Film {
  readonly back: THREE.InstancedMesh; readonly front: THREE.InstancedMesh;
  private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private d: THREE.InstancedBufferAttribute; private e: THREE.InstancedBufferAttribute;
  constructor(readonly max: number, seg: number, u: Uniforms, order: number) {
    const geo = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75));
    const mk = () => new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.a = mk(); this.b = mk(); this.c = mk(); this.d = mk(); this.e = mk();
    geo.setAttribute("aA", this.a); geo.setAttribute("aB", this.b); geo.setAttribute("aC", this.c); geo.setAttribute("aD", this.d); geo.setAttribute("aE", this.e);
    this.back = new THREE.InstancedMesh(geo, material(u, THREE.BackSide), Math.max(1, max));
    this.front = new THREE.InstancedMesh(geo, material(u, THREE.FrontSide), Math.max(1, max));
    this.front.instanceMatrix = this.back.instanceMatrix;
    this.back.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const m of [this.back, this.front]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.count = 0; }
    this.back.renderOrder = order; this.front.renderOrder = order + 1;
  }
  private M = new THREE.Matrix4();
  /** write the bubbles, farthest first */
  set(list: State[], cam: THREE.Vector3) {
    const s = list.filter((b) => b.r > 1e-4 && b.op > 0.002).sort((x, y) => y.c.distanceToSquared(cam) - x.c.distanceToSquared(cam)).slice(0, this.max);
    s.forEach((b, i) => {
      this.M.makeScale(b.r, b.r, b.r).setPosition(b.c);
      this.back.setMatrixAt(i, this.M);
      this.a.setXYZW(i, b.seed, b.wob, b.rate, b.sq);
      this.b.setXYZW(i, b.poke.x, b.poke.y, b.poke.z, b.poke.w);
      this.c.setXYZW(i, b.glow, b.op, b.film, b.jig);
      this.d.setXYZW(i, b.stretch.x, b.stretch.y, b.stretch.z, b.spin);
      this.e.setXYZW(i, b.shine, 0, 0, 0);
    });
    this.back.count = this.front.count = s.length;
    this.back.instanceMatrix.needsUpdate = true;
    for (const at of [this.a, this.b, this.c, this.d, this.e]) at.needsUpdate = true;
  }
  add(g: THREE.Group) { g.add(this.back, this.front); }
}

// a soft glow round each glowing bubble far away (the sky of moons): camera-facing quads, added light
class Halo {
  readonly mesh: THREE.Mesh; private at: THREE.InstancedBufferAttribute; private gl: THREE.InstancedBufferAttribute; private geo: THREE.InstancedBufferGeometry;
  constructor(readonly max: number, u: Uniforms, strength: number) {
    const base = new THREE.PlaneGeometry(2, 2), geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index; geo.setAttribute("position", base.getAttribute("position"));
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.gl = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max)), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aH", this.at); geo.setAttribute("aG", this.gl); geo.instanceCount = 0; this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uGlowCol: u.uGlowCol, uWarm: u.uWarm, uFogD: u.uFogD, uK: { value: strength } },
      vertexShader: /* glsl */ `
        attribute vec4 aH; attribute float aG; uniform float uFogD; varying vec2 vQ; varying float vFog;
        void main() {
          vec4 mv = viewMatrix * modelMatrix * vec4(aH.xyz, 1.0);   // aH: centre, radius
          mv.xy += position.xy * aH.w * 2.4;
          vQ = position.xy; float d = length(mv.xyz); vFog = exp(-uFogD * uFogD * d * d) * aG;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uGlowCol, uWarm; uniform float uK; varying vec2 vQ; varying float vFog;
        void main() {
          float r = length(vQ), h = 1.0 - smoothstep(0.38, 1.0, r);
          h = h * h * (0.6 + 0.4 * smoothstep(0.3, 0.45, r));
          gl_FragColor = vec4(mix(uGlowCol, uWarm * 0.5, 0.25 * (1.0 - smoothstep(-1.0, 0.2, vQ.y))) * h * uK * sqrt(vFog), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 17;
  }
  set(list: State[]) {
    let n = 0;
    for (const b of list) if (b.glow > 0.01 && b.r > 1e-3 && n < this.max) { this.at.setXYZW(n, b.c.x, b.c.y, b.c.z, b.r); this.gl.setX(n++, b.glow); }
    this.geo.instanceCount = n; this.at.needsUpdate = true; this.gl.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- reading the look from the scene
const readScene = (root: THREE.Object3D, u: Uniforms, p: Record<string, any>) => {
  let hemi: THREE.HemisphereLight | null = null, key: THREE.DirectionalLight | null = null, skyU: Record<string, THREE.IUniform> | null = null;
  const points: THREE.PointLight[] = [];
  root.traverse((o) => {
    if ((o as THREE.HemisphereLight).isHemisphereLight && !hemi) hemi = o as THREE.HemisphereLight;
    else if ((o as THREE.DirectionalLight).isDirectionalLight && !key) key = o as THREE.DirectionalLight;
    else if ((o as THREE.PointLight).isPointLight && (o as THREE.PointLight).intensity > 0) points.push(o as THREE.PointLight);
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m && (m as THREE.ShaderMaterial).isShaderMaterial && m.uniforms?.uTop && m.uniforms?.uHorizon && m.uniforms?.uHaze) skyU = m.uniforms;
  });
  const sk = skyU as Record<string, THREE.IUniform> | null;
  if (sk) {
    (u.uSkyTop.value as THREE.Color).copy(sk.uTop.value).multiplyScalar(1.15);
    (u.uSkyHor.value as THREE.Color).copy(sk.uHorizon.value).multiplyScalar(1.15);
    (u.uHaze.value as THREE.Color).copy(sk.uHaze.value).multiplyScalar(1.1);
    (u.uCloud.value as THREE.Color).copy(sk.uCloudLight?.value ?? sk.uHaze.value);
    u.uCover.value = sk.uCover?.value ?? 0;
  }
  const h = hemi as THREE.HemisphereLight | null;
  if (h) {
    (u.uGround.value as THREE.Color).copy(h.groundColor).multiplyScalar(h.intensity * 0.45);
    (u.uRimCol.value as THREE.Color).copy(h.color).multiplyScalar(h.intensity * 0.6);
  }
  const k = key as THREE.DirectionalLight | null;
  if (k) {
    k.updateMatrixWorld(true); k.target.updateMatrixWorld(true);
    (u.uKeyDir.value as THREE.Vector3).setFromMatrixPosition(k.matrixWorld).sub(new THREE.Vector3().setFromMatrixPosition(k.target.matrixWorld)).normalize();
    (u.uKeyCol.value as THREE.Color).copy(k.color).multiplyScalar(k.intensity);
  }
  const fog = (root as THREE.Scene).fog as THREE.FogExp2 | null;
  if (fog && (fog as THREE.FogExp2).isFogExp2) u.uFogD.value = fog.density;
  const top = u.uSkyTop.value as THREE.Color, night = p.night ?? (top.r * 0.2126 + top.g * 0.7152 + top.b * 0.0722 < 0.06);
  (u.uStreet.value as THREE.Vector4).z = p.lit ?? (night ? 0.6 : 0);
  u.uUnder.value = p.under ?? (night ? 1 : 0);
  points.sort((x, y) => y.intensity - x.intensity).slice(0, 4).forEach((l, i) => {
    l.updateMatrixWorld(true);
    (u.uPL.value as THREE.Vector3[])[i].setFromMatrixPosition(l.matrixWorld);
    (u.uPLc.value as THREE.Color[])[i].copy(l.color).multiplyScalar(Math.min(4, l.intensity * 0.1));
  });
};

// ---------------------------------------------------------------- motion helpers
const v3 = (a: V3 | undefined, d: V3) => new THREE.Vector3(...(a ?? d));
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** wobble rate (rad/s): small bubbles shiver, big ones heave slowly */
const rateFor = (r: number) => 2 * Math.PI * Math.min(2.2, Math.max(0.22, 0.75 / Math.sqrt(r)));
const growFor = (size: number) => Math.round(Math.min(48, Math.max(6, 8 + Math.sqrt(size) * 8)));
/** the centre along its keys. "ease" (default): a smooth curve through the keys, timed by them (a cubic Hermite in time):
 *  it starts from rest, flows through the keys in between without stopping, and settles at the last key (a key with
 *  stop: true pauses there). "linear": straight lines at constant speed, exactly like an actor's path. */
export const pathAt = (keys: Key[], f: number, mode: string | undefined, out: THREE.Vector3) => {
  if (f <= keys[0].f || keys.length === 1) return out.set(...keys[0].pos);
  const n = keys.length, last = keys[n - 1];
  if (f >= last.f) return out.set(...last.pos);
  let i = 0;
  while (i < n - 2 && f > keys[i + 1].f) i++;
  const a = keys[i], b = keys[i + 1], h = Math.max(1e-6, b.f - a.f), u = (f - a.f) / h;
  if (mode === "linear") return out.set(a.pos[0] + (b.pos[0] - a.pos[0]) * u, a.pos[1] + (b.pos[1] - a.pos[1]) * u, a.pos[2] + (b.pos[2] - a.pos[2]) * u);
  // tangent (studs per frame) at key j: zero at the ends and at stops, else through the neighbours
  const tan = (j: number, k: number) => j === 0 || j === n - 1 || keys[j].stop ? 0 : (keys[j + 1].pos[k] - keys[j - 1].pos[k]) / Math.max(1e-6, keys[j + 1].f - keys[j - 1].f);
  const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  for (let k = 0; k < 3; k++) out.setComponent(k, h00 * a.pos[k] + h10 * h * tan(i, k) + h01 * b.pos[k] + h11 * h * tan(i + 1, k));
  return out;
};
/** a random direction inside a cone of half-angle `deg` around `dir` */
const cone = (dir: THREE.Vector3, deg: number, h1: number, h2: number) => {
  const d = dir.clone().normalize(), a = Math.acos(1 - h1 * (1 - Math.cos(THREE.MathUtils.degToRad(deg)))), b = h2 * Math.PI * 2;
  const t1 = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.95 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(d, t1);
  return d.multiplyScalar(Math.cos(a)).addScaledVector(t1, Math.sin(a) * Math.cos(b)).addScaledVector(t2, Math.sin(a) * Math.sin(b)).normalize();
};
const blank = (): State => ({ c: new THREE.Vector3(), r: 0, seed: 0, wob: 0.02, rate: 3, sq: 0, poke: new THREE.Vector4(1, 0, 0, 0), glow: 0, op: 1, film: 0, jig: 0, stretch: new THREE.Vector3(), spin: 1, shine: 0 });

// ---------------------------------------------------------------- the effect
// ---------------------------------------------------------------- a dragon's nose as the source ("from": "pip")
const DRAGON_DATA = new WeakMap<THREE.Object3D, any>();
/** a moving source: a dragon's nose (or mouth) found in the scene by kind ("pip", "pip:mouth", "hugo:nose"), in
 *  world space. Where it was at an EARLIER frame (where a bubble let go, where a sneeze bubble left the nose) comes
 *  from a private copy of the dragon posed at that frame, when the effect is given that dragon's params (`rig`);
 *  without them the nose is taken where it is now (fine while the head keeps still). */
class Source {
  kind: string; point: "nose" | "mouth"; private hidden: ReturnType<typeof buildDragon> | null = null; private hp = new THREE.Vector3();
  private live: { head: THREE.Bone; inv: THREE.Matrix4; p: THREE.Vector3; data: any } | null = null;
  private delta = new THREE.Vector3(); private now = new THREE.Vector3(); private nowDir = new THREE.Vector3(0, 0.3, 1).normalize();
  private cache = new Map<number, [THREE.Vector3, THREE.Vector3]>(); private f = 0; private cam: THREE.PerspectiveCamera | null = null;
  constructor(spec: string, rig: Record<string, any> | undefined, seed: number) {
    const [k, pt] = spec.split(":"); this.kind = k; this.point = pt === "mouth" ? "mouth" : "nose";
    if (rig) { this.hidden = buildDragon({ kind: k, ...rig }, rig.seed ?? seed); this.hidden.object.updateMatrixWorld(true); }
  }
  private find(top: THREE.Object3D) {
    top.traverse((o) => {
      if (this.live || typeof o.userData?.dragon !== "string") return;
      let d = DRAGON_DATA.get(o); if (!d) { d = JSON.parse(o.userData.dragon); DRAGON_DATA.set(o, d); }
      if (d.kind !== this.kind) return;
      let mesh: THREE.SkinnedMesh | null = null, host: THREE.Object3D | null = o;
      while (host && !mesh) { host.traverse((q) => { if (!mesh && (q as THREE.SkinnedMesh).isSkinnedMesh) mesh = q as THREE.SkinnedMesh; }); host = host.parent; }
      if (!mesh) return;
      const m = mesh as THREE.SkinnedMesh, i = m.skeleton.bones.findIndex((b) => b.name === "head");
      if (i < 0) return;
      this.live = { head: m.skeleton.bones[i], inv: m.skeleton.boneInverses[i], p: new THREE.Vector3(...((this.point === "mouth" ? d.mouth : d.nose) ?? [0, 0, 0])), data: d };
    });
  }
  /** a point given in the model's rest space, on the head, in world space: p x restInverse(head) x head.matrixWorld */
  private liveAt(out: THREE.Vector3, back = 0) { const L = this.live!; return out.copy(L.p).add(tmpS.set(0, 0, -back)).applyMatrix4(L.inv).applyMatrix4(L.head.matrixWorld); }
  private hiddenAt(t: number, out: THREE.Vector3, dir: THREE.Vector3) {
    const h = this.hidden!; h.update(t, this.cam!); h.object.updateMatrixWorld(true);
    const d = h.rig.data ?? {}, pp = (this.point === "mouth" ? d.mouth : d.nose) ?? [0, 0, 0];
    h.rig.track("head", pp, out); h.rig.track("head", [pp[0], pp[1], pp[2] - 0.1], dir); dir.subVectors(out, dir).normalize();
    return out;
  }
  begin(top: THREE.Object3D, f: number, cam: THREE.PerspectiveCamera) {
    this.f = f; this.cam = cam; this.cache.clear();
    if (!this.live) this.find(top);
    if (this.live) { this.live.head.updateWorldMatrix(true, false); this.liveAt(this.now); this.liveAt(tmpS2, 0.1); this.nowDir.subVectors(this.now, tmpS2).normalize(); }
    if (this.hidden) { this.hiddenAt(f, this.hp, tmpS2); if (this.live) this.delta.subVectors(this.now, this.hp); else { this.now.copy(this.hp); this.nowDir.copy(tmpS2); this.delta.set(0, 0, 0); } }
  }
  /** where the nose is (world) at frame t <= now, and the way the snout points */
  at(t: number): [THREE.Vector3, THREE.Vector3] {
    const ti = Math.round(t);
    if (!this.hidden || ti >= Math.round(this.f)) return [this.now, this.nowDir];
    let c = this.cache.get(ti);
    if (!c) { c = [new THREE.Vector3(), new THREE.Vector3()]; this.hiddenAt(ti, c[0], c[1]).add(this.delta); this.cache.set(ti, c); }
    return c;
  }
  /** leave the private copy posed at the current frame (its materials may be shared with the live dragon) */
  end() { if (this.hidden && this.cache.size) this.hiddenAt(this.f, this.hp, tmpS2); }
}
const tmpS = new THREE.Vector3(), tmpS2 = new THREE.Vector3();

vfx.add("bubbles", (p, seed) => {
  const root = new THREE.Group(); root.name = "bubbles";
  const u = makeUniforms(p), glow0 = p.glow ?? 0;
  const items: Item[] = p.items ?? [];
  const bursts: Burst[] = [...(p.burst ? [p.burst].flat() : []), ...(p.bursts ?? [])];
  const room: Room | null = p.room ?? null, sky: Sky | null = p.sky ?? null;
  // moving sources ("from": "pip"): world points, brought into the effect's own space each frame
  const sources = new Map<string, Source>(), rootInv = new THREE.Matrix4();
  const srcOf = (spec: unknown) => typeof spec === "string" ? (sources.get(spec) ?? sources.set(spec, new Source(spec, p.rig, seed)).get(spec)!) : null;
  const UP = new THREE.Vector3(0, 1, 0);
  /** a source at frame t: the point (effect space) and the way out of the nose (forward, tipped up by `up`) */
  const srcAt = (src: Source, t: number, out: THREE.Vector3, dir?: THREE.Vector3, up = 0.35) => {
    const [pt, d] = src.at(t);
    out.copy(pt).applyMatrix4(rootInv);
    if (dir) dir.copy(d).addScaledVector(UP, up).normalize();
    return out;
  };

  // ---- items (hero detail)
  type ItemRt = { it: Item; R: number; f0: number; grow: number; from: THREE.Vector3; dir: THREE.Vector3; born: THREE.Vector3; keys: Key[] | null;
    seed: number; cargo: THREE.Object3D[]; cargoOff: THREE.Vector3[]; st: State; pokeDir: THREE.Vector3 | null; src: Source | null;
    pulses: [number, number][]; riders: THREE.Object3D[]; arms: THREE.Object3D[] };
  const itemRt: ItemRt[] = items.map((it, i) => {
    const R = (it.size ?? 0.4) / 2, s = it.seed ?? seed * 7 + i * 131;
    const f0 = it.f0 ?? -1e6, grow = it.f0 === undefined ? 0 : it.grow ?? growFor(it.size ?? 0.4);
    const path = it.path && it.path.length ? [...it.path].sort((a, b) => a.f - b.f) : null;
    const src = srcOf(it.from), fixedFrom = src ? undefined : (it.from as V3 | undefined);
    const from = v3(fixedFrom ?? it.pos ?? path?.[0]?.pos, [0, 3, 0]), dir = v3(it.dir, [0, 1, 0]).normalize();
    const born = it.from ? from.clone().addScaledVector(dir, R) : from.clone();
    const keys = path ? [{ f: f0 + grow, pos: born.toArray() as V3 }, ...path.filter((k) => k.f > f0 + grow)] : null;
    if (keys && !it.from) keys.shift(); // no birth point: the path alone places it
    const cargo: THREE.Object3D[] = [], cargoOff: THREE.Vector3[] = [];
    for (const [j, c] of ([] as Cargo[]).concat(it.cargo ?? []).entries()) {
      const o = models.get(c.model)(c.params ?? {}, c.seed ?? s + j * 17).object;
      o.rotation.y = THREE.MathUtils.degToRad(c.rotY ?? 0); o.scale.multiplyScalar(c.scale ?? 1);
      root.add(o); cargo.push(o); cargoOff.push(v3(c.offset ?? c.pos, [0, -(it.floor ?? 0.8) * R, 0])); // pos: the same as offset
    }
    // the cargo's people (familyGroup: "rider" groups, "waveArm" pivots) sway and wave
    const riders: THREE.Object3D[] = [], arms: THREE.Object3D[] = [];
    for (const o of cargo) o.traverse((q) => { if (q.name === "rider") riders.push(q); else if (q.name === "waveArm") arms.push(q); });
    // squash pulses (start frame, amount): settling onto a stop key (the scoop) it flattens and springs back; leaving
    // one it stretches up a little; plus any jolts given
    const pulses: [number, number][] = [], kk = keys && keys.length ? keys : [], A = it.scoop ?? 0.08;
    const far2 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 0.05;
    kk.forEach((k, j) => {
      if (!k.stop || A <= 0) return;
      if (j > 0 && far2(kk[j - 1].pos, k.pos)) pulses.push([k.f - 3, A]);
      if (j < kk.length - 1 && far2(kk[j + 1].pos, k.pos)) pulses.push([k.f, -A * 0.6]);
    });
    for (const jl of it.jolts ?? []) pulses.push([jl.f, jl.amount ?? A]);
    return { it, R, f0, grow, from, dir, born, keys: keys && keys.length ? keys : null, seed: hash01(s, 3) * 10, cargo, cargoOff, st: blank(), pokeDir: null, src,
      pulses, riders, arms };
  });
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), prev = new THREE.Vector3();
  const centreOf = (rt: ItemRt, f: number, out: THREE.Vector3) => {
    const { it, R, f0, grow } = rt;
    const g = grow > 0 ? (f - f0) / grow : 1;
    if (rt.src) { // a moving nose: it swells on the nose wherever the nose is, and lets go where the nose was at f0 + grow
      const d = it.dir ? undefined : rt.dir;
      if (g < 1) { srcAt(rt.src, f, rt.from, d); const r = R * (1 - Math.pow(1 - Math.max(0, g), 2.2)); return out.copy(rt.from).addScaledVector(rt.dir, r); }
      srcAt(rt.src, f0 + grow, rt.born, d).addScaledVector(rt.dir, R);
      if (rt.keys) rt.keys[0].pos = rt.born.toArray() as V3;
    }
    if (g < 1) { const r = R * (1 - Math.pow(1 - Math.max(0, g), 2.2)); return out.copy(rt.from).addScaledVector(rt.dir, it.from ? r : 0); } // no from: it swells in place
    if (rt.keys) return pathAt(rt.keys, f, it.ease, out);
    const t = (f - f0 - grow) / 30, sw = it.sway ?? 0.12 * Math.min(2.5, Math.sqrt(R * 2) + 0.3), ph = rt.seed;
    if (it.pos && it.from === undefined) return out.copy(rt.born).add(tmp.set(Math.sin(t * 0.8 + ph) * sw * 0.3, Math.sin(t * 1.1 + ph * 2) * sw * 0.4, Math.sin(t * 0.6 + ph * 3) * sw * 0.3));
    // after it lets go it eases up to its drift speed (no sudden start) and the sway grows in
    const rise = it.rise ?? 0.3, dr = it.drift ?? [0, 0, 0], tau = 0.9, ramp = t - tau * (1 - Math.exp(-t / tau)), e = 1 - Math.exp(-t / 1.2);
    return out.copy(rt.born).add(tmp.set(dr[0] * ramp + (Math.sin(t * 0.9 + ph) - Math.sin(ph)) * sw * e, (rise + dr[1]) * ramp + (Math.sin(t * 1.3 + ph) - Math.sin(ph)) * sw * 0.25 * e,
      dr[2] * ramp + (Math.sin(t * 0.7 + ph * 2) - Math.sin(ph * 2)) * sw * e));
  };
  const itemState = (rt: ItemRt, f: number) => {
    const { it, R, f0, grow } = rt, st = rt.st;
    if (f < f0) { st.r = 0; return st; }
    const g = grow > 0 ? Math.min(1, (f - f0) / grow) : 1;
    centreOf(rt, f, st.c); centreOf(rt, f - 1, prev);
    st.r = R * (g < 1 ? 1 - Math.pow(1 - g, 2.2) : 1);
    const speed = prev.distanceTo(st.c) * 30 / Math.max(0.05, R); // radii per second
    st.seed = rt.seed; st.rate = rateFor(R); st.glow = it.glow ?? glow0; st.op = it.opacity ?? 1; st.film = it.film ?? 0; st.spin = it.spin ?? 1;
    st.shine = it.shine ?? (R >= 1.5 ? 1 : 0);
    // big bubbles stay round in flight: a gentle heave, a slight stretch along the way, a small sag with passengers
    const big = R >= 1.5;
    st.wob = (it.wobble ?? 0.022) + Math.min(big ? 0.018 : 0.05, speed * 0.012) + (g < 1 ? 0.03 : 0);
    let sq = (it.squash ?? (rt.cargo.length || it.floor ? 0.025 : 0)) * smooth(g);
    const P = 16 + 1.5 * R;
    for (const [fs, amt] of rt.pulses) { const t = f - fs; if (t > 0 && t < P * 4) sq += amt * Math.sin((2 * Math.PI * t) / P) * Math.exp(-t / (0.6 * P)); }
    st.sq = Math.max(-0.1, Math.min(0.1, sq));
    const sAmt = Math.min(big ? 0.035 : 0.07, speed * 0.01);
    if (sAmt > 1e-3) st.stretch.subVectors(st.c, prev).normalize().multiplyScalar(sAmt); else st.stretch.set(0, 0, 0);
    const tb = f - (f0 + grow);
    st.jig = grow > 0 && tb >= 0 ? 0.05 * Math.exp(-tb / 14) : 0;
    st.poke.set(1, 0, 0, 0);
    const pk = it.poke ?? (rt === itemRt[0] ? (p.poke as Poke | undefined) : undefined); // a top-level poke dents the first item
    if (pk && f >= pk.f) {
      if (!rt.pokeDir) { const c0 = centreOf(rt, pk.f, new THREE.Vector3()); rt.pokeDir = pk.dir ? v3(pk.dir, [1, 0, 0]).normalize() : v3(pk.at, [0, 0, 0]).sub(c0).normalize(); }
      const press = pk.press ?? 8, hold = pk.hold ?? 18, D = (pk.depth ?? 0.35 * R) / R, t = f - pk.f;
      let dep: number;
      if (t < press) dep = D * smooth(t / press);
      else if (t < press + hold) dep = D * (1 + 0.025 * Math.sin(t * 1.9));
      else { const q = t - press - hold; dep = D * Math.exp(-q / 6) * Math.cos((q * 2 * Math.PI) / 10); st.jig += 0.045 * Math.exp(-q / 24) * Math.min(1, q / 2); }
      st.poke.set(rt.pokeDir.x, rt.pokeDir.y, rt.pokeDir.z, dep);
      st.wob += t < press + hold ? 0 : 0.01;
    }
    rt.cargo.forEach((o, j) => { o.position.copy(st.c).add(rt.cargoOff[j]); o.position.y += st.sq * R * 0.5; o.visible = st.r > R * 0.9; });
    const ts = f / 30;
    rt.riders.forEach((q, j) => { const ph = rt.seed + j * 1.7; q.rotation.z = 0.05 * Math.sin(ts * 1.6 + ph); q.rotation.x = 0.03 * Math.sin(ts * 1.1 + ph * 2); });
    rt.arms.forEach((q, j) => { q.rotation.z = (q.userData.raised ?? 2.8) + 0.38 * Math.sin(ts * 7.5 + rt.seed + j * 2.3); });
    return st;
  };

  // ---- bursts and the room (small detail)
  type Small = { t0: number; size: number; from: THREE.Vector3; dir: THREE.Vector3; speed: number; drag: number; rise: number; grow: number; glow: number; seed: number; base?: THREE.Vector3; travel?: number;
    src?: Source | null; cone?: [number, number, number]; fixedDir?: boolean };
  const smalls: Small[] = [];
  bursts.forEach((b, bi) => {
    const r = rng((b.seed ?? seed) + bi * 977), n = b.count ?? 18, [s0, s1] = b.sizes ?? [0.05, 0.4], dir = v3(b.dir, [0, 0.35, 1]), src = srcOf(b.from);
    for (let i = 0; i < n; i++) {
      const h = r(), size = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * Math.pow(r(), 1.7)), c1 = Math.sqrt(r()), c2 = r();
      smalls.push({ t0: (b.f0 ?? 0) + Math.pow(i / n, 1.4) * (b.dur ?? 5), size, from: v3(src ? undefined : (b.from as V3 | undefined), [0, 3, 0]), dir: cone(dir, b.spread ?? 40, c1, c2),
        src, cone: [b.spread ?? 40, c1, c2], fixedDir: !!b.dir,
        speed: (b.speed ?? 3.2) * (0.45 + 1.1 * h) * (1.25 - 0.5 * Math.min(1, size / s1)), drag: (b.drag ?? 0.38) * (0.7 + 0.6 * r()), rise: (b.rise ?? 0.12) * (0.6 + 0.8 * r()),
        grow: Math.round(3 + Math.min(7, size * 14)), glow: b.glow ?? glow0, seed: r() * 10 });
    }
  });
  if (room) {
    const r = rng((room.seed ?? seed) + 4242), n = room.count ?? 60, [s0, s1] = room.sizes ?? [0.2, 1.6], corners = Array.isArray(room.box?.[0]) ? (room.box as unknown as [V3, V3]) : null; // box as [[x0,y0,z0],[x1,y1,z1]] or [w,h,d] round centre
    const box = corners ? new THREE.Vector3(...corners[1]).sub(new THREE.Vector3(...corners[0])) : v3(room.box, [24, 8, 16]);
    const ctr = corners ? new THREE.Vector3(...corners[0]).add(new THREE.Vector3(...corners[1])).multiplyScalar(0.5) : v3(room.centre, [0, 5, 0]);
    for (let i = 0; i < n; i++) {
      const size = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * Math.pow(r(), 1.5));
      const base = new THREE.Vector3((r() - 0.5) * box.x, (r() - 0.5) * box.y, (r() - 0.5) * box.z).add(ctr);
      const t0 = room.from && room.f0 !== undefined ? room.f0 + (i / n) * (room.fill ?? 90) : -1e6;
      const rsrc = srcOf(room.from);
      smalls.push({ t0, size, from: room.from && !rsrc ? v3(room.from as V3, [0, 0, 0]) : base.clone(), dir: new THREE.Vector3(0, 1, 0), speed: 0, drag: 1, rise: 0, grow: 10, src: rsrc,
        glow: room.glow ?? glow0, seed: r() * 10, base, travel: 30 + r() * 40 });
    }
  }
  const smallSt = smalls.map(() => blank());
  const smallAt = (s: Small, f: number, out: THREE.Vector3) => {
    const t = (f - s.t0) / 30, ph = s.seed, R = s.size / 2;
    if (s.src) { // out of a moving nose: from where the nose was when this one left it (room streams: every 6 frames)
      if (s.base) srcAt(s.src, Math.round(Math.min(f, s.t0) / 6) * 6, s.from);
      else if (s.fixedDir) srcAt(s.src, Math.min(f, s.t0), s.from);
      else { srcAt(s.src, Math.min(f, s.t0), s.from, tmp2, 0.25); s.dir.copy(cone(tmp2, s.cone![0], s.cone![1], s.cone![2])); }
    }
    if (s.base) {
      const bob = tmp.set(Math.sin(f / 30 * 0.5 + ph) * 0.25, Math.sin(f / 30 * 0.7 + ph * 2) * 0.18, Math.sin(f / 30 * 0.4 + ph * 3) * 0.25).multiplyScalar(0.5 + R);
      if (s.t0 < -1e5) return out.copy(s.base).add(bob);
      const k = smooth((f - s.t0) / s.travel!), arc = Math.sin(Math.PI * k) * 0.8;
      return out.copy(s.from).lerp(s.base, 1 - Math.pow(1 - k, 2)).add(bob.multiplyScalar(k)).setY(out.y + arc);
    }
    const r = R * Math.min(1, Math.max(0, (f - s.t0) / s.grow));
    const go = s.speed * s.drag * (1 - Math.exp(-Math.max(0, t) / s.drag)), env = 1 - Math.exp(-Math.max(0, t) / 0.8);
    return out.copy(s.from).addScaledVector(s.dir, go + r).add(tmp.set(Math.sin(t * 1.1 + ph) * 0.12 * env, s.rise * t + Math.sin(t * 1.7 + ph) * 0.04 * env, Math.sin(t * 0.8 + ph * 2) * 0.12 * env));
  };
  const smallState = (i: number, f: number) => {
    const s = smalls[i], st = smallSt[i], R = s.size / 2;
    if (f < s.t0) { st.r = 0; return st; }
    smallAt(s, f, st.c); smallAt(s, f - 1, prev);
    const g = Math.min(1, (f - s.t0) / s.grow);
    st.r = R * (s.base && s.t0 > -1e5 ? smooth((f - s.t0) / 12) : 1 - Math.pow(1 - g, 2));
    const speed = prev.distanceTo(st.c) * 30 / Math.max(0.03, R);
    st.seed = s.seed; st.rate = rateFor(R); st.sq = 0; st.glow = s.glow; st.op = 1; st.film = 0; st.spin = 1;
    st.wob = 0.025 + Math.min(0.06, speed * 0.008); st.jig = 0.04 * Math.exp(-Math.max(0, f - s.t0 - s.grow) / 10);
    const sAmt = Math.min(0.08, speed * 0.006);
    if (sAmt > 1e-3) st.stretch.subVectors(st.c, prev).normalize().multiplyScalar(sAmt); else st.stretch.set(0, 0, 0);
    st.poke.set(1, 0, 0, 0);
    return st;
  };

  // ---- the sky of little moons (low detail)
  type Moon = { base: THREE.Vector3; size: number; seed: number };
  const moons: Moon[] = [];
  if (sky) {
    const r = rng((sky.seed ?? seed) + 9191), n = sky.count ?? 120, [s0, s1] = sky.sizes ?? [3, 10];
    // area: [x0, x1, z0, z1] with height [y0, y1], or the corners [[x0, y0, z0], [x1, y1, z1]]
    const ac = Array.isArray(sky.area?.[0]) ? (sky.area as unknown as [V3, V3]) : null;
    const [x0, x1, z0, z1] = ac ? [ac[0][0], ac[1][0], ac[0][2], ac[1][2]] : sky.area ?? [-60, 60, -150, 60], [y0, y1] = ac ? [ac[0][1], ac[1][1]] : sky.height ?? [35, 100];
    for (let i = 0; i < n; i++) moons.push({ base: new THREE.Vector3(x0 + r() * (x1 - x0), y0 + Math.pow(r(), 0.8) * (y1 - y0), z0 + r() * (z1 - z0)), size: s0 + (s1 - s0) * Math.pow(r(), 2), seed: r() * 10 });
  }
  const moonSt = moons.map(() => blank()), skyDrift = sky?.drift ?? [0.15, -0.05], skyGlow = sky?.glow ?? 1;

  const hero = new Film(itemRt.length, 128, u, 20), small = new Film(smalls.length, 40, u, 22), far = new Film(moons.length, 22, u, 18);
  if (itemRt.length) hero.add(root);
  if (smalls.length) small.add(root);
  const halo = moons.length && (sky?.halo ?? 0.28) > 0 ? new Halo(moons.length, u, sky?.halo ?? 0.28) : null;
  if (moons.length) far.add(root);
  if (halo) root.add(halo.mesh);
  let read = false;
  const camPos = new THREE.Vector3();
  return {
    object: root,
    update: (f0, cam) => {
      const f = f0 + (p.t0 ?? 0); // t0: the effect's clock runs ahead by t0 frames (carry a bubble on across a cut)
      let top: THREE.Object3D = root; while (top.parent) top = top.parent;
      if (!read && top !== root) { readScene(top, u, p); read = true; }
      u.uT.value = f / 30;
      cam.getWorldPosition(camPos);
      root.updateMatrixWorld(true);
      // states are in the effect's own space; a moved effect ("follow") moves them all: the camera goes into that space for sorting
      const camLocal = root.worldToLocal(camPos.clone());
      rootInv.copy(root.matrixWorld).invert();
      for (const src of sources.values()) src.begin(top, f, cam);
      if (itemRt.length) hero.set(itemRt.map((rt) => itemState(rt, f)), camLocal);
      if (smalls.length) small.set(smalls.map((_, i) => smallState(i, f)), camLocal);
      if (moons.length) {
        const t = f / 30;
        far.set(moons.map((m, i) => {
          const st = moonSt[i], R = m.size / 2;
          st.c.set(m.base.x + skyDrift[0] * t + Math.sin(t * 0.13 + m.seed) * 1.2, m.base.y + Math.sin(t * 0.21 + m.seed * 2) * 0.8, m.base.z + skyDrift[1] * t + Math.sin(t * 0.11 + m.seed * 3) * 1.2);
          st.r = R; st.seed = m.seed; st.rate = rateFor(R); st.wob = 0.025; st.sq = 0; st.glow = skyGlow * (0.75 + 0.4 * hash01(i, 77)); st.op = 1; st.film = 0; st.jig = 0; st.spin = 0.6; st.stretch.set(0, 0, 0); st.poke.set(1, 0, 0, 0);
          return st;
        }), camLocal);
        halo?.set(moonSt);
      }
      for (const src of sources.values()) src.end();
    },
  };
});
