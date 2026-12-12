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
import { townhouse as buildTownhouse, putBarrel, putBench, putCart, putCrate, putLampPost, putPump, fbm, vnoise, type TownhouseParams } from "../models/buildings";
import { Kit } from "../models/kit";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { snow as snowMat, stone } from "../models/mats";
import { blockVariants, toeDebris } from "../models/debris";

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
  /** opt-in deep-winter snow over the whole street (roofs, sills, ledges, ground, drifts, dressing); true = defaults */
  snow?: boolean | StreetSnow;
};
/** Deep-winter snow over the street (setParams.snow; `true` = every default). The ground snow's top is at y = `ground`
 *  (0.35) over the road and the pavements: characters ("y": 0.35) and footprints stand on it. The trodden track in the
 *  middle is about 0.06 lower and its wheel ruts about 0.15 lower; drifts rise against the walls and the steps, banks
 *  along the kerbs. Needs houses.model for the roofs and dress for the furniture. */
export type StreetSnow = {
  /** top of the ground snow over the road and pavements (default 0.35) */
  ground?: number;
  /** half-width of the trodden, greyer track down the middle with its wheel ruts and cobbles showing at its edges
   *  (default 2.6; 0 = no track, fresh snow everywhere) */
  track?: number;
  /** patches of wet setts showing through the packed snow along the track's edges (default true) */
  cobbles?: boolean;
  /** drifts against the walls and the ends of the doorsteps: height above the snow (default 0.9) */
  drifts?: number;
  /** banks along the kerbs, broken at the doors: height above the snow (default 0.75) */
  banks?: number;
  /** thickness of the blanket on every roof (default 1.1) */
  roofs?: number;
  /** the chance that a house has icicles along its eaves (default 0.55) */
  icicles?: number;
  /** snow caps on the lamp posts, barrels, crates, benches, pump and carts (default true) */
  dressing?: boolean;
  /** warm light thrown on the snow by lit windows (when the street's windows are lit) and lit lamps; 0 = none (default 1) */
  glow?: number;
  /** "buried": the street after the avalanche, filled up to the chimneys (fill top y = 16, over every eaves, so only the
   *  roofs, chimneys and, near the toe, lamp-post tops poke out); or the fill top in studs */
  depth?: "buried" | number;
  /** (buried) z of the avalanche's toe, where the fill ends in a steep, lumpy front about 6 high strewn with rounded
   *  snow blocks (default 25), and how far behind the toe it reaches full depth (default 16) */
  toe?: number; ramp?: number;
  /** varies the lumps (default 0) */
  seed?: number;
};
type SnowSpec = Required<Omit<StreetSnow, "depth">> & { depth: number | null };
export const SNOW_DEFAULTS: Required<Omit<StreetSnow, "depth">> = { ground: 0.35, track: 2.6, cobbles: true, drifts: 0.9, banks: 0.75, roofs: 1.1, icicles: 0.55, dressing: true, glow: 1, toe: 25, ramp: 16, seed: 0 };
/** the fill top of the buried street: over every eaves, below most ridges, so the roofs and chimneys poke out */
export const BURIED_LEVEL = 16;
const snowOf = (s: TownStreetParams["snow"]): SnowSpec | null => {
  if (!s) return null;
  const q: StreetSnow = s === true ? {} : s;
  return { ...SNOW_DEFAULTS, ...q, depth: q.depth === undefined ? null : q.depth === "buried" ? BURIED_LEVEL : q.depth } as SnowSpec;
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
  // under snow, the few setts that show are wet: darker, a little glossy
  const wet = (c: string, k: number) => "#" + new THREE.Color(c).lerp(new THREE.Color("#808086"), 0.55).multiplyScalar(k).getHexString();
  const gp = p.snow ? { ...p.ground, stone: wet(p.ground.stone, 0.42), stoneDark: wet(p.ground.stoneDark, 0.36), gap: wet(p.ground.gap, 0.3) } : p.ground;
  const cob = cobbleCanvas(gp, p.seed), rep = p.ground.repeat * 8;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), reliefMaterial(cob, fieldFromCanvas(cob), { repeat: [rep, rep], strength: 1.4, cavity: 0.05, roughness: p.snow ? 0.4 : 0.62 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const h = p.houses, S = snowOf(p.snow);
  if (h.model) {
    const layout = buildModelHouses(scene, p, panes);
    const dressed = p.dress ? dressStreet(scene, p, layout) : null;
    if (S) buildStreetSnow(scene, p, S, layout, dressed?.spots ?? [], dressed?.back ?? [], panes);
  } else {
  if (S) buildStreetSnow(scene, p, S, null, [], [], []);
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
type Frontage = { sx: number; z0: number; z1: number; x: number; door: number; shop: boolean; H: number;
  /** roof height, depth, front ("eaves" | "gable" | "stepped") and chimneys ([x, z, top, half x, half z], world) */
  R: number; D: number; front: string; chim: [number, number, number, number, number][] };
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
      const S = snowOf(p.snow);
      const hp: TownhouseParams = { width: q.W, depth: h.depth, height: q.H, roof: q.R, base, ends, doorZ: dw ? lzOf(dw[1]) : undefined, ...(busy ? { sign: false, lantern: false } : {}),
        ...(S ? { snow: { depth: S.roofs, icicles: S.icicles } } : {}) };
      const near = buildTownhouse(hp, seed), far = buildTownhouse({ ...hp, lod: "far" }, seed);
      const lod = new THREE.LOD();
      lod.addLevel(near.object, 0); lod.addLevel(far.object, LOD_FAR);
      lod.position.set(sx * fx, 0, zc); lod.rotation.y = sx < 0 ? 0 : Math.PI;
      // for effects (a knock shaking snow off the door head): world position of the top of the door-head snow
      const ds = near.anchors?.doorSnow;
      if (ds) lod.userData.doorSnow = [sx < 0 ? -fx + ds[0] : fx - ds[0], ds[1], wz(ds[2])];
      scene.add(lod);
      const lr = rng(seed * 13 + 5);
      for (const g of near.windows) {
        if (lr() >= h.lit) continue;
        const [lx, ly, lz] = g.pos;
        panes.push({ pos: [sx < 0 ? -fx + lx : fx - lx, ly, wz(lz)], size: g.size, facing: sx < 0 ? 1 : -1 });
      }
      const chim = near.info.chimneys.map(([cx, cz, top, hx2, hz2]) => [sx < 0 ? -fx + cx : fx - cx, wz(cz), top, hx2, hz2] as [number, number, number, number, number]);
      fronts.push({ sx, z0: q.z, z1: q.z - q.W, x: fx, door: wz(near.info.doorZ), shop: near.info.shop, H: q.H, R: q.R, D: h.depth, front: near.info.front, chim });
      idx++;
    }
  }
  return { fronts, alleys, zStart, zEnd: h.z1 };
};

