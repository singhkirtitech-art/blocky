// "Dragons Hatch On Birthdays": the two oil paintings in the town hall, their heavy carved gilt frames, the town hall's
// furnishings (tall windows, mayors' portraits, the mayor's desk and lectern, benches, flags, the town crest,
// chandeliers) and the town's notices ("NO SWAPS" on a post or a wall board, the "RULE 1: NO SWAPS" plaque).
//
// The paintings are painted in code on a 3072 x 2048 canvas (12 x 8 studs: 256 px a stud, enough for a slow push-in):
// first a base picture drawn with shapes and soft gradients, then a painterly pass of thousands of brush strokes that
// take their colour from it (big strokes in the open sky and water, small ones along edges and details, each along
// the flow of the picture), with bristle marks and impasto in a height map (a normal map catches the light). The old
// one gets a yellowed varnish, grime toward the edges and craquelure; the new one is bright and freshly varnished.
// The canvases are painted once per page and cached.
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import { makeCanvas } from "../tex/textures";
import { Kit, roundRect, type V3 } from "./kit";
import { cloth, glow, metal, paint, wood } from "./mats";
import { surface, sweep } from "./props";
import { models, type Built } from "./registry";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const col = (c: string) => new THREE.Color(c);
/** css colour from a hex and a brightness factor / alpha */
const css = (hex: string, k = 1, a = 1) => { const c = new THREE.Color(hex); return `rgba(${Math.round(clamp01(c.r * k) * 255)},${Math.round(clamp01(c.g * k) * 255)},${Math.round(clamp01(c.b * k) * 255)},${a})`; };
const mixHex = (a: string, b: string, t: number) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

// THREE.Color(hex) converts to linear; canvas work wants the sRGB bytes: read them straight from the hex
const srgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (hex: string, a = 1, k = 1) => { const [r, g, b] = srgb(hex); return `rgba(${Math.round(Math.min(255, r * k))},${Math.round(Math.min(255, g * k))},${Math.round(Math.min(255, b * k))},${a})`; };
const mixS = (a: string, b: string, t: number) => { const x = srgb(a), y = srgb(b); return "#" + x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, "0")).join(""); };
void css; void col; void mixHex;

