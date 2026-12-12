// Dragon eggs for "Dragons Hatch On Birthdays": the speckled pastel egg (1.1 studs tall, it sits on a birthday table
// next to the cake) and the round nest cushion it rests on. The dragons themselves are Blender models
// (blender/dragons.py -> public/models/dragon*.glb), posed by the "dragon" effect (src/engine/vfx/dragon.ts).
//
// The egg is built in pieces so the hatch can break it: a bottom shell and a cap split along a seeded zigzag crack,
// both with real thickness (a white inner shell and a rim along the break), plus a few small shards from round the crack.
// The crack lines are painted in a texture whose green channel says when each bit of crack appears; a material uniform
// (crack 0..1) reveals them, so the cracks spread over the shell before it opens.
//
// models:
//   "dragonEgg"       params: color (shell, pastel), color2 (lower shell), speck (speckle colour), speck2, crack 0..1
//                     (static cracks), seed. Origin: the bottom of the egg. Anchors: top [0, 1.1, 0], centre.
//   "dragonEggStand"  params: color (velvet), trim (piping and tassels), size 1. Origin: floor centre. Anchors: egg (where
//                     the egg's origin goes: in the cushion's dip).
import * as THREE from "three";
import { rng } from "../core/rng";
import { Kit } from "./kit";
import { cloth, metal } from "./mats";
import { surface } from "./props";
import { models, type Built } from "./registry";

export type EggParams = { color?: string; color2?: string; speck?: string; speck2?: string; crack?: number; seed?: number; height?: number };
export const EGG_H = 1.1;
const EGG_R = 0.4;

/** the egg's outline: radius at parameter t in [0, PI] (0 = bottom), height y(t). Wider at the bottom. */
const eggR = (t: number, R = EGG_R) => R * Math.sin(t) * (1 + 0.13 * Math.cos(t));
const eggY = (t: number, H = EGG_H) => (H / 2) * (1 - Math.cos(t)) * (1 - 0.04 * Math.sin(t));
/** t for a height y (bisection; eggY is increasing) */
const eggT = (y: number, H = EGG_H) => {
  let a = 0, b = Math.PI;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (eggY(m, H) < y) a = m; else b = m; }
  return (a + b) / 2;
};

