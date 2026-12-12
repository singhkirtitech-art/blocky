// "Don't Answer The Midnight Knock": the front door the whole story is about, what gets left on its step (a bowl of
// soup, a soup pot, the WELCOME doormat, Grandma's bread basket and her old delivery bicycle), and what they share: a
// hand-lettering stroke font (the taped paper sign, raised brass house numbers) and their code-drawn textures.
//
// FRONT DOOR ("frontDoor") — local frame like streetDoor: the house front's wall face is the plane z = 0 facing +Z, the
// door opening is centred on x = 0, y = 0 is the pavement at the foot of the wall. The front runs from x = -4.2 to
// x = width - 4.2 (the window is on the +x side) and the house runs back to z = -depth.
//   In the street (fireStreet, facades at |x| = 10, pavement top 0.24):
//     left row:  pos [-10, 0.24, zc], rotY 90  (local +x = world -z), and houses.gaps [-1, zc + 4.2, zc - (width - 4.2)]
//     right row: pos [ 10, 0.24, zc], rotY -90 (local +x = world +z), and houses.gaps [ 1, zc - 4.2, zc + (width - 4.2)]
//   A point [x, y, z] of the model (anchors) lands at world [-10 + z, 0.24 + y, zc - x] on the left row and at
//   [10 - z, 0.24 + y, zc + x] on the right row.
// Animation: the model is static (its params are one pose); the "frontDoor" effect (vfx/footprints.ts) builds the same
// model and animates knocks, the door swinging, the letterbox flap, snow dropping off the hood and the boards shaking.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { rng } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { fieldFromCanvas, normalCanvas } from "../tex/relief";
import { Kit, frameShape, matrixOf, roundRect, withUvScale, type Profile, type V3, type Xf } from "./kit";
import { brick, cloth, glass, glow, metal, paint, plaster, roofTiles, snow, stone, wood } from "./mats";
import { capEnv, surface, sweep } from "./props";
import { models, type Built } from "./registry";

const D2R = Math.PI / 180;
const cache = new Map<string, unknown>();
const once = <T,>(key: string, make: () => T): T => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key) as T; };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const grey = (v: number) => { const c = Math.round(clamp01(v) * 255); return `rgb(${c},${c},${c})`; };
const rbox = (w: number, h: number, d: number, r: number, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.max(0.0005, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));
const shapeOf = (pts: [number, number][]) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return s; };

// ---------------------------------------------------------------- textures and materials
const canvasTex = (c: HTMLCanvasElement, srgb: boolean) => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
/** a lit material from square canvases: colour, height (grey, for the normal map) and roughness (grey); own UVs */
const canvasMat = (albedo: HTMLCanvasElement, height?: HTMLCanvasElement, rough?: HTMLCanvasElement, o: { strength?: number; rough?: number; metal?: number } = {}) => {
  const m = new THREE.MeshStandardMaterial({ map: canvasTex(albedo, true), roughness: rough ? 1 : o.rough ?? 0.7, metalness: o.metal ?? 0 });
  if (height) m.normalMap = canvasTex(normalCanvas(fieldFromCanvas(height), o.strength ?? 2), false);
  if (rough) m.roughnessMap = canvasTex(rough, false);
  return m;
};
/** an irregular blob (a paint chip, a stain) as a closed path on a 2D context; sx, sy = pixels per unit across, up */
const blob = (ctx: CanvasRenderingContext2D, cx: number, cy: number, rad: number, sx: number, sy: number, r: () => number, n = 9) => {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, rr = rad * (0.45 + r() * 0.75), x = cx + Math.cos(a) * rr * sx, y = cy + Math.sin(a) * rr * sy;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
};

/** the door's paint: semi-gloss colour with brush marks running up the door, grime low down and round the knob, and
 *  chips worn through to the cream primer and the wood along the lock edge, the bottom rail and under the knocker ring
 *  (fifty years of knocks). UVs: u 0..1 from the hinge edge to the lock edge, v 0..1 up the leaf (see leafUv). */
const doorPaint = (color: string, seed: number, knock: [number, number], knob: [number, number]) => once(`fdPaint ${color} ${seed} ${knock} ${knob}`, () => {
  const S = 1024, r = rng(seed * 977 + 3), A = makeCanvas(S), Hc = makeCanvas(S), R = makeCanvas(S);
  const a = A.ctx, h = Hc.ctx, ro = R.ctx, base = new THREE.Color(color);
  // the leaf is 3 wide and 7 tall: one stud is S/3 pixels across and S/7 pixels up
  const X = (u: number) => u * S, Y = (v: number) => (1 - v) * S, PX = S / LW, PY = S / LH;
  a.fillStyle = color; a.fillRect(0, 0, S, S); h.fillStyle = grey(0.7); h.fillRect(0, 0, S, S); ro.fillStyle = grey(0.34); ro.fillRect(0, 0, S, S);
  const n = noiseCanvas({ size: 256, seed: seed + 5, dark: "#000000", light: "#ffffff", baseCells: 5, octaves: 4, contrast: 1 });
  a.globalCompositeOperation = "overlay"; a.globalAlpha = 0.14; a.drawImage(n, 0, 0, S, S); a.globalAlpha = 1; a.globalCompositeOperation = "source-over";
  // brush marks: long faint streaks up the door, with a hint of relief
  for (let i = 0; i < 500; i++) {
    const x = r() * S, y = r() * S - 100, len = 60 + r() * 420, w = 0.8 + r() * 2.4, light = r() < 0.5, dx = (r() - 0.5) * 5;
    a.strokeStyle = "#" + base.clone().multiplyScalar(light ? 1.08 : 0.93).getHexString(); a.globalAlpha = 0.03 + r() * 0.05; a.lineWidth = w;
    a.beginPath(); a.moveTo(x, y); a.lineTo(x + dx, y + len); a.stroke();
    h.strokeStyle = grey(light ? 0.75 : 0.65); h.globalAlpha = 0.12; h.lineWidth = w; h.beginPath(); h.moveTo(x, y); h.lineTo(x + dx, y + len); h.stroke();
  }
  a.globalAlpha = 1; h.globalAlpha = 1;
  // old paint crazing on the lower panels
  for (let i = 0; i < 70; i++) {
    let x = r() * S, y = Y(0.03 + r() * 0.3);
    a.strokeStyle = "rgba(20,12,10,0.35)"; a.lineWidth = 0.8; h.strokeStyle = grey(0.55); h.lineWidth = 1.2;
    a.beginPath(); a.moveTo(x, y); h.beginPath(); h.moveTo(x, y);
    for (let j = 0; j < 6; j++) { x += (r() - 0.5) * 14; y += (r() - 0.5) * 14; a.lineTo(x, y); h.lineTo(x, y); }
    a.stroke(); h.stroke();
  }
  // grime: slush splashes on the bottom rail, a dirty band at the foot, a greasy patch round the knob
  const gb = a.createLinearGradient(0, S, 0, Y(0.14));
  gb.addColorStop(0, "rgba(40,32,26,0.55)"); gb.addColorStop(0.35, "rgba(40,32,26,0.2)"); gb.addColorStop(1, "rgba(40,32,26,0)");
  a.fillStyle = gb; a.fillRect(0, Y(0.14), S, S);
  for (let i = 0; i < 220; i++) { a.fillStyle = `rgba(70,62,52,${0.12 + r() * 0.25})`; blob(a, r() * S, Y(Math.pow(r(), 2) * 0.1), 0.01 + r() * 0.02, PX, PY, r, 6); a.fill(); }
  a.save(); a.translate(X(knob[0]), Y(knob[1])); a.scale(1, PY / PX);
  const hg = a.createRadialGradient(0, 0, 0, 0, 0, 0.45 * PX);
  hg.addColorStop(0, "rgba(30,24,20,0.28)"); hg.addColorStop(1, "rgba(30,24,20,0)"); a.fillStyle = hg; a.beginPath(); a.arc(0, 0, 0.45 * PX, 0, 7); a.fill(); a.restore();
  ro.fillStyle = grey(0.55); ro.save(); ro.translate(X(knob[0]), Y(knob[1])); ro.scale(1, PY / PX); ro.beginPath(); ro.arc(0, 0, 0.3 * PX, 0, 7); ro.fill(); ro.restore();
  // chips: primer (cream-grey) under the colour, bare wood under the primer where they go deep
  const chip = (u: number, v: number, rad: number, deep: boolean) => {
    const cx = X(u), cy = Y(v);
    const st = r() * 1e6;
    const draw = (ctx: CanvasRenderingContext2D, fill: string, k = 1) => { const rr = rng(st); ctx.fillStyle = fill; blob(ctx, cx, cy, rad * k, PX, PY, rr); ctx.fill(); };
    const old = r() < 0.55;
    draw(a, old ? "#34402f" : "#8e8472"); draw(h, grey(0.5)); draw(ro, grey(0.6));
    if (old && r() < 0.5) { draw(a, "#8e8472", 0.6); draw(h, grey(0.42), 0.6); }
    if (deep) { draw(a, "#5a4028", 0.45); draw(h, grey(0.34), 0.45); draw(ro, grey(0.9), 0.45); }
  };
  for (let i = 0; i < 46; i++) { const v = knob[1] + (r() - 0.5) * (r() < 0.6 ? 0.18 : 0.5); chip(1 - Math.pow(r(), 2) * 0.03, v, 0.008 + r() * 0.03, r() < 0.4); }  // the lock edge, worn by hands
  for (let i = 0; i < 20; i++) chip(Math.pow(r(), 2) * 0.03, r(), 0.01 + r() * 0.03, r() < 0.3);                                                       // the hinge edge
  for (let i = 0; i < 50; i++) chip(r(), Math.pow(r(), 2) * 0.04, 0.01 + r() * 0.04, r() < 0.5);                                                       // kicked bottom rail
  for (let i = 0; i < 30; i++) chip(knock[0] + (r() - 0.5) * 0.06, knock[1] + (r() - 0.5) * 0.025, 0.008 + r() * 0.025, r() < 0.4);                 // where the ring strikes
  for (let i = 0; i < 24; i++) chip(r(), r(), 0.005 + r() * 0.01, false);
  return canvasMat(A.canvas, Hc.canvas, R.canvas, { strength: 2.0 });
});

/** hall wallpaper: stripes and a small flower sprig, two colours; world UVs, one repeat = 2.4 studs */
const wallpaper = (bg: string, fg: string, seed: number) => once(`fdPaper ${bg} ${fg} ${seed}`, () => {
  const S = 256, { canvas, ctx } = makeCanvas(S), r = rng(seed);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = fg;
  for (let i = 0; i < 4; i++) {
    ctx.globalAlpha = 0.22; ctx.fillRect(i * 64 + 2, 0, 20, S);
    ctx.globalAlpha = 0.5; ctx.fillRect(i * 64 + 26, 0, 2, S); ctx.fillRect(i * 64 - 4 + 64, 0, 2, S);
    for (let j = 0; j < 4; j++) { // a four-petal sprig in the plain band
      const x = i * 64 + 44, y = j * 64 + (i % 2) * 32 + 16;
      ctx.globalAlpha = 0.45;
      for (let q = 0; q < 4; q++) { ctx.beginPath(); ctx.ellipse(x + Math.cos(q * 1.571) * 4, y + Math.sin(q * 1.571) * 4, 3.5, 2, q * 1.571, 0, 7); ctx.fill(); }
      ctx.fillRect(x - 0.5, y + 5, 1, 7);
    }
  }
  ctx.globalAlpha = 1;
  const n = noiseCanvas({ size: S, seed: seed + 1, dark: "#000000", light: "#ffffff", baseCells: 6, octaves: 4, contrast: 0.9, grain: 0.3 });
  ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.12; ctx.drawImage(n, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  void r;
  return withUvScale(new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.88 }), 2.4);
});

/** Victorian encaustic hall tiles: terracotta and cream laid on the diagonal, little black squares, pale joints */
const hallTiles = () => once("fdTiles", () => {
  const S = 512, A = makeCanvas(S), Hh = makeCanvas(S), r = rng(77), n = 8, t = S / n;
  const a = A.ctx, h = Hh.ctx;
  a.fillStyle = "#b4aa98"; a.fillRect(0, 0, S, S); h.fillStyle = grey(0.1); h.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = i * t, y = j * t, terra = (i + j) % 2 === 0, c = new THREE.Color(terra ? "#9a4630" : "#e0d4b8").multiplyScalar(0.92 + r() * 0.12);
    a.fillStyle = "#" + c.getHexString(); a.fillRect(x + 2, y + 2, t - 4, t - 4);
    h.fillStyle = grey(0.85); h.fillRect(x + 2, y + 2, t - 4, t - 4);
    // a cream diamond inlaid in each terracotta tile, a dark one in each cream tile
    a.fillStyle = terra ? "#e6dac0" : "#2a2420"; a.beginPath(); a.moveTo(x + t / 2, y + t * 0.22); a.lineTo(x + t * 0.78, y + t / 2); a.lineTo(x + t / 2, y + t * 0.78); a.lineTo(x + t * 0.22, y + t / 2); a.closePath(); a.fill();
  }
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { a.fillStyle = "#24201e"; a.fillRect(i * t - 7, j * t - 7, 14, 14); h.fillStyle = grey(0.8); h.fillRect(i * t - 6, j * t - 6, 12, 12); }
  const m = canvasMat(A.canvas, Hh.canvas, undefined, { strength: 2, rough: 0.35 });
  return withUvScale(m, 4.4);
});

/** the hall runner: deep red with a patterned border and a dark field motif; u across, v along (own UVs, 0..1) */
const runnerMat = () => once("fdRunner", () => {
  const W = 256, Hh = 1024, { canvas, ctx } = makeCanvas(W, Hh);
  ctx.fillStyle = "#7a1e1c"; ctx.fillRect(0, 0, W, Hh);
  ctx.fillStyle = "#3a1a20"; ctx.fillRect(0, 0, 34, Hh); ctx.fillRect(W - 34, 0, 34, Hh);
  ctx.fillStyle = "#c89a48"; ctx.fillRect(34, 0, 6, Hh); ctx.fillRect(W - 40, 0, 6, Hh);
  for (let y = 0; y < Hh; y += 24) { ctx.fillStyle = "#c89a48"; ctx.beginPath(); ctx.arc(17, y + 12, 5, 0, 7); ctx.arc(W - 17, y + 12, 5, 0, 7); ctx.fill(); }
  for (let y = 40; y < Hh; y += 120) { // medallions down the field
    ctx.fillStyle = "#2e1c2a"; ctx.beginPath(); ctx.moveTo(W / 2, y); ctx.lineTo(W / 2 + 50, y + 50); ctx.lineTo(W / 2, y + 100); ctx.lineTo(W / 2 - 50, y + 50); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#d8b060"; ctx.beginPath(); ctx.arc(W / 2, y + 50, 12, 0, 7); ctx.fill();
    ctx.fillStyle = "#1e3a3a"; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(W / 2 + s * 70, y + 50, 8, 0, 7); ctx.fill(); }
  }
  const n = noiseCanvas({ size: 256, seed: 8, dark: "#000000", light: "#ffffff", baseCells: 16, octaves: 3, contrast: 1, grain: 0.6 });
  ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.25; ctx.drawImage(n, 0, 0, W, Hh); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.95 });
});