// ================================================================ drawing helpers for the base pictures
const softDisc = (ctx: Ctx, x: number, y: number, r: number, hex: string, a: number, inner = 0) => {
  const g = ctx.createRadialGradient(x, y, r * inner, x, y, r);
  g.addColorStop(0, rgba(hex, a)); g.addColorStop(1, rgba(hex, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
};
/** a soft cloud mass: many overlapping soft discs along a wavy band */
const cloudBand = (ctx: Ctx, r: () => number, x0: number, x1: number, y: number, thick: number, hex: string, a: number, n = 40) => {
  for (let i = 0; i < n; i++) {
    const t = r(), x = lerp(x0, x1, t), yy = y + Math.sin(t * 9 + r() * 2) * thick * 0.3 + (r() - 0.5) * thick * 0.6, rr = thick * (0.4 + r() * 0.8);
    softDisc(ctx, x, yy, rr, hex, a * (0.5 + r() * 0.5), 0.2);
  }
};
/** low-frequency colour mottling under the brushwork, so the strokes pick up variety */
const mottle = (ctx: Ctx, r: () => number, x0: number, y0: number, x1: number, y1: number, tints: string[], n: number) => {
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
  for (let i = 0; i < n; i++) softDisc(ctx, lerp(x0, x1, r()), lerp(y0, y1, r()), 50 + r() * 180, tints[Math.floor(r() * tints.length)], 0.08 + r() * 0.06, 0.2);
  ctx.restore();
};
type Pose = "stand" | "wave" | "sit" | "hold";
/** a little blocky townsperson (the painting's people: square heads, coats), feet at (x, y), h tall */
const figure = (ctx: Ctx, x: number, y: number, h: number, coat: string, face: string, pose: Pose = "stand", hair = "#2a2018") => {
  const u = h / 5;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = coat;
  if (pose === "sit") {
    ctx.fillRect(-u * 0.9, -u * 3.2, u * 1.8, u * 2.0);                      // body
    ctx.fillStyle = rgba(coat, 1, 0.7); ctx.fillRect(-u * 0.9, -u * 1.3, u * 2.2, u * 0.75); // thighs, forward
    ctx.fillRect(u * 0.9, -u * 1.3, u * 0.55, u * 1.3);                    // shins
  } else {
    ctx.fillRect(-u * 0.95, -u * 4.0, u * 1.9, u * 2.0);                    // body
    ctx.fillStyle = rgba(coat, 1, 0.65); ctx.fillRect(-u * 0.9, -u * 2.0, u * 0.85, u * 2.0); ctx.fillRect(u * 0.05, -u * 2.0, u * 0.85, u * 2.0); // legs
  }
  ctx.fillStyle = coat; ctx.strokeStyle = coat; ctx.lineWidth = u * 0.8; ctx.lineCap = "round";
  const top = pose === "sit" ? -u * 3.2 : -u * 4.0;
  ctx.beginPath();
  if (pose === "wave") { ctx.moveTo(-u * 1.1, top + u * 0.3); ctx.lineTo(-u * 1.9, top - u * 1.3); ctx.moveTo(u * 1.1, top + u * 0.3); ctx.lineTo(u * 1.4, top + u * 1.9); }
  else if (pose === "hold") { ctx.moveTo(-u * 1.1, top + u * 0.3); ctx.lineTo(-u * 0.2, top + u * 1.2); ctx.moveTo(u * 1.1, top + u * 0.3); ctx.lineTo(u * 0.3, top + u * 1.3); }
  else { ctx.moveTo(-u * 1.15, top + u * 0.3); ctx.lineTo(-u * 1.25, top + u * 1.9); ctx.moveTo(u * 1.15, top + u * 0.3); ctx.lineTo(u * 1.25, top + u * 1.9); }
  ctx.stroke();
  ctx.fillStyle = face; ctx.fillRect(-u * 0.6, top - u * 1.25, u * 1.2, u * 1.2);   // the square head
  ctx.fillStyle = hair; ctx.fillRect(-u * 0.65, top - u * 1.35, u * 1.3, u * 0.38);
  ctx.restore();
};

// ================================================================ the painter: a painterly pass over a base picture
type Flow = (x: number, y: number) => number;
type Pass = { /** where (default: everywhere) */ rect?: [number, number, number, number]; count: number; w: [number, number]; len: [number, number]; alpha: number; minDetail?: number; maxDetail?: number; jitter?: number; /** colour change that stops a stroke (sum of rgb bytes) */ tol?: number };
/**
 * Brush strokes over `base`: each samples the base's colour at its middle, is sized by the local detail (large in
 * calm areas, small along edges) and laid along the flow, or along an edge where there is one. Each stroke also goes
 * into the height map (`hctx`, at `hk` of the colour's scale): a raised body with a few bristle grooves.
 */
const paintOver = (ctx: Ctx, hctx: Ctx, hk: number, base: Uint8ClampedArray, W: number, H: number, flow: Flow, seed: number, passes: Pass[]) => {
  const r = rng(seed), DS = 8, dw = Math.ceil(W / DS), dh = Math.ceil(H / DS), lum = new Float32Array(dw * dh), det = new Float32Array(dw * dh), ang = new Float32Array(dw * dh);
  for (let j = 0; j < dh; j++) for (let i = 0; i < dw; i++) {
    const k = (Math.min(H - 1, j * DS + 4) * W + Math.min(W - 1, i * DS + 4)) * 4;
    lum[j * dw + i] = (base[k] * 0.3 + base[k + 1] * 0.59 + base[k + 2] * 0.11) / 255;
  }
  for (let j = 1; j < dh - 1; j++) for (let i = 1; i < dw - 1; i++) {
    const gx = lum[j * dw + i + 1] - lum[j * dw + i - 1], gy = lum[(j + 1) * dw + i] - lum[(j - 1) * dw + i];
    det[j * dw + i] = Math.min(1, Math.hypot(gx, gy) * 4.5); ang[j * dw + i] = Math.atan2(gy, gx) + Math.PI / 2;
  }
  const detail = (x: number, y: number) => { const i = Math.min(dw - 1, Math.max(0, Math.round(x / DS))), j = Math.min(dh - 1, Math.max(0, Math.round(y / DS))); return det[j * dw + i]; };
  for (const p of passes) {
    for (let n = 0; n < p.count; n++) {
      const x = p.rect ? lerp(p.rect[0], p.rect[2], r()) : r() * W, y = p.rect ? lerp(p.rect[1], p.rect[3], r()) : r() * H, d = detail(x, y);
      if (d < (p.minDetail ?? 0) || d > (p.maxDetail ?? 2)) continue;
      const k = (Math.min(H - 1, Math.floor(y)) * W + Math.min(W - 1, Math.floor(x))) * 4;
      const jit = 1 + (r() - 0.5) * (p.jitter ?? 0.12);
      const w = lerp(p.w[1], p.w[0], Math.sqrt(d)) * (0.75 + r() * 0.5), len = lerp(p.len[1], p.len[0], Math.sqrt(d)) * (0.7 + r() * 0.6);
      const i = Math.min(dw - 1, Math.round(x / DS)), j = Math.min(dh - 1, Math.round(y / DS));
      const a = (d > 0.25 ? ang[j * dw + i] : flow(x, y)) + (r() - 0.5) * 0.35, ca = Math.cos(a), sa = Math.sin(a);
      // edge-stopping: each half of the stroke runs until the picture's colour changes (moons stay round, roofs crisp)
      const reach = (dir: number, ux = ca, uy = sa, max = len / 2) => {
        let l = 0;
        for (; l < max; l += 2) {
          const px = Math.round(x + ux * dir * (l + 2)), py = Math.round(y + uy * dir * (l + 2));
          if (px < 0 || py < 0 || px >= W || py >= H) break;
          const q = (py * W + px) * 4;
          if (Math.abs(base[q] - base[k]) + Math.abs(base[q + 1] - base[k + 1]) + Math.abs(base[q + 2] - base[k + 2]) > (p.tol ?? 40)) break;
        }
        return l;
      };
      const lb = reach(-1), lf = reach(1), ws = Math.min(w, 2 + 2 * Math.min(reach(1, -sa, ca, w / 2), reach(-1, -sa, ca, w / 2)));
      if (lb + lf < 2) continue;
      const bend = d > 0.2 ? 0 : (r() - 0.5) * (lb + lf) * 0.18;
      const x0 = x - ca * lb, y0 = y - sa * lb, x1 = x + ca * lf, y1 = y + sa * lf, cx = (x0 + x1) / 2 - sa * bend, cy = (y0 + y1) / 2 + ca * bend;
      ctx.strokeStyle = `rgba(${Math.min(255, base[k] * jit) | 0},${Math.min(255, base[k + 1] * jit) | 0},${Math.min(255, base[k + 2] * (jit * 0.5 + 0.5)) | 0},${p.alpha})`;
      ctx.lineWidth = ws; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
      // the height: a raised body, then bristle grooves along it
      const hv = 128 + r() * 70;
      hctx.strokeStyle = `rgba(${hv | 0},${hv | 0},${hv | 0},0.4)`; hctx.lineWidth = ws * hk; hctx.lineCap = "round";
      hctx.beginPath(); hctx.moveTo(x0 * hk, y0 * hk); hctx.quadraticCurveTo(cx * hk, cy * hk, x1 * hk, y1 * hk); hctx.stroke();
      const nb = Math.max(2, Math.min(5, Math.round(ws * hk / 2.5)));
      for (let b = 0; b < nb; b++) {
        const off = ((b + 0.5) / nb - 0.5) * ws * 0.8, ox = -sa * off, oy = ca * off, g = hv - 25 - r() * 25;
        hctx.strokeStyle = `rgba(${g | 0},${g | 0},${g | 0},0.45)`; hctx.lineWidth = Math.max(0.6, ws * hk * 0.12);
        hctx.beginPath(); hctx.moveTo((x0 + ox) * hk, (y0 + oy) * hk); hctx.quadraticCurveTo((cx + ox) * hk, (cy + oy) * hk, (x1 + ox) * hk, (y1 + oy) * hk); hctx.stroke();
      }
    }
  }
};
/** the craquelure of old paint: an irregular net of fine cracks (into the colour, darker, and the height, grooves) */
const craquelure = (ctx: Ctx, hctx: Ctx, hk: number, W: number, H: number, seed: number, cell = 26, alpha = 0.07) => {
  const r = rng(seed), nx = Math.ceil(W / cell) + 1, ny = Math.ceil(H / cell) + 1, pts: [number, number][] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([(i + (r() - 0.5) * 0.8) * cell, (j + (r() - 0.5) * 0.8) * cell]);
  const crack = (a: [number, number], b: [number, number]) => {
    const n = 4, pts2: [number, number][] = [a];
    for (let k = 1; k < n; k++) { const t = k / n; pts2.push([lerp(a[0], b[0], t) + (r() - 0.5) * cell * 0.25, lerp(a[1], b[1], t) + (r() - 0.5) * cell * 0.25]); }
    pts2.push(b);
    for (const [c, s, w, al] of [[ctx, 1, 0.75, alpha], [hctx, hk, 0.7, 0.13]] as [Ctx, number, number, number][]) {
      c.strokeStyle = c === ctx ? `rgba(28,18,10,${al})` : `rgba(10,10,10,${al})`; c.lineWidth = w; c.beginPath();
      pts2.forEach(([x, y], k) => (k ? c.lineTo(x * s, y * s) : c.moveTo(x * s, y * s))); c.stroke();
    }
  };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = pts[j * nx + i];
    if (i < nx - 1 && r() < 0.92) crack(p, pts[j * nx + i + 1]);
    if (j < ny - 1 && r() < 0.92) crack(p, pts[(j + 1) * nx + i]);
    if (i < nx - 1 && j < ny - 1 && r() < 0.18) crack(p, pts[(j + 1) * nx + i + 1]);
  }
};
/** a tangent-space normal map from a grey height canvas */
const normalFrom = (h: HTMLCanvasElement, strength: number) => {
  const w = h.width, hh = h.height, src = h.getContext("2d")!.getImageData(0, 0, w, hh).data, { canvas, ctx } = makeCanvas(w, hh), out = ctx.createImageData(w, hh);
  const at = (x: number, y: number) => src[(Math.min(hh - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4] / 255;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) * strength;
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) * strength;
    const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * w + x) * 4;
    out.data[i] = (-dx * inv * 0.5 + 0.5) * 255; out.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255; out.data[i + 2] = (inv * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return canvas;
};

// ================================================================ the Great Flood, 100 years ago
const PW = 3072, PH = 2048;
type Moon = { x: number; y: number; r: number; who: boolean };
type Person = [number, number, number, string, string, Pose, string];
/** the waterline across the painting: the whole lower half is flood */
const WL = 1010;
const floodBase = (ctx: Ctx, seed: number) => {
  const r = rng(seed), W = PW, H = PH, crowd: Person[] = [], lights: [number, number, number, number, number][] = [];
  // ---- the night sky: deep blue, lighter toward the horizon, storm clouds with moonlit edges
  let g = ctx.createLinearGradient(0, 0, 0, WL);
  g.addColorStop(0, "#1d2a4a"); g.addColorStop(0.6, "#2f4a78"); g.addColorStop(1, "#4d6c98");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, WL + 10);
  mottle(ctx, r, 0, 0, W, WL, ["#2a3e6a", "#18233e", "#3a5888", "#24365e", "#4a6090"], 240);
  for (let k = 0; k < 6; k++) cloudBand(ctx, r, -200, W + 200, 90 + k * 140, 120 + r() * 80, k % 2 ? "#141e38" : "#3a5282", 0.42, 30);
  for (let i = 0; i < 60; i++) { const a = r() * TAU, rad = 250 + r() * 650; softDisc(ctx, 1300 + Math.cos(a) * rad * 1.5, 470 + Math.sin(a) * rad * 0.5, 60 + r() * 110, r() < 0.5 ? "#5a74a0" : "#16203a", 0.28, 0.2); }
  softDisc(ctx, 1300, 470, 700, "#6a84b0", 0.35, 0.1);                      // the moonlit heart of the sky
  // ---- the moons: 34 of mixed sizes in the upper half (painted over the brushwork later; here they set the edges)
  const moons: Moon[] = [];
  for (let tries = 0; moons.length < 34 && tries < 2000; tries++) {
    const rad = 14 + Math.pow(r(), 2.3) * 80, x = 90 + r() * (W - 180), y = 70 + Math.pow(r(), 0.85) * (WL - 210);
    if (moons.some((m) => Math.hypot(m.x - x, m.y - y) < (m.r + rad) * 1.25)) continue;
    moons.push({ x, y, r: rad, who: false });
  }
  moons.filter((m) => m.y > 560 && m.r > 30).sort((a, b) => b.r - a.r).slice(0, 4).forEach((m) => (m.who = true));
  // ---- the hill on the right rising out of the water, the old chapel on top, people already safe up there
  ctx.fillStyle = "#1c3030"; ctx.beginPath(); ctx.moveTo(2380, WL + 6);
  ctx.bezierCurveTo(2560, 900, 2700, 760, 2880, 740); ctx.bezierCurveTo(2960, 732, 3030, 736, 3100, 740); ctx.lineTo(3100, WL + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#2c4640"; ctx.beginPath(); ctx.moveTo(2500, 960); ctx.bezierCurveTo(2620, 860, 2740, 780, 2880, 760); ctx.lineTo(2930, 790); ctx.bezierCurveTo(2760, 830, 2640, 920, 2560, 1000); ctx.fill();
  ctx.fillStyle = "#3a4250"; ctx.fillRect(2840, 664, 110, 82); ctx.fillStyle = "#26283a"; ctx.beginPath(); ctx.moveTo(2830, 668); ctx.lineTo(2895, 618); ctx.lineTo(2960, 668); ctx.fill();
  ctx.fillStyle = "#3a4250"; ctx.fillRect(2935, 582, 34, 160); ctx.fillStyle = "#26283a"; ctx.beginPath(); ctx.moveTo(2930, 584); ctx.lineTo(2952, 540); ctx.lineTo(2974, 584); ctx.fill();
  ctx.fillStyle = "#e8b060"; ctx.fillRect(2868, 694, 10, 18); ctx.fillRect(2906, 694, 10, 18); softDisc(ctx, 2892, 704, 50, "#e8a050", 0.3);
  for (let i = 0; i < 16; i++) figure(ctx, 2640 + i * 24 + r() * 10, 800 + Math.abs(i - 8) * 4 + r() * 8, 18 + r() * 4, ["#5a3a32", "#6a5a3a", "#3a4a5a"][i % 3], "#b09a80", r() < 0.4 ? "wave" : "stand");
  // ---- the flood: blue-green, lighter toward the far line, darker in front
  g = ctx.createLinearGradient(0, WL, 0, H); g.addColorStop(0, "#4a7c84"); g.addColorStop(0.18, "#2d5a64"); g.addColorStop(1, "#163a44");
  ctx.fillStyle = g; ctx.fillRect(0, WL, W, H - WL);
  mottle(ctx, r, 0, WL, W, H, ["#3a6a72", "#1e4450", "#4a7a7a", "#2a5058"], 160);
  // the moons' reflections: wobbly pale streaks straight below them
  for (const m of moons) {
    if (m.x > 2380 && m.y > 640) continue;
    const n = 26;
    for (let k = 0; k < n; k++) {
      const t = k / n, y = WL + 12 + Math.pow(t, 1.25) * (H - WL - 60), wv = m.r * (0.6 + r() * 0.9) * (1 + t * 0.8), x = m.x + Math.sin(k * 1.7 + m.x) * m.r * 0.35 * (0.4 + t);
      ctx.strokeStyle = rgba("#e8e4c8", (0.42 - t * 0.32) * Math.min(1, m.r / 35)); ctx.lineWidth = 3 + t * 7;
      ctx.beginPath(); ctx.moveTo(x - wv / 2, y); ctx.quadraticCurveTo(x, y + (r() - 0.5) * 8, x + wv / 2, y + (r() - 0.5) * 4); ctx.stroke();
    }
  }
  // ---- the drowned town: three rows of rooftops poking out of the water, top windows just above it
  const coats = ["#9a4a32", "#4a6a8a", "#8a7a4a", "#b08a58", "#5a5a6a", "#b85a3a", "#d8c8a0"];
  const row = (wl0: number, s0: number, x0: number, x1: number, tone: number, people: number) => {
    let x = x0;
    while (x < x1) {
      const s = s0 * (0.85 + r() * 0.3), wl = wl0 + (r() - 0.5) * 50 * s0;
      const w = (150 + r() * 120) * s, wallUp = (48 + r() * 40) * s, roofH = (90 + r() * 110) * s, top = wl - wallUp, kind = Math.floor(r() * 4);
      const wall = ["#a08460", "#8a5a42", "#7a7a72", "#a89a78", "#8e6a50", "#9a8a8a"][Math.floor(r() * 6)], roof = ["#4a3a3a", "#3a4050", "#5a3a30", "#4a4a5a"][Math.floor(r() * 4)];
      // the reflection, wobbling below
      ctx.fillStyle = rgba(roof, 0.14, tone * 0.8);
      for (let k = 0; k < 7; k++) { const yy = wl + 8 + k * roofH * 0.1; ctx.fillRect(x + w * 0.1 + Math.sin(k * 1.3 + x) * 8 * s, yy, w * (0.8 - k * 0.08), 3 * s); }
      ctx.fillStyle = rgba(wall, 1, tone); ctx.fillRect(x, top, w, wallUp + 2);
      ctx.fillStyle = rgba(roof, 1, tone); ctx.beginPath();
      let ridge = top - roofH;
      if (kind === 0) { ctx.moveTo(x - 6 * s, top); ctx.lineTo(x + w / 2, ridge); ctx.lineTo(x + w + 6 * s, top); }
      else if (kind === 1) { const st = 4; ctx.moveTo(x, top); for (let k = 0; k < st; k++) { const yy = top - (roofH * (k + 1)) / (st + 0.4), xx = x + (w / 2) * (k / st); ctx.lineTo(xx, yy); ctx.lineTo(x + (w / 2) * ((k + 1) / st), yy); } for (let k = st - 1; k >= 0; k--) { const yy = top - (roofH * (k + 1)) / (st + 0.4); ctx.lineTo(x + w - (w / 2) * ((k + 1) / st), yy); ctx.lineTo(x + w - (w / 2) * (k / st), yy); } ctx.lineTo(x + w, top); ctx.fillStyle = rgba(wall, 1, tone * 0.92); ridge = top - roofH * 0.9; }
      else if (kind === 2) { ctx.moveTo(x - 8 * s, top); ctx.lineTo(x + w * 0.18, top - roofH * 0.7); ctx.lineTo(x + w * 0.82, top - roofH * 0.7); ctx.lineTo(x + w + 8 * s, top); ridge = top - roofH * 0.7; }
      else { ctx.moveTo(x, top); ctx.bezierCurveTo(x, top - roofH * 0.5, x + w * 0.25, top - roofH * 0.45, x + w * 0.3, top - roofH * 0.8); ctx.lineTo(x + w * 0.5, ridge); ctx.lineTo(x + w * 0.7, top - roofH * 0.8); ctx.bezierCurveTo(x + w * 0.75, top - roofH * 0.45, x + w, top - roofH * 0.5, x + w, top); ctx.fillStyle = rgba(wall, 1, tone * 0.96); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba("#c8d4e0", 0.4); ctx.lineWidth = 3 * s; ctx.stroke();                  // moonlight on the roof edges
      if (r() < 0.8) { const cx = x + w * (0.15 + r() * 0.6); ctx.fillStyle = rgba("#4a3a36", 1, tone); ctx.fillRect(cx, ridge + roofH * 0.2 - 46 * s, 24 * s, 60 * s); ctx.fillStyle = rgba("#6a5a52", 1, tone); ctx.fillRect(cx - 3 * s, ridge + roofH * 0.2 - 50 * s, 30 * s, 8 * s); } // chimney
      // the top-floor windows, just above the water; some lit by a lamp still burning
      const nw = Math.max(1, Math.round(w / (66 * s)));
      for (let k = 0; k < nw; k++) {
        const wx = x + ((k + 0.5) * w) / nw - 12 * s, wy = top + 10 * s, wh = Math.min(36 * s, wallUp - 16 * s), lit = r() < 0.3;
        ctx.fillStyle = lit ? "#f0b860" : rgba("#18242c", 1); ctx.fillRect(wx, wy, 24 * s, wh);
        ctx.fillStyle = rgba("#2a2a2a", 0.8); ctx.fillRect(wx + 11 * s, wy, 2 * s, wh);
        if (lit) { softDisc(ctx, wx + 12 * s, wy + wh / 2, 60 * s, "#f0a050", 0.3); lights.push([wx, wy, 24 * s, wh, wl]); }
      }
      if (r() < people) {
        const n = 1 + Math.floor(r() * 4), along = kind === 2 ? [x + w * 0.25, x + w * 0.75] : [x + w * 0.3, x + w * 0.7];
        for (let k = 0; k < n; k++) {
          const fx = lerp(along[0], along[1], n === 1 ? 0.5 : k / (n - 1)), onRidge = kind === 2 ? ridge : ridge + (Math.abs(fx - (x + w / 2)) / (w / 2)) * roofH * 0.95;
          const who: Person = [fx, onRidge + 4 * s, (46 + r() * 14) * s, coats[Math.floor(r() * coats.length)], mixS("#e0c0a0", "#c0a088", r()), r() < 0.5 ? "wave" : r() < 0.5 ? "hold" : "stand", ["#2a1a10", "#6a4a2a", "#9a9080"][Math.floor(r() * 3)]];
          figure(ctx, ...who); crowd.push(who);
        }
      }
      // the water lapping round the walls
      ctx.strokeStyle = rgba("#a8c8c8", 0.5); ctx.lineWidth = 3 * s; ctx.beginPath(); ctx.moveTo(x - 10 * s, wl + 2); ctx.lineTo(x + w + 10 * s, wl + 2); ctx.stroke();
      x += w + (6 + r() * 40) * s0;
    }
  };
  row(WL + 18, 0.45, -40, 2440, 0.74, 0.25);
  row(WL + 90, 0.6, -90, 2420, 0.82, 0.35);
  // the church spire poking up out of the middle row
  const sx = 1660, sw = 92, sb = WL + 190;
  ctx.fillStyle = "#8a8a8e"; ctx.fillRect(sx - sw / 2, sb - 230, sw, 232);
  ctx.fillStyle = "#1a2430"; ctx.beginPath(); ctx.moveTo(sx - 18, sb - 120); ctx.lineTo(sx - 18, sb - 175); ctx.arc(sx, sb - 175, 18, Math.PI, 0); ctx.lineTo(sx + 18, sb - 120); ctx.fill();
  ctx.fillStyle = "#e8dcc0"; ctx.beginPath(); ctx.arc(sx, sb - 205, 15, 0, TAU); ctx.fill(); ctx.strokeStyle = "#2a2a2a"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(sx, sb - 205); ctx.lineTo(sx, sb - 216); ctx.moveTo(sx, sb - 205); ctx.lineTo(sx + 8, sb - 203); ctx.stroke();
  ctx.fillStyle = "#3a4050"; ctx.beginPath(); ctx.moveTo(sx - sw / 2 - 8, sb - 228); ctx.lineTo(sx, sb - 520); ctx.lineTo(sx + sw / 2 + 8, sb - 228); ctx.fill();
  ctx.strokeStyle = rgba("#c8d4e0", 0.5); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(sx - sw / 2 - 8, sb - 228); ctx.lineTo(sx, sb - 520); ctx.stroke();
  ctx.strokeStyle = "#c8a050"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(sx, sb - 520); ctx.lineTo(sx, sb - 570); ctx.moveTo(sx - 14, sb - 552); ctx.lineTo(sx + 14, sb - 552); ctx.stroke();
  ctx.fillStyle = rgba("#3a4050", 0.25); for (let k = 0; k < 12; k++) ctx.fillRect(sx - sw / 2 + Math.sin(k * 1.9) * 6, sb + 6 + k * 18, sw, 8);
  row(WL + 230, 0.85, -60, 2400, 0.92, 0.55);
  row(WL + 560, 1.3, -120, 2640, 1.0, 0.85);
  // swells and currents over everything in the water
  for (let i = 0; i < 1100; i++) {
    const y = WL + 8 + Math.pow(r(), 0.85) * (H - WL), x = r() * W, d = (y - WL) / (H - WL), l = 30 + d * 260 * (0.5 + r()), th = 2 + d * 8;
    ctx.strokeStyle = r() < 0.55 ? rgba("#6a9a9a", 0.18 + r() * 0.18) : rgba("#0e2a32", 0.28); ctx.lineWidth = th;
    ctx.beginPath(); ctx.moveTo(x - l / 2, y); ctx.quadraticCurveTo(x, y - th * 1.5 * (r() - 0.3), x + l / 2, y + (r() - 0.5) * 6); ctx.stroke();
  }
  // the lit windows' reflections: warm wobbly streaks
  for (const [wx, , ww, , wl] of lights) for (let k = 0, s = ww / 24, x = wx + ww / 2; k < 9; k++) { ctx.strokeStyle = rgba("#f0a860", 0.4 - k * 0.04); ctx.lineWidth = 4 * s; const y = wl + 10 + k * 16 * s, xx = x + Math.sin(k * 2.1 + x) * 8 * s; ctx.beginPath(); ctx.moveTo(xx - 14 * s, y); ctx.lineTo(xx + 14 * s, y); ctx.stroke(); }
  // flotsam: barrels, a crate, planks, a cart wheel
  const barrel = (x: number, y: number, s: number, a: number) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = "#6a4a2a"; ctx.beginPath(); ctx.ellipse(0, 0, 46 * s, 28 * s, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = "#2a1e14"; ctx.lineWidth = 5 * s; for (const k of [-0.5, 0.5]) { ctx.beginPath(); ctx.moveTo(k * 46 * s, -26 * s); ctx.lineTo(k * 46 * s, 26 * s); ctx.stroke(); } ctx.fillStyle = "#9a7a50"; ctx.beginPath(); ctx.ellipse(-10 * s, -8 * s, 26 * s, 8 * s, 0, 0, TAU); ctx.fill(); ctx.restore(); };
  barrel(560, 1800, 1.1, 0.3); barrel(1980, 1700, 0.8, -0.4); barrel(2700, 1900, 1.3, 0.1);
  ctx.save(); ctx.translate(1300, 1860); ctx.rotate(-0.2); ctx.fillStyle = "#7a5a3a"; ctx.fillRect(-60, -40, 120, 70); ctx.strokeStyle = "#3a2a1a"; ctx.lineWidth = 6; ctx.strokeRect(-60, -40, 120, 70); ctx.beginPath(); ctx.moveTo(-60, -40); ctx.lineTo(60, 30); ctx.stroke(); ctx.restore();
  for (const [x, y, l, a] of [[880, 1680, 240, 0.08], [2240, 1820, 300, -0.12], [300, 1950, 200, 0.2]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = "#6e5a3e"; ctx.fillRect(-l / 2, -9, l, 18); ctx.restore(); }
  // rain, slanting lightly through everything
  ctx.lineCap = "round";
  for (let i = 0; i < 900; i++) { const x = r() * (W + 400) - 200, y = r() * H, l = 40 + r() * 90; ctx.strokeStyle = rgba("#b8c8d8", 0.04 + r() * 0.05); ctx.lineWidth = 1 + r() * 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - l * 0.25, y + l); ctx.stroke(); }
  return { moons, people: crowd, lights };
};
/** the moons painted over the brushwork, like bubbles that glow: a soft halo, a cream-white disc built from dabs along
 *  concentric arcs, a highlight crescent, a faint rainbow edge, and in a few of the lower ones the shapes of people */
const paintMoons = (ctx: Ctx, moons: Moon[], seed: number) => {
  const r = rng(seed);
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (const m of moons) { softDisc(ctx, m.x, m.y, m.r * 2.9, "#4a5a78", 0.45, 0.3); softDisc(ctx, m.x, m.y, m.r * 1.6, "#6a6a62", 0.35, 0.5); }
  ctx.restore();
  ctx.lineCap = "round";
  for (const m of moons) {
    const g = ctx.createRadialGradient(m.x - m.r * 0.2, m.y - m.r * 0.25, m.r * 0.05, m.x, m.y, m.r * 1.02);
    g.addColorStop(0, "#f2f0e4"); g.addColorStop(0.7, "#f8f6ec"); g.addColorStop(0.93, "#fffdf6"); g.addColorStop(1, "rgba(255,253,246,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 1.02, 0, TAU); ctx.fill();
    const n = Math.round(8 + m.r * 0.6);
    for (let i = 0; i < n; i++) {
      const rr = m.r * (0.12 + 0.78 * Math.sqrt(r())), a0 = r() * TAU, da = Math.min(1.6, (8 + r() * 18) / rr);
      const lit = clamp01(0.5 + 0.3 * (Math.cos(a0) + Math.sin(a0)) * (rr / m.r)) * 0.7 + r() * 0.3;
      ctx.strokeStyle = rgba(mixS("#fffcf0", "#d8d2bc", lit), 0.4); ctx.lineWidth = Math.max(2, m.r * (0.07 + r() * 0.09));
      ctx.beginPath(); ctx.arc(m.x, m.y, rr, a0, a0 + da); ctx.stroke();
    }
    if (m.who) { // the faintest hint: two or three people standing on the bottom of it
      const k = 2 + Math.floor(r() * 2), u = m.r * 0.12;
      for (let i = 0; i < k; i++) {
        const x = m.x + (i - (k - 1) / 2) * u * 2.6, y = m.y + m.r * 0.74;
        ctx.fillStyle = rgba("#5a6478", 0.5); ctx.fillRect(x - u * 0.8, y - u * 3.4, u * 1.6, u * 3.4); ctx.fillRect(x - u * 0.6, y - u * 4.7, u * 1.2, u * 1.15);
      }
    }
    ctx.lineWidth = Math.max(1.5, m.r * 0.06);                                       // the rainbow edge
    for (const [c, a0] of [["#e0a0c8", 0.2], ["#a0d8c0", 1.4], ["#f0d890", 2.6], ["#a0b8f0", 3.9], ["#d0a0e8", 5.1]] as [string, number][]) { ctx.strokeStyle = rgba(c, 0.38); ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 0.91, a0, a0 + 1.0); ctx.stroke(); }
    ctx.strokeStyle = rgba("#ffffff", 0.75); ctx.lineWidth = Math.max(2, m.r * 0.11);    // the highlight crescent, upper left
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 0.7, 3.55, 4.55); ctx.stroke();
    softDisc(ctx, m.x - m.r * 0.38, m.y - m.r * 0.42, m.r * 0.16, "#ffffff", 0.8);
  }
};
/** the flow of the flood painting's strokes: swirls in the sky round the moons, level in the water */
const floodFlow: Flow = (x, y) => {
  if (y > WL) return Math.sin(x * 0.004 + y * 0.01) * 0.1;
  const dx = x - 1300, dy = (y - 470) * 2.2;
  return Math.atan2(dy, dx) + Math.PI / 2 + Math.sin(x * 0.003) * 0.3;
};

// ================================================================ the new painting: Pip, the night on the hill
/** where Pip stands on the canvas (feet) and his size */
const PIP = [1536, 1300, 1.25] as const;
const pipBase = (ctx: Ctx, seed: number) => {
  const r = rng(seed), W = PW, H = PH;
  let g = ctx.createLinearGradient(0, 0, 0, 1300);
  g.addColorStop(0, "#142250"); g.addColorStop(0.55, "#264284"); g.addColorStop(1, "#4a80aa");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 1400);
  for (let i = 0; i < 220; i++) { ctx.fillStyle = rgba("#eef2ff", 0.3 + r() * 0.6); const s = 1.5 + r() * 3; ctx.fillRect(r() * W, r() * 900, s, s); }
  for (let k = 0; k < 5; k++) cloudBand(ctx, r, -200, W + 200, 200 + k * 180, 120 + r() * 60, k % 2 ? "#2a4680" : "#13204c", 0.4, 26);
  // the light pouring down from the great bubble over Pip
  mottle(ctx, r, 0, 0, W, 1150, ["#2a4a96", "#101c50", "#4a3a88", "#3a6aa0"], 200);
  ctx.save(); ctx.filter = "blur(36px)";
  g = ctx.createLinearGradient(1536, 600, 1536, 1300);
  g.addColorStop(0, "rgba(255,240,200,0.3)"); g.addColorStop(1, "rgba(255,230,170,0.12)");
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(1430, 620); ctx.lineTo(1642, 620); ctx.lineTo(1820, 1300); ctx.lineTo(1252, 1300); ctx.closePath(); ctx.fill();
  ctx.restore();
  // ---- the glowing bubbles (fresh rainbow rims)
  const bubbles: [number, number, number][] = [];
  const bubble = (x: number, y: number, rad: number, k = 1) => {
    bubbles.push([x, y, rad * Math.sqrt(k)]);
    softDisc(ctx, x, y, rad * 2.4, "#fff2d0", 0.22 * k);
    softDisc(ctx, x, y, rad, "#cfe4ff", 0.16);
    const hues = ["#ff9ad0", "#ffe08a", "#9af0c0", "#8ac8ff", "#c8a0ff"];
    ctx.lineWidth = Math.max(2, rad * 0.09);
    hues.forEach((h, i) => { ctx.strokeStyle = rgba(h, 0.75); ctx.beginPath(); ctx.arc(x, y, rad * 0.95, i * 1.26 + rad, i * 1.26 + rad + 1.3); ctx.stroke(); });
    ctx.strokeStyle = rgba("#fffaf0", 0.85); ctx.lineWidth = Math.max(1.5, rad * 0.035); ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba("#ffffff", 0.9); ctx.lineWidth = Math.max(2, rad * 0.08); ctx.beginPath(); ctx.arc(x, y, rad * 0.7, 3.6, 4.4); ctx.stroke();
    softDisc(ctx, x - rad * 0.42, y - rad * 0.45, rad * 0.22, "#ffffff", 0.9);
  };
  for (let i = 0; i < 58; i++) {
    const x = r() * W, y = 60 + Math.pow(r(), 1.3) * 980, rad = 14 + Math.pow(r(), 2) * 80;
    if (Math.hypot(x - 1536, y - 560) < 260) continue;
    bubble(x, y, rad);
  }
  bubble(1536, 540, 150, 1.6); // the great bubble right over him
  // ---- the flooded town far below on the left, roofs in silver water
  g = ctx.createLinearGradient(0, 1150, 0, 1500); g.addColorStop(0, "#5a7aa0"); g.addColorStop(1, "#2a3e62");
  ctx.fillStyle = g; ctx.fillRect(0, 1150, 1300, 400);
  for (let i = 0; i < 26; i++) { const x = i * 52 + r() * 20, y = 1240 + r() * 120, w = 40 + r() * 30; ctx.fillStyle = r() < 0.5 ? "#4a2e36" : "#3a3048"; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w / 2, y - 26 - r() * 18); ctx.lineTo(x + w, y); ctx.fill(); ctx.fillStyle = "#6a5a62"; ctx.fillRect(x + 4, y, w - 8, 10); }
  for (let i = 0; i < 140; i++) { const x = r() * 1300, y = 1170 + r() * 360; ctx.strokeStyle = rgba("#dce8ff", 0.25 + r() * 0.3); ctx.lineWidth = 2 + r() * 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 20 + r() * 40, y); ctx.stroke(); }
  // ---- the green hill, lit by the bubbles
  g = ctx.createLinearGradient(0, 1000, 0, H); g.addColorStop(0, "#5a9a52"); g.addColorStop(0.4, "#3a7a3e"); g.addColorStop(1, "#1e4a28");
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 1600); ctx.bezierCurveTo(500, 1420, 900, 1180, 1500, 1150); ctx.bezierCurveTo(2100, 1120, 2600, 1000, 3100, 980); ctx.lineTo(3100, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  mottle(ctx, r, 0, 1150, W, H, ["#6aa85a", "#2a5a30", "#8ab060", "#1e4a2a"], 160);
  softDisc(ctx, 1536, 1290, 560, "#f0f4b0", 0.38, 0.1);                 // the pool of light where Pip stands
  // the chapel on top, far right
  ctx.fillStyle = "#8a8a9a"; ctx.fillRect(2780, 900, 150, 100); ctx.fillStyle = "#4a3a4a"; ctx.beginPath(); ctx.moveTo(2770, 904); ctx.lineTo(2855, 840); ctx.lineTo(2940, 904); ctx.fill();
  ctx.fillStyle = "#8a8a9a"; ctx.fillRect(2925, 810, 46, 190); ctx.fillStyle = "#4a3a4a"; ctx.beginPath(); ctx.moveTo(2918, 812); ctx.lineTo(2948, 760); ctx.lineTo(2978, 812); ctx.fill();
  ctx.fillStyle = "#ffd27a"; ctx.fillRect(2812, 940, 16, 26); ctx.fillRect(2880, 940, 16, 26);
  // ---- the giant red dragon, lying along the hill on the right, bowing its head all the way down to Pip
  dragonBow(ctx);
  // ---- the town sitting on the hill round Pip, looking at him
  const coats = ["#d84a3a", "#e8c040", "#3a7ac8", "#3fbf8f", "#c86a8a", "#e8642a", "#8a5ab0", "#f2f2f2", "#2a6a8a"], skins = ["#eab892", "#f4d3b5", "#cc8e69", "#7c5c46", "#ffcc99"];
  const seat = (x: number, y: number, s: number, i: number) => figure(ctx, x, y, 80 * s, coats[i % coats.length], skins[(i * 7) % skins.length], "sit", ["#2a1a10", "#e8c46a", "#6a3a22", "#17120f", "#b8b4ae"][(i * 3) % 5]);
  let i = 0;
  for (const [row, n, y0, s] of [[0, 14, 1232, 0.95], [1, 11, 1420, 1.2], [2, 8, 1660, 1.5]] as const) {
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1), x = lerp(160 + row * 60, 1340 - row * 30, t);
      if (Math.abs(x - 1536) < 220) continue;
      seat(x, y0 - (x / 1536) * 80 * (1 - row * 0.3) + r() * 14, s, i++);
    }
  }
  // the mayor (dark coat, gold chain), Mrs. Pell (pink, white bun) with her cats, Grandpa, Hugo by his dragon
  figure(ctx, 1150, 1420, 104, "#1e2a4a", "#eab892", "sit", "#b8b4ae");
  ctx.strokeStyle = "#e0b040"; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(1150, 1352, 18, 0.2, Math.PI - 0.2); ctx.stroke();
  figure(ctx, 920, 1460, 100, "#c86a8a", "#ffcc99", "sit", "#ece8e2");
  for (const [cx, cy, cc] of [[980, 1452, "#e0a040"], [860, 1458, "#3a3a3a"], [1010, 1470, "#f0f0f0"]] as [number, number, string][]) {
    ctx.fillStyle = cc; ctx.beginPath(); ctx.ellipse(cx, cy - 12, 20, 13, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(cx + 16, cy - 26, 10, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 9, cy - 32); ctx.lineTo(cx + 12, cy - 42); ctx.lineTo(cx + 17, cy - 34); ctx.moveTo(cx + 17, cy - 34); ctx.lineTo(cx + 22, cy - 43); ctx.lineTo(cx + 25, cy - 31); ctx.fill();
  }
  figure(ctx, 1330, 1395, 100, "#5a6a3a", "#eab892", "sit", "#d8d4ce");
  figure(ctx, 2200, 1560, 120, "#e8642a", "#f4d3b5", "wave", "#a8461e");
  // foreground grass
  for (let k = 0; k < 900; k++) { const x = r() * W, y = 1700 + r() * 350; ctx.strokeStyle = rgba(r() < 0.5 ? "#3a7a3e" : "#24502c", 0.5); ctx.lineWidth = 3 + r() * 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 20, y - 20 - r() * 30); ctx.stroke(); }
  // ---- Pip, very small, right in the middle, in the light
  pipFigure(ctx, PIP[0], PIP[1], PIP[2]);
  return bubbles;
};
/** Hugo's giant red dragon (crimson, orange belly, dark swept horns), lying on the right, its head lowered to the
 *  ground just right of the middle, its eye closed in a bow, a curl of steam from its nostril */
