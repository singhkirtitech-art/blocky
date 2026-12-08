// Sets and set pieces for The Candles Pick Your Magic: candle-lit window panes that go out street by street and light
// again, the old bell tower (seen from the street), dark hills, the tower's spiral stairs and its top (the belfry).
// Static scenery is built once; the window waves and the tower candle are effects updated every frame.
// The hand-made pieces (tower, bell, great candle, town houses, steps, sconces) are in models/tower.ts.
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import { makeFlame, type Vfx } from "../vfx";
import type { Pane } from "./townStreet";
import { Kit, boxProjectUv, arch, type V3 } from "../models/kit";
import { stone, glow, paint } from "../models/mats";
import { noiseCanvas, toTexture } from "../tex/textures";
import {
  archBand, bellModel, bellTowerModel, cottageModel, darkOak, greatCandleModel, iron, oak, onFace, polyGeo, sconceModel, spandrel, sqLathe, stepGeometry,
  nosingXf, stairRubble, towerAshlar, towerRubble, towerTrim, slate, type CottageParams, type CottageWindow,
} from "../models/tower";

/** a wave over the town: each window switches at f0 + (its distance from `from`) / speed */
export type Wave = { f0: number; from: [number, number]; speed: number };
export type WindowFx = { colors?: string[]; out?: Wave; on?: Wave; glow?: number };

/** candle-lit window panes. Colours are the candles inside (mostly warm, some gold, blue and green magic). */
export const windowLights = (scene: THREE.Scene, panes: Pane[], fx: WindowFx, seed: number): Vfx => {
  const colors = fx.colors ?? ["#f2c26a", "#f2c26a", "#ffd86a", "#8fd0ff", "#9ff0a8"];
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, fog: true }), Math.max(1, panes.length));
  mesh.frustumCulled = false;
  mesh.count = panes.length; // no panes: draw nothing (a spare instance would sit at the origin as a glowing square)
  const c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), zero = new THREE.Vector3(0, 0, 0);
  const switchAt = panes.map((p, i) => {
    c.set(colors[Math.floor(hash01(i, seed) * colors.length)]).multiplyScalar(fx.glow ?? 1.15);
    mesh.setColorAt(i, c);
    const d = (w?: Wave) => (w ? w.f0 + Math.hypot(p.pos[0] - w.from[0], p.pos[2] - w.from[1]) / w.speed + hash01(i * 7, seed) * 6 : Infinity);
    return { off: d(fx.out), on: d(fx.on) };
  });
  scene.add(mesh);
  const place = (f: number) => {
    panes.forEach((p, i) => {
      const { off, on } = switchAt[i], lit = f < off || f >= on;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (p.facing * Math.PI) / 2);
      m.compose(new THREE.Vector3(...p.pos), q, lit ? new THREE.Vector3(p.size[0], p.size[1], 1) : zero);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  place(0);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return { object: mesh, update: (f) => place(f) };
};

export type TowerParams = { x: number; z: number; width: number; height: number; flame: "none" | "black" | "gold" | "blue" | "green"; ignite?: number; candleLight?: number };
export const TOWER_DEFAULTS: TowerParams = { x: 0, z: -95, width: 10, height: 34, flame: "none" };

/** the old bell tower (models/tower.ts "bellTower"): a stone shaft with pilasters, string courses, slit windows, a portal
 *  on the street side (+z) and clock faces; the open belfry with the bell and the great candle; a slate spire */
export const buildTower = (scene: THREE.Scene, t: TowerParams, seed: number): Vfx[] => {
  const W = t.width, H = t.height;
  const tower = bellTowerModel({ width: W, height: H, wax: t.flame === "black" ? "#2a2430" : "#e8dcc4" }, seed);
  tower.object.position.set(t.x, 0, t.z);
  scene.add(tower.object);
  if (t.flame === "none") return [];
  const fl = makeFlame({ kind: t.flame, size: 2.2, light: t.candleLight ?? (t.flame === "black" ? 0 : 30), reach: 40, startOn: t.ignite === undefined, on: t.ignite }, seed + 5);
  fl.object.position.set(t.x, H + 2.4 + 0.8, t.z + W * 0.18);
  scene.add(fl.object);
  return [fl];
};

/** dark hills on the horizon (where the wind comes from) */
export const buildHills = (scene: THREE.Scene, z: number, color = "#16121c", seed = 5) => {
  const r = rng(seed), mat = new THREE.MeshStandardMaterial({ color, roughness: 1 });
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    m.scale.set(90 + r() * 80, 30 + r() * 35, 40 + r() * 30);
    m.position.set((i - 3) * 110 + (r() - 0.5) * 40, 0, z - r() * 60);
    scene.add(m);
  }
};

