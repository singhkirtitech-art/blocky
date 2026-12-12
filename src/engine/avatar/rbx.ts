// Roblox-style characters: what real Roblox story and rant videos show, measured on their thumbnails (2026-12-08).
//   - mesh hair: chunky tapered locks with strand texture, volume well past the head, swept fringes, darker roots;
//   - classic clothing: shirt and pants textures with shading baked in (folds, seams, stitching, pockets, ribbed
//     cuffs and hems), bare skin-coloured arms under tees, sneakers;
//   - accessories: headphones, caps, beanies, glasses, bows, scarves, backpacks.
// A character uses this when its cast entry has "rbx": { ... }. The head and its animated face stay engine-drawn.
// Everything is a pure function of the definition and a seed (no Math.random): frames render identically anywhere.
import * as THREE from "three";
import { rng } from "../core/rng";

import { RBX_ACC, RBX_HAIR, RBX_PANTS, RBX_PRINTS, RBX_SHIRTS } from "./rbx-kinds";
export { RBX_ACC, RBX_HAIR, RBX_PANTS, RBX_PRINTS, RBX_SHIRTS };

export type RbxDef = {
  hair: { style: (typeof RBX_HAIR)[number]; color: string; tips?: string; seed?: number };
  shirt: { kind: (typeof RBX_SHIRTS)[number]; color: string; color2?: string; print?: (typeof RBX_PRINTS)[number]; printColor?: string; short?: boolean };
  pants: { kind: (typeof RBX_PANTS)[number]; color: string; color2?: string };
  shoes?: string;
  acc?: { kind: (typeof RBX_ACC)[number]; color?: string; color2?: string }[];
};

