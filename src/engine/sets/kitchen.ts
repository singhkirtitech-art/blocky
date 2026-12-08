// SET P — home kitchen interior: small-brick sandstone walls with a band of blue-grey tiles and a low stone band,
// a concrete floor and ceiling, a window in the left wall, a plank table and white plastic chairs.
// The room is open toward +Z and +X (where the camera stands). Furniture positions are parameters.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { fieldFromCanvas, reliefMaterial, rubbleMaterial, type Field } from "../tex/relief";
import { models } from "../models";
import { Kit, frameShape } from "../models/kit";
import { glass, paint } from "../models/mats";

export type KitchenParams = {
  width: number; depth: number; height: number;
  wall: string; wallDark: string; mortar: string; brickRows: number; brickRepeat: number;
  tile: string; tileDark: string; tileBand: [number, number];
  /** low band of rough stone on the back wall: [y0, y1], or null */
  stoneBand: [number, number] | null; stone: string; stoneDark: string;
  floor: string; floorDark: string; ceiling: string;
  window: { z: number; width: number; y0: number; y1: number; glow: number; sky: string };
  table: { x: number; z: number; yaw: number; length: number; width: number; height: number; color: string } | null;
  chairs: { x: number; z: number; yaw: number }[];
  chair: string;
  // ---- opt-in room dressing: each absent = not built (the room is then exactly the plain kitchen)
  /** wooden floorboards instead of the concrete floor: colours (default the floor colours), board width in studs */
  floorPlanks?: { color?: string; dark?: string; board?: number };
  /** skirting boards along the back and left walls */
  skirting?: { color: string; height?: number };
  /** a moulded cornice where the back and left walls meet the ceiling */
  cornice?: { color: string };
  /** a real window in the left-wall opening: lining, casement frame, glazing bars, glass, sill, architrave, curtain rod
   *  and curtains (curtain: colour, or "" for none); bars = [columns, rows] of panes */
  windowFrame?: { color: string; curtain?: string; bars?: [number, number] };
  /** a rug on the floor */
  rug?: { x: number; z: number; width: number; depth: number; yaw?: number; color?: string; accent?: string; border?: string };
  /** hand-made models placed in the room (a chest of drawers, a wall shelf, pictures...): see models/furniture.ts */
  dressing?: { model: string; params?: Record<string, unknown>; pos: [number, number, number]; rotY?: number; scale?: number; seed?: number }[];
};
export const KITCHEN_DEFAULTS: KitchenParams = {
  width: 30, depth: 22, height: 11.5,
  wall: "#c4ae9a", wallDark: "#a8927e", mortar: "#9a8672", brickRows: 20, brickRepeat: 4.5,
  tile: "#7d8fae", tileDark: "#62728e", tileBand: [6.6, 8.8],
  stoneBand: [2.2, 4.2], stone: "#8a94a6", stoneDark: "#5c6474",
  floor: "#e6e4e0", floorDark: "#c4c2be", ceiling: "#b4b0aa",
  window: { z: -5.5, width: 5, y0: 6.0, y1: 9.8, glow: 0.98, sky: "#dfeaf8" },
  table: { x: -6.4, z: -3.0, yaw: 90, length: 15, width: 2.6, height: 3.0, color: "#c8a468" },
  chairs: [{ x: 2.0, z: 2.9, yaw: 215 }, { x: 1.0, z: -5.3, yaw: 290 }],
  chair: "#f0ede6",
};