// ---------------------------------------------------------------- the town seen from the top of the tower
/** world-scale UVs for a flat piece that is not built through the Kit */
const flatUv = (g: THREE.BufferGeometry, studsPerTile: number) => { const n = g.index ? g.toNonIndexed() : g; boxProjectUv(n, studsPerTile); return n; };
const TOWN_WALLS: [string, string][] = [["#8a90a0", "#555a6a"], ["#7e8494", "#4e5262"], ["#969aa6", "#5e6270"], ["#8e8a94", "#58545e"]];
const TOWN_TILES: [string, string][] = [["#9a4a40", "#6a302a"], ["#8a4038", "#5e2a26"], ["#a2563f", "#70382a"], ["#7e3e3a", "#552824"]];
const SHUTTERS = ["#4a6a5a", "#5a4a6e", "#3e5a7a", "#7a5a3a", "#6a3a36"], DOORS = ["#4a2e26", "#3a2a22", "#2e3a4a", "#3e4a32", "#5a2e2a"];
/** the town 40 studs below: about 150 little stone houses in rings round the tower square (fronts to the tower), paved
 *  ring roads, four streets out of the square, gardens with trees. Houses are a handful of hand-made variants
 *  (models/tower.ts "cottage"), drawn as instances; their windows carry candle-lit panes driven by WindowFx. */