/** a small oil painting for the hall: the snowy mountain over the town and the chapel on its hill */
const paintingMat = () => once("fdPainting", () => {
  const W = 256, Hh = 200, { canvas, ctx } = makeCanvas(W, Hh), r = rng(5);
  const sky = ctx.createLinearGradient(0, 0, 0, Hh * 0.6); sky.addColorStop(0, "#5a7aa4"); sky.addColorStop(1, "#d8c8b0");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, Hh);
  ctx.fillStyle = "#6a7890"; ctx.beginPath(); ctx.moveTo(-10, 130); ctx.lineTo(120, 30); ctx.lineTo(170, 70); ctx.lineTo(200, 50); ctx.lineTo(270, 120); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#eef2f6"; ctx.beginPath(); ctx.moveTo(85, 58); ctx.lineTo(120, 30); ctx.lineTo(150, 54); ctx.lineTo(132, 50); ctx.lineTo(118, 60); ctx.lineTo(104, 52); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#e4e8ee"; ctx.beginPath(); ctx.moveTo(-10, 150); ctx.quadraticCurveTo(80, 110, 160, 128); ctx.quadraticCurveTo(220, 140, 270, 125); ctx.lineTo(270, 210); ctx.lineTo(-10, 210); ctx.fill();
  ctx.fillStyle = "#5a4a44"; ctx.fillRect(176, 104, 22, 18); ctx.beginPath(); ctx.moveTo(172, 106); ctx.lineTo(187, 94); ctx.lineTo(202, 106); ctx.fill(); ctx.fillRect(190, 86, 6, 20);
  for (let i = 0; i < 9; i++) { ctx.fillStyle = i % 2 ? "#8a5a48" : "#7a6a5a"; const x = 10 + i * 18, y = 160 + r() * 10; ctx.fillRect(x, y, 14, 12); ctx.fillStyle = "#f0c070"; ctx.fillRect(x + 4, y + 4, 3, 3); }
  for (let i = 0; i < 1400; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},0.05)`; ctx.fillRect(r() * W, r() * Hh, 3, 1.5); }
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.6 });
});

/** net curtain lace: white motifs on a sheer ground with a scalloped hem; lit softly from the room behind */
const laceMat = () => once("fdLace", () => {
  const S = 256, { canvas, ctx } = makeCanvas(S);
  ctx.fillStyle = "rgba(255,250,240,0.35)"; ctx.fillRect(0, 0, S, S - 20);
  ctx.strokeStyle = "rgba(255,252,246,0.95)"; ctx.lineWidth = 2;
  for (let x = 16; x < S; x += 32) for (let y = 16; y < S - 30; y += 32) {
    ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.stroke();
    for (let q = 0; q < 6; q++) { const a = q * 1.047; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 9, y + Math.sin(a) * 9, 3, 0, 7); ctx.stroke(); }
  }
  ctx.fillStyle = "rgba(255,250,240,0.8)";
  for (let x = 0; x < S; x += 16) { ctx.beginPath(); ctx.arc(x + 8, S - 20, 8, 0, Math.PI); ctx.fill(); }
  const t = toTexture(canvas);
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color("#ffcf96"), emissiveMap: t, emissiveIntensity: 0.55 });
});

/** a warm interior wall seen through a window at night (lamplight falling off from a lamp at the left) */
const roomGlowMat = (warm: number) => once(`fdRoomGlow ${warm.toFixed(2)}`, () => {
  const S = 256, { canvas, ctx } = makeCanvas(S);
  const g = ctx.createRadialGradient(S * 0.3, S * 0.55, 10, S * 0.3, S * 0.55, S * 0.9);
  g.addColorStop(0, "#ffd9a0"); g.addColorStop(0.4, "#c8824a"); g.addColorStop(1, "#4a2a1c");
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  ctx.globalAlpha = 0.18; ctx.fillStyle = "#6a3a24"; for (let x = 0; x < S; x += 24) ctx.fillRect(x, 0, 8, S); ctx.globalAlpha = 1;
  const t = toTexture(canvas);
  return new THREE.MeshStandardMaterial({ map: t, emissive: new THREE.Color("#ffffff"), emissiveMap: t, emissiveIntensity: 0.55 * warm, roughness: 0.9 });
});
/** see-through glass with a faint warm sheen (windows of a lit house) */
const paneGlass = (tint = "#dfe6ee", opacity = 0.14) => once(`fdPane ${tint} ${opacity}`, () => new THREE.MeshStandardMaterial({
  color: tint, roughness: 0.04, metalness: 0.2, transparent: true, opacity, depthWrite: false }));
/** glass lit from behind (fanlight, lamp shades): warm, glowing, slightly see-through */
const litGlass = (color: string, k: number) => once(`fdLit ${color} ${k.toFixed(2)}`, () => new THREE.MeshStandardMaterial({
  color, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.9, emissive: new THREE.Color(color), emissiveIntensity: k }));
/** warm light falling on the snow from a window or an open door: additive, fades out from the wall */
const spillMat = (k: number) => once(`fdSpill ${k.toFixed(2)}`, () => {
  const W = 128, Hh = 128, { canvas, ctx } = makeCanvas(W, Hh);
  const g = ctx.createLinearGradient(0, 0, 0, Hh);
  g.addColorStop(0, `rgba(255,170,90,${0.5 * k})`); g.addColorStop(0.4, `rgba(255,150,80,${0.22 * k})`); g.addColorStop(1, "rgba(255,140,60,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
  ctx.globalCompositeOperation = "destination-in";
  const e = ctx.createLinearGradient(0, 0, W, 0);
  e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(0.2, "rgba(0,0,0,1)"); e.addColorStop(0.8, "rgba(0,0,0,1)"); e.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = e; ctx.fillRect(0, 0, W, Hh); ctx.globalCompositeOperation = "source-over";
  return new THREE.MeshBasicMaterial({ map: toTexture(canvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
});

// ---------------------------------------------------------------- hand lettering: a stroke font
// Capitals, digits and a little punctuation as pen strokes in a box 1 tall (x from 0 to the glyph's width, y up).
type Stroke = [number, number][];
const arcS = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 12): Stroke =>
  Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + ((a1 - a0) * i) / n) * D2R; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as [number, number]; });
const cat = (...s: Stroke[]): Stroke => s.flat() as Stroke;
const GLYPHS: Record<string, [number, Stroke[]]> = {
  A: [0.72, [[[0, 0], [0.36, 1], [0.72, 0]], [[0.16, 0.38], [0.56, 0.38]]]],
  B: [0.62, [[[0, 0], [0, 1]], cat([[0, 1], [0.3, 1]], arcS(0.3, 0.76, 0.25, 0.24, 90, -90), [[0, 0.52]]), cat([[0, 0.52], [0.34, 0.52]], arcS(0.34, 0.26, 0.27, 0.26, 90, -90), [[0, 0]])]],
  C: [0.76, [arcS(0.4, 0.5, 0.39, 0.5, 42, 318, 16)]],
  D: [0.68, [[[0, 0], [0, 1]], cat([[0, 1], [0.22, 1]], arcS(0.22, 0.5, 0.44, 0.5, 90, -90, 14), [[0, 0]])]],
  E: [0.56, [[[0.56, 1], [0, 1], [0, 0], [0.56, 0]], [[0, 0.52], [0.44, 0.52]]]],
  F: [0.56, [[[0.56, 1], [0, 1], [0, 0]], [[0, 0.52], [0.44, 0.52]]]],
  G: [0.8, [cat(arcS(0.4, 0.5, 0.4, 0.5, 42, 352, 16), [[0.8, 0.42], [0.46, 0.42]])]],
  H: [0.64, [[[0, 0], [0, 1]], [[0.64, 0], [0.64, 1]], [[0, 0.52], [0.64, 0.52]]]],
  I: [0.32, [[[0, 1], [0.32, 1]], [[0.16, 1], [0.16, 0]], [[0, 0], [0.32, 0]]]],
  J: [0.56, [[[0.18, 1], [0.56, 1]], cat([[0.46, 1], [0.46, 0.28]], arcS(0.23, 0.28, 0.23, 0.28, 0, -180, 10))]],
  K: [0.6, [[[0, 0], [0, 1]], [[0.58, 1], [0, 0.4]], [[0.2, 0.6], [0.62, 0]]]],
  L: [0.52, [[[0, 1], [0, 0], [0.52, 0]]]],
  M: [0.8, [[[0, 0], [0.04, 1], [0.4, 0.3], [0.76, 1], [0.8, 0]]]],
  N: [0.64, [[[0, 0], [0, 1], [0.64, 0], [0.64, 1]]]],
  O: [0.82, [arcS(0.41, 0.5, 0.41, 0.5, 95, 455, 24)]],
  P: [0.6, [cat([[0, 0], [0, 1], [0.3, 1]], arcS(0.3, 0.75, 0.28, 0.25, 90, -90), [[0, 0.5]])]],
  Q: [0.82, [arcS(0.41, 0.5, 0.41, 0.5, 95, 455, 24), [[0.5, 0.25], [0.86, -0.08]]]],
  R: [0.62, [cat([[0, 0], [0, 1], [0.3, 1]], arcS(0.3, 0.75, 0.28, 0.25, 90, -90), [[0, 0.5]]), [[0.26, 0.5], [0.64, 0]]]],
  S: [0.6, [cat(arcS(0.3, 0.75, 0.3, 0.25, 28, 270, 12), arcS(0.3, 0.25, 0.3, 0.25, 90, -155, 12))]],
  T: [0.66, [[[0, 1], [0.66, 1]], [[0.33, 1], [0.33, 0]]]],
  U: [0.64, [cat([[0, 1], [0, 0.32]], arcS(0.32, 0.32, 0.32, 0.32, 180, 360, 12), [[0.64, 1]])]],
  V: [0.68, [[[0, 1], [0.34, 0], [0.68, 1]]]],
  W: [0.92, [[[0, 1], [0.2, 0], [0.46, 0.72], [0.72, 0], [0.92, 1]]]],
  X: [0.64, [[[0, 1], [0.64, 0]], [[0.64, 1], [0, 0]]]],
  Y: [0.66, [[[0, 1], [0.33, 0.5], [0.66, 1]], [[0.33, 0.5], [0.33, 0]]]],
  Z: [0.62, [[[0, 1], [0.62, 1], [0, 0], [0.62, 0]]]],
  "0": [0.6, [arcS(0.3, 0.5, 0.3, 0.5, 95, 455, 22)]],
  "1": [0.42, [[[0.06, 0.78], [0.26, 1], [0.26, 0]], [[0.04, 0], [0.46, 0]]]],
  "2": [0.62, [cat(arcS(0.3, 0.7, 0.3, 0.3, 160, -25, 12), [[0, 0], [0.64, 0]])]],
  "3": [0.6, [cat(arcS(0.28, 0.75, 0.28, 0.25, 150, -90, 10), arcS(0.28, 0.26, 0.32, 0.26, 90, -150, 12))]],
  "4": [0.66, [[[0.48, 0], [0.48, 1], [0, 0.3], [0.68, 0.3]]]],
  "5": [0.6, [cat([[0.56, 1], [0.1, 1], [0.06, 0.56]], arcS(0.3, 0.33, 0.3, 0.33, 135, -150, 12))]],
  "6": [0.6, [cat([[0.52, 0.98], [0.2, 0.74], [0.02, 0.34]], arcS(0.3, 0.3, 0.29, 0.3, 180, 540, 20))]],
  "7": [0.6, [[[0, 1], [0.6, 1], [0.2, 0]]]],
  "8": [0.6, [arcS(0.3, 0.76, 0.25, 0.24, -90, 270, 18), arcS(0.3, 0.27, 0.3, 0.27, 90, 450, 20)]],
  "9": [0.6, [cat(arcS(0.3, 0.7, 0.29, 0.3, 0, 360, 18), [[0.58, 0.4], [0.42, 0]])]],
  ",": [0.18, [[[0.1, 0.08], [0.03, -0.16]]]],
  ".": [0.16, [[[0.07, 0.02], [0.08, 0.04]]]],
  "!": [0.18, [[[0.09, 1], [0.08, 0.3]], [[0.08, 0.02], [0.09, 0.04]]]],
  "?": [0.56, [cat(arcS(0.27, 0.74, 0.27, 0.26, 160, -70, 10), [[0.3, 0.3]]), [[0.3, 0.02], [0.31, 0.04]]]],
  "'": [0.14, [[[0.07, 1], [0.06, 0.76]]]],
  "-": [0.42, [[[0.03, 0.48], [0.39, 0.5]]]],
  "&": [0.7, [[[0.7, 0], [0.12, 0.62], [0.16, 0.92], [0.36, 0.98], [0.46, 0.8], [0.08, 0.34], [0.12, 0.06], [0.42, 0.04], [0.68, 0.36]]]],
};
const glyph = (ch: string) => GLYPHS[ch.toUpperCase()] ?? GLYPHS["?"];
const GAP_L = 0.18, SPACE = 0.55, LINE = 1.42;
const lineWidth = (s: string) => s.split(" ").reduce((a, wd, i) => a + [...wd].reduce((b, c, j) => b + glyph(c)[0] + (j ? GAP_L : 0), 0) + (i ? SPACE : 0), 0);
/** split the words into lines (1 to 4, every split tried) so the text is as big as it can be inside w x h */
const layoutText = (text: string, w: number, h: number) => {
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  let best = { lines: [words.join(" ")], size: 0 };
  const splits = (from: number, left: number): string[][] => {
    if (left === 1) return [[words.slice(from).join(" ")]];
    const out: string[][] = [];
    for (let i = from + 1; i <= words.length - left + 1; i++) for (const rest of splits(i, left - 1)) out.push([words.slice(from, i).join(" "), ...rest]);
    return out;
  };
  for (let n = 1; n <= Math.min(4, words.length); n++) for (const lines of splits(0, n)) {
    const size = Math.min(w / Math.max(...lines.map(lineWidth)), h / (n * LINE - (LINE - 1)));
    if (size > best.size * 1.04) best = { lines, size };
  }
  return best;
};
/** write text by hand with a marker into a canvas box: wobbly baselines, each letter a little different */
const drawHand = (ctx: CanvasRenderingContext2D, text: string, box: [number, number, number, number], r: () => number, o: { ink?: string; weight?: number; slant?: number } = {}) => {
  const { lines, size } = layoutText(text, box[2], box[3]), slant = o.slant ?? 0.08;
  const total = lines.length * size * LINE - size * (LINE - 1);
  let base = box[1] + (box[3] - total) / 2 + size;
  ctx.strokeStyle = o.ink ?? "#16161c"; ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (const line of lines) {
    let x = box[0] + (box[2] - lineWidth(line) * size) / 2 + (r() - 0.5) * size * 0.15;
    const tilt = (r() - 0.5) * 0.05, x0 = x;
    for (const ch of line) {
      if (ch === " ") { x += SPACE * size; continue; }
      const [gw, strokes] = glyph(ch), sc = size * (0.93 + r() * 0.12), by = base + (r() - 0.5) * size * 0.07 + (x - x0) * tilt, rot = (r() - 0.5) * 0.1;
      for (const s of strokes) {
        const ox = (r() - 0.5) * 0.04, oy = (r() - 0.5) * 0.04;
        ctx.lineWidth = size * (o.weight ?? 0.12) * (0.88 + r() * 0.2); ctx.globalAlpha = 0.86 + r() * 0.12;
        ctx.beginPath();
        s.forEach(([gx, gy], i) => {
          const lx = gx + ox + (r() - 0.5) * 0.012 + slant * gy, ly = gy + oy + (r() - 0.5) * 0.012;
          const px = x + (lx * Math.cos(rot) - ly * Math.sin(rot)) * sc, py = by - (lx * Math.sin(rot) + ly * Math.cos(rot)) * sc;
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        });
        ctx.stroke();
      }
      x += (gw + GAP_L) * size;
    }
    base += size * LINE;
  }
  ctx.globalAlpha = 1;
};
/** raised lettering (cast brass numbers): each pen stroke swept as a half-sunk rounded bar on the plane z = z0 */
const raisedText = (k: Kit, mat: THREE.Material, text: string, cx: number, cy: number, z0: number, size: number, rad = 0.032, depth = 0.026) => {
  const w = lineWidth(text) * size;
  let x = cx - w / 2;
  const out = () => new THREE.Vector3(0, 0, 1);
  for (const ch of text.toUpperCase()) {
    if (ch === " ") { x += SPACE * size; continue; }
    const [gw, strokes] = glyph(ch);
    for (const s of strokes) {
      // split each stroke at its sharp corners so the swept bar keeps them crisp
      const pts = s.map(([gx, gy]) => [x + gx * size, cy - size / 2 + gy * size] as [number, number]);
      let seg: [number, number][] = [pts[0]];
      const flush = () => {
        if (seg.length < 2) return;
        const len = seg.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - seg[i - 1][0], p[1] - seg[i - 1][1]) : 0), 0);
        if (len < 1e-3) { k.sphere(rad, mat, { pos: [seg[0][0], seg[0][1], z0], scale: [1, 1, depth / rad] }, 8, 6); return; }
        const e = Math.min(0.45, (rad * 1.2) / len);
        k.add(sweep(seg.map(([px, py]) => [px, py, z0] as V3), (t) => rad * capEnv(t, e), (t) => depth * capEnv(t, e), out, { segs: Math.max(4, seg.length * 3), radial: 8 }), mat);
      };
      for (let i = 1; i < pts.length; i++) {
        seg.push(pts[i]);
        if (i < pts.length - 1) {
          const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]), b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
          let d = Math.abs(a - b); if (d > Math.PI) d = 2 * Math.PI - d;
          if (d > 0.9) { flush(); seg = [pts[i]]; }
        }
      }
      if (pts.length === 1) seg.push([pts[0][0] + 1e-4, pts[0][1]]);
      flush();
    }
    x += (gw + GAP_L) * size;
  }
};

/** the paper sign: a slightly creased sheet of printer paper with the words written in black marker */
const signMat = (text: string, seed: number) => once(`fdSign ${text} ${seed}`, () => {
  const W = 1024, Hh = 724, { canvas, ctx } = makeCanvas(W, Hh), r = rng(seed * 13 + 5);
  ctx.fillStyle = "#f4f1e6"; ctx.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 3000; i++) { ctx.fillStyle = r() < 0.5 ? `rgba(120,110,90,${0.03 + r() * 0.05})` : `rgba(255,255,252,${0.05 + r() * 0.05})`; ctx.fillRect(r() * W, r() * Hh, 1 + r() * 7, 1); }
  // folded in half to carry it: a soft crease across the middle, shaded on one side
  const fold = ctx.createLinearGradient(0, Hh / 2 - 14, 0, Hh / 2 + 14);
  fold.addColorStop(0, "rgba(0,0,0,0)"); fold.addColorStop(0.45, "rgba(90,80,60,0.12)"); fold.addColorStop(0.55, "rgba(255,255,255,0.25)"); fold.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = fold; ctx.fillRect(0, Hh / 2 - 14, W, 28);
  const edge = ctx.createRadialGradient(W / 2, Hh / 2, Hh * 0.4, W / 2, Hh / 2, W * 0.62);
  edge.addColorStop(0, "rgba(0,0,0,0)"); edge.addColorStop(1, "rgba(110,95,70,0.12)"); ctx.fillStyle = edge; ctx.fillRect(0, 0, W, Hh);
  drawHand(ctx, text, [W * 0.07, Hh * 0.1, W * 0.86, Hh * 0.78], r);
  return new THREE.MeshStandardMaterial({ map: toTexture(canvas), roughness: 0.85, side: THREE.DoubleSide });
});
const tapeMat = () => once("fdTape", () => new THREE.MeshStandardMaterial({ color: "#efe4bc", roughness: 0.25, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false }));

/** rough-sawn boards for nailing over a door: pale deal, coarse grain, a few dark knots */
const deal = (seed: number) => wood("#b39466", { dark: "#6e5434", scale: 2.6, seed: 30 + seed, rough: 0.9, grain: 1.3 });

// ---------------------------------------------------------------- geometry helpers
/** UVs projected on the XY plane, scaled to the door leaf (u = x / LW, v = y / LH) */
const leafUv = (g: THREE.BufferGeometry, x?: Xf) => {
  const q = g.index ? g.toNonIndexed() : g.clone();
  q.applyMatrix4(matrixOf(x));
  const p = q.getAttribute("position"), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / LW; uv[i * 2 + 1] = p.getY(i) / LH; }
  q.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return q;
};
/** a moulding: profile [out from the wall (+z), up (+y)] run along x from x0 to x1, its back on the plane z = z0 */
const runX = (k: Kit, prof: [number, number][], x0: number, x1: number, y0: number, z0: number, mat: THREE.Material) =>
  k.extrude(shapeOf(prof), x1 - x0, mat, { pos: [x1, y0, z0], rot: [0, -90, 0] }, 0, 4);
const CORNICE: [number, number][] = [[0, 0], [0.12, 0], [0.12, 0.07], [0.2, 0.12], [0.28, 0.22], [0.36, 0.3], [0.52, 0.34], [0.56, 0.4], [0.56, 0.5], [0, 0.5]];
const STRING: [number, number][] = [[0, 0], [0.08, 0], [0.16, 0.08], [0.2, 0.18], [0.2, 0.3], [0.12, 0.34], [0, 0.34]];
const EAVES: [number, number][] = [[0, 0], [0.1, 0], [0.14, 0.1], [0.28, 0.2], [0.36, 0.36], [0.62, 0.46], [0.66, 0.6], [0.66, 0.72], [0, 0.72]];
const DADO: [number, number][] = [[0, 0], [0.04, 0], [0.08, 0.03], [0.09, 0.07], [0.06, 0.12], [0, 0.13]];
const SKIRT: [number, number][] = [[0, 0], [0.07, 0], [0.07, 0.42], [0.04, 0.47], [0.03, 0.52], [0, 0.53]];
const CEIL: [number, number][] = [[0, 0], [0.05, 0], [0.08, 0.1], [0.2, 0.18], [0.3, 0.3], [0.34, 0.42], [0, 0.42]];

// ---------------------------------------------------------------- snow
/** a soft pillow of snow lying on a ledge: bottom at y, centred on (x, z), w x d, h thick, bulging past its edges, lumpy */
const pillow = (k: Kit, r: () => number, x: number, y: number, z: number, w: number, d: number, h: number, lumps = 2, mat: THREE.Material = snow()) => {
  if (h <= 0.01 || w <= 0.05) return;
  k.add(rbox(w, h, d, Math.min(h * 0.48, d * 0.45), 3), mat, { pos: [x, y + h / 2 - 0.015, z] });
  for (let i = 0; i < lumps; i++) {
    const lw = w * (0.18 + r() * 0.22);
    k.add(new THREE.SphereGeometry(1, 12, 8), mat, { pos: [x + (r() - 0.5) * (w - lw), y + h * 0.72, z + (r() - 0.5) * d * 0.3], scale: [lw / 2, h * (0.3 + r() * 0.3), d * 0.42] });
  }
};
/** a drift piled against a wall or a step: overlapping half-buried ellipsoids along x from x0 to x1, against the plane z = z0 */
const drift = (k: Kit, r: () => number, x0: number, x1: number, z0: number, y0: number, h: number, d: number, mat: THREE.Material = snow()) => {
  if (h <= 0.01 || x1 - x0 < 0.1) return;
  const n = Math.max(1, Math.round((x1 - x0) / 1.1));
  for (let i = 0; i < n; i++) {
    const len = (x1 - x0) / n, cx = x0 + len * (i + 0.5) + (r() - 0.5) * len * 0.3, hh = h * (0.75 + r() * 0.45);
    k.add(new THREE.SphereGeometry(1, 16, 10), mat, { pos: [cx, y0, z0], scale: [len * 0.75, hh, d * (0.8 + r() * 0.35)] });
  }
};

// ---------------------------------------------------------------- the front door
export type FrontDoorParams = {
  /** the door's paint colour (default oxblood red) */ color?: string;
  /** 0 shut .. 1 wide open (95 degrees): it swings inward, into the hall */ open?: number;
  /** 0 .. 1: the knocker ring lifted off its striker (1 = swung out 70 degrees) */ knock?: number;
  /** 0 .. 1: the letterbox flap pushed out from inside */ letterbox?: number;
  /** planks nailed across the doorway: true or "outside" over the street side, "inside" across the hall side */ boards?: boolean | "inside" | "outside";
  /** a paper sign taped to the door: true (shows `text`) or the text itself */ sign?: boolean | string;
  /** the sign's handwritten words (default "NOBODY HOME") */ text?: string;
  /** snow on the hood, sills, step, wall foot and roof: true / false or an amount (0 .. 1.5) */ snow?: boolean | number;
  /** the house number in brass on the door */ number?: number | string;
  /** facade width (it fills a gap of that width in a row of houses), wall height to the eaves, depth back from the street */
  width?: number; height?: number; depth?: number;
  /** wall facing */ wall?: "brick" | "stone" | "plaster";
  /** warm light inside: fanlight, parlour window, hall (0 = a dark house, 1 = lit) */ lit?: number;
  /** the parlour curtains: 0 drawn back .. 1 closed */ curtains?: number;
  /** a carriage lamp beside the door: 0 = none, -1 = there but unlit, > 0 = lit, with that light intensity */ lamp?: number;
  /** build the hallway behind the door (default true) and the upper storey with the roof (default true) */ hall?: boolean; upper?: boolean;
};

// the leaf and its opening (studs). The leaf hangs on hinges on its -x edge at its inner face.
const LW = 3.0, LH = 7.0, LT = 0.2, GAP = 0.015, FW = 0.24;
const OW = LW + 2 * (GAP + FW);        // the frame's outer width (the clear opening in the stone)
const T = 0.8;                         // front wall thickness
const STEP1 = 0.36, STEP2 = 0.68;      // tops of the lower and upper steps
const TH = 0.72;                       // bottom of the leaf (on an oak threshold)
const ZL = -0.36;                      // the leaf's outer face, set back into the reveal
const FAN0 = TH + LH + GAP + 0.24;     // top of the transom bar = bottom of the fanlight
const OT = FAN0 + 1.36 + 0.17;         // top of the opening (fanlight 1.36 tall, head 0.17)
const HO = OW / 2 + 0.1;               // half-width of the hole in the wall (stone lining 0.1 inside it)
const WS = 3.6;                        // parlour window sill (the window's head lines up with the door's)
const CY = 10.6;                       // hall ceiling
// hardware on the leaf, in leaf space (x from the hinge edge, y up from the leaf's bottom)
const SW = 0.48, MW = 0.44, LOCK: [number, number] = [2.12, 2.88];
const RAILS: [number, number][] = [[0, 0.82], LOCK, [5.3, 5.72], [6.56, LH]];
const LB_Y = 2.5, SLOT_W = 0.74, SLOT_H = 0.14, KNOB: [number, number] = [LW - SW / 2, 2.5];
const KNOCK_Y = 4.6, RING_R = 0.28, SIGN: [number, number, number, number] = [LW / 2, 3.36, 1.72, 1.2];

type DoorMats = ReturnType<typeof doorMats>;
const doorMats = (p: FrontDoorParams, seed: number) => {
  const color = p.color ?? "#7a2420";
  return {
    paint: doorPaint(color, seed, [0.5, (KNOCK_Y - 2 * RING_R) / LH], [KNOB[0] / LW, KNOB[1] / LH]),
    trim: paint("#ebe4d2", 0.42), cream: paint("#efe2c4", 0.5),
    brass: metal("#c29a48", 0.27, 0.92),
    oldBrass: metal("#a88a4c", 0.42, 0.85),
    iron: metal("#1b1b1f", 0.5, 0.55),
    black: paint("#121214", 0.6),
    oak: wood("#6a4a30", { dark: "#3a2616", scale: 2.5, seed: 12, rough: 0.6 }),
    mahogany: wood("#5a2a1c", { dark: "#2e140c", scale: 2.5, seed: 14, rough: 0.45 }),
    stone: plaster("#d2cbbd", { dark: "#a39b8c", scale: 2.6, seed: 61, rough: 0.88 }),
    step: plaster("#b6ae9f", { dark: "#857d70", scale: 2.0, seed: 63, rough: 0.92 }),
    stepWorn: plaster("#cac3b6", { dark: "#9a9284", scale: 1.6, seed: 64, rough: 0.8 }),
    wall: p.wall === "stone" ? stone("#a9a49a", "#6a665e", { courses: { rows: 12, width: [1.2, 3.0], rowVar: 0.3, joint: 0.14, round: 0.3, wobble: 0.15 }, scale: 8, seed: 71, strength: 2 })
      : p.wall === "plaster" ? plaster("#d8cdb4", { scale: 10, seed: 72 })
      : brick("#8e4a38", { dark: "#5a2c22", mortar: "#9a9082", scale: 4, seed: 5 }),
    plinth: stone("#8e8a84", "#5a5650", { courses: { rows: 4, width: [1.6, 3.2], rowVar: 0.1, joint: 0.1, round: 0.12, wobble: 0.04 }, scale: 5, seed: 73, strength: 2 }),
    plaster: plaster("#ece6d8", { scale: 8, seed: 74, rough: 0.9 }),
    hallPaper: wallpaper("#3e5646", "#c8b483", 3),
    parlourPaper: wallpaper("#7a3a2a", "#e0b878", 4),
    panelling: paint("#d6cab0", 0.55),
    tiles: hallTiles(),
    runner: runnerMat(),
    roof: roofTiles("#5a606c", { dark: "#363a44", slate: true, seed: 9, scale: 5 }),
    lead: paint("#4a4e56", 0.6, 0.2),
    pot: paint("#a05a3c", 0.85),
    snow: snow(),
  };
};

/** the door leaf, built in its own space: x from the hinge edge (0) to the lock edge (LW), y up from its bottom, z from the
 *  inner face (0) to the outer face (LT). Stiles, rails and muntins round six raised-and-fielded panels, each panel framed
 *  by a moulding on both faces; brass ring knocker, letterbox with a hinged flap, knob, keyhole and house number outside;
 *  a rim lock, bolts, the letter cage and the hinges inside; the paper sign. */
const buildLeaf = (M: DoorMats, p: FrontDoorParams, seed: number) => {
  const k = new Kit(), P = M.paint, cx = LW / 2;
  const add = (g: THREE.BufferGeometry, x?: Xf) => k.add(leafUv(g, x), P);
  for (const x0 of [0, LW - SW]) add(rbox(SW, LH, LT, 0.018), { pos: [x0 + SW / 2, LH / 2, LT / 2] });
  const ix0 = SW - 0.01, ix1 = LW - SW + 0.01;
  for (const [y0, y1] of RAILS) {
    if (y0 !== LOCK[0]) { add(rbox(ix1 - ix0, y1 - y0, LT - 0.002, 0.014), { pos: [cx, (y0 + y1) / 2, LT / 2] }); continue; }
    // the lock rail, cut round the letterbox slot
    const sx0 = cx - SLOT_W / 2, sx1 = cx + SLOT_W / 2, sy0 = LB_Y - SLOT_H / 2, sy1 = LB_Y + SLOT_H / 2;
    add(rbox(sx0 - ix0, y1 - y0, LT - 0.002, 0.014), { pos: [(ix0 + sx0) / 2, (y0 + y1) / 2, LT / 2] });
    add(rbox(ix1 - sx1, y1 - y0, LT - 0.002, 0.014), { pos: [(sx1 + ix1) / 2, (y0 + y1) / 2, LT / 2] });
    add(new THREE.BoxGeometry(SLOT_W + 0.02, sy0 - y0, LT - 0.004), { pos: [cx, (y0 + sy0) / 2, LT / 2] });
    add(new THREE.BoxGeometry(SLOT_W + 0.02, y1 - sy1, LT - 0.004), { pos: [cx, (sy1 + y1) / 2, LT / 2] });
  }
  // muntins and the panels either side of them
  for (let i = 0; i < RAILS.length - 1; i++) {
    const y0 = RAILS[i][1], y1 = RAILS[i + 1][0];
    add(rbox(MW, y1 - y0 + 0.02, LT - 0.004, 0.012), { pos: [cx, (y0 + y1) / 2, LT / 2] });
    for (const [a, b] of [[SW, cx - MW / 2], [cx + MW / 2, LW - SW]]) {
      const pw = b - a, ph = y1 - y0, m = Math.min(0.2, pw * 0.2, ph * 0.2), px = (a + b) / 2, py = (y0 + y1) / 2;
      add(new THREE.BoxGeometry(pw + 0.06, ph + 0.06, 0.06), { pos: [px, py, LT / 2] });
      for (const s of [1, -1]) {
        // the raised field: flat in the middle, its bevel sloping down to the thin edge held in the grooves
        const fld = new THREE.ExtrudeGeometry(roundRect(pw - 2 * m, ph - 2 * m, 0.02), { depth: 0.01, bevelEnabled: true, bevelThickness: 0.045, bevelSize: m + 0.01, bevelSegments: 1, curveSegments: 2 });
        add(fld, { pos: [px, py, s > 0 ? 0.12 : LT - 0.12], rot: [0, s > 0 ? 0 : 180, 0] });
        // a small rounded moulding round the panel, in the corner between it and the stiles and rails
        const mo = new THREE.ExtrudeGeometry(frameShape(pw - 0.024, ph - 0.024, 0.06), { depth: 0.026, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 1 });
        add(mo, { pos: [px, py, s > 0 ? LT - 0.05 : 0.05], rot: [0, s > 0 ? 0 : 180, 0] });
      }
    }
  }
  const B = M.brass, I = M.iron, Z = LT;
  // ---- outside: the knocker (a moulded round back plate, a pivot boss, the ring hanging from it), a striking stud below
  k.lathe([[0, 0], [0.25, 0], [0.26, 0.012], [0.245, 0.028], [0.2, 0.036], [0.18, 0.05], [0.12, 0.058], [0.09, 0.08], [0.07, 0.1], [0, 0.104]], B, { pos: [cx, KNOCK_Y, Z], rot: [90, 0, 0] }, 32);
  k.cyl(0.05, 0.05, 0.2, B, { pos: [cx, KNOCK_Y, Z + 0.13], rot: [0, 0, 90] }, 12);
  for (const s of [-1, 1]) k.sphere(0.055, B, { pos: [cx + s * 0.1, KNOCK_Y, Z + 0.13] }, 10, 8);
  k.lathe([[0, 0], [0.085, 0], [0.08, 0.025], [0.05, 0.05], [0, 0.06]], B, { pos: [cx, KNOCK_Y - 2 * RING_R - 0.04, Z], rot: [90, 0, 0] }, 16);
  const ringK = new Kit();
  ringK.add(new THREE.TorusGeometry(RING_R, 0.042, 10, 40), B, { pos: [0, -RING_R, 0] });
  ringK.sphere(0.07, B, { pos: [0, -2 * RING_R - 0.01, 0], scale: [1.2, 0.8, 1] }, 12, 8);
  for (const s of [-1, 1]) ringK.add(new THREE.TorusGeometry(0.05, 0.022, 6, 12), B, { pos: [s * 0.06, -2 * RING_R + 0.02, 0], rot: [0, 90, 0] });
  const ring = ringK.build("knockerRing");
  ring.position.set(cx, KNOCK_Y, Z + 0.13); ring.rotation.x = -clamp01(p.knock ?? 0) * 70 * D2R;
  k.keep(ring);
  // ---- the letterbox: a moulded brass frame round the slot and a flap hinged along its top
  const lbo = roundRect(1.0, 0.36, 0.05), hole = roundRect(SLOT_W, SLOT_H, 0.02); lbo.holes.push(hole as unknown as THREE.Path);
  k.extrude(lbo, 0.018, B, { pos: [cx, LB_Y, Z] }, 0.01, 6);
  const flapK = new Kit();
  flapK.box([0.82, 0.21, 0.022], B, { pos: [0, -0.105, 0.012] }, 0.008);
  flapK.cyl(0.018, 0.018, 0.86, B, { pos: [0, 0, 0.012], rot: [0, 0, 90] }, 8);
  flapK.cyl(0.014, 0.014, 0.32, B, { pos: [0, -0.18, 0.032], rot: [0, 0, 90] }, 8);
  for (const s of [-1, 1]) flapK.sphere(0.02, B, { pos: [s * 0.16, -0.18, 0.032] }, 6, 5);
  const flap = flapK.build("letterboxFlap");
  flap.position.set(cx, LB_Y + 0.11, Z + 0.03); flap.rotation.x = -clamp01(p.letterbox ?? 0) * 75 * D2R;
  k.keep(flap);
  // ---- the knob on its rose, a keyhole escutcheon below
  const [qx, qy] = KNOB;
  k.lathe([[0, 0], [0.13, 0], [0.13, 0.014], [0.1, 0.03], [0.045, 0.045], [0, 0.05]], B, { pos: [qx, qy, Z], rot: [90, 0, 0] }, 24);
  k.lathe([[0, 0], [0.034, 0], [0.034, 0.12], [0.05, 0.15], [0.12, 0.19], [0.14, 0.24], [0.13, 0.29], [0.08, 0.32], [0, 0.33]], B, { pos: [qx, qy, Z + 0.03], rot: [90, 0, 0] }, 24);
  k.lathe([[0, 0], [0.075, 0], [0.07, 0.012], [0.05, 0.02], [0, 0.022]], B, { pos: [qx, qy - 0.42, Z], rot: [90, 0, 0], scale: [1, 1, 1.5] }, 18);
  k.box([0.03, 0.07, 0.01], M.black, { pos: [qx, qy - 0.445, Z + 0.02] });
  k.cyl(0.02, 0.02, 0.01, M.black, { pos: [qx, qy - 0.405, Z + 0.02], rot: [90, 0, 0] }, 10);
  // ---- the house number: cast brass numerals on the frieze rail
  const num = String(p.number ?? 7);
  raisedText(k, B, num, cx, (RAILS[2][0] + RAILS[2][1]) / 2, Z, 0.3);
  // ---- inside: a black rim lock with a brass knob and snib, two bolts, the letter cage, the hinge knuckles
  k.box([0.64, 0.46, 0.12], M.black, { pos: [LW - 0.42, qy, -0.06] }, 0.015);
  k.box([0.56, 0.38, 0.02], M.iron, { pos: [LW - 0.42, qy, -0.125] }, 0.006);
  k.lathe([[0, 0], [0.034, 0], [0.034, 0.12], [0.05, 0.15], [0.11, 0.19], [0.12, 0.23], [0.1, 0.27], [0, 0.28]], B, { pos: [LW - 0.6, qy - 0.05, -0.12], rot: [-90, 0, 0] }, 20);
  k.box([0.05, 0.14, 0.05], B, { pos: [LW - 0.26, qy + 0.1, -0.16] }, 0.01);
  for (const by of [0.5, 6.25]) {
    k.box([0.14, 0.56, 0.02], I, { pos: [LW - 0.22, by, -0.01] }, 0.005);
    k.cyl(0.032, 0.032, 0.5, I, { pos: [LW - 0.22, by, -0.05] }, 10);
    k.sphere(0.045, B, { pos: [LW - 0.14, by + 0.05, -0.05] }, 8, 6);
  }
  const cage = roundRect(0.9, 0.3, 0.03); cage.holes.push(roundRect(SLOT_W, SLOT_H, 0.01) as unknown as THREE.Path);
  k.extrude(cage, 0.07, M.black, { pos: [cx, LB_Y, -0.07] }, 0.01, 4);
  if ((p.lit ?? 1) > 0 && p.hall !== false) k.add(new THREE.PlaneGeometry(SLOT_W, SLOT_H), glow("#ffb466", 0.9 * (p.lit ?? 1)), { pos: [cx, LB_Y, -0.09] });
  for (const hy of [0.9, 3.6, 6.2]) { k.cyl(0.04, 0.04, 0.44, B, { pos: [0, hy, 0] }, 10); k.box([0.006, 0.44, 0.16], M.oldBrass, { pos: [0.004, hy, 0.09] }); }
  // ---- the sign, taped on with four bits of tape
  const text = typeof p.sign === "string" ? p.sign : p.text ?? "NOBODY HOME";
  if (p.sign) {
    const [sx, sy, sw, sh] = SIGN, r = rng(seed * 3 + 11);
    const wav = r() * 6;
    const paper = surface(18, 12, (u, v) => [sx - sw / 2 + u * sw, sy - sh / 2 + v * sh,
      Z + 0.012 + 0.028 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + 0.006 * Math.sin(u * 7 + wav) * Math.sin(Math.PI * v) + 0.02 * Math.pow(Math.max(0, 0.5 - v) * 2, 3) * Math.sin(Math.PI * u)]);
    k.add(paper, signMat(text, seed));
    for (const [cu, cv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
      const tx = sx + cu * (sw / 2 - 0.05), ty = sy + cv * (sh / 2 - 0.05);
      k.box([0.46, 0.13, 0.004], tapeMat(), { pos: [tx, ty, Z + 0.016], rot: [0, 0, cu * cv * -42 + (r() - 0.5) * 14] });
    }
  }
  return k.build("leaf");
};

/** a two-sash window (six over six) in an opening of the front wall: box frame, sashes with glazing bars, horns,
 *  glass; behind it curtains, nets and a lit or dark room. Opening centre x = cx, from y0 to y1, width w. */
const sashWindow = (k: Kit, M: DoorMats, r: () => number, cx: number, y0: number, y1: number, w: number, o: { lit: number; curtains: number; room: "parlour" | "bedroom" | "dark"; lace?: boolean }) => {
  const h = y1 - y0, F = M.trim, fz = -0.32, fw = 0.18, gw = w - 2 * fw, gh = h - 2 * fw;
  // box frame (pulley stiles, head, sill) with a moulded outer lining
  for (const s of [-1, 1]) k.box([fw, h, 0.3], F, { pos: [cx + s * (w / 2 - fw / 2), (y0 + y1) / 2, fz] }, 0.015);
  k.box([w, fw, 0.3], F, { pos: [cx, y1 - fw / 2, fz] }, 0.015);
  k.box([w, 0.14, 0.42], F, { pos: [cx, y0 + 0.07, fz + 0.06] }, 0.02);
  // two sashes: the upper one outside the lower one; meeting rails at the middle
  const mid = y0 + fw + gh * 0.5;
  const sash = (sy0: number, sy1: number, z: number, upper: boolean) => {
    const sh = sy1 - sy0, sw2 = gw + 0.04;
    for (const s of [-1, 1]) k.box([0.11, sh + (upper ? 0.14 : 0), 0.1], F, { pos: [cx + s * (sw2 / 2 - 0.055), (sy0 + sy1) / 2 - (upper ? 0.07 : 0), z] }, 0.01);
    k.box([sw2, upper ? 0.1 : 0.09, 0.1], F, { pos: [cx, sy1 - 0.05, z] }, 0.01);
    k.box([sw2, upper ? 0.08 : 0.14, 0.1], F, { pos: [cx, sy0 + (upper ? 0.04 : 0.07), z] }, 0.01);
    for (let i = 1; i < 3; i++) k.box([0.035, sh, 0.05], F, { pos: [cx - sw2 / 2 + (i * sw2) / 3, (sy0 + sy1) / 2, z + 0.02] });
    k.box([sw2, 0.035, 0.05], F, { pos: [cx, (sy0 + sy1) / 2, z + 0.02] });
    k.box([sw2 - 0.1, sh - 0.1, 0.012], o.room === "dark" ? paneGlass("#4a5466", 0.55) : paneGlass("#e8e2d6", 0.12), { pos: [cx, (sy0 + sy1) / 2, z] });
  };
  sash(mid - 0.02, y1 - fw, fz + 0.09, true);
  sash(y0 + 0.14, mid + 0.03, fz - 0.03, false);
  // inside: a dark or lit room behind, curtains on a pole, lace nets over the lower sash
  const back = -T - 0.05;
  if (o.room === "dark") {
    k.box([w + 0.4, h + 0.4, 0.05], paint("#0c0d12", 1), { pos: [cx, (y0 + y1) / 2, back - 1.2] });
    for (const s of [-1, 1]) k.add(curtainGeo(w * 0.36, h - 0.1, 3), cloth("#3a3448", { scale: 1.2 }), { pos: [cx + s * (w / 2 - w * 0.18 + 0.1), (y0 + y1) / 2 - 0.05, back - 0.1] });
    return;
  }
  if (o.room === "bedroom") {
    // curtains drawn: the warm light comes through the cloth
    const cm = once("fdBedCurtain", () => { const m = (cloth("#c89a5a", { scale: 1.2, seed: 9 }) as THREE.MeshStandardMaterial).clone(); m.emissive = new THREE.Color("#ffb060"); m.emissiveIntensity = 0.45 * o.lit; return m; });
    for (const s of [-1, 1]) k.add(curtainGeo(w * 0.56, h - 0.1, 4), cm, { pos: [cx + s * (w * 0.25), (y0 + y1) / 2 - 0.05, back - 0.1] });
    k.box([w + 0.4, h + 0.4, 0.05], roomGlowMat(o.lit), { pos: [cx, (y0 + y1) / 2, back - 0.9] });
    return;
  }
  const cw = lerp(0.42, 1.05, clamp01(o.curtains)) * (w / 2 + 0.2);
  const cm = once("fdParlourCurtain", () => { const m = (cloth("#8a2e2a", { scale: 1.2, seed: 7, dark: "#5a1a18" }) as THREE.MeshStandardMaterial).clone(); m.emissive = new THREE.Color("#ff9a50"); m.emissiveIntensity = 0.12; return m; });
  for (const s of [-1, 1]) {
    const ccx = cx + s * (w / 2 + 0.2 - cw / 2);
    k.add(curtainGeo(cw, h + 0.3, 3 + Math.round(cw * 2)), cm, { pos: [ccx, (y0 + y1) / 2 + 0.1, back - 0.15] });
    // a tie-back pinching each curtain in at sill height
    k.add(new THREE.TorusGeometry(0.1, 0.03, 6, 12), M.brass, { pos: [cx + s * (w / 2 + 0.1), y0 + 1.7, back - 0.2], rot: [90, 0, 0] });
  }
  k.cyl(0.04, 0.04, w + 1.0, M.brass, { pos: [cx, y1 + 0.25, back - 0.25], rot: [0, 0, 90] }, 8);
  for (const s of [-1, 1]) k.sphere(0.08, M.brass, { pos: [cx + s * (w / 2 + 0.5), y1 + 0.25, back - 0.25] }, 10, 8);
  if (o.lace !== false) k.add(new THREE.PlaneGeometry(gw, gh * 0.48), laceMat(), { pos: [cx, y0 + fw + gh * 0.25 + 0.05, fz - 0.14] });
};
/** a curtain hanging in folds: w wide, h tall, centred, facing +z (a surface waving in z) */
const curtainGeo = (w: number, h: number, folds: number) => surface(Math.max(8, folds * 6), 4, (u, v) => {
  const a = Math.sin(u * folds * Math.PI * 2) * 0.07 * (0.7 + 0.3 * v);
  return [-w / 2 + u * w, -h / 2 + v * h, a];
});

/** the hallway behind the door: tiled floor and a runner, painted panelling to the dado rail and striped paper above,
 *  a ceiling with a cornice and a hanging lantern, coats on hooks, a framed picture, the foot of the staircase with a
 *  turned newel, balusters and a carpeted flight, a door at the end of the passage. Hall from x = HL to HR. */
const HL = -2.35, HR = 2.75, HD = 15.0;
const hallway = (k: Kit, M: DoorMats, r: () => number, lit: number) => {
  const F = TH, Wd = HR - HL, cz = (-T + -HD) / 2, L = HD - T;
  // floor and ceiling
  k.box([Wd + 0.2, 0.2, L - 0.02], M.tiles, { pos: [(HL + HR) / 2, F - 0.1, cz - 0.01] });
  // the runner down the passage, fringed at both ends
  const rx = -0.9, rz0 = -1.4, rz1 = -12.8;
  k.box([1.9, 0.03, rz0 - rz1], M.runner, { pos: [rx, F + 0.015, (rz0 + rz1) / 2] });
  for (const z of [rz0 + 0.06, rz1 - 0.06]) k.box([1.8, 0.02, 0.14], paint("#d8c8a8", 0.95), { pos: [rx, F + 0.01, z] });
  k.box([Wd + 0.6, 0.3, L + 0.4], M.plaster, { pos: [(HL + HR) / 2, CY + 0.15, cz] });
  // the side walls: panelling below the dado, paper above; skirting, dado rail, picture rail, cornice
  const DY = F + 3.0;
  for (const [x, s] of [[HL, 1], [HR, -1]] as [number, number][]) {
    k.box([0.3, DY - F, L], M.panelling, { pos: [x - s * 0.15, (F + DY) / 2, cz] });
    k.box([0.3, CY - DY, L], M.hallPaper, { pos: [x - s * 0.15, (DY + CY) / 2, cz] });
    const prof = (pr: [number, number][]) => shapeOf(pr.map(([a, b]) => [s * a, b] as [number, number]));
    for (const [pr, y] of [[SKIRT, F], [DADO, DY - 0.06], [CEIL, CY - 0.42]] as [[number, number][], number][])
      k.extrude(prof(pr), L, s > 0 ? M.trim : M.trim, { pos: [x, y, -HD], rot: [0, 0, 0] }, 0, 3);
    k.box([0.05, 0.08, L], M.trim, { pos: [x + s * 0.025, CY - 1.4, cz] }); // picture rail
    // raised panel frames on the panelling
    for (let z = -T - 1.0; z > -HD + 1.0; z -= 2.0) {
      if (s < 0 && z < -5.0) continue; // the stair stands against the right wall
      k.extrude(frameShape(1.6, 1.9, 0.07), 0.03, M.trim, { pos: [x + s * 0.0, F + 1.55, z - 1.0], rot: [0, 90 * s, 0] }, 0.01, 1);
    }
  }
  // the inside of the front wall: panelling and paper round the door, with the inner architrave
  const fz = -T - 0.04, DYs = DY;
  for (const [a, b] of [[HL, -HO], [HO, HR]] as [number, number][]) k.box([b - a, DYs - F, 0.08], M.panelling, { pos: [(a + b) / 2, (F + DYs) / 2, fz - 0.04] });
  const upper = shapeOf([[HL, DYs], [-HO, DYs], [-HO, OT + 0.1], [HO, OT + 0.1], [HO, DYs], [HR, DYs], [HR, CY], [HL, CY]]);
  k.extrude(upper, 0.08, M.hallPaper, { pos: [0, 0, fz - 0.08] }, 0, 1);
  const arch = shapeOf([[-HO - 0.42, F], [-HO, F], [-HO, OT + 0.1], [HO, OT + 0.1], [HO, F], [HO + 0.42, F], [HO + 0.42, OT + 0.52], [-HO - 0.42, OT + 0.52]]);
  k.extrude(arch, 0.06, M.trim, { pos: [0, 0, fz - 0.11] }, 0.02, 1);
  for (const s of [-1, 1]) k.box([0.56, 0.6, 0.14], M.trim, { pos: [s * (HO + 0.2), F + 0.3, fz - 0.1] }, 0.01); // plinth blocks
  // the reveal of the door opening inside the wall: lined with painted boards
  // ---- the staircase against the right wall, rising toward the back
  const SX0 = 0.3, SX1 = HR, Z0 = -4.8, RUN = 0.85, RISE = 0.62, N = 9, sw = SX1 - SX0;
  const ROD = M.brass, CARPET = M.runner;
  for (let i = 0; i < N; i++) {
    const y = F + (i + 1) * RISE, z = Z0 - i * RUN;
    k.box([sw + (i === 0 ? 0 : 0.04), 0.1, RUN + 0.07], M.oak, { pos: [(SX0 + SX1) / 2 - (i === 0 ? 0 : 0.02), y - 0.05, z - RUN / 2 + 0.035] }, 0.02);
    k.box([sw, RISE - 0.1, 0.05], M.trim, { pos: [(SX0 + SX1) / 2, y - RISE / 2 - 0.05, z - 0.03] });
    // the stair carpet over tread and riser, held by a brass rod in the angle
    k.box([1.5, 0.02, RUN - 0.02], CARPET, { pos: [(SX0 + SX1) / 2 + 0.1, y + 0.01, z - RUN / 2] });
    k.box([1.5, RISE - 0.06, 0.02], CARPET, { pos: [(SX0 + SX1) / 2 + 0.1, y - RISE / 2 + 0.02, z - 0.07] });
    k.cyl(0.022, 0.022, 1.62, ROD, { pos: [(SX0 + SX1) / 2 + 0.1, y - RISE + 0.12, z - 0.1], rot: [0, 0, 90] }, 6);
    // two balusters on each tread
    for (const f of [0.28, 0.72]) {
      const bz = z - RUN * f, by = y, top = F + RISE * ((Z0 - bz) / RUN) + 3.05;
      k.lathe(baluster(top - by), M.cream, { pos: [SX0 + 0.1, by, bz] }, 8);
    }
  }
  // the bullnose bottom step round the newel, the newel post, the handrail, the closed string and the panelled spandrel
  k.cyl(0.5, 0.5, RISE, M.oak, { pos: [SX0 - 0.05, F + RISE / 2, Z0 - RUN / 2] }, 20);
  const nx = SX0 + 0.1, nz = Z0 - 0.3;
  k.box([0.4, 2.6, 0.4], M.mahogany, { pos: [nx, F + RISE + 1.3, nz] }, 0.03);
  k.lathe([[0, 0], [0.24, 0], [0.24, 0.1], [0.18, 0.16], [0.16, 0.4], [0.2, 0.5], [0.24, 0.58], [0.2, 0.66], [0.06, 0.72], [0.18, 0.84], [0.2, 0.94], [0.16, 1.04], [0.06, 1.1], [0, 1.12]], M.mahogany, { pos: [nx, F + RISE + 2.6, nz] }, 20);
  const yA = F + RISE + 3.05, zA = nz - 0.1, zB = Z0 - (N - 1) * RUN - RUN, yB = F + RISE * ((Z0 - zB) / RUN) + 3.05;
  k.add(new THREE.CylinderGeometry(0.1, 0.1, Math.hypot(zB - zA, yB - yA), 10), M.mahogany, { pos: [nx, (yA + yB) / 2, (zA + zB) / 2], rot: [-90 + Math.atan2(yB - yA, zA - zB) / D2R, 0, 0] });
  const str = shapeOf([[0, F], [0, F + RISE + 0.25], [N * RUN, F + N * RISE + 0.25], [N * RUN, F + N * RISE - 0.5]]);
  k.extrude(str, 0.1, M.trim, { pos: [SX0 - 0.05, 0, Z0], rot: [0, 90, 0] }, 0, 1);
  const span = shapeOf([[0, F], [N * RUN, F], [N * RUN, F + N * RISE - 0.5], [0, F + RISE]]);
  k.extrude(span, 0.06, M.panelling, { pos: [SX0 - 0.08, 0, Z0], rot: [0, 90, 0] }, 0, 1);
  // a landing at the back, and the passage door under it
  const LZ = Z0 - N * RUN;
  k.box([HR - SX0 + 0.1, 0.3, -HD - LZ + 0.02], M.oak, { pos: [(SX0 - 0.1 + HR) / 2, F + N * RISE - 0.15, (LZ - HD) / 2] });
  k.box([0.1, 0.6, -HD - LZ], M.trim, { pos: [SX0 - 0.1, F + N * RISE - 0.3, (LZ - HD) / 2] });
  // the end wall: panelling to the dado, paper above
  k.box([Wd, 3.0, 0.2], M.panelling, { pos: [(HL + HR) / 2, F + 1.5, -HD - 0.1] });
  k.box([Wd, CY - F - 3.0, 0.2], M.hallPaper, { pos: [(HL + HR) / 2, (F + 3.0 + CY) / 2, -HD - 0.1] });
  const dx = (HL + SX0) / 2 - 0.05, dw = 2.3, dh = 6.0;
  k.box([dw - 0.3, dh - 0.15, 0.12], M.mahogany, { pos: [dx, F + (dh - 0.15) / 2, -HD + 0.08] });
  for (const [px, py, pw, ph] of [[-0.5, 1.6, 0.75, 2.2], [0.5, 1.6, 0.75, 2.2], [-0.5, 4.3, 0.75, 2.4], [0.5, 4.3, 0.75, 2.4]])
    k.extrude(frameShape(pw, ph, 0.08), 0.03, M.mahogany, { pos: [dx + px, F + py, -HD + 0.15] }, 0.01, 1);
  k.extrude(shapeOf([[-dw / 2, 0], [-dw / 2 + 0.22, 0], [-dw / 2 + 0.22, dh - 0.12], [dw / 2 - 0.22, dh - 0.12], [dw / 2 - 0.22, 0], [dw / 2, 0], [dw / 2, dh + 0.1], [-dw / 2, dh + 0.1]]), 0.08, M.trim, { pos: [dx, F, -HD + 0.1] }, 0.01, 1);
  k.sphere(0.09, M.brass, { pos: [dx + 0.75, F + 3.0, -HD + 0.24] }, 10, 8);
  if (lit > 0) k.box([dw - 0.5, 0.03, 0.02], glow("#ffb45a", 1.1 * lit), { pos: [dx, F + 0.02, -HD + 0.03] });
  // ---- coats on a row of hooks on the left wall, a scarf, a hat
  const hookY = F + 5.6, rail0 = -5.0, rail1 = -8.8;
  k.box([0.08, 0.36, rail0 - rail1], M.oak, { pos: [HL + 0.04, hookY, (rail0 + rail1) / 2] }, 0.02);
  const hooks = [-5.5, -6.5, -7.5, -8.4];
  for (const hz of hooks) k.tube([[HL + 0.06, hookY + 0.05, hz], [HL + 0.28, hookY + 0.02, hz], [HL + 0.38, hookY + 0.14, hz], [HL + 0.36, hookY + 0.24, hz]], 0.025, M.brass, undefined, 10, 6);
  const coats: [number, string, number][] = [[hooks[0], "#2c3448", 3.2], [hooks[1], "#8a6a46", 2.9], [hooks[2], "#6a2a2a", 2.4]];
  for (const [hz, col, len] of coats) coat(k, cloth(col, { scale: 0.45, seed: Math.round(hz * -10) }), M, [HL + 0.36, hookY + 0.18, hz], len, r);
  // a striped scarf over the last hook, a felt hat on the rail's end
  const scarf = cloth("#d8c8a0", { pattern: "stripe", accent: "#8a2a2a", scale: 0.8 });
  k.tube([[HL + 0.36, hookY - 1.4, hooks[3] + 0.18], [HL + 0.4, hookY - 0.3, hooks[3] + 0.16], [HL + 0.42, hookY + 0.22, hooks[3]], [HL + 0.4, hookY - 0.3, hooks[3] - 0.16], [HL + 0.36, hookY - 1.1, hooks[3] - 0.2]], 0.1, scarf, undefined, 24, 6);
  k.lathe([[0, 0], [0.42, 0], [0.44, 0.03], [0.3, 0.05], [0.27, 0.08], [0.26, 0.32], [0.22, 0.42], [0, 0.44]], cloth("#3a3a34", { scale: 0.8 }), { pos: [HL + 0.5, hookY + 0.16, rail1 + 0.35], rot: [0, 0, -22] }, 18);
  // ---- a picture on the right wall, between the door and the stairs
  const pz = -3.0, py = F + 5.3;
  k.extrude(frameShape(1.9, 1.55, 0.16), 0.08, M.oldBrass, { pos: [HR - 0.02, py, pz], rot: [0, -90, 0] }, 0.025, 1);
  k.add(new THREE.PlaneGeometry(1.62, 1.27), paintingMat(), { pos: [HR - 0.04, py, pz], rot: [0, -90, 0] });
  k.tube([[HR - 0.05, py + 0.8, pz - 0.6], [HR - 0.04, CY - 1.36, pz], [HR - 0.05, py + 0.8, pz + 0.6]], 0.01, M.oldBrass, undefined, 8, 4);
  // a narrow hall table under it with a dish for keys
  k.box([0.7, 0.08, 1.6], M.mahogany, { pos: [HR - 0.38, F + 2.6, pz], }, 0.02);
  for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) k.box([0.07, 2.55, 0.07], M.mahogany, { pos: [HR - 0.38 + a * 0.28, F + 1.28, pz + b * 0.72] });
  k.lathe([[0, 0], [0.12, 0], [0.24, 0.06], [0.26, 0.09], [0.22, 0.08], [0, 0.04]], paint("#d8dce4", 0.3), { pos: [HR - 0.38, F + 2.64, pz + 0.35] }, 20);
  // ---- the hall lantern hanging from a ceiling rose
  const lx = 0.0, lz = -4.2, ly = CY - 2.1;
  k.lathe([[0, 0], [0.5, 0], [0.45, -0.05], [0.3, -0.1], [0.1, -0.14], [0, -0.15]], M.plaster, { pos: [lx, CY, lz] }, 24);
  k.cyl(0.02, 0.02, 1.4, M.oldBrass, { pos: [lx, CY - 0.75, lz] }, 6);
  k.lathe([[0, 0], [0.1, 0], [0.12, 0.05], [0.05, 0.12], [0, 0.14]], M.oldBrass, { pos: [lx, ly + 0.66, lz] }, 12);
  k.lathe([[0.06, 0], [0.28, 0.1], [0.36, 0.3], [0.33, 0.52], [0.16, 0.66], [0.08, 0.68]], litGlass("#ffd8a0", 1.1 * lit + 0.05), { pos: [lx, ly, lz] }, 20);
  k.lathe([[0, -0.04], [0.1, -0.04], [0.1, 0.02], [0, 0.02]], M.oldBrass, { pos: [lx, ly, lz] }, 12);
  return { lamp: [lx, ly + 0.35, lz] as V3 };
};
/** a turned baluster from 0 to height h (designed for 3.0) */
const baluster = (h: number): Profile => ([[0, 0], [0.06, 0], [0.06, 0.25], [0.045, 0.3], [0.04, 0.9], [0.06, 1.3], [0.065, 1.6], [0.04, 2.0], [0.035, 2.6], [0.05, 2.75], [0.05, 3.0], [0, 3.0]] as Profile).map(([a, b]) => [a, (b * h) / 3]);
/** a coat hanging from a hook by its loop: body, sleeves hanging at the sides, a collar and buttons; facing +x off a wall */
const coat = (k: Kit, mat: THREE.Material, M: DoorMats, at: V3, len: number, r: () => number) => {
  const [x0, y0, z0] = at, sh = 0.95, hem = 1.25, dep = 0.5, folds = 3 + Math.floor(r() * 2);
  const g = surface(28, 14, (u, v) => {
    const a = u * Math.PI * 2, top = Math.min(1, v / 0.1), w = v < 0.1 ? lerp(0.08, sh / 2, Math.sqrt(top)) : lerp(sh / 2, hem / 2, (v - 0.1) / 0.9);
    const front = Math.cos(a) > 0, d = dep * Math.sqrt(top) * (0.85 + 0.15 * v);
    let x = Math.cos(a) * d * (front ? 1 : 0.25), z = Math.sin(a) * w;
    if (front) x += Math.sin(u * folds * Math.PI * 4) * 0.035 * v;
    z += Math.sin(u * Math.PI * 2 * folds + 1.3) * 0.03 * v;
    return [x0 - 0.1 + x, y0 - v * len, z0 + z];
  }, { closeU: true, flip: true });
  k.add(g, mat);
  for (const s of [-1, 1]) k.add(sweepSleeve(x0, y0, z0, s, sh, len), mat);
  k.add(new THREE.TorusGeometry(0.24, 0.075, 6, 16, Math.PI * 1.5), mat, { pos: [x0 - 0.06, y0 - 0.16, z0], rot: [90, 0, -45] });
  for (let i = 0; i < 3; i++) k.cyl(0.035, 0.035, 0.02, M.black, { pos: [x0 - 0.1 + dep * 0.86 + 0.01, y0 - 0.55 - i * 0.42, z0 + 0.06], rot: [0, 0, 90] }, 8);
};
const sweepSleeve = (x0: number, y0: number, z0: number, s: number, sh: number, len: number) => {
  const pts: V3[] = [[x0 - 0.05, y0 - 0.32, z0 + s * (sh / 2 - 0.05)], [x0 + 0.02, y0 - 0.9, z0 + s * (sh / 2 + 0.02)], [x0 + 0.06, y0 - len * 0.62, z0 + s * (sh / 2 - 0.02)]];
  return sweep(pts, (t) => 0.13 * capEnv(t, 0.06, 0.05) * (1 + 0.15 * t), (t) => 0.11 * capEnv(t, 0.06, 0.05), () => new THREE.Vector3(1, 0, 0), { segs: 12, radial: 8 });
};

/** the parlour behind the window: lamp-lit papered walls, a side table with a glowing table lamp, a picture */
const parlour = (k: Kit, M: DoorMats, wx: number, x1: number, lit: number) => {
  const F = TH, x0 = HR + 0.3, zb = -6.5, cz = (-T + zb) / 2, L = -T - zb;
  k.box([x1 - x0, 0.2, L], M.oak, { pos: [(x0 + x1) / 2, F - 0.1, cz] });
  k.box([x1 - x0, 0.3, L], M.plaster, { pos: [(x0 + x1) / 2, CY + 0.15, cz] });
  const paper = lit > 0 ? roomGlowMat(lit) : M.parlourPaper;
  k.box([x1 - x0, CY - F, 0.2], paper, { pos: [(x0 + x1) / 2, (F + CY) / 2, zb - 0.1] });
  for (const x of [x0, x1]) k.box([0.2, CY - F, L], M.parlourPaper, { pos: [x + (x === x0 ? -0.1 : 0.1), (F + CY) / 2, cz] });
  const tx = wx - 1.0, tz = -2.4;
  k.lathe([[0, 0], [0.32, 0], [0.3, 0.06], [0.08, 0.12], [0.06, 2.2], [0.5, 2.25], [0.52, 2.35], [0, 2.36]], M.mahogany, { pos: [tx, F, tz] }, 18);
  k.lathe([[0, 0], [0.18, 0], [0.16, 0.06], [0.06, 0.2], [0.09, 0.5], [0.05, 0.9], [0, 0.92]], M.oldBrass, { pos: [tx, F + 2.36, tz] }, 14);
  k.lathe([[0.2, 0], [0.42, 0], [0.24, 0.55], [0.14, 0.55]], litGlass("#ffd090", 1.4 * lit + 0.05), { pos: [tx, F + 3.1, tz] }, 18);
  k.extrude(frameShape(1.4, 1.1, 0.12), 0.06, M.oldBrass, { pos: [wx + 0.6, F + 5.6, zb + 0.02] }, 0.02, 1);
  k.box([1.2, 0.9, 0.02], paint("#5a4636", 0.6), { pos: [wx + 0.6, F + 5.6, zb + 0.03] });
  return [tx, F + 3.4, tz] as V3;
};

/** the whole front door with its house front. See the header for the frame and placement. Anchors (model space):
 *  stand (a character on the step facing the door, -z), knocker (ring centre at rest), letterbox (slot, outside), sign,
 *  knob, step (top of the upper step), mat (where the doormat lies, 2.7 x 1.55), bowl (a soup bowl on the mat, right of
 *  centre; 0.1 lower without the mat), side (the pavement's snow left of the steps, for a basket or a pot: y = 0.11 is
 *  the street's ground snow when the door stands on the pavement at y = 0.24),
 *  lintel (top of the hood's snow), inside (a character just inside, facing out, +z), hall (a camera spot in the hall),
 *  window (parlour glass centre), fanlight, lamp (when there is one). */
export const frontDoorModel = (p: FrontDoorParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 7 + 1), M = doorMats(p, seed);
  const W = Math.max(8.5, p.width ?? 12.6), H = Math.max(13.5, p.height ?? 19.5), D = Math.max(p.hall === false ? 7 : 16, p.depth ?? 16);
  const xL = -4.2, xR = xL + W, lit = clamp01(p.lit ?? 1), sn = p.snow === undefined || p.snow === true ? 1 : p.snow === false ? 0 : Math.max(0, p.snow);
  const upperOn = p.upper !== false, hallOn = p.hall !== false;
  const winOn = xR - HO - 1.4 >= 2.6, ww = Math.min(2.9, xR - HO - 2.0 - 0.9), wx = HO + 1.05 + (xR - HO - 1.05 - 0.8) / 2;
  const SC = OT + 2.15, U0 = SC + 1.2, U1 = Math.min(H - 1.6, U0 + 4.4);
  // ---- the front wall, the openings cut through it
  const front = shapeOf([[xL, 0], [-HO, 0], [-HO, OT + 0.1], [HO, OT + 0.1], [HO, 0], [xR, 0], [xR, H], [xL, H]]);
  const hole = (x0: number, x1: number, y0: number, y1: number) => front.holes.push(shapeOf([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) as unknown as THREE.Path);
  if (winOn) hole(wx - ww / 2, wx + ww / 2, WS, OT);
  const upX = winOn ? [0, wx] : [0];
  if (upperOn) for (const x of upX) hole(x - 1.3, x + 1.3, U0, U1);
  k.extrude(front, T, M.wall, { pos: [0, 0, -T] }, 0, 4);
  // side walls and the back wall (gable ends up to the ridge when there is a roof), and the floor of the house
  const R = 6.2, ridgeZ = -D / 2;
  const sideShape = upperOn ? shapeOf([[0, 0], [D, 0], [D, H], [D / 2, H + R], [0, H]]) : shapeOf([[0, 0], [D, 0], [D, H], [0, H]]);
  for (const x of [xL, xR - T]) k.extrude(sideShape, T, M.wall, { pos: [x, 0, 0], rot: [0, 90, 0] }, 0, 1);
  k.extrude(shapeOf([[xL, 0], [xR, 0], [xR, H], [xL, H]]), T, M.wall, { pos: [0, 0, -D] }, 0, 1);
  // ---- plinth and string course, stopped at the steps
  for (const [a, b] of [[xL, -HO - 0.98], [HO + 0.98, xR]] as [number, number][]) {
    k.box([b - a, 0.95, 0.12], M.plinth, { pos: [(a + b) / 2, 0.475, 0.06] });
    runX(k, [[0, 0], [0.16, 0], [0.16, 0.04], [0.02, 0.14], [0, 0.14]], a, b, 0.95, -0.02, M.stone);
  }
  runX(k, STRING, xL, xR, SC, -0.02, M.stone);
  // ---- the door surround: stone-lined reveals, rusticated jamb blocks, a flat arch of splayed voussoirs with a raised
  // keystone, and a moulded hood on top (where the snow lies)
  for (const s of [-1, 1]) k.box([0.1, OT + 0.1, T], M.stone, { pos: [s * (HO - 0.05), (OT + 0.1) / 2, -T / 2] });
  k.box([2 * HO, 0.1, T], M.stone, { pos: [0, OT + 0.05, -T / 2] });
  const nb = 6, bh = (OT + 0.1 - STEP2) / nb;
  for (const s of [-1, 1]) for (let i = 0; i < nb; i++) {
    const w = i % 2 ? 0.62 : 0.98, y0 = i === 0 ? 0 : STEP2 + bh * i, y1 = STEP2 + bh * (i + 1);
    k.box([w, y1 - y0 - 0.05, 0.16], M.stone, { pos: [s * (HO + w / 2), (y0 + y1) / 2, 0.06] }, 0.035);
  }
  const AY = OT + 0.1, AH = 0.9, AC = 2.6, nv = 7, bw = (2 * HO + 0.5) / nv;
  for (let i = 0; i < nv; i++) {
    if (i === (nv - 1) / 2) continue;
    const xa = -HO - 0.25 + i * bw + 0.02, xb = xa + bw - 0.04, sc = (AC + AH) / AC;
    k.extrude(shapeOf([[xa, 0], [xb, 0], [xb * sc, AH], [xa * sc, AH]]), 0.14, M.stone, { pos: [0, AY, -0.02] }, 0.02, 1);
  }
  const kxa = -bw / 2 + 0.02, kxb = bw / 2 - 0.02, ksc = (AC + AH + 0.25) / AC;
  k.extrude(shapeOf([[kxa, -0.08], [kxb, -0.08], [kxb * ksc, AH + 0.25], [kxa * ksc, AH + 0.25]]), 0.22, M.stone, { pos: [0, AY, -0.02] }, 0.03, 1);
  const hoodY = AY + AH, hoodX = HO + 1.15;
  runX(k, CORNICE, -hoodX, hoodX, hoodY, -0.02, M.stone);
  // ---- the steps: a broad lower step, the upper step running in under the door; a worn hollow where feet go
  k.box([4.3, STEP2, 2.05], M.step, { pos: [0, STEP2 / 2, -T + 1.025] }, 0.05);
  k.box([5.3, STEP1, 2.15], M.step, { pos: [0, STEP1 / 2, 1.04] }, 0.05);
  k.add(new THREE.CircleGeometry(0.9, 24), M.stepWorn, { pos: [0, STEP2 + 0.004, 0.55], rot: [-90, 0, 0], scale: [1.3, 0.55, 1] });
  k.add(new THREE.CircleGeometry(0.8, 24), M.stepWorn, { pos: [0, STEP1 + 0.004, 1.65], rot: [-90, 0, 0], scale: [1.4, 0.4, 1] });
  // ---- the door frame: jambs, stop beads, the transom bar, the head, an oak threshold
  const fz0 = -T, fz1 = ZL + 0.07, fd = fz1 - fz0, fzc = (fz0 + fz1) / 2, F = M.trim;
  for (const s of [-1, 1]) {
    k.box([FW, OT - STEP2, fd], F, { pos: [s * (OW / 2 - FW / 2), (STEP2 + OT) / 2, fzc] }, 0.02);
    k.box([0.07, LH + 0.04, 0.06], F, { pos: [s * (LW / 2 + GAP - 0.02), TH + LH / 2, ZL + 0.03] }, 0.01);
  }
  k.box([OW, 0.24, fd + 0.06], F, { pos: [0, TH + LH + GAP + 0.12, fzc + 0.03] }, 0.03);
  k.box([OW - 0.1, 0.07, 0.06], F, { pos: [0, TH + LH + GAP + 0.27, ZL + 0.03] }, 0.01);
  k.box([OW, 0.17, fd], F, { pos: [0, OT - 0.085, fzc] }, 0.02);
  k.box([OW + 0.1, 0.05, 0.62], M.oak, { pos: [0, TH - 0.025, -0.52] }, 0.012);
  // ---- the fanlight: glass lit from the hall behind a half-wheel of glazing bars
  const f0 = FAN0, f1 = OT - 0.17, fw = OW - 2 * FW, fzz = ZL - 0.06;
  k.add(new THREE.PlaneGeometry(fw, f1 - f0), lit > 0 ? litGlass("#ffc879", 0.75 * lit) : paneGlass("#3a4050", 0.7), { pos: [0, (f0 + f1) / 2, fzz - 0.01] });
  k.add(new THREE.PlaneGeometry(fw, f1 - f0), paneGlass("#1c2538", 0.6), { pos: [0, (f0 + f1) / 2, fzz - 0.035], rot: [0, 180, 0] });
  const ra = Math.min(fw / 2 - 0.12, f1 - f0 - 0.1);
  k.add(new THREE.TorusGeometry(ra, 0.035, 6, 40, Math.PI), F, { pos: [0, f0, fzz + 0.02] });
  k.add(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20, 1, false, -Math.PI / 2, Math.PI), F, { pos: [0, f0, fzz + 0.02], rot: [-90, 0, 0] });
  for (let i = 1; i < 8; i++) { const a = (i / 8) * Math.PI, l = ra - 0.24; k.box([l, 0.04, 0.05], F, { pos: [Math.cos(a) * (0.24 + l / 2), f0 + Math.sin(a) * (0.24 + l / 2), fzz + 0.02], rot: [0, 0, a / D2R] }); }
  for (const s of [-1, 1]) {
    const a0: [number, number] = [s * ra * 0.71, f0 + ra * 0.71], a1: [number, number] = [s * (fw / 2), f1];
    k.box([Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) + 0.04, 0.04, 0.05], F, { pos: [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2, fzz + 0.02], rot: [0, 0, Math.atan2(a1[1] - a0[1], a1[0] - a0[0]) / D2R] });
  }
  // a thread of warm light under the door (the leaf stands just clear of the threshold)
  if (lit > 0 && (p.open ?? 0) <= 0) k.box([LW - 0.1, 0.014, 0.02], glow("#ffb45a", 1.4 * lit), { pos: [0, TH + 0.008, ZL - LT + 0.02] });
  // ---- the leaf on its hinges
  const leaf = buildLeaf(M, p, seed);
  leaf.position.set(-LW / 2, TH + 0.015, ZL - LT);
  leaf.rotation.y = clamp01(p.open ?? 0) * 95 * D2R;
  k.keep(leaf);
  // ---- the parlour window: stone sill, flat arch over it, the sash window, the room behind
  let winAnchor: V3 = [0, 0, 0], parlourLamp: V3 | null = null;
  if (winOn) {
    k.box([ww + 0.5, 0.22, 0.5], M.stone, { pos: [wx, WS - 0.11, 0.13] }, 0.03);
    k.box([ww + 0.36, 0.08, 0.18], M.stone, { pos: [wx, WS - 0.26, 0.04] }, 0.02);
    const nvw = 5, bww = (ww + 0.5) / nvw;
    for (let i = 0; i < nvw; i++) {
      const xa = -ww / 2 - 0.25 + i * bww + 0.02, xb = xa + bww - 0.04, sc = (AC + 0.75) / AC, mid = i === 2;
      k.extrude(shapeOf([[xa, mid ? -0.06 : 0], [xb, mid ? -0.06 : 0], [xb * sc, 0.75 + (mid ? 0.18 : 0)], [xa * sc, 0.75 + (mid ? 0.18 : 0)]]), mid ? 0.2 : 0.12, M.stone, { pos: [wx, OT, -0.02] }, 0.02, 1);
    }
    sashWindow(k, M, r, wx, WS, OT, ww, { lit, curtains: p.curtains ?? 0.5, room: lit > 0 ? "parlour" : "dark" });
    if (hallOn || lit > 0) parlourLamp = parlour(k, M, wx, xR - T, lit);
    winAnchor = [wx, (WS + OT) / 2, -0.3];
    // lamplight falling on the snow under the window
    if (lit > 0) k.add(new THREE.PlaneGeometry(ww + 2.4, 3.2), spillMat(0.8 * lit), { pos: [wx, sn > 0 ? 0.125 : 0.02, 1.7], rot: [-90, 0, 0] });
  }
  // ---- the upper storey: two sash windows on sills under flat lintels, the eaves cornice, gutter, the roof and a chimney
  if (upperOn) {
    upX.forEach((x, i) => {
      k.box([2.9, 0.2, 0.42], M.stone, { pos: [x, U0 - 0.1, 0.1] }, 0.03);
      k.box([3.3, 0.62, 0.12], M.stone, { pos: [x, U1 + 0.31, 0.05] }, 0.03);
      k.box([0.5, 0.74, 0.18], M.stone, { pos: [x, U1 + 0.33, 0.08] }, 0.03);
      sashWindow(k, M, r, x, U0, U1, 2.6, { lit, curtains: 1, room: i === 0 && lit > 0 ? "bedroom" : "dark", lace: false });
    });
    runX(k, EAVES, xL, xR, H - 0.72, -0.02, M.stone);
    // the roof: slate slopes front and back over the side walls, eaves overhanging the street
    const ov = 0.75, run = D / 2 + ov, th = Math.atan2(R, D / 2), Lr = run / Math.cos(th), t = 0.28;
    for (const s of [1, -1]) {
      const zc = s > 0 ? ridgeZ + (run / 2) : ridgeZ - run / 2, yc = H + R - (run / 2) * Math.tan(th) + t / 2 / Math.cos(th);
      k.box([W + 0.4, t, Lr], M.roof, { pos: [(xL + xR) / 2, yc, zc], rot: [s * th / D2R, 0, 0] });
      if (sn > 0) {
        const st = 0.42 * sn;
        k.add(rbox(W + 0.5, st, Lr - 0.1, st * 0.48, 3), M.snow, { pos: [(xL + xR) / 2, yc + (t / 2 + st / 2 - 0.04) / Math.cos(th), zc + s * 0.04], rot: [s * th / D2R, 0, 0] });
      }
    }
    k.cyl(0.32, 0.32, W + 0.4, M.lead, { pos: [(xL + xR) / 2, H + R + 0.12, ridgeZ], rot: [0, 0, 90] }, 10);
    if (sn > 0) k.add(new THREE.CapsuleGeometry(0.38 * sn + 0.1, W, 6, 12), M.snow, { pos: [(xL + xR) / 2, H + R + 0.38, ridgeZ], rot: [0, 0, 90], scale: [0.7, 1, 1.2] });
    // gutter and icicles
    const gy = H - ov * Math.tan(th) - 0.1, gz = ov + 0.05;
    const gs = new THREE.Shape(); gs.absarc(0, 0, 0.22, Math.PI, Math.PI * 2, false); gs.lineTo(0.18, 0); gs.absarc(0, 0, 0.18, 0, -Math.PI, true); gs.lineTo(-0.22, 0);
    k.extrude(gs, W + 0.4, M.iron, { pos: [xR + 0.2, gy, gz], rot: [0, -90, 0] }, 0, 6);
    if (sn > 0) {
      k.add(new THREE.CapsuleGeometry(0.22, W, 4, 10), M.snow, { pos: [(xL + xR) / 2, gy + 0.08, gz], rot: [0, 0, 90], scale: [0.8, 1, 1] });
      const ice = once("fdIce", () => new THREE.MeshStandardMaterial({ color: "#cfe6f6", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.8, emissive: new THREE.Color("#5a7a9a"), emissiveIntensity: 0.25 }));
      for (let x = xL + 0.5; x < xR - 0.3; x += 0.35 + r() * 0.6) {
        const l = (0.2 + Math.pow(r(), 2) * 1.2) * sn;
        k.add(new THREE.ConeGeometry(0.05 + l * 0.05, l, 6), ice, { pos: [x, gy - 0.22 - l / 2, gz + (r() - 0.5) * 0.15], rot: [180, 0, 0] });
      }
    }
    // a downpipe from the gutter down the left edge of the front
    const dpx = xL + 0.35;
    k.tube([[dpx + 0.1, gy, gz], [dpx + 0.05, gy - 0.4, gz - 0.2], [dpx, gy - 0.9, 0.2]], 0.11, M.iron, undefined, 10, 8);
    k.cyl(0.11, 0.11, gy - 1.3, M.iron, { pos: [dpx, (gy - 0.9 + 0.4) / 2, 0.2] }, 10);
    for (let y = 2.0; y < gy - 1.5; y += 3.0) k.cyl(0.15, 0.15, 0.12, M.iron, { pos: [dpx, y, 0.2] }, 10);
    k.tube([[dpx, 0.45, 0.2], [dpx, 0.2, 0.32], [dpx, 0.12, 0.6]], 0.11, M.iron, undefined, 6, 8);
    // the chimney stack on the left party wall, astride the ridge
    const chx = xL + 1.0, chTop = H + R + 3.0;
    k.box([1.7, chTop - H, 2.4], M.wall, { pos: [chx, (H + chTop) / 2, ridgeZ] });
    k.box([2.0, 0.3, 2.7], M.stone, { pos: [chx, chTop + 0.15, ridgeZ] }, 0.04);
    for (const dz of [-0.55, 0.55]) k.lathe([[0, 0], [0.26, 0], [0.24, 0.1], [0.2, 0.55], [0.22, 0.78], [0.27, 0.84], [0.27, 0.92], [0.19, 0.92], [0.17, 0.84], [0, 0.84]], M.pot, { pos: [chx, chTop + 0.3, ridgeZ + dz] }, 12);
    if (sn > 0) pillow(k, r, chx, chTop + 0.3, ridgeZ, 2.0, 2.7, 0.22 * sn, 1);
  }
  // ---- the hall, its lights, and the warm light that pours out of the open door
  let hallLamp: V3 = [0, CY - 1.8, -4.2];
  if (hallOn) hallLamp = hallway(k, M, r, lit).lamp;
  const dark = paint("#0a0a0d", 1);
  if (!hallOn) k.box([OW + 0.4, OT + 0.5, 0.05], dark, { pos: [0, OT / 2, -T - 1.0] });
  const hallLight = new THREE.PointLight("#ffc58a", 34 * lit, 12, 2); hallLight.name = "hallLight";
  hallLight.position.set(hallLamp[0], hallLamp[1], hallLamp[2]);
  if (hallOn && lit > 0) {
    k.keep(hallLight);
    // a second, softer light at the back of the passage (a lamp on the landing), so the far end is warm too
    const back = new THREE.PointLight("#ffbe80", 18 * lit, 10, 2); back.name = "hallBack";
    back.position.set(-0.6, CY - 1.6, -11.6); k.keep(back);
  }
  if (parlourLamp && lit > 0) { const pl = new THREE.PointLight("#ffb979", 9 * lit, 6.5, 2); pl.position.set(...parlourLamp); k.keep(pl); }
  const spill = new THREE.SpotLight("#ffc68c", 0, 22, 0.42, 0.65, 1.4); spill.name = "spill";
  spill.position.set(0.3, 6.6, -6.5); spill.target.position.set(0, 0, 4.5);
  const openK = clamp01(p.open ?? 0);
  if (hallOn && lit > 0) {
    spill.intensity = 60 * lit * smoothOpen(openK); spill.userData.full = 60 * lit;
    if (openK > 0) { spill.castShadow = true; spill.shadow.mapSize.set(1024, 1024); spill.shadow.bias = -0.0008; }
    k.keep(spill); k.keep(spill.target);
    // the hall light through the fanlight falls warm on the step (and on whoever stands there)
    const fan = new THREE.SpotLight("#ffc07a", 7 * lit, 10, 0.75, 0.85, 1.5); fan.name = "fanSpill";
    fan.position.set(0, FAN0 + 0.7, -0.55); fan.target.position.set(0, 0, 3.4);
    k.keep(fan); k.keep(fan.target);
  }
  // ---- a carriage lamp on a scrolled bracket left of the door
  let lampAnchor: V3 | null = null;
  if (p.lamp) {
    const lampOn = p.lamp > 0;
    const lp = models.get("wallLantern")({ mount: "wall", lit: lampOn, light: lampOn ? p.lamp : 0, width: 0.5, height: 0.78 }, seed);
    lp.object.position.set(-HO - 1.55, 7.6, 0.75);
    k.keep(lp.object);
    const f = lp.anchors?.flame ?? [0, -1.2, 0];
    lampAnchor = [f[0] - HO - 1.55, f[1] + 7.6, f[2] + 0.75];
    if (sn > 0) pillow(k, r, -HO - 1.55, 7.6 + 0.05, 0.75, 0.55, 0.55, 0.12 * sn, 0);
  }
  // ---- boards nailed across the doorway
  if (p.boards) {
    const inside = p.boards === "inside", bk = new Kit();
    const z0 = inside ? -T - 0.24 : 0.2, dir = inside ? -1 : 1;
    const specs: [number, number, number][] = [[1.7, 3, 0.62], [4.3, -7, 0.58], [6.6, 4, 0.66]];
    specs.forEach(([y, ang, h], i) => {
      const len = 2 * HO + (inside ? 1.0 : 1.5) + (r() - 0.5) * 0.4, off = (r() - 0.5) * 0.3, cut = (r() - 0.5) * 0.18, cut2 = (r() - 0.5) * 0.18;
      const shp = shapeOf([[-len / 2 + cut, -h / 2], [len / 2 + cut2, -h / 2], [len / 2 - cut2, h / 2], [-len / 2 - cut, h / 2]]);
      bk.extrude(shp, 0.12, deal(i), { pos: [off, TH + y, z0 + (inside ? -0.12 : 0)], rot: [0, 0, ang] }, 0.008, 1);
      for (const s of [-1, 1]) for (const dy of [-0.16, 0.16]) {
        const nx2 = off + s * (len / 2 - 0.22) * Math.cos(ang * D2R) - dy * Math.sin(ang * D2R), ny = TH + y + s * (len / 2 - 0.22) * Math.sin(ang * D2R) + dy * Math.cos(ang * D2R);
        bk.cyl(0.045, 0.04, 0.025, M.iron, { pos: [nx2, ny, z0 + dir * 0.13 + (inside ? -0.12 : 0) + (inside ? 0 : 0)], rot: [90, 0, 0] }, 10);
      }
      // one nail bent over where the hammer slipped
      bk.tube([[off + 0.3, TH + y + 0.15, z0 + dir * 0.12], [off + 0.34, TH + y + 0.15, z0 + dir * 0.2], [off + 0.48, TH + y + 0.12, z0 + dir * 0.22]], 0.018, M.iron, undefined, 6, 5);
    });
    const boards = bk.build("boards");
    k.keep(boards);
  }
  // ---- snow: on the hood (in lumps that can fall), the window sills, the string course, the steps, piled at the wall foot
  if (sn > 0) {
    const hood = new THREE.Group(); hood.name = "hoodSnow";
    const hw = 2 * hoodX + 0.16, n = 3;
    for (let i = 0; i < n; i++) {
      const lk = new Kit(), seg = hw / n, x = -hw / 2 + seg * (i + 0.5);
      pillow(lk, r, 0, 0, 0, seg + 0.12, 0.66, 0.36 * sn, 2);
      const lump = lk.build(`hoodSnow${i}`); lump.position.set(x, hoodY + 0.5, 0.28); hood.add(lump);
    }
    k.keep(hood);
    if (winOn) pillow(k, r, wx, WS, 0.16, ww + 0.55, 0.52, 0.26 * sn, 2);
    if (upperOn) for (const x of upX) pillow(k, r, x, U0, 0.12, 2.95, 0.46, 0.22 * sn, 1);
    pillow(k, r, (xL + xR) / 2, SC + 0.34, 0.09, W + 0.1, 0.3, 0.1 * sn, 0);
    for (const [a, b] of [[xL, -HO - 0.98], [HO + 0.98, xR]] as [number, number][]) pillow(k, r, (a + b) / 2, 1.09, 0.06, b - a, 0.26, 0.08 * sn, 0);
    // the steps: snow piled on their ends and along the front edge, the middle trodden thin
    for (const s of [-1, 1]) {
      pillow(k, r, s * 1.78, STEP2, 0.64, 0.72, 1.18, 0.22 * sn, 1);
      pillow(k, r, s * 2.1, STEP1, 1.2, 1.0, 1.75, 0.2 * sn, 1);
    }
    pillow(k, r, 0, STEP1, 1.95, 3.4, 0.38, 0.14 * sn, 2);
    // drifts: against the wall foot either side of the steps, against the step ends and fronts
    drift(k, r, xL + 0.2, -2.75, 0.05, 0.0, 0.55 * sn, 1.0);
    drift(k, r, 2.75, xR - 0.2, 0.05, 0.0, 0.5 * sn, 0.95);
    for (const s of [-1, 1]) drift(k, r, s > 0 ? 2.55 : -3.15, s > 0 ? 3.15 : -2.55, 1.05, 0.0, 0.4 * sn, 1.3);
    drift(k, r, -2.6, 2.6, 2.1, 0.0, 0.2 * sn, 0.55);
  }
  const obj = k.build("frontDoor");
  // the moving parts by name, for the "frontDoor" effect
  const sx = -LW / 2, z = ZL;
  const anchors: Record<string, V3> = {
    stand: [0, STEP2, 1.05], step: [0, STEP2, 0.55], mat: [0, STEP2, 0.42], bowl: [0.75, STEP2 + 0.1, 0.62], side: [-HO - 1.6, 0.11, 2.6],
    knocker: [sx + LW / 2, TH + KNOCK_Y - RING_R, z + 0.13], letterbox: [sx + LW / 2, TH + LB_Y, z + 0.05], sign: [sx + SIGN[0], TH + SIGN[1], z + 0.04],
    knob: [sx + KNOB[0], TH + KNOB[1], z + 0.35], lintel: [0, hoodY + 0.5 + 0.36 * sn, 0.3], inside: [0.2, TH, -3.2], hall: [0.4, 4.6, -10.5],
    window: winAnchor, fanlight: [0, (FAN0 + OT) / 2, ZL - 0.05],
  };
  if (lampAnchor) anchors.lamp = lampAnchor;
  return { object: obj, anchors };
};
/** how much of the hall's light gets out for an opening fraction (most of it by half open) */
export const smoothOpen = (o: number) => { const t = clamp01(o / 0.6); return t * t * (3 - 2 * t); };
/** leaf geometry constants, for the effect that animates the door */
export const FRONT_DOOR = { LW, LH, LT, TH, ZL, KNOCK_Y, RING_R, OT, HO, STEP1, STEP2 };
models.add("frontDoor", (p, seed) => frontDoorModel(p as FrontDoorParams, seed));

// ================================================================ doorstep props
// Sizes are studs, each prop stands on y = 0 at its origin. A shot places them with the door's anchors (bowl, mat).

/** glazed earthenware: smooth, shiny, a faint crackle and a little pooling of the glaze */
const glaze = (color: string) => once(`fdGlaze ${color}`, () => {
  const S = 256, A = makeCanvas(S), r = rng(5);
  A.ctx.fillStyle = color; A.ctx.fillRect(0, 0, S, S);
  const n = noiseCanvas({ size: S, seed: 23, dark: "#000000", light: "#ffffff", baseCells: 4, octaves: 3, contrast: 0.8 });
  A.ctx.globalCompositeOperation = "overlay"; A.ctx.globalAlpha = 0.08; A.ctx.drawImage(n, 0, 0); A.ctx.globalAlpha = 1; A.ctx.globalCompositeOperation = "source-over";
  A.ctx.strokeStyle = "rgba(90,80,60,0.12)"; A.ctx.lineWidth = 0.6;
  for (let i = 0; i < 60; i++) { let x = r() * S, y = r() * S; A.ctx.beginPath(); A.ctx.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; A.ctx.lineTo(x, y); } A.ctx.stroke(); }
  return new THREE.MeshStandardMaterial({ map: canvasTex(A.canvas, true), roughness: 0.16, metalness: 0 });
});
/** a bowl of soup's surface: the colour of the soup, darker swirls, glints of fat, flecks of parsley and pepper */
const soupMat = (color: string, cold: number) => once(`fdSoup ${color} ${cold.toFixed(2)}`, () => {
  const S = 512, A = makeCanvas(S), Hc = makeCanvas(S), r = rng(17), base = new THREE.Color(color);
  const a = A.ctx, h = Hc.ctx, c = S / 2;
  a.fillStyle = color; a.fillRect(0, 0, S, S); h.fillStyle = grey(0.5); h.fillRect(0, 0, S, S);
  // a darker rim where the soup meets the bowl, swirls stirred in a spiral
  const rg = a.createRadialGradient(c, c, S * 0.3, c, c, S * 0.5);
  rg.addColorStop(0, "rgba(0,0,0,0)"); rg.addColorStop(1, `#${base.clone().multiplyScalar(0.7).getHexString()}`);
  a.fillStyle = rg; a.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    const a0 = r() * 6.28, r0 = 30 + r() * 180;
    a.strokeStyle = r() < 0.5 ? `#${base.clone().multiplyScalar(1.12).getHexString()}` : `#${base.clone().multiplyScalar(0.86).getHexString()}`;
    a.globalAlpha = 0.25 + r() * 0.3; a.lineWidth = 3 + r() * 9;
    a.beginPath(); a.arc(c, c, r0, a0, a0 + 0.6 + r() * 1.6); a.stroke();
  }
  a.globalAlpha = 1;
  // a swirl of cream
  a.strokeStyle = "rgba(250,240,220,0.55)"; a.lineWidth = 7; a.beginPath();
  for (let t = 0; t < 1; t += 0.01) { const rr = 20 + t * 120, an = t * 9; (t ? a.lineTo : a.moveTo).call(a, c + Math.cos(an) * rr, c + Math.sin(an) * rr); }
  a.stroke();
  // fat glints (bright little rings) and herb flecks
  for (let i = 0; i < 140; i++) {
    const x = c + (r() - 0.5) * S * 0.85, y = c + (r() - 0.5) * S * 0.85, rad = 1.5 + Math.pow(r(), 3) * 9;
    a.strokeStyle = `rgba(255,236,180,${0.35 + r() * 0.3})`; a.lineWidth = 1.2; a.beginPath(); a.arc(x, y, rad, 0, 7); a.stroke();
  }
  for (let i = 0; i < 160; i++) {
    const x = c + (r() - 0.5) * S * 0.8, y = c + (r() - 0.5) * S * 0.8;
    a.fillStyle = r() < 0.75 ? `rgba(${40 + r() * 30},${90 + r() * 40},${30 + r() * 20},0.9)` : "rgba(30,20,16,0.85)";
    a.save(); a.translate(x, y); a.rotate(r() * 6.28); a.fillRect(-2 - r() * 3, -1.2, 4 + r() * 6, 2.4); a.restore();
    h.fillStyle = grey(0.7); h.fillRect(x - 3, y - 2, 6, 4);
  }
  // gone cold: a wrinkled skin
  if (cold > 0) for (let i = 0; i < 400 * cold; i++) {
    const x = r() * S, y = r() * S; h.strokeStyle = grey(r() < 0.5 ? 0.35 : 0.65); h.lineWidth = 2; h.beginPath(); h.moveTo(x, y); h.quadraticCurveTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60); h.stroke();
  }
  const m = canvasMat(A.canvas, Hc.canvas, undefined, { strength: 1.2, rough: lerp(0.12, 0.6, cold) });
  m.emissive = base.clone().multiplyScalar(0.12 * (1 - cold)); // hot soup glows a touch in the cold blue night
  return m;
});
const silver = () => metal("#e2e4ea", 0.3, 0.55);

