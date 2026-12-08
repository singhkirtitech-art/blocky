// SET B/C — a town street: cobbled ground, a row of houses down one or both sides (stone walls with window grids,
// gable roofs, chimneys), a kerb, and optional fire bowls along it. One builder serves both kingdoms through its
// palette. The street runs along -Z; x < 0 is the left side. Units are studs; ground is y = 0.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";
import { coursedStones, fieldFromCanvas, reliefMaterial, rubbleMaterial, noiseField, type Courses, type Field } from "../tex/relief";

/** house walls: rubble in courses about 0.6 studs tall, stones 1 to 3 times as long as they are tall */
const HOUSE_COURSES: Courses = { rows: 26, width: [1.2, 3.5], rowVar: 0.4, joint: 0.2, round: 0.35, wobble: 0.2 };
import { hash01 } from "../core/rng";
import { townhouse as buildTownhouse, putBarrel, putBench, putCart, putCrate, putLampPost, putPump, type TownhouseParams } from "../models/buildings";
import { Kit } from "../models/kit";
import { stone } from "../models/mats";

export type TownStreetParams = {
  seed: number;
  ground: { stone: string; stoneDark: string; gap: string; repeat: number; sett: number };
  houses: {
    sides: ("left" | "right")[];
    /** distance of the facades from the street centre, first and last house position along the street, spacing */
    x: number; z0: number; z1: number; gap: number;
    /** the right-hand row may stand further out and start further away than the left one */
    rightX?: number; rightZ0?: number;
    width: [number, number]; depth: number; height: [number, number]; roof: [number, number];
    wall: string; wallDark: string; roofColor: string; roofDark: string; window: string; windowLit: string; lit: number; trim: string;
    /** true: lit windows are separate panes (see sets/candles.ts windowLights) that can go out and light again */
    panes?: boolean;
    /** opt-in: hand-modelled townhouses (models/buildings.ts) in terraces with alleys, instead of the textured boxes.
     *  Facades at |x| = x (rightX), plus small jogs; the wall colours and roofs come from the townhouse palettes. */
    model?: boolean;
    /** (model houses) world [x, z] points where a house puts its front door (the house on that side of the street) */
    doors?: [number, number][];
    /** (model houses, dressing) world [x, z] points that must stay free (camera paths, actor marks): a house there is set
     *  back behind the point, and no street furniture stands within 4 studs of it */
    clear?: [number, number][];
    /** (model houses) openings with no houses: [side (-1 left, 1 right), z from, z to], e.g. a side street where a
     *  camera stands beyond the house line */
    gaps?: [number, number, number][];
  };
  kerb: { x: number; height: number; color: string } | null;
  bowls: { x: number; z0: number; z1: number; step: number; pedestal: string; bowl: string; scale?: number } | null;
  /** opt-in street dressing (with houses.model): pavements with kerb and gutter (8.5 <= |x| <= facade), lamp posts,
   *  barrels, crates, a bench, a pump, a cart in an alley, and a back row of houses behind each side */
  dress?: boolean | StreetDress;
};
export type StreetDress = { lamps?: "off" | "dim"; props?: boolean; backRow?: boolean; lampStep?: number };

export const FIRE_STREET: TownStreetParams = {
  seed: 11,
  ground: { stone: "#d9b890", stoneDark: "#b08e6c", gap: "#7a5e48", repeat: 20, sett: 16 },
  // values from the comparison rounds on reference frame f00088
  houses: { sides: ["left"], x: 17, z0: 6, z1: -330, gap: 5, width: [18, 24], depth: 18, height: [11, 16], roof: [6, 8.5],
            wall: "#8a90a0", wallDark: "#565b6a", roofColor: "#9a4a40", roofDark: "#70322c", window: "#2a2a34", windowLit: "#d8b488", lit: 0.45, trim: "#d8d2c8" },
  kerb: { x: 9.5, height: 0.5, color: "#8a8078" },
  bowls: { x: 7.6, z0: -4, z1: -130, step: 16, pedestal: "#5a524c", bowl: "#1a1614", scale: 1.2 },
};
export const WATER_STREET: TownStreetParams = {
  ...FIRE_STREET, seed: 23,
  ground: { stone: "#c9c4c0", stoneDark: "#a39e9c", gap: "#6a6668", repeat: 20, sett: 16 },
  houses: { ...FIRE_STREET.houses, wall: "#dcdad6", wallDark: "#b8b6b4", roofColor: "#4a6a7a", roofDark: "#34505e", window: "#3a4048", trim: "#f4f2ee" },
  bowls: null,
};