export const townBelow = (scene: THREE.Scene, y0: number, fx: WindowFx, seed: number): Vfx => {
  const r = rng(seed), panes: Pane[] = [];
  // ground: dark earth and grass, the square, the streets and ring roads
  const earth = new THREE.MeshStandardMaterial({ map: toTexture(noiseCanvas({ size: 256, seed: seed + 3, dark: "#23241f", light: "#3a3a30", baseCells: 6, octaves: 5, contrast: 1.2, grain: 0.3 }), [40, 40]), roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), earth); ground.rotation.x = -Math.PI / 2; ground.position.y = y0; ground.receiveShadow = true; scene.add(ground);
  const setts = stone("#7a7672", "#4e4a48", { courses: { rows: 10, width: [1.0, 1.8], rowVar: 0.15, joint: 0.2, round: 0.35, wobble: 0.1 }, scale: 6, seed: seed + 5, strength: 1.5 });
  const paved = (g: THREE.BufferGeometry, y: number) => { const m = new THREE.Mesh(flatUv(g, 6), setts); m.position.y = y0 + y; m.receiveShadow = true; scene.add(m); };
  paved(new THREE.CircleGeometry(24, 64).rotateX(-Math.PI / 2), 0.03);
  const RINGS = [32, 50, 70, 92, 116, 142, 168];
  for (const R of RINGS) paved(new THREE.RingGeometry(R - 12.5, R - 6.2, 128, 1).rotateX(-Math.PI / 2), 0.02);
  for (let q = 0; q < 4; q++) paved(new THREE.PlaneGeometry(12, 160).rotateX(-Math.PI / 2).rotateY(q * Math.PI / 2).translate(Math.sin(q * Math.PI / 2) * 104, 0, Math.cos(q * Math.PI / 2) * 104), 0.025);
  // house variants: near ones in full detail, far ones simpler
  type Variant = { p: CottageParams; built: ReturnType<typeof cottageModel>; n: number; at: THREE.Matrix4[] };
  const variants: Variant[] = [];
  for (let v = 0; v < 18; v++) {
    const lod = v < 11 ? 0 : 1, wall = TOWN_WALLS[v % TOWN_WALLS.length], tile = TOWN_TILES[(v * 3 + 1) % TOWN_TILES.length];
    const p: CottageParams = { w: 9 + r() * 7, d: 8 + r() * 3.5, storeys: r() < 0.55 ? 2 : 1, roof: r() < 0.3 ? "hip" : "gable", pitch: 0.75 + r() * 0.35, chimneys: r() < 0.3 ? 2 : 1, lod,
      wall: wall[0], wallDark: wall[1], tile: tile[0], tileDark: tile[1], shutter: SHUTTERS[v % SHUTTERS.length], door: DOORS[(v * 2) % DOORS.length] };
    variants.push({ p, built: cottageModel(p, seed + 100 + v), n: 0, at: [] });
  }
  // rings of houses, fronts to the tower; the four streets stay clear; inner rings full, outer rings with gaps (gardens)
  type Slot = { x: number; z: number; yaw: number; v: number; ring: number; key: number };
  const slots: Slot[] = [];
  RINGS.forEach((R, ring) => {
    let th = r() * 0.2;
    while (th < Math.PI * 2 - 0.05) {
      const near = ring < 3, v = near ? Math.floor(r() * 11) : (ring < 4 && r() < 0.5 ? Math.floor(r() * 11) : 11 + Math.floor(r() * 7)), w = variants[v].p.w!;
      const half = (w / 2 + 0.6 + r() * 1.6) / R;
      const mid = th + half, q = (((mid / (Math.PI / 2)) % 1) + 1) % 1, fromStreet = Math.min(q, 1 - q) * R * (Math.PI / 2); // arc distance to the nearest street axis
      if (fromStreet > 8 + w / 2) {
        const rr = R + (r() - 0.5) * 2.4, x = Math.cos(mid) * rr, z = Math.sin(mid) * rr;
        slots.push({ x, z, yaw: Math.atan2(-Math.cos(mid), -Math.sin(mid)) + (r() - 0.5) * 0.1, v, ring, key: hash01(slots.length, seed + 9) });
      }
      th += half * 2;
    }
  });
  const inner = slots.filter((s) => s.ring < 3), outer = slots.filter((s) => s.ring >= 3).sort((a, b) => a.key - b.key);
  const chosen = [...inner, ...outer].slice(0, 150);
  for (const s of chosen) {
    const V = variants[s.v], m = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x, y0, s.z);
    V.at.push(m); V.n++;
    const toward = new THREE.Vector2(-s.x, -s.z).normalize(), c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    V.built.windows.forEach((wnd: CottageWindow, j) => {
      const nx = wnd.normal[0] * c + wnd.normal[1] * sn, nz = -wnd.normal[0] * sn + wnd.normal[1] * c;
      if (nx * toward.x + nz * toward.y < -0.25 || hash01(panes.length * 3 + j, seed + 13) < 0.22) return;
      const [px, py, pz] = wnd.pos, wx = s.x + px * c + pz * sn, wz = s.z - px * sn + pz * c;
      panes.push({ pos: [wx, y0 + py, wz], size: wnd.size, facing: (Math.atan2(nx, nz) * 2) / Math.PI });
    });
  }
  for (const V of variants) {
    if (!V.n) continue;
    V.built.object.traverse((o) => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, V.n);
      V.at.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = false; im.receiveShadow = false; im.computeBoundingSphere();
      scene.add(im);
    });
  }
  // trees in the gardens between the rings: a trunk and a few lumps of dark foliage
  const tk = new Kit(); tk.castShadow = false;
  tk.cyl(0.35, 0.5, 4, paint("#3a2a20", 1), { pos: [0, 2, 0] }, 6);
  for (const [x, y, z, s] of [[0, 5.2, 0, 2.6], [1.4, 4.4, 0.6, 1.8], [-1.2, 4.6, -0.8, 1.9], [0.3, 6.8, -0.3, 1.7]] as const) tk.sphere(s, paint("#26382a", 1), { pos: [x, y, z] }, 8, 6);
  const tree = tk.build("tree"), trees: THREE.Matrix4[] = [];
  for (let i = 0; i < 160; i++) {
    const ring = 1 + Math.floor(r() * 6), R = (RINGS[ring - 1] + RINGS[ring]) / 2 + 3 + (r() - 0.5) * 6, a = r() * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
    if (Math.abs(x) < 9 || Math.abs(z) < 9 || chosen.some((s) => Math.hypot(s.x - x, s.z - z) < 8.5)) continue;
    const sc = 0.8 + r() * 0.6;
    trees.push(new THREE.Matrix4().makeRotationY(r() * 6.3).scale(new THREE.Vector3(sc, sc * (0.9 + r() * 0.4), sc)).setPosition(x, y0, z));
  }
  tree.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, trees.length); trees.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); scene.add(im); });
  return windowLights(scene, panes, fx, seed + 1);
};

export type BelfryParams = { flame: "none" | "black" | "gold"; ignite?: number; below: number; windows: WindowFx; bell: boolean };
export const BELFRY_DEFAULTS: BelfryParams = { flame: "none", below: -40, windows: {}, bell: true };
/** the top of the bell tower: flagstone floor at y = 0 (12 x 12), four moulded corner piers (2.2 square, centred at
 *  +-4.9), parapets 1.6 tall with a blind arcade and a gabled coping, round arches with archivolts and hood moulds, an
 *  open timber roof (wall plates, tie beam, king post, hip and jack rafters, purlins, boarding) under a slate spire; the
 *  bell (lip at (0, 6.9, 2.8)) in its headstock on two frame beams, with its wheel and rope; the great candle on a carved
 *  pedestal at (0, -2.5) (top 1.6, wax to 3.8, flame at 3.85); a trapdoor; and the town 40 studs below.
 *  The arches cast no shadow, so the moonlight still reaches faces as it did through the old square openings. */