const brickCanvas = (p: KitchenParams, seed: number) => {
  const S = 1024, { canvas, ctx } = makeCanvas(S), r = rng(seed);
  ctx.fillStyle = p.mortar; ctx.fillRect(0, 0, S, S);
  const a = new THREE.Color(p.wallDark), b = new THREE.Color(p.wall), c = new THREE.Color();
  const rows = p.brickRows, h = S / rows, w = S / 7;
  for (let row = 0; row < rows; row++)
    for (let col = -1; col < 8; col++) {
      c.copy(a).lerp(b, r());
      ctx.fillStyle = "#" + c.getHexString();
      ctx.fillRect(col * w + (row % 2) * w * 0.5 + 3, row * h + 3, w - 6, h - 6);
    }
  const n = noiseCanvas({ size: S, seed: seed + 1, dark: "#000000", light: "#ffffff", baseCells: 40, octaves: 4, contrast: 1.2, grain: 0.5 });
  ctx.globalAlpha = 0.14; ctx.globalCompositeOperation = "overlay"; ctx.drawImage(n, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  return canvas;
};
const tileCanvas = (p: KitchenParams, seed: number) => {
  const { canvas, ctx } = makeCanvas(512, 128), r = rng(seed);
  ctx.fillStyle = "#3a4250"; ctx.fillRect(0, 0, 512, 128);
  const a = new THREE.Color(p.tileDark), b = new THREE.Color(p.tile), c = new THREE.Color();
  for (let i = 0; i < 4; i++) { c.copy(a).lerp(b, r()); ctx.fillStyle = "#" + c.getHexString(); ctx.fillRect(i * 128 + 3, 3, 122, 122); }
  return canvas;
};

/** floorboards running along v (away from the camera): boards of random length with staggered end joints, each its own
 *  shade, with grain streaks; the relief sinks the joints. One tile is `tile` studs square. */
const plankMaterial = (color: string, dark: string, board: number, tile: number, repeat: [number, number], seed: number) => {
  const S = 1024, { canvas, ctx } = makeCanvas(S), r = rng(seed), n = Math.max(2, Math.round(tile / board)), w = S / n;
  const height: Field = { data: new Float32Array(S * S).fill(0.75), size: S };
  const a = new THREE.Color(dark), b = new THREE.Color(color), c = new THREE.Color(), dk = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x0 = Math.round(i * w), x1 = Math.round((i + 1) * w);
    let y = r() * S;
    const end = y + S;
    while (y < end) {
      const len = Math.min(end - y, S * (0.28 + r() * 0.42)), y0 = Math.round(y), y1 = Math.round(y + len);
      c.copy(a).lerp(b, 0.3 + r() * 0.7); dk.copy(c).multiplyScalar(0.72);
      for (const off of [0, -S]) { // draw the board, wrapping round the tile
        ctx.fillStyle = "#" + c.getHexString(); ctx.fillRect(x0, y0 + off, x1 - x0, y1 - y0);
        ctx.save(); ctx.beginPath(); ctx.rect(x0, y0 + off, x1 - x0, y1 - y0); ctx.clip();
        for (let g = 0; g < 9; g++) {
          const gx = x0 + 4 + r() * (x1 - x0 - 8), amp = 1 + r() * 3, fq = 0.004 + r() * 0.01, ph = r() * 6;
          ctx.strokeStyle = "#" + dk.getHexString(); ctx.globalAlpha = 0.25 + r() * 0.35; ctx.lineWidth = 0.8 + r() * 2;
          ctx.beginPath(); for (let yy = y0 + off; yy <= y1 + off; yy += 12) { const xx = gx + Math.sin(yy * fq + ph) * amp; if (yy === y0 + off) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); } ctx.stroke();
        }
        ctx.restore(); ctx.globalAlpha = 1;
      }
      for (let x = x0; x < x1; x++) for (let k = -1; k <= 1; k++) height.data[(((y1 + k) % S + S) % S) * S + x] = 0.05;
      y += len;
    }
    for (let yy = 0; yy < S; yy++) for (let k = 0; k < 3; k++) height.data[yy * S + ((x0 + k - 1 + S) % S)] = 0.05;
  }
  const m = reliefMaterial(canvas, height, { repeat, strength: 2.2, cavity: 0.35, roughness: 0.62 });
  return m;
};