/** rows of rounded setts with dark joints; also used as the bump map */
const cobbleCanvas = (g: TownStreetParams["ground"], seed: number) => {
  const S = 1024, { canvas, ctx } = makeCanvas(S), r = rng(seed), n = g.sett, h = S / n;
  ctx.fillStyle = g.gap; ctx.fillRect(0, 0, S, S);
  const a = new THREE.Color(g.stoneDark), b = new THREE.Color(g.stone), c = new THREE.Color();
  for (let row = 0; row < n; row++) {
    let x = -r() * h * 1.4;
    while (x < S) {
      const w = h * (1.0 + r() * 0.9);
      c.copy(a).lerp(b, r());
      const grd = ctx.createLinearGradient(0, row * h, 0, row * h + h);
      grd.addColorStop(0, "#" + c.clone().multiplyScalar(1.12).getHexString()); grd.addColorStop(1, "#" + c.clone().multiplyScalar(0.82).getHexString());
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.roundRect(x + 4, row * h + 4, w - 8, h - 8, h * 0.22); ctx.fill();
      if (x + w > S) { ctx.beginPath(); ctx.roundRect(x - S + 4, row * h + 4, w - 8, h - 8, h * 0.22); ctx.fill(); } // wrap
      x += w;
    }
  }
  return canvas;
};

/** Gable-roof prism with unit footprint and unit height, ridge along Z */
const gable = (() => {
  let g: THREE.BufferGeometry | null = null;
  return () => {
    if (g) return g;
    const v = [-0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5, -0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5];
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setIndex([0, 1, 2, 4, 3, 5, 0, 2, 5, 0, 5, 3, 1, 4, 5, 1, 5, 2]);
    g = g.toNonIndexed();
    g.computeVertexNormals();
    return g;
  };
})();

/** shared rubble pattern for all facades of one street (computed once), then windows are cut into a copy per house */
const wallStone = (h: TownStreetParams["houses"], seed: number) => {
  const S = 512, { height, id } = coursedStones(S, seed, HOUSE_COURSES), grain = noiseField(S, seed + 3, 40, 3);
  const a = new THREE.Color(h.wallDark), b = new THREE.Color(h.wall), m = new THREE.Color(h.wallDark).multiplyScalar(0.6);
  const rgb = new Uint8ClampedArray(S * S * 4);
  for (let k = 0; k < S * S; k++) {
    const hh = height.data[k], tt = Math.min(1, Math.max(0, 0.5 + (hash01(id[k], seed) - 0.5) * 1.3 + (grain.data[k] - 0.5) * 0.5)), face = Math.min(1, hh / 0.3);
    rgb[k * 4] = (m.r + (a.r + (b.r - a.r) * tt - m.r) * face) * 255; rgb[k * 4 + 1] = (m.g + (a.g + (b.g - a.g) * tt - m.g) * face) * 255;
    rgb[k * 4 + 2] = (m.b + (a.b + (b.b - a.b) * tt - m.b) * face) * 255; rgb[k * 4 + 3] = 255;
    height.data[k] = Math.min(1, hh * 0.85 + (grain.data[k] - 0.5) * 0.18 * hh);
  }
  return { S, rgb, height };
};
/** a lit window as a fraction of the facade: centre (u from the facade's left, v from its top) and size */
export type LitWindow = { u: number; v: number; w: number; h: number };
const facade = (h: TownStreetParams["houses"], stone: ReturnType<typeof wallStone>, cols: number, rows: number, seed: number, repeat: [number, number], lit: LitWindow[] = []) => {
  const S = stone.S, { canvas, ctx } = makeCanvas(S), r = rng(seed * 3 + 1);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(stone.rgb), S, S), 0, 0);
  const height: Field = { data: new Float32Array(stone.height.data), size: S };
  const flat = (x: number, y: number, w: number, hh: number, v: number) => {
    for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(S, y + hh); yy++) for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(S, x + w); xx++) height.data[yy * S + xx] = v;
  };
  for (let a = 0; a < cols; a++)
    for (let b = 0; b < rows; b++) {
      // small deep-set windows without bright frames, as on the reference
      const w = S / cols, hh = S / rows, ww = w * 0.24, wh = hh * 0.34, x = a * w + (w - ww) / 2, y = b * hh + hh * 0.3;
      ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fillRect(x - 4, y - 4, ww + 8, wh + 8);
      const on = r() < h.lit;
      ctx.fillStyle = on && !h.panes ? h.windowLit : h.window; ctx.fillRect(x, y, ww, wh);
      if (on) lit.push({ u: (x + ww / 2) / S, v: (y + wh / 2) / S, w: ww / S, h: wh / S });
      flat(x - 4, y - 4, ww + 8, wh + 8, 0.2); // the opening sits back in the wall
    }
  return reliefMaterial(canvas, height, { repeat, strength: 3, cavity: 0.3, roughness: 0.85 });
};