const dragonBow = (ctx: Ctx) => {
  const horn = "#3a2420", bellyC = "#f0a040";
  const lin = (x0: number, y0: number, x1: number, y1: number, ...c: string[]) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); c.forEach((k, i) => g.addColorStop(i / (c.length - 1), k)); return g; };
  const rad = (x: number, y: number, r0: number, x1: number, y1: number, r1: number, ...c: string[]) => { const g = ctx.createRadialGradient(x, y, r0, x1, y1, r1); c.forEach((k, i) => g.addColorStop(i / (c.length - 1), k)); return g; };
  const rim = (path: Path2D, w: number, a = 0.5) => { ctx.save(); ctx.clip(path); ctx.strokeStyle = rgba("#ffb09a", a); ctx.lineWidth = w; ctx.translate(10, 12); ctx.stroke(path); ctx.restore(); }; // a warm rim along the lit (upper left) edges
  ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
  // tail curling round the front, bottom right, ending in a spade
  ctx.strokeStyle = lin(2350, 1500, 2800, 1950, "#c43630", "#9a1e22", "#5a0e10"); ctx.lineWidth = 110;
  ctx.beginPath(); ctx.moveTo(2760, 1480); ctx.bezierCurveTo(3000, 1600, 3020, 1860, 2740, 1910); ctx.bezierCurveTo(2540, 1940, 2420, 1890, 2330, 1830); ctx.stroke();
  ctx.lineWidth = 56; ctx.strokeStyle = "#7a1418"; ctx.beginPath(); ctx.moveTo(2330, 1830); ctx.lineTo(2260, 1800); ctx.stroke();
  ctx.fillStyle = "#5a0e10"; ctx.beginPath(); ctx.moveTo(2275, 1760); ctx.lineTo(2170, 1795); ctx.lineTo(2275, 1840); ctx.closePath(); ctx.fill();
  // the folded wing rising behind the back
  const wing = new Path2D(); wing.moveTo(2480, 960); wing.lineTo(2600, 600); wing.quadraticCurveTo(2650, 690, 2720, 670); wing.quadraticCurveTo(2780, 610, 2850, 640); wing.quadraticCurveTo(2890, 720, 2950, 735); wing.quadraticCurveTo(3010, 710, 3072, 740); wing.lineTo(3072, 980); wing.closePath();
  ctx.fillStyle = lin(2600, 620, 2950, 980, "#c83a3a", "#8a1a20", "#4a0c10"); ctx.fill(wing);
  ctx.strokeStyle = "#4a0c10"; ctx.lineWidth = 14; for (const [x, y] of [[2720, 670], [2850, 640], [2950, 735], [3072, 740]]) { ctx.beginPath(); ctx.moveTo(2520, 950); ctx.lineTo(x, y); ctx.stroke(); }
  ctx.lineWidth = 24; ctx.beginPath(); ctx.moveTo(2500, 960); ctx.lineTo(2600, 600); ctx.stroke();
  // the body: a great mass lying along the hill, running off the right edge
  const body = new Path2D(); body.moveTo(2240, 1250); body.bezierCurveTo(2260, 1000, 2550, 860, 2850, 900); body.bezierCurveTo(3000, 920, 3080, 960, 3100, 1000); body.lineTo(3100, 1560); body.bezierCurveTo(2900, 1640, 2500, 1620, 2300, 1480); body.closePath();
  ctx.fillStyle = rad(2450, 980, 40, 2650, 1250, 650, "#ec5848", "#b8282a", "#7a1618", "#4a0a0c"); ctx.fill(body);
  ctx.save(); ctx.clip(body);
  for (let j = 0; j < 24; j++) for (let i = 0; i < 30; i++) { const x = 2230 + i * 30 + (j % 2) * 15, y = 880 + j * 30; ctx.strokeStyle = rgba("#3a0608", 0.14 + j * 0.008); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 14, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
  ctx.fillStyle = lin(0, 1380, 0, 1600, "rgba(60,8,10,0)", "rgba(60,8,10,0.7)"); ctx.fillRect(2200, 1380, 1000, 260); // the shaded underside
  ctx.restore();
  rim(body, 16);
  // spikes along the back
  ctx.fillStyle = horn; for (let k = 0; k < 7; k++) { const t = k / 6, x = lerp(2330, 3040, t), y = 960 - Math.sin(t * Math.PI * 0.9) * 90 + t * 10; ctx.beginPath(); ctx.moveTo(x - 24, y + 18); ctx.lineTo(x + 6, y - 44); ctx.lineTo(x + 24, y + 18); ctx.fill(); }
  // the far foreleg, folded under
  ctx.strokeStyle = "#7a1618"; ctx.lineWidth = 70; ctx.beginPath(); ctx.moveTo(2420, 1420); ctx.quadraticCurveTo(2360, 1500, 2280, 1500); ctx.stroke();
  // the neck: from the shoulders, sweeping down to the ground in a long bow
  const neck = new Path2D(); neck.moveTo(2290, 1000); neck.bezierCurveTo(2180, 990, 2080, 1060, 2020, 1180); neck.lineTo(2040, 1330); neck.bezierCurveTo(2140, 1260, 2260, 1250, 2350, 1330); neck.closePath();
  ctx.fillStyle = lin(2100, 1020, 2250, 1320, "#e85242", "#b42628", "#701416"); ctx.fill(neck);
  const throat = new Path2D(); throat.moveTo(2050, 1320); throat.bezierCurveTo(2150, 1255, 2250, 1250, 2340, 1320); throat.lineTo(2330, 1345); throat.bezierCurveTo(2240, 1285, 2150, 1290, 2060, 1345); throat.closePath();
  ctx.fillStyle = lin(2050, 1280, 2300, 1340, "#ffc060", bellyC, "#c87a30"); ctx.fill(throat);
  rim(neck, 14);
  ctx.fillStyle = horn; for (let k = 0; k < 4; k++) { const t = k / 4, x = lerp(2250, 2060, t), y = lerp(1000, 1130, t) - Math.sin(t * Math.PI) * 25; ctx.beginPath(); ctx.moveTo(x - 18, y + 14); ctx.lineTo(x - 8, y - 30); ctx.lineTo(x + 18, y + 10); ctx.fill(); }
  // the head, chin on the grass, snout toward Pip: a long muzzle, a heavy brow, horns swept back
  const head = new Path2D();
  head.moveTo(2060, 1140); head.bezierCurveTo(1990, 1110, 1920, 1130, 1880, 1170);        // the crown down to the brow
  head.bezierCurveTo(1850, 1185, 1820, 1190, 1790, 1200); head.bezierCurveTo(1740, 1212, 1700, 1230, 1680, 1262); // the bridge of the nose
  head.bezierCurveTo(1668, 1282, 1672, 1302, 1690, 1312);                                   // the snout's tip
  head.bezierCurveTo(1760, 1330, 1900, 1338, 2000, 1336);                                    // the jaw along the ground
  head.bezierCurveTo(2060, 1334, 2090, 1300, 2090, 1250); head.bezierCurveTo(2090, 1200, 2085, 1160, 2060, 1140); head.closePath();
  ctx.fillStyle = rad(1860, 1190, 20, 1900, 1260, 240, "#f26454", "#c43030", "#8a1a1c", "#5a0e10"); ctx.fill(head);
  ctx.fillStyle = lin(1700, 1300, 2000, 1340, "#ffc868", bellyC, "#c87a30"); ctx.beginPath(); ctx.moveTo(1700, 1312); ctx.bezierCurveTo(1780, 1326, 1900, 1332, 2010, 1330); ctx.lineTo(2000, 1340); ctx.bezierCurveTo(1880, 1344, 1760, 1340, 1696, 1322); ctx.fill(); // the lower lip
  ctx.strokeStyle = "#5a0e10"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(1705, 1306); ctx.bezierCurveTo(1780, 1318, 1880, 1322, 1960, 1318); ctx.stroke();               // the mouth line, a small smile
  ctx.beginPath(); ctx.moveTo(1960, 1318); ctx.quadraticCurveTo(1975, 1312, 1980, 1300); ctx.stroke();
  rim(head, 12, 0.6);
  // the brow ridge over the eye, and the closed eye: a soft downward curve with lashes (a bow)
  ctx.strokeStyle = "#8a1a1c"; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(1860, 1180); ctx.quadraticCurveTo(1905, 1162, 1950, 1175); ctx.stroke();
  ctx.strokeStyle = "#2a0808"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(1872, 1208); ctx.quadraticCurveTo(1905, 1228, 1940, 1208); ctx.stroke();
  ctx.lineWidth = 4; for (const [x0, y0, x1, y1] of [[1880, 1215, 1872, 1228], [1898, 1220, 1894, 1235], [1916, 1220, 1918, 1235], [1932, 1214, 1940, 1227]]) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  // the horns: two long dark horns sweeping back over the neck, lit along their tops
  for (const [x, y, l, a] of [[1990, 1150, 260, -0.28], [2030, 1175, 210, -0.12]] as [number, number, number, number][]) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const hp = new Path2D(); hp.moveTo(0, -18); hp.quadraticCurveTo(l * 0.55, -40, l, -70); hp.quadraticCurveTo(l * 0.5, -12, 0, 22); hp.closePath();
    ctx.fillStyle = lin(0, -30, 0, 22, "#6a4a3a", horn, "#1a100c"); ctx.fill(hp);
    ctx.strokeStyle = rgba("#e8c0a0", 0.5); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(8, -18); ctx.quadraticCurveTo(l * 0.55, -38, l - 6, -66); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = horn; for (const [x, y] of [[2060, 1150], [2080, 1190]]) { ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x + 40, y - 6); ctx.lineTo(x, y + 12); ctx.fill(); } // frills behind the jaw
  // the nostril with an ember in it, a curl of warm breath toward Pip
  ctx.fillStyle = "#2a0808"; ctx.beginPath(); ctx.ellipse(1702, 1268, 11, 6, -0.5, 0, TAU); ctx.fill();
  softDisc(ctx, 1702, 1268, 28, "#ff9a40", 0.5);
  for (let k = 0; k < 6; k++) softDisc(ctx, 1680 - k * 12, 1250 - k * 34, 22 + k * 9, "#eef2f6", 0.24 - k * 0.03);
  // the near foreleg stretched out along the grass, claws by the chin
  ctx.strokeStyle = lin(2340, 1380, 2040, 1460, "#c43030", "#a82226", "#7a1618"); ctx.lineWidth = 78;
  ctx.beginPath(); ctx.moveTo(2400, 1400); ctx.bezierCurveTo(2300, 1460, 2190, 1460, 2090, 1440); ctx.stroke();
  ctx.strokeStyle = rgba("#ffb09a", 0.45); ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(2380, 1372); ctx.bezierCurveTo(2290, 1425, 2190, 1428, 2100, 1410); ctx.stroke();
  ctx.fillStyle = "#f4ead2"; for (let k = 0; k < 3; k++) { const y = 1414 + k * 22; ctx.beginPath(); ctx.moveTo(2062, y); ctx.quadraticCurveTo(2030, y + 4, 2022, y + 16); ctx.lineTo(2064, y + 16); ctx.fill(); }
  ctx.restore();
};
/** Pip: hamster-sized, round, lavender with a mint belly, stubby wings, cream nub horns, a curly tail, huge eyes, pink cheeks.
 *  Feet at (x, y); s = 1 is about 150 px tall on the canvas */