/** pavements, kerbs, gutters, lamp posts and street furniture, merged per material; a back row of low-detail houses */
/** a piece of street furniture (the snow piles round it, the kerb bank stops short of it) */
type Spot = { kind: "lamp" | "barrel" | "crate" | "bench" | "pump" | "cart"; x: number; z: number; lit?: boolean };
/** a back-row house, in world terms (for the buried street's snow, which drapes over the roofs) */
type BackHouse = { sx: number; x: number; z0: number; z1: number; H: number; R: number; D: number; front: string; chim: [number, number, number, number, number][] };
type Dressed = { g: THREE.Object3D; spots: Spot[]; back: BackHouse[] };
const dressCache = new Map<string, Dressed>();
/** dressing and back row depend only on the street's params: built once, cloned for later shots */
const dressStreet = (scene: THREE.Scene, p: TownStreetParams, L: Layout) => {
  const S = snowOf(p.snow);
  const key = JSON.stringify({ seed: p.seed, houses: { ...p.houses, lit: 0, panes: 0 }, dress: p.dress, ...(S ? { snow: [S.roofs, S.dressing] } : {}) });
  let c = dressCache.get(key);
  if (!c) {
    const g = new THREE.Group(), spots: Spot[] = [], back: BackHouse[] = [];
    g.add(dressing(p, L, spots));
    if (!(typeof p.dress === "object" && p.dress.backRow === false)) g.add(backRow(p, L, back));
    c = { g, spots, back };
    dressCache.set(key, c);
  }
  scene.add(c.g.clone());
  return c;
};
const dressing = (p: TownStreetParams, L: Layout, spots: Spot[] = []) => {
  const d: StreetDress = typeof p.dress === "object" ? p.dress : {}, h = p.houses, clear = h.clear ?? [];
  const S = snowOf(p.snow), sn = S?.dressing ? true : undefined; // snow caps on every piece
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
    putLampPost(k, new THREE.Matrix4().makeTranslation(x, PAVE, z), { lit, snow: sn });
    spots.push({ kind: "lamp", x, z, lit });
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
          putBarrel(k, at(sx * 9.35, dz, r() * 6), { snow: sn }); putBarrel(k, at(sx * 9.3, dz + (f.door > fz ? -1.25 : 1.25), r() * 6), { snow: sn });
          const yaw = r() * 0.4, stack = r() < 0.5; // (the same draws as before, in the same order)
          putCrate(k, at(sx * 9.4, dz + (f.door > fz ? -2.55 : 2.55), yaw), { snow: sn && !stack ? true : undefined }); if (stack) putCrate(k, at(sx * 9.4, dz + (f.door > fz ? -2.55 : 2.55), r() * 0.6, PAVE + 1.02), { size: 0.95, snow: sn });
          spots.push({ kind: "barrel", x: sx * 9.35, z: dz }, { kind: "barrel", x: sx * 9.3, z: dz + (f.door > fz ? -1.25 : 1.25) }, { kind: "crate", x: sx * 9.4, z: dz + (f.door > fz ? -2.55 : 2.55) });
        }
      } else if (benches < 6 && r() < 0.3) {
        const bz = f.door + (f.door > fz ? -5.2 : 5.2);
        if (bz < f.z0 - 2.4 && bz > f.z1 + 2.4 && free(sx * 9.4, bz)) { putBench(k, at(sx * (f.x - 0.65), bz, sx > 0 ? Math.PI : 0), { snow: sn }); benches++; spots.push({ kind: "bench", x: sx * (f.x - 0.65), z: bz }); }
      } else if (!pump && r() < 0.25) {
        const pz = f.door + (f.door > fz ? -5.5 : 5.5);
        if (pz < f.z0 - 2.2 && pz > f.z1 + 2.2 && free(sx * 9.4, pz)) { putPump(k, at(sx * (f.x - 0.58), pz, sx > 0 ? Math.PI : 0), { snow: sn }); pump = true; spots.push({ kind: "pump", x: sx * (f.x - 0.58), z: pz + 1.1 * (sx > 0 ? -1 : 1) }); }
      }
    }
    // a hand cart parked in the mouth of an alley, a barrel or two in others
    L.alleys.forEach((a, j) => {
      const az = (a.z0 + a.z1) / 2;
      if (!free(a.sx * (a.x + 1), az, 5)) return;
      if (j % 3 === 1) { putCart(k, at(a.sx * (a.x + 2.2), az, a.sx > 0 ? Math.PI : 0, 0), { snow: sn }); spots.push({ kind: "cart", x: a.sx * (a.x + 2.2), z: az }); }
      else if (j % 3 === 2) {
        putBarrel(k, at(a.sx * (a.x + 1.0), az - 0.6, j, 0), { snow: sn }); putCrate(k, at(a.sx * (a.x + 1.1), az + 0.8, j * 0.3, 0), { snow: sn });
        spots.push({ kind: "barrel", x: a.sx * (a.x + 1.0), z: az - 0.6 }, { kind: "crate", x: a.sx * (a.x + 1.1), z: az + 0.8 });
      }
    });
  }
  return k.build("street dressing");
};