export type Pane = { pos: [number, number, number]; size: [number, number]; facing: number };
export const buildTownStreet = (scene: THREE.Scene, p: TownStreetParams) => {
  const r = rng(p.seed);
  const panes: Pane[] = [];
  // setts: regular rows of rounded stones (as on the reference); relief comes from the same drawing, dark joints = low
  const cob = cobbleCanvas(p.ground, p.seed), rep = p.ground.repeat * 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), reliefMaterial(cob, fieldFromCanvas(cob), { repeat: [rep, rep], strength: 1.4, cavity: 0.05, roughness: 0.62 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const h = p.houses;
  if (h.model) {
    const layout = buildModelHouses(scene, p, panes);
    if (p.dress) dressStreet(scene, p, layout);
  } else {
  const roofMat = new THREE.MeshStandardMaterial({ map: toTexture(noiseCanvas({ size: 256, seed: 5, dark: h.roofDark, light: h.roofColor, baseCells: 24, octaves: 3, contrast: 1.4, grain: 0.3 }), [3, 2]), roughness: 0.85 });
  const stone = wallStone(h, p.seed + 40);
  const side = rubbleMaterial({ seed: p.seed + 41, size: 512, courses: HOUSE_COURSES, light: h.wall, dark: h.wallDark, mortar: "#" + new THREE.Color(h.wallDark).multiplyScalar(0.45).getHexString(), repeat: [2, 2], strength: 3, variation: 1.3 }).material;
  const chimney = new THREE.MeshStandardMaterial({ color: h.wallDark, roughness: 0.95 });
  for (const s of h.sides) {
    const sx = s === "left" ? -1 : 1, hx = s === "right" ? h.rightX ?? h.x : h.x;
    let z = s === "right" ? h.rightZ0 ?? h.z0 : h.z0, i = s === "right" ? 100 : 0;
    while (z > h.z1) {
      const w = h.width[0] + r() * (h.width[1] - h.width[0]), hh = h.height[0] + r() * (h.height[1] - h.height[0]), rf = h.roof[0] + r() * (h.roof[1] - h.roof[0]);
      const cols = Math.max(2, Math.round(w / 6)), rows = Math.max(2, Math.round(hh / 6));
      const litHere: LitWindow[] = [];
      const front = facade(h, stone, cols, rows, p.seed + i, [1, 1], litHere);
      const g = new THREE.Group();
      // the facade faces the street: +x for the left row, -x for the right row
      const body = new THREE.Mesh(new THREE.BoxGeometry(h.depth, hh, w), sx < 0 ? [front, side, side, side, side, side] : [side, front, side, side, side, side]);
      body.position.y = hh / 2;
      const roof = new THREE.Mesh(gable(), roofMat);
      roof.scale.set(h.depth * 1.08, rf, w * 1.04);
      roof.position.y = hh;
      const ch = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.2, 1.6), chimney);
      ch.position.set((r() - 0.5) * h.depth * 0.4, hh + rf * 0.75, (r() - 0.5) * w * 0.5);
      g.add(body, roof, ch);
      g.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
      g.position.set(sx * (hx + h.depth / 2 + r() * 2.5), 0, z - w / 2); // separate buildings, slightly staggered
      scene.add(g);
      // lit windows in world space: the facade is the +x face (u runs toward -z) on the left row, the -x face on the right
      for (const L of litHere) {
        const fx = g.position.x - sx * (h.depth / 2 + 0.04);
        const wz = sx < 0 ? g.position.z + w / 2 - L.u * w : g.position.z - w / 2 + L.u * w;
        panes.push({ pos: [fx, (1 - L.v) * hh, wz], size: [L.w * w, L.h * hh], facing: sx < 0 ? 1 : -1 });
      }
      z -= w + h.gap; i++;
    }
  }
  }

  if (p.kerb) {
    // a raised pavement from the kerb edge back to the houses; crowds stand on it
    const wPav = Math.max(1.2, h.x + 4 - p.kerb.x);
    const k = new THREE.Mesh(new THREE.BoxGeometry(wPav, p.kerb.height, 1600), new THREE.MeshStandardMaterial({ color: p.kerb.color, roughness: 0.9 }));
    k.position.set(-p.kerb.x - wPav / 2, p.kerb.height / 2, -600);
    k.castShadow = true; k.receiveShadow = true;
    scene.add(k);
  }
  /** positions where fire bowls stand; the caller adds "flame" effects on top (y = 2.3) */
  const bowlSpots: [number, number, number][] = [];
  if (p.bowls) {
    const ped = new THREE.MeshStandardMaterial({ color: p.bowls.pedestal, roughness: 0.95 }), iron = new THREE.MeshStandardMaterial({ color: p.bowls.bowl, roughness: 0.55, metalness: 0.5 });
    for (let z = p.bowls.z0; z > p.bowls.z1; z -= p.bowls.step) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 1.5, 7), ped);
      base.position.y = 0.75;
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), iron);
      bowl.scale.y = 0.6; bowl.position.y = 2.25;
      g.add(base, bowl);
      for (let k = 0; k < 6; k++) { // the spiked rim
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.6, 4), iron);
        sp.position.set(Math.cos(k * 1.047) * 1.1, 2.4, Math.sin(k * 1.047) * 1.1);
        g.add(sp);
      }
      g.traverse((o) => { o.castShadow = true; });
      const sc = p.bowls.scale ?? 1;
      g.scale.setScalar(sc);
      g.position.set(-p.bowls.x, 0, z);
      scene.add(g);
      bowlSpots.push([-p.bowls.x, 2.2 * sc, z]);
    }
  }
  return { bowlSpots, panes };
};