export const buildKitchen = (scene: THREE.Scene, p: KitchenParams) => {
  const W = p.width, D = p.depth, H = p.height, R = p.brickRepeat;
  const brick = brickCanvas(p, 3);
  // bricks: relief from the drawing itself (mortar is the dark, low part)
  const brickHeight = fieldFromCanvas(brick);
  const wallMat = (len: number, hh: number) => {
    const c = document.createElement("canvas"); c.width = c.height = brick.width; c.getContext("2d")!.drawImage(brick, 0, 0);
    return reliefMaterial(c, brickHeight, { repeat: [len / R, hh / R], strength: 2.5, cavity: 0.2, roughness: 0.9 });
  };
  const concrete = (dark: string, light: string, rep: number, seed: number) => {
    const c = noiseCanvas({ size: 512, seed, dark, light, baseCells: 18, octaves: 5, contrast: 1.4, grain: 0.4 });
    return new THREE.MeshStandardMaterial({ map: toTexture(c, [rep, rep]), bumpMap: toTexture(c, [rep, rep]), bumpScale: 1, roughness: 0.85 });
  };
  const fp = p.floorPlanks, tile = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, D * 3),
    fp ? plankMaterial(fp.color ?? p.floor, fp.dark ?? p.floorDark, fp.board ?? 0.8, tile, [(W * 3) / tile, (D * 3) / tile], 8) : concrete(p.floorDark, p.floor, 8, 8));
  floor.rotation.x = -Math.PI / 2; floor.position.z = D * 0.5; floor.receiveShadow = true;
  scene.add(floor);
  const ceilMat = concrete("#8a8680", p.ceiling, 6, 9);
  ceilMat.emissive = new THREE.Color(p.ceiling); ceilMat.emissiveIntensity = 0.3; // a ceiling gets no direct light; this stands in for bounce
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, D * 3), ceilMat);
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, H, D * 0.5);
  scene.add(ceiling);
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.6), wallMat(W, H));
  back.position.set(0, H / 2, -D / 2); back.receiveShadow = true;
  scene.add(back);
  const [b0, b1] = p.tileBand;
  const backBand = new THREE.Mesh(new THREE.BoxGeometry(W, b1 - b0, 0.25), new THREE.MeshStandardMaterial({ map: toTexture(tileCanvas(p, 5), [W / (4 * (b1 - b0)), 1]), roughness: 0.4 }));
  backBand.position.set(0, (b0 + b1) / 2, -D / 2 + 0.4);
  scene.add(backBand);
  if (p.stoneBand) {
    const [s0, s1] = p.stoneBand;
    const stone = rubbleMaterial({ seed: 12, size: 512, courses: { rows: 8, width: [1.2, 3], rowVar: 0.35, joint: 0.2, round: 0.35, wobble: 0.2 }, light: p.stone, dark: p.stoneDark, mortar: "#2c3038", repeat: [W * 0.62 / 6, (s1 - s0) / 6], strength: 4, variation: 1.2 }).material;
    const m = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, s1 - s0, 0.5), stone);
    m.position.set(W * 0.19, (s0 + s1) / 2, -D / 2 + 0.5);
    scene.add(m);
  }
  // left wall with a window opening (four pieces around the hole) and the sky seen through it
  const { z: wz, width: ww, y0: wy0, y1: wy1 } = p.window, mat = wallMat(D, H);
  const piece = (z0: number, z1: number, y0: number, y1: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, y1 - y0, z1 - z0), mat);
    m.position.set(-W / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  };
  piece(-D / 2, wz - ww / 2, 0, H); piece(wz + ww / 2, D * 1.2, 0, H); piece(wz - ww / 2, wz + ww / 2, 0, wy0); piece(wz - ww / 2, wz + ww / 2, wy1, H);
  const sky = makeCanvas(64, 128);
  const grd = sky.ctx.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, "#8fb4e6"); grd.addColorStop(0.6, p.window.sky); grd.addColorStop(0.62, "#d8c8b0"); grd.addColorStop(1, "#c8b89e"); // sky over a pale horizon
  sky.ctx.fillStyle = grd; sky.ctx.fillRect(0, 0, 64, 128);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wy1 - wy0), new THREE.MeshBasicMaterial({ map: toTexture(sky.canvas), color: new THREE.Color().setScalar(p.window.glow), fog: false }));
  pane.rotation.y = Math.PI / 2; pane.position.set(-W / 2 - 0.5, (wy0 + wy1) / 2, wz);
  scene.add(pane);
  if (!p.windowFrame) {
    const frame = new THREE.MeshStandardMaterial({ color: "#d8d2c8", roughness: 0.7 });
    for (const [sy, sz] of [[wy1 - wy0, 0.28], [0.28, ww]] as const) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.35, sy, sz), frame);
      bar.position.set(-W / 2 + 0.1, (wy0 + wy1) / 2, wz);
      scene.add(bar);
    }
  }
  buildDressing(scene, p);
  const furniture: THREE.Group[] = [];
  if (p.table) {
    const t = p.table, wood = new THREE.MeshStandardMaterial({ map: toTexture(noiseCanvas({ size: 256, seed: 4, dark: "#8a6a3c", light: t.color, baseCells: 3, octaves: 5, contrast: 1.6, grain: 0.3 }), [3, 1]), roughness: 0.55 });
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(t.length, 0.28, t.width), wood); top.position.y = t.height; g.add(top);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, t.height, 0.4), wood);
      leg.position.set(x * (t.length / 2 - 0.5), t.height / 2, z * (t.width / 2 - 0.4)); g.add(leg);
    }
    g.position.set(t.x, 0, t.z); g.rotation.y = THREE.MathUtils.degToRad(t.yaw);
    furniture.push(g);
  }
  // plastic garden chair, simplified: seat, slatted back, arms, four legs
  const pl = new THREE.MeshStandardMaterial({ color: p.chair, roughness: 0.4 });
  for (const c of p.chairs) {
    const chair = new THREE.Group();
    const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => { const m = new THREE.Mesh(g, pl); m.position.set(x, y, z); m.rotation.x = rx; chair.add(m); };
    add(new THREE.BoxGeometry(2.6, 0.2, 2.5), 0, 2.1, 0);
    for (const sx of [-0.9, -0.3, 0.3, 0.9]) add(new THREE.BoxGeometry(0.4, 2.4, 0.16), sx, 3.5, -1.3, -0.14);
    add(new THREE.BoxGeometry(2.6, 0.5, 0.2), 0, 4.75, -1.47, -0.14);
    for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.28, 0.2, 2.4), sx * 1.35, 3.1, 0); add(new THREE.BoxGeometry(0.25, 1.0, 0.25), sx * 1.35, 2.6, 1.05); }
    for (const [x, z] of [[-1.2, -1.1], [1.2, -1.1], [-1.2, 1.1], [1.2, 1.1]]) add(new THREE.BoxGeometry(0.24, 2.1, 0.24), x, 1.05, z);
    chair.position.set(c.x, 0, c.z); chair.rotation.y = THREE.MathUtils.degToRad(c.yaw);
    furniture.push(chair);
  }
  for (const g of furniture) { g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; }); scene.add(g); }
};