/** a second row of low-detail houses behind each side, merged per material: the town seen over the roofs */
const backRow = (p: TownStreetParams, L: Layout, out: BackHouse[] = []) => {
  const h = p.houses, k = new Kit(), S = snowOf(p.snow);
  for (const sx of [...new Set(L.fronts.map((f) => f.sx))]) {
    const hx = (sx < 0 ? h.x : h.rightX ?? h.x) + h.depth + 9, r = rng(p.seed * 71 + sx + 2);
    for (let z = L.zStart + 6, i = 0; z > L.zEnd - 20; i++) {
      const W = 16 + r() * 8, H = 10 + r() * 6, R = 6 + r() * 2.5, set = r() * 3;
      const b = buildTownhouse({ width: W, depth: 16, height: H, roof: R, lod: "far", ends: [true, true], ...(S ? { snow: { depth: S.roofs, icicles: 0 } } : {}) }, p.seed * 3000 + (sx < 0 ? 0 : 700) + i);
      const fx = hx + set, zc = z - W / 2;
      out.push({ sx, x: fx, z0: z, z1: z - W, H, R, D: 16, front: b.info.front,
        chim: b.info.chimneys.map(([cx, cz, top, a, c]) => [sx < 0 ? -fx + cx : fx - cx, sx < 0 ? zc + cz : zc - cz, top, a, c] as [number, number, number, number, number]) });
      const m = new THREE.Matrix4().makeTranslation(sx * (hx + set), 0, z - W / 2).multiply(new THREE.Matrix4().makeRotationY(sx < 0 ? 0 : Math.PI));
      b.object.updateMatrixWorld(true);
      b.object.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) k.add(mesh.geometry, mesh.material as THREE.Material, m.clone().multiply(mesh.matrixWorld)); });
      z -= W + (r() < 0.3 ? 3 + r() * 4 : 0);
    }
  }
  return k.build("back row");
};