const pipFigure = (ctx: Ctx, x: number, y: number, s: number) => {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  softDisc(ctx, 0, -70, 200, "#fff4c8", 0.55, 0.15);                         // he glows in the light
  const lav = "#a996e6", lavD = "#7a68c0", mint = "#c8f0e4", cream = "#f4ead2";
  ctx.strokeStyle = lav; ctx.lineWidth = 16; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(40, -30); ctx.bezierCurveTo(90, -20, 100, -70, 70, -75); ctx.bezierCurveTo(50, -78, 55, -55, 70, -55); ctx.stroke(); // curly tail
  ctx.fillStyle = mint; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 30, -90); ctx.lineTo(sx * 78, -128); ctx.lineTo(sx * 72, -98); ctx.lineTo(sx * 86, -92); ctx.lineTo(sx * 40, -70); ctx.closePath(); ctx.fill(); ctx.strokeStyle = lavD; ctx.lineWidth = 4; ctx.stroke(); } // stubby wings
  const shade = (cx: number, cy: number, rr: number) => { const g = ctx.createRadialGradient(cx - rr * 0.35, cy - rr * 0.45, rr * 0.1, cx, cy, rr * 1.1); g.addColorStop(0, "#d4c8fa"); g.addColorStop(0.55, lav); g.addColorStop(1, lavD); return g; };
  ctx.fillStyle = shade(0, -55, 50); ctx.beginPath(); ctx.ellipse(0, -55, 46, 52, 0, 0, TAU); ctx.fill();                 // the round body
  ctx.fillStyle = mint; ctx.beginPath(); ctx.ellipse(0, -45, 28, 36, 0, 0, TAU); ctx.fill();                // belly
  ctx.fillStyle = lavD; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 22, -4, 14, 8, 0, 0, TAU); ctx.fill(); } // feet
  ctx.fillStyle = shade(0, -120, 42); ctx.beginPath(); ctx.ellipse(0, -120, 44, 38, 0, 0, TAU); ctx.fill();                // head
  ctx.fillStyle = cream; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 16, -150); ctx.lineTo(sx * 24, -176); ctx.lineTo(sx * 32, -146); ctx.fill(); } // nub horns
  ctx.fillStyle = "#1a1428"; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 17, -122, 11, 14, 0, 0, TAU); ctx.fill(); }  // huge eyes
  ctx.fillStyle = "#ffffff"; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * 17 - 4, -128, 4.5, 0, TAU); ctx.fill(); }
  ctx.fillStyle = rgba("#ff9ab8", 0.8); for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 32, -104, 8, 5, 0, 0, TAU); ctx.fill(); } // pink cheeks
  ctx.strokeStyle = "#3a2a4a"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, -104, 7, 0.3, Math.PI - 0.3); ctx.stroke();               // a small smile
  ctx.strokeStyle = rgba("#ffffff", 0.7); ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, -120, 40, 3.7, 4.6); ctx.stroke();            // rim of light
  // a tiny bubble rising from his nose
  ctx.strokeStyle = rgba("#ffffff", 0.85); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-40, -190, 14, 0, TAU); ctx.stroke(); softDisc(ctx, -44, -194, 5, "#ffffff", 0.9);
  ctx.restore();
};
const pipFace = (ctx: Ctx, x: number, y: number, s: number) => {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = "#1a1428"; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 17, -122, 11, 14, 0, 0, TAU); ctx.fill(); }
  ctx.fillStyle = "#ffffff"; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * 17 - 4, -128, 4.5, 0, TAU); ctx.fill(); }
  ctx.fillStyle = rgba("#ff9ab8", 0.7); for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 32, -104, 8, 5, 0, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = "#3a2a4a"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(0, -104, 7, 0.3, Math.PI - 0.3); ctx.stroke();
  ctx.restore();
};
const pipFlow: Flow = (x, y) => {
  if (y > 1150) return -0.1 + Math.sin(x * 0.003) * 0.2;
  const dx = x - 1536, dy = (y - 540) * 1.6;
  return Math.atan2(dy, dx) + Math.PI / 2;
};