export const buildBelfry = (scene: THREE.Scene, p: BelfryParams, seed: number): Vfx[] => {
  const W = 12, a = W / 2, k = new Kit(), open = new Kit(); open.castShadow = false;
  const RUB = towerRubble(seed + 61), ASH = towerAshlar(seed + 62), TRIM = towerTrim(seed + 63), OAK = oak(), DOAK = darkOak(), IR = iron();
  const FLAGS = stone("#8e909a", "#5e606a", { courses: { rows: 4, width: [1.0, 1.7], rowVar: 0.12, joint: 0.07, round: 0.12, wobble: 0.05 }, scale: 8, seed: seed + 11, strength: 1.4, mortar: "#3c3e46" });
  // floor and the shaft below it, with a cornice and string courses outside
  k.box([W, 1, W], FLAGS, { pos: [0, -0.5, 0] });
  k.box([W, -p.below - 1, W], RUB, { pos: [0, (p.below - 1) / 2, 0] });
  k.add(sqLathe([[a - 0.2, -1.6], [a + 0.5, -1.6], [a + 0.5, -1.3], [a + 0.6, -1.15], [a + 0.66, -0.8], [a + 0.7, -0.75], [a + 0.7, -0.5], [a - 0.2, -0.5]]), TRIM);
  for (const y of [-14, -27]) k.add(sqLathe([[a - 0.1, y], [a + 0.25, y], [a + 0.3, y + 0.15], [a + 0.18, y + 0.4], [a - 0.1, y + 0.4]]), TRIM);
  k.add(sqLathe([[a + 0.7, p.below - 0.3], [a + 0.7, p.below + 1.2], [a + 0.3, p.below + 1.8], [a - 0.1, p.below + 1.8]]), ASH);
  // corner piers: a moulded base, the shaft, an impost moulding where the arches spring, up to the wall plate
  const ys = 6.2, ra = 3.8, top = 10.7;
  const pier = sqLathe([[1.25, 0], [1.25, 0.28], [1.2, 0.34], [1.16, 0.42], [1.1, 0.5], [1.1, ys - 0.38], [1.14, ys - 0.32], [1.18, ys - 0.22], [1.18, ys], [1.1, ys + 0.05], [1.1, top], [0, top]]);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add(pier, ASH, { pos: [sx * 4.9, 0, sz * 4.9] });
  // the parapets, each with a moulded base, a blind arcade on the inner face and a gabled coping (top at 1.6)
  const coping = (() => { const s = new THREE.Shape(); s.moveTo(-0.52, 0); s.lineTo(0.52, 0); s.lineTo(0.52, 0.1); s.lineTo(0.42, 0.16); s.lineTo(0, 0.3); s.lineTo(-0.42, 0.16); s.lineTo(-0.52, 0.1); s.lineTo(-0.52, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 7.7, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(3.85, 0, 0); return g; })();
  for (let f = 0; f < 4; f++) {
    k.box([7.8, 1.3, 0.8], RUB, onFace(f, 5.6, 0, 0.65));
    k.box([7.7, 0.2, 0.96], TRIM, onFace(f, 5.6, 0, 0.1));
    k.add(coping, TRIM, onFace(f, 5.6, 0, 1.3));
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Shape(), ro = 0.78, ri = 0.62, hh = 0.85; // a little arch frame standing on the base moulding, facing inward
      s.moveTo(-ro, 0); s.lineTo(-ri, 0); s.lineTo(-ri, hh - ri); s.absarc(0, hh - ri, ri, Math.PI, 0, true); s.lineTo(ri, 0); s.lineTo(ro, 0); s.lineTo(ro, hh - ri); s.absarc(0, hh - ri, ro, 0, Math.PI, false); s.lineTo(-ro, 0);
      k.extrude(s, 0.06, TRIM, onFace((f + 2) % 4, -5.2, (i - 1.5) * 1.85, 0.2), 0.01, 8);
    }
  }
  // arches over the openings (no shadow): spandrel walls, archivolts inside and out, hood moulds, keystones
  for (let f = 0; f < 4; f++) {
    open.extrude(spandrel(2 * ra + 0.4, top - ys, ra), 0.8, ASH, onFace(f, 5.2, 0, ys), 0, 28);
    open.extrude(archBand(ra, ra + 0.42), 0.1, TRIM, onFace(f, 6.0, 0, ys), 0.012, 28);
    open.extrude(archBand(ra, ra + 0.42), 0.1, TRIM, onFace(f, 5.1, 0, ys), 0.012, 28);
    open.extrude(archBand(ra + 0.42, ra + 0.62), 0.2, TRIM, onFace(f, 6.0, 0, ys), 0.02, 28);
    open.box([0.56, 0.78, 0.34], TRIM, onFace(f, 6.08, 0, ys + ra + 0.28));
    open.box([0.5, 0.7, 0.3], TRIM, onFace(f, 4.95, 0, ys + ra + 0.26));
  }
  // eaves cornice and the slate roof outside
  k.add(sqLathe([[a - 0.8, top - 0.3], [a + 0.05, top - 0.3], [a + 0.12, top - 0.2], [a + 0.36, top + 0.04], [a + 0.46, top + 0.1], [a + 0.46, top + 0.3], [a - 0.8, top + 0.3]]), TRIM);
  const r0 = top + 0.3, apex = r0 + 12.8;
  k.add(sqLathe([[a - 0.6, r0], [a + 1.0, r0], [a + 1.0, r0 + 0.12], [a + 0.62, r0 + 0.5], [a + 0.15, r0 + 1.15], [a - 0.35, r0 + 2.1], [0.45, apex - 0.2], [0, apex]]), slate());
  // inside: wall plates, a tie beam with a king post, hip and jack rafters, purlins, and the boarding under the slates
  for (let f = 0; f < 4; f++) k.box([W - 1.4, 0.5, 0.5], OAK, onFace(f, a - 0.95, 0, top - 0.25), 0.03);
  k.box([W - 1.6, 0.55, 0.55], OAK, { pos: [0, top - 0.27, 0] }, 0.03);
  const ridgeIn = apex - 1.2, slopeIn = (a - 0.9) / (ridgeIn - top);
  k.box([0.5, ridgeIn - top, 0.5], OAK, { pos: [0, (top + ridgeIn) / 2, 0] }, 0.03);
  const beam = (p0: V3, p1: V3, w: number, h: number, mat: THREE.Material) => {
    const A = new THREE.Vector3(...p0), B = new THREE.Vector3(...p1), m = new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0));
    m.setPosition(A.clone().add(B).multiplyScalar(0.5)); k.add(new THREE.BoxGeometry(w, h, A.distanceTo(B)), mat, m);
  };
  const hwAt = (y: number) => (a - 0.9) - (y - top) * slopeIn;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) beam([sx * (a - 0.9), top + 0.1, sz * (a - 0.9)], [sx * 0.25, ridgeIn, sz * 0.25], 0.34, 0.42, OAK);
  for (let f = 0; f < 4; f++) {
    for (const t of [-3.2, -1.6, 0, 1.6, 3.2]) { // jack rafters from the wall plate up to the hip (or the king post)
      const yEnd = t === 0 ? ridgeIn : top + ((a - 0.9) - Math.abs(t)) / slopeIn;
      const o0 = onFace(f, a - 0.9, t, top + 0.15).pos!, o1 = onFace(f, t === 0 ? 0.25 : Math.abs(t), t, yEnd).pos!;
      beam(o0, o1, 0.24, 0.32, OAK);
    }
    const yp = top + 4.2, hp = hwAt(yp);
    const q0 = onFace(f, hp - 0.2, -hp, yp).pos!, q1 = onFace(f, hp - 0.2, hp, yp).pos!;
    beam(q0, q1, 0.3, 0.3, OAK);
  }
  const boards: [number, number][] = [[0.35, ridgeIn + 0.5], [a - 0.75, top + 0.05], [a - 0.75, top - 0.0]];
  k.add(sqLathe(boards), DOAK); // profile runs downward, so the boards face into the roof space
  // the bell, its frame beams, the wheel and the rope down to a guide in the floor
  if (p.bell) {
    const bell = bellModel({ radius: 1.4, height: 2.6, span: 4.6, wheel: 1.7, wheelSide: -1, rope: 10.06 }, seed + 4);
    const lip: V3 = [0, 6.9, 2.8], ax = lip[1] + bell.anchors!.axle[1], bx = bell.anchors!.bearing[0], by = lip[1] + bell.anchors!.bearing[1];
    bell.object.position.set(...lip); scene.add(bell.object);
    for (const sx of [-1, 1]) {
      k.box([0.5, 0.6, W - 1.6], OAK, { pos: [sx * bx, by - 0.3, 0] }, 0.03);
      for (const sz of [-1, 1]) k.box([0.5, 0.6, 0.5], OAK, { pos: [sx * bx, by - 0.75, sz * (a - 1.1)], rot: [sz * 45, 0, 0] }, 0.02); // braces into the walls
    }
    const re = bell.anchors!.ropeEnd!;
    k.lathe([[0, 0], [0.22, 0], [0.22, 0.05], [0.12, 0.09], [0.07, 0.09], [0, 0.09]], OAK, { pos: [re[0], 0, lip[2] + re[2]] }, 12);
    void ax;
  }
  // the pedestal (moulded base, carved die with raised panels, moulded cap) and the great candle
  k.add(sqLathe([[1.25, 0], [1.25, 0.24], [1.18, 0.3], [1.1, 0.36], [1.1, 0.42], [0.95, 0.52], [0.95, 1.2], [1.05, 1.26], [1.12, 1.34], [1.18, 1.44], [1.18, 1.6], [0, 1.6]]), TRIM, { pos: [0, 0, -2.5] });
  for (let f = 0; f < 4; f++) {
    // a raised moulded panel on each face of the die, with a small carved cross
    const at = (along: number, y: number) => { const xf = onFace(f, 0.97, along, y), [px, py, pz] = xf.pos!; return { ...xf, pos: [px, py, pz - 2.5] as V3 }; };
    for (const [w, h, x, y] of [[1.3, 0.07, 0, 0.62], [1.3, 0.07, 0, 1.1], [0.07, 0.55, -0.62, 0.86], [0.07, 0.55, 0.62, 0.86], [0.07, 0.34, 0, 0.86], [0.26, 0.07, 0, 0.92]] as const) k.box([w, h, 0.05], TRIM, at(x, y));
  }
  const candle = greatCandleModel({ radius: 0.62, height: 2.2, wax: p.flame === "black" ? "#2a2430" : "#e8dcc4" }, seed + 6);
  candle.object.position.set(0, 1.6, -2.5); scene.add(candle.object);
  // a trapdoor where the stairs come up: planks, iron straps, a ring
  k.box([1.7, 0.06, 2.1], DOAK, { pos: [2.75, 0.02, -2.7] });
  for (const x of [2.25, 3.25]) k.box([0.12, 0.03, 2.0], IR, { pos: [x, 0.065, -2.7] });
  k.add(new THREE.TorusGeometry(0.15, 0.025, 5, 14), IR, { pos: [2.75, 0.07, -1.85], rot: [90, 0, 0] });
  scene.add(k.build("belfry"), open.build("belfryArches"));
  const fx: Vfx[] = [townBelow(scene, p.below, p.windows, seed + 20)];
  if (p.flame !== "none") {
    const fl = makeFlame({ kind: p.flame, size: 1.6, light: p.flame === "black" ? 0 : 12, reach: 20, startOn: p.ignite === undefined, on: p.ignite }, seed + 3);
    fl.object.position.set(0, 3.85, -2.5);
    scene.add(fl.object);
    fx.push(fl);
  }
  return fx;
};