// ---------------------------------------------------------------- deep-winter snow (opt-in: setParams.snow)
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the ground snow: the shared snow material, tinted per vertex (the greyer trodden track) and lit per vertex by the warm
 *  light of windows and lamps (an extra emissive term, so the pools of light sit on the drifts as on flat snow) */
let groundSnowMat: THREE.MeshStandardMaterial | null = null;
const snowGroundMaterial = () => groundSnowMat ??= (() => {
  const m = (snowMat() as THREE.MeshStandardMaterial).clone();
  m.vertexColors = true;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGlow;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;");
  };
  m.customProgramCacheKey = () => "snowGround";
  return m;
})();
/** a height field over the grid xs (ascending) by zs (ascending); f writes the height, colour and glow of a point */
const heightField = (xs: number[], zs: number[], f: (x: number, z: number, out: { y: number; c: [number, number, number]; g: [number, number, number] }) => void, uvScale = 12) => {
  const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), glo = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2);
  const o = { y: 0, c: [1, 1, 1] as [number, number, number], g: [0, 0, 0] as [number, number, number] };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], k = j * nx + i;
    o.y = 0; o.c = [1, 1, 1]; o.g = [0, 0, 0];
    f(x, z, o);
    pos.set([x, o.y, z], k * 3); col.set(o.c, k * 3); glo.set(o.g, k * 3); uv.set([(x + 0.6 * o.y) / uvScale, (z - 0.8 * o.y) / uvScale], k * 2); // skewed: no streaks on steep faces
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let n = 0;
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const a = j * nx + i, b = (j + 1) * nx + i, c = j * nx + i + 1, d = (j + 1) * nx + i + 1;
    idx.set([a, b, c, c, b, d], n); n += 6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aGlow", new THREE.BufferAttribute(glo, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, snowGroundMaterial());
  mesh.receiveShadow = true;
  return mesh;
};
const span = (a: number, b: number, step: number) => { const n = Math.max(1, Math.round((b - a) / step)), out: number[] = []; for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n); return out; };
/** columns: dense across the street, coarser behind the facades */
const columns = (parts: [number, number][]) => {
  const out: number[] = [];
  for (let i = 0; i + 1 < parts.length; i++) for (const x of span(parts[i][0], parts[i + 1][0], parts[i][1])) if (!out.length || x > out[out.length - 1] + 1e-6) out.push(x);
  return out;
};

