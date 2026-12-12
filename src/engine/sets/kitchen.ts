// SET P — home kitchen interior: small-brick sandstone walls with a band of blue-grey tiles and a low stone band,
// a concrete floor and ceiling, a window in the left wall, a plank table and white plastic chairs.
// The room is open toward +Z and +X (where the camera stands). Furniture positions are parameters.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { fieldFromCanvas, reliefMaterial, rubbleMaterial, type Field } from "../tex/relief";
import { models } from "../models";
import { Kit, boxProjectUv, frameShape, withUvScale, type V3 } from "../models/kit";
import { glass, paint, snow, wood } from "../models/mats";
import { TOWN_HALL_ROOMS } from "./townHall";
import { HOME_ROOMS } from "./homeRooms";

export type KitchenParams = {
  width: number; depth: number; height: number;
  wall: string; wallDark: string; mortar: string; brickRows: number; brickRepeat: number;
  /** the band of blue-grey tiles on the back wall: [y0, y1], or null for none */
  tile: string; tileDark: string; tileBand: [number, number] | null;
  /** low band of rough stone on the back wall: [y0, y1], or null */
  stoneBand: [number, number] | null; stone: string; stoneDark: string;
  floor: string; floorDark: string; ceiling: string;
  /** the window in the left wall. view "night": a snowy street at night behind the glass (sky = the colour low in the
   *  sky), snow heaped on the sill outside and frost in the corners of the panes (snow 0..1.5, default 1) */
  window: { z: number; width: number; y0: number; y1: number; glow: number; sky: string; view?: "day" | "night"; snow?: number; moon?: boolean };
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
  dressing?: Dressing[];
  // ---- the rooms of "Don't Answer The Midnight Knock" (all opt-in too)
  /** a named room (see ROOMS): its preset is laid over the defaults, then anything the shot sets wins (window fields
   *  one by one). Shots add models with dressingExtra and leave preset ones out with hide (by id). */
  room?: string;
  dressingExtra?: Dressing[];
  hide?: string[];
  /** wallpaper on the walls instead of the bricks: a base colour, a second colour for the pattern, its accent;
   *  scale = studs per repeat */
  wallpaper?: { color: string; color2?: string; accent?: string; pattern?: "plain" | "stripe" | "floral" | "damask" | "stars"; scale?: number };
  /** the lower walls: painted tongue-and-groove boards or raised panels up to a dado rail */
  wainscot?: { color: string; height?: number; style?: "boards" | "panels"; wood?: boolean };
  /** glazed tiles up the walls (a bathroom): colour, a border row in color2, grout; "metro" = brick-bond bricks */
  wallTiles?: { color: string; color2?: string; grout?: string; height: number; size?: number; style?: "square" | "metro" };
  /** a tiled floor instead of concrete or boards: "check" (two colours), "plain", "victorian" (a border-less
   *  diamond pattern of color, color2 and a small accent square) */
  floorTiles?: { color: string; color2?: string; accent?: string; grout?: string; size?: number; pattern?: "check" | "plain" | "victorian" };
  /** a picture rail round the walls */
  pictureRail?: { color: string; y?: number };
  /** an opening through the back wall (centre x, clear width and height from the floor) with an architrave round it,
   *  left empty for a door model (frontDoor) to stand in */
  doorway?: { x: number; width: number; height: number; trim?: string };
  /** a wall closing the room's right side, its inner face at x (the camera then stands inside the room) */
  rightWall?: { x: number };
  /** extra point lights (a lamp out of shot, the glow from a landing) */
  lights?: { pos: V3; color?: string; intensity?: number; distance?: number }[];
};
export type Dressing = { id?: string; model: string; params?: Record<string, unknown>; pos: [number, number, number]; rotY?: number; scale?: number; seed?: number };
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