/** the crack line round the egg: height of the break at angle u (0..1 round), a seeded irregular zigzag */
const crackLine = (seed: number, H: number) => {
  const r = rng(seed * 13 + 5), n = 11, pts: [number, number][] = [];
  for (let i = 0; i < n; i++) pts.push([(i + (r() - 0.5) * 0.35) / n, H * 0.66 + (i % 2 ? 1 : -1) * H * (0.035 + r() * 0.035) + (r() - 0.5) * H * 0.02]);
  return (u: number) => {
    const x = ((u % 1) + 1) % 1;
    let i = pts.findIndex((p) => p[0] > x);
    const a = i <= 0 ? [pts[n - 1][0] - 1, pts[n - 1][1]] : pts[i - 1], b = i === -1 ? [pts[0][0] + 1, pts[0][1]] : pts[i];
    const t = (x - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * t;
  };
};

// ---------------------------------------------------------------- textures (canvas; deterministic)
const texCache = new Map<string, THREE.Texture>();
/** the shell: a soft vertical pastel gradient with speckles (drawn wider near the poles so they stay round on the egg) */
const shellTexture = (c1: string, c2: string, s1: string, s2: string, seed: number) => {
  const key = [c1, c2, s1, s2, seed].join();
  const hit = texCache.get(key);
  if (hit) return hit;
  const W = 1024, Hh = 512, cv = document.createElement("canvas");
  cv.width = W; cv.height = Hh;
  const g = cv.getContext("2d")!, r = rng(seed);
  const grd = g.createLinearGradient(0, 0, 0, Hh);
  grd.addColorStop(0, c1); grd.addColorStop(0.55, c1); grd.addColorStop(1, c2);
  g.fillStyle = grd; g.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 520; i++) {
    const v = 0.04 + r() * 0.92, t = eggT((1 - v) * EGG_H), w = Math.max(0.08, eggR(t) / EGG_R);
    const big = r() < 0.12, rad = (big ? 7 + r() * 9 : 2 + r() * 4.5);
    g.globalAlpha = big ? 0.55 + r() * 0.25 : 0.45 + r() * 0.4;
    g.fillStyle = r() < 0.6 ? s1 : s2;
    const x = r() * W, y = v * Hh;
    for (const dx of [-W, 0, W]) { g.beginPath(); g.ellipse(x + dx, y, (rad / w) * 1.0, rad * 0.5 * (0.8 + r() * 0.4), (r() - 0.5) * 0.6, 0, Math.PI * 2); g.fill(); }
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping;
  texCache.set(key, t);
  return t;
};

/** crack network: red = crack, green = when it appears (0..1). The main break follows crackLine; branches run off it. */
const crackTexture = (seed: number, H: number) => {
  const key = "crack" + seed + "_" + H, hit = texCache.get(key);
  if (hit) return hit;
  const W = 1024, Hh = 512, cv = document.createElement("canvas");
  cv.width = W; cv.height = Hh;
  const g = cv.getContext("2d")!, r = rng(seed * 7 + 3), line = crackLine(seed, H);
  g.fillStyle = "#000"; g.fillRect(0, 0, W, Hh);
  g.lineCap = "round"; g.lineJoin = "round";
  // the main break starts at u0 and runs both ways round the egg (it appears as time goes on)
  const u0 = 0.18, N = 240;
  const seg = (x0: number, y0: number, x1: number, y1: number, time: number, w: number) => {
    const tt = Math.round(Math.min(1, Math.max(0, time)) * 255);
    g.strokeStyle = `rgb(255,${tt},0)`; g.lineWidth = w;
    for (const dx of [-W, 0, W]) { g.beginPath(); g.moveTo(x0 + dx, y0); g.lineTo(x1 + dx, y1); g.stroke(); }
  };
  for (const dir of [1, -1]) {
    for (let i = 0; i < N / 2; i++) {
      const ua = u0 + (dir * i) / N, ub = u0 + (dir * (i + 1)) / N;
      seg(ua * W, (1 - line(ua) / H) * Hh, ub * W, (1 - line(ub) / H) * Hh, 0.08 + 0.62 * (i / (N / 2)), 3.2);
    }
  }
  // branches: short jagged cracks off the main break, up and down, appearing after the break reaches them
  for (let b = 0; b < 26; b++) {
    const k = r(), u = u0 + (r() < 0.5 ? 1 : -1) * k * 0.5, start = 0.1 + 0.62 * k + 0.05;
    let x = u * W, y = (1 - line(u) / H) * Hh;
    const down = r() < 0.6 ? 1 : -1, len = 3 + Math.floor(r() * 4);
    for (let s = 0; s < len; s++) {
      const nx = x + (r() - 0.5) * 34, ny = y + down * (10 + r() * 16);
      seg(x, y, nx, ny, start + s * 0.04, 2.2 - s * 0.25);
      x = nx; y = ny;
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  texCache.set(key, t);
  return t;
};

/** the shell material: a pastel speckled shell with a soft sheen; uniform crack (0..1) shows the crack lines */
export const eggMaterial = (p: EggParams, seed: number) => {
  const H = p.height ?? EGG_H;
  const m = new THREE.MeshPhysicalMaterial({
    map: shellTexture(p.color ?? "#e6dcf8", p.color2 ?? "#f6efe0", p.speck ?? "#9a82d6", p.speck2 ?? "#7cc8b4", seed),
    roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35, sheen: 0.4, sheenColor: new THREE.Color("#fff4fa"), sheenRoughness: 0.6,
  });
  const crack = { value: p.crack ?? 0 };
  m.userData.crack = crack;
  const ct = crackTexture(seed, H);
  m.onBeforeCompile = (s) => {
    s.uniforms.uCrack = crack; s.uniforms.uCrackMap = { value: ct };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vEggUv;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvEggUv = uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vEggUv; uniform float uCrack; uniform sampler2D uCrackMap;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec4 ck = texture2D(uCrackMap, vEggUv);
        float on = ck.r * step(ck.g, uCrack * 1.02) * step(0.001, uCrack);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.1, 0.16), clamp(on, 0.0, 1.0));`);
  };
  m.customProgramCacheKey = () => "dragonEggShell";
  return m;
};

// ---------------------------------------------------------------- the egg in pieces
export type EggPieces = { bottom: THREE.Object3D; cap: THREE.Object3D; shards: THREE.Object3D[]; material: THREE.MeshPhysicalMaterial; capCentre: THREE.Vector3; height: number };

/** a shell surface between heights y0(u) and y1(u) (u round the egg), outer at radius scale 1, inner at (1 - thick) */
const shellBand = (y0: (u: number) => number, y1: (u: number) => number, H: number, thick: number, inner: boolean, nu = 64, nv = 26) =>
  surface(nu, nv, (u, v) => {
    const y = y0(u) + (y1(u) - y0(u)) * v, t = eggT(y, H), a = u * Math.PI * 2, k = inner ? 1 - thick / EGG_R : 1;
    const rr = eggR(t) * k, yy = inner ? H / 2 + (y - H / 2) * (1 - thick / (H / 2)) : y;
    return [Math.cos(a) * rr, yy, -Math.sin(a) * rr];
  }, { closeU: true, flip: inner });

/** the egg in pieces: bottom shell, cap, shards. Each piece is a group-less mesh with the shell outside, white inside. */
export const eggPieces = (p: EggParams, seed: number): EggPieces => {
  const H = p.height ?? EGG_H, thick = 0.028, line = crackLine(seed, H);
  const material = eggMaterial(p, seed);
  const innerMat = new THREE.MeshStandardMaterial({ color: "#fbf7ee", roughness: 0.75 });
  const piece = (y0: (u: number) => number, y1: (u: number) => number, rimAt: "top" | "bottom") => {
    const outer = shellBand(y0, y1, H, thick, false), inner = shellBand(y0, y1, H, thick, true);
    // uv: u round the egg, v = height / H (the shell texture and the crack map are drawn that way)
    for (const g of [outer, inner]) {
      const pos = g.getAttribute("position"), uv = g.getAttribute("uv");
      for (let i = 0; i < pos.count; i++) uv.setY(i, pos.getY(i) / H);
    }
    // rim along the break: a strip from the outer edge to the inner edge
    const yr = rimAt === "top" ? y1 : y0;
    const rim = surface(64, 1, (u, v) => {
      const y = yr(u), t = eggT(y, H), a = u * Math.PI * 2, k = 1 - (v * thick) / EGG_R;
      const yy = H / 2 + (y - H / 2) * (1 - (v * thick) / (H / 2));
      return [Math.cos(a) * eggR(t) * k, yy, -Math.sin(a) * eggR(t) * k];
    }, { closeU: true, flip: rimAt === "bottom" });
    const g = new THREE.Group();
    const mo = new THREE.Mesh(outer, material), mi = new THREE.Mesh(inner, innerMat), mr = new THREE.Mesh(rim, innerMat);
    for (const m of [mo, mi, mr]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    return g;
  };
  const bottomG = piece(() => 0.0005, (u) => line(u), "top");
  const capG = piece((u) => line(u), () => H - 0.0005, "bottom");
  // a mesh per piece (merged children) so the effect can move it as one
  const asMesh = (g: THREE.Group) => { const m = new THREE.Group(); m.add(...g.children); return m; };
  const bottom = asMesh(bottomG), cap = asMesh(capG);
  // shards: small curved bits of shell from round the break (they fall when the cap pops)
  const r = rng(seed * 31 + 7), shards: THREE.Object3D[] = [];
  for (let i = 0; i < 5; i++) {
    const u0 = r(), du = 0.03 + r() * 0.03, yc = line(u0), h = 0.05 + r() * 0.05;
    const y0 = () => yc - h * 0.6, y1 = () => yc + h * 0.4;
    const g = new THREE.Group();
    const outer = surface(5, 4, (u, v) => { const uu = u0 + (u - 0.5) * du * (1 - 0.6 * Math.abs(v - 0.5)), y = y0() + (y1() - y0()) * v, t = eggT(y, H), a = uu * Math.PI * 2; return [Math.cos(a) * eggR(t), y, -Math.sin(a) * eggR(t)]; });
    const inner = surface(5, 4, (u, v) => { const uu = u0 + (u - 0.5) * du * (1 - 0.6 * Math.abs(v - 0.5)), y = y0() + (y1() - y0()) * v, t = eggT(y, H), a = uu * Math.PI * 2, k = 1 - thick / EGG_R; return [Math.cos(a) * eggR(t) * k, y, -Math.sin(a) * eggR(t) * k]; }, { flip: true });
    const pos = outer.getAttribute("position"), uv = outer.getAttribute("uv");
    for (let k = 0; k < pos.count; k++) uv.setXY(k, u0, pos.getY(k) / H);
    g.add(new THREE.Mesh(outer, material), new THREE.Mesh(inner, innerMat));
    // centre the shard on its own middle so it can tumble
    const c = new THREE.Vector3(Math.cos(u0 * Math.PI * 2) * EGG_R * 0.95, yc, -Math.sin(u0 * Math.PI * 2) * EGG_R * 0.95);
    for (const m of g.children) { (m as THREE.Mesh).geometry.translate(-c.x, -c.y, -c.z); (m as THREE.Mesh).castShadow = true; }
    const s = new THREE.Group(); s.add(...g.children); s.position.copy(c); s.userData.home = c.clone();
    shards.push(s);
  }
  // the cap pivots round its own middle
  const capCentre = new THREE.Vector3(0, H * 0.82, 0);
  for (const m of cap.children) (m as THREE.Mesh).geometry.translate(0, -capCentre.y, 0);
  cap.position.copy(capCentre);
  return { bottom, cap, shards, material, capCentre, height: H };
};

models.add("dragonEgg", (p, seed): Built => {
  const e = eggPieces(p as EggParams, (p.seed as number) ?? seed);
  const g = new THREE.Group(); g.name = "dragonEgg";
  g.add(e.bottom, e.cap);
  return { object: g, anchors: { top: [0, e.height, 0], centre: [0, e.height * 0.45, 0] } };
});

// ---------------------------------------------------------------- the nest cushion
export const STAND_TOP = 0.2; // where the egg's bottom sits (in the cushion's dip), at size 1
models.add("dragonEggStand", (p, seed): Built => {
  const k = new Kit(), s = (p.size as number) ?? 1;
  const velvet = cloth((p.color as string) ?? "#7a5cc0", { dark: "#4a3488", scale: 0.6, seed: seed + 3 });
  const trim = metal((p.trim as string) ?? "#e8c25a", 0.4, 0.6);
  // a plump round cushion with a soft dip in the middle (lathe: up the side, over the round top edge, down into the dip)
  const R = 0.62 * s, Hc = 0.3 * s;
  const prof: [number, number][] = [];
  for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 + (i / 14) * Math.PI; prof.push([R - Hc * 0.5 + Math.cos(a) * Hc * 0.5, Hc * 0.5 + Math.sin(a) * Hc * 0.5]); }
  for (let i = 1; i <= 10; i++) { const t = i / 10, rr = (R - Hc * 0.5) * (1 - t); prof.push([rr, Hc - 0.1 * s * Math.sin((t * Math.PI) / 2) ** 1.2]); }
  k.lathe(prof, velvet, {}, 48);
  // piping round the top edge and the foot, four tassels
  k.add(new THREE.TorusGeometry(R - Hc * 0.08, 0.022 * s, 8, 64), trim, { pos: [0, Hc * 0.58, 0], rot: [90, 0, 0] });
  k.add(new THREE.TorusGeometry(R - Hc * 0.3, 0.018 * s, 8, 64), trim, { pos: [0, 0.03 * s, 0], rot: [90, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * (R + 0.01), z = Math.sin(a) * (R + 0.01);
    k.sphere(0.035 * s, trim, { pos: [x, Hc * 0.55, z] }, 12, 8);
    k.cyl(0.03 * s, 0.05 * s, 0.13 * s, trim, { pos: [x * 1.02, Hc * 0.55 - 0.1 * s, z * 1.02] }, 12);
  }
  // tufted buttons round the dip
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.sphere(0.025 * s, trim, { pos: [Math.cos(a) * R * 0.62, Hc * 0.9, Math.sin(a) * R * 0.62], scale: [1, 0.6, 1] }, 10, 6); }
  return { object: k.build("dragonEggStand"), anchors: { egg: [0, Hc - 0.1 * s, 0] } };
});