// ---------------------------------------------------------------- hand-modelled houses and street dressing (opt-in)
/** pavement top (the house steps start here when the street is dressed) and the kerb line */
const PAVE = 0.24, KERB_IN = 8.95, KERB_OUT = 9.32, GUTTER_IN = 8.5;
/** beyond this distance from the camera a house draws its low-detail version */
const LOD_FAR = 95;
type Frontage = { sx: number; z0: number; z1: number; x: number; door: number; shop: boolean; H: number };
type Alley = { sx: number; z0: number; z1: number; x: number };
type Layout = { fronts: Frontage[]; alleys: Alley[]; zStart: number; zEnd: number };

const buildModelHouses = (scene: THREE.Scene, p: TownStreetParams, panes: Pane[]): Layout => {
  const h = p.houses, base = p.dress ? PAVE : 0, fronts: Frontage[] = [], alleys: Alley[] = [];
  let zStart = -Infinity;
  for (const side of h.sides) {
    const sx = side === "left" ? -1 : 1, hx = side === "right" ? h.rightX ?? h.x : h.x;
    const r = rng(p.seed * 977 + (sx < 0 ? 3 : 5));
    let z = side === "right" ? h.rightZ0 ?? h.z0 : h.z0, left = 0, prevH = -99, idx = 0;
    zStart = Math.max(zStart, z);
    // terraces of two to four houses, separated by alleys three to five studs wide
    type Plan = { W: number; H: number; R: number; z: number; first: boolean; last: boolean };
    const plan: Plan[] = [];
    const gaps = (h.gaps ?? []).filter((g) => Math.sign(g[0]) === sx).map((g) => [Math.max(g[1], g[2]), Math.min(g[1], g[2])] as [number, number]);
    while (z > h.z1) {
      let first = false;
      // a forced opening ahead: fill up to it with one house if it fits, then jump over it and start a new terrace
      const gap = gaps.find(([a, b]) => z > b && z - h.width[1] - 1 < a);
      if (gap && z - gap[0] < 16) {
        if (plan.length) plan[plan.length - 1].last = true;
        alleys.push({ sx, z0: z, z1: gap[1], x: hx }); z = gap[1]; left = 0; continue;
      }
      if (left <= 0) {
        if (plan.length) { plan[plan.length - 1].last = true; const g = 3.2 + r() * 1.8; alleys.push({ sx, z0: z, z1: z - g, x: hx }); z -= g; }
        left = 2 + Math.floor(r() * 3); first = true;
      }
      let W = h.width[0] + r() * (h.width[1] - h.width[0]);
      if (gap && z - W < gap[0] + 16) W = z - gap[0];
      let H = h.height[0] + r() * (h.height[1] - h.height[0]);
      if (Math.abs(H - prevH) < 1.0) H = H + (H - prevH >= 0 ? 1 : -1) * 1.0, H = Math.min(h.height[1], Math.max(h.height[0], H)), H = Math.abs(H - prevH) < 1.0 ? prevH + (prevH > (h.height[0] + h.height[1]) / 2 ? -1.2 : 1.2) : H;
      const R = h.roof[0] + r() * (h.roof[1] - h.roof[0]);
      plan.push({ W, H, R, z, first, last: false });
      z -= W; left--; prevH = H;
    }
    if (plan.length) plan[plan.length - 1].last = true;
    for (const q of plan) {
      const zc = q.z - q.W / 2;
      // the building line wanders a little; a clear point pushes the house back behind it
      let set = hash01(idx * 3 + 1, p.seed + sx) < 0.35 ? hash01(idx * 3 + 2, p.seed + sx) * 0.5 : 0;
      for (const [cx, cz] of h.clear ?? []) if (Math.sign(cx) === sx && cz <= q.z + 0.6 && cz >= q.z - q.W - 0.6) set = Math.max(set, Math.abs(cx) - hx + 1.3);
      const fx = hx + set;
      // model z -> world z: the left row is unturned, the right row is turned 180 degrees
      const wz = (lz: number) => (sx < 0 ? zc + lz : zc - lz), lzOf = (wzz: number) => (sx < 0 ? wzz - zc : zc - wzz);
      const dw = (h.doors ?? []).find(([dx, dz]) => Math.sign(dx) === sx && dz < q.z - 2.2 && dz > q.z - q.W + 2.2);
      // exposed side walls: the world +z end of the first house of a terrace, the -z end of the last
      const endPlusZ = q.first, endMinusZ = q.last;
      const ends: [boolean, boolean] = sx < 0 ? [endMinusZ, endPlusZ] : [endPlusZ, endMinusZ];
      const seed = p.seed * 1000 + (sx < 0 ? 0 : 500) + idx;
      // nothing that hangs out from the wall (sign, lantern) on a house a camera stands next to
      const busy = (h.clear ?? []).some(([cx, cz]) => Math.sign(cx) === sx && cz <= q.z + 7 && cz >= q.z - q.W - 7);
      const hp: TownhouseParams = { width: q.W, depth: h.depth, height: q.H, roof: q.R, base, ends, doorZ: dw ? lzOf(dw[1]) : undefined, ...(busy ? { sign: false, lantern: false } : {}) };
      const near = buildTownhouse(hp, seed), far = buildTownhouse({ ...hp, lod: "far" }, seed);
      const lod = new THREE.LOD();
      lod.addLevel(near.object, 0); lod.addLevel(far.object, LOD_FAR);
      lod.position.set(sx * fx, 0, zc); lod.rotation.y = sx < 0 ? 0 : Math.PI;
      scene.add(lod);
      const lr = rng(seed * 13 + 5);
      for (const g of near.windows) {
        if (lr() >= h.lit) continue;
        const [lx, ly, lz] = g.pos;
        panes.push({ pos: [sx < 0 ? -fx + lx : fx - lx, ly, wz(lz)], size: g.size, facing: sx < 0 ? 1 : -1 });
      }
      fronts.push({ sx, z0: q.z, z1: q.z - q.W, x: fx, door: wz(near.info.doorZ), shop: near.info.shop, H: q.H });
      idx++;
    }
  }
  return { fronts, alleys, zStart, zEnd: h.z1 };
};

