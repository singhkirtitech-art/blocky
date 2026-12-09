// "avalanche": the snow slab on the mountain lets go and pours down into the street (Don't Answer The Midnight Knock).
//
// What it draws (every frame a pure function of the frame number):
//   - the slab: the mountain's own slab mesh ("mountainSlab", from setParams.mountain) tips forward over the cliff, then
//     shatters into big tumbling blocks that ride down the face and break up;
//   - the flow: one snow surface (a height field over x -124..124, z -240..end+16) that runs down the face as a churning
//     sheet, pours over the valley floor and fills the street behind a steep rolling wall, growing into the deposit;
//   - broken, angular blocks of compacted snow riding the head, tumbling, which come to rest tilted and half sunk along
//     the toe (the same blocks, in the same places, as the snowy town's buried street: models/debris.ts);
//   - the powder cloud: a few hundred soft, lit sprites (dense cores, torn translucent rims, wisps of spray streaming off
//     the front and tops; brighter tops, greyer undersides; boiling noise) that boil up off the head, tower over the
//     face, roll ahead of the wall over the roofs and run out ~24 past the toe, then settle and clear after it stops.
//     They are drawn after the ambient occlusion (post LATE_LAYER) and fade where they meet geometry (soft particles);
//   - the whiteout: a camera the cloud reaches is put inside it (a veil of powder streaming past the lens and streaks
//     of snow flying at it), e.g. a camera at the hill foot (z ~ 46) from t ~ 8.5 to ~ 11.
// Timing at speed 1 (seconds after `start`): the slab tips 0-0.45 and shatters, the front reaches the foot of the face
// (z -185) at 2.5 and the end of the houses (z -150) at 3.4, passes z -88 at 5, z -52 at 6, z -21 at 7, z 2 at 8 and
// stops at `end` at 11; the powder clears by ~15. `speed` scales all of it (speed 2: everything twice as fast).
// END STATE (matches the snowy-town helper's `snow: {depth: "buried"}` with `toe` = end): the street filled to y = 16
// (level) for |x| < 60, thinning out to the valley walls at |x| ~ 118, a wind-smoothed crown along x = 0, rising ~5 at
// the foot of the mountain and lapping up its apron; ending in a lobed toe about 6 high near z = end (+-4, curving
// back at the sides), broken blocks strewn along it (the toe's lobes, the deposit's noise and the blocks use the town's
// own street-snow noise and seed, so the two match; the town's buried street at snow.seed 0). Roofs and chimneys poke out; the face above keeps a scoured track.
import * as THREE from "three";
import { rng } from "../core/rng";
import { snow } from "../models/mats";
import { boxProjectUv } from "../models/kit";
import { blockVariants, brokenBlock, toeDebris } from "../models/debris";
import { fbm, vnoise } from "../models/buildings";
import { cliffU, crackU, fbm2, hazed, MOUNTAIN, mountainHeight, powderUniforms, PuffCloud, sceneLights, slabAt, syncHaze, vn2, type Puff } from "../sets/winterHill";
import { LATE_GLSL, LATE_LAYER, LATE_UNIFORMS } from "../post/pipeline";
import { vfx } from "./index";

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export type AvalancheParams = {
  /** frame when the slab lets go (default 0) */ start?: number;
  /** time scale (default 1) */ speed?: number;
  /** z where the toe stops (default 25) */ end?: number;
  /** top of the deposit in the street (default 16, the snowy-town BURIED_LEVEL) */ level?: number;
  /** the snow ground level of the street (default 0.35) */ ground?: number;
  /** powder cloud amount, 0..2 (default 1) */ cloud?: number;
  /** debris blocks riding the head and strewn along the toe, 0..1 (default 1) */ chunks?: number;
  /** seconds the powder takes to settle after the stop (default 5) */ settle?: number;
};

/** the snowy town's street-snow seed (townStreet.ts: sd = 4100 + snow.seed * 97, snow.seed 0): the toe's lobes, the
 *  deposit's noise and the debris use it, so the avalanche's end state is the town's {"snow": {"depth": "buried"}} */
const TOWN_SNOW_SD = 4100;
/** the toe's lobes (as the buried street's toeZ, minus the end) */
const toeLobe = (x: number) => 3.2 * Math.sin(x / 8.5 + 1) + 2.0 * (vnoise(x / 5, 7, TOWN_SNOW_SD + 20) - 0.5) * 2 - 0.0035 * x * x;