// ================================================================ the finished canvases and the painting material
type PaintingKind = "flood" | "pip";
const surfaces = new Map<string, THREE.MeshPhysicalMaterial>();
let ENV: THREE.Texture | null = null;
/** a warm hall reflected in gilt and varnish: tall bright windows and lamps above, panelled walls round, a dark floor */
export const hallEnv = () => {
  if (ENV) return ENV;
  const { canvas, ctx } = makeCanvas(256, 128);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#f8ead0"); g.addColorStop(0.35, "#c8a878"); g.addColorStop(0.5, "#6a4a30"); g.addColorStop(0.62, "#3a2818"); g.addColorStop(1, "#1a120c");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 128);
  for (const x of [20, 84, 148, 212]) { ctx.fillStyle = "#fff6e4"; ctx.fillRect(x, 26, 22, 34); }
  for (const x of [52, 180]) { const r = ctx.createRadialGradient(x, 16, 1, x, 16, 18); r.addColorStop(0, "#ffffff"); r.addColorStop(1, "rgba(255,230,180,0)"); ctx.fillStyle = r; ctx.fillRect(x - 18, 0, 36, 36); }
  const t = new THREE.CanvasTexture(canvas); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return (ENV = t);
};
/** the painted canvas (colour, brush relief, varnish) for a painting; cached */
const paintingSurface = (kind: PaintingKind, seed: number) => {
  const key = `${kind} ${seed}`, hit = surfaces.get(key); if (hit) return hit;
  const { canvas, ctx } = makeCanvas(PW, PH), HK = 0.5, hc = makeCanvas(PW * HK, PH * HK);
  hc.ctx.fillStyle = "#808080"; hc.ctx.fillRect(0, 0, PW * HK, PH * HK);
  const flood = kind === "flood" ? floodBase(ctx, seed) : null, bubbles = flood ? [] : pipBase(ctx, seed);
  const base = ctx.getImageData(0, 0, PW, PH).data;
  const passes: Pass[] = kind === "flood"
    ? [{ count: 5200, w: [18, 46], len: [40, 130], alpha: 0.72, maxDetail: 0.3 },
       { count: 14000, w: [8, 22], len: [18, 60], alpha: 0.8, minDetail: 0.08 },
       { count: 16000, w: [3.5, 9], len: [7, 22], alpha: 0.85, minDetail: 0.3 }]
    : [{ count: 4800, w: [16, 40], len: [36, 110], alpha: 0.7, maxDetail: 0.3 },
       { count: 13000, w: [7, 20], len: [16, 52], alpha: 0.8, minDetail: 0.08 },
       { count: 17000, w: [3, 8], len: [6, 18], alpha: 0.88, minDetail: 0.3 }];
  paintOver(ctx, hc.ctx, HK, base, PW, PH, kind === "flood" ? floodFlow : pipFlow, seed + 7, passes);
  if (flood) {                                                   // the people on the roofs and the moons, painted last
    for (const who of flood.people) figure(ctx, ...who);
    paintMoons(ctx, flood.moons, seed + 5);
  } else {                                                       // the hero: fine brushwork over him, his face kept crisp
    const [px, py, ps] = PIP;
    paintOver(ctx, hc.ctx, HK, base, PW, PH, pipFlow, seed + 9, [{ rect: [px - 130 * ps, py - 240 * ps, px + 130 * ps, py + 10], count: 5000, w: [2, 4.5], len: [4, 12], alpha: 0.92, tol: 26 }]);
    pipFace(ctx, px, py, ps);
  }
  // varnish: old and amber on the flood, fresh and clear on Pip; grime gathers toward the frame
  ctx.globalCompositeOperation = "multiply";
  ctx.fillStyle = kind === "flood" ? "#f4e8cc" : "#fcf8ee"; ctx.fillRect(0, 0, PW, PH);
  const v = ctx.createRadialGradient(PW / 2, PH / 2, PH * 0.35, PW / 2, PH / 2, PW * 0.62);
  v.addColorStop(0, "rgba(255,255,255,1)"); v.addColorStop(1, kind === "flood" ? "rgba(196,178,146,1)" : "rgba(230,224,210,1)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, PW, PH);
  ctx.globalCompositeOperation = "source-over";
  if (kind === "flood") craquelure(ctx, hc.ctx, HK, PW, PH, seed + 11);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  // the glow map: the picture itself at a quarter (it holds its colours in a dim hall), the moons, lit windows,
  // bubbles and the light round Pip much brighter (luminous paint, it reads as light)
  const em = makeCanvas(PW / 2, PH / 2), ec = em.ctx;
  ec.drawImage(canvas, 0, 0, PW / 2, PH / 2); ec.globalCompositeOperation = "multiply"; ec.fillStyle = "rgb(52,52,52)"; ec.fillRect(0, 0, PW / 2, PH / 2);
  ec.globalCompositeOperation = "lighter"; ec.scale(0.5, 0.5);
  if (flood) {
    for (const m of flood.moons) { softDisc(ec, m.x, m.y, m.r * 2.2, "#8a8a80", 0.15, 0.4); softDisc(ec, m.x, m.y, m.r * 1.02, "#fffcf0", 0.35, 0.85); }
    for (const [wx, wy, ww, wh] of flood.lights) { ec.fillStyle = "rgba(255,190,110,0.8)"; ec.fillRect(wx, wy, ww, wh); softDisc(ec, wx + ww / 2, wy + wh / 2, ww * 2.2, "#ff9a50", 0.25); }
  } else {
    for (const [x, y, rr] of bubbles) { softDisc(ec, x, y, rr * 1.8, "#fff0d0", 0.25, 0.3); ec.strokeStyle = "rgba(255,250,235,0.5)"; ec.lineWidth = Math.max(2, rr * 0.08); ec.beginPath(); ec.arc(x, y, rr * 0.96, 0, TAU); ec.stroke(); }
    softDisc(ec, PIP[0], PIP[1] - 90, 300, "#fff0c0", 0.3, 0.2);
  }
  const emissiveMap = new THREE.CanvasTexture(em.canvas); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(normalFrom(hc.canvas, kind === "flood" ? 0.9 : 0.8)); normalMap.anisotropy = 8;
  const m = new THREE.MeshPhysicalMaterial({
    map, normalMap, normalScale: new THREE.Vector2(0.55, 0.55), emissiveMap, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.45, roughness: kind === "flood" ? 0.5 : 0.38, metalness: 0,
    clearcoat: kind === "flood" ? 0.45 : 0.8, clearcoatRoughness: kind === "flood" ? 0.32 : 0.16, envMap: hallEnv(), envMapIntensity: 0.25,
  });
  surfaces.set(key, m);
  return m;
};

// ================================================================ the heavy carved gilt frame
/** a moulding profile, from the sight edge outward: [out, up toward the viewer] in studs (at frame = 1), with the
 *  carved band each point belongs to: 0 plain, 1 pearls, 2 leaf-and-tongue (the hollow), 3 overlapping acanthus (the
 *  big torus), 4 reeded frieze, 5 twisted ribbon (the outer edge) */
const PROFILE: [number, number, number][] = [
  [-0.03, 0.04, 0], [0.0, 0.1, 0], [0.035, 0.12, 0],
  [0.045, 0.145, 1], [0.07, 0.185, 1], [0.1, 0.195, 1], [0.13, 0.18, 1], [0.145, 0.155, 1],                // the pearl bead
  [0.16, 0.15, 0], [0.2, 0.17, 2], [0.25, 0.2, 2], [0.31, 0.25, 2], [0.37, 0.32, 2], [0.43, 0.41, 2], [0.48, 0.5, 2], // the hollow rising
  [0.52, 0.54, 0], [0.57, 0.55, 0],
  [0.6, 0.6, 3], [0.64, 0.66, 3], [0.7, 0.71, 3], [0.78, 0.745, 3], [0.86, 0.75, 3], [0.94, 0.725, 3], [1.01, 0.67, 3], [1.06, 0.6, 3], [1.09, 0.56, 3], // the torus
  [1.12, 0.54, 0], [1.16, 0.535, 0],
  [1.2, 0.52, 4], [1.26, 0.5, 4], [1.32, 0.48, 4], [1.37, 0.465, 4],                                     // the frieze, sloping off
  [1.4, 0.47, 5], [1.44, 0.475, 5], [1.48, 0.46, 5], [1.51, 0.43, 5], [1.53, 0.39, 5],                      // the outer roll
  [1.545, 0.3, 0], [1.55, 0.15, 0], [1.55, 0.0, 0],
];
export const FRAME_WIDTH = 1.55;
/** relief height of a carved band at along-distance s (studs) and across-band position b (0..1) */
const carve = (band: number, s: number, b: number) => {
  const fr = (x: number) => x - Math.floor(x);
  if (band === 1) { const a = fr(s / 0.15) - 0.5; return 0.028 * Math.sqrt(Math.max(0, 1 - (a / 0.4) ** 2)) - 0.02; }               // pearls
  if (band === 2) { // leaf-and-tongue: leaves pointing in toward the picture, narrow tongues between
    const a = fr(s / 0.42) - 0.5, wid = 0.44 * Math.pow(Math.sin(Math.PI * Math.min(1, b * 0.85 + 0.08)), 0.7);
    const leaf = Math.abs(a) < wid ? 0.045 * Math.sqrt(1 - (a / wid) ** 2) - 0.012 * Math.exp(-((a / 0.03) ** 2)) : 0;
    const tongue = 0.03 * Math.max(0, 1 - (0.5 - Math.abs(a)) / 0.05) * sstep(0.1, 0.5, b);
    return Math.max(leaf, tongue) - 0.018;
  }
  if (band === 3) { // overlapping acanthus leaves running along the torus, lobed, with a vein and curled tips
    const P = 0.62, x = fr(s / P), c = (b - 0.5) * 2;
    const leaf = (t: number) => {
      if (t < 0 || t > 1) return 0;
      const w = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), 0.55) * (0.86 + 0.14 * Math.cos(t * Math.PI * 7)) * 0.95;
      if (!(Math.abs(c) < w)) return 0;
      const q = Math.sqrt(1 - (c / w) ** 2);
      return 0.07 * q * (0.55 + 0.45 * t) - 0.016 * Math.exp(-((c / 0.07) ** 2)) * (1 - t) + 0.008 * Math.cos(t * 40 + c * 9) * q;
    };
    return Math.max(leaf(x / 1.45), leaf((x + 1) / 1.45) * 0.92) - 0.028;
  }
  if (band === 4) return 0.008 * Math.cos((s / 0.07) * TAU);                                                                         // reeds
  if (band === 5) { const a = fr(s / 0.26 + b * 0.9) - 0.5; return 0.026 * Math.cos(a * Math.PI) - 0.012; }                           // twisted ribbon
  return 0;
};
/** sweep the profile round a w x h opening, mitred, each side a dense grid displaced by the carving; vertex colours
 *  darken the recesses (old gilt gathers grime there, worn high points show the red bole) */
const frameGeometry = (w: number, h: number, fs: number, old: boolean, seed: number) => {
  const r = rng(seed), rows: { d: number; z: number; band: number; b: number }[] = [];
  // resample the profile finely, remembering the band and where across it we are
  for (let i = 0; i < PROFILE.length - 1; i++) {
    const [d0, z0, b0] = PROFILE[i], [d1, z1] = PROFILE[i + 1], n = Math.max(1, Math.ceil(Math.hypot(d1 - d0, z1 - z0) / 0.018));
    for (let k = 0; k < n; k++) { const t = k / n; rows.push({ d: lerp(d0, d1, t) * fs, z: lerp(z0, z1, t) * fs, band: b0, b: 0 }); }
  }
  const last = PROFILE[PROFILE.length - 1]; rows.push({ d: last[0] * fs, z: last[1] * fs, band: 0, b: 0 });
  for (let i = 0; i < rows.length;) { let j = i; while (j < rows.length && rows[j].band === rows[i].band) j++; for (let k = i; k < j; k++) rows[k].b = (k - i + 0.5) / (j - i); i = j; }
  const pos: number[] = [], nrm: number[] = [], colr: number[] = [], uv: number[] = [], idx: number[] = [];
  const gold = new THREE.Color(old ? "#c99a48" : "#e2b45a"), grime = new THREE.Color(old ? "#4a3018" : "#8a6428"), bole = new THREE.Color("#8a3a22"), c = new THREE.Color();
  const sides = [{ o: [0, 1], a: [1, 0], half: w / 2, off: h / 2 }, { o: [0, -1], a: [-1, 0], half: w / 2, off: h / 2 },
    { o: [1, 0], a: [0, -1], half: h / 2, off: w / 2 }, { o: [-1, 0], a: [0, 1], half: h / 2, off: w / 2 }];
  for (const sd of sides) {
    const nAlong = Math.ceil((2 * (sd.half + FRAME_WIDTH * fs)) / 0.03), base = pos.length / 3;
    for (let j = 0; j <= nAlong; j++) {
      const t = (j / nAlong) * 2 - 1;
      for (let i = 0; i < rows.length; i++) {
        const R = rows[i], ext = sd.half + R.d, s = t * ext;
        // the profile's normal (toward the viewer side), for displacing along it
        const A = rows[Math.max(0, i - 1)], B = rows[Math.min(rows.length - 1, i + 1)], td = B.d - A.d, tz = B.z - A.z, tl = Math.hypot(td, tz) || 1;
        const nd = -tz / tl, nz = td / tl, fade = sstep(0.0, 0.3 * fs, ext - Math.abs(s));
        const hgt = carve(R.band, s / fs, R.b) * fs * fade, d = R.d + nd * hgt, z = R.z + nz * hgt;
        pos.push(sd.o[0] * (sd.off + d) + sd.a[0] * (sd.half + d) * t, sd.o[1] * (sd.off + d) + sd.a[1] * (sd.half + d) * t, z);
        nrm.push(0, 0, 1); uv.push(s / 1.2, i / rows.length);
        // shade: recesses (low relief, the fillets between bands) dark; high points bright, a few rubbed through to bole
        const rel = R.band ? clamp01((hgt / fs + 0.03) / 0.09) : 0.55 - (R.band === 0 && i > 0 && rows[i - 1].band !== 0 ? 0.2 : 0);
        c.copy(grime).lerp(gold, 0.35 + 0.65 * Math.pow(rel, 0.8));
        if (old && rel > 0.8 && r() < 0.06) c.lerp(bole, 0.5);
        c.multiplyScalar(0.94 + r() * 0.1);
        colr.push(c.r, c.g, c.b);
      }
    }
    const nr = rows.length;
    for (let j = 0; j < nAlong; j++) for (let i = 0; i < nr - 1; i++) {
      const a = base + j * nr + i, b = a + 1, cc = a + nr, dd = cc + 1;
      idx.push(a, cc, b, b, cc, dd);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colr, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // the winding: make sure the normals face the viewer (+z) on the top of the torus
  const n = g.getAttribute("normal"); let sum = 0; for (let i = 0; i < n.count; i++) sum += n.getZ(i);
  if (sum < 0) { const ix = g.getIndex()!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } g.computeVertexNormals(); }
  g.computeBoundingSphere();
  return g;
};
const giltCache = new Map<string, THREE.MeshStandardMaterial>();
/** gilding over gesso: a warm reflective gold with a fine gesso grain in the normal map; `vertex` takes its colour from
 *  the frame's vertex colours (the moulding), otherwise from `tone` (the cartouches) */
const giltMaterial = (old: boolean, vertex: boolean) => {
  const key = `${old} ${vertex}`, hit = giltCache.get(key); if (hit) return hit;
  const S = 256, hc = makeCanvas(S, S), r = rng(old ? 31 : 37), img = hc.ctx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) { const v = 128 + (r() - 0.5) * 50; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  hc.ctx.putImageData(img, 0, 0); hc.ctx.filter = "blur(1px)"; hc.ctx.drawImage(hc.canvas, 0, 0); hc.ctx.filter = "none";
  const nm = new THREE.CanvasTexture(normalFrom(hc.canvas, 1.2)); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(3, 3);
  const m = new THREE.MeshStandardMaterial({
    color: vertex ? "#ffffff" : old ? "#b88c42" : "#d8aa52", vertexColors: vertex, normalMap: nm, normalScale: new THREE.Vector2(0.4, 0.4),
    metalness: 0.88, roughness: old ? 0.36 : 0.27, envMap: hallEnv(), envMapIntensity: old ? 0.9 : 1.1,
  });
  giltCache.set(key, m);
  return m;
};
/** a tapered, curling acanthus leaf as a surface: its spine follows `spine` (in the frame plane), lobed edges, cupped,
 *  with a raised midrib; t = 0 at the stem, 1 at the curled tip */
const acanthus = (spine: V3[], width: number, lobes = 5) => {
  const curve = new THREE.CatmullRomCurve3(spine.map((p) => new THREE.Vector3(...p))), P = new THREE.Vector3(), T = new THREE.Vector3();
  return surface(40, 10, (u, v) => {
    const t = u, c = v * 2 - 1;
    curve.getPointAt(t, P); curve.getTangentAt(t, T);
    const sx = -T.y, sy = T.x, sl = Math.hypot(sx, sy) || 1;
    const wv = width * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.04)), 0.6) * (0.8 + 0.2 * Math.abs(Math.cos(t * Math.PI * lobes)));
    const off = c * wv, cup = width * 0.45 * (1 - c * c) + width * 0.2 * Math.exp(-((c / 0.12) ** 2)) * (1 - t);
    const curl = Math.abs(c) > 0.7 ? (Math.abs(c) - 0.7) * width * 0.9 * Math.sin(t * Math.PI * lobes) : 0;
    return [P.x + (sx / sl) * off, P.y + (sy / sl) * off, P.z + cup + curl];
  });
};
/** a scallop shell (hinge at the origin, opening up +y), ribbed, its rim scalloped */
const shell = (R: number, ribs = 11) => surface(ribs * 6, 14, (u, v) => {
  const th = (u - 0.5) * 2.5, rib = Math.cos(u * ribs * TAU) * 0.5 + 0.5, r = R * (0.12 + 0.88 * v) * (1 + 0.06 * rib * v);
  const z = R * (0.34 * Math.pow(Math.sin(Math.PI * (0.15 + 0.85 * v)), 0.7) * Math.cos(th * 0.55) + 0.07 * rib * v);
  return [Math.sin(th) * r, Math.cos(th) * r, z];
});
/** a cartouche: a shell with acanthus leaves and C-scrolls spreading either side. Local frame: x along the frame,
 *  y outward from the picture, z toward the viewer; `spread` stretches the leaves along x */
const cartouche = (k: Kit, m: THREE.Material, at: V3, rotZ: number, s: number, spread = 1) => {
  const M = new THREE.Matrix4().makeRotationZ((rotZ * Math.PI) / 180).premultiply(new THREE.Matrix4().makeTranslation(...at));
  const put = (g: THREE.BufferGeometry, extra?: THREE.Matrix4) => k.add(g, m, extra ? M.clone().multiply(extra) : M);
  const S = (x: number, y: number, z: number, sc = 1) => new THREE.Matrix4().makeTranslation(x * s, y * s, z * s).multiply(new THREE.Matrix4().makeScale(sc, sc, sc));
  put(shell(0.62 * s), S(0, -0.18, 0.05));
  put(new THREE.SphereGeometry(0.14 * s, 16, 10), S(0, -0.18, 0.06).multiply(new THREE.Matrix4().makeScale(1.2, 0.8, 0.55)));
  for (const sx of [-1, 1]) {
    // a C-scroll: a tapering tube curling into a volute
    const pts: V3[] = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16, a = -0.3 + t * 4.2, rr = s * (0.42 - 0.3 * t); pts.push([sx * (0.36 * s + Math.cos(a) * rr * 0.9), -0.1 * s + Math.sin(a) * rr * 0.65, 0.07 * s]); }
    put(sweep(pts, (t) => s * (0.07 - 0.045 * t), (t) => s * (0.07 - 0.045 * t), () => new THREE.Vector3(0, 0, 1), { segs: 40, radial: 10 }));
    // acanthus leaves sweeping out along the frame
    put(acanthus([[sx * 0.2 * s, -0.05 * s, 0.06 * s], [sx * 0.6 * s * spread, 0.12 * s, 0.1 * s], [sx * 1.05 * s * spread, 0.02 * s, 0.1 * s], [sx * 1.3 * s * spread, -0.18 * s, 0.16 * s]], 0.2 * s, 5));
    put(acanthus([[sx * 0.15 * s, -0.3 * s, 0.05 * s], [sx * 0.5 * s * spread, -0.42 * s, 0.08 * s], [sx * 0.85 * s * spread, -0.36 * s, 0.1 * s], [sx * 1.0 * s * spread, -0.2 * s, 0.15 * s]], 0.14 * s, 4));
  }
  // a leaf spray rising behind the shell
  put(acanthus([[0, 0.2 * s, 0.02 * s], [0.05 * s, 0.55 * s, 0.06 * s], [-0.02 * s, 0.75 * s, 0.12 * s]], 0.16 * s, 3));
};
export type PaintingParams = { /** the painting: "flood" (the Great Flood) or "pip" (the new one) */ kind?: PaintingKind; width?: number; height?: number;
  /** text on the brass plate on the wall under the frame ("" for none) */ plaque?: string; /** frame size factor (1 = 1.55 studs wide) */ frame?: number };