/** a spoon: an oval bowl (a shallow dish) and a handle widening to a rounded end; bowl at the origin, handle along +x, lying on y = 0 */
const spoonGeo = (k: Kit, mat: THREE.Material, xf: Xf) => {
  const sk = new Kit(), L = 0.24, W = 0.16, dep = 0.045;
  sk.add(surface(18, 8, (u, v) => { const an = u * Math.PI * 2, rr = Math.sqrt(v); return [Math.cos(an) * rr * L / 2, dep * (rr * rr) + 0.012, Math.sin(an) * rr * W / 2]; }, { closeU: true, flip: true }), mat);
  sk.add(surface(18, 8, (u, v) => { const an = u * Math.PI * 2, rr = Math.sqrt(v); return [Math.cos(an) * rr * L / 2, dep * (rr * rr) + 0.004, Math.sin(an) * rr * W / 2]; }, { closeU: true }), mat);
  const hp: V3[] = [[L / 2 - 0.02, dep + 0.01, 0], [L / 2 + 0.08, dep + 0.03, 0], [L / 2 + 0.25, dep + 0.06, 0], [L / 2 + 0.46, dep + 0.06, 0]];
  sk.add(sweep(hp, (t) => 0.008 + 0.016 * Math.max(0, t - 0.4) / 0.6 + 0.012 * capEnv(t, 0.04, 0.12), () => 0.007, () => new THREE.Vector3(0, 1, 0), { segs: 20, radial: 8 }), mat);
  const g = sk.build("spoon"); g.applyMatrix4(matrixOf(xf)); k.keep(g);
};