/** the front's motion: z of the head (at x = 0) and its speed, tabulated from a speed profile (pure function of t) */
const motion = (end: number) => {
  const z0 = MOUNTAIN.foot - (cliffU(0) - 8), T = 11, dt = 1 / 120, n = Math.ceil(T / dt) + 1;
  const vShape = (t: number) => Math.pow(smooth(0, 2.4, t), 1.25) * (t < 4.4 ? 1 : Math.pow(1 - smooth(4.4, T, t), 0.85));
  const Z = new Float64Array(n), Vv = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) { const t = i * dt; Vv[i] = vShape(t); if (i) acc += (Vv[i] + Vv[i - 1]) * 0.5 * dt; Z[i] = acc; }
  const vmax = (end - z0) / acc;
  const at = (t: number) => {
    if (t <= 0) return { z: z0, v: 0 };
    if (t >= T) return { z: end, v: 0 };
    const f = t / dt, i = Math.floor(f), a = f - i;
    return { z: z0 + vmax * (Z[i] * (1 - a) + Z[Math.min(n - 1, i + 1)] * a), v: vmax * (Vv[i] * (1 - a) + Vv[Math.min(n - 1, i + 1)] * a) };
  };
  return { at, T, z0, vmax };
};

/** the inside of the powder cloud, for a camera it reaches: a veil of swirling powder streaming past the lens and
 *  streaks of snow flying at it, both scaled by `amount` (0..1). Drawn after the ambient occlusion (post LATE_LAYER). */