/** a framed oil painting: the painted canvas (12 x 8 studs by default) in a heavy carved gilt frame with corner and
 *  centre cartouches, a brass title plate on the wall below. Origin: the middle of the back, on the wall; faces +z.
 *  Anchors: centre (the middle of the picture surface), moons (the thickest group of moons, flood), pip (where Pip is) */
export const paintingModel = (p: PaintingParams, seed: number): Built => {
  const kind = p.kind ?? "flood", w = p.width ?? 12, h = p.height ?? 8, fs = p.frame ?? 1, k = new Kit(), old = kind === "flood";
  const cart = giltMaterial(old, false), F = FRAME_WIDTH * fs;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paintingSurface(kind, seed));
  pic.position.z = 0.06 * fs; pic.receiveShadow = true; pic.name = "canvas";
  const frame = new THREE.Mesh(frameGeometry(w, h, fs, old, seed + 3), giltMaterial(old, true));
  frame.position.z = 0.0; frame.castShadow = true; frame.receiveShadow = true; frame.name = "frame";
  k.box([w + 2 * F - 0.1, h + 2 * F - 0.1, 0.04], paint("#2a1e14", 0.9), { pos: [0, 0, 0.02] });      // the backboard, so no wall shows through
  const zc = 0.42 * fs;
  for (const [x, y, rz] of [[-1, 1, 45], [1, 1, -45], [-1, -1, 135], [1, -1, -135]] as const)                  // corners
    cartouche(k, cart, [x * (w / 2 + 0.5 * F), y * (h / 2 + 0.5 * F), zc], rz, 1.15 * fs, 0.85);
  cartouche(k, cart, [0, h / 2 + 0.55 * F, zc + 0.05], 0, 1.45 * fs, 1.3);                                     // the crest at the top
  cartouche(k, cart, [0, -h / 2 - 0.55 * F, zc], 180, 1.0 * fs, 1.1);
  for (const sx of [-1, 1]) cartouche(k, cart, [sx * (w / 2 + 0.55 * F), 0, zc], sx * -90, 0.9 * fs, 1.0);
  const g = k.build(`painting ${kind}`);
  g.add(pic, frame);
  const text = p.plaque ?? (old ? "THE GREAT FLOOD" : "SMALL DRAGONS ARE FOR BIG DAYS");
  if (text) { const pl = plaqueMesh(text, 3.0, 0.5, "brass"); pl.position.set(0, -h / 2 - F - 0.6, 0.03); g.add(pl); }
  return { object: g, anchors: { centre: [0, 0, 0.06 * fs], moons: old ? [-0.9, 2.1, 0.06] : [0, 2.3, 0.06], pip: [0, -0.8, 0.06], waterline: [-1.3, -1.3, 0.06], plaque: [0, -h / 2 - F - 0.6, 0.05] } };
};
models.add("floodPainting", (p, seed) => paintingModel({ ...p, kind: "flood" } as PaintingParams, seed));
models.add("pipPainting", (p, seed) => paintingModel({ ...p, kind: "pip" } as PaintingParams, seed));

// ================================================================ plates and notices
const plateCache = new Map<string, THREE.Material>();
/** an engraved brass plate or a painted board: text in the middle, a border; returns a thin box with the text on its face */
const plaqueMesh = (text: string, w: number, h: number, style: "brass" | "enamel", sub = "") => {
  const key = `${style} ${text} ${sub} ${w} ${h}`;
  let m = plateCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    const px = 1024, ph = Math.round((px * h) / w), { canvas, ctx } = makeCanvas(px, ph);
    if (style === "brass") {
      const g = ctx.createLinearGradient(0, 0, px, ph); g.addColorStop(0, "#d8b468"); g.addColorStop(0.5, "#b89040"); g.addColorStop(1, "#d0a858");
      ctx.fillStyle = g; ctx.fillRect(0, 0, px, ph);
      ctx.strokeStyle = "#5a4018"; ctx.lineWidth = ph * 0.05; ctx.strokeRect(ph * 0.08, ph * 0.08, px - ph * 0.16, ph - ph * 0.16);
      ctx.fillStyle = "#2a1c08"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      let fsz = ph * 0.46; ctx.font = `bold ${fsz}px "DejaVu Serif", serif`;
      while (ctx.measureText(text).width > px * 0.86 && fsz > 8) { fsz *= 0.94; ctx.font = `bold ${fsz}px "DejaVu Serif", serif`; }
      ctx.fillText(text, px / 2, ph * 0.53);
    }
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    m = new THREE.MeshStandardMaterial({ map, metalness: style === "brass" ? 0.7 : 0, roughness: style === "brass" ? 0.32 : 0.5, envMap: style === "brass" ? hallEnv() : null, envMapIntensity: 0.9 });
    plateCache.set(key, m);
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), [paint("#8a6a30", 0.4, 0.5), paint("#8a6a30", 0.4, 0.5), paint("#8a6a30", 0.4, 0.5), paint("#8a6a30", 0.4, 0.5), m, paint("#8a6a30", 0.4, 0.5)]);
  mesh.castShadow = true;
  return mesh;
};

// ================================================================ the town crest
/** the town's arms: a shield, a red chief with three gold roundels (bubbles, though nobody remembers), a blue field
 *  with a golden dragon egg, a gold border; drawn into a box (x, y, w, h) of a canvas */
const drawCrest = (ctx: Ctx, x: number, y: number, w: number, h: number) => {
  const shield = new Path2D();
  shield.moveTo(x, y); shield.lineTo(x + w, y); shield.lineTo(x + w, y + h * 0.55); shield.bezierCurveTo(x + w, y + h * 0.82, x + w * 0.62, y + h * 0.92, x + w / 2, y + h);
  shield.bezierCurveTo(x + w * 0.38, y + h * 0.92, x, y + h * 0.82, x, y + h * 0.55); shield.closePath();
  ctx.save(); ctx.clip(shield);
  let g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, "#3a62b0"); g.addColorStop(1, "#1e3a78");
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#b02a2a"; ctx.fillRect(x, y, w, h * 0.28);
  for (let i = 0; i < 3; i++) { const cx = x + w * (0.25 + i * 0.25), cy = y + h * 0.14; g = ctx.createRadialGradient(cx - w * 0.02, cy - w * 0.02, 1, cx, cy, w * 0.075); g.addColorStop(0, "#fff2c0"); g.addColorStop(1, "#d8a840"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, w * 0.07, 0, TAU); ctx.fill(); }
  // the egg
  const ex = x + w / 2, ey = y + h * 0.6, er = w * 0.2;
  g = ctx.createRadialGradient(ex - er * 0.35, ey - er * 0.5, er * 0.1, ex, ey, er * 1.4); g.addColorStop(0, "#fff4c8"); g.addColorStop(0.5, "#e8b848"); g.addColorStop(1, "#a87420");
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(ex, ey, er, er * 1.3, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = "rgba(140,90,30,0.6)"; for (const [dx, dy, s] of [[-0.3, -0.2, 0.08], [0.25, 0.1, 0.1], [-0.1, 0.45, 0.07], [0.35, -0.5, 0.06], [-0.4, 0.3, 0.05]]) { ctx.beginPath(); ctx.arc(ex + dx * er, ey + dy * er, s * er, 0, TAU); ctx.fill(); }
  ctx.strokeStyle = "#5a3a10"; ctx.lineWidth = Math.max(1, w * 0.012); ctx.beginPath(); ctx.moveTo(ex - er * 0.9, ey - er * 0.1); for (let k = 0; k <= 6; k++) ctx.lineTo(ex - er * 0.9 + k * er * 0.3, ey - er * 0.1 + (k % 2 ? -1 : 1) * er * 0.14); ctx.stroke(); // the crack
  ctx.restore();
  ctx.strokeStyle = "#e0b850"; ctx.lineWidth = w * 0.06; ctx.stroke(shield);
  ctx.strokeStyle = "#7a5418"; ctx.lineWidth = w * 0.012; ctx.stroke(shield);
};
const crestTex = new Map<string, THREE.Texture>();
const crestTexture = (bg = "") => {
  const hit = crestTex.get(bg); if (hit) return hit;
  const { canvas, ctx } = makeCanvas(512, 600);
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 600); }
  drawCrest(ctx, 46, 30, 420, 540);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  crestTex.set(bg, t); return t;
};
/** the shield outline as a three.js shape, w wide, h tall, its top edge at y = h/2 */
const shieldShape = (w: number, h: number) => {
  const s = new THREE.Shape(), x = -w / 2, y = h / 2;
  s.moveTo(x, y); s.lineTo(x + w, y); s.lineTo(x + w, y - h * 0.55); s.bezierCurveTo(x + w, y - h * 0.82, x + w * 0.62, y - h * 0.92, 0, y - h);
  s.bezierCurveTo(x - w * 0.62 + w, y - h * 0.92, x, y - h * 0.82, x, y - h * 0.55); s.closePath();
  return s;
};
const brass = () => metal("#c8a050", 0.3, 0.9);
/** the town crest carved and painted: a shield with gilt mouldings, acanthus either side, a crown of leaves on top.
 *  Origin: back centre, on the wall; faces +z. size = shield height */
models.add("townCrest", (p, seed): Built => {
  const s = p.size ?? 2, k = new Kit(), w = s * 0.8, gilt = giltMaterial(false, false);
  k.extrude(shieldShape(w * 1.08, s * 1.06), 0.12, gilt, { pos: [0, 0, 0] }, 0.03);
  const face = new THREE.ShapeGeometry(shieldShape(w, s), 24), pos = face.getAttribute("position"), uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) + w / 2) / w * (420 / 512) + 46 / 512; uv[i * 2 + 1] = 1 - ((s / 2 - pos.getY(i)) / s * (540 / 600) + 30 / 600); }
  face.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const fm = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: crestTexture(), roughness: 0.45, metalness: 0.1, envMap: hallEnv(), envMapIntensity: 0.3 }));
  fm.position.z = 0.16;
  if (p.scrolls !== false) cartouche(k, gilt, [0, s * 0.55, 0.1], 0, s * 0.55, 1.1);
  const g = k.build("townCrest"); g.add(fm);
  void seed;
  return { object: g, anchors: { centre: [0, 0, 0.17] } };
});