export type SoupBowlParams = {
  /** glaze colour (default cream) */ color?: string; /** the band painted round the rim (default blue) */ band?: string;
  /** soup colour (default tomato) */ soup?: string; /** 0 hot .. 1 gone cold with a skin (default 0) */ cold?: number;
  /** a spoon on the saucer (default true) */ spoon?: boolean; /** the saucer (default true) */ saucer?: boolean;
  /** snow on the saucer and the rim: 0 .. 1 (default 0) */ snow?: number; /** overall scale (default 1: bowl 1.1 studs across) */ size?: number;
};
/** a steaming bowl of soup with a spoon on a saucer. Anchors: steam (the middle of the soup's surface: put a "steam"
 *  effect there), rim (top of the bowl rim, front), spoon (the spoon's handle end) */
export const soupBowlModel = (p: SoupBowlParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 7 + 1), sz = p.size ?? 1, G = glaze(p.color ?? "#efe6d2"), band = paint(p.band ?? "#2f4f8a", 0.2);
  const saucer = p.saucer !== false, y0 = saucer ? 0.07 : 0;
  if (saucer) {
    k.lathe([[0, 0], [0.42, 0], [0.45, 0.02], [0.62, 0.035], [0.78, 0.075], [0.8, 0.09], [0.77, 0.095], [0.6, 0.065], [0.44, 0.06], [0.3, 0.07], [0, 0.07]], G, undefined, 48);
    k.lathe([[0.775, 0.083], [0.79, 0.092]], band, undefined, 48);
  }
  // the bowl: a foot ring, a rounded body, a rolled rim, the inside going back down
  const BW: Profile = [[0, 0], [0.24, 0], [0.26, 0.02], [0.25, 0.05], [0.3, 0.08], [0.42, 0.15], [0.52, 0.28], [0.565, 0.4], [0.575, 0.45], [0.565, 0.47], [0.545, 0.46], [0.53, 0.4], [0.47, 0.26], [0.36, 0.15], [0.2, 0.11], [0, 0.1]];
  k.lathe(BW, G, { pos: [0, y0, 0] }, 48);
  k.lathe([[0.553, 0.355], [0.567, 0.395]], band, { pos: [0, y0, 0] }, 48);
  k.lathe([[0.53, 0.33], [0.545, 0.345]], band, { pos: [0, y0, 0] }, 48);
  // the soup, and a few vegetables breaking its surface
  const ly = 0.36, lr = 0.505;
  const top = new THREE.CircleGeometry(lr, 40); top.rotateX(-Math.PI / 2);
  const cold = clamp01(p.cold ?? 0);
  k.add(top, soupMat(p.soup ?? "#c8502c", cold), { pos: [0, y0 + ly, 0] });
  const veg = [paint("#e8862c", 0.5), paint("#efe2b8", 0.6), paint("#6e9a3a", 0.6)];
  for (let i = 0; i < 9; i++) {
    const an = r() * 6.28, rr = Math.sqrt(r()) * 0.38, s = 0.04 + r() * 0.025;
    k.box([s, s, s], veg[i % 3], { pos: [Math.cos(an) * rr, y0 + ly - s * 0.2, Math.sin(an) * rr], rot: [r() * 40, r() * 90, r() * 40] }, s * 0.2);
  }
  if (p.spoon !== false) {
    if (saucer) spoonGeo(k, silver(), { pos: [0.28, 0.06, 0.5], rot: [0, 28, -4] });
    else spoonGeo(k, silver(), { pos: [0.2, y0 + ly + 0.02, 0.05], rot: [0, -20, -20] });
  }
  const sn = clamp01(p.snow ?? 0);
  if (sn > 0) {
    const S = snow();
    for (let i = 0; i < 10; i++) { const an = r() * 6.28; k.sphere(0.03 + r() * 0.03 * sn, S, { pos: [Math.cos(an) * 0.71, 0.09, Math.sin(an) * 0.71], scale: [1.6, 0.6, 1.2] }, 8, 5); }
    for (let i = 0; i < 6; i++) { const an = r() * 6.28; k.sphere(0.02 + r() * 0.02 * sn, S, { pos: [Math.cos(an) * 0.565, y0 + 0.475, Math.sin(an) * 0.565], scale: [1.6, 0.6, 1.2] }, 8, 5); }
  }
  const g = k.build("soupBowl"); g.scale.setScalar(sz);
  const s = (v: V3): V3 => [v[0] * sz, v[1] * sz, v[2] * sz];
  return { object: g, anchors: { steam: s([0, y0 + ly + 0.03, 0]), rim: s([0, y0 + 0.47, 0.57]), spoon: s(saucer ? [0.28 + 0.4, 0.12, 0.5 - 0.2] : [0.55, y0 + 0.5, -0.1]) } };
};
models.add("soupBowl", (p, seed) => soupBowlModel(p as SoupBowlParams, seed));