export const buildKitchen = (scene: THREE.Scene, p0: KitchenParams) => {
  const p = applyRoom(p0);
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
  const fp = p.floorPlanks, tile = 8, ft = p.floorTiles;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, D * 3),
    ft ? floorTileMaterial(ft, [(W * 3) / (4 * (ft.size ?? 1.2)), (D * 3) / (4 * (ft.size ?? 1.2))])
      : fp ? plankMaterial(fp.color ?? p.floor, fp.dark ?? p.floorDark, fp.board ?? 0.8, tile, [(W * 3) / tile, (D * 3) / tile], 8) : concrete(p.floorDark, p.floor, 8, 8));
  floor.rotation.x = -Math.PI / 2; floor.position.z = D * 0.5; floor.receiveShadow = true;
  scene.add(floor);
  const ceilMat = concrete("#8a8680", p.ceiling, 6, 9);
  ceilMat.emissive = new THREE.Color(p.ceiling); ceilMat.emissiveIntensity = 0.3; // a ceiling gets no direct light; this stands in for bounce
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W * 3, D * 3), ceilMat);
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, H, D * 0.5);
  scene.add(ceiling);
  // wallpapered walls are boxes with UVs projected in room space, so the pattern runs on unbroken across the pieces
  const paper = p.wallpaper ? wallpaperMaterial(p.wallpaper) : null;
  const paperBox = (size: V3, pos: V3) => {
    const g = new THREE.BoxGeometry(...size).toNonIndexed(); g.translate(...pos); boxProjectUv(g, paper!.userData.uvScale);
    const m = new THREE.Mesh(g, paper!); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  if (paper || p.doorway) {
    const pieces: [number, number, number, number][] = []; // x0, x1, y0, y1
    const d = p.doorway;
    if (d) pieces.push([-W / 2, d.x - d.width / 2, 0, H], [d.x + d.width / 2, W / 2, 0, H], [d.x - d.width / 2, d.x + d.width / 2, d.height, H]);
    else pieces.push([-W / 2, W / 2, 0, H]);
    const bm = paper ? null : wallMat(W, H);
    for (const [x0, x1, y0, y1] of pieces) {
      if (paper) paperBox([x1 - x0, y1 - y0, 0.6], [(x0 + x1) / 2, (y0 + y1) / 2, -D / 2]);
      else { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.6), bm!); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -D / 2); m.receiveShadow = true; m.castShadow = true; scene.add(m); }
    }
  } else {
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.6), wallMat(W, H));
    back.position.set(0, H / 2, -D / 2); back.receiveShadow = true;
    scene.add(back);
  }
  if (p.rightWall) {
    const x = p.rightWall.x + 0.3;
    if (paper) paperBox([0.6, H, D * 1.2 + D / 2], [x, H / 2, (D * 1.2 - D / 2) / 2]);
    else { const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, H, D * 1.7), wallMat(D, H)); m.position.set(x, H / 2, D * 0.35); m.receiveShadow = true; scene.add(m); }
  }
  if (p.tileBand) {
    const [b0, b1] = p.tileBand;
    const backBand = new THREE.Mesh(new THREE.BoxGeometry(W, b1 - b0, 0.25), new THREE.MeshStandardMaterial({ map: toTexture(tileCanvas(p, 5), [W / (4 * (b1 - b0)), 1]), roughness: 0.4 }));
    backBand.position.set(0, (b0 + b1) / 2, -D / 2 + 0.4);
    scene.add(backBand);
  }
  if (p.stoneBand) {
    const [s0, s1] = p.stoneBand;
    const stone = rubbleMaterial({ seed: 12, size: 512, courses: { rows: 8, width: [1.2, 3], rowVar: 0.35, joint: 0.2, round: 0.35, wobble: 0.2 }, light: p.stone, dark: p.stoneDark, mortar: "#2c3038", repeat: [W * 0.62 / 6, (s1 - s0) / 6], strength: 4, variation: 1.2 }).material;
    const m = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, s1 - s0, 0.5), stone);
    m.position.set(W * 0.19, (s0 + s1) / 2, -D / 2 + 0.5);
    scene.add(m);
  }
  // left wall with a window opening (four pieces around the hole) and the sky seen through it
  const { z: wz, width: ww, y0: wy0, y1: wy1 } = p.window, mat = paper ? null : wallMat(D, H);
  const piece = (z0: number, z1: number, y0: number, y1: number) => {
    if (paper) return paperBox([0.6, y1 - y0, z1 - z0], [-W / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, y1 - y0, z1 - z0), mat!);
    m.position.set(-W / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
  };
  piece(-D / 2, wz - ww / 2, 0, H); piece(wz + ww / 2, D * 1.2, 0, H); piece(wz - ww / 2, wz + ww / 2, 0, wy0); piece(wz - ww / 2, wz + ww / 2, wy1, H);
  let skyCanvas: HTMLCanvasElement;
  if (p.window.view === "night") skyCanvas = nightView(ww, wy1 - wy0, p.window.sky, p.window.moon !== false, 77);
  else {
    const sky = makeCanvas(64, 128);
    const grd = sky.ctx.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, "#8fb4e6"); grd.addColorStop(0.6, p.window.sky); grd.addColorStop(0.62, "#d8c8b0"); grd.addColorStop(1, "#c8b89e"); // sky over a pale horizon
    sky.ctx.fillStyle = grd; sky.ctx.fillRect(0, 0, 64, 128);
    skyCanvas = sky.canvas;
  }
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wy1 - wy0), new THREE.MeshBasicMaterial({ map: toTexture(skyCanvas), color: new THREE.Color().setScalar(p.window.glow), fog: false }));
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
  if (p.room || p.wallpaper || p.wainscot || p.wallTiles || p.pictureRail || p.doorway || p.rightWall || p.window.view === "night" || p.lights) buildRoomDressing(scene, p);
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
  if (p.skirting && !p.doorway && !p.rightWall) { // a board with a rounded bead and a small cap, along the back wall and the left wall
    const m = paint(p.skirting.color, 0.55), h = p.skirting.height ?? 0.7, xL = W / 2 - left;
    k.box([xL, h, 0.1], m, { pos: [(left + W / 2) / 2, h / 2, back + 0.05] }, 0.015);
    k.box([xL, 0.06, 0.14], m, { pos: [(left + W / 2) / 2, h + 0.03, back + 0.07] }, 0.02);
    k.cyl(0.035, 0.035, xL, m, { pos: [(left + W / 2) / 2, h - 0.06, back + 0.105], rot: [0, 0, 90] }, 8);
    const z0 = back, z1 = D * 1.2, zL = z1 - z0;
    k.box([0.1, h, zL], m, { pos: [left + 0.05, h / 2, (z0 + z1) / 2] }, 0.015);
    k.box([0.14, 0.06, zL], m, { pos: [left + 0.07, h + 0.03, (z0 + z1) / 2] }, 0.02);
    k.cyl(0.035, 0.035, zL, m, { pos: [left + 0.105, h - 0.06, (z0 + z1) / 2], rot: [90, 0, 0] }, 8);
  }
  if (p.cornice && !p.doorway && !p.rightWall) { // stepped mouldings with a cove, under the ceiling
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
  const hide = new Set(p.hide ?? []);
  [...(p.dressing ?? []), ...(p.dressingExtra ?? [])].forEach((d, i) => {
    if (d.id && hide.has(d.id)) return;
    const o = models.get(d.model)(d.params ?? {}, d.seed ?? 101 + i * 17).object;
    o.position.set(...d.pos); o.rotation.y = THREE.MathUtils.degToRad(d.rotY ?? 0); o.scale.setScalar(d.scale ?? 1);
    scene.add(o);
  });
};

// ================================================================ the rooms of "Don't Answer The Midnight Knock"
// Night rooms built from the same set: wallpaper, panelling, tiles, a snowy street outside the window, warm lamps.
// Everything below is opt-in: a kitchen without these params builds exactly as before.

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** lay the named room's preset over the defaults; a param the shot set (one that differs from the default) wins */
export const applyRoom = (p: KitchenParams): KitchenParams => {
  if (!p.room) return p;
  const preset = ROOMS[p.room];
  if (!preset) throw new Error(`kitchen: unknown room "${p.room}" (rooms: ${Object.keys(ROOMS).join(", ")})`);
  const def = KITCHEN_DEFAULTS as unknown as Record<string, unknown>, out: Record<string, unknown> = { ...def, ...preset };
  for (const [k, v] of Object.entries(p)) if (k !== "window" && (!(k in preset) || !same(v, def[k]))) out[k] = v;
  const w: Record<string, unknown> = { ...KITCHEN_DEFAULTS.window, ...preset.window }, dw = KITCHEN_DEFAULTS.window as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(p.window ?? {})) if (!same(v, dw[k])) w[k] = v;
  out.window = w;
  return out as KitchenParams;
};

const matCache = new Map<string, THREE.Material>();
const cached = <M extends THREE.Material>(key: string, make: () => M): M => { if (!matCache.has(key)) matCache.set(key, make()); return matCache.get(key) as M; };
const col = (c: string) => new THREE.Color(c);
const hexOf = (c: THREE.Color) => "#" + c.getHexString();
const shadeHex = (c: string, k: number) => hexOf(col(c).multiplyScalar(k));
const overlayNoise = (ctx: CanvasRenderingContext2D, S: number, seed: number, alpha: number, cells = 30) => {
  const n = noiseCanvas({ size: S, seed, dark: "#000000", light: "#ffffff", baseCells: cells, octaves: 4, contrast: 1.1, grain: 0.6 });
  ctx.globalAlpha = alpha; ctx.globalCompositeOperation = "overlay"; ctx.drawImage(n, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
};
const star5 = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot = 0) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
};

/** wallpaper: one repeat is `scale` studs square. Patterns drawn in a half-drop so they tile; a little paper grain and
 *  a faint emboss from the pattern. */