// ================================================================ windows, portraits, furniture
const viewCache = new Map<string, THREE.Texture>();
/** what is seen through a town hall window: the square's rooftops opposite, a day or night sky */
const windowView = (night: boolean) => {
  const key = night ? "night" : "day", hit = viewCache.get(key); if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 640), r = rng(night ? 5 : 4);
  const g = ctx.createLinearGradient(0, 0, 0, 640);
  if (night) { g.addColorStop(0, "#0e1838"); g.addColorStop(0.7, "#2a3e6e"); g.addColorStop(1, "#3a4e7a"); } else { g.addColorStop(0, "#7aa8e0"); g.addColorStop(0.7, "#c8dcf0"); g.addColorStop(1, "#e8ecf0"); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 640);
  if (night) for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.6})`; ctx.fillRect(r() * 256, r() * 380, 2, 2); }
  else for (let i = 0; i < 6; i++) softDisc(ctx, r() * 256, 60 + r() * 220, 40 + r() * 50, "#ffffff", 0.5, 0.3);
  // the rooftops across the square
  let x = -20;
  while (x < 270) {
    const w = 50 + r() * 50, top = 430 + r() * 60, roofH = 40 + r() * 50;
    ctx.fillStyle = night ? "#2a2a3a" : ["#c89878", "#d8c098", "#b87a5a", "#e0d0b0"][Math.floor(r() * 4)]; ctx.fillRect(x, top, w, 640 - top);
    ctx.fillStyle = night ? "#1a1a28" : ["#8a3a2a", "#5a4a4a", "#7a3020"][Math.floor(r() * 3)]; ctx.beginPath(); ctx.moveTo(x - 4, top); ctx.lineTo(x + w / 2, top - roofH); ctx.lineTo(x + w + 4, top); ctx.fill();
    for (let k = 0; k < 2; k++) { ctx.fillStyle = night ? (r() < 0.5 ? "#f0b860" : "#141420") : "#3a4a5a"; ctx.fillRect(x + w * (0.2 + k * 0.4), top + 20, w * 0.2, 30); }
    x += w + 4;
  }
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace;
  viewCache.set(key, t); return t;
};
/** a hanging drape: w wide at the top, gathered to `tie` of that at the tie-back height (0..1 of h), deep folds */
const drape = (w: number, h: number, tie: number, folds: number, side: number) => surface(48, 24, (u, v) => {
  const y = h * (1 - v), tb = 0.45, pinch = v < tb ? lerp(1, tie, sstep(0, tb, v)) : lerp(tie, 0.7, sstep(tb, 1, v));
  const x = side * (u * w * pinch), z = 0.1 + Math.sin(u * folds * TAU) * 0.12 * (1 + (1 - pinch) * 0.8) + (1 - u) * 0.05;
  return [x, y, z];
});
/** a tall window in the wall: moulded architrave, a deep reveal, small-paned sashes with an arched fanlight, the
 *  view outside (day or night), heavy drapes tied back and a pelmet. Origin: on the wall at the sill's centre (floor
 *  height y = 0 is the sill); faces +z. params: width 4, height 9, night, curtain colour ("" none) */
models.add("hallWindow", (p, seed): Built => {
  const w = p.width ?? 4, h = p.height ?? 9, k = new Kit(), trim = paint(p.trim ?? "#ece6da", 0.6), dark = paint("#2a2620", 0.8);
  const shape = new THREE.Shape(); shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(w / 2, h - w / 2); shape.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); shape.closePath();
  const vg = new THREE.ShapeGeometry(shape, 32), vp = vg.getAttribute("position"), uv = new Float32Array(vp.count * 2);
  for (let i = 0; i < vp.count; i++) { uv[i * 2] = (vp.getX(i) + w / 2) / w; uv[i * 2 + 1] = vp.getY(i) / h; }
  vg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const view = new THREE.Mesh(vg, new THREE.MeshBasicMaterial({ map: windowView(!!p.night), color: new THREE.Color().setScalar(p.night ? 0.9 : 1.15), fog: false }));
  view.position.z = -0.25;
  // the reveal (dark sides) and the architrave
  k.box([0.3, h - w / 2, 0.3], dark, { pos: [-w / 2 - 0.15, (h - w / 2) / 2, -0.12] }); k.box([0.3, h - w / 2, 0.3], dark, { pos: [w / 2 + 0.15, (h - w / 2) / 2, -0.12] });
  const ring = (r0: number, r1: number) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, Math.PI, false); s.lineTo(-r0, 0); s.absarc(0, 0, r0, Math.PI, 0, true); s.closePath(); return s; };
  k.extrude(ring(w / 2 + 0.05, w / 2 + 0.6), 0.22, trim, { pos: [0, h - w / 2, 0] }, 0.04);
  for (const sx of [-1, 1]) k.box([0.55, h - w / 2, 0.22], trim, { pos: [sx * (w / 2 + 0.33), (h - w / 2) / 2, 0.11] }, 0.04);
  k.box([w + 1.6, 0.3, 0.5], trim, { pos: [0, -0.15, 0.2] }, 0.06); k.box([w + 1.0, 0.25, 0.3], trim, { pos: [0, -0.42, 0.1] }, 0.04);   // the sill
  k.box([0.7, 0.9, 0.28], trim, { pos: [0, h + 0.4, 0.14] }, 0.06);                                                                     // the keystone
  // sashes: glazing bars
  const bar = paint("#f4f0e8", 0.5), cols = 3, rows = Math.max(3, Math.round((h - w / 2) / 1.3));
  for (let i = 0; i <= cols; i++) k.box([i === 0 || i === cols ? 0.16 : 0.07, h - w / 2, 0.1], bar, { pos: [-w / 2 + (i * w) / cols, (h - w / 2) / 2, -0.1] });
  for (let j = 0; j <= rows; j++) k.box([w, j === 0 || j === rows ? 0.16 : 0.07, 0.1], bar, { pos: [0, (j * (h - w / 2)) / rows, -0.1] });
  k.box([w, 0.14, 0.14], bar, { pos: [0, (h - w / 2) * 0.5, -0.06] });                                                                    // the meeting rail
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; k.box([0.07, w / 2, 0.1], bar, { pos: [Math.cos(a) * w / 4, h - w / 2 + Math.sin(a) * w / 4, -0.1], rot: [0, 0, a * 180 / Math.PI - 90] }); }
  k.add(new THREE.TorusGeometry(w / 2 - 0.04, 0.06, 6, 32, Math.PI), bar, { pos: [0, h - w / 2, -0.1] });
  const glassM = new THREE.MeshPhysicalMaterial({ color: "#ffffff", transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, envMap: hallEnv(), envMapIntensity: 0.6, depthWrite: false });
  const gl = new THREE.Mesh(vg.clone(), glassM); gl.position.z = -0.14; gl.castShadow = false;
  // drapes and a pelmet
  const g = new THREE.Group();
  if (p.curtain !== "") {
    const cm = cloth(p.curtain ?? "#7a1a22", { dark: p.curtainDark ?? "#4a0e14", scale: 3, seed: seed + 3 });
    for (const sx of [-1, 1]) { const d = new THREE.Mesh(drape(1.5, h + 1.4, 0.55, 3.5, -sx), cm); d.position.set(sx * (w / 2 + 1.25), -0.6, 0.2); d.castShadow = true; d.receiveShadow = true; g.add(d); }
    k.box([w + 3.4, 0.9, 0.5], cm, { pos: [0, h + 1.25, 0.45] }, 0.08);
    k.box([w + 3.6, 0.14, 0.56], brass(), { pos: [0, h + 0.78, 0.45] });
    for (let i = 0; i < 9; i++) k.cyl(0.04, 0.1, 0.35, brass(), { pos: [-(w + 3.2) / 2 + (i * (w + 3.2)) / 8, h + 0.6, 0.7] }, 8);       // tassels
  }
  g.add(k.build("hallWindow"), view, gl);
  return { object: g, anchors: { centre: [0, h / 2, 0] } };
});
type PortraitLook = { coat: string; skin: string; hair: string; bg: string; beard: boolean; hat: boolean };
const portraitCache = new Map<number, THREE.Material>();
/** a former mayor in oils: a blocky figure from the chest up, dark coat, gold chain of office, a dark ground */
const portraitSurface = (seed: number) => {
  const hit = portraitCache.get(seed); if (hit) return hit;
  const r = rng(seed * 13 + 5), W = 600, H = 800, { canvas, ctx } = makeCanvas(W, H), hc = makeCanvas(W / 2, H / 2);
  const L: PortraitLook = { coat: ["#1e2a3a", "#2a1e18", "#3a1e22", "#1e2a22"][Math.floor(r() * 4)], skin: ["#e8b894", "#d0a080", "#f0c8a8", "#a8785a"][Math.floor(r() * 4)],
    hair: ["#d8d4ce", "#2a1e14", "#6a4a2a", "#a8a49e"][Math.floor(r() * 4)], bg: ["#2a2a1e", "#1e2420", "#2a1e1a"][Math.floor(r() * 3)], beard: r() < 0.5, hat: r() < 0.25 };
  let g = ctx.createRadialGradient(W * 0.45, H * 0.35, 40, W / 2, H / 2, H * 0.7); g.addColorStop(0, mixS(L.bg, "#8a7a5a", 0.35)); g.addColorStop(1, L.bg);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  mottle(ctx, r, 0, 0, W, H, ["#3a3a2a", "#1a1a14", "#4a4030"], 30);
  // a curtain fold behind, and a column
  ctx.fillStyle = rgba("#5a1a1a", 0.5); ctx.beginPath(); ctx.moveTo(W * 0.72, 0); ctx.bezierCurveTo(W * 0.8, H * 0.3, W * 0.7, H * 0.5, W, H * 0.6); ctx.lineTo(W, 0); ctx.fill();
  // shoulders and coat
  g = ctx.createLinearGradient(W * 0.2, H * 0.5, W * 0.8, H); g.addColorStop(0, mixS(L.coat, "#ffffff", 0.15)); g.addColorStop(1, L.coat);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(W * 0.08, H); ctx.lineTo(W * 0.12, H * 0.66); ctx.quadraticCurveTo(W * 0.18, H * 0.56, W * 0.32, H * 0.55); ctx.lineTo(W * 0.68, H * 0.55); ctx.quadraticCurveTo(W * 0.82, H * 0.56, W * 0.88, H * 0.66); ctx.lineTo(W * 0.92, H); ctx.fill();
  ctx.fillStyle = "#f0ece4"; ctx.beginPath(); ctx.moveTo(W * 0.42, H * 0.55); ctx.lineTo(W * 0.5, H * 0.72); ctx.lineTo(W * 0.58, H * 0.55); ctx.fill(); // shirt
  ctx.fillStyle = "#1a1a1a"; ctx.beginPath(); ctx.moveTo(W * 0.46, H * 0.57); ctx.lineTo(W * 0.5, H * 0.62); ctx.lineTo(W * 0.54, H * 0.57); ctx.lineTo(W * 0.5, H * 0.585); ctx.fill(); // bow tie
  // the neck and the square head (lit from the left)
  ctx.fillStyle = mixS(L.skin, "#5a3a2a", 0.25); ctx.fillRect(W * 0.43, H * 0.46, W * 0.14, H * 0.1);
  g = ctx.createLinearGradient(W * 0.3, 0, W * 0.7, 0); g.addColorStop(0, mixS(L.skin, "#ffffff", 0.15)); g.addColorStop(1, mixS(L.skin, "#3a2a1a", 0.35));
  ctx.fillStyle = g; ctx.fillRect(W * 0.32, H * 0.2, W * 0.36, W * 0.36);
  ctx.fillStyle = L.hair; ctx.fillRect(W * 0.31, H * 0.185, W * 0.38, H * 0.06); ctx.fillRect(W * 0.31, H * 0.2, W * 0.05, H * 0.12); ctx.fillRect(W * 0.64, H * 0.2, W * 0.05, H * 0.12);
  if (L.hat) { ctx.fillStyle = "#141414"; ctx.fillRect(W * 0.34, H * 0.04, W * 0.32, H * 0.16); ctx.fillRect(W * 0.27, H * 0.185, W * 0.46, H * 0.025); }
  ctx.fillStyle = "#1a1410"; ctx.fillRect(W * 0.4, H * 0.3, W * 0.05, W * 0.05); ctx.fillRect(W * 0.55, H * 0.3, W * 0.05, W * 0.05); // eyes
  ctx.fillStyle = mixS(L.skin, "#3a2010", 0.5); ctx.fillRect(W * 0.44, H * 0.4, W * 0.12, W * 0.015);                                  // a stern mouth
  if (L.beard) { ctx.fillStyle = L.hair; ctx.beginPath(); ctx.moveTo(W * 0.38, H * 0.37); ctx.lineTo(W * 0.62, H * 0.37); ctx.lineTo(W * 0.6, H * 0.47); ctx.lineTo(W * 0.5, H * 0.5); ctx.lineTo(W * 0.4, H * 0.47); ctx.fill(); ctx.fillStyle = mixS(L.skin, "#3a2010", 0.5); ctx.fillRect(W * 0.45, H * 0.405, W * 0.1, W * 0.012); }
  // the chain of office
  ctx.strokeStyle = "#e0b040"; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(W * 0.3, H * 0.57); ctx.quadraticCurveTo(W * 0.5, H * 0.82, W * 0.7, H * 0.57); ctx.stroke();
  ctx.strokeStyle = "#8a6420"; ctx.lineWidth = 2; for (let i = 0; i < 14; i++) { const t = i / 13, x = lerp(W * 0.3, W * 0.7, t), y = H * 0.57 + Math.sin(t * Math.PI) * H * 0.125; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.stroke(); }
  g = ctx.createRadialGradient(W * 0.49, H * 0.7, 2, W * 0.5, H * 0.71, 30); g.addColorStop(0, "#fff0b0"); g.addColorStop(1, "#b88a2a"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W * 0.5, H * 0.71, 26, 0, TAU); ctx.fill();
  const base = ctx.getImageData(0, 0, W, H).data;
  hc.ctx.fillStyle = "#808080"; hc.ctx.fillRect(0, 0, W / 2, H / 2);
  paintOver(ctx, hc.ctx, 0.5, base, W, H, (x, y) => Math.sin(x * 0.01 + y * 0.013) * 0.6 + 0.5, seed + 1,
    [{ count: 900, w: [8, 18], len: [16, 40], alpha: 0.7, maxDetail: 0.3 }, { count: 2600, w: [3, 7], len: [6, 16], alpha: 0.8, minDetail: 0.1 }]);
  ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "#ecd8b0"; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
  craquelure(ctx, hc.ctx, 0.5, W, H, seed + 2, 18, 0.06);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap: new THREE.CanvasTexture(normalFrom(hc.canvas, 0.8)), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3,
    envMap: hallEnv(), envMapIntensity: 0.25, emissiveMap: map, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.1 });
  portraitCache.set(seed, m);
  return m;
};
/** a former mayor's portrait (3 x 4 studs of canvas) in a carved gilt frame with a crest of leaves and a brass plate.
 *  Origin: back centre, on the wall; faces +z. params: years ("1902 - 1931"), frame (0.5) */
models.add("portrait", (p, seed): Built => {
  const w = p.width ?? 3, h = p.height ?? 4, fs = p.frame ?? 0.5, k = new Kit(), F = FRAME_WIDTH * fs;
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), portraitSurface(seed)); pic.position.z = 0.04;
  const frame = new THREE.Mesh(frameGeometry(w, h, fs, true, seed + 3), giltMaterial(true, true)); frame.castShadow = true;
  k.box([w + 2 * F - 0.05, h + 2 * F - 0.05, 0.03], paint("#2a1e14", 0.9), { pos: [0, 0, 0.015] });
  cartouche(k, giltMaterial(true, false), [0, h / 2 + 0.5 * F, 0.22], 0, 0.6, 1.0);
  const g = k.build("portrait"); g.add(pic, frame);
  const pl = plaqueMesh(p.years ?? `${1850 + Math.floor(hash01(seed, 1) * 60)} - ${1880 + Math.floor(hash01(seed, 2) * 50)}`, 1.4, 0.3, "brass"); pl.position.set(0, -h / 2 - F * 0.5, 0.3); g.add(pl);
  return { object: g, anchors: { centre: [0, 0, 0.05] } };
});
const oak = (c = "#5a3a22") => wood(c, { dark: "#2e1c10", scale: 3, rough: 0.45, seed: 41 });
/** a long wooden hall bench with a high back (a pew): carved scroll ends, a top rail. Origin: floor centre; the seat
 *  faces +z (people sit looking toward +z). params: length 8 */
models.add("hallBench", (p): Built => {
  const L = p.length ?? 8, k = new Kit(), m = oak(p.wood), seatH = 1.55, D = 1.5;
  k.box([L, 0.2, D], m, { pos: [0, seatH, 0.05] }, 0.05);
  k.box([L, 2.0, 0.16], m, { pos: [0, seatH + 1.2, -D / 2 + 0.05], rot: [-8, 0, 0] }, 0.04);
  k.box([L + 0.1, 0.22, 0.32], m, { pos: [0, seatH + 2.25, -D / 2 - 0.05] }, 0.08);
  for (let i = 0; i < Math.floor(L / 1.2); i++) k.box([0.04, 1.6, 0.04], paint("#2a1a10", 0.6), { pos: [-L / 2 + 0.6 + i * 1.2, seatH + 1.15, -D / 2 + 0.15], rot: [-8, 0, 0] });
  const end = new THREE.Shape(); end.moveTo(-D / 2, 0); end.lineTo(D / 2, 0); end.lineTo(D / 2, seatH + 0.3); end.quadraticCurveTo(D / 2 - 0.1, seatH + 0.9, D / 2 - 0.5, seatH + 0.8);
  end.lineTo(-D / 2 + 0.2, seatH + 2.3); end.quadraticCurveTo(-D / 2 - 0.15, seatH + 2.7, -D / 2 - 0.1, seatH + 2.2); end.closePath();
  for (const sx of [-1, 1]) k.extrude(end, 0.16, m, { pos: [sx * (L / 2 + 0.08) - 0.08, 0, 0], rot: [0, -90, 0] }, 0.03);
  k.box([L, 0.3, 0.12], m, { pos: [0, 0.45, 0] });
  for (const sx of [-1, 1]) k.sphere(0.16, m, { pos: [sx * (L / 2 + 0.0), seatH + 2.45, -D / 2 - 0.05] }, 12, 8);
  return { object: k.build("hallBench"), anchors: { seat: [0, seatH + 0.1, 0.1] } };
});
/** the mayor's desk: a big carved partners' desk, panelled front with the town crest, green leather top, inkstand,
 *  papers, a brass bell and a gavel. Origin: floor centre; the front (crest) faces +z, the mayor sits on the -z side */
models.add("mayorDesk", (p, seed): Built => {
  const W = p.width ?? 6, D = p.depth ?? 2.6, H = 3.0, k = new Kit(), m = oak(p.wood ?? "#4a2c18"), brassM = brass();
  k.box([W + 0.3, 0.2, D + 0.3], m, { pos: [0, H - 0.1, 0] }, 0.06);
  k.box([W - 0.2, 0.04, D - 0.5], cloth("#2e5a3a", { dark: "#1e3a26", scale: 2, seed }), { pos: [0, H + 0.02, 0] });
  k.box([W, H - 0.2, D - 0.2], m, { pos: [0, (H - 0.2) / 2, 0] }, 0.04);
  for (const sx of [-1, 1]) for (const [px, pw] of [[1.9, 1.3]]) k.box([pw, 1.9, 0.1], m, { pos: [sx * px, 1.45, D / 2], rot: [0, 0, 0] }, 0.05); // raised panels
  k.box([W + 0.2, 0.3, D + 0.1], m, { pos: [0, 0.15, 0] }, 0.04);
  const crest = models.get("townCrest")({ size: 1.6, scrolls: false }, seed).object; crest.position.set(0, 1.45, D / 2 - 0.02); crest.scale.setScalar(0.8);
  // on the top: inkstand, papers, a bell, a gavel, a nameplate
  k.box([1.0, 0.12, 0.5], m, { pos: [0.9, H + 0.08, -0.3] }, 0.03); k.cyl(0.1, 0.12, 0.2, glassM(), { pos: [0.7, H + 0.24, -0.3] }, 12); k.cyl(0.1, 0.12, 0.2, glassM(), { pos: [1.1, H + 0.24, -0.3] }, 12);
  k.cyl(0.015, 0.02, 0.6, paint("#f4f0e8", 0.6), { pos: [0.75, H + 0.45, -0.25], rot: [20, 0, -15] }, 6);
  for (let i = 0; i < 4; i++) k.box([1.0, 0.012, 1.3], paint(i % 2 ? "#f4efe2" : "#ece4d0", 0.9), { pos: [-1.2 + i * 0.03, H + 0.04 + i * 0.012, 0.1], rot: [0, 6 * i - 8, 0] });
  k.lathe([[0, 0], [0.3, 0], [0.3, 0.04], [0.26, 0.08], [0.24, 0.22], [0.14, 0.32], [0.04, 0.36], [0.03, 0.5], [0.06, 0.53], [0, 0.56]], brassM, { pos: [2.2, H + 0.04, -0.4] }, 20);
  k.cyl(0.14, 0.14, 0.5, m, { pos: [-2.3, H + 0.18, 0.3], rot: [0, 30, 90] }, 14); k.cyl(0.04, 0.04, 0.7, m, { pos: [-2.1, H + 0.18, 0.5], rot: [0, 30, 0], scale: 1 }, 8);
  const plate = plaqueMesh("MAYOR", 1.4, 0.34, "brass"); plate.position.set(0, H + 0.24, 0.85); plate.rotation.x = -0.35;
  const g = k.build("mayorDesk"); g.add(crest, plate);
  return { object: g, anchors: { top: [0, H + 0.05, 0], chair: [0, 0, -D / 2 - 1.2] } };
});
const glassM = () => new THREE.MeshPhysicalMaterial({ color: "#c8d8e0", roughness: 0.05, transmission: 0, transparent: true, opacity: 0.5, envMap: hallEnv(), envMapIntensity: 0.8 });
/** a speaker's lectern: a carved stand with a slanted top, an open book, the town crest on the front.
 *  Origin: floor centre; the speaker stands on the -z side, the front faces +z */
models.add("lectern", (p, seed): Built => {
  const k = new Kit(), m = oak(p.wood ?? "#4a2c18");
  k.box([2.2, 0.3, 1.5], m, { pos: [0, 0.15, 0] }, 0.05);
  k.box([1.4, 3.4, 1.0], m, { pos: [0, 1.9, 0] }, 0.05);
  k.box([1.1, 2.6, 0.08], m, { pos: [0, 1.9, 0.52] }, 0.04);
  k.box([2.0, 0.16, 1.5], m, { pos: [0, 3.95, -0.05], rot: [18, 0, 0] }, 0.05);
  k.box([2.0, 0.14, 0.12], m, { pos: [0, 3.85, -0.75], rot: [18, 0, 0] }, 0.03);
  k.box([1.4, 0.06, 1.0], paint("#f2ead8", 0.9), { pos: [0, 4.08, -0.05], rot: [18, 0, 0] });
  k.box([0.04, 0.08, 1.0], paint("#6a1a1a", 0.6), { pos: [0, 4.12, -0.05], rot: [18, 0, 0] });
  const crest = models.get("townCrest")({ size: 1.2, scrolls: false }, seed).object; crest.position.set(0, 2.2, 0.57); crest.scale.setScalar(0.85);
  const g = k.build("lectern"); g.add(crest);
  return { object: g, anchors: { top: [0, 4.1, 0], speaker: [0, 0, -1.4] } };
});
/** a standing flag: a dark pole with a brass spear finial on a three-footed base, the town banner hanging from a
 *  crossbar (crest on blue, a swallowtail and gold fringe). Origin: floor centre; the banner faces +z */
models.add("flagStand", (p, seed): Built => {
  const H = p.height ?? 11, k = new Kit(), brassM = brass(), pole = paint("#2a1a10", 0.5);
  k.cyl(0.09, 0.11, H, pole, { pos: [0, H / 2, 0] }, 12);
  k.lathe([[0, 0], [0.12, 0], [0.12, 0.2], [0.06, 0.3], [0.1, 0.4], [0.18, 0.7], [0, 1.1]], brassM, { pos: [0, H, 0] }, 16);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.box([0.14, 0.1, 1.2], pole, { pos: [Math.sin(a) * 0.55, 0.12, Math.cos(a) * 0.55], rot: [0, (a * 180) / Math.PI, 0] }, 0.03); }
  k.cyl(0.2, 0.26, 0.5, brassM, { pos: [0, 0.4, 0] }, 16);
  const bw = p.banner ?? 2.6, bh = bw * 1.6, top = H - 0.6;
  k.cyl(0.05, 0.05, bw + 0.4, brassM, { pos: [0, top, 0.12], rot: [0, 0, 90] }, 8);
  const { canvas, ctx } = makeCanvas(400, 640);
  ctx.fillStyle = p.color ?? "#1e3a78"; ctx.fillRect(0, 0, 400, 640);
  ctx.fillStyle = "#d8b048"; ctx.fillRect(0, 0, 400, 26); ctx.fillRect(0, 0, 18, 640); ctx.fillRect(382, 0, 18, 640);
  drawCrest(ctx, 70, 120, 260, 330);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = surface(24, 30, (u, v) => {
    const x = (u - 0.5) * bw, tail = v > 0.82 ? (Math.abs(u - 0.5) < (v - 0.82) * 2.2 ? 1 : 0) : 0; void tail;
    const y = top - v * bh * (v > 0.85 ? 1 - Math.max(0, 0.18 - Math.abs(u - 0.5)) * 0.6 : 1), z = 0.12 + Math.sin(u * TAU * 2 + 0.6) * 0.07 * v + v * 0.04;
    return [x, y, z];
  });
  const banner = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide }));
  banner.castShadow = true; banner.receiveShadow = true;
  for (let i = 0; i < 16; i++) k.cyl(0.02, 0.04, 0.22, brassM, { pos: [(i / 15 - 0.5) * (bw - 0.1), top - bh * (Math.abs(i / 15 - 0.5) < 0.18 ? 1 - (0.18 - Math.abs(i / 15 - 0.5)) * 0.6 : 1) - 0.1, 0.16] }, 6);
  const g = k.build("flagStand"); g.add(banner);
  void seed;
  return { object: g, anchors: { crest: [0, top - bh * 0.45, 0.2] } };
});
/** a brass chandelier: chain, a turned stem, two tiers of curling arms with candle bulbs (glowing). Origin: the ceiling
 *  point; it hangs down by `drop` (3) */
models.add("chandelier", (p): Built => {
  const drop = p.drop ?? 3, k = new Kit(), brassM = brass(), bulb = glow("#ffd8a0", p.lit === false ? 0 : 2.2), cup = paint("#f4efe4", 0.4);
  for (let i = 0; i < Math.round(drop / 0.25); i++) k.add(new THREE.TorusGeometry(0.07, 0.02, 6, 12), brassM, { pos: [0, -0.12 - i * 0.25, 0], rot: [0, i % 2 ? 90 : 0, 0] });
  const y0 = -drop;
  k.lathe([[0, -1.2], [0.12, -1.15], [0.28, -0.95], [0.32, -0.75], [0.14, -0.55], [0.2, -0.3], [0.5, -0.1], [0.55, 0], [0.2, 0.15], [0.1, 0.5], [0.14, 0.7], [0, 0.9]], brassM, { pos: [0, y0, 0] }, 24);
  for (const [n, r, yy, s] of [[8, 1.6, -0.1, 1], [6, 0.9, 0.55, 0.7]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (s < 1 ? 0.3 : 0), c = Math.cos(a), sn = Math.sin(a);
      const pts: V3[] = [[c * 0.4 * s, y0 + yy, sn * 0.4 * s], [c * r * 0.5, y0 + yy - 0.45 * s, sn * r * 0.5], [c * r * 0.9, y0 + yy - 0.2 * s, sn * r * 0.9], [c * r, y0 + yy + 0.25 * s, sn * r]];
      k.tube(pts, 0.045 * s + 0.02, brassM, undefined, 16, 6);
      k.cyl(0.13 * s, 0.08 * s, 0.12, brassM, { pos: [c * r, y0 + yy + 0.3 * s, sn * r] }, 10);
      k.cyl(0.05, 0.05, 0.35 * s, cup, { pos: [c * r, y0 + yy + 0.5 * s, sn * r] }, 8);
      k.sphere(0.07, bulb, { pos: [c * r, y0 + yy + 0.72 * s, sn * r], scale: [1, 1.5, 1] }, 10, 8);
    }
  }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.add(new THREE.OctahedronGeometry(0.07), glassM(), { pos: [Math.cos(a) * 1.0, y0 - 0.45, Math.sin(a) * 1.0], scale: [0.6, 1.4, 0.6] }); }
  const g = k.build("chandelier"); g.traverse((o) => { o.castShadow = false; });
  return { object: g, anchors: { light: [0, y0 + 0.4, 0] } };
});
/** a brass picture light: a long hooded lamp on an arm over a painting, its underside glowing. Origin: on the wall
 *  where the arm meets it; faces +z. params: width 5, reach 0.9 */
models.add("pictureLight", (p): Built => {
  const w = p.width ?? 5, reach = p.reach ?? 0.9, k = new Kit(), brassM = brass();
  k.box([0.5, 0.35, 0.1], brassM, { pos: [0, 0, 0.05] }, 0.04);
  k.tube([[0, 0, 0.05], [0, 0.25, reach * 0.4], [0, 0.2, reach]], 0.05, brassM, undefined, 12, 6);
  k.cyl(0.14, 0.14, w, brassM, { pos: [0, 0.15, reach + 0.05], rot: [0, 0, 90] }, 14);
  k.box([w - 0.1, 0.04, 0.12], glow("#fff0d0", 1.6), { pos: [0, 0.04, reach + 0.1] });
  return { object: k.build("pictureLight"), anchors: {} };
});
/** the "RULE 1: NO SWAPS" plaque: engraved brass on a dark wooden shield, four brass screws.
 *  Origin: back centre, on the wall; faces +z. params: text, width 2.4 */
models.add("rulePlaque", (p): Built => {
  const w = p.width ?? 2.4, h = w * 0.42, k = new Kit(), m = oak("#3a2214");
  k.extrude(roundRect(w + 0.5, h + 0.5, 0.18), 0.12, m, { pos: [0, 0, 0] }, 0.04);
  const text = p.text ?? "RULE 1: NO SWAPS";
  const pm = plaqueMesh(text, w, h, "brass"); pm.position.set(0, 0, 0.2);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl(0.04, 0.04, 0.03, brass(), { pos: [sx * (w / 2 - 0.1), sy * (h / 2 - 0.08), 0.235], rot: [90, 0, 0] }, 8);
  const g = k.build("rulePlaque"); g.add(pm);
  return { object: g, anchors: { centre: [0, 0, 0.22] } };
});
const signTex = new Map<string, THREE.Texture>();
/** the official notice: cream board, red border, the crest, NOTICE, NO SWAPS in big letters, the small print */
const signTexture = (title: string, sub: string, foot: string) => {
  const key = `${title}|${sub}|${foot}`, hit = signTex.get(key); if (hit) return hit;
  const W = 1024, H = 704, { canvas, ctx } = makeCanvas(W, H), r = rng(9);
  ctx.fillStyle = "#f2ead4"; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(120,100,60,${r() * 0.05})`; ctx.fillRect(r() * W, r() * H, 2 + r() * 30, 1 + r() * 3); }
  ctx.strokeStyle = "#a82424"; ctx.lineWidth = 26; ctx.strokeRect(22, 22, W - 44, H - 44);
  ctx.strokeStyle = "#a82424"; ctx.lineWidth = 5; ctx.strokeRect(52, 52, W - 104, H - 104);
  drawCrest(ctx, W / 2 - 50, 70, 100, 126);
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#a82424"; ctx.font = `bold 58px "DejaVu Serif", serif`; ctx.fillText("NOTICE", W / 2, 262);
  ctx.fillStyle = "#1a1612"; let fs = 220; ctx.font = `bold ${fs}px "DejaVu Serif", serif`;
  while (ctx.measureText(title).width > W - 150) { fs -= 6; ctx.font = `bold ${fs}px "DejaVu Serif", serif`; }
  ctx.fillText(title, W / 2, 262 + fs * 0.95);
  ctx.fillStyle = "#2a2420"; ctx.font = `italic 44px "DejaVu Serif", serif`; ctx.fillText(sub, W / 2, 262 + fs * 0.95 + 76);
  ctx.fillStyle = "#a82424"; ctx.font = `bold 34px "DejaVu Serif", serif`; ctx.fillText(foot, W / 2, H - 84);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  signTex.set(key, t); return t;
};
/** the town's NO SWAPS notice. mount "post" (default): a painted board on a stout post with a little gabled cap,
 *  origin at the post's foot, the board's centre 4.5 up; "wall": the board in a moulded frame, origin back centre on
 *  the wall. Faces +z. params: title ("NO SWAPS"), sub, foot, width 3.2 */