/** enamel: glossy, a fine speckle, dark iron showing at chips on the rim, the handles and the foot */
const enamel = (color: string, speck: string, seed: number) => once(`fdEnamel ${color} ${speck} ${seed}`, () => {
  const S = 512, A = makeCanvas(S), Hc = makeCanvas(S), r = rng(seed);
  const a = A.ctx, h = Hc.ctx;
  a.fillStyle = color; a.fillRect(0, 0, S, S); h.fillStyle = grey(0.6); h.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { a.fillStyle = speck; a.globalAlpha = 0.2 + r() * 0.5; const s = 0.6 + r() * 1.6; a.fillRect(r() * S, r() * S, s, s); }
  a.globalAlpha = 1;
  // chips round the top edge (v = 1 is the top of the body) and a few on the body
  for (let i = 0; i < 26; i++) {
    const x = r() * S, y = i < 18 ? r() * 18 : r() * S, rad = 2 + r() * 7;
    a.fillStyle = "#16181c"; blob(a, x, y, rad, 1, 1, r, 8); a.fill(); a.strokeStyle = "rgba(40,30,20,0.5)"; a.lineWidth = 1.5; a.stroke();
    h.fillStyle = grey(0.35); blob(h, x, y, rad, 1, 1, rng(i), 8); h.fill();
  }
  return canvasMat(A.canvas, Hc.canvas, undefined, { strength: 1.5, rough: 0.2 });
});
export type SoupPotParams = {
  /** enamel colour (default cream) */ color?: string; /** rim, handles and lid knob colour (default dark blue) */ rim?: string;
  /** 0 lid on .. 1 lid lifted off and leaning against the pot (default 0) */ lid?: number; /** snow on the lid 0 .. 1 */ snow?: number;
  /** overall scale (default 1: 1.6 studs across) */ size?: number;
};
/** a lidded enamel soup pot with two side handles. Anchors: steam (the gap under the lid's edge, or the open top),
 *  handleL / handleR (for hands carrying it), top */