export const wallpaperMaterial = (w: NonNullable<KitchenParams["wallpaper"]>) => cached("paper " + JSON.stringify(w), () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(91), base = w.color, c2 = w.color2 ?? shadeHex(base, 1.25), ac = w.accent ?? shadeHex(base, 0.8);
  ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
  const each = (n: number, fn: (x: number, y: number, i: number) => void) => { // a half-drop grid of n x n motifs, drawn wrapped
    for (let i = 0; i < n; i++) for (let j = -1; j <= n; j++) {
      const x = (i + 0.5) * (S / n), y = (j + 0.5 + (i % 2) * 0.5) * (S / n);
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const xx = x + ox, yy = y + oy; if (xx > -S / n && xx < S + S / n && yy > -S / n && yy < S + S / n) fn(xx, yy, i * 31 + j); }
    }
  };
  const pat = w.pattern ?? "plain";
  if (pat === "stripe") {
    for (let i = 0; i < 4; i++) {
      const x = i * 128;
      ctx.fillStyle = c2; ctx.fillRect(x + 8, 0, 52, S);
      ctx.fillStyle = ac; ctx.fillRect(x + 82, 0, 5, S); ctx.fillRect(x + 100, 0, 5, S);
    }
  } else if (pat === "stars") {
    each(4, (x, y, i) => { ctx.fillStyle = c2; star5(ctx, x, y, 17, (i % 5) * 0.2); ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(x + 64, y + 10, 4, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(x - 30, y + 50, 3, 0, Math.PI * 2); ctx.fill(); });
    // a faint thin stripe behind
    ctx.globalAlpha = 0.18; ctx.fillStyle = ac; for (let i = 0; i < 8; i++) ctx.fillRect(i * 64 + 30, 0, 4, S); ctx.globalAlpha = 1;
  } else if (pat === "floral") {
    ctx.globalAlpha = 0.22; ctx.strokeStyle = c2; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); for (let y = 0; y <= S; y += 8) { const x = i * 128 + 64 + Math.sin((y / S) * Math.PI * 4) * 18; if (y) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
    ctx.globalAlpha = 1;
    each(3, (x, y, i) => {
      const a = ((i * 37) % 7) * 0.3 - 0.9;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.strokeStyle = ac; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 6); ctx.quadraticCurveTo(10, 30, 2, 52); ctx.stroke();
      ctx.fillStyle = ac;
      for (const s of [-1, 1]) { ctx.save(); ctx.translate(s * 9, 30); ctx.rotate(s * 0.9); ctx.beginPath(); ctx.ellipse(0, 0, 13, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
      ctx.fillStyle = c2;
      for (let k = 0; k < 5; k++) { const b = (k / 5) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(b) * 8, Math.sin(b) * 8 - 4, 9, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = shadeHex(c2, 0.8); ctx.beginPath(); ctx.arc(0, -4, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = shadeHex(c2, 0.62); ctx.beginPath(); ctx.arc(1, -5, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  } else if (pat === "damask") {
    each(2, (x, y) => {
      ctx.save(); ctx.translate(x, y); ctx.fillStyle = c2;
      for (const s of [-1, 1]) { // a mirrored medallion: an onion outline, leaves curling out, a stem and a crown
        ctx.save(); ctx.scale(s, 1);
        ctx.beginPath(); ctx.moveTo(0, -100); ctx.bezierCurveTo(30, -70, 70, -40, 60, 0); ctx.bezierCurveTo(52, 40, 20, 60, 0, 100); ctx.lineTo(0, 80); ctx.bezierCurveTo(14, 56, 40, 30, 44, 0); ctx.bezierCurveTo(48, -30, 22, -60, 0, -76); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, -40); ctx.bezierCurveTo(16, -30, 26, -6, 18, 14); ctx.bezierCurveTo(12, 28, 4, 34, 0, 44); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(60, 0); ctx.bezierCurveTo(90, -10, 110, 20, 96, 40); ctx.bezierCurveTo(90, 26, 80, 14, 62, 12); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.ellipse(22, -100, 10, 5, -0.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = ac; ctx.beginPath(); ctx.arc(0, -6, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c2; for (const [dx, dy] of [[128, 0], [-128, 0]]) { ctx.beginPath(); ctx.arc(dx, dy, 10, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    });
  }
  // paper: fine grain, and a gentle fade (old paper)
  overlayNoise(ctx, S, 92 + Math.floor(r() * 9), 0.12, 40);
  const relief = makeCanvas(S); relief.ctx.drawImage(canvas, 0, 0);
  const m = reliefMaterial(canvas, fieldFromCanvas(relief.canvas), { repeat: [1, 1], strength: pat === "damask" ? 1.0 : 0.45, cavity: 0.04, roughness: 0.88 });
  return withUvScale(m, w.scale ?? 3.2);
});

/** glazed wall tiles: four square tiles (or brick-bond "metro" bricks four across, eight high) per canvas */
const wallTileMaterial = (t: NonNullable<KitchenParams["wallTiles"]>) => cached("wtile " + JSON.stringify(t), () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(57), metro = t.style === "metro";
  const height: Field = { data: new Float32Array(S * S).fill(0.85), size: S };
  ctx.fillStyle = t.grout ?? "#b8bab4"; ctx.fillRect(0, 0, S, S);
  const rows = metro ? 8 : 4, tw = 128, th = S / rows, g = 4, a = col(t.color), c = new THREE.Color();
  for (let j = 0; j < rows; j++) for (let i = -1; i < 5; i++) {
    const x0 = i * tw + (metro && j % 2 ? tw / 2 : 0), y0 = j * th;
    c.copy(a).multiplyScalar(0.94 + r() * 0.08);
    const gr = ctx.createLinearGradient(x0, y0, x0, y0 + th); gr.addColorStop(0, hexOf(c.clone().multiplyScalar(1.05))); gr.addColorStop(1, hexOf(c.clone().multiplyScalar(0.92)));
    ctx.fillStyle = gr; ctx.fillRect(x0 + g, y0 + g, tw - 2 * g, th - 2 * g);
    for (let y = Math.max(0, y0); y < Math.min(S, y0 + th); y++) for (let x = Math.max(0, x0); x < Math.min(S, x0 + tw); x++) {
      const e = Math.min(x - x0, x0 + tw - 1 - x, y - y0, y0 + th - 1 - y);
      if (e < g) height.data[y * S + x] = 0.05 + 0.2 * (e / g); else if (e < g + 5) height.data[y * S + x] = 0.55 + 0.06 * (e - g);
    }
  }
  const m = reliefMaterial(canvas, height, { repeat: [1, 1], strength: 2.4, cavity: 0.25, roughness: 0.16 });
  return withUvScale(m, 4 * (t.size ?? 0.9));
});

/** floor tiles, 4 x 4 per canvas: a chequerboard, plain, or Victorian octagons with small accent squares between */
const floorTileMaterial = (t: NonNullable<KitchenParams["floorTiles"]>, repeat: [number, number]) => {
  const key = "ftile " + JSON.stringify(t) + repeat.join(), hit = matCache.get(key); if (hit) return hit;
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(73), n = 4, tw = S / n, g = 3, pat = t.pattern ?? "check";
  const height: Field = { data: new Float32Array(S * S).fill(0.8), size: S };
  ctx.fillStyle = t.grout ?? "#8a867e"; ctx.fillRect(0, 0, S, S);
  const c = new THREE.Color();
  const groutAt = (x: number, y: number) => { height.data[(((y % S) + S) % S) * S + (((x % S) + S) % S)] = 0.08; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x0 = i * tw, y0 = j * tw, alt = (i + j) % 2 === 1;
    if (pat === "victorian") {
      const cut = tw * 0.27;
      c.set(alt ? t.color2 ?? "#8a3a2a" : t.color).multiplyScalar(0.92 + r() * 0.12);
      ctx.fillStyle = hexOf(c);
      ctx.beginPath(); ctx.moveTo(x0 + cut, y0 + g); ctx.lineTo(x0 + tw - cut, y0 + g); ctx.lineTo(x0 + tw - g, y0 + cut); ctx.lineTo(x0 + tw - g, y0 + tw - cut); ctx.lineTo(x0 + tw - cut, y0 + tw - g); ctx.lineTo(x0 + cut, y0 + tw - g); ctx.lineTo(x0 + g, y0 + tw - cut); ctx.lineTo(x0 + g, y0 + cut); ctx.closePath(); ctx.fill();
      ctx.fillStyle = t.accent ?? "#1e1e22"; // the small square where four octagons meet (drawn centred on the corner)
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.PI / 4); ctx.fillRect(-cut * 0.62, -cut * 0.62, cut * 1.24, cut * 1.24); ctx.restore();
      if (i === 0 || j === 0) { ctx.save(); ctx.translate(i === 0 ? x0 + S : x0, j === 0 ? y0 + S : y0); ctx.rotate(Math.PI / 4); ctx.fillRect(-cut * 0.62, -cut * 0.62, cut * 1.24, cut * 1.24); ctx.restore(); }
      for (let k = 0; k < tw; k++) { // grout round the octagon edges (approximate: the bevelled corners too)
        groutAt(x0 + k, y0); groutAt(x0, y0 + k);
        if (k < cut) { groutAt(x0 + cut - k, y0 + k); groutAt(x0 + tw - cut + k, y0 + k); groutAt(x0 + k, y0 + tw - cut + k); groutAt(x0 + tw - k, y0 + tw - cut + k); }
      }
    } else {
      c.set(pat === "check" && alt ? t.color2 ?? "#1e2228" : t.color).multiplyScalar(0.93 + r() * 0.1);
      ctx.fillStyle = hexOf(c); ctx.fillRect(x0 + g, y0 + g, tw - 2 * g, tw - 2 * g);
      for (let k = 0; k < tw; k++) for (let d = -2; d <= 2; d++) { groutAt(x0 + k, y0 + d); groutAt(x0 + d, y0 + k); }
    }
  }
  overlayNoise(ctx, S, 74, 0.1, 24);
  const m = reliefMaterial(canvas, height, { repeat, strength: 2.2, cavity: 0.3, roughness: 0.3 });
  matCache.set(key, m);
  return m;
};

/** painted tongue-and-groove boarding: 8 boards per 4 studs, a V-groove with a highlighted edge between them */
const boardsMaterial = (color: string) => cached("boards " + color, () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(19), bw = S / 8;
  const height: Field = { data: new Float32Array(S * S).fill(0.8), size: S };
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = shadeHex(color, 0.95 + r() * 0.08); ctx.fillRect(i * bw, 0, bw, S);
    ctx.fillStyle = shadeHex(color, 0.55); ctx.fillRect(i * bw, 0, 4, S);
    ctx.fillStyle = shadeHex(color, 1.12); ctx.fillRect(i * bw + 4, 0, 3, S);
    for (let y = 0; y < S; y++) for (let k = 0; k < 6; k++) height.data[y * S + i * bw + k] = 0.1 + k * 0.12;
  }
  overlayNoise(ctx, S, 20, 0.1, 12);
  return withUvScale(reliefMaterial(canvas, height, { repeat: [1, 1], strength: 2, cavity: 0.2, roughness: 0.5 }), 4);
});

/** what you see through the window at night: a deep sky (sky = the colour low down), stars, the moon, the snowy roofs
 *  and lit windows of the houses across the street, a lamp-post glowing on the snow, snow falling */
const nightView = (ww: number, wh: number, sky: string, moon: boolean, seed: number) => {
  const Wc = 512, Hc = Math.max(64, Math.round((512 * wh) / ww)), { canvas, ctx } = makeCanvas(Wc, Hc), r = rng(seed);
  const grd = ctx.createLinearGradient(0, 0, 0, Hc);
  grd.addColorStop(0, "#060a1e"); grd.addColorStop(0.5, "#121a3a"); grd.addColorStop(0.78, sky); grd.addColorStop(1, sky);
  ctx.fillStyle = grd; ctx.fillRect(0, 0, Wc, Hc);
  for (let i = 0; i < 70; i++) { ctx.globalAlpha = 0.25 + r() * 0.6; ctx.fillStyle = "#e8eeff"; ctx.fillRect(r() * Wc, r() * Hc * 0.5, 1.5, 1.5); }
  ctx.globalAlpha = 1;
  if (moon) {
    const mx = Wc * 0.74, my = Hc * 0.17, mr = Wc * 0.055;
    const halo = ctx.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 5); halo.addColorStop(0, "rgba(210,220,255,0.38)"); halo.addColorStop(1, "rgba(210,220,255,0)");
    ctx.fillStyle = halo; ctx.fillRect(0, 0, Wc, Hc);
    ctx.fillStyle = "#f6f2de"; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(180,176,160,0.45)"; for (const [dx, dy, rr] of [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.16], [-0.1, 0.35, 0.12]]) { ctx.beginPath(); ctx.arc(mx + dx * mr, my + dy * mr, rr * mr, 0, Math.PI * 2); ctx.fill(); }
  }
  // two rows of houses: the far one small and dim, the near one across the street bigger
  const row = (base: number, hmin: number, hmax: number, wmin: number, wmax: number, wall: string, lit: number, scale: number) => {
    let x = -r() * 40;
    while (x < Wc + 20) {
      const w = wmin + r() * (wmax - wmin), h = hmin + r() * (hmax - hmin), top = base - h, roofH = w * (0.3 + r() * 0.2), gable = r() < 0.55;
      ctx.fillStyle = wall; ctx.fillRect(x, top, w, base - top + 2);
      // roof: a gable end or a long pitched roof seen from the front, thick snow along it
      ctx.beginPath();
      if (gable) { ctx.moveTo(x - 3, top); ctx.lineTo(x + w / 2, top - roofH); ctx.lineTo(x + w + 3, top); }
      else { ctx.moveTo(x - 3, top); ctx.lineTo(x + w * 0.15, top - roofH * 0.7); ctx.lineTo(x + w * 0.85, top - roofH * 0.7); ctx.lineTo(x + w + 3, top); }
      ctx.closePath(); ctx.fillStyle = shadeHex(wall, 0.8); ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = "#c8d4ee"; ctx.fill(); ctx.fillStyle = "#9eaccc"; ctx.fillRect(x - 4, top - 4 * scale, w + 8, 4 * scale); ctx.restore();
      ctx.strokeStyle = "#dfe8f8"; ctx.lineWidth = 3 * scale; ctx.lineJoin = "round"; ctx.stroke();
      const chx = x + w * (0.2 + r() * 0.5), chTop = (gable ? top - roofH * 0.75 : top - roofH * 0.7) - 8 * scale;
      if (r() < 0.7) { ctx.fillStyle = shadeHex(wall, 0.7); ctx.fillRect(chx, chTop, 7 * scale, 16 * scale); ctx.fillStyle = "#e2eaf8"; ctx.beginPath(); ctx.ellipse(chx + 3.5 * scale, chTop, 5 * scale, 2.4 * scale, 0, 0, Math.PI * 2); ctx.fill(); }
      const cols = Math.max(1, Math.floor(w / (22 * scale))), rows = Math.max(1, Math.floor(h / (24 * scale)));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const wx = x + ((i + 0.5) * w) / cols - 4 * scale, wy = top + 7 * scale + j * 24 * scale, on = r() < lit;
        if (wy + 11 * scale > base - 2) continue;
        if (on) { ctx.shadowColor = "#ffb050"; ctx.shadowBlur = 10 * scale; }
        ctx.fillStyle = on ? (r() < 0.5 ? "#ffcf7a" : "#ffb860") : "#0b0e1c"; ctx.fillRect(wx, wy, 8 * scale, 11 * scale);
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#dfe8f8"; ctx.fillRect(wx - 1, wy + 11 * scale, 10 * scale, 2 * scale); // snow on the sill
      }
      x += w + 2 + r() * 6;
    }
  };
  row(Hc * 0.66, Hc * 0.1, Hc * 0.2, 40, 80, "#1a2040", 0.3, 0.7);
  row(Hc * 0.86, Hc * 0.2, Hc * 0.34, 90, 150, "#121632", 0.45, 1.25);
  // the street: deep snow, a lamp-post throwing a warm pool on it
  const sg = ctx.createLinearGradient(0, Hc * 0.85, 0, Hc); sg.addColorStop(0, "#9aa8c8"); sg.addColorStop(1, "#6e7ca4");
  ctx.fillStyle = sg; ctx.fillRect(0, Hc * 0.85, Wc, Hc * 0.15);
  const lx = Wc * 0.3, ly = Hc * 0.6;
  const pool = ctx.createRadialGradient(lx, Hc * 0.93, 4, lx, Hc * 0.93, 90); pool.addColorStop(0, "rgba(255,200,120,0.55)"); pool.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = pool; ctx.fillRect(0, Hc * 0.8, Wc, Hc * 0.2);
  ctx.fillStyle = "#0a0c16"; ctx.fillRect(lx - 2.5, ly, 5, Hc * 0.93 - ly); ctx.fillRect(lx - 8, ly - 4, 16, 5);
  const lamp = ctx.createRadialGradient(lx, ly - 10, 2, lx, ly - 10, 40); lamp.addColorStop(0, "rgba(255,226,160,1)"); lamp.addColorStop(0.25, "rgba(255,190,100,0.5)"); lamp.addColorStop(1, "rgba(255,190,100,0)");
  ctx.fillStyle = lamp; ctx.fillRect(lx - 40, ly - 50, 80, 80);
  ctx.fillStyle = "#fff4d8"; ctx.fillRect(lx - 5, ly - 16, 10, 12);
  ctx.fillStyle = "#e8eef8"; ctx.beginPath(); ctx.ellipse(lx, ly - 17, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  // falling snow, bigger flakes nearer
  for (let i = 0; i < 260; i++) {
    const near = r(), rr = 0.7 + near * near * 2.6;
    ctx.globalAlpha = 0.45 + near * 0.5; ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(r() * Wc, r() * Hc, rr, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  return canvas;
};

/** frost feathering in from the corners of each pane (the glass is cols x rows panes) */
const frostMaterial = (cols: number, rows: number, aspect: number) => cached(`frost ${cols} ${rows} ${aspect.toFixed(2)}`, () => {
  const Wc = 512, Hc = Math.round(512 / aspect), { canvas, ctx } = makeCanvas(Wc, Hc), r = rng(5);
  const pw = Wc / cols, ph = Hc / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const corners: [number, number, number][] = [[i * pw, (j + 1) * ph, 1], [(i + 1) * pw, (j + 1) * ph, 1], [i * pw, j * ph, 0.5], [(i + 1) * pw, j * ph, 0.5]];
    for (const [cx, cy, k] of corners) {
      const R = Math.min(pw, ph) * (0.32 + 0.2 * k);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, `rgba(240,246,255,${0.85 * k})`); g.addColorStop(0.55, `rgba(230,240,255,${0.35 * k})`); g.addColorStop(1, "rgba(230,240,255,0)");
      ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      ctx.strokeStyle = `rgba(250,252,255,${0.5 * k})`; ctx.lineWidth = 1.2;
      for (let f = 0; f < 10 * k + 3; f++) { // frost ferns
        const a = r() * Math.PI * 2, len = R * (0.3 + r() * 0.6);
        let x = cx, y = cy; ctx.beginPath(); ctx.moveTo(x, y);
        for (let s = 0; s < 6; s++) { x += Math.cos(a + (r() - 0.5) * 0.8) * len / 6; y += Math.sin(a + (r() - 0.5) * 0.8) * len / 6; ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }
  }
  const t = toTexture(canvas); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.6, emissive: "#1a2030", emissiveIntensity: 1 });
});

type Run = { axis: "x" | "z"; at: number; a: number; b: number; n: 1 | -1 };
/** room dressing for the new params: panelling, tiles, rails, the doorway's architrave, snow outside, frost, lights */
const buildRoomDressing = (scene: THREE.Scene, p: KitchenParams) => {
  const W = p.width, D = p.depth, H = p.height, back = -D / 2 + 0.3, left = -W / 2 + 0.3, right = p.rightWall ? p.rightWall.x : W / 2;
  const k = new Kit(), d = p.doorway, AW = 0.45; // architrave width
  const runs: Run[] = [];
  if (d) runs.push({ axis: "x", at: back, a: left, b: d.x - d.width / 2 - AW, n: 1 }, { axis: "x", at: back, a: d.x + d.width / 2 + AW, b: right, n: 1 });
  else runs.push({ axis: "x", at: back, a: left, b: right, n: 1 });
  runs.push({ axis: "z", at: left, a: back, b: D * 1.2, n: 1 });
  if (p.rightWall) runs.push({ axis: "z", at: right, a: back, b: D * 1.2, n: -1 });
  const box = (r: Run, a: number, b: number, y0: number, y1: number, d0: number, d1: number, m: THREE.Material, bevel = 0) => {
    if (b - a < 0.02) return;
    if (r.axis === "x") k.box([b - a, y1 - y0, d1 - d0], m, { pos: [(a + b) / 2, (y0 + y1) / 2, r.at + r.n * (d0 + d1) / 2] }, bevel);
    else k.box([d1 - d0, y1 - y0, b - a], m, { pos: [r.at + r.n * (d0 + d1) / 2, (y0 + y1) / 2, (a + b) / 2] }, bevel);
  };
  const rod = (r: Run, y: number, dd: number, rad: number, m: THREE.Material) => {
    if (r.axis === "x") k.cyl(rad, rad, r.b - r.a, m, { pos: [(r.a + r.b) / 2, y, r.at + r.n * dd], rot: [0, 0, 90] }, 8);
    else k.cyl(rad, rad, r.b - r.a, m, { pos: [r.at + r.n * dd, y, (r.a + r.b) / 2], rot: [90, 0, 0] }, 8);
  };
  // glazed tiles, a border row, a rounded capping
  let tileTop = 0;
  if (p.wallTiles) {
    const t = p.wallTiles, m = wallTileMaterial(t), cap = paint(t.color2 ?? shadeHex(t.color, 0.9), 0.2);
    tileTop = t.height;
    for (const r of runs) {
      box(r, r.a, r.b, 0, t.height, 0, 0.07, m);
      if (t.color2) box(r, r.a, r.b, t.height - 0.32, t.height, 0.0, 0.08, paint(t.color2, 0.18), 0.01);
      box(r, r.a, r.b, t.height, t.height + 0.1, 0, 0.1, cap, 0.02);
      rod(r, t.height + 0.03, 0.1, 0.06, cap);
    }
  }
  // panelling to a dado rail
  if (p.wainscot) {
    const w = p.wainscot, h = w.height ?? 3.0, panels = w.style === "panels";
    const solid = w.wood ? wood(w.color, { dark: shadeHex(w.color, 0.7), scale: 2.2, seed: 6, grain: 0.8 }) : paint(w.color, 0.5);
    const face = panels ? solid : boardsMaterial(w.color);
    for (const r of runs) {
      box(r, r.a, r.b, tileTop, h, 0, 0.07, face);
      if (panels) { // stiles and rails standing proud, raised fields between them
        const len = r.b - r.a, n = Math.max(1, Math.round(len / 2.6)), pw = len / n, y0 = tileTop + 0.7, y1 = h - 0.3;
        box(r, r.a, r.b, y1, h - 0.12, 0.07, 0.12, solid, 0.01); box(r, r.a, r.b, tileTop + 0.55, y0, 0.07, 0.12, solid, 0.01);
        for (let i = 0; i <= n; i++) { const x = r.a + i * pw; box(r, x - 0.14, x + 0.14, y0, y1, 0.07, 0.12, solid, 0.01); }
        for (let i = 0; i < n; i++) {
          const a = r.a + i * pw + 0.3, b = r.a + (i + 1) * pw - 0.3;
          box(r, a, b, y0 + 0.16, y1 - 0.16, 0.07, 0.13, solid, 0.05);
          box(r, a + 0.2, b - 0.2, y0 + 0.36, y1 - 0.36, 0.12, 0.15, solid, 0.03);
        }
      }
      const rail = w.wood ? solid : paint(shadeHex(w.color, 0.92), 0.45);
      box(r, r.a, r.b, h - 0.12, h + 0.06, 0, 0.16, rail, 0.03);
      box(r, r.a, r.b, h + 0.06, h + 0.12, 0, 0.11, rail, 0.02);
      rod(r, h - 0.05, 0.16, 0.05, rail);
    }
  }
  // skirting and cornice along every run (the old ones cover only the back and left walls without a doorway)
  if (p.skirting && (p.doorway || p.rightWall)) {
    const m = paint(p.skirting.color, 0.55), h = p.skirting.height ?? 0.7;
    for (const r of runs) { box(r, r.a, r.b, 0, h, 0.07, 0.17, m, 0.015); box(r, r.a, r.b, h, h + 0.06, 0.07, 0.21, m, 0.02); rod(r, h - 0.06, 0.18, 0.035, m); }
  }
  if (p.cornice && (p.doorway || p.rightWall)) {
    const m = paint(p.cornice.color, 0.7);
    const full: Run[] = [{ axis: "x", at: back, a: left, b: right, n: 1 }, ...runs.filter((r) => r.axis === "z")];
    for (const r of full) {
      for (const [hh, dd, y] of [[0.14, 0.42, H - 0.07], [0.1, 0.3, H - 0.19], [0.08, 0.18, H - 0.28], [0.05, 0.1, H - 0.345]] as const) box(r, r.a, r.b, y - hh / 2, y + hh / 2, 0, dd, m, 0.02);
      rod(r, H - 0.38, 0.08, 0.05, m);
    }
  }
  if (p.pictureRail) {
    const m = paint(p.pictureRail.color, 0.45), y = p.pictureRail.y ?? H - 2.2;
    const full: Run[] = [{ axis: "x", at: back, a: left, b: right, n: 1 }, ...runs.filter((r) => r.axis === "z")];
    for (const r of full) { box(r, r.a, r.b, y - 0.08, y + 0.08, 0, 0.1, m, 0.02); rod(r, y + 0.02, 0.11, 0.045, m); }
  }
  // the doorway's architrave: two casings on plinth blocks and a head with a cap moulding
  if (d) {
    const m = paint(d.trim ?? "#e8e0d0", 0.5), z = back;
    for (const s of [-1, 1]) {
      const x = d.x + s * (d.width / 2 + AW / 2);
      k.box([AW, d.height + AW, 0.1], m, { pos: [x, (d.height + AW) / 2, z + 0.05] }, 0.02);
      k.box([AW * 0.5, d.height + AW - 0.1, 0.05], m, { pos: [x + s * 0.06, (d.height + AW) / 2, z + 0.12] }, 0.015);
      k.box([AW + 0.08, 0.95, 0.16], m, { pos: [x, 0.475, z + 0.08] }, 0.02);
    }
    k.box([d.width + 2 * AW + 0.2, 0.12, 0.18], m, { pos: [d.x, d.height + AW + 0.06, z + 0.09] }, 0.02);
    k.box([d.width + 2 * AW + 0.3, 0.06, 0.22], m, { pos: [d.x, d.height + AW + 0.15, z + 0.11] }, 0.02);
  }
  // outside the window: a stone sill with snow banked on it against the glass; frost in the panes' corners
  const wv = p.window, sn = wv.view === "night" ? wv.snow ?? 1 : wv.snow ?? 0;
  if (sn > 0) {
    const { z: wz, width: ww, y0 } = wv, xw = -W / 2, S = snow({ scale: 4 });
    k.box([0.22, 0.14, ww + 0.5], paint("#7a7c84", 0.85), { pos: [xw - 0.39, y0 - 0.09, wz] }, 0.02);
    const sh = new THREE.Shape(), hgt = 0.47 * sn;
    sh.moveTo(-0.49, 0); sh.lineTo(-0.13, 0); sh.lineTo(-0.13, hgt);
    sh.quadraticCurveTo(-0.2, hgt + 0.05, -0.32, hgt * 0.7); sh.quadraticCurveTo(-0.44, hgt * 0.45, -0.49, 0.12 * sn); sh.lineTo(-0.49, 0);
    k.extrude(sh, ww - 0.24, S, { pos: [xw, y0 - 0.02, wz - (ww - 0.24) / 2] }, 0.05, 6);
    if (p.windowFrame) {
      const [cols, rows] = p.windowFrame.bars ?? [2, 3], iw = ww - 0.58, ih = wv.y1 - wv.y0 - 0.58;
      const fr = new THREE.Mesh(new THREE.PlaneGeometry(iw, ih), frostMaterial(cols, rows, iw / ih));
      fr.rotation.y = Math.PI / 2; fr.position.set(xw - 0.045, (wv.y0 + wv.y1) / 2, wz); fr.renderOrder = 2;
      scene.add(fr);
    }
  }
  const built = k.build("room panelling");
  if (built.children.length) scene.add(built);
  for (const l of p.lights ?? []) {
    const pl = new THREE.PointLight(l.color ?? "#ffc27a", l.intensity ?? 10, l.distance ?? 20, 2);
    pl.position.set(...l.pos); scene.add(pl);
  }
};

const NIGHT_WINDOW = { view: "night" as const, glow: 1, sky: "#2a3466", snow: 1 };
const BED_FREE = { duvet: "none", throw: "", cushion: "" };
/** the rooms. Each is open toward +z / +x like the kitchen (the camera stands there); the window is in the left wall.
 *  Where the people go (actor pos [x, z] and y), for the shots:
 *   narratorBedroom: the quilt over the bed is the narrator hiding (lump "curled", his eyes peeking out); the bed's
 *     centre is [-1.5, -4.85]. Hide "quilt" and use lump "lying" to put him in bed with his head out instead.
 *   dunnBedroom: Mrs. Dunn in bed, actor pos [-1, -2.69], y 2.12, yaw 0, clip "lieBack", contactShadow 0.
 *   bathroom: the twins in the bath, scale 0.8, clip "lieBack", contactShadow 0: kid A pos [0.92, -6.9], y 1.55,
 *     yaw 90; kid B pos [1.08, -5.8], y 1.55, yaw -90.
 *   mayorParlour: the mayor stands by the console radio at about [4.6, -6.2], or sits in the armchair: pos [-1.0, -2.6],
 *     yaw 20, clip "sitChair".
 *   joryHall: the doorway (3.71 x 9.62, the frontDoor's stone opening) is in the back wall at x = 2.4, with the
 *     door seen from inside standing in it (id "door", model innerDoor); hide "door" to put the frontDoor model there
 *     instead (pos [2.4, -0.72, -12.51], rotY 180). Dad works at it from about [3.0, -9.0], yaw 180. The boards
 *     nailed across it: id "boards" (hide it for before he nails them; "loose", "nails", "hammer" lie on the floor). */
export const ROOMS: Record<string, Partial<KitchenParams>> = {
  narratorBedroom: {
    width: 24, depth: 18, height: 10.5, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#46465a",
    wallpaper: { color: "#3c5486", color2: "#e0cc8a", accent: "#5a74aa", pattern: "stars", scale: 3.0 },
    wainscot: { color: "#d8d0bc", height: 3.0, style: "boards" },
    floor: "#9a7050", floorDark: "#6e4a32", floorPlanks: { color: "#9a7050", dark: "#6e4a32", board: 0.7 },
    skirting: { color: "#d8d0bc", height: 0.6 }, cornice: { color: "#d8d0bc" },
    window: { z: -2.2, width: 4.6, y0: 3.8, y1: 8.4, ...NIGHT_WINDOW },
    windowFrame: { color: "#ece6d8", curtain: "#2e4a7a", bars: [2, 3] },
    rug: { x: 2.5, z: 1.6, width: 6, depth: 4.4, color: "#8a3a2e", accent: "#e0c070", border: "#2a3a5a" },
    dressing: [
      { id: "bed", model: "bed", params: { ...BED_FREE, wood: "#7a5236" }, pos: [-1.5, 0, -4.85] },
      { id: "quilt", model: "quilt", params: { lump: "curled", eyes: true, peek: 20 }, pos: [-1.5, 0, -4.85] },
      { id: "nightstand", model: "nightstand", params: {}, pos: [-5.4, 0, -7.6] },
      { id: "lamp", model: "nightLamp", params: { base: "#3a6a8a" }, pos: [-5.75, 2.4, -7.85] },
      { id: "alarm", model: "alarmClock", params: {}, pos: [-5.0, 2.4, -7.25], rotY: 20 },
      { id: "dresser", model: "dresser", params: {}, pos: [6.6, 0, -7.9] },
      { id: "teddy", model: "bear", params: { scarf: "#2e6ab0", scarf2: "#f2ead8" }, pos: [6.1, 3.0, -7.9], rotY: -12, scale: 0.3 },
      { id: "picture", model: "picture", params: { picture: "moon" }, pos: [-1.5, 6.7, -8.7] },
      { id: "shelf", model: "shelf", params: { books: 7 }, pos: [6.6, 6.0, -8.7] },
    ],
  },
  dunnBedroom: {
    width: 24, depth: 18, height: 10.5, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#544c4c",
    wallpaper: { color: "#8a646c", color2: "#ecdcc6", accent: "#5e7a58", pattern: "floral", scale: 2.6 },
    wainscot: { color: "#6a4430", height: 2.8, style: "panels", wood: true },
    pictureRail: { color: "#5a3a2a", y: 8.3 },
    floor: "#7a5a40", floorDark: "#5a3e2a", floorPlanks: { color: "#7a5a40", dark: "#5a3e2a", board: 0.6 },
    skirting: { color: "#4a2e20", height: 0.7 }, cornice: { color: "#ece0cc" },
    window: { z: -2.2, width: 4.2, y0: 3.8, y1: 8.4, ...NIGHT_WINDOW },
    windowFrame: { color: "#ece4d0", curtain: "#6a2a3a", bars: [2, 3] },
    rug: { x: 2.2, z: 1.8, width: 5.6, depth: 4, color: "#34466a", accent: "#d8c8a0", border: "#6a2a2a" },
    dressing: [
      { id: "bed", model: "bed", params: { ...BED_FREE, wood: "#4a2a1a" }, pos: [-1, 0, -4.85] },
      { id: "quilt", model: "quilt", params: { lump: "lying", palette: ["#b05a6a", "#e8d6b8", "#6a8a6a", "#d8a060", "#8a6aa0", "#f0e8d8", "#a83a3a", "#5a7aa8"], binding: "#5a3a5a" }, pos: [-1, 0, -4.85] },
      { id: "nightstand", model: "nightstand", params: { wood: "#4a2a1a" }, pos: [-4.9, 0, -7.6] },
      { id: "lamp", model: "nightLamp", params: { base: "#b8a07a", shade: "#f0c8c0", light: "#ffbe86" }, pos: [-5.25, 2.4, -7.85] },
      { id: "alarm", model: "alarmClock", params: { color: "#3a6a5a" }, pos: [-4.5, 2.4, -7.2], rotY: 25 },
      { id: "dresser", model: "dresser", params: { wood: "#4a2a1a" }, pos: [6.2, 0, -7.9] },
      { id: "picture", model: "picture", params: { picture: "flowers" }, pos: [-1, 6.5, -8.7] },
      { id: "picture2", model: "picture", params: { picture: "hills", width: 1.6, height: 2.0 }, pos: [6.2, 5.6, -8.7] },
    ],
  },
  bathroom: {
    width: 20, depth: 16, height: 10, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#9aa2a2",
    wallTiles: { color: "#eef0ea", color2: "#3a6a8a", grout: "#b4b8b2", height: 5.0, size: 0.9, style: "metro" },
    wallpaper: { color: "#7e9e90", color2: "#94b2a4", accent: "#6e8c80", pattern: "stripe", scale: 2.4 },
    floorTiles: { color: "#efede6", color2: "#1e2228", pattern: "check", size: 1.1 },
    cornice: { color: "#e8ece6" },
    window: { z: -3.0, width: 3.6, y0: 5.6, y1: 8.8, ...NIGHT_WINDOW },
    windowFrame: { color: "#eef0ea", curtain: "", bars: [2, 2] },
    rug: { x: 1, z: -2.2, width: 4, depth: 1.8, color: "#d8dce4", accent: "#6a8aaa", border: "#3a6a8a" },
    dressing: [
      { id: "bath", model: "bathtub", params: { fill: "twins" }, pos: [1, 0, -6.35] },
      { id: "basin", model: "basin", params: {}, pos: [-6.4, 0, -7.7] },
    ],
    lights: [{ pos: [0, 9.2, -2], color: "#ffd6a0", intensity: 16, distance: 26 }],
  },
  mayorParlour: {
    width: 28, depth: 20, height: 11, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#4a4440",
    wallpaper: { color: "#2c463a", color2: "#44624e", accent: "#a08a4c", pattern: "damask", scale: 3.0 },
    wainscot: { color: "#4a2a1a", height: 3.2, style: "panels", wood: true },
    pictureRail: { color: "#3a2214", y: 8.8 },
    floor: "#6a4630", floorDark: "#4a2e1e", floorPlanks: { color: "#6a4630", dark: "#4a2e1e", board: 0.55 },
    skirting: { color: "#3a2214", height: 0.8 }, cornice: { color: "#d8ccb0" },
    window: { z: -3.5, width: 5, y0: 4.0, y1: 9.0, ...NIGHT_WINDOW },
    windowFrame: { color: "#e2d8c2", curtain: "#7a2020", bars: [3, 3] },
    rug: { x: 1.5, z: -0.5, width: 10, depth: 7, color: "#6a1e22", accent: "#d8b060", border: "#1e2a3a" },
    dressing: [
      { id: "clock", model: "grandfatherClock", params: {}, pos: [-8.2, 0, -9.0] },
      { id: "armchair", model: "armchair", params: { color: "#6a2a32" }, pos: [-1, 0, -3.2], rotY: 20 },
      { id: "lamp", model: "nightLamp", params: { style: "standard", base: "#8a6a3a", shade: "#f2dcb0" }, pos: [-4.6, 0, -5.2] },
      { id: "radio", model: "radio", params: { style: "console", volume: 1 }, pos: [6.6, 0, -8.8] },
      { id: "picture", model: "picture", params: { picture: "hills", width: 3.0, height: 2.4 }, pos: [1.2, 6.8, -9.7] },
      { id: "shelf", model: "shelf", params: { books: 9, length: 3.6 }, pos: [9.5, 6.4, -9.7] },
    ],
    lights: [{ pos: [6.6, 6.5, -6.5], color: "#ffb860", intensity: 3, distance: 8 }],
  },
  joryHall: {
    width: 14, depth: 24, height: 10.6, table: null, chairs: [], stoneBand: null, tileBand: null, ceiling: "#5a544c",
    wallpaper: { color: "#8a6c3c", color2: "#7a5c30", accent: "#a6884c", pattern: "stripe", scale: 2.0 },
    wainscot: { color: "#3e5a48", height: 3.4, style: "boards" },
    pictureRail: { color: "#3a3028", y: 8.4 },
    floorTiles: { color: "#d2c2a4", color2: "#8a3a2a", accent: "#1e1e22", size: 1.0, pattern: "victorian" },
    skirting: { color: "#2a2622", height: 0.8 }, cornice: { color: "#e0d8c8" },
    doorway: { x: 2.4, width: 3.71, height: 9.62, trim: "#e6dece" },
    rightWall: { x: 5.75 },
    window: { z: 4.5, width: 3.0, y0: 4.2, y1: 8.6, ...NIGHT_WINDOW },
    windowFrame: { color: "#e6dece", curtain: "", bars: [2, 3] },
    rug: { x: 1.2, z: -3, width: 2.8, depth: 8, color: "#7a2a2a", accent: "#d8b878", border: "#2a3050" },
    dressing: [
      { id: "clock", model: "grandfatherClock", params: {}, pos: [-6.05, 0, -6.5], rotY: 90 },
      { id: "table", model: "table", params: { length: 3.0, width: 1.4, height: 2.75, wood: "#5a3a26" }, pos: [4.95, 0, -4.2], rotY: 90 },
      { id: "lamp", model: "nightLamp", params: { base: "#8a3a2a", shade: "#f0d8a8" }, pos: [4.95, 2.75, -4.9] },
      { id: "door", model: "innerDoor", params: { bolts: 1, chain: true }, pos: [2.4, 0, -11.7] },
      { id: "boards", model: "planks", params: { layout: "nailed" }, pos: [2.4, 0, -11.58] },
      { id: "loose", model: "planks", params: { layout: "loose", count: 2 }, pos: [-2.4, 0, -8.8], rotY: 20 },
      { id: "nails", model: "nails", params: {}, pos: [0.3, 0, -10.2], rotY: 15 },
      { id: "hammer", model: "hammer", params: {}, pos: [-0.6, 0, -9.4], rotY: -30 },
    ],
    lights: [{ pos: [0.5, 8.8, -5], color: "#ffc58a", intensity: 14, distance: 22 }],
  },
  // Dragons Hatch On Birthdays (sets/townHall.ts, sets/homeRooms.ts)
  ...TOWN_HALL_ROOMS, ...HOME_ROOMS,
};