// ------------------------------------------------------------------------------------------------ canvas helpers
const texCache = new Map<string, THREE.Texture>();
const tex = (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
  let t = texCache.get(key);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d")!, w, h);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    texCache.set(key, t);
  }
  return t;
};
const shadeOf = (hex: string, k: number) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return "#" + c.getHexString(); };
const lighten = (hex: string, k: number) => { const c = new THREE.Color(hex); c.lerp(new THREE.Color("#ffffff"), k); return "#" + c.getHexString(); };
/** soft fold: a blurred dark stroke with a light stroke beside it, like the creases printed on Roblox clothing */
const fold = (g: CanvasRenderingContext2D, pts: [number, number][], w: number, dark = 0.3, light = 0.14) => {
  g.save();
  g.lineCap = "round"; g.lineJoin = "round";
  g.filter = `blur(${Math.max(1, w * 0.45)}px)`;
  const path = (dx: number) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y) : g.moveTo(x + dx, y))); g.stroke(); };
  g.lineWidth = w; g.strokeStyle = `rgba(0,0,0,${dark})`; path(0);
  g.lineWidth = w * 0.6; g.strokeStyle = `rgba(255,255,255,${light})`; path(w * 0.9);
  g.restore();
};
/** baked ambient occlusion toward the edges of a face */
const edges = (g: CanvasRenderingContext2D, w: number, h: number, k = 0.22, top = 0.12, bottom = 0.18) => {
  const side = (x0: number, x1: number) => { const gr = g.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, `rgba(0,0,0,${k})`); gr.addColorStop(1, "rgba(0,0,0,0)"); return gr; };
  g.fillStyle = side(0, w * 0.22); g.fillRect(0, 0, w * 0.22, h);
  g.fillStyle = side(w, w * 0.78); g.fillRect(w * 0.78, 0, w * 0.22, h);
  let gr = g.createLinearGradient(0, 0, 0, h * 0.12); gr.addColorStop(0, `rgba(0,0,0,${top})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.12);
  gr = g.createLinearGradient(0, h, 0, h * 0.85); gr.addColorStop(0, `rgba(0,0,0,${bottom})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, h * 0.85, w, h * 0.15);
};
const ribs = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, step: number) => {
  g.fillStyle = color; g.fillRect(x, y, w, h);
  g.fillStyle = "rgba(0,0,0,0.16)"; for (let i = x; i < x + w; i += step) g.fillRect(i, y, step * 0.35, h);
  g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(x, y, w, Math.max(1, h * 0.08));
};
const stitch = (g: CanvasRenderingContext2D, pts: [number, number][], color: string, w: number) => {
  g.save(); g.setLineDash([w * 2.2, w * 1.6]); g.strokeStyle = color; g.lineWidth = w;
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.restore();
};
const noise = (g: CanvasRenderingContext2D, w: number, h: number, seed: number, n: number, alpha: number, len: number, angle = 1.2) => {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, l = len * (0.5 + r());
    g.strokeStyle = r() < 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    g.lineWidth = 1 + r();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(angle) * l, y + Math.sin(angle) * l); g.stroke();
  }
};
const plaid = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c1: string, c2: string, cell: number) => {
  g.fillStyle = c1; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.globalAlpha = 0.5; g.fillStyle = c2;
  for (let i = x - cell; i < x + w + cell; i += cell) g.fillRect(i, y, cell * 0.42, h);
  for (let j = y - cell; j < y + h + cell; j += cell) g.fillRect(x, j, w, cell * 0.42);
  g.globalAlpha = 0.35; g.fillStyle = "#000"; for (let i = x - cell; i < x + w + cell; i += cell) g.fillRect(i + cell * 0.7, y, cell * 0.05, h);
  g.fillStyle = lighten(c1, 0.6); g.globalAlpha = 0.25; for (let j = y - cell; j < y + h + cell; j += cell) g.fillRect(x, j + cell * 0.7, w, cell * 0.05);
  g.restore();
};
const printShape = (g: CanvasRenderingContext2D, kind: string, cx: number, cy: number, s: number, color: string) => {
  g.save(); g.fillStyle = color; g.strokeStyle = color; g.translate(cx, cy);
  if (kind === "star") { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? s * 0.42 : s; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); }
  if (kind === "heart") { g.beginPath(); g.moveTo(0, s * 0.8); g.bezierCurveTo(-s * 1.3, -s * 0.1, -s * 0.5, -s * 1.1, 0, -s * 0.35); g.bezierCurveTo(s * 0.5, -s * 1.1, s * 1.3, -s * 0.1, 0, s * 0.8); g.fill(); }
  if (kind === "bolt") { g.beginPath(); [[0.2, -1], [-0.5, 0.1], [0, 0.1], [-0.25, 1], [0.55, -0.2], [0.05, -0.2], [0.35, -1]].forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s))); g.closePath(); g.fill(); }
  if (kind === "smile") { g.lineWidth = s * 0.16; g.beginPath(); g.arc(0, 0, s, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(-s * 0.35, -s * 0.25, s * 0.12, 0, 7); g.arc(s * 0.35, -s * 0.25, s * 0.12, 0, 7); g.fill(); g.beginPath(); g.arc(0, s * 0.05, s * 0.5, 0.2, Math.PI - 0.2); g.stroke(); }
  if (kind === "stripe") { g.fillRect(-s * 2.2, -s * 0.25, s * 4.4, s * 0.22); g.fillRect(-s * 2.2, s * 0.15, s * 4.4, s * 0.22); }
  if (kind === "number") { g.font = `900 ${s * 1.9}px Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("07", 0, 0); }
  g.restore();
};

// ------------------------------------------------------------------------------------------------ night and winter clothes
/** how far down the leg each long garment reaches (0..1 of the leg, from the hip) */
const LONG: Record<string, number> = { nightgown: 0.86, robe: 0.52, coat: 0.58, slicker: 0.6 };
const NIGHT = new Set(["pyjama", "pyjamaCheck", "nightgown", "robe", "coat", "slicker"]);
const isPj = (k: string) => k === "pyjama" || k === "pyjamaCheck";
const accOf = (d: RbxDef, kind: string) => (d.acc ?? []).find((a) => a.kind === kind);
/** the second colour of a night garment when the cast leaves it out */
const second = (kind: string, c: string) => kind === "pyjama" ? "#f4f1ea" : kind === "pyjamaCheck" ? shadeOf(c, 0.55) : kind === "nightgown" ? "#e8789a" : shadeOf(c, 0.55);
/** a cloth pattern over a rectangle, sized in studs (ppu = pixels per stud) so it matches from face to face */
const pattern = (g: CanvasRenderingContext2D, kind: string, x: number, y: number, w: number, h: number, c1: string, c2: string, ppu: number) => {
  g.fillStyle = c1; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  if (kind === "pyjama") { // a broad stripe and a pinstripe
    const per = 0.34 * ppu;
    for (let i = x - per; i < x + w + per; i += per) { g.fillStyle = c2; g.fillRect(i, y, per * 0.36, h); g.globalAlpha = 0.8; g.fillRect(i + per * 0.6, y, per * 0.07, h); g.globalAlpha = 1; }
  } else if (kind === "pyjamaCheck") { // soft bands both ways, darker where they cross, a thin line in each
    const per = 0.38 * ppu; g.fillStyle = c2; g.globalAlpha = 0.5;
    for (let i = x - per; i < x + w + per; i += per) g.fillRect(i, y, per * 0.48, h);
    for (let j = y - per; j < y + h + per; j += per) g.fillRect(x, j, w, per * 0.48);
    g.globalAlpha = 0.3; g.fillStyle = lighten(c1, 0.7);
    for (let i = x - per; i < x + w + per; i += per) g.fillRect(i + per * 0.74, y, per * 0.04, h);
    for (let j = y - per; j < y + h + per; j += per) g.fillRect(x, j + per * 0.74, w, per * 0.04);
  } else if (kind === "nightgown") { // tiny sprigs in a half-drop
    const per = 0.3 * ppu; let row = 0;
    for (let j = y - per; j < y + h + per; j += per * 0.8, row++) for (let i = x - per + (row % 2) * per * 0.5; i < x + w + per; i += per) {
      g.fillStyle = "rgba(70,130,70,0.6)"; g.beginPath(); g.ellipse(i + per * 0.1, j + per * 0.09, per * 0.08, per * 0.035, 0.6, 0, 7); g.fill();
      g.fillStyle = c2; g.beginPath(); g.arc(i, j, per * 0.08, 0, 7); g.fill();
    }
  } else if (kind === "slicker") { // shiny waxed rain cloth: broad soft sheens, a bright crisp highlight down each, a crinkle
    const per = 0.9 * ppu;
    for (let i = x - per; i < x + w + per; i += per) {
      const gr = g.createLinearGradient(i, 0, i + per, 0);
      gr.addColorStop(0, "rgba(0,0,0,0.12)"); gr.addColorStop(0.35, "rgba(255,255,255,0.16)"); gr.addColorStop(0.42, "rgba(255,255,255,0.38)"); gr.addColorStop(0.47, "rgba(255,255,255,0.14)"); gr.addColorStop(1, "rgba(0,0,0,0.12)");
      g.fillStyle = gr; g.fillRect(i, y, per, h);
    }
    g.translate(x, y); noise(g, w, h, 71, Math.round((w * h) / 260), 0.05, 7, 1.45);
  } else { // robe (soft brushed cloth) and coat (wool with a fleck)
    g.translate(x, y);
    noise(g, w, h, kind === "coat" ? 31 : 37, Math.round((w * h) / (kind === "coat" ? 90 : 160)), kind === "coat" ? 0.08 : 0.05, kind === "coat" ? 2 : 5, kind === "coat" ? 0.5 : 1.57);
  }
  g.restore();
};
/** scallops along a line (a frill or lace edge) */
const scallops = (g: CanvasRenderingContext2D, x0: number, x1: number, y: number, r: number, color: string) => {
  g.fillStyle = color;
  for (let x = x0 + r; x < x1 + r; x += r * 2) { g.beginPath(); g.arc(x, y, r, 0, Math.PI); g.fill(); }
  g.fillStyle = "rgba(0,0,0,0.25)"; for (let x = x0 + r; x < x1 + r; x += r * 2) { g.beginPath(); g.arc(x, y + r * 0.45, r * 0.18, 0, 7); g.fill(); }
};
const button = (g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => {
  g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.arc(x + r * 0.15, y + r * 0.2, r, 0, 7); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, 7); g.fill();
  g.fillStyle = "rgba(0,0,0,0.45)"; for (const [dx, dy] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { g.beginPath(); g.arc(x + dx * r, y + dy * r, r * 0.12, 0, 7); g.fill(); }
};
const poly = (g: CanvasRenderingContext2D, pts: [number, number][], fill?: string, stroke?: string, lw = 3) => {
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
};
/** knitted wool: rows of small v stitches over a colour, for mittens and hats */
const knit = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, step: number) => {
  g.fillStyle = color; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.strokeStyle = "rgba(0,0,0,0.16)"; g.lineWidth = Math.max(1, step * 0.18);
  for (let j = y; j < y + h; j += step * 0.7) for (let i = x; i < x + w; i += step) { g.beginPath(); g.moveTo(i, j); g.lineTo(i + step * 0.5, j + step * 0.5); g.lineTo(i + step, j); g.stroke(); }
  g.restore();
};

/** the front of a night garment, over its pattern (the generic creases follow) */
const nightFront = (g: CanvasRenderingContext2D, d: RbxDef, S: number) => {
  const s = d.shirt, c2 = s.color2 ?? second(s.kind, s.color), p = d.pants, X = (u: number) => u * S;
  const under = () => { if (isPj(p.kind)) pattern(g, p.kind, 0, 0, S, S, p.color, p.color2 ?? second(p.kind, p.color), S / 2); else { g.fillStyle = shadeOf(s.color, 0.32); g.fillRect(0, 0, S, S); } };
  if (isPj(s.kind)) { // open neck, a notched collar lying flat with piping, buttons down the placket, a breast pocket
    const pipe = s.printColor ?? shadeOf(c2, 0.62);
    poly(g, [[X(0.38), 0], [X(0.62), 0], [X(0.5), X(0.18)]], shadeOf(s.color, 0.35));
    for (const m of [1, -1]) {
      const fx = (u: number) => X(0.5 + m * (u - 0.5));
      const pts: [number, number][] = [[fx(0.5), X(0.18)], [fx(0.38), 0], [fx(0.2), 0], [fx(0.29), X(0.2)], [fx(0.44), X(0.26)]];
      g.save(); poly(g, pts); g.clip(); pattern(g, s.kind, 0, 0, S, S, s.color, c2, S / 2); g.restore();
      poly(g, pts, undefined, pipe, X(0.012));
      fold(g, [[fx(0.29), X(0.22)], [fx(0.44), X(0.28)]], 7, 0.35, 0.05);
    }
    g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(X(0.5) - 2, X(0.2), 4, S);
    g.fillStyle = pipe; g.fillRect(X(0.5) + 3, X(0.24), X(0.01), S);
    for (const v of [0.34, 0.5, 0.66, 0.82]) button(g, X(0.55), X(v), X(0.02), "#f2eee4");
    g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 3; g.strokeRect(X(0.64), X(0.32), X(0.17), X(0.16));
    g.fillStyle = pipe; g.fillRect(X(0.64), X(0.32), X(0.17), X(0.014));
    g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(0, X(0.95), S, X(0.05)); // the top hangs loose over the trousers
  } else if (s.kind === "nightgown") { // a pintucked yoke edged with lace, gathers below it, a ribbon bow at the neck
    const lace = s.printColor ?? "#fbf8f2", yy = (t: number) => 2 * (1 - t) * t * X(0.46), yx = (t: number) => X((1 - t) * (1 - t) * 0.1 + 2 * (1 - t) * t * 0.5 + t * t * 0.9);
    g.save(); g.beginPath(); g.moveTo(X(0.1), 0); g.quadraticCurveTo(X(0.5), X(0.92), X(0.9), 0); g.closePath(); g.fillStyle = lighten(s.color, 0.3); g.fill(); g.clip();
    g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 2; for (let x = X(0.16); x < X(0.86); x += X(0.035)) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, X(0.5)); g.stroke(); }
    g.restore();
    for (let i = 0; i <= 24; i++) { const t = i / 24, x = yx(t), y = yy(t); g.fillStyle = lace; g.beginPath(); g.arc(x, y + X(0.015), X(0.024), 0, 7); g.fill(); g.fillStyle = "rgba(0,0,0,0.18)"; g.beginPath(); g.arc(x, y + X(0.022), X(0.006), 0, 7); g.fill(); }
    for (const t of [0.2, 0.32, 0.44, 0.56, 0.68, 0.8]) fold(g, [[yx(t), yy(t) + X(0.04)], [yx(t) + (t - 0.5) * X(0.16), S]], 6, 0.16);
    g.fillStyle = shadeOf(s.color, 0.45); g.beginPath(); g.ellipse(X(0.5), 0, X(0.15), X(0.07), 0, 0, Math.PI); g.fill();
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; g.fillStyle = lace; g.beginPath(); g.arc(X(0.5) + Math.cos(a) * X(0.165), Math.sin(a) * X(0.085), X(0.02), 0, 7); g.fill(); }
    const bow = s.color2 ?? "#e8789a"; g.fillStyle = bow;
    for (const m of [-1, 1]) { g.beginPath(); g.ellipse(X(0.5) + m * X(0.045), X(0.12), X(0.045), X(0.025), m * 0.3, 0, 7); g.fill(); g.beginPath(); g.moveTo(X(0.5), X(0.12)); g.lineTo(X(0.5) + m * X(0.05), X(0.22)); g.lineTo(X(0.5) + m * X(0.025), X(0.225)); g.closePath(); g.fill(); }
    g.fillStyle = shadeOf(bow, 0.7); g.beginPath(); g.arc(X(0.5), X(0.12), X(0.016), 0, 7); g.fill();
    for (const v of [0.27, 0.33]) button(g, X(0.5), X(v), X(0.012), "#fbf6ee");
  } else if (s.kind === "robe") { // a shawl collar crossing to a tied belt, pyjamas in the V, patch pockets
    g.save(); poly(g, [[X(0.3), 0], [X(0.7), 0], [X(0.5), X(0.6)]]); g.clip(); under();
    if (isPj(p.kind)) poly(g, [[X(0.43), 0], [X(0.57), 0], [X(0.5), X(0.1)]], shadeOf(p.color, 0.35));
    g.restore();
    const lap = (pts: [number, number][]) => { poly(g, pts.map(([u, v]) => [X(u), X(v)] as [number, number]), c2); fold(g, pts.slice(0, 2).map(([u, v]) => [X(u), X(v)] as [number, number]), 6, 0.2, 0.2); };
    lap([[0.2, 0], [0.32, 0], [0.53, 0.6], [0.43, 0.6]]);
    fold(g, [[X(0.66), X(0.02)], [X(0.5), X(0.6)]], 10, 0.45, 0.05);
    lap([[0.68, 0], [0.8, 0], [0.56, 0.62], [0.45, 0.62]]);
    poly(g, [[X(0.42), X(0.68)], [X(0.5), X(0.68)], [X(0.45), S], [X(0.36), S]], c2);
    fold(g, [[X(0.36), X(0.7)], [X(0.33), S]], 8, 0.35);
    for (const u of [0.05, 0.71]) { g.fillStyle = shadeOf(s.color, 0.94); g.fillRect(X(u), X(0.74), X(0.22), X(0.18)); g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 3; g.strokeRect(X(u), X(0.74), X(0.22), X(0.18)); g.fillStyle = c2; g.fillRect(X(u), X(0.74), X(0.22), X(0.03)); }
    g.fillStyle = c2; g.fillRect(0, X(0.6), S, X(0.08)); fold(g, [[0, X(0.6)], [S, X(0.6)]], 6, 0.3); fold(g, [[0, X(0.69)], [S, X(0.69)]], 6, 0.3);
    for (const t of [[[0.24, 0.66], [0.3, 0.66], [0.28, 0.96], [0.21, 0.95]], [[0.29, 0.66], [0.35, 0.66], [0.39, 0.89], [0.33, 0.9]]] as [number, number][][]) {
      poly(g, t.map(([u, v]) => [X(u), X(v)] as [number, number]), c2, "rgba(0,0,0,0.3)", 2);
      g.fillStyle = shadeOf(c2, 0.75); g.fillRect(X(t[3][0]), X(t[3][1] - 0.03), X(t[2][0] - t[3][0]), X(0.03));
    }
    g.fillStyle = shadeOf(c2, 0.85); g.beginPath(); g.ellipse(X(0.29), X(0.64), X(0.06), X(0.05), 0, 0, 7); g.fill(); fold(g, [[X(0.25), X(0.66)], [X(0.33), X(0.66)]], 5, 0.3);
  } else if (s.kind === "coat") { // a collar and notched lapels, double-breasted with two rows of buttons, flapped pockets
    const lapel = shadeOf(s.color, 0.9), btn = s.printColor ?? shadeOf(s.color, 0.3);
    g.save(); poly(g, [[X(0.36), 0], [X(0.64), 0], [X(0.5), X(0.3)]]); g.clip(); under(); g.restore();
    g.fillStyle = c2; g.fillRect(X(0.22), 0, X(0.56), X(0.05));
    for (const m of [1, -1]) {
      const fx = (u: number) => X(0.5 + m * (u - 0.5));
      poly(g, [[fx(0.36), 0], [fx(0.5), X(0.32)], [fx(0.42), X(0.4)], [fx(0.25), X(0.16)], [fx(0.3), X(0.1)], [fx(0.22), X(0.04)], [fx(0.22), 0]], lapel, "rgba(0,0,0,0.35)", 3);
      fold(g, [[fx(0.25), X(0.17)], [fx(0.42), X(0.41)]], 7, 0.35, 0.05);
    }
    g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(X(0.66), X(0.38), X(0.012), S); fold(g, [[X(0.67), X(0.4)], [X(0.67), S]], 7, 0.25);
    for (const v of [0.44, 0.6, 0.76]) for (const u of [0.38, 0.6]) button(g, X(u), X(v), X(0.03), btn);
    for (const u of [0.08, 0.72]) { poly(g, [[X(u), X(0.8)], [X(u + 0.2), X(0.8)], [X(u + 0.2), X(0.86)], [X(u), X(0.86)]], shadeOf(s.color, 0.93), "rgba(0,0,0,0.35)", 3); fold(g, [[X(u), X(0.87)], [X(u + 0.2), X(0.87)]], 5, 0.3); }
  } else if (s.kind === "slicker") { // a corduroy stand collar, a yoke, a storm flap closed with toggles on rope loops, flap pockets
    slickerToggles(g, s, S, 0, [0.3, 0.52, 0.74]);
    g.fillStyle = c2; g.fillRect(X(0.2), 0, X(0.6), X(0.07)); ribs(g, X(0.2), 0, X(0.6), X(0.07), shadeOf(c2, 0.9), X(0.02));
    g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(X(0.2), X(0.07), X(0.6), X(0.008));
    stitch(g, [[0, X(0.2)], [S, X(0.2)]], "rgba(0,0,0,0.3)", 2); fold(g, [[0, X(0.21)], [S, X(0.21)]], 4, 0.15);
    for (const u of [0.06, 0.72]) { poly(g, [[X(u), X(0.78)], [X(u + 0.22), X(0.78)], [X(u + 0.22), X(0.85)], [X(u), X(0.85)]], shadeOf(s.color, 0.9), "rgba(0,0,0,0.38)", 3); stitch(g, [[X(u + 0.01), X(0.84)], [X(u + 0.21), X(0.84)]], "rgba(0,0,0,0.3)", 2); }
  }
};
/** the slicker's storm flap down the front and its toggles: wooden pegs with a dark groove, held by rope loops (y0 = where
 *  the face starts in the run, rows = where the toggles sit, as fractions of S) */
const slickerToggles = (g: CanvasRenderingContext2D, s: Shirt, S: number, y0: number, rows: number[]) => {
  const X = (u: number) => u * S, tog = s.printColor ?? "#e8d0a0";
  g.fillStyle = shadeOf(s.color, 0.92); g.fillRect(X(0.44), y0, X(0.13), S);
  g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(X(0.565), y0, X(0.012), S); fold(g, [[X(0.575), y0], [X(0.575), S]], 7, 0.3);
  g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(X(0.445), y0, X(0.008), S);
  for (const v of rows) {
    g.strokeStyle = "#2a2622"; g.lineWidth = X(0.014); g.beginPath(); g.moveTo(X(0.4), X(v) - X(0.012)); g.lineTo(X(0.6), X(v) - X(0.012)); g.moveTo(X(0.4), X(v) + X(0.012)); g.lineTo(X(0.6), X(v) + X(0.012)); g.stroke();
    g.fillStyle = "rgba(0,0,0,0.35)"; g.beginPath(); g.ellipse(X(0.505), X(v) + X(0.012), X(0.09), X(0.03), 0, 0, 7); g.fill();
    g.fillStyle = tog; g.beginPath(); g.ellipse(X(0.5), X(v), X(0.09), X(0.028), 0, 0, 7); g.fill();
    g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(X(0.42), X(v) - X(0.004), X(0.16), X(0.008));
    g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.ellipse(X(0.47), X(v) - X(0.012), X(0.04), X(0.008), 0, 0, 7); g.fill();
  }
};
/** the back of a night garment */
const nightBack = (g: CanvasRenderingContext2D, s: Shirt, S: number) => {
  const c2 = s.color2 ?? second(s.kind, s.color), X = (u: number) => u * S;
  if (isPj(s.kind)) { poly(g, [[X(0.22), 0], [X(0.78), 0], [X(0.74), X(0.06)], [X(0.26), X(0.06)]], shadeOf(s.color, 0.85), s.printColor ?? shadeOf(c2, 0.62), 4); g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(0, X(0.95), S, X(0.05)); }
  if (s.kind === "nightgown") { g.fillStyle = lighten(s.color, 0.3); g.fillRect(0, 0, S, X(0.18)); scallops(g, 0, S, X(0.18), X(0.022), s.printColor ?? "#fbf8f2"); for (const u of [0.2, 0.4, 0.6, 0.8]) fold(g, [[X(u), X(0.22)], [X(u + (u - 0.5) * 0.1), S]], 6, 0.15); }
  if (s.kind === "robe") {
    poly(g, [[X(0.24), 0], [X(0.76), 0], [X(0.7), X(0.08)], [X(0.3), X(0.08)]], c2);
    g.fillStyle = c2; g.fillRect(0, X(0.6), S, X(0.08)); fold(g, [[0, X(0.69)], [S, X(0.69)]], 6, 0.3);
    for (const u of [0.15, 0.85]) { g.fillStyle = shadeOf(s.color, 0.85); g.fillRect(X(u - 0.02), X(0.585), X(0.04), X(0.11)); }
    fold(g, [[X(0.5), X(0.7)], [X(0.5), S]], 9, 0.3);
  }
  if (s.kind === "slicker") { // the collar, a yoke with a pleat under it, a vent
    g.fillStyle = c2; g.fillRect(X(0.2), 0, X(0.6), X(0.07)); ribs(g, X(0.2), 0, X(0.6), X(0.07), shadeOf(c2, 0.9), X(0.02));
    stitch(g, [[0, X(0.24)], [S, X(0.24)]], "rgba(0,0,0,0.3)", 2); fold(g, [[0, X(0.25)], [S, X(0.25)]], 5, 0.2);
    fold(g, [[X(0.5), X(0.26)], [X(0.5), S]], 8, 0.3);
  }
  if (s.kind === "coat") {
    g.fillStyle = c2; g.fillRect(X(0.2), 0, X(0.6), X(0.07));
    g.fillStyle = shadeOf(s.color, 0.88); g.fillRect(X(0.25), X(0.6), X(0.5), X(0.06)); g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 3; g.strokeRect(X(0.25), X(0.6), X(0.5), X(0.06));
    for (const u of [0.28, 0.72]) button(g, X(u), X(0.63), X(0.018), shadeOf(s.color, 0.3));
    fold(g, [[X(0.5), X(0.7)], [X(0.5), S]], 8, 0.3);
  }
};
/** the cuff of a night garment's sleeve */
const nightCuff = (g: CanvasRenderingContext2D, s: Shirt, W: number, H: number) => {
  const c2 = s.color2 ?? second(s.kind, s.color);
  if (isPj(s.kind)) { g.fillStyle = shadeOf(s.color, 0.85); g.fillRect(0, H * 0.88, W, H * 0.06); g.fillStyle = s.printColor ?? shadeOf(c2, 0.62); g.fillRect(0, H * 0.88, W, H * 0.012); fold(g, [[0, H * 0.87], [W, H * 0.87]], 5, 0.25); }
  if (s.kind === "nightgown") { g.fillStyle = lighten(s.color, 0.25); g.fillRect(0, H * 0.86, W, H * 0.05); scallops(g, 0, W, H * 0.91, W * 0.06, s.printColor ?? "#fbf8f2"); fold(g, [[0, H * 0.855], [W, H * 0.855]], 5, 0.3); }
  if (s.kind === "robe") { g.fillStyle = c2; g.fillRect(0, H * 0.78, W, H * 0.13); fold(g, [[0, H * 0.775], [W, H * 0.78]], 7, 0.4); g.fillStyle = "rgba(255,255,255,0.15)"; g.fillRect(0, H * 0.79, W, H * 0.015); }
  if (s.kind === "slicker") { g.fillStyle = shadeOf(s.color, 0.86); g.fillRect(0, H * 0.82, W, H * 0.08); g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(0, H * 0.82, W, H * 0.008); g.fillStyle = shadeOf(s.color, 0.8); g.fillRect(W * 0.55, H * 0.83, W * 0.3, H * 0.04); button(g, W * 0.78, H * 0.85, W * 0.035, shadeOf(s.color, 0.4)); }
  if (s.kind === "coat") { g.fillStyle = shadeOf(s.color, 0.85); g.fillRect(0, H * 0.8, W, H * 0.1); g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(0, H * 0.8, W, H * 0.008); for (const u of [0.3, 0.6]) button(g, W * u, H * 0.85, W * 0.05, shadeOf(s.color, 0.3)); }
};
/** the leg textures also depend on a long garment over them and on boots or slippers (only then: keys stay as before) */
const legExtra = (d: RbxDef) => {
  const f = [accOf(d, "boots"), accOf(d, "slippers"), accOf(d, "wellies")].filter(Boolean);
  return (LONG[d.shirt.kind] ? JSON.stringify(d.shirt) : "") + (f.length ? JSON.stringify(f) : "");
};
/** a long garment hanging over the leg (nightgown to the ankle, dressing gown and coat to the knee) */
const longHem = (g: CanvasRenderingContext2D, d: RbxDef, skin: string, face: string, left: boolean, W: number, H: number) => {
  const s = d.shirt, hem = LONG[s.kind], p = d.pants, c2 = s.color2 ?? second(s.kind, s.color);
  if (s.kind === "nightgown" && !isPj(p.kind)) { g.fillStyle = skin; g.fillRect(0, H * hem, W, H * (0.88 - hem)); } // bare ankles
  const gr = g.createLinearGradient(0, H * hem, 0, H * (hem + 0.07)); gr.addColorStop(0, "rgba(0,0,0,0.38)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, H * hem, W, H * 0.07);
  shirtBase(g, s, 0, 0, W, H * hem, W);
  g.save(); if (left) { g.translate(W, 0); g.scale(-1, 1); } // drawn for the right leg (its inner edge at x = W)
  const parting = (from: number, to: number) => { // the front edges part toward the hem, showing what is under it
    g.save(); poly(g, [[W, H * from], [W, H * hem], [W * to, H * hem]]); g.clip();
    if (isPj(p.kind)) pattern(g, p.kind, 0, 0, W, H, p.color, p.color2 ?? second(p.kind, p.color), W); else { g.fillStyle = p.color; g.fillRect(0, 0, W, H); }
    g.restore();
  };
  if (s.kind === "robe") {
    if (face === "front") { parting(0.12, 0.7); g.strokeStyle = c2; g.lineWidth = W * 0.11; g.beginPath(); g.moveTo(W * 1.0, H * 0.1); g.lineTo(W * 0.67, H * hem); g.stroke(); fold(g, [[W * 0.9, H * 0.12], [W * 0.6, H * hem]], 6, 0.3); }
    g.fillStyle = shadeOf(s.color, 0.8); g.fillRect(0, H * (hem - 0.025), W, H * 0.025);
    fold(g, [[W * 0.3, 0], [W * 0.22, H * hem]], 7, 0.22); if (face !== "front") fold(g, [[W * 0.72, H * 0.05], [W * 0.78, H * hem]], 6, 0.2);
  }
  if (s.kind === "coat") {
    if (face === "front") { parting(0.28, 0.84); g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(W * 0.84, 0, W * 0.03, H * 0.3); fold(g, [[W * 0.86, 0], [W * 0.84, H * hem]], 6, 0.25); }
    if (face === "back") { g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(W * 0.95, H * 0.22, W * 0.03, H * (hem - 0.22)); fold(g, [[W * 0.92, H * 0.2], [W * 0.92, H * hem]], 6, 0.3); }
    if (face === "outer") { g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(W * 0.48, 0, W * 0.04, H * hem); }
    g.fillStyle = shadeOf(s.color, 0.8); g.fillRect(0, H * (hem - 0.02), W, H * 0.02);
    stitch(g, [[0, H * (hem - 0.04)], [W, H * (hem - 0.04)]], "rgba(0,0,0,0.3)", 2);
    fold(g, [[W * 0.25, H * 0.05], [W * 0.2, H * hem]], 7, 0.2);
  }
  if (s.kind === "slicker") {
    if (face === "front") { g.fillStyle = shadeOf(s.color, 0.92); g.fillRect(W * 0.88, 0, W * 0.12, H * hem); g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(W * 0.86, 0, W * 0.025, H * hem); fold(g, [[W * 0.86, 0], [W * 0.84, H * hem]], 6, 0.25); }
    if (face === "back") { g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(W * 0.96, H * 0.25, W * 0.03, H * (hem - 0.25)); }
    g.fillStyle = shadeOf(s.color, 0.82); g.fillRect(0, H * (hem - 0.03), W, H * 0.03);
    stitch(g, [[0, H * (hem - 0.05)], [W, H * (hem - 0.05)]], "rgba(0,0,0,0.3)", 2);
    fold(g, [[W * 0.3, H * 0.04], [W * 0.24, H * hem]], 7, 0.22); fold(g, [[W * 0.62, H * 0.06], [W * 0.66, H * hem]], 6, 0.18);
  }
  if (s.kind === "nightgown") {
    for (const u of [0.2, 0.5, 0.8]) fold(g, [[W * u, 0], [W * (u + 0.06), H * hem]], 6, 0.16);
    g.fillStyle = lighten(s.color, 0.25); g.fillRect(0, H * (hem - 0.045), W, H * 0.045);
    scallops(g, 0, W, H * hem, W * 0.06, s.printColor ?? "#fbf8f2");
  }
  g.restore();
};
/** boots (a fur cuff spilling over the top, laces, a tread sole) or slippers (felt, a fur trim, a pompom) */
const footwear = (g: CanvasRenderingContext2D, a: NonNullable<RbxDef["acc"]>[number], face: string, W: number, H: number) => {
  if (a.kind === "wellies") { wellies(g, a, face, W, H); return; }
  const boots = a.kind === "boots", c = a.color ?? (boots ? "#5a3a24" : "#7a2a3a"), fur = a.color2 ?? "#efe6d6";
  const top = boots ? 0.66 : 0.885;
  g.fillStyle = c; g.fillRect(0, H * top, W, H * (1 - top));
  const sh = g.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, "rgba(0,0,0,0.15)"); sh.addColorStop(0.45, "rgba(255,255,255,0.12)"); sh.addColorStop(1, "rgba(0,0,0,0.15)");
  g.fillStyle = sh; g.fillRect(0, H * top, W, H * (1 - top));
  if (!boots) { g.save(); g.translate(0, H * top); noise(g, W, H * (1 - top), 51, 120, 0.06, 3, 0.3); g.restore(); }
  if (boots) {
    fold(g, [[W * 0.1, H * 0.85], [W * 0.9, H * 0.87]], 5, 0.3); fold(g, [[W * 0.2, H * 0.78], [W * 0.7, H * 0.8]], 4, 0.2);
    if (face === "front") {
      g.strokeStyle = shadeOf(c, 0.4); g.lineWidth = 3;
      for (let v = 0.73; v < 0.9; v += 0.04) { g.beginPath(); g.moveTo(W * 0.35, H * v); g.lineTo(W * 0.65, H * (v + 0.03)); g.moveTo(W * 0.65, H * v); g.lineTo(W * 0.35, H * (v + 0.03)); g.stroke(); }
      g.fillStyle = shadeOf(c, 0.75); g.fillRect(0, H * 0.925, W, H * 0.03);
    }
  }
  // the fur cuff or trim, fluffy along its edge
  const f0 = boots ? top - 0.035 : top - 0.012, fh = boots ? 0.07 : 0.03;
  g.fillStyle = fur; g.fillRect(0, H * f0, W, H * fh);
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.arc(W * (i / 8), H * (f0 + fh), W * (boots ? 0.06 : 0.04), 0, 7); g.fill(); }
  g.save(); g.translate(0, H * f0); noise(g, W, H * fh, 53, 60, 0.1, 3, 1.57); g.restore();
  if (!boots && face === "front") { g.fillStyle = fur; g.beginPath(); g.arc(W * 0.5, H * 0.925, W * 0.09, 0, 7); g.fill(); g.fillStyle = "rgba(0,0,0,0.15)"; g.beginPath(); g.arc(W * 0.53, H * 0.935, W * 0.05, 0, 7); g.fill(); }
  g.fillStyle = boots ? "#2a2420" : "#3a2a20"; g.fillRect(0, H * (boots ? 0.955 : 0.97), W, H * (boots ? 0.045 : 0.03));
  if (boots) { g.fillStyle = "rgba(255,255,255,0.12)"; for (let i = 0; i < 6; i++) g.fillRect(W * (0.05 + i * 0.17), H * 0.975, W * 0.08, H * 0.01); }
};

/** rubber wellington boots: tall and glossy, a band round the top, a heel and a ribbed sole */
const wellies = (g: CanvasRenderingContext2D, a: NonNullable<RbxDef["acc"]>[number], face: string, W: number, H: number) => {
  const c = a.color ?? "#2e5a3a", band = a.color2 ?? shadeOf(c, 0.75), top = 0.6;
  g.fillStyle = c; g.fillRect(0, H * top, W, H * (1 - top));
  const sh = g.createLinearGradient(0, 0, W, 0);
  sh.addColorStop(0, "rgba(0,0,0,0.25)"); sh.addColorStop(0.3, "rgba(255,255,255,0.12)"); sh.addColorStop(0.38, "rgba(255,255,255,0.45)"); sh.addColorStop(0.44, "rgba(255,255,255,0.12)"); sh.addColorStop(1, "rgba(0,0,0,0.28)");
  g.fillStyle = sh; g.fillRect(0, H * top, W, H * (1 - top));
  g.fillStyle = band; g.fillRect(0, H * top, W, H * 0.04); g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(0, H * (top + 0.04), W, H * 0.006);
  fold(g, [[W * 0.15, H * 0.8], [W * 0.85, H * 0.82]], 4, 0.25);
  if (face === "outer") { g.fillStyle = shadeOf(c, 0.7); g.fillRect(W * 0.12, H * 0.66, W * 0.1, H * 0.12); }
  if (face === "front") { g.fillStyle = "rgba(0,0,0,0.18)"; g.beginPath(); g.ellipse(W * 0.5, H * 0.95, W * 0.42, H * 0.04, 0, Math.PI, 0); g.fill(); }
  g.fillStyle = "#1e1c1a"; g.fillRect(0, H * 0.96, W, H * 0.04);
  g.fillStyle = "rgba(255,255,255,0.1)"; for (let i = 0; i < 7; i++) g.fillRect(W * (0.04 + i * 0.14), H * 0.968, W * 0.07, H * 0.012);
};
/** a tweed for the flat cap: a herringbone of two colours with flecks */
const tweedTex = (c: string, b: string) => tex("tweed" + c + b, 256, 256, (g, W, H) => {
  g.fillStyle = c; g.fillRect(0, 0, W, H);
  g.strokeStyle = b; g.lineWidth = 2;
  for (let x = 0; x < W; x += 12) for (let y = 0; y < H; y += 8) { const up = Math.floor(x / 12) % 2 === 0; g.beginPath(); g.moveTo(x, y + (up ? 6 : 0)); g.lineTo(x + 12, y + (up ? 0 : 6)); g.stroke(); }
  noise(g, W, H, 91, 900, 0.12, 2, 0.3);
});

// ------------------------------------------------------------------------------------------------ shirts
type Shirt = RbxDef["shirt"];
const shirtBase = (g: CanvasRenderingContext2D, s: Shirt, x: number, y: number, w: number, h: number, ppu = w / 2) => {
  if (s.kind === "flannel") plaid(g, x, y, w, h, s.color, s.color2 ?? shadeOf(s.color, 0.35), w * 0.16);
  else if (NIGHT.has(s.kind)) pattern(g, s.kind, x, y, w, h, s.color, s.color2 ?? second(s.kind, s.color), ppu);
  else { g.fillStyle = s.color; g.fillRect(x, y, w, h); }
  if (s.kind === "sweater" || s.kind === "cardigan") { // knit: rows of small v marks
    g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = Math.max(1, w * 0.006);
    for (let j = y; j < y + h; j += w * 0.035) for (let i = x; i < x + w; i += w * 0.05) { g.beginPath(); g.moveTo(i, j); g.lineTo(i + w * 0.025, j + w * 0.02); g.lineTo(i + w * 0.05, j); g.stroke(); }
  }
};
/** torso front, 2 x 2 studs */
export const rbxTorsoFront = (d: RbxDef) => tex("rtf" + JSON.stringify(d.shirt) + JSON.stringify(d.pants), 512, 512, (g, S) => {
  const s = d.shirt, dark = shadeOf(s.color, 0.6);
  shirtBase(g, s, 0, 0, S, S);
  if (s.kind === "flannel" || s.kind === "cardigan") { // open over an undershirt
    const under = s.kind === "flannel" ? (s.printColor ?? "#eeeeee") : (s.color2 ?? "#f1ece4");
    g.fillStyle = under; g.fillRect(0.34 * S, 0, 0.32 * S, S);
    if (s.print && s.print !== "none") printShape(g, s.print, 0.5 * S, 0.45 * S, 0.07 * S, "#2a2a2e");
    fold(g, [[0.34 * S, 0], [0.33 * S, S]], 10, 0.45, 0.1); fold(g, [[0.66 * S, 0], [0.67 * S, S]], 10, 0.45, 0.1);
    g.fillStyle = shadeOf(s.color, 0.8); // collar flaps
    for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(0.5 * S + sx * 0.16 * S, 0); g.lineTo(0.5 * S + sx * 0.34 * S, 0); g.lineTo(0.5 * S + sx * 0.2 * S, 0.2 * S); g.closePath(); g.fill(); }
    g.fillStyle = s.kind === "flannel" ? "#e8e2d4" : (s.color2 ? shadeOf(s.color2, 0.7) : "#c9a24a");
    for (const v of [0.3, 0.48, 0.66, 0.84]) { g.beginPath(); g.arc(0.3 * S, v * S, 0.016 * S, 0, 7); g.fill(); }
    if (s.kind === "flannel") { g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 3; g.strokeRect(0.08 * S, 0.24 * S, 0.17 * S, 0.15 * S); } // chest pocket
    else for (const u of [0.06, 0.74]) { g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 3; g.strokeRect(u * S, 0.66 * S, 0.2 * S, 0.17 * S); }
  }
  if (s.kind === "tee" || s.kind === "blouse") {
    g.fillStyle = dark; g.beginPath(); g.ellipse(0.5 * S, 0, 0.17 * S, 0.075 * S, 0, 0, Math.PI); g.fill();       // neck hole shadow
    g.strokeStyle = shadeOf(s.color, 0.75); g.lineWidth = 0.022 * S; g.beginPath(); g.ellipse(0.5 * S, 0, 0.19 * S, 0.095 * S, 0, 0, Math.PI); g.stroke();
    if (s.print && s.print !== "none") printShape(g, s.print, 0.5 * S, 0.44 * S, 0.12 * S, s.printColor ?? "#ffffff");
    if (s.kind === "blouse") { g.fillStyle = "#ffffff"; for (const v of [0.22, 0.36, 0.5]) { g.beginPath(); g.arc(0.5 * S, v * S, 0.012 * S, 0, 7); g.fill(); } }
  }
  if (s.kind === "hoodie") {
    // the hood folded around the neck: a thick rim with its inside showing
    g.fillStyle = shadeOf(s.color, 0.55); g.beginPath(); g.ellipse(0.5 * S, 0, 0.21 * S, 0.17 * S, 0, 0, Math.PI); g.fill();
    g.strokeStyle = lighten(s.color, 0.12); g.lineWidth = 0.05 * S; g.beginPath(); g.ellipse(0.5 * S, 0, 0.25 * S, 0.2 * S, 0, 0, Math.PI); g.stroke();
    fold(g, [[0.25 * S, 0.02 * S], [0.36 * S, 0.2 * S], [0.5 * S, 0.24 * S], [0.64 * S, 0.2 * S], [0.75 * S, 0.02 * S]], 8, 0.35, 0.12);
    g.strokeStyle = s.color2 ?? "#f4f4f4"; g.lineWidth = 0.016 * S; // drawstrings with aglets
    for (const [u0, u1] of [[0.44, 0.42], [0.56, 0.585]]) { g.beginPath(); g.moveTo(u0 * S, 0.17 * S); g.quadraticCurveTo(u0 * S, 0.33 * S, u1 * S, 0.46 * S); g.stroke(); g.fillStyle = "#cfcfcf"; g.fillRect(u1 * S - 0.012 * S, 0.46 * S, 0.024 * S, 0.05 * S); }
    if (s.print && s.print !== "none") printShape(g, s.print, 0.5 * S, 0.5 * S, 0.075 * S, s.printColor ?? "#ffffff");
    g.fillStyle = shadeOf(s.color, 0.88); g.beginPath(); g.moveTo(0.24 * S, 0.62 * S); g.lineTo(0.76 * S, 0.62 * S); g.lineTo(0.84 * S, 0.89 * S); g.lineTo(0.16 * S, 0.89 * S); g.closePath(); g.fill(); // kangaroo pocket
    g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 3; g.stroke();
    fold(g, [[0.17 * S, 0.66 * S], [0.24 * S, 0.88 * S]], 7, 0.35); fold(g, [[0.83 * S, 0.66 * S], [0.76 * S, 0.88 * S]], 7, 0.35);
    ribs(g, 0, 0.9 * S, S, 0.1 * S, shadeOf(s.color, 0.92), 0.02 * S);
  }
  if (s.kind === "jacket") {
    const trim = s.color2 ?? "#222226";
    ribs(g, 0.34 * S, 0, 0.32 * S, 0.06 * S, trim, 0.02 * S);
    g.fillStyle = "#c8c8cc"; g.fillRect(0.495 * S, 0.06 * S, 0.01 * S, 0.84 * S);
    g.fillStyle = "rgba(0,0,0,0.35)"; for (let v = 0.07; v < 0.9; v += 0.018) g.fillRect(0.485 * S, v * S, 0.03 * S, 0.004 * S);
    g.fillStyle = "#d8d8dc"; g.fillRect(0.48 * S, 0.12 * S, 0.04 * S, 0.06 * S); // zip pull
    for (const sx of [-1, 1]) { g.strokeStyle = "rgba(0,0,0,0.4)"; g.lineWidth = 5; g.beginPath(); g.moveTo(0.5 * S + sx * 0.2 * S, 0.58 * S); g.lineTo(0.5 * S + sx * 0.32 * S, 0.78 * S); g.stroke(); }
    if (s.print && s.print !== "none") printShape(g, s.print, 0.72 * S, 0.27 * S, 0.06 * S, s.printColor ?? "#ffffff");
    ribs(g, 0, 0.9 * S, S, 0.1 * S, trim, 0.02 * S);
  }
  if (s.kind === "sweater") {
    ribs(g, 0.3 * S, 0, 0.4 * S, 0.07 * S, shadeOf(s.color, 0.85), 0.018 * S);
    for (const u of [0.3, 0.5, 0.7]) { g.strokeStyle = "rgba(0,0,0,0.14)"; g.lineWidth = 0.03 * S; g.beginPath(); for (let v = 0.1; v < 0.9; v += 0.06) { g.moveTo((u - 0.02) * S, v * S); g.lineTo((u + 0.02) * S, (v + 0.03) * S); g.moveTo((u + 0.02) * S, v * S); g.lineTo((u - 0.02) * S, (v + 0.03) * S); } g.stroke(); }
    if (s.print && s.print !== "none") printShape(g, s.print, 0.5 * S, 0.47 * S, 0.1 * S, s.printColor ?? "#ffffff");
    ribs(g, 0, 0.9 * S, S, 0.1 * S, shadeOf(s.color, 0.85), 0.018 * S);
  }
  if (NIGHT.has(s.kind)) nightFront(g, d, S);
  // creases from the armpits and at the waist, like the printed shading on Roblox shirts
  fold(g, [[0.02 * S, 0.12 * S], [0.2 * S, 0.3 * S], [0.3 * S, 0.36 * S]], 9, 0.28);
  fold(g, [[0.98 * S, 0.12 * S], [0.8 * S, 0.3 * S], [0.7 * S, 0.36 * S]], 9, 0.28);
  fold(g, [[0.1 * S, 0.78 * S], [0.22 * S, 0.86 * S]], 7, 0.2); fold(g, [[0.9 * S, 0.8 * S], [0.78 * S, 0.87 * S]], 7, 0.2);
  if ((s.kind === "tee" || s.kind === "blouse") && (d.pants.kind === "jeans" || d.pants.kind === "slacks" || d.pants.kind === "cargo")) { // belt
    g.fillStyle = "#2e241e"; g.fillRect(0, 0.92 * S, S, 0.08 * S);
    g.strokeStyle = "#b9b9be"; g.lineWidth = 6; g.strokeRect(0.45 * S, 0.925 * S, 0.1 * S, 0.07 * S);
  } else if (s.kind === "tee" || s.kind === "blouse") { g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, 0.95 * S, S, 0.05 * S); }
  edges(g, S, S);
});
/** torso back, 2 x 2 studs */
export const rbxTorsoBack = (d: RbxDef) => tex("rtb" + JSON.stringify(d.shirt), 512, 512, (g, S) => {
  const s = d.shirt;
  shirtBase(g, s, 0, 0, S, S);
  if (s.kind === "hoodie") { // the hood hanging down the back
    g.fillStyle = shadeOf(s.color, 0.93); g.beginPath(); g.moveTo(0.18 * S, 0); g.quadraticCurveTo(0.2 * S, 0.5 * S, 0.5 * S, 0.55 * S); g.quadraticCurveTo(0.8 * S, 0.5 * S, 0.82 * S, 0); g.closePath(); g.fill();
    fold(g, [[0.2 * S, 0.05 * S], [0.25 * S, 0.4 * S], [0.5 * S, 0.53 * S], [0.75 * S, 0.4 * S], [0.8 * S, 0.05 * S]], 12, 0.4, 0.15);
    fold(g, [[0.5 * S, 0.1 * S], [0.5 * S, 0.45 * S]], 8, 0.25);
    ribs(g, 0, 0.9 * S, S, 0.1 * S, shadeOf(s.color, 0.92), 0.02 * S);
  } else if (s.kind === "jacket" || s.kind === "sweater") ribs(g, 0, 0.9 * S, S, 0.1 * S, s.kind === "jacket" ? (s.color2 ?? "#222226") : shadeOf(s.color, 0.85), 0.02 * S);
  else { fold(g, [[0.1 * S, 0.12 * S], [0.5 * S, 0.18 * S], [0.9 * S, 0.12 * S]], 8, 0.18); }
  if (NIGHT.has(s.kind)) nightBack(g, s, S);
  fold(g, [[0.35 * S, 0.6 * S], [0.42 * S, 0.85 * S]], 7, 0.18); fold(g, [[0.66 * S, 0.62 * S], [0.6 * S, 0.86 * S]], 7, 0.18);
  edges(g, S, S);
});
/** torso side, 1 wide x 2 tall */
export const rbxTorsoSide = (d: RbxDef) => tex("rts" + JSON.stringify(d.shirt), 256, 512, (g, W, H) => {
  const s = d.shirt;
  shirtBase(g, s, 0, 0, W, H, W);
  g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(W * 0.48, 0, W * 0.04, H); // side seam
  if (s.kind === "robe") { g.fillStyle = s.color2 ?? second("robe", s.color); g.fillRect(0, H * 0.6, W, H * 0.08); fold(g, [[0, H * 0.69], [W, H * 0.69]], 6, 0.3); }
  if (s.kind === "coat") { g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(W * 0.2, H * 0.74, W * 0.5, H * 0.012); g.fillStyle = shadeOf(s.color, 0.85); g.fillRect(W * 0.2, H * 0.7, W * 0.5, H * 0.04); }
  fold(g, [[W * 0.2, H * 0.1], [W * 0.35, H * 0.45]], 8, 0.22); fold(g, [[W * 0.75, H * 0.55], [W * 0.62, H * 0.85]], 8, 0.2);
  if (s.kind === "hoodie" || s.kind === "jacket" || s.kind === "sweater") ribs(g, 0, H * 0.9, W, H * 0.1, s.kind === "jacket" ? (s.color2 ?? "#222226") : shadeOf(s.color, 0.9), W * 0.04);
  edges(g, W, H, 0.18);
});
/** one arm, all four sides (1 wide x 2 tall, v = 0 at the shoulder) */
export const rbxArm = (d: RbxDef, skin: string) => tex("rar" + JSON.stringify(d.shirt) + skin + (accOf(d, "mittens") ? JSON.stringify(accOf(d, "mittens")) : ""), 128, 256, (g, W, H) => {
  const s = d.shirt, short = s.short ?? (s.kind === "tee" || s.kind === "blouse");
  g.fillStyle = skin; g.fillRect(0, 0, W, H);
  const sl = short ? 0.36 : 1;
  shirtBase(g, s, 0, 0, W, H * sl, W);
  if (short) {
    g.fillStyle = shadeOf(s.color, 0.8); g.fillRect(0, H * (sl - 0.035), W, H * 0.035);
    const gr = g.createLinearGradient(0, H * sl, 0, H * (sl + 0.08)); gr.addColorStop(0, "rgba(0,0,0,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, H * sl, W, H * 0.08);
    fold(g, [[W * 0.15, H * 0.2], [W * 0.5, H * 0.27]], 6, 0.2);
  } else {
    fold(g, [[W * 0.1, H * 0.46], [W * 0.55, H * 0.5], [W * 0.9, H * 0.47]], 7, 0.3); // elbow creases
    fold(g, [[W * 0.2, H * 0.55], [W * 0.75, H * 0.58]], 6, 0.22);
    fold(g, [[W * 0.3, H * 0.08], [W * 0.45, H * 0.3]], 6, 0.18);
    const cuff = s.kind === "jacket" ? (s.color2 ?? "#222226") : s.kind === "flannel" ? null : shadeOf(s.color, 0.88);
    if (NIGHT.has(s.kind)) nightCuff(g, s, W, H);
    else if (cuff && s.kind !== "blouse") ribs(g, 0, H * 0.88, W, H * 0.12, cuff, W * 0.06);
    else { g.fillStyle = "rgba(0,0,0,0.22)"; g.fillRect(0, H * 0.9, W, H * 0.02); }
  }
  const mit = accOf(d, "mittens");
  if (mit) { // knitted mittens over the hands, a ribbed cuff, a band of the second colour
    const mc = mit.color ?? "#c8323a", m2 = mit.color2 ?? "#f2ead8";
    knit(g, 0, H * 0.8, W, H * 0.2, mc, W * 0.1);
    g.fillStyle = m2; g.fillRect(0, H * 0.9, W, H * 0.025);
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(W * (0.1 + i * 0.2), H * 0.875, W * 0.025, 0, 7); g.fill(); }
    ribs(g, 0, H * 0.78, W, H * 0.05, shadeOf(mc, 0.85), W * 0.06);
    fold(g, [[W * 0.1, H * 0.96], [W * 0.9, H * 0.97]], 5, 0.2);
  }
  const gr = g.createLinearGradient(0, 0, 0, H * 0.1); gr.addColorStop(0, "rgba(0,0,0,0.25)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, W, H * 0.1);
  edges(g, W, H, 0.16, 0, 0.1);
});

// ------------------------------------------------------------------------------------------------ pants
/** one leg face. face: "front" | "back" | "outer" | "inner"; mirrored for the left leg */
export const rbxLeg = (d: RbxDef, skin: string, face: "front" | "back" | "outer" | "inner", left: boolean) =>
  tex("rlg" + JSON.stringify(d.pants) + (d.shoes ?? "") + skin + face + left + legExtra(d), 128, 256, (g, W, H) => {
    const p = d.pants, shoe = d.shoes ?? "#f2f2f2";
    const len = p.kind === "shorts" ? 0.45 : p.kind === "skirt" ? 0.5 : 0.88;
    g.fillStyle = p.kind === "skirt" ? (p.color2 ?? skin) : skin; g.fillRect(0, 0, W, H);
    g.fillStyle = p.color; g.fillRect(0, 0, W, H * len);
    if (p.kind === "jeans") { noise(g, W, H * len, 11 + (left ? 1 : 0), 700, 0.07, 6, 1.1); }
    if (p.kind === "joggers" || p.kind === "slacks") noise(g, W, H * len, 21, 160, 0.03, 4, 1.57);
    if (isPj(p.kind)) pattern(g, p.kind, 0, 0, W, H * len, p.color, p.color2 ?? second(p.kind, p.color), W);
    g.save(); if (left) { g.translate(W, 0); g.scale(-1, 1); } // details are drawn for the right leg; the left mirrors
    const thread = p.kind === "jeans" ? "#d9a44a" : "rgba(0,0,0,0.3)";
    if (face === "front" && (p.kind === "jeans" || p.kind === "cargo" || p.kind === "slacks" || p.kind === "shorts")) {
      g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.05, H * 0.03); g.quadraticCurveTo(W * 0.15, H * 0.16, W * 0.45, H * 0.17); g.stroke(); // pocket opening (outer corner = left in this drawing)
      if (p.kind === "jeans") stitch(g, [[W * 0.05, H * 0.05], [W * 0.15, H * 0.18], [W * 0.47, H * 0.19]], thread, 2);
      g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(W * 0.94, 0, W * 0.06, H * 0.2); // fly side
    }
    if (face === "back" && (p.kind === "jeans" || p.kind === "cargo")) { g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 3; g.strokeRect(W * 0.2, H * 0.06, W * 0.55, H * 0.16); if (p.kind === "jeans") stitch(g, [[W * 0.24, H * 0.1], [W * 0.71, H * 0.1]], thread, 2); }
    if (face === "outer") {
      g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(W * 0.47, 0, W * 0.06, H * len);
      if (p.kind === "jeans") stitch(g, [[W * 0.56, 0], [W * 0.56, H * len]], thread, 2);
      if (p.kind === "cargo") { g.fillStyle = shadeOf(p.color, 0.85); g.fillRect(W * 0.18, H * 0.36, W * 0.64, H * 0.2); g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 3; g.strokeRect(W * 0.18, H * 0.36, W * 0.64, H * 0.2); g.fillRect(W * 0.18, H * 0.36, W * 0.64, H * 0.05); }
      if (p.kind === "joggers" && p.color2) { g.fillStyle = p.color2; g.fillRect(W * 0.42, 0, W * 0.16, H * len); }
    }
    if (isPj(p.kind) && face === "front") { // the waist cord tied in a bow at the middle
      g.strokeStyle = lighten(p.color2 ?? second(p.kind, p.color), 0.3); g.lineWidth = 3;
      g.beginPath(); g.ellipse(W * 0.9, H * 0.05, W * 0.08, H * 0.018, -0.4, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(W * 0.95, H * 0.05); g.quadraticCurveTo(W * 0.85, H * 0.1, W * 0.88, H * 0.16); g.stroke();
    }
    g.restore();
    if (p.kind !== "skirt" && p.kind !== "shorts") { // knee creases and the bunching above the shoe
      fold(g, [[W * 0.1, H * 0.5], [W * 0.5, H * 0.53], [W * 0.9, H * 0.5]], 6, 0.24);
      fold(g, [[W * 0.15, H * 0.8], [W * 0.6, H * 0.83]], 6, 0.22); fold(g, [[W * 0.4, H * 0.72], [W * 0.85, H * 0.76]], 5, 0.18);
    }
    if (p.kind === "joggers") ribs(g, 0, H * 0.8, W, H * 0.08, shadeOf(p.color, 0.85), W * 0.06);
    if (isPj(p.kind)) { g.fillStyle = shadeOf(p.color, 0.6); g.fillRect(0, H * 0.84, W, H * 0.012); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, H * 0.875, W, H * 0.006); }
    if (LONG[d.shirt.kind]) longHem(g, d, skin, face, left, W, H);
    if (p.kind === "skirt") { // a flared skirt edge with pleats
      g.fillStyle = shadeOf(p.color, 0.8); for (let i = 0; i < 4; i++) g.fillRect(W * (0.12 + i * 0.25), H * 0.05, W * 0.03, H * 0.43);
      g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(0, H * 0.48, W, H * 0.02);
    }
    if (p.kind === "shorts") { g.fillStyle = shadeOf(p.color, 0.75); g.fillRect(0, H * 0.42, W, H * 0.03); const gr = g.createLinearGradient(0, H * 0.45, 0, H * 0.52); gr.addColorStop(0, "rgba(0,0,0,0.28)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, H * 0.45, W, H * 0.07); }
    const foot = accOf(d, "boots") ?? accOf(d, "slippers") ?? accOf(d, "wellies");
    if (foot) footwear(g, foot, face, W, H);
    else {
    // sneaker: upper, laces on the front, a white sole
    g.fillStyle = shoe; g.fillRect(0, H * 0.88, W, H * 0.12);
    g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(0, H * 0.88, W, H * 0.012);
    if (face === "front") { g.strokeStyle = shoe === "#f2f2f2" ? "#bdbdbd" : "#f4f4f4"; g.lineWidth = 3; for (const v of [0.9, 0.925]) { g.beginPath(); g.moveTo(W * 0.32, H * v); g.lineTo(W * 0.68, H * v); g.stroke(); } }
    if (face === "outer") { g.fillStyle = shoe === "#f2f2f2" ? "#2a2a2e" : "#f4f4f4"; g.beginPath(); g.moveTo(W * 0.2, H * 0.95); g.quadraticCurveTo(W * 0.5, H * 0.89, W * 0.85, H * 0.91); g.lineTo(W * 0.85, H * 0.93); g.quadraticCurveTo(W * 0.5, H * 0.92, W * 0.2, H * 0.965); g.fill(); }
    g.fillStyle = "#f6f6f4"; g.fillRect(0, H * 0.955, W, H * 0.045);
    g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, H * 0.955, W, H * 0.006);
    }
    edges(g, W, H, 0.16, 0.15, 0.05);
  });

// ------------------------------------------------------------------------------------------------ hair
// Head space: origin at the chin, head = rounded cylinder r 0.6, 1.2 tall; +Z is the face. The torso top is y 0.04.
const PROFILE: [number, number][] = [[0, 1.2], [0.32, 1.2], [0.48, 1.16], [0.57, 1.06], [0.6, 0.92], [0.6, 0.3], [0.59, 0.18], [0.52, 0.06]];
const ARC: number[] = [0];
for (let i = 1; i < PROFILE.length; i++) ARC.push(ARC[i - 1] + Math.hypot(PROFILE[i][0] - PROFILE[i - 1][0], PROFILE[i][1] - PROFILE[i - 1][1]));
/** point and outward normal on the head surface: theta 0 = front (+Z), a = arc length from the crown down the profile */
const surf = (theta: number, a: number) => {
  let i = 1; while (i < ARC.length - 1 && ARC[i] < a) i++;
  const t = Math.min(1, Math.max(0, (a - ARC[i - 1]) / (ARC[i] - ARC[i - 1])));
  const r = PROFILE[i - 1][0] + (PROFILE[i][0] - PROFILE[i - 1][0]) * t, y = PROFILE[i - 1][1] + (PROFILE[i][1] - PROFILE[i - 1][1]) * t;
  const dr = PROFILE[i][0] - PROFILE[i - 1][0], dy = PROFILE[i][1] - PROFILE[i - 1][1], L = Math.hypot(dr, dy) || 1;
  const nr = dy / -L, ny = dr / L; // profile normal pointing out
  const p = new THREE.Vector3(r * Math.sin(theta), y, r * Math.cos(theta));
  const n = new THREE.Vector3(Math.max(0, nr) * Math.sin(theta) + 1e-4, ny, Math.max(0, nr) * Math.cos(theta)).normalize();
  if (a < 0.02) n.set(0, 1, 0);
  return { p, n };
};
const arcAtY = (y: number) => { // arc length where the side of the head reaches height y (y <= 0.92)
  for (let i = 1; i < PROFILE.length; i++) if (PROFILE[i][1] <= y) { const t = (PROFILE[i - 1][1] - y) / (PROFILE[i - 1][1] - PROFILE[i][1] || 1); return ARC[i - 1] + (ARC[i] - ARC[i - 1]) * t; }
  return ARC[ARC.length - 1];
};
const headRadiusAt = (y: number) => { // radius of the head at height y, 0 above the crown
  if (y >= 1.2 || y <= 0) return 0;
  for (let i = PROFILE.length - 1; i > 0; i--) { const [r0, y0] = PROFILE[i], [r1, y1] = PROFILE[i - 1]; if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1)); }
  return 0.6;
};
/** keep a point outside the head (with margin m) and outside the torso */
const pushOut = (p: THREE.Vector3, m: number) => {
  const rad = Math.hypot(p.x, p.z);
  const R = headRadiusAt(Math.min(1.199, Math.max(0.001, p.y)));
  if (p.y > -m && p.y < 1.2 + m) {
    const Rm = (p.y >= 0 && p.y <= 1.2 ? R : 0.45) + m;
    if (rad < Rm) {
      const up = 1.2 + m - p.y, out = Rm - rad;
      if (p.y > 0.95 && up < out) p.y += up; else if (rad > 1e-5) { p.x *= Rm / rad; p.z *= Rm / rad; } else p.z += out;
    }
  }
  const tm = m * 0.6; // torso box x [-1, 1], y [-2, 0.04], z [-0.5, 0.5]
  if (Math.abs(p.x) < 1 + tm && p.y < 0.04 + tm && p.y > -2 && Math.abs(p.z) < 0.5 + tm) {
    const dTop = 0.04 + tm - p.y, dz = 0.5 + tm - Math.abs(p.z), dx = 1 + tm - Math.abs(p.x);
    if (dTop <= dz && dTop <= dx) p.y += dTop; else if (dz <= dx) p.z += Math.sign(p.z || -1) * dz; else p.x += Math.sign(p.x || 1) * dx;
  }
};

type Lock = { theta: number; a: number; dir: THREE.Vector3; len: number; width: number; thick: number; grav: number; lift: number; margin: number; endY?: number; to?: THREE.Vector3; curl?: number };
const STEPS = 9;
/** grow one lock: start on the scalp, follow its direction, sag under gravity, slide over the head */
const growLock = (L: Lock) => {
  const { p: root, n } = surf(L.theta, L.a);
  const pts: THREE.Vector3[] = [];
  const p = root.clone().addScaledVector(n, 0.01);
  const d = L.dir.clone().addScaledVector(n, L.lift).normalize();
  const ds = L.len / STEPS;
  pts.push(p.clone());
  for (let i = 1; i <= STEPS; i++) {
    if (L.to) d.lerp(L.to.clone().sub(p).normalize(), 0.35).normalize();
    p.addScaledVector(d, ds);
    pushOut(p, L.margin * (0.4 + 0.6 * Math.min(1, i / 3)));
    if (L.endY !== undefined && p.y < L.endY) { // reached its stop height: the lock ends here (a fringe never crosses the eyes)
      p.y = L.endY;
      if (pts.length >= 2) { pts.push(p.clone()); break; }
    }
    d.y -= L.grav * ds;
    if (L.curl) d.applyAxisAngle(new THREE.Vector3(0, 1, 0), L.curl * ds);
    d.normalize();
    pts.push(p.clone());
  }
  return pts;
};
/** a lock's mesh: a flattened diamond tube that tapers to a point */
const lockGeometry = (pts: THREE.Vector3[], width: number, thick: number, c0: THREE.Color, c1: THREE.Color, tipFrom: number, rootShade: number, out: { pos: number[]; uv: number[]; col: number[]; idx: number[] }) => {
  const base = out.pos.length / 3, n = pts.length;
  const T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), O = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    O.set(pts[i].x, pts[i].y - 0.62, pts[i].z).normalize();
    S.crossVectors(T, O); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize();
    N.crossVectors(S, T).normalize();
    const taper = t < 0.5 ? 1 : Math.max(0, 1 - Math.pow((t - 0.5) / 0.5, 1.4));
    const w = width * taper * (0.92 + 0.16 * Math.sin(t * 3.1)), h = thick * (1 - 0.65 * t);
    const ring = [S.clone().multiplyScalar(w / 2), N.clone().multiplyScalar(h / 2), S.clone().multiplyScalar(-w / 2), N.clone().multiplyScalar(-h * 0.2)];
    const shade = rootShade + (1 - rootShade) * Math.min(1, t * 2.5); // darker at the roots
    const c = c0.clone().lerp(c1, Math.max(0, (t - tipFrom) / (1 - tipFrom || 1))).multiplyScalar(shade);
    ring.forEach((o, k) => { out.pos.push(pts[i].x + o.x, pts[i].y + o.y, pts[i].z + o.z); out.uv.push(k / 4 + 0.1 * (base % 7), t); out.col.push(c.r, c.g, c.b); });
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) {
    const a = base + i * 4 + k, b = base + i * 4 + ((k + 1) % 4), c = a + 4, d = b + 4;
    out.idx.push(a, c, b, b, c, d);
  }
};
const strandTexture = () => tex("strands", 256, 256, (g, W, H) => {
  g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, W, H);
  const r = rng(77);
  for (let i = 0; i < 180; i++) { const x = r() * W, v = 150 + Math.floor(r() * 105); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1 + r() * 2.5; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 12, H * 0.3, x + (r() - 0.5) * 12, H * 0.7, x + (r() - 0.5) * 8, H); g.stroke(); }
  for (let i = 0; i < 40; i++) { const x = r() * W; g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, H * 0.15); g.lineTo(x + 2, H * 0.55); g.stroke(); } // sheen
});
/** the scalp: a shell over the head down to the hairline, so no skin shows between locks */
const scalp = (hairline: (theta: number) => number, color: THREE.Color, m = 0.022) => {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], U = 40, V = 10;
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const th = (i / U) * Math.PI * 2 - Math.PI, a = (j / V) * hairline(th);
    const { p, n } = surf(th, a); p.addScaledVector(n, m);
    pos.push(p.x, p.y, p.z); const c = color.clone().multiplyScalar(0.6 + 0.15 * (1 - j / V)); col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
};
const hairlineFn = (front: number, side: number, back: number, part = 0) => (theta: number) => {
  const c = Math.cos(theta - part), y = c > 0 ? side + (front - side) * c : side + (back - side) * -c;
  return y >= 0.92 ? Math.max(0.02, ARC[4] * ((1.2 - y) / 0.28)) : arcAtY(y);
};
const hairCache = new Map<string, THREE.Group>();
export const buildRbxHair = (h: RbxDef["hair"]) => {
  const key = JSON.stringify(h);
  const hit = hairCache.get(key);
  if (hit) return hit.clone();
  const r = rng(h.seed ?? 5), col = new THREE.Color(h.color), tip = new THREE.Color(h.tips ?? h.color);
  const locks: Lock[] = [];
  const down = (theta: number, a: number, side = 0) => { // a downward flow along the surface, with a sideways component
    const { p, n } = surf(theta, a + 0.05), q = surf(theta, a).p;
    const dn = p.sub(q).normalize(), tan = new THREE.Vector3(Math.cos(theta), 0, -Math.sin(theta));
    return dn.addScaledVector(tan, side).addScaledVector(n, 0.05).normalize();
  };
  const fill = (hl: (t: number) => number, rows: number, perRow: number, make: (theta: number, a: number, row: number, front: number) => Partial<Lock> | null) => {
    for (let j = 0; j < rows; j++) {
      const n = Math.max(3, Math.round(perRow * (0.35 + 0.65 * Math.min(1, (j + 0.5) / rows * 2))));
      for (let i = 0; i < n; i++) {
        const theta = ((i + r() * 0.8) / n) * Math.PI * 2 - Math.PI + j * 0.37;
        const a = hl(theta) * Math.min(0.97, (j + 0.25 + r() * 0.6) / rows);
        const front = Math.max(0, Math.cos(theta));
        const L = make(theta, a, j, front);
        if (L) locks.push({ theta, a, dir: down(theta, a), len: 0.4, width: 0.24, thick: 0.07, grav: 1.5, lift: 0.2, margin: 0.05, ...L } as Lock);
      }
    }
  };
  const J = () => (r() - 0.5);
  /** sideways push for a lock at theta: away from the face for locks beside it, 0 behind */
  const away = (th: number, k = 0.8) => { const c = Math.cos(th); return c > 0.15 && c < 0.7 ? Math.sign(th) * k : 0; };
  const FRINGE = 0.64; // cos of the half-width of the fringe
  let hl = hairlineFn(1.0, 0.62, 0.35);
  let tipFrom = 0.55;
  const smooth = h.style === "bob" || h.style === "long" || h.style === "ponytail" || h.style === "bun";
  switch (h.style) {
    case "messy": case "swoop": {
      hl = hairlineFn(1.04, 0.62, 0.14);
      const sweep = h.style === "swoop" ? 1 : 0;
      fill(hl, 5, 15, (th, a, j, f) => {
        const isFringe = f > FRINGE;
        const side = isFringe ? (sweep ? -1.3 : J() * 1.2) : away(th, 0.9) + J() * 0.6;
        return { dir: down(th, a, side), len: isFringe ? (sweep ? 0.55 : 0.3) + r() * 0.1 : 0.42 + r() * 0.2, width: 0.36 + r() * 0.1,
          thick: 0.11, grav: isFringe ? 1.0 : 0.8 + r() * 0.6, lift: sweep ? 0.12 : 0.14 + r() * 0.2, margin: 0.05 + j * 0.018 + r() * 0.03,
          endY: isFringe ? (sweep ? 0.8 : 0.88) : 0.12 };
      });
      break;
    }
    case "spiky": {
      hl = hairlineFn(1.06, 0.66, 0.18);
      fill(hl, 5, 18, (th, a, j, f) => {
        const up = new THREE.Vector3(0, 1, 0).addScaledVector(new THREE.Vector3(Math.sin(th), 0, Math.cos(th)), 0.45 + j * 0.12).add(new THREE.Vector3(0, 0, -0.35)).normalize();
        return { dir: up, len: 0.4 + r() * 0.28 - j * 0.03, width: 0.32, thick: 0.11, grav: -0.2 + j * 0.25, lift: 0.5, margin: 0.04 + j * 0.012, endY: 0.86 };
      });
      break;
    }
    case "bob": case "fluffy": case "long": {
      const fluffy = h.style === "fluffy", long = h.style === "long";
      hl = hairlineFn(1.02, 0.6, 0.12);
      fill(hl, 5, 17, (th, a, j, f) => {
        const isFringe = f > FRINGE;
        const back = Math.max(0, -Math.cos(th));
        const endY = isFringe ? 0.88 : long ? (back > 0.3 ? -1.2 : 0.02) : fluffy ? 0.44 : 0.2;
        return { dir: down(th, a, isFringe ? J() * 0.5 : away(th, 1.1) + J() * 0.2), len: isFringe ? 0.28 + r() * 0.08 : long ? 1.3 + back * 1.1 : fluffy ? 0.62 : 0.95,
          width: fluffy ? 0.4 : 0.46, thick: fluffy ? 0.14 : 0.12, grav: fluffy ? 1.1 : 2.6, lift: fluffy ? 0.3 : 0.1, margin: (fluffy ? 0.08 : 0.045) + j * 0.014 + r() * 0.02, endY };
      });
      break;
    }
    case "ponytail": {
      hl = hairlineFn(1.02, 0.62, 0.2);
      const tie = new THREE.Vector3(0, 0.86, -0.66);
      fill(hl, 5, 16, (th, a, j, f) => f > FRINGE && a > hl(th) * 0.55
        ? { dir: down(th, a, J() * 0.6), len: 0.26, width: 0.34, thick: 0.08, grav: 1, lift: 0.1, margin: 0.04 + j * 0.01, endY: 0.88 }
        : { dir: down(th, a), to: tie, len: 0.75, width: 0.32, thick: 0.07, grav: 0, lift: 0.06, margin: 0.035 + j * 0.008 });
      for (let i = 0; i < 12; i++) { // the tail, hanging from the tie behind the head
        const th = Math.PI + J() * 0.5, a = arcAtY(0.86);
        locks.push({ theta: th, a, dir: new THREE.Vector3(J() * 0.4, -0.6, -0.8).normalize(), len: 1.15 + r() * 0.3, width: 0.32, thick: 0.1, grav: 2.4, lift: 0.1, margin: 0.18 + r() * 0.08 });
      }
      break;
    }
    case "bun": {
      hl = hairlineFn(1.0, 0.6, 0.22);
      const bun = new THREE.Vector3(0, 1.36, -0.16);
      fill(hl, 5, 16, (th, a, j) => ({ dir: down(th, a).negate(), to: bun, len: 0.7, width: 0.42, thick: 0.06, grav: 0, lift: 0.0, margin: 0.03 + j * 0.006 }));
      for (const sx of [-1, 1]) locks.push({ theta: sx * 1.25, a: arcAtY(0.95), dir: new THREE.Vector3(0, -1, 0.1), len: 0.45, width: 0.1, thick: 0.03, grav: 1, lift: 0.05, margin: 0.03 });
      tipFrom = 1;
      break;
    }
    case "curly": {
      hl = hairlineFn(1.03, 0.55, 0.14);
      fill(hl, 6, 22, (th, a, j) => ({ dir: down(th, a, J() * 2), len: 0.24 + r() * 0.12, width: 0.28, thick: 0.15, grav: 0.4, lift: 0.7, margin: 0.1 + j * 0.02 + r() * 0.05, curl: (r() < 0.5 ? -1 : 1) * 6, endY: 0.84 }));
      break;
    }
    case "buzz": hl = hairlineFn(1.04, 0.64, 0.2); break;
  }
  const out = { pos: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[] };
  for (const L of locks) {
    let pts: THREE.Vector3[];
    const start = (L as Lock & { _start?: THREE.Vector3 })._start;
    if (start) { // free-standing lock (the bun): no scalp root, curled in place
      pts = []; const p = start.clone(), d = L.dir.clone();
      for (let i = 0; i <= STEPS; i++) { pts.push(p.clone()); p.addScaledVector(d, L.len / STEPS); d.applyAxisAngle(new THREE.Vector3(0, 1, 0), (L.curl ?? 0) * (L.len / STEPS)); }
    } else pts = growLock(L);
    lockGeometry(pts, L.width, L.thick, col, tip, tipFrom, smooth ? 0.86 : 0.7, out);
  }
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: strandTexture(), roughness: 0.55, metalness: 0 });
  if (out.pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(out.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(out.col, 3)); g.setIndex(out.idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; grp.add(m);
  }
  const sc = new THREE.Mesh(scalp(hl, col, h.style === "buzz" ? 0.012 : h.style === "curly" || h.style === "fluffy" ? 0.08 : 0.05), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, map: h.style === "buzz" ? strandTexture() : null }));
  grp.add(sc);
  if (h.style === "bun") {
    const bm = new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.92), map: strandTexture(), roughness: 0.55 });
    const knot = new THREE.Group(); knot.position.set(0, 1.36, -0.16); knot.rotation.x = -0.35;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 12), bm); ball.scale.set(1, 0.82, 1); knot.add(ball);
    for (const [rx, rz, r0] of [[1.1, 0.3, 0.25], [0.5, -0.9, 0.23]]) { const w = new THREE.Mesh(new THREE.TorusGeometry(r0, 0.06, 8, 24), bm); w.rotation.set(rx, 0, rz); knot.add(w); }
    grp.add(knot);
  }
  hairCache.set(key, grp);
  return grp.clone();
};

// ------------------------------------------------------------------------------------------------ accessories
/** a pompom or a muff: a sphere with its surface tufted */
const fluffBall = (r: number, seed: number) => {
  const geo = new THREE.SphereGeometry(r, 20, 14), pos = geo.getAttribute("position") as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 61 + seed) * Math.sin(v.y * 53 + seed * 2.1) * Math.sin(v.z * 47 + seed * 3.3) + 0.5 * Math.sin(v.x * 23 - v.z * 31 + seed);
    v.multiplyScalar(1 + 0.09 * n); pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
};
/** stocking-cap stripes along a lathe's v (bottom to top), knitted */
const capStripes = (c: string, b: string) => tex("capStripes" + c + b, 128, 512, (g, W, H) => {
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? b : c; g.fillRect(0, (i * H) / 8, W, H / 8); }
  g.strokeStyle = "rgba(0,0,0,0.14)"; g.lineWidth = 2;
  for (let j = 0; j < H; j += 10) for (let i = 0; i < W; i += 14) { g.beginPath(); g.moveTo(i, j); g.lineTo(i + 7, j + 7); g.lineTo(i + 14, j); g.stroke(); }
});
/** a knitted hat: ribbed turn-up at the bottom (v = 0), knit stitches above, two stripes of the second colour */
const knitTex = (c: string, b: string, stripes: boolean) => tex("knitHat" + c + b + stripes, 256, 256, (g, W, H) => {
  knit(g, 0, 0, W, H, c, 12);
  if (stripes) { g.fillStyle = b; g.fillRect(0, H * 0.48, W, H * 0.06); g.fillRect(0, H * 0.6, W, H * 0.06); }
  ribs(g, 0, H * 0.72, W, H * 0.28, shadeOf(c, 0.92), 10);
  g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(0, H * 0.72, W, 3);
});
/** returns the object and which joint it hangs on ("head" = head space, "lean" = body space) */
export const buildRbxAccessory = (a: NonNullable<RbxDef["acc"]>[number], hairStyle: string) => {
  const c1 = a.color ?? "#1c1c20", c2 = a.color2 ?? "#d8263a";
  const m1 = new THREE.MeshStandardMaterial({ color: c1, roughness: 0.45, metalness: 0.1 }), m2 = new THREE.MeshStandardMaterial({ color: c2, roughness: 0.5 });
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number], rot: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(geo, m); mesh.position.set(...p); mesh.rotation.set(...rot); mesh.scale.set(...s); mesh.castShadow = true; g.add(mesh); return mesh;
  };
  const bulk = hairStyle === "curly" || hairStyle === "fluffy" ? 0.14 : hairStyle === "spiky" ? 0.1 : 0.06; // hair volume under hats
  let joint: "head" | "lean" = "head";
  switch (a.kind) {
    case "headphones": {
      const R = 0.72 + bulk;
      add(new THREE.TorusGeometry(R, 0.055, 8, 28, Math.PI), m1, [0, 0.66, 0], [0, 0, 0], [1, 1.02, 1.3]);
      for (const sx of [-1, 1]) {
        add(new THREE.CylinderGeometry(0.23, 0.23, 0.17, 20), m1, [sx * (R - 0.02), 0.6, 0], [0, 0, Math.PI / 2]);
        add(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 20), m2, [sx * (R + 0.075), 0.6, 0], [0, 0, Math.PI / 2]);
      }
      break;
    }
    case "cap": {
      add(new THREE.SphereGeometry(0.66 + bulk * 0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m1, [0, 0.92, 0], [-0.12, 0, 0], [1, 0.78, 1.04]);
      add(new THREE.CylinderGeometry(0.42, 0.46, 0.035, 20, 1, false, -Math.PI / 2, Math.PI), m2, [0, 0.98, 0.5], [0.14, 0, 0], [1.15, 1, 1.05]);
      add(new THREE.SphereGeometry(0.06, 8, 6), m2, [0, 1.42, -0.04]);
      break;
    }
    case "beanie": {
      add(new THREE.SphereGeometry(0.68 + bulk * 0.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), m1, [0, 0.86, 0], [-0.08, 0, 0], [1, 0.95, 1]);
      add(new THREE.TorusGeometry(0.68 + bulk * 0.5, 0.075, 8, 28), m2, [0, 0.9, 0.0], [Math.PI / 2 - 0.08, 0, 0]);
      break;
    }
    case "glasses": {
      const fr = new THREE.MeshStandardMaterial({ color: c1, roughness: 0.3, metalness: 0.4 });
      for (const sx of [-1, 1]) { add(new THREE.TorusGeometry(0.13, 0.018, 6, 20), fr, [sx * 0.2, 0.66, 0.615]); add(new THREE.BoxGeometry(0.03, 0.03, 0.55), fr, [sx * 0.58, 0.7, 0.33]); }
      add(new THREE.BoxGeometry(0.14, 0.025, 0.025), fr, [0, 0.69, 0.62]);
      break;
    }
    case "bow": {
      const m = new THREE.MeshStandardMaterial({ color: a.color ?? "#e8457a", roughness: 0.5 });
      for (const sx of [-1, 1]) add(new THREE.ConeGeometry(0.16, 0.3, 4), m, [0.32 + sx * 0.15, 1.2 + bulk, 0.18], [0, 0, (sx * Math.PI) / 2], [1, 1, 0.45]);
      add(new THREE.SphereGeometry(0.07, 8, 6), m, [0.32, 1.2 + bulk, 0.18]);
      break;
    }
    case "scarf": {
      const m = new THREE.MeshStandardMaterial({ color: a.color ?? "#b8323a", roughness: 0.85 });
      add(new THREE.TorusGeometry(0.62, 0.13, 10, 28), m, [0, 0.06, 0], [Math.PI / 2, 0, 0], [1.05, 0.95, 1]);
      add(new THREE.BoxGeometry(0.26, 0.75, 0.1), m, [0.25, -0.3, 0.6], [0.05, 0, 0.06]);
      break;
    }
    case "backpack": {
      joint = "lean";
      add(new THREE.BoxGeometry(1.5, 1.5, 0.55), m1, [0, 3.05, -0.8]);
      add(new THREE.BoxGeometry(1.1, 0.6, 0.18), m2, [0, 2.7, -1.14]);
      for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.2, 0.08, 1.05), m1, [sx * 0.55, 4.03, -0.05]); add(new THREE.BoxGeometry(0.2, 1.3, 0.04), m1, [sx * 0.55, 3.38, 0.52]); }
      break;
    }
    case "paperHorns": {
      const m = new THREE.MeshStandardMaterial({ color: a.color ?? "#f4f1ea", roughness: 0.9 });
      const band = new THREE.MeshStandardMaterial({ color: a.color2 ?? "#d9d3c4", roughness: 0.9 });
      for (const sx of [-1, 1]) add(new THREE.ConeGeometry(0.17, 0.72, 7), m, [sx * 0.36, 1.48 + bulk, 0.05], [0, 0, -sx * 0.38]);
      add(new THREE.TorusGeometry(0.64 + bulk * 0.6, 0.025, 6, 28, Math.PI), band, [0, 1.0 + bulk * 0.5, 0], [0, 0, 0], [1, 0.75, 1]);
      break;
    }
    case "nightcap": { // a long striped stocking cap flopping over to one side, a turned-up band, a bobble on the tip
      const c = a.color ?? "#3a5a9a", b = a.color2 ?? "#f2ead8", R0 = 0.7 + bulk * 0.85, Hh = 1.75, n = 24, pts: THREE.Vector2[] = [];
      for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector2(Math.max(0.025, R0 * Math.pow(1 - t, 0.8)), t * Hh)); }
      const geo = new THREE.LatheGeometry(pts, 28), pos = geo.getAttribute("position") as THREE.BufferAttribute, v = new THREE.Vector3();
      const bend = (q: THREE.Vector3) => { const t = q.y / Hh; q.x += 1.0 * t ** 2.2; q.y *= 1 - 0.45 * t * t; q.z -= 0.3 * t * t; return q; };
      for (let i = 0; i < pos.count; i++) { bend(v.fromBufferAttribute(pos, i)); pos.setXYZ(i, v.x, v.y, v.z); }
      geo.computeVertexNormals();
      const rot = new THREE.Euler(-0.12, 0, 0.06), off = new THREE.Vector3(0, 0.93, 0);
      add(geo, new THREE.MeshStandardMaterial({ map: capStripes(c, b), roughness: 0.92 }), [off.x, off.y, off.z], [rot.x, rot.y, rot.z]);
      add(new THREE.TorusGeometry(R0 + 0.01, 0.09, 8, 30), new THREE.MeshStandardMaterial({ map: knitTex(b, b, false), roughness: 0.95 }), [0, 0.97, 0], [Math.PI / 2 - 0.12, 0, 0.06]);
      const tip = bend(new THREE.Vector3(0, Hh, 0)).applyEuler(rot).add(off);
      add(fluffBall(0.16, 3), new THREE.MeshStandardMaterial({ color: b, roughness: 1 }), [tip.x + 0.04, tip.y - 0.06, tip.z]);
      break;
    }
    case "earmuffs": { // a thin band over the head, two fluffy muffs over the ears
      const R = 0.7 + bulk, band = new THREE.MeshStandardMaterial({ color: a.color2 ?? "#d8d4dc", roughness: 0.3, metalness: 0.35 });
      add(new THREE.TorusGeometry(R, 0.04, 8, 30, Math.PI), band, [0, 0.6, -0.02], [-0.12, 0, 0]);
      const fm = new THREE.MeshStandardMaterial({ color: a.color ?? "#e88aa8", roughness: 1 });
      for (const sx of [-1, 1]) { add(fluffBall(0.27, 5 + sx), fm, [sx * (R + 0.03), 0.58, -0.02], [0, 0, 0], [0.62, 1, 1]); add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 18), band, [sx * (R + 0.12), 0.58, -0.02], [0, 0, Math.PI / 2]); }
      break;
    }
    case "bobbleHat": { // a knitted hat with a deep ribbed turn-up, two stripes and a big pompom
      const c = a.color ?? "#c8323a", b = a.color2 ?? "#f2ead8", R0 = 0.68 + bulk * 0.95;
      const prof = ([[R0 + 0.05, 0.78], [R0 + 0.08, 0.82], [R0 + 0.08, 1.02], [R0 + 0.03, 1.06], [R0, 1.08], [R0 * 0.98, 1.22], [R0 * 0.9, 1.38], [R0 * 0.72, 1.52], [R0 * 0.4, 1.61], [0.001, 1.64]] as [number, number][]).map(([r0, y]) => new THREE.Vector2(r0, y - 0.8));
      add(new THREE.LatheGeometry(prof, 36), new THREE.MeshStandardMaterial({ map: knitTex(c, b, true), roughness: 0.95 }), [0, 0.8, 0], [-0.08, 0, 0]);
      add(fluffBall(0.23, 9), new THREE.MeshStandardMaterial({ color: b, roughness: 1 }), [0, 1.68, -0.08]);
      break;
    }
    case "chain": { // the mayor's chain of office: gold links over the shoulders and down the front, square badges, a medallion
      joint = "lean";
      const gold = new THREE.MeshStandardMaterial({ color: a.color ?? "#e0b040", roughness: 0.28, metalness: 0.45, emissive: new THREE.Color(a.color ?? "#e0b040").multiplyScalar(0.12) });
      const enamel = new THREE.MeshStandardMaterial({ color: a.color2 ?? "#1e3a8a", roughness: 0.25 });
      const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
      const curve = new THREE.CatmullRomCurve3([P(0, 3.92, -0.54), P(-0.62, 3.92, -0.53), P(-0.8, 4.05, -0.15), P(-0.74, 4.05, 0.35), P(-0.64, 3.76, 0.54), P(-0.42, 3.26, 0.56), P(0, 2.96, 0.57),
        P(0.42, 3.26, 0.56), P(0.64, 3.76, 0.54), P(0.74, 4.05, 0.35), P(0.8, 4.05, -0.15), P(0.62, 3.92, -0.53)], true, "centripetal");
      const N = 84, X1 = new THREE.Vector3(1, 0, 0);
      for (let i = 0; i < N; i++) {
        const t = i / N, q = curve.getPointAt(t), tan = curve.getTangentAt(t);
        const m = i % 7 === 3 ? new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.13), gold) : new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.015, 5, 10), gold);
        m.position.copy(q); m.quaternion.setFromUnitVectors(X1, tan);
        if (i % 7 === 3) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.08), enamel); m.add(e); } else m.rotateX((i % 2) * Math.PI / 2);
        g.add(m);
      }
      const md = new THREE.Group(); md.position.set(0, 2.64, 0.6); g.add(md);
      const part = (geo: THREE.BufferGeometry, mm: THREE.Material, p: [number, number, number], r: [number, number, number] = [Math.PI / 2, 0, 0]) => { const x = new THREE.Mesh(geo, mm); x.position.set(...p); x.rotation.set(...r); md.add(x); };
      part(new THREE.TorusGeometry(0.06, 0.018, 6, 12), gold, [0, 0.3, -0.02], [0, 0, 0]);
      part(new THREE.CylinderGeometry(0.25, 0.25, 0.05, 28), gold, [0, 0, 0]);
      part(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 24), enamel, [0, 0, 0.03]);
      part(new THREE.TorusGeometry(0.25, 0.03, 6, 28), gold, [0, 0, 0.01], [0, 0, 0]);
      for (let i = 0; i < 12; i++) { const ang = (i / 12) * Math.PI * 2; part(new THREE.SphereGeometry(0.025, 6, 5), gold, [Math.cos(ang) * 0.21, Math.sin(ang) * 0.21, 0.04], [0, 0, 0]); }
      part(new THREE.BoxGeometry(0.05, 0.2, 0.03), gold, [0, 0, 0.05], [0, 0, 0]); part(new THREE.BoxGeometry(0.16, 0.05, 0.03), gold, [0, 0.03, 0.05], [0, 0, 0]);
      g.traverse((o) => { o.castShadow = true; });
      break;
    }
    case "hood": { // the slicker's hood worn up: a deep, rounded hood open at the face, a lining, a stiffened brim, drawcords
      const c = a.color ?? "#f2c230", lin = a.color2 ?? shadeOf(c, 0.55), R = 0.8 + bulk * 0.9;
      const shell = new THREE.MeshStandardMaterial({ color: c, roughness: 0.32, metalness: 0 }), lining = new THREE.MeshStandardMaterial({ color: lin, roughness: 0.85, side: THREE.BackSide });
      const open = 1.0, geo = new THREE.SphereGeometry(R, 32, 20, Math.PI / 2 + open, Math.PI * 2 - 2 * open, 0, 2.05);
      add(geo, shell, [0, 0.62, -0.06], [0.12, 0, 0], [1, 1.12, 1.1]);
      add(geo.clone(), lining, [0, 0.62, -0.06], [0.12, 0, 0], [0.97, 1.09, 1.07]);
      // the brim round the face opening, and the gathered neck at the back
      const brim: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) { const th = 2.05 - (i / 24) * 2.05 * 2, side = Math.sign(th) || 1, t = Math.abs(th), ph = Math.PI / 2 + open * side;
        brim.push(new THREE.Vector3(-R * Math.cos(ph) * Math.sin(t), R * Math.cos(t), R * Math.sin(ph) * Math.sin(t))); }
      const bc = new THREE.CatmullRomCurve3(brim), bg = new THREE.TubeGeometry(bc, 48, 0.07, 8, false);
      add(bg, shell, [0, 0.62, -0.06], [0.12, 0, 0], [1, 1.12, 1.1]);
      add(new THREE.TorusGeometry(R * 0.86, 0.1, 8, 28, Math.PI * 1.2), shell, [0, 0.02, -0.12], [Math.PI / 2, 0, Math.PI * -0.1 + Math.PI * 0.5 - Math.PI * 0.6], [1.05, 1.05, 1]);
      const cord = new THREE.MeshStandardMaterial({ color: "#f4f0e6", roughness: 0.8 });
      for (const sx of [-1, 1]) { add(new THREE.CylinderGeometry(0.018, 0.018, 0.36, 6), cord, [sx * 0.42, -0.02, 0.62], [0.1, 0, sx * 0.08]); add(new THREE.SphereGeometry(0.045, 8, 6), cord, [sx * 0.43, -0.21, 0.64]); }
      break;
    }
    case "flatCap": { // a tweed flat cap: a soft crown pulled forward over a short stiff peak, a button on top
      const c = a.color ?? "#6a5e4a", R0 = 0.7 + bulk * 0.8;
      const tw = new THREE.MeshStandardMaterial({ map: tweedTex(c, a.color2 ?? shadeOf(c, 0.7)), roughness: 0.95 });
      add(new THREE.SphereGeometry(R0, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), tw, [0, 1.0, 0.04], [0.2, 0, 0], [1.04, 0.42, 1.14]);
      add(new THREE.CylinderGeometry(R0 * 1.02, R0 * 1.04, 0.1, 28), tw, [0, 1.0, 0.04], [0.2, 0, 0], [1.04, 1, 1.14]);
      add(new THREE.CylinderGeometry(0.5, 0.52, 0.05, 24, 1, false, -Math.PI / 2, Math.PI), tw, [0, 1.06, 0.62], [0.32, 0, 0], [1.2, 1, 0.9]);
      add(new THREE.SphereGeometry(0.06, 10, 6), tw, [0, 1.3, -0.02], [0, 0, 0], [1, 0.5, 1]);
      break;
    }
    case "mittens": case "slippers": case "boots": case "wellies": break; // drawn on the arm and leg textures
  }
  if (joint === "head") g.traverse((o) => (o.castShadow = false)); // keep the face free of hard shadows
  return { object: g, joint };
};