export const soupPotModel = (p: SoupPotParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 5 + 3), sz = p.size ?? 1;
  const body = enamel(p.color ?? "#ece4d2", "#3a3c44", 31 + seed), rim = paint(p.rim ?? "#1f2f5a", 0.22), iron = paint("#202226", 0.5);
  const R = 0.78, Hh = 0.98;
  // body: straight sides with a slight belly, a rolled rim (blue) and a rounded foot
  k.add(surface(48, 10, (u, v) => { const an = u * Math.PI * 2, rr = R * (0.96 + 0.04 * Math.sin(Math.PI * v)) - 0.03 * Math.pow(1 - v, 6); return [Math.cos(an) * rr, Hh * v, Math.sin(an) * rr]; }, { closeU: true, flip: true }), body);
  k.lathe([[0, 0.002], [R - 0.08, 0.002], [R - 0.03, 0.02]], body, undefined, 48);
  k.add(new THREE.TorusGeometry(R - 0.002, 0.035, 8, 48), rim, { pos: [0, Hh, 0], rot: [90, 0, 0] });
  k.lathe([[R - 0.03, Hh], [R - 0.04, 0.1], [0, 0.08]], rim, undefined, 48); // the dark inside
  // side handles: a riveted plate and a loop
  for (const s of [-1, 1]) {
    k.box([0.06, 0.16, 0.34], rim, { pos: [s * (R + 0.02), Hh - 0.2, 0] }, 0.02);
    k.tube([[s * (R + 0.03), Hh - 0.14, -0.15], [s * (R + 0.2), Hh - 0.1, -0.12], [s * (R + 0.24), Hh - 0.08, 0], [s * (R + 0.2), Hh - 0.1, 0.12], [s * (R + 0.03), Hh - 0.14, 0.15]], 0.032, rim, undefined, 16, 8);
    for (const z of [-0.1, 0.1]) k.sphere(0.022, iron, { pos: [s * (R + 0.05), Hh - 0.2, z] }, 6, 4);
  }
  // the lid: a low dome with a rolled edge and a knob
  const lk = new Kit();
  lk.lathe([[0, 0.16], [0.18, 0.155], [0.45, 0.12], [0.7, 0.05], [R + 0.03, 0.005], [R + 0.04, -0.02], [R - 0.02, -0.015], [R - 0.04, 0.03], [0.4, 0.1], [0, 0.13]], body, undefined, 48);
  lk.add(new THREE.TorusGeometry(R + 0.03, 0.02, 6, 48), rim, { pos: [0, -0.005, 0], rot: [90, 0, 0] });
  lk.lathe([[0, 0], [0.09, 0], [0.06, 0.05], [0.07, 0.1], [0.11, 0.14], [0.1, 0.18], [0, 0.19]], rim, { pos: [0, 0.155, 0] }, 16);
  const lid = lk.build("potLid");
  const lo = clamp01(p.lid ?? 0);
  if (lo < 0.5) { lid.position.set(0, Hh + 0.01, 0); lid.rotation.z = lo * 0.25; lid.position.y += lo * 0.1; }
  else { lid.position.set(R + 0.28, R + 0.03, 0.25); lid.rotation.set(0.15, 0.3, -1.25); }
  k.keep(lid);
  const sn = clamp01(p.snow ?? 0);
  if (sn > 0 && lo < 0.5) {
    const sk = new Kit();
    sk.lathe([[0, 0.25 + 0.05 * sn], [0.3, 0.22 + 0.03 * sn], [0.6, 0.12], [0.7, 0.06], [0.6, 0.08], [0, 0.15]], snow(), undefined, 32);
    const sg = sk.build("potSnow"); lid.add(sg);
  }
  if (lo >= 0.5 || p.lid === undefined || lo < 0.5) {
    // soup inside (seen when the lid is off)
    const top = new THREE.CircleGeometry(R - 0.05, 40); top.rotateX(-Math.PI / 2);
    k.add(top, soupMat("#c8502c", 0), { pos: [0, Hh - 0.18, 0] });
  }
  void r;
  const g = k.build("soupPot"); g.scale.setScalar(sz);
  const s = (v: V3): V3 => [v[0] * sz, v[1] * sz, v[2] * sz];
  return { object: g, anchors: { steam: s(lo >= 0.5 ? [0, Hh - 0.1, 0] : [R * 0.75, Hh + 0.04, R * 0.1]), handleL: s([-(R + 0.24), Hh - 0.08, 0]), handleR: s([R + 0.24, Hh - 0.08, 0]), top: s([0, Hh + 0.36, 0]) } };
};
models.add("soupPot", (p, seed) => soupPotModel(p as SoupPotParams, seed));

