// Materials for hand-made models. Each is built once per set of arguments and shared (cached by its arguments), so a
// street of forty houses uses one plaster, one stone, one roof-tile material. Textured ones carry userData.uvScale
// (studs per texture tile) and get world-scale UVs from the kit. All textures are drawn in code, seeded.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { noiseField, reliefMaterial, rubbleMaterial, type Courses, type Field } from "../tex/relief";
import { withUvScale } from "./kit";

const cache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (cache.get(key) as M) ?? (cache.set(key, make()).get(key) as M);
const hex = (c: THREE.Color) => "#" + c.getHexString();

/** flat colour: painted wood, plastic, icing, anything without a visible texture */
export const paint = (color: string, rough = 0.75, metal = 0) =>
  once(`paint ${color} ${rough} ${metal}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
/** polished or worn metal (brass, iron, copper) */
export const metal = (color: string, rough = 0.38, metalness = 0.85) =>
  once(`metal ${color} ${rough} ${metalness}`, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness }));
/** glass and ice: see-through, shiny; glow lights it from inside */
export const glass = (color: string, opacity = 0.45, glow = 0) =>
  once(`glass ${color} ${opacity} ${glow}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.08, metalness: 0.1, transparent: true, opacity, depthWrite: false,
    emissive: new THREE.Color(color), emissiveIntensity: glow }));
