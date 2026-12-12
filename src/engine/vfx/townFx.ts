// Small prop effects for "Dragons Hatch On Birthdays" (owned by the hill-and-props helper). Stateless like every
// effect: what shows at frame f is computed from f and the seed only.
//
//   pepperPuff  a puff of ground pepper from a shaker (or a sneeze into one): a burst of dark grains and a brown-grey
//               haze that shoots out, spreads, slows on the air, then drifts and settles while it fades
//     {"type": "pepperPuff", "at": [x, y, z], "f": 20}                         one burst at frame 20 (shot frames)
//     {"type": "pepperPuff", "at": [...], "f": [20, 26, 32]}                   one burst per shake
//     {"type": "pepperPuff", "at": [...], "f": 20, "every": 6, "times": 4}     the same, for the "shakePot" clip
//     optional: dir [x, y, z] (default [0, 0.35, 1]: out and a little up), spread (deg, 38), power (1: about 0.9 studs
//     of throw), count (grains per burst, 150), dust (haze puffs per burst, 16), drift [x, y, z] (studs/s, [0.12, 0.04, 0.05]),
//     life (frames, 80), size (grain size scale, 1), haze (0..1 haze strength, 1)
//   rainGlass   rain on a window pane: beads that cling, grow, then slip down in jerks leaving a trail of droplets,
//               plus small still droplets. A transparent overlay: put it on the inside face of the glass.
//     {"type": "rainGlass", "pos": [x, y, z], "width": 4.6, "height": 4.6, "rotY": 90}   (the plane faces +z before rotY)
//     optional: drop (bead size scale, 1), density (0..2, 1), speed (1), light ([x, y] direction of the highlight in the
//     pane, [-0.5, 0.8]), tint ("#dfe8f2"), opacity (1)
//     For the kitchen set's window (left wall at x = -width/2): pos [-W/2 + 0.36, (y0 + y1)/2, window.z], rotY 90,
//     width = window.width - 0.6, height = y1 - y0 - 0.6 (inside the frame).
import * as THREE from "three";
import { rng } from "../core/rng";
import { vfx } from "./index";

// ---------------------------------------------------------------- pepperPuff
const PUFF_VERT = /* glsl */ `
  attribute vec4 aR; attribute vec4 aR2;
  uniform float uT, uT0, uPower, uLife, uSize, uPx, uDust, uSpread; uniform vec3 uDir, uDrift, uSide, uUp;
  varying float vA; varying float vTone; varying float vSoft;
  void main() {
    float t = uT - uT0;                                   // seconds since the burst
    // a direction in the cone round uDir (uniform over the cap), a speed (most grains slower than the fastest)
    float ca = mix(1.0, cos(uSpread), aR.x), sa = sqrt(max(0.0, 1.0 - ca * ca)), ph = aR.y * 6.2831853;
    vec3 d = normalize(uDir * ca + (uSide * cos(ph) + uUp * sin(ph)) * sa);
    float sp = uPower * mix(0.35, 1.0, pow(aR.z, 0.6)) * (uDust > 0.5 ? 0.55 : 1.0) * 2.6;
    float k = uDust > 0.5 ? 2.4 : 3.4;                    // air drag: the burst slows quickly
    float tt = max(t, 0.0);
    vec3 p = position + d * sp * (1.0 - exp(-k * tt)) / k;
    // light grains sink slowly towards a small terminal speed; the haze hardly at all
    float g = (uDust > 0.5 ? 0.05 : 0.32) * (0.5 + aR.w);
    p.y -= g * (tt - (1.0 - exp(-1.6 * tt)) / 1.6);
    // as it slows it is taken by the air: a drift and a slow, soft swirl
    float ease = smoothstep(0.0, 0.9, tt);
    p += uDrift * (tt - 0.45 * (1.0 - exp(-2.2 * tt))) * (0.7 + 0.6 * aR2.x);
    p += vec3(sin(tt * 1.3 + aR2.y * 6.28), 0.5 * sin(tt * 1.1 + aR2.z * 6.28), cos(tt * 1.5 + aR2.w * 6.28)) * 0.07 * ease * (0.5 + aR.z);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float life = uLife * (0.6 + 0.4 * aR2.x);
    vA = step(0.0, t) * smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(life * 0.45, life, t));
    float dist = max(0.3, -mv.z);
    float wsz;
    if (uDust > 0.5) { wsz = mix(0.1, 0.55, 1.0 - exp(-2.0 * tt)) * (0.6 + 0.8 * aR2.y); vA *= 0.3 * (1.0 - smoothstep(0.0, life, t) * 0.4); }
    else wsz = uSize * (0.022 + 0.022 * aR2.z);
    gl_PointSize = clamp(uPx * 0.5 * wsz * projectionMatrix[1][1] / dist, uDust > 0.5 ? 2.0 : 1.6, 160.0);
    // a grain smaller than a pixel still shows, fainter
    if (uDust < 0.5) vA *= clamp(uPx * 0.5 * wsz * projectionMatrix[1][1] / dist / 1.6, 0.45, 1.0);
    vTone = aR2.w; vSoft = uDust;
  }`;