/** a coir doormat: bristly fibres in several browns, a darker border, the word in black; trodden darker in the middle */
const coirMat = (text: string, w: number, d: number, seed: number) => once(`fdCoir ${text} ${w} ${d} ${seed}`, () => {
  const W = 1024, Hh = Math.round((W * d) / w), A = makeCanvas(W, Hh), Hc = makeCanvas(W, Hh), r = rng(seed * 3 + 7);
  const a = A.ctx, h = Hc.ctx;
  a.fillStyle = "#9a6a34"; a.fillRect(0, 0, W, Hh); h.fillStyle = grey(0.55); h.fillRect(0, 0, W, Hh);
  // tufts: the bristles stand in rows of little tufts
  const cols = ["#b07a3c", "#8a5a28", "#c8944e", "#6e4620", "#a6743a", "#d2a462"];
  for (let i = 0; i < 26000; i++) {
    const x = r() * W, y = r() * Hh, l = 3 + r() * 7, an = r() * 6.28;
    a.strokeStyle = cols[Math.floor(r() * cols.length)]; a.globalAlpha = 0.5 + r() * 0.5; a.lineWidth = 0.8 + r() * 1.4;
    a.beginPath(); a.moveTo(x, y); a.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); a.stroke();
    h.strokeStyle = grey(0.4 + r() * 0.5); h.lineWidth = 1.2; h.beginPath(); h.moveTo(x, y); h.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); h.stroke();
  }
  a.globalAlpha = 1;
  // a border band, dyed dark
  const bw = Hh * 0.075;
  a.fillStyle = "rgba(30,18,10,0.62)";
  a.fillRect(bw * 0.6, bw * 0.6, W - bw * 1.2, bw * 0.55); a.fillRect(bw * 0.6, Hh - bw * 1.15, W - bw * 1.2, bw * 0.55);
  a.fillRect(bw * 0.6, bw * 0.6, bw * 0.55, Hh - bw * 1.2); a.fillRect(W - bw * 1.15, bw * 0.6, bw * 0.55, Hh - bw * 1.2);
  // the word, stencilled in black: bold even capitals; the dye soaks unevenly into the fibres
  const T = makeCanvas(W, Hh);
  drawHand(T.ctx, text, [W * 0.12, Hh * 0.24, W * 0.76, Hh * 0.52], () => 0.5, { ink: "#140c08", weight: 0.2, slant: 0 });
  const id = T.ctx.getImageData(0, 0, W, Hh).data, out = a.getImageData(0, 0, W, Hh), od = out.data;
  for (let i = 0; i < W * Hh; i++) {
    const al = id[i * 4 + 3] / 255; if (al <= 0) continue;
    const k = al * (0.72 + 0.28 * hash(i));
    od[i * 4] = od[i * 4] * (1 - k) + 22 * k; od[i * 4 + 1] = od[i * 4 + 1] * (1 - k) + 14 * k; od[i * 4 + 2] = od[i * 4 + 2] * (1 - k) + 8 * k;
  }
  a.putImageData(out, 0, 0);
  // trodden: darker, flattened and dirty in the middle and toward the door side
  const g = a.createRadialGradient(W / 2, Hh * 0.45, 0, W / 2, Hh * 0.45, W * 0.45);
  g.addColorStop(0, "rgba(40,28,18,0.3)"); g.addColorStop(1, "rgba(40,28,18,0)"); a.fillStyle = g; a.fillRect(0, 0, W, Hh);
  for (let i = 0; i < 40; i++) { a.fillStyle = `rgba(50,40,30,${0.08 + r() * 0.12})`; blob(a, W * (0.2 + r() * 0.6), Hh * (0.2 + r() * 0.6), 20 + r() * 40, 1, 1, r, 9); a.fill(); }
  return canvasMat(A.canvas, Hc.canvas, undefined, { strength: 3.0, rough: 0.97 });
});
const hash = (i: number) => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
export type DoormatParams = {
  /** the word (default "WELCOME") */ text?: string; /** width across the door and depth (default 2.7 x 1.55) */ width?: number; depth?: number;
  /** snow along the front edge, 0 .. 1 */ snow?: number;
};
/** a coir doormat lying on y = 0, the word reading from +z (from the street, facing the door). Anchors: centre */
export const doormatModel = (p: DoormatParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 11 + 2), w = p.width ?? 2.7, d = p.depth ?? 1.55, th = 0.1;
  const fib = paint("#8a5c2c", 0.98), top = coirMat(p.text ?? "WELCOME", w, d, seed);
  k.add(rbox(w, th, d, 0.03, 2), fib, { pos: [0, th / 2, 0] });
  const pl = new THREE.PlaneGeometry(w - 0.02, d - 0.02); pl.rotateX(-Math.PI / 2);
  k.add(pl, top, { pos: [0, th + 0.003, 0] });
  // stray fibres sticking out round the edge
  const cols = [paint("#b07a3c", 0.95), paint("#6e4620", 0.95), paint("#c8944e", 0.95)];
  for (let i = 0; i < 90; i++) {
    const t = r(), side = Math.floor(r() * 4), along = side < 2 ? (t - 0.5) * w : (t - 0.5) * d;
    const x = side < 2 ? along : (side === 2 ? -1 : 1) * (w / 2 + 0.01), z = side < 2 ? (side === 0 ? -1 : 1) * (d / 2 + 0.01) : along;
    const l = 0.05 + r() * 0.08;
    k.box([0.008, 0.008, l], cols[i % 3], { pos: [x, th * (0.4 + r() * 0.6), z], rot: [(r() - 0.5) * 50, side < 2 ? (r() - 0.5) * 80 : 90 + (r() - 0.5) * 80, 0] });
  }
  const sn = clamp01(p.snow ?? 0);
  if (sn > 0) pillow(k, r, 0, th, d / 2 - 0.12, w * 0.92, 0.3, 0.06 * sn, 2);
  return { object: k.build("doormat"), anchors: { centre: [0, th, 0] } };
};
models.add("doormat", (p, seed) => doormatModel(p as DoormatParams, seed));

/** crusty bread: golden-brown crust, darker where it rose and split, flour dusting; the slashes open to paler crumb.
 *  Mapped on a loaf surface (u round the loaf, top at u = 0.25; v along it) */
const crustMat = (n: number, tilt: number, seed: number) => once(`fdCrust ${n} ${tilt} ${seed}`, () => {
  const S = 512, A = makeCanvas(S), Hc = makeCanvas(S), r = rng(seed);
  const a = A.ctx, h = Hc.ctx;
  const g = a.createLinearGradient(0, 0, S, 0); // u across: underside (u ~ 0.75) paler, top (u ~ 0.25) darker
  g.addColorStop(0, "#a8622a"); g.addColorStop(0.25, "#8a4a1c"); g.addColorStop(0.5, "#b8763a"); g.addColorStop(0.75, "#d0a060"); g.addColorStop(1, "#a8622a");
  a.fillStyle = g; a.fillRect(0, 0, S, S); h.fillStyle = grey(0.55); h.fillRect(0, 0, S, S);
  const nz = noiseCanvas({ size: 256, seed: seed + 3, dark: "#000000", light: "#ffffff", baseCells: 6, octaves: 5, contrast: 1.1 });
  a.globalCompositeOperation = "overlay"; a.globalAlpha = 0.35; a.drawImage(nz, 0, 0, S, S); a.globalAlpha = 1; a.globalCompositeOperation = "source-over";
  h.globalAlpha = 0.6; h.drawImage(nz, 0, 0, S, S); h.globalAlpha = 1;
  // the slashes: paler, rougher crumb in a groove with dark burnt lips
  for (let i = 0; i < n; i++) {
    const s0 = (i + 0.5) / n;
    for (const [col, wdt, hv] of [["#6a3414", 16, 0.3], ["#a8763e", 8, 0.38], ["#c0915a", 3, 0.42]] as [string, number, number][]) {
      a.strokeStyle = col; a.lineWidth = wdt; h.strokeStyle = grey(hv); h.lineWidth = wdt; a.lineCap = h.lineCap = "round";
      a.beginPath(); h.beginPath();
      for (let j = 0; j <= 10; j++) { const u = 0.1 + 0.3 * (j / 10), v = s0 + tilt * (u - 0.25); const X = u * S, Y = v * S; if (j) { a.lineTo(X, Y); h.lineTo(X, Y); } else { a.moveTo(X, Y); h.moveTo(X, Y); } }
      a.stroke(); h.stroke();
    }
  }
  // flour dusted over the top
  for (let i = 0; i < 1400; i++) { const u = 0.25 + (r() - 0.5) * 0.4 * Math.sqrt(r()), v = r(); a.fillStyle = `rgba(240,232,214,${0.1 + r() * 0.35})`; a.fillRect(u * S, v * S, 1 + r() * 3, 1 + r() * 3); }
  return canvasMat(A.canvas, Hc.canvas, undefined, { strength: 2.4, rough: 0.82 });
});
/** a loaf lying along x: len long, wid wide, hgt tall, with n diagonal slashes over the top (a bloomer; n = 0 a cob) */
const loafGeo = (len: number, wid: number, hgt: number, n: number, tilt: number, seed: number) => {
  const r = rng(seed);
  const bumps = [r(), r(), r()].map((q) => q * 6.28);
  return surface(40, 28, (u, v) => {
    const an = u * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
    const e = Math.pow(Math.max(0, Math.sin(Math.PI * v)), 0.42);
    let y = sa > 0 ? hgt * Math.pow(sa, 0.8) : hgt * 0.1 * sa;
    // the slashes: grooves across the top, each opening into a slight ridge ("ear") on one side
    if (n > 0 && sa > 0.2) for (let i = 0; i < n; i++) {
      const vc = (i + 0.5) / n + tilt * (u - 0.25), dv = (v - vc) * n;
      y -= hgt * 0.1 * Math.exp(-dv * dv * 40) * sa;
      y += hgt * 0.04 * Math.exp(-(dv + 0.12) * (dv + 0.12) * 60) * sa;
    }
    y *= (0.8 + 0.2 * e) * Math.pow(e, 0.35);
    y += hgt * 0.04 * Math.sin(v * 9 + bumps[0]) * Math.sin(an * 2 + bumps[1]) * e;
    const x = (v - 0.5) * len * (1 + 0.04 * Math.sin(an * 3 + bumps[2]) * 0);
    return [x * (0.9 + 0.1 * e), Math.max(-0.002, y + hgt * 0.1), ca * (wid / 2) * e];
  }, { closeU: true, flip: true });
};
type LoafKind = "bloomer" | "cob" | "stick";
const loaf = (k: Kit, kind: LoafKind, xf: Xf, seed: number, s = 1) => {
  const spec = kind === "bloomer" ? [1.2, 0.52, 0.42, 4, 0.9] : kind === "cob" ? [0.78, 0.74, 0.5, 2, 2.0] : [1.9, 0.3, 0.24, 6, 0.5];
  const [len, wid, hgt, n, tilt] = spec;
  k.add(loafGeo(len * s, wid * s, hgt * s, n, tilt, seed), crustMat(n, tilt, 50 + (kind === "cob" ? 1 : kind === "stick" ? 2 : 0)), xf);
};

/** wicker: woven weavers round upright stakes, honey-coloured willow, darker in the gaps */
const wickerMat = (repU: number, repV: number, color = "#b48a50") => once(`fdWicker ${repU} ${repV} ${color}`, () => {
  const S = 256, A = makeCanvas(S), Hc = makeCanvas(S), r = rng(91), base = new THREE.Color(color);
  const a = A.ctx, h = Hc.ctx, rows = 8, cols = 8, rh = S / rows, cw = S / cols;
  a.fillStyle = "#2a1c10"; a.fillRect(0, 0, S, S); h.fillStyle = grey(0.1); h.fillRect(0, 0, S, S);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const over = (i + j) % 2 === 0, x = i * cw, y = j * rh;
    const c = base.clone().multiplyScalar((over ? 1.0 : 0.82) * (0.9 + r() * 0.2));
    const gr = a.createLinearGradient(0, y, 0, y + rh);
    gr.addColorStop(0, `#${c.clone().multiplyScalar(0.7).getHexString()}`); gr.addColorStop(0.5, `#${c.getHexString()}`); gr.addColorStop(1, `#${c.clone().multiplyScalar(0.6).getHexString()}`);
    a.fillStyle = gr; a.beginPath(); a.ellipse(x + cw / 2, y + rh / 2, cw * 0.56, rh * 0.42, 0, 0, 7); a.fill();
    const hg = h.createLinearGradient(0, y, 0, y + rh);
    hg.addColorStop(0, grey(over ? 0.4 : 0.3)); hg.addColorStop(0.5, grey(over ? 0.95 : 0.7)); hg.addColorStop(1, grey(over ? 0.4 : 0.3));
    h.fillStyle = hg; h.beginPath(); h.ellipse(x + cw / 2, y + rh / 2, cw * 0.56, rh * 0.42, 0, 0, 7); h.fill();
    a.strokeStyle = `rgba(60,40,20,0.3)`; a.lineWidth = 0.8; a.beginPath(); a.moveTo(x + 4, y + rh / 2 + (r() - 0.5) * 3); a.lineTo(x + cw - 4, y + rh / 2 + (r() - 0.5) * 3); a.stroke();
  }
  const m = canvasMat(A.canvas, Hc.canvas, undefined, { strength: 2.6, rough: 0.8 });
  m.side = THREE.DoubleSide;
  for (const t of [m.map, m.normalMap]) t?.repeat.set(repU, repV);
  return m;
});
/** a rope-like wrapped rim or handle: a tube with diagonal wraps */
const wrapMat = (color: string) => once(`fdWrap ${color}`, () => {
  const S = 128, A = makeCanvas(S), Hc = makeCanvas(S), base = new THREE.Color(color);
  for (let i = -4; i < 8; i++) for (const [ctx, c0, c1] of [[A.ctx, `#${base.clone().multiplyScalar(0.6).getHexString()}`, `#${base.getHexString()}`], [Hc.ctx, grey(0.2), grey(0.9)]] as [CanvasRenderingContext2D, string, string][]) {
    const g = ctx.createLinearGradient(i * 16, 0, i * 16 + 16, 0); g.addColorStop(0, c0); g.addColorStop(0.5, c1); g.addColorStop(1, c0);
    ctx.fillStyle = g; ctx.save(); ctx.transform(1, 0, 0.6, 1, 0, 0); ctx.fillRect(i * 16, 0, 16, S); ctx.restore();
  }
  const m = canvasMat(A.canvas, Hc.canvas, undefined, { strength: 2, rough: 0.8 });
  for (const t of [m.map, m.normalMap]) t?.repeat.set(1, 24);
  return m;
});
/** an oval wicker basket (rx, rz half-sizes at the rim, h tall) with a wrapped rim, standing on y = 0 */
const basket = (k: Kit, rx: number, rz: number, h: number, handle: boolean, color = "#b48a50") => {
  const per = Math.PI * (rx + rz), W = wickerMat(Math.round(per / 0.45), Math.max(1, Math.round(h / 0.4)), color), R = wrapMat(color);
  const rad = (v: number) => 0.84 + 0.16 * v;
  k.add(surface(48, 6, (u, v) => { const an = u * Math.PI * 2; return [Math.cos(an) * rx * rad(v), h * v, Math.sin(an) * rz * rad(v)]; }, { closeU: true, flip: true }), W);
  const base = new THREE.CircleGeometry(1, 32); base.rotateX(-Math.PI / 2); base.scale(rx * 0.84, 1, rz * 0.84);
  k.add(base, W, { pos: [0, 0.03, 0] });
  const ring: V3[] = []; for (let i = 0; i <= 48; i++) { const an = (i / 48) * Math.PI * 2; ring.push([Math.cos(an) * rx, h, Math.sin(an) * rz]); }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring.map((q) => new THREE.Vector3(...q)), true), 96, 0.05, 8, true), R);
  if (handle) {
    const hp: V3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16, an = Math.PI * t; hp.push([-Math.cos(an) * rx, h + Math.sin(an) * rz * 1.45, 0]); }
    k.tube(hp, 0.06, R, undefined, 40, 8);
  }
};
/** a checked cloth draped over the loaves at the back of a basket and hanging over its rim */
const twoSided = (m: THREE.Material) => once(`fd2s ${m.uuid}`, () => { const c = m.clone(); c.side = THREE.DoubleSide; return c; });
const drapeCloth = (k: Kit, rx: number, rz: number, top: number, mat: THREE.Material, r: () => number) => {
  const ph = [r() * 6, r() * 6];
  k.add(surface(30, 24, (u, v) => {
    const x = (u - 0.5) * rx * 2.5, z = -rz * 1.25 + v * rz * 1.65;
    const q = Math.hypot(x / rx, z / rz);
    let y = top + 0.12 * Math.cos(Math.min(1, q) * Math.PI * 0.5) + 0.03 * Math.sin(x * 5 + ph[0]) * Math.sin(z * 4 + ph[1]);
    if (q > 0.98) y = top - (q - 0.98) * 2.2 * Math.max(rx, rz) + 0.04 * Math.sin(Math.atan2(z, x) * 9 + ph[0]);
    const onto = q > 1.02 ? 1.02 / q : 1; // outside the rim the cloth hangs straight down from it
    return [x * onto, y, z * onto];
  }, { flip: true }), twoSided(mat));
};