let wetSetts: THREE.MeshStandardMaterial[] | null = null, settGeos: THREE.BufferGeometry[] | null = null;
const buildStreetSnow = (scene: THREE.Scene, p: TownStreetParams, S: SnowSpec, L: Layout | null, spots: Spot[], back: BackHouse[], panes: Pane[]) => {
  const G = S.ground, sd = 4100 + S.seed * 97, h = p.houses;
  const zA = (L?.zStart ?? h.z0) + 14, zB = (L?.zEnd ?? h.z1) - 12, XW = 15.2;
  const fronts = L?.fronts ?? [];
  const frontAt = (sx: number, z: number) => fronts.find((f) => f.sx === sx && z <= f.z0 + 0.05 && z >= f.z1 - 0.05);
  // warm light on the snow: lit windows (only when the street's windows are lit) and lit lamps
  const warm: { x: number; z: number; sx: number; sz: number; k: number; c: [number, number, number] }[] = [];
  if (S.glow > 0) {
    if (h.panes) for (const pn of panes) {
      const [px, py, pz] = pn.pos, area = pn.size[0] * pn.size[1], up = py > 7;
      warm.push({ x: px + pn.facing * (1.1 + py * 0.16), z: pz, sx: 1.0 + py * 0.1, sz: pn.size[0] * 0.55 + 0.5 + py * 0.05, k: S.glow * Math.min(1.6, area / 7) * (up ? 0.1 : 0.2), c: [1.0, 0.66, 0.24] });
    }
    for (const s of spots) if (s.kind === "lamp" && s.lit) warm.push({ x: s.x * 0.97, z: s.z, sx: 2.4, sz: 2.4, k: S.glow * 0.22, c: [1.0, 0.72, 0.32] });
  }
  const props = spots.filter((s) => s.kind !== "lamp"), lamps = spots.filter((s) => s.kind === "lamp");
  /** the track at (x, z): its wandering centre and half-width, how far inside it, the wheel ruts, the worn edge strips */
  const trackAt = (x: number, z: number) => {
    const cx = 0.45 * Math.sin(z / 27 + 1.3) + 0.2 * Math.sin(z / 9.1), dx = Math.abs(x - cx), tw = S.track * (0.9 + 0.2 * vnoise(z / 7, 3, sd + 2));
    const inT = 1 - smooth(tw - 0.5, tw + 0.6, dx);
    const rut = Math.max(Math.exp(-(((x - cx - 1.03) / 0.24) ** 2)), Math.exp(-(((x - cx + 1.03) / 0.24) ** 2))) * inT;
    // patches a couple of setts across and a few long, in a band along each edge
    const band = 1 - smooth(0.8, 1.5, Math.abs(dx - tw + 0.35));
    return { cx, tw, inT, rut, wear: band * smooth(0.62, 0.72, fbm(x / 2.2 + 11, z / 5.5, sd + 3)) };
  };
  const ground = (x: number, z: number, o: { y: number; c: [number, number, number]; g: [number, number, number] }) => {
    const ax = Math.abs(x), side = x < 0 ? -1 : 1;
    let y = G + 0.035 * (fbm(x / 2.6, z / 2.6, sd) - 0.5) * 2 + 0.012 * (vnoise(x / 0.6, z / 0.6, sd + 1) - 0.5) * 2, c = 1;
    // the trodden track: packed, a little lower and greyer, with wheel ruts; slushy grey strips along its edges where
    // the cobbles show through (the setts themselves are laid in below)
    if (S.track > 0) {
      const t = trackAt(x, z), wk = smooth(0, 0.7, t.wear);
      y -= 0.055 * t.inT + 0.1 * t.rut + 0.03 * wk;
      c *= (1 - 0.17 * t.inT) * (1 - 0.08 * t.rut) * (1 - 0.26 * wk);
    }
    // a bank along the kerb (shovelled off the pavement), broken at the doors and short of the furniture
    const f = frontAt(side, z);
    let bank = S.banks * (0.4 + 0.85 * fbm(z / 3.3, side * 5, sd + 5)) * Math.exp(-(((ax - 8.95) / 0.62) ** 2));
    const doors = fronts.filter((q) => q.sx === side && Math.abs(q.door - z) < 3);
    for (const q of doors) bank *= 0.25 + 0.75 * smooth(1.0, 2.3, Math.abs(z - q.door));
    for (const s of props) { const d = Math.hypot(s.x - x, s.z - z); if (d < 2.2) bank *= 0.3 + 0.7 * smooth(0.9, 2.0, d); }
    // drifts against the walls, and against the ends of the steps (the approach to each door stays low)
    let drift = 0;
    if (f) {
      const dist = f.x - ax, D = S.drifts * (0.45 + 0.75 * fbm(z / 4.4, side * 7 + 1, sd + 6)), w = 1.0 + 0.9 * fbm(z / 6.1 + 9, side, sd + 7);
      const wall = D * (1 - Math.min(1, Math.max(0, dist / w))) ** 2;
      const dd = Math.abs(z - f.door), dS = f.x - 1.15 - ax;
      const atStep = S.drifts * 0.42 * (1 - Math.min(1, Math.max(0, dS / 0.9))) ** 2 * smooth(0.8, 2.0, dd);
      const kd = smooth(2.15, 2.7, dd);
      drift = wall * kd + atStep * (1 - kd);
    } else if (ax > (side < 0 ? h.x : h.rightX ?? h.x) - 0.5) drift = 0.12 + 0.2 * fbm(x / 2, z / 2, sd + 8); // alleys: deeper, unswept
    y += Math.max(bank, drift) + 0.3 * Math.min(bank, drift);
    for (const s of lamps) { const d = Math.hypot(s.x - x, s.z - z); if (d < 1.3) y += 0.22 * (1 - d / 1.3) ** 2; }
    for (const s of props) { const d = Math.hypot(s.x - x, s.z - z); if (d < 1.6) y += 0.12 * (1 - d / 1.6) ** 2; }
    // meet the flat snow beyond, at the sides and the ends
    const edge = Math.max(smooth(XW - 1.6, XW, ax), smooth(zA - 3, zA, z), smooth(zB + 3, zB, z));
    y = y + (G - 0.02 - y) * edge;
    o.y = y; o.c = [c * 0.99, c * 0.995, c];
    for (const L2 of warm) {
      const u = (x - L2.x) / L2.sx, v = (z - L2.z) / L2.sz;
      if (u * u + v * v > 9) continue;
      const k = L2.k * Math.exp(-(u * u + v * v));
      o.g[0] += L2.c[0] * k; o.g[1] += L2.c[1] * k; o.g[2] += L2.c[2] * k;
    }
  };
  const xs = columns([[-XW, 0.6], [-10.6, 0.25], [10.6, 0.6], [XW, 0]]), zs = span(zB, zA, 0.35);
  const gm = heightField(xs, zs, ground);
  gm.name = "ground snow";
  scene.add(gm);
  // wet, dark setts showing through the packed snow in patches along the track's edges, flush with it, snow in the joints
  if (S.track > 0 && S.cobbles) {
    const k = new Kit(), sr = rng(sd + 51), tmp = { y: 0, c: [0, 0, 0] as [number, number, number], g: [0, 0, 0] as [number, number, number] };
    const wetM = wetSetts ??= ["#7a756e", "#6c6761", "#837d74"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.34, metalness: 0 }));
    const geos = settGeos ??= [[0.5, 0.7], [0.56, 0.78], [0.48, 0.84]].map(([w, d]) => new RoundedBoxGeometry(w, 0.2, d, 1, 0.07));
    let any = false;
    for (const side of [-1, 1]) for (let z = zB + 4, n = 0; z < zA - 4; z += 0.82, n++) {
      const t0 = trackAt(0, z), xe = t0.cx + side * (t0.tw - 0.4);
      for (let j = -2; j <= 2; j++) {
        const x = xe + j * 0.6 + (n % 2) * 0.3, t = trackAt(x, z);
        if (t.wear < 0.35 || sr() < 0.1) continue;
        ground(x, z, tmp);
        // the most worn show fully; at the patch's edges they sink under the snow
        const sink = 0.07 * (1 - smooth(0.35, 0.65, t.wear)) + 0.02 * sr();
        k.add(geos[Math.floor(sr() * 3)], wetM[Math.floor(sr() * 3)], { pos: [x, tmp.y - 0.095 - sink, z + (sr() - 0.5) * 0.08], rot: [(sr() - 0.5) * 4, (sr() - 0.5) * 6, (sr() - 0.5) * 4] });
        any = true;
      }
    }
    if (any) { const o = k.build("setts"); o.traverse((m) => { m.castShadow = false; m.receiveShadow = true; }); scene.add(o); }
  }
  // flat snow everywhere else (under the houses, the yards, the fields round the town)
  const flat = snowMat(), Y = G - 0.02, FAR = 900;
  for (const [x0, x1, z0, z1] of [[-FAR, -XW, -FAR, FAR], [XW, FAR, -FAR, FAR], [-XW, XW, zA, FAR], [-XW, XW, -FAR, zB]] as [number, number, number, number][]) {
    const pg = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    pg.rotateX(-Math.PI / 2);
    const uv = pg.getAttribute("uv"), pp = pg.getAttribute("position");
    for (let i = 0; i < pp.count; i++) uv.setXY(i, (pp.getX(i) + (x0 + x1) / 2) / 12, (pp.getZ(i) + (z0 + z1) / 2) / 12);
    const m = new THREE.Mesh(pg, flat);
    m.position.set((x0 + x1) / 2, Y, (z0 + z1) / 2);
    m.receiveShadow = true;
    scene.add(m);
  }
  if (S.depth !== null) scene.add(buriedFill(S, L, back, sd));
};