/** pavements, kerbs, gutters, lamp posts and street furniture, merged per material; a back row of low-detail houses */
const dressCache = new Map<string, THREE.Object3D>();
/** dressing and back row depend only on the street's params: built once, cloned for later shots */
const dressStreet = (scene: THREE.Scene, p: TownStreetParams, L: Layout) => {
  const key = JSON.stringify({ seed: p.seed, houses: { ...p.houses, lit: 0, panes: 0 }, dress: p.dress });
  let g = dressCache.get(key);
  if (!g) {
    g = new THREE.Group();
    g.add(dressing(p, L));
    if (!(typeof p.dress === "object" && p.dress.backRow === false)) g.add(backRow(p, L));
    dressCache.set(key, g);
  }
  scene.add(g.clone());
};
const dressing = (p: TownStreetParams, L: Layout) => {
  const d: StreetDress = typeof p.dress === "object" ? p.dress : {}, h = p.houses, clear = h.clear ?? [];
  const k = new Kit(), r = rng(p.seed * 61 + 7);
  const flags = stone("#8c8882", "#5c5854", { courses: { rows: 5, width: [1.0, 1.9], rowVar: 0.25, joint: 0.07, round: 0.08, wobble: 0.04 }, scale: 7, seed: 61, strength: 1.8 });
  const kerbM = stone("#9a9894", "#62605e", { courses: { rows: 2, width: [3.0, 5.0], rowVar: 0.05, joint: 0.06, round: 0.1, wobble: 0.02 }, scale: 5, seed: 62, strength: 1.4 });
  const gutterM = stone("#5c5a60", "#3a383e", { courses: { rows: 10, width: [1.2, 2.0], rowVar: 0.2, joint: 0.18, round: 0.4, wobble: 0.15 }, scale: 4, seed: 63, strength: 2.4 });
  const z0 = L.zStart + 2, z1 = L.zEnd - 6;
  const sides = [...new Set(L.fronts.map((f) => f.sx))];
  const free = (x: number, z: number, rad = 4) => !clear.some(([cx, cz]) => Math.sign(cx) === Math.sign(x) && Math.hypot(cx - x, cz - z) < rad);
  for (const sx of sides) {
    const hx = sx < 0 ? h.x : h.rightX ?? h.x;
    // gutter (setts laid along the street), kerb stones, flagged pavement up to the facades (and into the jogs)
    k.box([GUTTER_IN - KERB_IN + 0.9, 0.04, z0 - z1], gutterM, { pos: [sx * (GUTTER_IN + KERB_IN) / 2, 0.02, (z0 + z1) / 2] });
    for (let z = z0; z > z1; z -= 2.6) k.box([KERB_OUT - KERB_IN, PAVE + 0.06, 2.55], kerbM, { pos: [sx * (KERB_IN + KERB_OUT) / 2, (PAVE + 0.06) / 2 - 0.01, z - 1.3] }, 0.05);
    k.box([hx + 0.4 - KERB_OUT, PAVE, z0 - z1], flags, { pos: [sx * (KERB_OUT + hx + 0.4) / 2, PAVE / 2, (z0 + z1) / 2] });
    for (const f of L.fronts.filter((q) => q.sx === sx && q.x > hx + 0.35)) k.box([f.x - hx + 0.1, PAVE, f.z0 - f.z1], flags, { pos: [sx * (hx + f.x + 0.3) / 2, PAVE / 2, (f.z0 + f.z1) / 2] });
  }
  // lamp posts: every lampStep studs, alternating sides, never in front of a door or on a clear point
  const step = d.lampStep ?? 26, lit = d.lamps === "dim";
  let i = 0;
  for (let z = z0 - 8; z > z1 + 4; z -= step / 2, i++) {
    const sx = sides.length > 1 ? (i % 2 ? 1 : -1) : sides[0], x = sx * 9.15;
    if (!sides.includes(sx)) continue;
    const near = L.fronts.some((f) => f.sx === sx && Math.abs(f.door - z) < 3.2);
    if (near || !free(x, z, 4.5) || Math.abs(z - -95) < 6) continue;
    putLampPost(k, new THREE.Matrix4().makeTranslation(x, PAVE, z), { lit });
  }
  if (d.props !== false) {
    // barrels and crates by shop doors, a bench against a wall here and there, a pump, a cart in an alley mouth
    const at = (x: number, z: number, yaw = 0, y = PAVE) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(yaw));
    let benches = 0, pump = false;
    for (const f of L.fronts) {
      const fz = (f.z0 + f.z1) / 2, sx = f.sx;
      if (f.shop) {
        const dz = f.door + (f.door > fz ? -1 : 1) * 3.0;
        if (free(sx * 9.4, dz)) {
          putBarrel(k, at(sx * 9.35, dz, r() * 6)); putBarrel(k, at(sx * 9.3, dz + (f.door > fz ? -1.25 : 1.25), r() * 6));
          putCrate(k, at(sx * 9.4, dz + (f.door > fz ? -2.55 : 2.55), r() * 0.4)); if (r() < 0.5) putCrate(k, at(sx * 9.4, dz + (f.door > fz ? -2.55 : 2.55), r() * 0.6, PAVE + 1.02), { size: 0.95 });
        }
      } else if (benches < 6 && r() < 0.3) {
        const bz = f.door + (f.door > fz ? -5.2 : 5.2);
        if (bz < f.z0 - 2.4 && bz > f.z1 + 2.4 && free(sx * 9.4, bz)) { putBench(k, at(sx * (f.x - 0.65), bz, sx > 0 ? Math.PI : 0)); benches++; }
      } else if (!pump && r() < 0.25) {
        const pz = f.door + (f.door > fz ? -5.5 : 5.5);
        if (pz < f.z0 - 2.2 && pz > f.z1 + 2.2 && free(sx * 9.4, pz)) { putPump(k, at(sx * (f.x - 0.58), pz, sx > 0 ? Math.PI : 0)); pump = true; }
      }
    }
    // a hand cart parked in the mouth of an alley, a barrel or two in others
    L.alleys.forEach((a, j) => {
      const az = (a.z0 + a.z1) / 2;
      if (!free(a.sx * (a.x + 1), az, 5)) return;
      if (j % 3 === 1) putCart(k, at(a.sx * (a.x + 2.2), az, a.sx > 0 ? Math.PI : 0, 0));
      else if (j % 3 === 2) { putBarrel(k, at(a.sx * (a.x + 1.0), az - 0.6, j, 0)); putCrate(k, at(a.sx * (a.x + 1.1), az + 0.8, j * 0.3, 0)); }
    });
  }
  return k.build("street dressing");
};