/** the opt-in dressing: skirting, cornice, a real window, a rug, placed models */
const buildDressing = (scene: THREE.Scene, p: KitchenParams) => {
  const W = p.width, D = p.depth, H = p.height, back = -D / 2 + 0.3, left = -W / 2 + 0.3; // inner faces of the walls
  const k = new Kit();
  if (p.skirting) { // a board with a rounded bead and a small cap, along the back wall and the left wall
    const m = paint(p.skirting.color, 0.55), h = p.skirting.height ?? 0.7, xL = W / 2 - left;
    k.box([xL, h, 0.1], m, { pos: [(left + W / 2) / 2, h / 2, back + 0.05] }, 0.015);
    k.box([xL, 0.06, 0.14], m, { pos: [(left + W / 2) / 2, h + 0.03, back + 0.07] }, 0.02);
    k.cyl(0.035, 0.035, xL, m, { pos: [(left + W / 2) / 2, h - 0.06, back + 0.105], rot: [0, 0, 90] }, 8);
    const z0 = back, z1 = D * 1.2, zL = z1 - z0;
    k.box([0.1, h, zL], m, { pos: [left + 0.05, h / 2, (z0 + z1) / 2] }, 0.015);
    k.box([0.14, 0.06, zL], m, { pos: [left + 0.07, h + 0.03, (z0 + z1) / 2] }, 0.02);
    k.cyl(0.035, 0.035, zL, m, { pos: [left + 0.105, h - 0.06, (z0 + z1) / 2], rot: [90, 0, 0] }, 8);
  }
  if (p.cornice) { // stepped mouldings with a cove, under the ceiling
    const m = paint(p.cornice.color, 0.7), xL = W / 2 - left, x = (left + W / 2) / 2, z0 = back, z1 = D * 1.2, zc = (z0 + z1) / 2, zL = z1 - z0;
    for (const [hh, dd, y] of [[0.14, 0.42, H - 0.07], [0.1, 0.3, H - 0.19], [0.08, 0.18, H - 0.28], [0.05, 0.1, H - 0.345]] as const) {
      k.box([xL, hh, dd], m, { pos: [x, y, back + dd / 2] }, 0.02);
      k.box([dd, hh, zL], m, { pos: [left + dd / 2, y, zc] }, 0.02);
    }
    k.cyl(0.05, 0.05, xL, m, { pos: [x, H - 0.38, back + 0.08], rot: [0, 0, 90] }, 8);
    k.cyl(0.05, 0.05, zL, m, { pos: [left + 0.08, H - 0.38, zc], rot: [90, 0, 0] }, 8);
  }
  if (p.windowFrame) {
    const f = p.windowFrame, m = paint(f.color, 0.55), { z: wz, width: ww, y0, y1 } = p.window, wh = y1 - y0, yc = (y0 + y1) / 2, xw = -W / 2;
    // lining of the opening
    k.box([0.6, 0.08, ww], m, { pos: [xw, y1 - 0.04, wz] }); k.box([0.6, 0.08, ww], m, { pos: [xw, y0 + 0.04, wz] });
    for (const s of [-1, 1]) k.box([0.6, wh, 0.08], m, { pos: [xw, yc, wz + s * (ww / 2 - 0.04)] });
    // casement frame, glazing bars, glass
    k.extrude(frameShape(ww - 0.1, wh - 0.1, 0.24, 0.02), 0.16, m, { pos: [xw - 0.12, yc, wz], rot: [0, 90, 0] }, 0.02);
    const [cols, rows] = f.bars ?? [2, 3], iw = ww - 0.58, ih = wh - 0.58;
    for (let i = 1; i < cols; i++) k.box([0.1, ih, i === cols / 2 ? 0.12 : 0.07], m, { pos: [xw - 0.04, yc, wz - iw / 2 + (iw * i) / cols] }, 0.015);
    for (let j = 1; j < rows; j++) k.box([0.1, 0.07, iw], m, { pos: [xw - 0.04, y0 + 0.29 + (ih * j) / rows, wz] }, 0.015);
    k.box([0.02, ih, iw], glass("#9ab0d0", 0.12), { pos: [xw - 0.06, yc, wz] });
    // sill with an apron, architrave round the opening
    k.box([0.75, 0.12, ww + 0.8], m, { pos: [left + 0.2, y0 - 0.02, wz] }, 0.03);
    k.box([0.08, 0.32, ww + 0.4], m, { pos: [left + 0.04, y0 - 0.26, wz] }, 0.015);
    for (const s of [-1, 1]) k.box([0.1, wh + 0.36, 0.36], m, { pos: [left + 0.05, yc + 0.18, wz + s * (ww / 2 + 0.18)] }, 0.02);
    k.box([0.1, 0.36, ww + 0.72], m, { pos: [left + 0.05, y1 + 0.18, wz] }, 0.02);
    k.box([0.06, 0.08, ww + 0.86], m, { pos: [left + 0.1, y1 + 0.39, wz] }, 0.02);
    if (f.curtain !== "") { // rod on brackets, ball finials, two curtains tied back
      const rod = paint("#3a2a22", 0.45), ry = y1 + 0.75, rx = left + 0.55, len = ww + 3.0;
      k.cyl(0.05, 0.05, len, rod, { pos: [rx, ry, wz], rot: [90, 0, 0] }, 10);
      for (const s of [-1, 1]) {
        k.sphere(0.11, rod, { pos: [rx, ry, wz + s * (len / 2 + 0.08)] }, 12, 8);
        k.box([0.5, 0.06, 0.06], rod, { pos: [left + 0.28, ry, wz + s * (ww / 2 + 0.9)] });
        const c = models.get("curtain")({ width: 1.9, drop: ry - 0.35, color: f.curtain ?? "#5a3a5a", side: s < 0 ? 1 : -1 }, 61 + s);
        c.object.position.set(rx + 0.1, ry - 0.06, wz + s * (ww / 2 + 0.55)); c.object.rotation.y = Math.PI / 2;
        scene.add(c.object);
      }
    }
  }
  const built = k.build("room dressing");
  if (built.children.length) scene.add(built);
  if (p.rug) {
    const r = p.rug, o = models.get("rug")({ width: r.width, depth: r.depth, color: r.color, accent: r.accent, border: r.border }, 31).object;
    o.position.set(r.x, 0.002, r.z); o.rotation.y = THREE.MathUtils.degToRad(r.yaw ?? 0);
    scene.add(o);
  }
  (p.dressing ?? []).forEach((d, i) => {
    const o = models.get(d.model)(d.params ?? {}, d.seed ?? 101 + i * 17).object;
    o.position.set(...d.pos); o.rotation.y = THREE.MathUtils.degToRad(d.rotY ?? 0); o.scale.setScalar(d.scale ?? 1);
    scene.add(o);
  });
};