/** the street after the avalanche: snow filled to about the chimney tops (level), ending in a rounded toe near the hill,
 *  rising towards the mountain; lumpy and wind-smoothed, swelling over buried roofs and banking up round those that
 *  poke out, with roofs, chimneys and (near the toe) lamp-post tops showing */
const buriedFill = (S: SnowSpec, L: Layout | null, back: BackHouse[], sd: number) => {
  const level = S.depth ?? BURIED_LEVEL, G = S.ground, zEnd = L?.zEnd ?? -150;
  const xs = columns([[-130, 3], [-34, 0.5], [34, 3], [130, 0]]), zs = span(zEnd - 55, S.toe + 10, 0.6);
  const nx = xs.length, nz = zs.length, O = new Float32Array(nx * nz);
  // the tops of the buried houses: roofs and chimneys, rasterised on the grid
  type House = { sx: number; x: number; z0: number; z1: number; H: number; R: number; D: number; front: string; chim: [number, number, number, number, number][] };
  const houses: House[] = [...(L?.fronts ?? []), ...back];
  const ix = (x: number) => { let lo = 0, hi = nx - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; } return lo; };
  const iz = (z: number) => Math.max(0, Math.min(nz - 1, Math.floor((z - zs[0]) / (zs[1] - zs[0]))));
  const raster = (xa: number, xb: number, za: number, zb: number, top: (x: number, z: number) => number) => {
    for (let j = iz(Math.min(za, zb)); j <= Math.min(nz - 1, iz(Math.max(za, zb)) + 1); j++) for (let i = ix(Math.min(xa, xb)); i <= Math.min(nx - 1, ix(Math.max(xa, xb)) + 1); i++) {
      const x = xs[i], z = zs[j];
      if (x < Math.min(xa, xb) || x > Math.max(xa, xb) || z < Math.min(za, zb) || z > Math.max(za, zb)) continue;
      O[j * nx + i] = Math.max(O[j * nx + i], top(x, z));
    }
  };
  for (const q of houses) {
    const W = q.z0 - q.z1, zc = (q.z0 + q.z1) / 2, tan = q.front === "eaves" ? q.R / (q.D / 2) : q.R / (W / 2);
    raster(q.sx * (q.x - 0.9), q.sx * (q.x + q.D + 0.9), q.z1 - 0.4, q.z0 + 0.4, (x, z) => {
      const b = Math.abs(x) - q.x;
      return q.front === "eaves" ? q.H + q.R - Math.abs(b - q.D / 2) * tan : q.H + q.R - Math.abs(z - zc) * tan;
    });
    for (const [cx, cz, top, a, c] of q.chim) raster(cx - a, cx + a, cz - c, cz + c, () => top);
  }
  // snow banks up round what pokes out: a cone of about 45 degrees from every top (two-pass chamfer dilation)
  const E = Float32Array.from(O), slope = 1.25;
  const relax = (j: number, i: number, jj: number, ii: number) => {
    if (jj < 0 || jj >= nz || ii < 0 || ii >= nx) return;
    const d = Math.hypot(xs[i] - xs[ii], zs[j] - zs[jj]), v = E[jj * nx + ii] - slope * d;
    if (v > E[j * nx + i]) E[j * nx + i] = v;
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { relax(j, i, j, i - 1); relax(j, i, j - 1, i - 1); relax(j, i, j - 1, i); relax(j, i, j - 1, i + 1); }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { relax(j, i, j, i + 1); relax(j, i, j + 1, i + 1); relax(j, i, j + 1, i); relax(j, i, j + 1, i - 1); }
  const smax = (a: number, b: number, k: number) => { const hh = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + hh * hh * k * 0.25; };
  const F = 6; // height of the toe's front
  const toeZ = (x: number) => S.toe + 3.2 * Math.sin(x / 8.5 + 1) + 2.0 * (vnoise(x / 5, 7, sd + 20) - 0.5) * 2 - 0.0035 * x * x;
  /** the fill's surface at (x, z); e = the bank round what pokes out (grid value, or -Infinity) */
  const surf = (x: number, z: number, e: number) => {
    const ax = Math.abs(x), d = toeZ(x) - z;
    if (d < -1.5) return { y: G - 0.05, med: 0 };
    // a steep front (lobed, with a bulging nose), then the body up to the full depth behind it
    const front = F * smooth(-1.0, 4.5, d) + 0.6 * Math.exp(-(((d - 4.2) / 1.6) ** 2)), body = (level - G - F) * Math.pow(smooth(2, S.ramp, d), 0.85);
    const rise = 0.3 * level * smooth(zEnd + 5, zEnd - 45, z);
    const lumpK = smooth(-0.5, 6, d);
    const big = (fbm(x / 24, z / 24, sd + 21) - 0.5) * 2, med = (fbm(x / 7.5, z / 7.5, sd + 22) - 0.5) * 2, small = (vnoise(x / 2, z / 2, sd + 23) - 0.5) * 2;
    // the front is chunkier (debris), the body behind it wind-smoothed with faint ripples
    const rough = 1 - smooth(4, 14, d), chunk = (vnoise(x / 1.3, z / 1.3, sd + 26) - 0.5) * 2;
    const ripple = 0.05 * Math.sin((x * 0.35 + z * 0.94) * 4.6 + 3 * fbm(x / 5, z / 5, sd + 24)) * smooth(0.45, 0.7, fbm(x / 9, z / 9, sd + 25)) * (1 - rough);
    const crown = 0.9 * Math.exp(-((x / 13) ** 2)) * smooth(4, 40, d);
    const lateral = 1 - smooth(60, 118, ax);
    const b = G - 0.02 + Math.max(0, front + body + rise + crown + (1.3 * big + (0.55 + 0.5 * rough) * med + (0.14 + 0.3 * rough) * small + 0.25 * rough * chunk + ripple / 0.6) * lumpK) * lateral;
    // banks round the roofs and chimneys that poke out: never more than a few studs above the fill, none at the toe
    const bank = Math.min(e - 3.0, b + 3.0 * smooth(-1, 6, d)) * lateral;
    return { y: smax(b, bank, 1.8), med };
  };
  let row = 0, col = 0;
  const fill = (x: number, z: number, o: { y: number; c: [number, number, number]; g: [number, number, number] }) => {
    const q = surf(x, z, E[row * nx + col]);
    o.y = q.y;
    const cv = 0.965 + 0.035 * (q.med * 0.5 + 0.5);
    o.c = [cv * 0.985, cv * 0.993, cv];
    if (++col === nx) { col = 0; row++; }
  };
  const m = heightField(xs, zs, fill);
  m.name = "buried street";
  // broken, angular blocks of compacted snow strewn along the toe and down its front (avalanche debris), tilted and half
  // sunk, clear of the houses: the same blocks the "avalanche" effect leaves at its toe (models/debris.ts)
  const k = new Kit(), sm = snowMat(), blockGeos = blockVariants();
  const inHouse = (x: number, z: number) => houses.some((q) => { const a = q.sx * (q.x - 0.7), c = q.sx * (q.x + q.D + 0.7); return x > Math.min(a, c) && x < Math.max(a, c) && z > q.z1 - 0.7 && z < q.z0 + 0.7; });
  for (const b of toeDebris(toeZ, sd + 31)) {
    if (Math.abs(b.x) > 70 || inHouse(b.x, b.z)) continue;
    const gx = Math.max(0, Math.min(nx - 1, ix(b.x))), gz = iz(b.z), y = Math.max(G, surf(b.x, b.z, E[gz * nx + gx]).y);
    k.add(blockGeos[b.v], sm, { pos: [b.x, y + b.h * (0.5 - b.sink), b.z], rot: [b.tx, b.yaw, b.tz], scale: [b.w, b.h, b.d] });
  }
  const grp = new THREE.Group(); grp.name = "buried street";
  grp.add(m, k.build("avalanche debris"));
  return grp;
};