/** a second row of low-detail houses behind each side, merged per material: the town seen over the roofs */
const backRow = (p: TownStreetParams, L: Layout) => {
  const h = p.houses, k = new Kit();
  for (const sx of [...new Set(L.fronts.map((f) => f.sx))]) {
    const hx = (sx < 0 ? h.x : h.rightX ?? h.x) + h.depth + 9, r = rng(p.seed * 71 + sx + 2);
    for (let z = L.zStart + 6, i = 0; z > L.zEnd - 20; i++) {
      const W = 16 + r() * 8, H = 10 + r() * 6, R = 6 + r() * 2.5, set = r() * 3;
      const b = buildTownhouse({ width: W, depth: 16, height: H, roof: R, lod: "far", ends: [true, true] }, p.seed * 3000 + (sx < 0 ? 0 : 700) + i);
      const m = new THREE.Matrix4().makeTranslation(sx * (hx + set), 0, z - W / 2).multiply(new THREE.Matrix4().makeRotationY(sx < 0 ? 0 : Math.PI));
      b.object.updateMatrixWorld(true);
      b.object.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) k.add(mesh.geometry, mesh.material as THREE.Material, m.clone().multiply(mesh.matrixWorld)); });
      z -= W + (r() < 0.3 ? 3 + r() * 4 : 0);
    }
  }
  return k.build("back row");
};
