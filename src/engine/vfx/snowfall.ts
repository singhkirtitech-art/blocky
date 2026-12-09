// "snowfall": falling snow for Don't Answer The Midnight Knock. A pure function of the frame: every flake starts at a
// seeded point in a box and drifts down with the wind and a slow swirl of its own; the box wraps (flakes leaving one face
// come back through the opposite one, faded at the faces), so the snow never runs out and needs no state.
// By default the box travels with the camera (flakes stay put in the world while the camera moves; the box is only
// re-centred), so the same effect works in any shot. Points with a soft round disc, sized in world units: far flakes
// shrink to fine specks (kept at least ~1.5 px, faded by their size) and fade into the haze; flakes close to the lens
// grow into large, soft, out-of-focus discs. A second, small layer of `near` flakes just in front of the lens gives a
// close-up those few big soft flakes drifting past.
//
// params (all optional):
//   count 4000        flakes in the main box            near 10           big soft flakes close to the lens
//   box [70, 34, 70]  size of the main box (studs)      centre [x, y, z]  a fixed box centre (else it follows the camera)
//   ahead 0.35        (follow) how far ahead of the camera the box sits, as a fraction of its depth
//   size 0.09         flake diameter (studs)            nearSize 0.08     diameter of the near flakes (studs)
//   speed 2.2         fall speed (studs/s)              wind [0.7, 0, -0.25]  drift (studs/s), any direction
//   swirl 0.5         side-to-side sway (studs)         opacity 0.7       color "#e8eefc"
//   far 140           flakes fade out towards this distance     focus 2.5   flakes nearer than this go soft
//   start 0           frame at which the snow is already falling (shift the pattern)
import * as THREE from "three";
import { rng } from "../core/rng";
import { vfx } from "./index";

const VERT = /* glsl */ `
  attribute vec4 aRnd;
  uniform float uT, uFall, uSwirl, uSize, uPx, uOpacity, uFar, uFocus;
  uniform vec3 uBox, uCentre, uWind;
  varying float vA; varying float vSoft;
  void main() {
    float sp = 0.75 + 0.5 * aRnd.x;
    vec3 drift = (uWind + vec3(0.0, -uFall, 0.0)) * uT * sp;
    vec3 sway = uSwirl * (0.5 + aRnd.w) * vec3(sin(uT * (0.55 + 0.6 * aRnd.y) + aRnd.z * 6.283), 0.25 * sin(uT * 1.3 + aRnd.x * 6.283), cos(uT * (0.45 + 0.5 * aRnd.z) + aRnd.w * 6.283));
    vec3 q = fract((position * uBox + drift + sway - uCentre) / uBox + 0.5) - 0.5;  // -0.5..0.5 inside the box round the centre
    vec3 e = smoothstep(0.5, 0.4, abs(q));
    vec4 mv = modelViewMatrix * vec4(uCentre + q * uBox, 1.0);
    gl_Position = projectionMatrix * mv;
    float d = max(-mv.z, 0.05);
    float px = uPx * 0.5 * uSize * (0.6 + 0.8 * aRnd.y) * projectionMatrix[1][1] / d;
    float soft = smoothstep(uFocus, uFocus * 0.2, d);
    px *= 1.0 + soft * 1.6;
    float a = uOpacity * e.x * e.y * e.z * smoothstep(uFar, uFar * 0.45, d) * smoothstep(0.3, 0.7, d) * mix(1.0, 0.45, soft) * (0.7 + 0.3 * aRnd.z);
    if (px < 1.5) { a *= px * px / 2.25; px = 1.5; }   // a speck smaller than a pixel: keep its share of light, not its size
    gl_PointSize = min(px, 300.0);
    vA = a; vSoft = soft;
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uColor; varying float vA; varying float vSoft;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(vec2(c.x, c.y * mix(0.72, 1.0, vSoft))) * 2.0;   // a little taller than wide: the fall smears it
    float a = (1.0 - smoothstep(mix(0.3, 0.0, vSoft), 1.0, r)) * vA;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, a);
  }`;

type Layer = { pts: THREE.Points; mat: THREE.ShaderMaterial };
const NEAR_DEPTH = 4.4;
const layer = (n: number, seed: number, u: Record<string, unknown>): Layer => {
  const r = rng(seed), base = new Float32Array(n * 3), rnd = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { base.set([r(), r(), r()], i * 3); rnd.set([r(), r(), r(), r()], i * 4); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(base, 3));
  geo.setAttribute("aRnd", new THREE.BufferAttribute(rnd, 4));
  const uniforms: Record<string, THREE.IUniform> = {};
  for (const [k, v] of Object.entries(u)) uniforms[k] = { value: v };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 5;
  // flake sizes are in world units: convert with the real height of the target being drawn (supersampling included)
  const vp = new THREE.Vector4();
  pts.onBeforeRender = (renderer) => { renderer.getCurrentViewport(vp); mat.uniforms.uPx.value = vp.w > 0 ? vp.w : renderer.domElement.height; };
  return { pts, mat };
};

vfx.add("snowfall", (p, seed) => {
  const box = new THREE.Vector3(...((p.box ?? [70, 34, 70]) as [number, number, number]));
  const nearBox = new THREE.Vector3(3, 3, NEAR_DEPTH);
  const common = {
    uT: 0, uFall: p.speed ?? 2.2, uWind: new THREE.Vector3(...((p.wind ?? [0.7, 0, -0.25]) as [number, number, number])), uSwirl: p.swirl ?? 0.5,
    uPx: 1080, uOpacity: p.opacity ?? 0.7, uColor: new THREE.Color(p.color ?? "#e8eefc"), uFocus: p.focus ?? 2.5,
  };
  const main = layer(p.count ?? 4000, seed, { ...common, uBox: box, uCentre: new THREE.Vector3(...((p.centre ?? [0, 12, 0]) as [number, number, number])), uSize: p.size ?? 0.09, uFar: p.far ?? 140 });
  const nearN = p.near ?? 10;
  const near = nearN > 0 ? layer(nearN, seed + 101, { ...common, uBox: nearBox, uCentre: new THREE.Vector3(), uSize: p.nearSize ?? 0.08, uFar: 30, uOpacity: (p.opacity ?? 0.7) * 0.9 }) : null;
  const g = new THREE.Group();
  g.add(main.pts);
  if (near) g.add(near.pts);
  const follow = !p.centre, ahead = p.ahead ?? 0.35, fwd = new THREE.Vector3(), start = p.start ?? 0;
  return {
    object: g,
    update: (f, cam) => {
      const t = (f - start) / 30 + 1000; // well into the fall, so the pattern is already spread at frame 0
      cam.updateMatrixWorld();
      cam.getWorldDirection(fwd);
      if (follow) main.mat.uniforms.uCentre.value.copy(cam.position).addScaledVector(fwd, box.z * ahead);
      main.mat.uniforms.uT.value = t;
      if (near) {
        // the near box fills the view just in front of the lens (sized from the lens, laid along the axis it looks down)
        const dMid = 0.6 + NEAR_DEPTH / 2, hh = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dMid * 2.6, ww = hh * cam.aspect;
        if (Math.abs(fwd.z) >= Math.abs(fwd.x)) nearBox.set(ww, hh, NEAR_DEPTH); else nearBox.set(NEAR_DEPTH, hh, ww);
        near.mat.uniforms.uCentre.value.copy(cam.position).addScaledVector(fwd, dMid);
        near.mat.uniforms.uT.value = t;
      }
    },
  };
});