models.add("noSwapsSign", (p, seed): Built => {
  const mount = p.mount ?? "post", w = p.width ?? 3.2, h = w * (704 / 1024), k = new Kit(), m = wood(p.wood ?? "#5a3a22", { dark: "#2e1c10", scale: 2, rough: 0.7, seed: seed + 1 });
  const cy = mount === "post" ? 4.5 : 0, z = mount === "post" ? 0.22 : 0.14;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: signTexture(p.title ?? "NO SWAPS", p.sub ?? "Every dragon stays with its kid.", p.foot ?? "BY ORDER OF THE MAYOR"), roughness: 0.65 }));
  face.position.set(0, cy, z + 0.001); face.receiveShadow = true;
  k.box([w + 0.36, h + 0.36, 0.16], m, { pos: [0, cy, z - 0.08] }, 0.05);                       // the frame round the board
  k.box([w + 0.04, h + 0.04, 0.1], paint("#e8dcc0", 0.8), { pos: [0, cy, z - 0.06] });
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.cyl(0.05, 0.05, 0.04, metal("#8a8478", 0.5, 0.8), { pos: [sx * (w / 2 + 0.06), cy + sy * (h / 2 + 0.06), z + 0.01], rot: [90, 0, 0] }, 8);
  if (mount === "post") {
    k.box([0.4, cy - h / 2 + 0.3, 0.4], m, { pos: [0, (cy - h / 2 + 0.3) / 2, 0] }, 0.05);
    k.box([0.3, h + 0.6, 0.3], m, { pos: [0, cy, -0.05] }, 0.04);
    const cap = new THREE.Shape(); cap.moveTo(-w / 2 - 0.4, 0); cap.lineTo(0, 0.55); cap.lineTo(w / 2 + 0.4, 0); cap.lineTo(w / 2 + 0.4, -0.12); cap.lineTo(0, 0.4); cap.lineTo(-w / 2 - 0.4, -0.12); cap.closePath();
    k.extrude(cap, 0.7, paint("#3a4a3a", 0.7), { pos: [0, cy + h / 2 + 0.2, -0.3] }, 0.02);
    k.box([0.8, 0.15, 0.8], m, { pos: [0, 0.07, 0] }, 0.03);
  }
  const g = k.build("noSwapsSign"); g.add(face);
  return { object: g, anchors: { centre: [0, cy, z] } };
});

// ================================================================ bubble cargo
/** a family of blocky townsfolk standing close together (cargo for a bubble seen from afar, where story actors would
 *  be too many): count (3; the last of 3+ is a kid), seed picks coats, skins and hair; one of them waves.
 *  Origin: floor centre; they face +z; an adult is 5 tall. Each person is a group named "rider" (pivot at the feet)
 *  and the waving arm a group named "waveArm" (pivot at the shoulder, userData.raised = its raised angle), so an
 *  effect can sway them and wave the arm (the bubbles effect does) */
models.add("familyGroup", (p, seed): Built => {
  const n = p.count ?? 3, r = rng(seed * 7 + 1), g = new THREE.Group(); g.name = "familyGroup";
  const coats = ["#c83a32", "#3a6ab0", "#e8b83a", "#3a8a5a", "#8a4ab0", "#e07030", "#f0f0f0", "#2a2a2a"], skins = ["#eab892", "#f4d3b5", "#cc8e69", "#7c5c46", "#ffcc99"];
  const hairs = ["#2a1a10", "#e8c46a", "#6a3a22", "#17120f", "#b8b4ae"], legsC = ["#2a3a5a", "#3a3a3a", "#5a4a3a", "#1e2a3a"];
  const wave = Math.floor(r() * n);
  for (let i = 0; i < n; i++) {
    const s = n > 2 && i === n - 1 ? 0.72 : 1, x = (i - (n - 1) / 2) * 1.55 + (r() - 0.5) * 0.3, z = (r() - 0.5) * 0.8, rot = (r() - 0.5) * 30;
    const coat = paint(coats[Math.floor(r() * coats.length)], 0.8), skin = paint(skins[Math.floor(r() * skins.length)], 0.7), legs = paint(legsC[Math.floor(r() * legsC.length)], 0.85), hair = paint(hairs[Math.floor(r() * hairs.length)], 0.9);
    const k = new Kit();
    for (const sx of [-0.5, 0.5]) k.box([0.95, 2, 0.95], legs, { pos: [sx, 1, 0] }, 0.08);
    k.box([2, 2, 1], coat, { pos: [0, 3, 0] }, 0.1);
    k.box([0.95, 2, 0.95], coat, { pos: [-1.5, 3, 0] }, 0.08);
    if (i !== wave) k.box([0.95, 2, 0.95], coat, { pos: [1.5, 3, 0] }, 0.08);
    k.box([1.2, 1.2, 1.2], skin, { pos: [0, 4.65, 0] }, 0.18);
    k.box([1.3, 0.35, 1.3], hair, { pos: [0, 5.3, -0.05] }, 0.12);
    const person = k.build("rider");
    if (i === wave) {
      const ak = new Kit(); ak.box([0.95, 2, 0.95], coat, { pos: [0, -1, 0] }, 0.08);
      const arm = ak.build("waveArm"); arm.position.set(1.5, 4.0, 0); arm.userData.raised = 2.8; arm.rotation.z = 2.8;
      person.add(arm);
    }
    person.position.set(x, 0, z); person.rotation.y = (rot * Math.PI) / 180; person.scale.setScalar(s);
    g.add(person);
  }
  return { object: g, anchors: {} };
});
void sstep;