const PUFF_FRAG = /* glsl */ `
  uniform vec3 uDark, uFleck, uHaze; varying float vA; varying float vTone; varying float vSoft;
  void main() {
    vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0;
    if (vSoft > 0.5) {
      float a = smoothstep(1.0, 0.0, r); a *= a;
      gl_FragColor = vec4(uHaze, a * vA);
    } else {
      float a = smoothstep(1.0, 0.55, r);
      vec3 col = vTone > 0.84 ? uFleck : mix(uDark, uDark * 1.6, vTone);   // black-brown grains, a few pale husk flecks
      gl_FragColor = vec4(col, a * vA);
    }
    if (gl_FragColor.a < 0.004) discard;
  }`;

vfx.add("pepperPuff", (p, seed) => {
  const at = new THREE.Vector3(...((p.at ?? [0, 3, 0]) as [number, number, number]));
  let frames: number[] = Array.isArray(p.f) ? p.f : [p.f ?? 0];
  if (p.every && p.times) frames = Array.from({ length: p.times }, (_, i) => frames[0] + i * p.every);
  const dir = new THREE.Vector3(...((p.dir ?? [0, 0.35, 1]) as [number, number, number])).normalize();
  const side = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(side, dir).normalize();
  const group = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  const make = (n: number, dust: boolean, t0: number, sd: number) => {
    const r = rng(sd), pos = new Float32Array(n * 3), a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // grains leave from the holes (a small disc), the haze from round the cap
      const rr = (dust ? 0.06 : 0.035) * Math.sqrt(r()), ph = r() * Math.PI * 2;
      pos.set([at.x + side.x * rr * Math.cos(ph) + up.x * rr * Math.sin(ph), at.y + side.y * rr * Math.cos(ph) + up.y * rr * Math.sin(ph), at.z + side.z * rr * Math.cos(ph) + up.z * rr * Math.sin(ph)], i * 3);
      a.set([r(), r(), r(), r()], i * 4); b.set([r(), r(), r(), r()], i * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aR", new THREE.BufferAttribute(a, 4)); geo.setAttribute("aR2", new THREE.BufferAttribute(b, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uT: { value: 0 }, uT0: { value: t0 / 30 }, uPower: { value: p.power ?? 1 }, uLife: { value: (p.life ?? 80) / 30 }, uSize: { value: p.size ?? 1 },
        uPx: { value: 960 }, uDust: { value: dust ? 1 : 0 }, uSpread: { value: THREE.MathUtils.degToRad((p.spread ?? 38) * (dust ? 1.25 : 1)) },
        uDir: { value: dir }, uSide: { value: side }, uUp: { value: up }, uDrift: { value: new THREE.Vector3(...((p.drift ?? [0.12, 0.04, 0.05]) as [number, number, number])) },
        uDark: { value: new THREE.Color("#140e0a") }, uFleck: { value: new THREE.Color("#8a7458") }, uHaze: { value: new THREE.Color("#4e4236").multiplyScalar(p.haze === undefined ? 1 : 1) },
      },
      vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG,
    });
    if (dust) mat.uniforms.uLife.value *= 1.2;
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = dust ? 3 : 4;
    group.add(pts); mats.push(mat);
  };
  frames.forEach((f0, i) => {
    make(p.count ?? 150, false, f0, seed + i * 31 + 1);
    const nd = Math.round((p.dust ?? 16) * (p.haze ?? 1)); if (nd > 0) make(nd, true, f0, seed + i * 31 + 7);
  });
  return {
    object: group,
    update: (f, camera) => {
      const px = (camera as any).userData?.viewHeight ?? 960;
      for (const m of mats) { m.uniforms.uT.value = f / 30; m.uniforms.uPx.value = px; }
    },
  };
});