// ---------------------------------------------------------------- the spiral stairs inside the tower
export type StairsParams = { radius: number; pillar: number; well: number; rise: number; stepDeg: number; steps: number };
/** pillar 0: an open well in the middle (inner edge of the steps at `well`), so a camera at the bottom can look straight up the spiral */
export const STAIRS_DEFAULTS: StairsParams = { radius: 7, pillar: 0, well: 2.8, rise: 0.5, stepDeg: 18, steps: 120 };
const inner = (s: StairsParams) => (s.pillar > 0 ? s.pillar : s.well);
/** where a foot lands on step i of the spiral (for paths): [x, z, y] at the middle of the tread */
export const stairPoint = (s: StairsParams, i: number): [number, number, number] => {
  const a = THREE.MathUtils.degToRad(i * s.stepDeg), r = (s.radius + inner(s)) / 2;
  return [Math.cos(a) * r, -Math.sin(a) * r, i * s.rise + s.rise];
};
/** the inside of a round stair tower: solid stone steps (tread, nosing, riser and a helical soffit you see from below)
 *  winding round an open well, an iron balustrade and handrail on the well side, the curved rubble wall with deep
 *  splayed slit windows full of cold moonlight, wrought-iron candle sconces (unlit) between them, a flagstone floor */
export const buildStairs = (scene: THREE.Scene, s: StairsParams, seed: number) => {
  const rin = inner(s), R = s.radius, top = s.steps * s.rise + 10, k = new Kit();
  const tread = (seedOff: number, c: string, d: string) => stone(c, d, { cells: 3, scale: 5, seed: seed + seedOff, strength: 0.6, mortar: d });
  const STEPS = [tread(31, "#a3a2a8", "#7c7b84"), tread(32, "#9a9aa2", "#74747e")], WALL = stairRubble(seed + 33), IR = iron();
  const stepGeo = stepGeometry(rin, R + 0.3, s.stepDeg, s.rise, 0.95, 4), nose = new THREE.CylinderGeometry(0.085, 0.085, R + 0.3 - rin - 0.02, 8);
  const nx = nosingXf(rin, R + 0.3, s.stepDeg);
  for (let i = 0; i < s.steps; i++) {
    const m = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(i * s.stepDeg)).setPosition(0, (i + 1) * s.rise, 0);
    k.add(stepGeo, STEPS[i % 2], m);
    k.add(nose, STEPS[i % 2], m.clone().multiply(nx));
  }
  k.add(new THREE.CylinderGeometry(R + 0.3, R + 0.3, 1, 48), stone("#7e7e86", "#4e4e56", { courses: { rows: 4, width: [1.0, 1.6], rowVar: 0.1, joint: 0.08, round: 0.12, wobble: 0.05 }, scale: 7, seed: seed + 34, strength: 1.3 }), { pos: [0, -0.5, 0] });
  if (s.pillar > 0) k.add(new THREE.CylinderGeometry(s.pillar, s.pillar, top + 1, 32), towerAshlar(seed + 35), { pos: [0, top / 2 - 0.5, 0] });
  else {
    // the balustrade: square iron balusters three to a step, a collar on each middle one, a bottom rail and a round handrail
    const rr = rin + 0.22, rail = 2.6, helix = (deg: number) => deg / s.stepDeg * s.rise + s.rise;
    const P = (deg: number, dy: number, rad = rr): V3 => [Math.cos(THREE.MathUtils.degToRad(deg)) * rad, helix(deg) + dy, -Math.sin(THREE.MathUtils.degToRad(deg)) * rad];
    const bal = new THREE.BoxGeometry(0.065, 1, 0.065);
    for (let i = 0; i < s.steps; i++) for (const off of [-6, 0, 6]) {
      const deg = i * s.stepDeg + off * (s.stepDeg / 18), y0 = (i + 1) * s.rise, y1 = helix(deg) + rail;
      const m = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(deg)).scale(new THREE.Vector3(1, y1 - y0, 1)).setPosition(...P(deg, 0));
      m.elements[13] = (y0 + y1) / 2;
      k.add(bal, IR, m);
      if (off === 0) { const c = P(deg, rail * 0.5); k.sphere(0.07, IR, { pos: c }, 6, 4); k.sphere(0.06, IR, { pos: [c[0], c[1] - 0.22, c[2]] }, 6, 4); }
    }
    const pts: V3[] = [], low: V3[] = [], end = (s.steps - 1) * s.stepDeg + 6;
    for (let d = -10; d <= end; d += 6) { pts.push(P(d, rail + 0.06)); low.push(P(d, 0.48)); }
    k.tube(pts, 0.075, IR, undefined, pts.length * 3, 8);
    k.tube(low, 0.035, IR, undefined, low.length * 2, 5);
    // the newel at the foot: a stone post with a ball, the rail ending in a scroll
    k.add(sqLathe([[0.3, 0], [0.3, 0.3], [0.24, 0.38], [0.22, 2.7], [0.28, 2.8], [0.28, 2.95], [0, 2.95]]), towerTrim(seed + 36), { pos: P(-12, -s.rise, rr) });
    k.sphere(0.22, towerTrim(seed + 36), { pos: P(-12, 2.65, rr) }, 12, 8);
  }
  // the wall: an inner skin with holes for the windows (columns of 6 degrees), deep splayed embrasures, moonlit slits
  const COL = 6, cols = 360 / COL, wins: { deg: number; y0: number; y1: number }[] = [];
  for (let d = 54; d / s.stepDeg < s.steps - 3; d += 90) { const yt = (d / s.stepDeg) * s.rise + s.rise; wins.push({ deg: d, y0: yt + 2.4, y1: yt + 5.0 }); }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], tile = 8;
  const quadW = (t0: number, t1: number, ya: number, yb: number) => {
    const v = (t: number, y: number) => [Math.cos(t * Math.PI / 180) * R, y, -Math.sin(t * Math.PI / 180) * R];
    const A = v(t0, ya), B = v(t1, ya), C = v(t1, yb), Dd = v(t0, yb);
    for (const [P_, t] of [[A, t0], [C, t1], [B, t1], [A, t0], [Dd, t0], [C, t1]] as [number[], number][]) {
      pos.push(...P_); nor.push(-Math.cos(t * Math.PI / 180), 0, Math.sin(t * Math.PI / 180)); uv.push((R * t * Math.PI / 180) / tile, P_[1] / tile);
    }
  };
  for (let c = 0; c < cols; c++) {
    const t0 = c * COL, t1 = t0 + COL, holes = wins.filter((w) => { const m = ((w.deg % 360) + 360) % 360; return t0 >= m - COL - 1e-6 && t1 <= m + COL + 1e-6; }).sort((x, y) => x.y0 - y.y0);
    let y = -1;
    for (const h of holes) { quadW(t0, t1, y, h.y0); y = h.y1; }
    quadW(t0, t1, y, top);
  }
  const wg = new THREE.BufferGeometry();
  wg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); wg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const wall = new THREE.Mesh(wg, WALL); wall.receiveShadow = true; scene.add(wall);
  const SKY = glow("#8a9cd4", 1.5), deep = 1.5;
  for (const w of wins) {
    const at = (deg: number, rad: number, y: number): V3 => [Math.cos(deg * Math.PI / 180) * rad, y, -Math.sin(deg * Math.PI / 180) * rad];
    const o0 = w.y0 + 0.5, o1 = w.y1 - 0.3, hw = 1.9, ro = R + deep, d0 = w.deg - COL, d1 = w.deg + COL;
    const tris: V3[][] = [
      ...[[at(d0, R, w.y0), at(d0, R, w.y1), at(w.deg - hw, ro, o1), at(w.deg - hw, ro, o0)], [at(d1, R, w.y0), at(d1, R, w.y1), at(w.deg + hw, ro, o1), at(w.deg + hw, ro, o0)],
        [at(d0, R, w.y0), at(w.deg, R, w.y0), at(w.deg, ro, o0), at(w.deg - hw, ro, o0)], [at(w.deg, R, w.y0), at(d1, R, w.y0), at(w.deg + hw, ro, o0), at(w.deg, ro, o0)],
        [at(d0, R, w.y1), at(w.deg, R, w.y1), at(w.deg, ro, o1), at(w.deg - hw, ro, o1)], [at(w.deg, R, w.y1), at(d1, R, w.y1), at(w.deg + hw, ro, o1), at(w.deg, ro, o1)]]
        .flatMap(([p0, p1, p2, p3]) => [[p0, p1, p2], [p0, p2, p3]] as V3[][]),
    ];
    k.add(polyGeo(tris, at(w.deg, R + deep * 0.5, (w.y0 + w.y1) / 2), true), WALL);
    const yaw = Math.atan2(-Math.cos(w.deg * Math.PI / 180), Math.sin(w.deg * Math.PI / 180)) / (Math.PI / 180);
    k.add(new THREE.ShapeGeometry(arch(0.5, o1 - o0 + 0.05), 6), SKY, { pos: at(w.deg, ro - 0.02, o0 - 0.02), rot: [0, yaw, 0] });
    k.cyl(0.03, 0.03, o1 - o0, IR, { pos: at(w.deg, ro - 0.12, (o0 + o1) / 2) }, 5);
    // a dressed surround on the inner face: sill, jambs and a lintel with a keystone
    const TR = towerTrim(seed + 36), jw = R * Math.sin(COL * Math.PI / 180) + 0.18;
    k.box([2 * jw + 0.3, 0.16, 0.5], TR, { pos: at(w.deg, R - 0.14, w.y0 - 0.06), rot: [0, yaw, 0] });
    k.box([2 * jw + 0.36, 0.42, 0.36], TR, { pos: at(w.deg, R - 0.1, w.y1 + 0.2), rot: [0, yaw, 0] });
    k.box([0.4, 0.55, 0.42], TR, { pos: at(w.deg, R - 0.12, w.y1 + 0.24), rot: [0, yaw, 0] });
    for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) {
      const dd = w.deg + sd * (COL + 0.9 + (j % 2) * 0.5), hgt = (w.y1 - w.y0) / 3;
      k.box([0.3 + (j % 2) * 0.12, hgt - 0.04, 0.3], TR, { pos: at(dd, R - 0.08, w.y0 + hgt * (j + 0.5)), rot: [0, yaw + sd * 0, 0] });
    }
  }
  // candle sconces between the windows (one model, drawn as instances)
  const sc = sconceModel({}, seed + 40).object, spots: THREE.Matrix4[] = [];
  for (let d = 9; d / s.stepDeg < s.steps - 2; d += 90) {
    const yt = (d / s.stepDeg) * s.rise + s.rise, yaw = Math.atan2(-Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180));
    spots.push(new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(1.6, 1.6, 1.6)).setPosition(Math.cos(d * Math.PI / 180) * (R - 0.03), yt + 3.9, -Math.sin(d * Math.PI / 180) * (R - 0.03)));
  }
  sc.traverse((o) => { const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, spots.length); spots.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = true; im.computeBoundingSphere(); scene.add(im); });
  scene.add(k.build("stairs"));
};