const whiteout = () => {
  const object = new THREE.Group(); object.name = "avalanche whiteout";
  const U = { ...powderUniforms("#e9eef8"), ...LATE_UNIFORMS, uAmt: { value: 0 } };
  // the veil: a full-screen layer of powder in tunnel coordinates round the view's centre, streaming outwards
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: U,
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform highp sampler3D uNoise3; uniform float uTime; uniform float uAmt;
      uniform vec3 uKeyCol; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uAlbedo; uniform vec3 uEmit;
      ${LATE_GLSL}
      void main() {
        vec2 c = (gl_FragCoord.xy / uSceneRes - 0.5) * vec2(uSceneRes.x / uSceneRes.y, 1.0);
        float rr = length(c) + 1e-3; vec2 dir = c / rr;
        float z = log(rr) * 1.5 - uTime * 1.7;
        float s1 = texture(uNoise3, vec3(dir * 0.8 + 0.37, z * 0.3)).r;
        float s2 = texture(uNoise3, vec3(dir * 2.4 + 0.11, z * 0.85 + s1 * 0.6)).r;
        float w = texture(uNoise3, vec3(c * 0.8 + vec2(uTime * 0.06, -uTime * 0.03) + (s1 - 0.5) * 0.25, uTime * 0.11)).r;
        float den = 0.6 * w + 0.28 * s1 + 0.22 * s2;
        float a = uAmt * clamp(0.18 + 1.05 * (den - 0.25) * (0.7 + 0.5 * smoothstep(0.05, 0.6, rr)), 0.0, 0.96);
        vec3 col = uAlbedo * (0.82 + 0.3 * (den - 0.5)) * (uKeyCol * 0.62 + mix(uGround, uSky, 0.65)) * 0.3183 + uEmit;
        gl_FragColor = vec4(col, a);
      }`,
  }));
  veil.frustumCulled = false; veil.renderOrder = 7; veil.layers.set(LATE_LAYER);
  // the streaks: fast flakes in a box round the camera, each a thin ribbon along its motion over a short shutter
  const N = 1600, q = new THREE.PlaneGeometry(1, 2); q.translate(0.5, 0, 0);
  const g = new THREE.InstancedBufferGeometry(); g.setIndex(q.getIndex()); g.setAttribute("position", q.getAttribute("position"));
  const rr = rng(8841), A = new Float32Array(N * 4), B = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) { A[i] = rr(); B[i] = rr(); }
  g.setAttribute("iR", new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute("iS", new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = N;
  const SU = { ...U, uBoxC: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(30, 18, 44) }, uVel: { value: new THREE.Vector3(0, -2, 34) } };
  const streaks = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, fog: false, uniforms: SU,
    vertexShader: `
      attribute vec4 iR; attribute vec4 iS;
      uniform float uTime; uniform float uAmt; uniform vec3 uBoxC; uniform vec3 uBox; uniform vec3 uVel;
      varying float vA; varying vec2 vQ; varying float vDist;
      void main() {
        float sp = 0.6 + 0.8 * iR.w;
        vec3 rel = (iR.xyz - 0.5) * uBox + uVel * sp * uTime;
        rel = mod(rel + 0.5 * uBox, uBox) - 0.5 * uBox;
        float f1 = 1.3 + 2.2 * iS.x, f2 = 1.1 + 1.9 * iS.z;
        vec3 sway = vec3(sin(uTime * f1 + iS.y * 6.283), 0.6 * sin(uTime * f2 + iS.w * 6.283), 0.0) * 1.6;
        vec3 vel = uVel * sp + vec3(f1 * cos(uTime * f1 + iS.y * 6.283), 0.6 * f2 * cos(uTime * f2 + iS.w * 6.283), 0.0) * 1.6;
        vec3 head = uBoxC + rel + sway, tail = head - vel * 0.045;
        vec3 mid = mix(tail, head, position.x);
        vec3 side = normalize(cross(head - tail, mid - cameraPosition)) * (0.018 + 0.03 * iS.x);
        vec3 e = abs(rel) / (0.5 * uBox);
        float edge = (1.0 - smoothstep(0.7, 1.0, e.x)) * (1.0 - smoothstep(0.7, 1.0, e.y)) * (1.0 - smoothstep(0.7, 1.0, e.z));
        float dc = length(head - cameraPosition);
        vA = uAmt * edge * smoothstep(0.5, 1.8, dc) * (0.35 + 0.65 * iS.y);
        vQ = position.xy; vDist = dc;
        gl_Position = projectionMatrix * viewMatrix * vec4(mid + side * position.y, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uKeyCol; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uAlbedo; uniform vec3 uEmit;
      varying float vA; varying vec2 vQ; varying float vDist;
      void main() {
        float a = vA * (1.0 - vQ.y * vQ.y) * smoothstep(0.0, 0.45, vQ.x) * (0.45 + 0.55 * vQ.x);
        if (a < 0.004) discard;
        vec3 col = uAlbedo * (uKeyCol * 0.8 + uSky) * 0.3183 * 1.15 + uEmit;
        gl_FragColor = vec4(col, a);
      }`,
  }));
  streaks.frustumCulled = false; streaks.renderOrder = 8; streaks.layers.set(LATE_LAYER);
  object.add(veil, streaks);
  let lit = false;
  const fwd = new THREE.Vector3();
  const set = (amount: number, camera: THREE.Camera, t: number) => {
    if (!lit) { let root: THREE.Object3D = object; while (root.parent) root = root.parent; sceneLights(root, U); lit = root !== object; }
    object.visible = amount > 0.002;
    U.uAmt.value = amount; U.uTime.value = t;
    camera.getWorldDirection(fwd);
    SU.uBoxC.value.copy(camera.position).addScaledVector(fwd, 12);
  };
  return { object, set };
};

vfx.add("avalanche", (p: AvalancheParams, seed) => {
  const start = p.start ?? 0, speed = p.speed ?? 1, END = p.end ?? 25, LEVEL = p.level ?? 16, G = p.ground ?? 0.35, settle = p.settle ?? 4;
  const M = motion(END), group = new THREE.Group(); group.name = "avalanche";
  const r = rng(seed + 5);
  /** the front's lobes: the centre leads, the sides lag; fully lobed once it is out on the valley floor */
  const lobe = toeLobe;
  const frontAt = (x: number, zf: number) => zf + lobe(x) * smooth(-200, -120, zf) - 0.006 * x * x * (1 - smooth(-200, -120, zf));
  const toeZ = (x: number) => END + lobe(x);
  const lateral = (x: number) => 1 - smooth(60, 118, Math.abs(x));

  // ---------------------------------------------------------------- the flow / deposit surface
  const cols: number[] = []; for (let x = -124; x <= 124.001;) { cols.push(x); const a = Math.abs(x); x += a < 36 ? 1 : a < 70 ? 2 : 4; }
  const rows: number[] = []; for (let z = -240; z <= END + 16.001; z += 1) rows.push(z);
  const nx = cols.length, nz = rows.length, N = nx * nz;
  const base = new Float32Array(N), rise = new Float32Array(N), big = new Float32Array(N), med = new Float32Array(N), small = new Float32Array(N), face = new Float32Array(N), chunk = new Float32Array(N), ripple = new Float32Array(N);
  const sd = seed + 11, SD = TOWN_SNOW_SD;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = cols[i], z = rows[j];
    base[k] = mountainHeight(x, z);
    rise[k] = 0.3 * LEVEL * smooth(-145, -195, z);
    // (the same noise as the snowy town's buried fill, so the end state matches it)
    big[k] = (fbm(x / 24, z / 24, SD + 21) - 0.5) * 2; med[k] = (fbm(x / 7.5, z / 7.5, SD + 22) - 0.5) * 2; small[k] = (vnoise(x / 2, z / 2, SD + 23) - 0.5) * 2;
    chunk[k] = (vnoise(x / 1.3, z / 1.3, SD + 26) - 0.5) * 2;
    ripple[k] = 0.05 * Math.sin((x * 0.35 + z * 0.94) * 4.6 + 3 * fbm(x / 5, z / 5, SD + 24)) * smooth(0.45, 0.7, fbm(x / 9, z / 9, SD + 25));
    // on the face: how much of the moving sheet runs here (the track between the forests, not on the cliff itself)
    const sl = Math.hypot(mountainHeight(x + 1, z) - mountainHeight(x - 1, z), mountainHeight(x, z + 1) - mountainHeight(x, z - 1)) / 2;
    face[k] = z < -180 ? (1 - smooth(40 + 0.25 * (z + 240), 58 + 0.25 * (z + 240), Math.abs(x))) * (1 - smooth(1.4, 2.6, sl)) : 0;
  }
  const pos = new Float32Array(N * 3), uv = new Float32Array(N * 2);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; pos[k * 3] = cols[i]; pos[k * 3 + 2] = rows[j]; uv[k * 2] = cols[i] / 12; uv[k * 2 + 1] = rows[j] / 12; }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", posAttr); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const body = new THREE.Mesh(geo, hazed(snow().clone(), "hazed-snow"));
  body.frustumCulled = false; body.receiveShadow = true; body.castShadow = false; body.name = "avalanche flow";
  group.add(body);

  /** the deposit's top in the street at distance d behind the front (snowy-town buried-fill profile) */
  const fillTop = (k: number, x: number, d: number, head: number, churn: number) => {
    if (d < -1.5) return -1e9;
    const F = 6, front = F * smooth(-1.0, 4.5, d) + 0.6 * Math.exp(-(((d - 4.2) / 1.6) ** 2)), bodyH = (LEVEL - G - F) * Math.pow(smooth(2, 16, d), 0.85);
    const lumpK = smooth(-0.5, 6, d), rough = 1 - smooth(4, 14, d), crown = 0.9 * Math.exp(-((x / 13) ** 2)) * smooth(4, 40, d);
    const L = 1.3 * big[k] + (0.55 + 0.5 * rough) * med[k] + (0.14 + 0.3 * rough) * small[k] + 0.25 * rough * chunk[k] + (ripple[k] * (1 - rough)) / 0.6;
    return G - 0.02 + Math.max(0, front + bodyH + rise[k] + crown + L * lumpK + head + churn) * lateral(x);
  };
  /** the surface at (x, z) at time t (for the lumps and puffs, which sit on it) */
  const surfaceAt = (x: number, z: number, zf: number, vn: number) => {
    const b = mountainHeight(x, z), d = frontAt(x, zf) - z;
    let y = b;
    if (d > 0 && z < -180) y = b + 4.5 * vn * smooth(0, 3, d) * (1 - smooth(45, 75, d)) + 0.8 * smooth(0, 3, d);
    if (d > -1.5 && z > -215) {
      const F = 6, f = F * smooth(-1.0, 4.5, d) + (LEVEL - G - F) * Math.pow(smooth(2, 16, d), 0.85) + 0.3 * LEVEL * smooth(-145, -195, z);
      y = Math.max(y, G + (f + 8 * vn * smooth(-0.5, 2.5, d) * Math.exp(-Math.max(0, d - 3) / 8)) * lateral(x));
    }
    return y;
  };
  let lastKey = NaN;
  const updateBody = (t: number) => {
    // once it has stopped the surface no longer changes: skip the work (the result is the same for every t >= T)
    const key = Math.min(t, M.T); if (key === lastKey) return; lastKey = key;
    const m = M.at(t), vn = m.v / M.vmax, Hh = 8 * vn;
    for (let i = 0; i < nx; i++) {
      const x = cols[i], zfx = frontAt(x, m.z);
      for (let j = 0; j < nz; j++) {
        const k = j * nx + i, z = rows[j], d = zfx - z;
        let y = -1e9;
        if (d > 0 && face[k] > 0) {
          // the moving sheet on the face: thick behind the head, draining away, leaving a scoured layer
          const sheet = (1.2 + 5.5 * vn) * smooth(0, 3, d) * (1 - smooth(40, 80, d)) + 0.9 * smooth(0, 3, d) * (1 - smooth(70, 130, d));
          const churn = 1.4 * vn * (vn2(x * 0.3, (z - m.z) * 0.3 + t * 2.2, sd + 30) - 0.5) * 2 * smooth(0, 2, d) * Math.exp(-d / 14);
          y = base[k] + (sheet + churn) * face[k];
        }
        if (z > -215) {
          const head = Hh * smooth(-0.5, 2.5, d) * Math.exp(-Math.max(0, d - 3) / 8);
          const churn = 1.8 * vn * (vn2(x * 0.28, (z - m.z) * 0.28 + t * 2.0, sd + 31) - 0.5) * 2 * smooth(0, 2, d) * Math.exp(-d / 16);
          y = Math.max(y, fillTop(k, x, d, head, churn));
        }
        pos[k * 3 + 1] = y > base[k] + 0.06 ? y : base[k] - 0.6;
      }
    }
    posAttr.needsUpdate = true;
    geo.computeVertexNormals();
  };

  // ---------------------------------------------------------------- the slab's blocks
  // a broken piece of slab: angular, flat fracture faces (world-ish UVs for the snow texture: block-local, 6 studs a tile)
  const withUv = (g0: THREE.BufferGeometry) => { const g = g0.clone(); boxProjectUv(g, 1 / 6); return g; };
  const blockGeo = withUv(brokenBlock(7211, 0.45));
  // the slab breaks first in the middle, the failure running out to both ends; slabs of all sizes, then fragments
  const blocks: { x: number; y: number; z: number; w: number; h: number; d: number; k: number; spin: number; yaw: number; roll: number; brk: number; delay: number; tilt: number }[] = [];
  for (let x = -MOUNTAIN.slabHalf + 3; x <= MOUNTAIN.slabHalf - 3;) {
    const w = 3 + r() * 6.5, s = slabAt(x + w / 2); x += w;
    if (s.e < 0.15) continue;
    const u0 = s.uc - s.O * 0.8, u1 = crackU(x), rowsN = 2 + Math.floor(r() * 2), du = (u1 - u0) / rowsN;
    for (let q = 0; q < rowsN; q++) {
      const u = u0 + du * (q + 0.5), y = s.top(Math.max(u, s.uc)) - s.T * 0.5;
      blocks.push({ x: x - w / 2 + (r() - 0.5) * 1.5, y, z: MOUNTAIN.foot - u, w: w * (0.8 + r() * 0.3), h: s.T * (0.55 + r() * 0.4), d: du * (0.8 + r() * 0.35), k: 0.8 + r() * 0.2,
        spin: (1.2 + r() * 2.6) * (r() < 0.5 ? 1 : 1.3), yaw: (r() - 0.5) * 1.4, roll: (r() - 0.5) * 1.6, brk: 0.7 + r() * 1.1, delay: (Math.abs(x) / MOUNTAIN.slabHalf) * 0.35 + q * 0.06 + r() * 0.08, tilt: (r() - 0.5) * 0.25 });
    }
  }
  const blockMesh = new THREE.InstancedMesh(blockGeo, hazed(snow().clone(), "hazed-snow"), blocks.length);
  blockMesh.frustumCulled = false; blockMesh.castShadow = false; group.add(blockMesh);
  const TIP = 0.45, pivot = new THREE.Vector3(0, MOUNTAIN.cliffTop, MOUNTAIN.foot - cliffU(0));
  const tipMatrix = (t: number) => {
    const a = smooth(0, TIP, t), ang = 0.22 * a * a, slide = 2.2 * a * a;
    return new THREE.Matrix4().makeTranslation(0, -slide * 0.55, slide * 0.8).multiply(new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z))
      .multiply(new THREE.Matrix4().makeRotationX(ang)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  };

  // ---------------------------------------------------------------- debris: broken blocks riding the head
  // picked up from the head as it comes down the valley, tumbling end over end on it, coming to rest at the toe exactly
  // where the snowy town's buried street has them (same generator, same seed); those that would end up in a house are
  // left out (found once, by looking down on the scene from above each resting place)
  const debrisAll = toeDebris(toeZ, TOWN_SNOW_SD + 31).filter((b) => Math.abs(b.x) <= 70);
  const debris = debrisAll.slice(0, Math.round(debrisAll.length * Math.min(1, Math.max(0, p.chunks ?? 1)))).map((b, i) => {
    const born = 2.2 + 3.4 * r(), zb = M.at(born).z, L = Math.max(1, END - zb), s = Math.cbrt(b.w * b.h * b.d);
    return { ...b, born, zb, turns: Math.max(1, Math.round(L / (Math.PI * 2 * (0.9 + s) * 2.2))), axis: (r() - 0.5) * 0.5, i, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(b.tx * Math.PI / 180, b.yaw * Math.PI / 180, b.tz * Math.PI / 180)) };
  });
  const dGeos = blockVariants().map(withUv), dMat = hazed(snow().clone(), "hazed-snow");
  const dMeshes = dGeos.map((g, v) => {
    const n = Math.max(1, debris.filter((b) => b.v === v).length), m = new THREE.InstancedMesh(g, dMat, n);
    m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; group.add(m);
    return m;
  });
  let housed: boolean[] | null = null;
  /** the deposit's top at (x, z) as drawn this frame (bilinear on the flow grid) */
  const bodyY = (x: number, z: number) => {
    let lo = 0, hi = nx - 1; while (hi - lo > 1) { const m2 = (lo + hi) >> 1; if (cols[m2] <= x) lo = m2; else hi = m2; }
    const fz = Math.min(nz - 1.001, Math.max(0, z - rows[0])), j = Math.floor(fz), b = fz - j, a = Math.min(1, Math.max(0, (x - cols[lo]) / (cols[hi] - cols[lo])));
    const y = (k: number) => pos[k * 3 + 1];
    const k0 = j * nx + lo;
    return (y(k0) * (1 - a) + y(k0 + 1) * a) * (1 - b) + (y(k0 + nx) * (1 - a) + y(k0 + nx + 1) * a) * b;
  };

  // ---------------------------------------------------------------- the powder cloud
  // soft billows boil up off the head (the dense core), small feathered curls of spray come off its front and tops; the cloud
  // runs out past the deposit and dies there. A camera it reaches is put inside it: a whiteout of flying snow.
  const amount = p.cloud ?? 1, nPuffs = Math.round(440 * amount);
  const cloud = new PuffCloud(Math.max(1, nPuffs), "#e9eef8");
  group.add(cloud.mesh);
  const white = whiteout();
  group.add(white.object);
  type Seed = { born: number; x: number; r0: number; up: number; ahead: number; life: number; rot: number; spin: number; v: number; dy: number; shade: number; kind: 0 | 1 | 2; stretch: number };
  const seeds: Seed[] = [];
  const nB = Math.round(nPuffs * 0.13), nS = Math.round(nPuffs * 0.27), nC = nPuffs - nB - nS;
  for (let i = 0; i < nPuffs; i++) {
    const kind: 0 | 1 | 2 = i < nB ? 0 : i < nB + nC ? 1 : 2;
    const j = kind === 1 ? (i - nB) / nC : kind === 2 ? (i - nB - nC) / nS : i / nB;
    const born = kind === 0 ? 0.3 + j * 0.9 + r() * 0.15 : kind === 1 ? 0.6 + 8.9 * Math.pow(j, 1.5) + (r() - 0.5) * 0.3 : 0.9 + 8.6 * j + (r() - 0.5) * 0.4;
    const onFace = born < 2.6, wide = onFace ? 42 : 70;
    seeds.push({ born, kind, x: (r() - 0.5) * 2 * wide * Math.sqrt(r()),
      r0: kind === 0 ? 3 + r() * 3.5 : kind === 2 ? 1.6 + r() * 2.4 : onFace ? 5.5 + r() * 6.5 : 3.6 + r() * 5,
      up: kind === 0 ? 2 + r() * 3 : kind === 2 ? 2.5 + r() * 4 : onFace ? 5 + r() * 6 : 1.8 + r() * 2.6,
      ahead: kind === 2 ? 1.25 + r() * 0.35 : 0.9 + r() * 0.5, life: kind === 2 ? 1.1 + r() * 1.3 : (born > 6 ? 3 : 5) + r() * 3,
      rot: kind === 2 ? (r(), r() * 6.3) : r() * 6.3, spin: (r() - 0.5) * (kind === 2 ? 1.6 : 0.4), v: kind === 2 ? 3 : Math.floor(r() * 3), dy: r(), shade: 0.85 + r() * 0.15, stretch: kind === 2 ? 1 + r() * 0.15 : 1 });
  }
  const r2 = (v: number) => { const s2 = Math.sin(v * 91.7 + 3.1) * 43758.5453; return s2 - Math.floor(s2); };
  const REACH = 24;   // how far past the toe the powder runs out
  const puffAt = (q: Seed, t: number, out: Puff[]) => {
    const a = t - q.born; if (a <= 0) return;
    const b = M.at(q.born), tc = 1.8;
    const onFace = q.born < 2.6, rr = q.r0 * (1 + (onFace ? 1.7 : 1.1) * (1 - Math.exp(-a / 2.2))) + (onFace ? 0.6 : 0.3) * a;
    let x0 = q.x, z0 = frontAt(x0, b.z), y0: number, z: number;
    if (q.kind === 0) {
      x0 = (r2(q.rot) - 0.5) * 2 * MOUNTAIN.slabHalf * Math.min(1, 0.3 + q.born * 1.2);
      const s = slabAt(x0); z0 = MOUNTAIN.foot - (s.uc - s.O * (q.dy < 0.5 ? 0.5 : -1.5)); y0 = s.yc + s.T * (q.dy < 0.5 ? 0.4 : 1.1);
      z = z0 + 7 * a;
    } else {
      z = Math.min(z0 + b.v * q.ahead * tc * (1 - Math.exp(-a / tc)), toeZ(x0) + REACH - rr * 0.3);
      y0 = 0;
    }
    const m = M.at(t), vn = m.v / M.vmax, xw = x0 * (1 + 0.12 * (1 - Math.exp(-a / 2)));
    const ground = surfaceAt(xw, Math.min(z, END + 20), m.z, vn);
    const cap = onFace ? 62 : 30, rise = Math.min(cap - rr * 0.5, q.up * (0.3 + 0.7 * b.v / M.vmax) * Math.pow(a, 0.85) * (1 - 0.3 * smooth(4, 10, a))) - 0.8 * smooth(M.T - 4, M.T + settle, t) * a;
    const y = q.kind === 0 ? Math.max(y0 + rise * 0.6 - 9 * a * a, ground + rr * 0.3)
      : q.kind === 2 ? ground + rr * 0.4 + Math.max(0, rise) * 1.05 + 0.8 * q.dy * rr
      : Math.max(ground + rr * (0.25 + 0.5 * q.dy), ground) + Math.max(0, rise);
    const fade = smooth(0, q.kind === 0 ? 0.2 : 0.45, a) * (1 - smooth(q.life, q.life + (q.kind === 2 ? 1 : 3), a)) * (1 - smooth(M.T - 4, M.T + settle, t))
      * (1 - 0.6 * smooth(toeZ(x0) + 6, toeZ(x0) + REACH, z));
    const lowK = smooth(0, 22, y - ground);
    out.push({ x: xw, y, z, r: rr, a: fade * (q.kind === 2 ? 0.34 : 0.9), rot: q.rot + q.spin * a, v: q.v, stretch: q.stretch, shade: q.shade * (0.62 + 0.38 * lowK) });
  };

  // ---------------------------------------------------------------- per frame
  const dummy = new THREE.Object3D();
  let slabRef: THREE.Object3D | null | undefined, crackRef: THREE.Object3D | null | undefined;
  const update = (f: number, camera: THREE.PerspectiveCamera) => {
    const t = ((f - start) / 30) * speed;
    let root: THREE.Object3D = group; while (root.parent) root = root.parent;
    syncHaze(root);
    if (slabRef === undefined) slabRef = root.getObjectByName("mountainSlab") ?? null;
    if (crackRef === undefined) crackRef = root.getObjectByName("mountainCrack") ?? null;
    // before the release nothing shows (the mountain's own slab sits there); then it tips (the mountain applies the
    // matrix: it is updated after the shot's effects), then it is replaced by the blocks
    if (slabRef) { slabRef.userData.tip = t >= 0 && t < TIP ? tipMatrix(t) : null; slabRef.visible = t < TIP; }
    if (crackRef) crackRef.userData.released = t >= TIP;
    group.visible = t >= 0;
    if (t < 0) return;
    const m = M.at(t), vn = m.v / M.vmax;
    updateBody(t);
    // blocks: shown once the slab has tipped; they fall off the cliff, ride the flow, and break up
    const tipM = tipMatrix(TIP), v3 = new THREE.Vector3();
    blocks.forEach((b, i) => {
      const a = t - TIP - b.delay;
      const aa = Math.max(0, a);
      v3.set(b.x, b.y, b.z).applyMatrix4(tipM);
      const z = v3.z + (M.at(TIP + aa).z - M.at(TIP).z) * b.k + 4 * aa;
      const ground = mountainHeight(b.x, z) + b.h * 0.3;
      const y = Math.max(v3.y - 0.5 * 34 * aa * aa, ground);
      // until it lets go it sits in the tipped slab; then it tumbles, and breaks up once it has hit the slope
      const sc = t < TIP ? 0 : (a < 0 ? 1 : 1 - smooth(b.brk, b.brk + 0.9, aa));
      dummy.position.set(b.x + b.roll * aa * 2.5, y, z);
      dummy.rotation.set(0.22 + b.tilt + b.spin * aa * aa * 1.5, b.yaw * aa, b.roll * aa * 1.4);
      dummy.scale.set(b.w * sc + 1e-4, b.h * sc + 1e-4, b.d * sc + 1e-4);
      dummy.updateMatrix(); blockMesh.setMatrixAt(i, dummy.matrix);
    });
    blockMesh.instanceMatrix.needsUpdate = true;
    // debris rides the head, tumbling, and comes to rest along the toe, tilted and half sunk
    if (!housed) {
      const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), others = root.children.filter((o) => o !== group);
      rc.far = 120; rc.camera = camera;
      housed = debris.map((b) => {
        if (Math.abs(b.x) < 9.3) return false;   // the street itself: no house there
        rc.set(new THREE.Vector3(b.x, 90, b.z), down);
        const hit = rc.intersectObjects(others, true)[0];
        return !!hit && hit.point.y > surfaceAt(b.x, b.z, END, 0) + 1.5;
      });
    }
    const slot = new Array(dMeshes.length).fill(0), rq = new THREE.Quaternion(), ax = new THREE.Vector3();
    for (const b of debris) {
      const mesh = dMeshes[b.v], i = slot[b.v]++;
      if (housed[b.i] || t < b.born) { dummy.position.set(0, -50, 0); dummy.scale.setScalar(1e-4); dummy.quaternion.identity(); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); continue; }
      const z = frontAt(b.x, m.z) - b.dd, g = Math.min(1, Math.max(0, (m.z - b.zb) / (END - b.zb))), ang = b.turns * Math.PI * 2 * g;
      const ground = Math.max(bodyY(b.x, z), mountainHeight(b.x, z), G), s = Math.cbrt(b.w * b.h * b.d);
      const y = ground + b.h * (0.5 - b.sink) * (1 - vn) + vn * (0.55 * s + 0.6 * s * Math.abs(Math.sin(ang)));
      ax.set(Math.cos(b.axis), 0, Math.sin(b.axis));
      dummy.quaternion.copy(rq.setFromAxisAngle(ax, ang)).multiply(b.q);
      dummy.position.set(b.x, y, z);
      const sc = smooth(b.born, b.born + 0.35, t);
      dummy.scale.set(b.w * sc + 1e-4, b.h * sc + 1e-4, b.d * sc + 1e-4);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    for (const mesh of dMeshes) mesh.instanceMatrix.needsUpdate = true;
    // powder
    const list: Puff[] = [];
    for (const q of seeds) puffAt(q, t, list);
    cloud.set(list, camera, t);
    white.set(smooth(0.12, 0.7, cloud.immersion), camera, t);
  };
  return { object: group, update };
});

/** where the avalanche's deposit ends (for other effects): the toe's z at x for a given end */
export const avalancheToe = (x: number, end = 25) => end + toeLobe(x);