// ---------------------------------------------------------------- rainGlass
const GLASS_FRAG = /* glsl */ `
  uniform float uT, uDrop, uDensity, uOpacity; uniform vec2 uSize, uLight; uniform vec3 uTint; varying vec2 vUv;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  vec3 h31(float p) { vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.11369, 0.13787)); p3 += dot(p3, p3.yzx + 19.19); return fract(vec3((p3.x + p3.y) * p3.z, (p3.x + p3.z) * p3.y, (p3.y + p3.z) * p3.x)); }
  // one layer of sliding beads (after BigWings' "Heartfelt"): x = how much bead (with its normal offset in .yz), w = trail
  vec4 beads(vec2 UV, float t) {
    vec2 a = vec2(3.0, 1.0);
    vec2 uv = UV * a; uv.y += t * 0.25;
    vec2 id = floor(uv), gv = fract(uv) - 0.5;
    vec3 n = h31(id.x * 35.2 + id.y * 2376.1);
    if (n.z > 0.35 + 0.5 * uDensity) return vec4(0.0);
    float x = n.x - 0.5;
    float y = UV.y * 20.0;
    x += sin(y + sin(y)) * (0.5 - abs(x)) * (n.z - 0.5) * 0.6;
    float ti = fract(t * 0.6 + n.z);
    // stick, then slip: most of the cycle the bead clings and swells a little, then it runs down
    float yy = (smoothstep(0.0, 0.85, ti) * smoothstep(1.0, 0.85, ti) - 0.5) * 0.9 + 0.5;
    vec2 p = vec2(x, yy - 0.5);
    float d = length((gv - p) * a.yx);
    float r = 0.27 * uDrop * (0.75 + 0.5 * n.y);
    float body = smoothstep(r, r * 0.7, d);
    vec2 off = (gv - p) * a.yx / max(r, 1e-3);
    // the trail of small droplets left above the bead
    float tr = smoothstep(-0.05, 0.05, gv.y - p.y) * smoothstep(0.5, 0.0, gv.y - p.y) * smoothstep(0.08 * uDrop, 0.0, abs(gv.x - x));
    vec2 dl = gv; dl.y = (fract(dl.y * 8.0) - 0.5) / 8.0; dl.x -= x;
    float droplets = smoothstep(0.06 * uDrop, 0.02 * uDrop, length(dl * a.yx * 2.0)) * tr * fract(n.x * 7.0 + 0.3) * 1.2;
    return vec4(body, off * body, max(droplets, tr * 0.18));
  }
  // small still droplets
  vec3 still(vec2 uv, float t) {
    uv *= 9.0; vec2 id = floor(uv); uv = fract(uv) - 0.5;
    vec3 n = h31(id.x * 107.45 + id.y * 3543.654);
    vec2 p = (n.xy - 0.5) * 0.7;
    float d = length(uv - p);
    float fade = fract(t * 0.05 + n.z); fade = smoothstep(0.0, 0.05, fade) * smoothstep(1.0, 0.4, fade);
    float r = 0.18 * uDrop * (0.5 + n.z);
    float c = smoothstep(r, r * 0.6, d) * fade * step(n.y, 0.55 * uDensity + 0.2);
    return vec3(c, (uv - p) / max(r, 1e-3) * c);
  }
  void main() {
    vec2 UV = vUv * uSize / 1.3;   // one bead cell is 1.3 studs tall, a third of that wide
    float t = uT;
    vec4 L1 = beads(UV, t), L2 = beads(UV * 1.37 + 7.3, t * 1.07 + 3.1);
    vec3 S = still(UV, t);
    float body = clamp(L1.x + L2.x + S.x, 0.0, 1.0);
    vec2 off = L1.yz + L2.yz + S.yz;
    float trail = clamp(L1.w + L2.w, 0.0, 1.0);
    // a bead acts as a little lens: dark rim, the sky bright in its lower half (seen upside down), a sharp highlight
    float rim = smoothstep(0.55, 1.0, length(off)) * body;
    float lower = clamp(-off.y * 0.8 + 0.4, 0.0, 1.0) * body;
    float spec = smoothstep(0.86, 0.97, dot(normalize(off + 1e-4), normalize(uLight))) * smoothstep(0.3, 0.75, length(off)) * body;
    vec3 col = mix(uTint * 0.55, uTint * 1.15, lower);
    col = mix(col, vec3(0.08, 0.09, 0.1), rim * 0.6);
    col = mix(col, vec3(1.0), spec);
    float a = body * 0.55 + rim * 0.25 + spec * 0.6 + trail * 0.28 + 0.035;
    gl_FragColor = vec4(col * (1.0 - trail * 0.1), clamp(a, 0.0, 0.95) * uOpacity);
  }`;

vfx.add("rainGlass", (p) => {
  const w = p.width ?? 4.6, h = p.height ?? 4.6;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: {
      uT: { value: 0 }, uDrop: { value: p.drop ?? 1 }, uDensity: { value: p.density ?? 1 }, uOpacity: { value: p.opacity ?? 1 },
      uSize: { value: new THREE.Vector2(w, h) }, uLight: { value: new THREE.Vector2(...((p.light ?? [-0.5, 0.8]) as [number, number])) }, uTint: { value: new THREE.Color(p.tint ?? "#dfe8f2") },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GLASS_FRAG,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(...((p.pos ?? [0, 5, 0]) as [number, number, number])); m.rotation.y = THREE.MathUtils.degToRad(p.rotY ?? 0); m.renderOrder = 5;
  const speed = p.speed ?? 1;
  return { object: m, update: (f) => { mat.uniforms.uT.value = (f / 30) * speed; } };
});