export type BreadBasketParams = { /** loaves in it (default 4) */ loaves?: number; /** the cloth's colour (default red check) */ cloth?: string; /** snow 0 .. 1 */ snow?: number; size?: number };
/** a wicker basket with a handle, crusty loaves in it under a checked cloth. Anchors: handle (top of the handle), top */
export const breadBasketModel = (p: BreadBasketParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 13 + 4), sz = p.size ?? 1, rx = 1.05, rz = 0.72, h = 0.62;
  basket(k, rx, rz, h, true);
  const n = Math.max(1, Math.min(6, p.loaves ?? 4));
  const spots: [LoafKind, number, number, number, number][] = [["bloomer", -0.15, 0.25, 8, 0.06], ["cob", 0.42, -0.2, 0, 0.12], ["bloomer", -0.25, -0.28, -14, 0.14], ["stick", 0.05, 0.05, 32, 0.34], ["cob", -0.55, 0.1, 0, 0.2], ["stick", 0.2, -0.1, -28, 0.4]];
  for (let i = 0; i < n; i++) { const [kind, x, z, yaw, y] = spots[i]; loaf(k, kind, { pos: [x, h - 0.28 + y, z], rot: [(r() - 0.5) * 10, yaw, (r() - 0.5) * 12] }, seed + i * 7, kind === "stick" ? 0.85 : 0.82); }
  drapeCloth(k, rx * 0.95, rz * 0.95, h + 0.12, cloth(p.cloth ?? "#efe6d6", { pattern: "check", accent: "#b0282a", scale: 0.9 }), r);
  const sn = clamp01(p.snow ?? 0);
  if (sn > 0) { pillow(k, r, -0.2, h + 0.3, -0.35, 1.2, 0.6, 0.06 * sn, 2); }
  const g = k.build("breadBasket"); g.scale.setScalar(sz);
  return { object: g, anchors: { handle: [0, (h + rz * 1.45) * sz, 0], top: [0, (h + 0.3) * sz, 0] } };
};
models.add("breadBasket", (p, seed) => breadBasketModel(p as BreadBasketParams, seed));

/** a straight round bar from a to b */
const rod = (k: Kit, a: V3, b: V3, r: number, mat: THREE.Material, seg = 10) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  k.add(g, mat, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
};
/** a sign-writer's plate: cream ground, a fine lined border, the word in bold capitals */
const plateMat = (text: string, ground: string, ink: string) => once(`fdPlate ${text} ${ground} ${ink}`, () => {
  const W = 512, Hh = 256, { canvas, ctx } = makeCanvas(W, Hh);
  ctx.fillStyle = ground; ctx.fillRect(0, 0, W, Hh);
  ctx.strokeStyle = ink; ctx.lineWidth = 5; ctx.strokeRect(14, 14, W - 28, Hh - 28); ctx.lineWidth = 2; ctx.strokeRect(24, 24, W - 48, Hh - 48);
  drawHand(ctx, text, [44, 44, W - 88, Hh - 88], () => 0.5, { ink, weight: 0.2, slant: 0 });
  const n = noiseCanvas({ size: 256, seed: 8, dark: "#000000", light: "#ffffff", baseCells: 5, octaves: 4, contrast: 1 });
  ctx.globalCompositeOperation = "overlay"; ctx.globalAlpha = 0.12; ctx.drawImage(n, 0, 0, W, Hh); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  return new THREE.MeshStandardMaterial({ map: canvasTex(canvas, true), roughness: 0.5 });
});
/** a spoked wheel in the xy plane at (x, R): tyre, rim, hub, spokes laced to both hub flanges */
const wheel = (k: Kit, x: number, R: number, M: { tyre: THREE.Material; rim: THREE.Material; spoke: THREE.Material }, spokes = 28) => {
  const y = R;
  k.add(new THREE.TorusGeometry(R - 0.07, 0.07, 10, 64), M.tyre, { pos: [x, y, 0] });
  k.add(new THREE.TorusGeometry(R - 0.155, 0.028, 6, 64), M.rim, { pos: [x, y, 0], scale: [1, 1, 1.6] });
  k.cyl(0.06, 0.06, 0.22, M.rim, { pos: [x, y, 0], rot: [90, 0, 0] }, 12);
  for (const z of [-0.08, 0.08]) k.cyl(0.1, 0.1, 0.02, M.rim, { pos: [x, y, z], rot: [90, 0, 0] }, 14);
  for (let i = 0; i < spokes; i++) {
    const a0 = (i / spokes) * Math.PI * 2, z = i % 2 ? 0.08 : -0.08, a1 = a0 + (i % 4 < 2 ? 0.5 : -0.5);
    rod(k, [x + Math.cos(a1) * 0.09, y + Math.sin(a1) * 0.09, z], [x + Math.cos(a0) * (R - 0.17), y + Math.sin(a0) * (R - 0.17), 0], 0.009, M.spoke, 4);
  }
};
/** a mudguard: a wide flat band following the wheel from angle a0 to a1 (radians, 0 = +x, counter-clockwise) */
const mudguard = (k: Kit, x: number, y: number, R: number, a0: number, a1: number, mat: THREE.Material) => {
  k.add(surface(32, 4, (u, v) => {
    const an = a0 + (a1 - a0) * u, w = (v - 0.5) * 0.3, drop = 0.03 * Math.cos((v - 0.5) * Math.PI) ;
    const rr = R + 0.06 + drop;
    return [x + Math.cos(an) * rr, y + Math.sin(an) * rr, w];
  }), mat);
  k.add(surface(32, 4, (u, v) => {
    const an = a0 + (a1 - a0) * u, w = (v - 0.5) * 0.3, drop = 0.03 * Math.cos((v - 0.5) * Math.PI);
    const rr = R + 0.05 + drop;
    return [x + Math.cos(an) * rr, y + Math.sin(an) * rr, w];
  }, { flip: true }), mat);
};
/** a box-shaped wicker basket, w (x) by d (z) by h, its bottom at y = 0 */
const boxBasket = (k: Kit, w: number, d: number, h: number, color = "#a87c44") => {
  const per = 2 * (w + d), W = wickerMat(Math.round(per / 0.42), Math.max(1, Math.round(h / 0.36)), color), R = wrapMat(color);
  const se = (an: number, a: number, b: number) => { const c = Math.cos(an), s = Math.sin(an), p = 0.28; return [Math.sign(c) * Math.pow(Math.abs(c), p) * a, Math.sign(s) * Math.pow(Math.abs(s), p) * b]; };
  k.add(surface(64, 5, (u, v) => { const [x, z] = se(u * Math.PI * 2, w / 2 * (0.94 + 0.06 * v), d / 2 * (0.94 + 0.06 * v)); return [x, h * v, z]; }, { closeU: true, flip: true }), W);
  k.box([w * 0.94, 0.05, d * 0.94], W, { pos: [0, 0.03, 0] });
  const ring: THREE.Vector3[] = []; for (let i = 0; i < 64; i++) { const [x, z] = se((i / 64) * Math.PI * 2, w / 2, d / 2); ring.push(new THREE.Vector3(x, h, z)); }
  k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 128, 0.055, 8, true), R);
};

export type BreadBikeParams = {
  /** frame colour (default bottle green) */ color?: string; /** the word on the plate in the frame (default "BAKER"; "" none) */ sign?: string;
  /** loaves in the basket (default 7) */ loaves?: number; /** snow 0 .. 1 on the saddle, the cloth, the guards and the frame */ snow?: number;
  /** a lit lamp on the front of the basket (default false) */ lamp?: boolean;
};
/** an old baker's delivery bicycle (a "butcher's bike"): big back wheel, small front wheel under a big wicker basket of
 *  loaves under a checked cloth, a sign plate in the frame, white-tipped mudguard, leather sprung saddle, stand down.
 *  Front toward +x, wheels in the xy plane, standing on y = 0. 6.4 studs long, 4.0 tall to the bars.
 *  Anchors: gripL / gripR (handlebar grips; L = -z), saddle (top), pedalL / pedalR, basket (top centre), lamp */
export const breadBikeModel = (p: BreadBikeParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed * 17 + 9);
  const frame = paint(p.color ?? "#1f4030", 0.35), chrome = metal("#cfd2d8", 0.25, 1), black = paint("#18181a", 0.6);
  const tyre = paint("#1c1c1e", 0.85), leather = paint("#4a2c1a", 0.5), white = paint("#ecebe6", 0.45);
  const Rr = 1.18, Rf = 0.88, XR = -2.05, XF = 2.4;
  const BB: V3 = [-0.45, 0.95, 0], SC: V3 = [-0.86, 3.12, 0], HT: V3 = [1.72, 3.18, 0], HB: V3 = [1.9, 2.42, 0];
  wheel(k, XR, Rr, { tyre, rim: chrome, spoke: chrome });
  wheel(k, XF, Rf, { tyre, rim: chrome, spoke: chrome }, 24);
  // the frame tubes
  const T = 0.07;
  rod(k, SC, HT, T, frame); rod(k, HB, BB, T * 1.1, frame); rod(k, BB, [SC[0] - 0.04, SC[1] + 0.2, 0], T, frame); rod(k, HT, HB, T * 1.25, frame);
  for (const z of [-0.13, 0.13]) { rod(k, [BB[0], BB[1], z * 0.5], [XR, Rr, z], 0.045, frame); rod(k, [SC[0], SC[1] - 0.05, z * 0.4], [XR, Rr, z], 0.04, frame); }
  k.cyl(0.11, 0.11, 0.3, frame, { pos: BB, rot: [90, 0, 0] }, 14);
  // the fork: a crown under the head tube, two blades curving forward to the small wheel's hub
  k.box([0.18, 0.1, 0.38], frame, { pos: [HB[0] + 0.03, HB[1] - 0.06, 0] }, 0.03);
  for (const z of [-0.16, 0.16]) k.tube([[HB[0] + 0.03, HB[1] - 0.08, z], [HB[0] + 0.15, 1.7, z], [XF - 0.05, Rf + 0.25, z], [XF, Rf, z]], 0.04, frame, undefined, 16, 8);
  // seat post, a sprung leather saddle
  rod(k, [SC[0] - 0.04, SC[1] + 0.2, 0], [SC[0] - 0.08, SC[1] + 0.48, 0], 0.035, chrome);
  const sy = SC[1] + 0.62, sx = SC[0] - 0.12;
  k.add(surface(20, 8, (u, v) => { const an = u * Math.PI * 2, x = (v - 0.5) * 0.95, w = lerp(0.36, 0.1, Math.pow(v, 0.7)); return [sx + x, sy + 0.06 * Math.max(0, Math.sin(an)) * (1 - 0.3 * v) - 0.02 * Math.cos(Math.PI * (v - 0.5)), Math.cos(an) * w]; }, { closeU: true, flip: true }), leather);
  for (const z of [-0.18, 0.18]) k.add(new THREE.TorusGeometry(0.045, 0.012, 5, 10), chrome, { pos: [sx - 0.3, sy - 0.08, z], rot: [90, 0, 0], scale: [1, 1, 2.4] });
  rod(k, [sx - 0.36, sy - 0.04, -0.18], [sx + 0.38, sy - 0.03, 0], 0.012, chrome, 5); rod(k, [sx - 0.36, sy - 0.04, 0.18], [sx + 0.38, sy - 0.03, 0], 0.012, chrome, 5);
  // stem and North Road bars sweeping back to the grips, a bell on the left
  rod(k, HT, [HT[0] - 0.03, HT[1] + 0.5, 0], 0.035, chrome);
  const by = HT[1] + 0.5, bx = HT[0] - 0.03;
  for (const s of [-1, 1]) k.tube([[bx, by, 0], [bx + 0.05, by + 0.02, s * 0.4], [bx - 0.12, by + 0.06, s * 0.72], [bx - 0.42, by + 0.05, s * 0.86], [bx - 0.62, by + 0.02, s * 0.86]], 0.03, chrome, undefined, 20, 6);
  for (const s of [-1, 1]) rod(k, [bx - 0.4, by + 0.05, s * 0.86], [bx - 0.7, by + 0.02, s * 0.86], 0.05, black, 10);
  k.lathe([[0, 0], [0.09, 0], [0.1, 0.03], [0.07, 0.08], [0, 0.09]], chrome, { pos: [bx - 0.15, by + 0.08, -0.62] }, 14);
  // the front carrier fixed to the head tube, struts down to the fork ends, the basket on it
  const cy = 2.32, cx0 = 1.78, cx1 = 3.62, cw = 1.5;
  for (const z of [-cw / 2, cw / 2]) { rod(k, [cx0, cy, z], [cx1, cy, z], 0.03, black, 6); rod(k, [cx1 - 0.1, cy, z], [XF + 0.02, Rf + 0.05, z * 0.22], 0.025, black, 6); }
  for (const x of [cx0, (cx0 + cx1) / 2, cx1]) rod(k, [x, cy, -cw / 2], [x, cy, cw / 2], 0.03, black, 6);
  rod(k, [HT[0] + 0.02, HT[1] - 0.35, 0], [cx0 + 0.1, cy, 0], 0.04, black, 6);
  const bw = cx1 - cx0 + 0.1, bd = 1.62, bh = 0.95, bxc = (cx0 + cx1) / 2;
  const bk = new Kit(); boxBasket(bk, bw, bd, bh);
  const n = Math.max(0, Math.min(9, p.loaves ?? 7));
  const spots: [LoafKind, number, number, number, number, number][] = [
    ["bloomer", -0.35, -0.38, 12, 0.5, 0], ["bloomer", 0.4, 0.36, -10, 0.52, 0], ["stick", 0.1, 0.02, 64, 0.72, -22], ["cob", 0.5, -0.35, 0, 0.58, 0],
    ["bloomer", -0.42, 0.3, -6, 0.62, 6], ["stick", -0.1, -0.2, 112, 0.76, -18], ["cob", 0.0, 0.12, 0, 0.7, 0], ["stick", -0.5, 0.0, 80, 0.8, 26], ["bloomer", 0.25, -0.05, 30, 0.84, 8]];
  for (let i = 0; i < n; i++) { const [kind, x, z, yaw, y, tilt] = spots[i]; loaf(bk, kind, { pos: [x, y + 0.16, z], rot: [0, yaw, tilt] }, seed + i * 11, kind === "stick" ? 0.9 : 0.85); }
  // the cloth tucked over the back half of the load
  const cm = cloth("#efe6d6", { pattern: "check", accent: "#b0282a", scale: 0.9 }), ph = r() * 6;
  bk.add(surface(26, 18, (u, v) => {
    const x = -bw / 2 - 0.12 + u * (bw * 0.62), z = (v - 0.5) * (bd + 0.3), inside = Math.abs(z) < bd / 2 && x > -bw / 2;
    let y = bh + 0.32 + 0.12 * Math.sin(u * 3.1) + 0.04 * Math.sin(z * 6 + ph) * Math.sin(x * 5);
    if (!inside) { const out = Math.max(Math.abs(z) - bd / 2, -bw / 2 - x, 0); y = bh + 0.05 - out * 2.4; }
    const xc = Math.max(x, -bw / 2 - 0.04), zc = Math.sign(z) * Math.min(Math.abs(z), bd / 2 + 0.04);
    return [xc, y, zc];
  }, { flip: true }), twoSided(cm));
  const bg = bk.build("basket"); bg.position.set(bxc, cy + 0.04, 0); k.keep(bg);
  // the plate in the frame, both sides
  const text = p.sign ?? "BAKER";
  if (text) {
    const pm = plateMat(text, "#e8dcbc", p.color ?? "#1f4030");
    const pw = 1.72, phh = 0.82, pcx = 0.33, pcy = 2.55;
    k.box([pw + 0.06, phh + 0.06, 0.04], frame, { pos: [pcx, pcy, 0] }, 0.01);
    for (const s of [-1, 1]) k.add(new THREE.PlaneGeometry(pw, phh), pm, { pos: [pcx, pcy, s * 0.022], rot: [0, s > 0 ? 0 : 180, 0] });
    for (const [x, y] of [[-0.5, 2.95], [1.15, 2.95], [1.15, 2.15]]) rod(k, [x, y, 0], [x + (x < 0 ? -0.08 : 0.1), y + (y > 2.5 ? 0.16 : -0.12), 0], 0.02, frame, 5);
  }
  // mudguards (the back one with a white tip, as in the blackout), chainring, cranks, pedals, the chain under a guard
  mudguard(k, XR, Rr, Rr, -0.35, Math.PI + 0.1, frame);
  mudguard(k, XR, Rr, Rr, Math.PI - 0.35, Math.PI + 0.1, white);
  mudguard(k, XF, Rf, Rf, 0.15, Math.PI * 0.75, frame);
  k.add(new THREE.TorusGeometry(0.36, 0.025, 6, 32), chrome, { pos: [BB[0], BB[1], 0.18] });
  for (let i = 0; i < 5; i++) { const an = (i / 5) * Math.PI * 2; rod(k, [BB[0], BB[1], 0.18], [BB[0] + Math.cos(an) * 0.34, BB[1] + Math.sin(an) * 0.34, 0.18], 0.025, chrome, 5); }
  const crank = 0.9;
  for (const s of [-1, 1]) {
    const an = crank + (s > 0 ? 0 : Math.PI), px = BB[0] + Math.cos(an) * 0.48, py = BB[1] + Math.sin(an) * 0.48;
    rod(k, [BB[0], BB[1], s * 0.22], [px, py, s * 0.26], 0.035, chrome, 6);
    k.box([0.26, 0.06, 0.32], black, { pos: [px, py, s * 0.44] }, 0.015);
  }
  const guard = shapeOf([[BB[0] + 0.44, BB[1] + 0.06], [BB[0] + 0.3, BB[1] + 0.44], [XR + 0.32, Rr + 0.24], [XR + 0.16, Rr + 0.14], [XR + 0.3, Rr + 0.04], [BB[0] - 0.05, BB[1] + 0.24]]);
  k.extrude(guard, 0.03, frame, { pos: [0, 0, 0.24] }, 0.01, 4);
  // the stand: a U of bar from the back hub to the ground
  for (const z of [-0.2, 0.2]) rod(k, [XR, Rr, z], [XR - 0.25, 0.02, z * 1.7], 0.03, black, 6);
  rod(k, [XR - 0.25, 0.03, -0.34], [XR - 0.25, 0.03, 0.34], 0.03, black, 6);
  // a lamp on the front of the basket
  const lampPos: V3 = [cx1 + 0.18, cy + 0.55, 0];
  k.cyl(0.13, 0.15, 0.3, black, { pos: lampPos, rot: [0, 0, 90] }, 14);
  k.cyl(0.12, 0.12, 0.02, p.lamp ? glow("#ffe2a8", 2.2) : glass("#cfd6e0", 0.6), { pos: [lampPos[0] + 0.16, lampPos[1], 0], rot: [0, 0, 90] }, 14);
  if (p.lamp) { const L = new THREE.SpotLight("#ffd9a0", 14, 16, 0.5, 0.6, 1.6); L.position.set(lampPos[0] + 0.2, lampPos[1], 0); L.target.position.set(lampPos[0] + 6, 0, 0); k.keep(L); k.keep(L.target); }
  const sn = clamp01(p.snow ?? 0);
  if (sn > 0) {
    pillow(k, r, bxc - 0.3, cy + bh + 0.5, 0, 0.9, 1.3, 0.12 * sn, 2);
    pillow(k, r, sx, sy + 0.05, 0, 0.7, 0.36, 0.06 * sn, 1);
    pillow(k, r, (SC[0] + HT[0]) / 2, (SC[1] + HT[1]) / 2 + 0.06, 0, 2.0, 0.12, 0.035 * sn, 0);
    pillow(k, r, XR, Rr * 2 + 0.12, 0, 0.9, 0.26, 0.05 * sn, 0);
  }
  return { object: k.build("breadBike"), anchors: {
    gripL: [bx - 0.55, by + 0.03, -0.86], gripR: [bx - 0.55, by + 0.03, 0.86], saddle: [sx, sy + 0.1, 0],
    pedalL: [BB[0] + Math.cos(crank + Math.PI) * 0.48, BB[1] + Math.sin(crank + Math.PI) * 0.48, -0.44], pedalR: [BB[0] + Math.cos(crank) * 0.48, BB[1] + Math.sin(crank) * 0.48, 0.44],
    basket: [bxc, cy + bh + 0.4, 0], lamp: [lampPos[0] + 0.18, lampPos[1], 0] } };
};
models.add("breadBike", (p, seed) => breadBikeModel(p as BreadBikeParams, seed));