/** something that gives off light (a lit window pane, embers): not shaded */
export const glow = (color: string, strength = 1.2) =>
  once(`glow ${color} ${strength}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), toneMapped: false }));

/** wood: long grain streaks with darker rings and a few knots, along the texture's u direction; studs per tile */
export const wood = (color: string, o: { dark?: string; scale?: number; rough?: number; seed?: number; grain?: number } = {}) =>
  once(`wood ${color} ${JSON.stringify(o)}`, () => {
    const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(o.seed ?? 7), base = new THREE.Color(color), dk = new THREE.Color(o.dark ?? hex(base.clone().multiplyScalar(0.62)));
    ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);
    const height: Field = { data: new Float32Array(S * S).fill(0.6), size: S };
    const g = o.grain ?? 1;
    for (let i = 0; i < 140; i++) { // grain lines: gently wavy, running along u
      const y0 = r() * S, amp = 2 + r() * 6, freq = (1 + Math.floor(r() * 3)) * (2 * Math.PI) / S, ph = r() * 6.3, w = 0.6 + r() * 2.2;
      const c = base.clone().lerp(dk, (0.25 + r() * 0.55) * g);
      ctx.strokeStyle = hex(c); ctx.globalAlpha = 0.35 + r() * 0.45; ctx.lineWidth = w; ctx.beginPath();
      for (let x = 0; x <= S; x += 8) { const y = y0 + Math.sin(x * freq + ph) * amp; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      for (let x = 0; x < S; x += 2) { const y = Math.round(y0 + Math.sin(x * freq + ph) * amp); for (let k = 0; k < Math.ceil(w); k++) { const yy = ((y + k) % S + S) % S; height.data[yy * S + x] = 0.45; } }
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) { // knots
      const x = r() * S, y = r() * S, rx = 6 + r() * 10;
      const grd = ctx.createRadialGradient(x, y, 0, x, y, rx * 1.8);
      grd.addColorStop(0, hex(dk.clone().multiplyScalar(0.7))); grd.addColorStop(0.5, hex(dk)); grd.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grd; ctx.beginPath(); ctx.ellipse(x, y, rx * 1.8, rx, 0, 0, Math.PI * 2); ctx.fill();
    }
    const m = reliefMaterial(canvas, height, { repeat: [1, 1], strength: 0.8, cavity: 0.1, roughness: o.rough ?? 0.7 });
    return withUvScale(m, o.scale ?? 4);
  });

/** plaster or render: soft blotches and fine grain, a slight relief */
export const plaster = (color: string, o: { dark?: string; scale?: number; seed?: number; rough?: number } = {}) =>
  once(`plaster ${color} ${JSON.stringify(o)}`, () => {
    const base = new THREE.Color(color), c = noiseCanvas({ size: 512, seed: o.seed ?? 3, dark: o.dark ?? hex(base.clone().multiplyScalar(0.82)), light: color, baseCells: 6, octaves: 6, contrast: 1.1, grain: 0.25 });
    const h = noiseField(512, (o.seed ?? 3) + 1, 24, 4);
    return withUvScale(reliefMaterial(c, h, { repeat: [1, 1], strength: 0.9, cavity: 0.05, roughness: o.rough ?? 0.92 }), o.scale ?? 10);
  });

/** stone masonry: coursed blocks (courses given) or irregular rubble; studs per tile */
export const stone = (light: string, dark: string, o: { courses?: Courses; cells?: number; scale?: number; seed?: number; mortar?: string; strength?: number } = {}) =>
  once(`stone ${light} ${dark} ${JSON.stringify(o)}`, () => {
    const m = rubbleMaterial({ seed: o.seed ?? 11, size: 512, courses: o.courses, cells: o.cells ?? 10, light, dark,
      mortar: o.mortar ?? hex(new THREE.Color(dark).multiplyScalar(0.5)), repeat: [1, 1], strength: o.strength ?? 3, variation: 1.2 }).material;
    return withUvScale(m, o.scale ?? 8);
  });
/** dressed ashlar: neat rectangular blocks in even courses (towers, door surrounds, plinths) */
export const ashlar = (light: string, dark: string, scale = 6, seed = 21) =>
  stone(light, dark, { courses: { rows: 8, width: [2.2, 3.4], rowVar: 0.05, joint: 0.12, round: 0.12, wobble: 0.02 }, scale, seed, strength: 2.5 });

/** fired brick in running bond */
export const brick = (color: string, o: { dark?: string; mortar?: string; scale?: number; seed?: number } = {}) =>
  once(`brick ${color} ${JSON.stringify(o)}`, () => {
    const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(o.seed ?? 5), rows = 16, h = S / rows, w = S / 4;
    const a = new THREE.Color(o.dark ?? hex(new THREE.Color(color).multiplyScalar(0.7))), b = new THREE.Color(color);
    ctx.fillStyle = o.mortar ?? "#8a8278"; ctx.fillRect(0, 0, S, S);
    const height: Field = { data: new Float32Array(S * S).fill(0.1), size: S };
    for (let row = 0; row < rows; row++) for (let col = -1; col < 5; col++) {
      const x0 = col * w + (row % 2) * w / 2 + 3, y0 = row * h + 3, ww = w - 6, hh = h - 6;
      ctx.fillStyle = hex(a.clone().lerp(b, r())); ctx.fillRect(x0, y0, ww, hh);
      for (let y = Math.max(0, y0); y < Math.min(S, y0 + hh); y++) for (let x = Math.max(0, x0); x < Math.min(S, x0 + ww); x++) height.data[y * S + x] = 0.8;
    }
    const n = noiseCanvas({ size: S, seed: (o.seed ?? 5) + 1, dark: "#000000", light: "#ffffff", baseCells: 30, octaves: 4, contrast: 1.2, grain: 0.5 });
    ctx.globalAlpha = 0.16; ctx.globalCompositeOperation = "overlay"; ctx.drawImage(n, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    return withUvScale(reliefMaterial(canvas, height, { repeat: [1, 1], strength: 2.2, cavity: 0.25, roughness: 0.9 }), o.scale ?? 4);
  });

/** clay roof tiles (or slates): overlapping rows, each tile rounded and shaded darker where the row above covers it.
 *  Rows run along u; on a roof plane the kit projects from above, so rows follow x. */
export const roofTiles = (color: string, o: { dark?: string; scale?: number; seed?: number; slate?: boolean; rows?: number } = {}) =>
  once(`roof ${color} ${JSON.stringify(o)}`, () => {
    const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(o.seed ?? 9), rows = o.rows ?? 8, h = S / rows, cols = o.slate ? 6 : 8, w = S / cols;
    const base = new THREE.Color(color), dk = new THREE.Color(o.dark ?? hex(base.clone().multiplyScalar(0.55)));
    const height: Field = { data: new Float32Array(S * S), size: S }, img = ctx.createImageData(S, S);
    const toByte = (v: number) => Math.round(Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2) * 255); // linear colour -> sRGB canvas
    for (let row = 0; row < rows; row++) for (let col = -1; col <= cols; col++) {
      const x0 = col * w + (row % 2) * w / 2, y0 = row * h, c = base.clone().lerp(dk, r() * 0.45);
      for (let y = 0; y < h; y++) {
        const t = y / h, shade = 0.55 + 0.45 * Math.pow(t, 0.6); // the top of each tile hides under the row above
        for (let x = 0; x < w; x++) {
          const px = Math.floor(x0 + x), py = Math.floor(y0 + y); if (px < 0 || px >= S || py >= S) continue;
          const across = (x / w) * 2 - 1, bulge = o.slate ? 1 - Math.pow(Math.abs(across), 8) : Math.sqrt(Math.max(0, 1 - across * across));
          const edge = x < 2 || x > w - 3 ? 0.4 : 1, k = shade * (0.75 + 0.25 * bulge) * edge, i = py * S + px;
          height.data[i] = (0.25 + 0.75 * t) * (0.5 + 0.5 * bulge) * edge;
          img.data[i * 4] = toByte(c.r * k); img.data[i * 4 + 1] = toByte(c.g * k); img.data[i * 4 + 2] = toByte(c.b * k); img.data[i * 4 + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return withUvScale(reliefMaterial(canvas, height, { repeat: [1, 1], strength: 3.2, cavity: 0.2, roughness: 0.8 }), o.scale ?? 6);
  });

/** woven cloth (sheets, blankets, curtains, rugs): fine weave relief, soft and matt */
export const cloth = (color: string, o: { dark?: string; scale?: number; seed?: number; pattern?: "plain" | "check" | "stripe"; accent?: string } = {}) =>
  once(`cloth ${color} ${JSON.stringify(o)}`, () => {
    const S = 256, { canvas, ctx } = makeCanvas(S), base = new THREE.Color(color), dk = new THREE.Color(o.dark ?? hex(base.clone().multiplyScalar(0.8)));
    ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);
    if (o.pattern === "check" || o.pattern === "stripe") {
      ctx.fillStyle = o.accent ?? hex(dk); ctx.globalAlpha = 0.55;
      for (let i = 0; i < 8; i++) { ctx.fillRect(i * 32, 0, 12, S); if (o.pattern === "check") ctx.fillRect(0, i * 32, S, 12); }
      ctx.globalAlpha = 1;
    }
    const height: Field = { data: new Float32Array(S * S), size: S };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = (Math.sin((x * Math.PI) / 2) * 0.5 + 0.5) * ((y >> 2) % 2) + (Math.sin((y * Math.PI) / 2) * 0.5 + 0.5) * (1 - ((x >> 2) % 2));
      height.data[y * S + x] = 0.4 + 0.4 * v;
    }
    const n = noiseCanvas({ size: S, seed: o.seed ?? 4, dark: "#000000", light: "#ffffff", baseCells: 8, octaves: 4, contrast: 1, grain: 0.3 });
    ctx.globalAlpha = 0.12; ctx.globalCompositeOperation = "overlay"; ctx.drawImage(n, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    return withUvScale(reliefMaterial(canvas, height, { repeat: [1, 1], strength: 0.6, cavity: 0.08, roughness: 0.95 }), o.scale ?? 1.5);
  });

/** wax (candles): smooth, slightly glossy, a little see-through glow from the flame side */
export const wax = (color: string) => once(`wax ${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0, emissive: new THREE.Color(color), emissiveIntensity: 0.04 }));
/** leaves and stems: waxy green with a little sheen */
export const leaf = (color: string) => once(`leaf ${color}`, () => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, side: THREE.DoubleSide }));
/** a speckled food surface (bread crust, cake sponge, lettuce) */
export const speckled = (color: string, dark: string, o: { scale?: number; seed?: number; rough?: number; cells?: number } = {}) =>
  once(`speck ${color} ${dark} ${JSON.stringify(o)}`, () => {
    const c = noiseCanvas({ size: 256, seed: o.seed ?? 12, dark, light: color, baseCells: o.cells ?? 10, octaves: 5, contrast: 1.3, grain: 0.35 });
    return withUvScale(new THREE.MeshStandardMaterial({ map: toTexture(c, [1, 1]), roughness: o.rough ?? 0.7 }), o.scale ?? 1);
  });

/** snow: soft wind-blown drifts, very slightly blue in its hollows, a faint frost sparkle; studs per tile. Shared by
 *  every snowy surface (roofs, ground, sills, drifts, footprints) so the snow matches from model to model */
export const snow = (o: { color?: string; dark?: string; scale?: number; seed?: number } = {}) =>
  once(`snow ${JSON.stringify(o)}`, () => {
    const color = o.color ?? "#f4f7fb", c = noiseCanvas({ size: 512, seed: o.seed ?? 41, dark: o.dark ?? "#c9d4e4", light: color, baseCells: 4, octaves: 5, contrast: 0.7, grain: 0.12 });
    const h = noiseField(512, (o.seed ?? 41) + 1, 6, 5);
    const m = reliefMaterial(c, h, { repeat: [1, 1], strength: 1.4, cavity: 0.04, roughness: 0.78 });
    m.emissive = new THREE.Color("#18202e"); m.emissiveIntensity = 1; // snow never goes fully black at night
    return withUvScale(m, o.scale ?? 12);
  });
