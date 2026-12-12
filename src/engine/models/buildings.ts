// Townhouses and street furniture for the town street (sets/townStreet.ts) and the town below the bell tower.
//
// TOWNHOUSE — axes and origin. The street facade faces +X: its main wall face is the plane x = 0 and the house runs back
// to x = -depth. z runs across the facade, from -width/2 to +width/2; y is up. The origin is the foot of the facade at
// the middle of its width (y = 0 is the street at the foot of the wall). What stands proud of the facade (plinth, sills,
// door steps, shutters, a jettied upper storey, eaves and gutter, the hanging sign) reaches at most about 1.6 into +x.
// A left-hand house of a street running along -Z stands at (-X, 0, z) unrotated; a right-hand one at (+X, 0, z) turned 180°.
//
// Construction: a stone plinth, the front wall as real slabs with the openings cut through (so windows and the door are
// recessed), quoins, a string course between the storeys, casement windows (frame, sashes, glazing bars, glass), sills,
// lintels or surrounds by wall style, shutters and flower boxes on some, a panelled door with frame, steps and brass
// handle, a wall lantern by some doors, eaves with cornice or rafter tails, fascia and gutter, a downpipe, a tiled roof
// (own UVs so the tile rows run along the eaves on every roof), ridge tiles, barge boards, chimneys with caps and pots,
// dormers on some, a hanging shop sign on a few. Wall styles: rendered plaster, rubble stone, brick, and timber-framed
// upper storey (jettied) over a stone or plaster ground floor. Roofs: eaves to the street, gable to the street, or a
// stepped (crow-stepped) stone gable.
//
// lod "far" is the same house in under ~2,000 triangles (same palette and materials, same window openings and glass
// positions), for houses seen from far away.
//
// SNOW (param `snow`, deep winter): a thick blanket on every roof (dormers too) that follows the pitch, rounds over the
// ridge, overhangs the eaves with a drooping lip and rounds off past the verges, thinner on steeper roofs; caps on the
// chimneys and pots, crow steps, sills, lintels and hoods, the door canopy and steps, string course and plinth, shutters,
// window boxes, the shop front, lanterns and signs; icicles along the gutters of some houses. Street furniture takes
// `snow: true` too. Every snowy surface uses mats.snow() so all snow matches.
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash01, rng } from "../core/rng";
import { Kit, frameShape, matrixOf, roundRect, type V3, type Xf } from "./kit";
import { brick, cloth, glass, leaf, metal, paint, plaster, roofTiles, snow, stone, wood } from "./mats";
import { models, type Built } from "./registry";

// ---------------------------------------------------------------- palettes and materials
export type HousePalette = {
  /** render / plaster colour (plaster walls, timber infill) */ wall: string;
  /** dressed stone: plinth, quoins, surrounds, sills */ stone: string; stoneDark: string;
  /** rubble walls */ rubble: string; rubbleDark: string;
  brick: string; timber: string;
  /** painted joinery: window frames and sashes, fascia */ trim: string;
  door: string; shutter: string;
  roof: string; roofDark: string; slate?: boolean;
};
// stone, rubble, brick and timber colours come from a few shared families, so a street of 60 houses makes few textures
const HONEY = { stone: "#cbb58e", stoneDark: "#8c7656" }, PALE = { stone: "#cfcac0", stoneDark: "#8e8880" }, BLUE = { stone: "#a4a8b4", stoneDark: "#666a78" };
const RUB_WARM = { rubble: "#cdbda2", rubbleDark: "#928270" }, RUB_GREY = { rubble: "#c2c4ca", rubbleDark: "#868894" };
const TERRA = { roof: "#a4503c", roofDark: "#6a2e22" }, BROWN = { roof: "#7e4a3a", roofDark: "#4e2a20" }, SLATE = { roof: "#5c6472", roofDark: "#353b48", slate: true };
export const HOUSE_PALETTES: HousePalette[] = [
  { wall: "#e8dcc0", ...HONEY, ...RUB_WARM, brick: "#9a5642", timber: "#4a3324", trim: "#f0ebe0", door: "#2e5a46", shutter: "#3e6c54", ...TERRA },
  { wall: "#dcb874", ...PALE, ...RUB_WARM, brick: "#9a5642", timber: "#3c2a1e", trim: "#f2ede2", door: "#7a2e2a", shutter: "#4c6882", ...BROWN },
  { wall: "#d8aca2", ...PALE, ...RUB_GREY, brick: "#8a4a40", timber: "#3c2a1e", trim: "#f4f0ea", door: "#2c3a5e", shutter: "#5a7088", ...SLATE },
  { wall: "#b2bcc6", ...BLUE, ...RUB_GREY, brick: "#8a4a40", timber: "#4a3324", trim: "#f0ece4", door: "#8a3a2e", shutter: "#a8473a", ...TERRA },
  { wall: "#eeeae0", ...HONEY, ...RUB_WARM, brick: "#9a5642", timber: "#3c2a1e", trim: "#ece6d8", door: "#4a2e22", shutter: "#5a3e2c", ...BROWN },
  { wall: "#b8c4a4", ...PALE, ...RUB_GREY, brick: "#8a4a40", timber: "#4a3324", trim: "#f2eee6", door: "#24242a", shutter: "#4a5e44", ...SLATE },
  { wall: "#e6cfa6", ...BLUE, ...RUB_GREY, brick: "#9a5642", timber: "#3c2a1e", trim: "#f0ebe0", door: "#3a4a6a", shutter: "#6a7e9a", ...TERRA },
];

const own = new Map<string, THREE.Material>();
const cached = <M extends THREE.Material>(key: string, make: () => M): M => (own.get(key) as M) ?? (own.set(key, make()).get(key) as M);
/** roof tiles with the part's own UVs (rows along the eaves on any roof): roofTiles without the kit's world projection */
const tilesOwnUv = (pal: HousePalette) => cached(`tiles ${pal.roof} ${pal.slate}`, () => {
  const m = roofTiles(pal.roof, { dark: pal.roofDark, slate: pal.slate, seed: 9 }).clone();
  m.userData = {};
  return m;
});
/** a quiet dark glass: unlit windows read as dark panes that catch a little light */
const darkGlass = () => paint("#1a2130", 0.14, 0.25);

type HouseMats = ReturnType<typeof houseMats>;
const houseMats = (pal: HousePalette) => ({
  plaster: plaster(pal.wall, { scale: 10, seed: 3 }),
  infill: plaster(pal.wall, { scale: 10, seed: 3 }),
  // dressed stone is smooth and even (the blocks are modelled): a fine-grained surface in the stone's colour
  dressed: plaster(pal.stone, { dark: new THREE.Color(pal.stone).lerp(new THREE.Color(pal.stoneDark), 0.3).getStyle(), scale: 5, seed: 8, rough: 0.85 }),
  plinth: stone(pal.stoneDark === BLUE.stoneDark ? "#8a8e9a" : "#9a9080", pal.stoneDark === BLUE.stoneDark ? "#555966" : "#5e564c",
    { courses: { rows: 6, width: [1.6, 3.2], rowVar: 0.15, joint: 0.12, round: 0.15, wobble: 0.05 }, scale: 7, seed: 31, strength: 2.5 }),
  // rubble laid in courses with pale lime mortar
  rubble: stone(pal.rubble, pal.rubbleDark, { courses: { rows: 14, width: [1.2, 3.2], rowVar: 0.4, joint: 0.16, round: 0.35, wobble: 0.2 }, scale: 9, seed: 11,
    mortar: new THREE.Color(pal.rubble).lerp(new THREE.Color("#d8d2c4"), 0.5).multiplyScalar(0.85).getStyle(), strength: 1.8 }),
  brick: brick(pal.brick, { scale: 4 }),
  timber: wood(pal.timber, { scale: 4, rough: 0.85 }),
  oak: wood("#5a4030", { scale: 3, rough: 0.8 }),
  trim: paint(pal.trim, 0.6),
  door: paint(pal.door, 0.55),
  shutter: paint(pal.shutter, 0.65),
  tiles: tilesOwnUv(pal),
  ridge: paint(new THREE.Color(pal.roofDark).lerp(new THREE.Color(pal.roof), 0.4).getStyle(), 0.8),
  glass: darkGlass(),
  // see-through glass with a dark room and curtains behind it (near houses)
  pane: glass("#5a6a88", 0.32),
  room: paint("#141018", 0.95),
  curtain: cloth(pick(rng(pal.wall.length + pal.door.charCodeAt(2)), ["#e8dcc8", "#c8b89a", "#8a3a34", "#4a5a3e", "#d8d0c0", "#6a4a6a"]), { scale: 1.2 }),
  iron: metal("#26262a", 0.55, 0.6),
  brass: metal("#b08a3c", 0.32, 0.85),
  lead: paint("#4a4e56", 0.6, 0.2),
  pot: paint("#a85a3a", 0.85),
  soffit: paint(new THREE.Color(pal.trim).multiplyScalar(0.8).getStyle(), 0.8),
  dark: paint("#121216", 0.9),
});

// ---------------------------------------------------------------- geometry helpers
const D2R = Math.PI / 180;
/** a box whose front and back rims are chamfered by c (cheap: ~28 triangles), centred */
const chamferGeo = (w: number, h: number, d: number, c: number) => {
  const cc = Math.min(c, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3), a = w / 2 - cc, b = h / 2 - cc, s = new THREE.Shape();
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.lineTo(-a, -b);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * cc, bevelEnabled: true, bevelThickness: cc, bevelSize: cc, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * cc) / 2);
  return g;
};
/** chamfered box; size is [x, y, z] in the part's frame; the chamfered rims face ±z unless `faceX` turns them to ±x */
const cbox = (k: Kit, size: V3, mat: THREE.Material, x: Xf, c = 0.06, faceX = false) => {
  if (!faceX) return k.add(chamferGeo(size[0], size[1], size[2], c), mat, x);
  const m = matrixOf(x).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  return k.add(chamferGeo(size[2], size[1], size[0], c), mat, m);
};
/** turns an outline drawn in XY (x along the facade) and extruded along +Z into a slab facing +X: outline x -> model z */
const FRONT: V3 = [0, -90, 0];
/** a slab from an outline (x = model z, y = model y) whose front face is at x = x0, `depth` deep */
const slab = (k: Kit, shape: THREE.Shape | THREE.Shape[], depth: number, mat: THREE.Material, x0: number, y = 0, z = 0) =>
  k.extrude(shape, depth, mat, { pos: [x0, y, z], rot: FRONT }, 0, 6);
const rectPath = (cz: number, y0: number, w: number, h: number) => {
  const p = new THREE.Path();
  p.moveTo(cz - w / 2, y0); p.lineTo(cz + w / 2, y0); p.lineTo(cz + w / 2, y0 + h); p.lineTo(cz - w / 2, y0 + h); p.lineTo(cz - w / 2, y0);
  return p;
};
const archPath = (cz: number, y0: number, w: number, h: number) => {
  const p = new THREE.Path(), r = w / 2;
  p.moveTo(cz - r, y0); p.lineTo(cz + r, y0); p.lineTo(cz + r, y0 + h - r); p.absarc(cz, y0 + h - r, r, 0, Math.PI, false); p.lineTo(cz - r, y0);
  return p;
};
const poly = (pts: [number, number][]) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); return s; };
/** a surround open at the bottom (jambs and head, t wide) round an opening w x h whose bottom is y = 0 */
const uFrame = (w: number, h: number, t: number) => poly([[-w / 2 - t, 0], [-w / 2, 0], [-w / 2, h], [w / 2, h], [w / 2, 0], [w / 2 + t, 0], [w / 2 + t, h + t], [-w / 2 - t, h + t]]);
/** the same round a round-headed opening (h to the crown) */
const uArch = (w: number, h: number, t: number) => {
  const s = new THREE.Shape(), r = w / 2, sp = h - r;
  s.moveTo(-r - t, 0); s.lineTo(-r, 0); s.lineTo(-r, sp); s.absarc(0, sp, r, Math.PI, 0, true); s.lineTo(r, 0); s.lineTo(r + t, 0); s.lineTo(r + t, sp);
  s.absarc(0, sp, r + t, 0, Math.PI, false); s.lineTo(-r - t, 0);
  return s;
};
/** a moulding: profile in (x out from the wall, y up), run along +z for `len` from z0 */
const moulding = (k: Kit, prof: [number, number][], len: number, mat: THREE.Material, pos: V3) => k.extrude(poly(prof), len, mat, { pos }, 0, 1);
// ---------------------------------------------------------------- snow helpers (shared with sets/townStreet.ts)
/** smooth 2D value noise, 0..1 */
export const vnoise = (x: number, z: number, seed: number) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const h = (a: number, b: number) => hash01((Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0, seed);
  return (h(ix, iz) * (1 - sx) + h(ix + 1, iz) * sx) * (1 - sz) + (h(ix, iz + 1) * (1 - sx) + h(ix + 1, iz + 1) * sx) * sz;
};
/** a few octaves of vnoise, 0..1 */
export const fbm = (x: number, z: number, seed: number, oct = 3) => {
  let a = 1, s = 0, t = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, z, seed + i * 31); t += a; x = x * 2.03 + 17.1; z = z * 2.03 + 5.3; a *= 0.5; }
  return s / t;
};
export const SNOW = () => snow();
const moundCache = new Map<string, THREE.BufferGeometry>();
/** a soft mound of snow on a flat top: footprint w (along x) by d (along z), h tall, its base at y = 0. The footprint is
 *  a rounded rectangle (an oval when round), the top edge rolls over like a bolster, and a shallow lens underneath closes
 *  it, so an edge that overhangs its support looks solid from below. Gently lumpy (seeded). */
export const snowMound = (w: number, d: number, h: number, o: { round?: boolean; seed?: number; seg?: number; lumpy?: number } = {}) => {
  const q = (v: number) => Math.round(v * 50) / 50, seg = o.seg ?? 16, sd = Math.abs(Math.round(o.seed ?? 0)) % 12, lump = o.lumpy ?? 0.22;
  const key = [q(w), q(d), q(h), o.round ? 1 : 0, sd, seg, lump].join(" ");
  const hit = moundCache.get(key);
  if (hit) return hit;
  const base = new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg / 2)));
  base.deleteAttribute("uv"); base.deleteAttribute("normal");
  const g = mergeVertices(base), p = g.getAttribute("position") as THREE.BufferAttribute;
  const e2 = o.round ? 1 : 0.22, ud = Math.min(0.05, h * 0.3), sp = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ph = Math.atan2(z, x), rr = Math.pow(Math.min(1, Math.hypot(x, z)), 0.5);
    const X = (w / 2) * rr * sp(Math.cos(ph), e2), Z = (d / 2) * rr * sp(Math.sin(ph), e2);
    let Y = y >= 0 ? h * Math.pow(y, 0.42) : -ud * Math.pow(-y, 0.5);
    if (y > 0) Y *= 1 + lump * (vnoise(X * 1.7 + sd * 7.3, Z * 1.7 - sd * 3.1, 977) - 0.5) * 2 * Math.min(1, y * 3);
    p.setXYZ(i, X, Y, Z);
  }
  g.computeVertexNormals();
  moundCache.set(key, g);
  return g;
};
/** add a mound of snow on a flat top whose surface is at (x, y, z) in the kit's frame */
const capOn = (k: Kit | ReturnType<typeof under>, w: number, d: number, h: number, pos: V3, o: { round?: boolean; seed?: number; seg?: number; rotY?: number; lumpy?: number } = {}) =>
  k.add(snowMound(w, d, h, o), SNOW(), { pos, rot: [0, o.rotY ?? 0, 0] });
/** icicles: clear blue-white ice, a little glossy, faintly lit from inside so they read at night */
const ICE = () => cached("icicle", () => new THREE.MeshStandardMaterial({ color: "#d6eaff", roughness: 0.16, metalness: 0.05, emissive: new THREE.Color("#2c4466"), emissiveIntensity: 0.7 }));
const icicleCache = new Map<number, THREE.BufferGeometry>();
/** one icicle hanging from y = 0: radius r at the top, length L, a few rings of drips down it */
const icicleGeo = (r: number, L: number, v: number) => {
  const key = Math.round(r * 100) * 1000 + Math.round(L * 20) * 10 + (v % 10);
  let g = icicleCache.get(key);
  if (!g) {
    const prof: [number, number][] = [[0, -L], [r * 0.12, -L * 0.9], [r * 0.3, -L * 0.72], [r * (0.42 + 0.08 * (v % 3)), -L * 0.55], [r * 0.6, -L * 0.36], [r * (0.78 + 0.06 * (v % 2)), -L * 0.18], [r, -0.05], [r * 0.8, 0.02], [0, 0.02]];
    g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 6);
    icicleCache.set(key, g);
  }
  return g;
};
const CORNICE: [number, number][] = [[-0.05, 0], [0.08, 0], [0.08, 0.1], [0.2, 0.18], [0.3, 0.3], [0.36, 0.42], [0.5, 0.48], [0.5, 0.62], [-0.05, 0.62]];
const STRING: [number, number][] = [[-0.05, 0], [0.06, 0], [0.14, 0.08], [0.2, 0.2], [0.2, 0.32], [0.12, 0.36], [-0.05, 0.36]];
const HOOD: [number, number][] = [[-0.05, 0], [0.18, 0], [0.18, 0.1], [0.32, 0.22], [0.36, 0.36], [-0.05, 0.36]];

// ---------------------------------------------------------------- params and layout
export type TownhouseParams = {
  /** facade width along the street (default 18 to 24) */ width?: number;
  /** depth back from the facade (default 18) */ depth?: number;
  /** wall height to the eaves (default 11 to 16) */ height?: number;
  /** roof height above the eaves (default 6 to 8.5) */ roof?: number;
  style?: "plaster" | "stone" | "brick" | "timber";
  /** "eaves": ridge along the street; "gable": gable end to the street; "stepped": crow-stepped stone gable */
  front?: "eaves" | "gable" | "stepped";
  /** a palette index (HOUSE_PALETTES) or a palette (missing keys from the seed's palette) */
  palette?: number | Partial<HousePalette>;
  lod?: "near" | "far";
  /** street level at the foot of the facade (a pavement's height): the door steps start there */
  base?: number;
  /** z of the door's centre; default a bay chosen by the seed */
  doorZ?: number;
  shop?: boolean; sign?: boolean; lantern?: boolean; shutters?: boolean; flowers?: boolean;
  /** number of dormers (eaves-front roofs only) */
  dormers?: number;
  /** chimney count (1 or 2) */
  chimneys?: number;
  /** side walls that show (an alley or a lower neighbour): [the -z side, the +z side]; default both */
  ends?: [boolean, boolean];
  /** deep winter: true, a roof-blanket thickness in studs, or { depth (roof blanket, default 1.1), icicles (0..1: the
   *  chance that this house has icicles along its eaves, default 0.55) } */
  snow?: boolean | number | HouseSnow;
};
export type HouseSnow = { depth?: number; icicles?: number };
const houseSnowOf = (s: TownhouseParams["snow"]): Required<HouseSnow> | null =>
  !s ? null : { depth: 1.1, icicles: 0.55, ...(typeof s === "number" ? { depth: s } : typeof s === "object" ? s : {}) };
type Snow = Required<HouseSnow> | null;
/** a window's glass seen from the street, in the model's space (facing +X): centre just in front of the glass, size */
export type WindowGlass = { pos: V3; size: [number, number] };
export type TownhouseBuilt = Built & { windows: WindowGlass[]; info: { shop: boolean; doorZ: number; style: string; front: string; palette: HousePalette;
  /** chimney stacks in the model's space: [x, z, y of the cap's top, half size x, half size z] */
  chimneys: [number, number, number, number, number][] } };

type Opening = { kind: "win" | "door" | "shop" | "frieze" | "attic" | "dormer"; z: number; y0: number; w: number; h: number; xf: number; arch?: boolean };
type Spec = {
  W: number; D: number; H: number; R: number; style: NonNullable<TownhouseParams["style"]>; front: NonNullable<TownhouseParams["front"]>; pal: HousePalette;
  far: boolean; base: number; G: number; J: number; floorY: number; ends: [boolean, boolean];
  shop: boolean; sign: boolean; lantern: boolean; shutters: boolean; flowers: boolean; dormerZ: number[]; chimneys: number; arched: boolean; keystones: boolean; hoods: boolean;
  open: Opening[];
};

const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length) % xs.length];

/** decide the house from params and seed. Everything that changes where glass sits is decided here, so both levels of
 *  detail put their windows in the same places. */
const resolve = (p: TownhouseParams, seed: number): Spec => {
  const r = rng(seed * 7919 + 17);
  const W = p.width ?? 18 + r() * 6, D = p.depth ?? 18, H = p.height ?? 11 + r() * 5, R = p.roof ?? 6 + r() * 2.5;
  const style = p.style ?? pick(r, ["plaster", "plaster", "plaster", "stone", "stone", "timber", "timber", "brick"] as const);
  let front = p.front ?? (r() < 0.3 ? "gable" : "eaves");
  if (p.front === undefined && front === "gable" && (style === "stone" || style === "brick") && r() < 0.5) front = "stepped";
  const palBase = HOUSE_PALETTES[(typeof p.palette === "number" ? p.palette : Math.floor(r() * HOUSE_PALETTES.length)) % HOUSE_PALETTES.length];
  const pal = typeof p.palette === "object" ? { ...palBase, ...p.palette } : palBase;
  const base = p.base ?? 0, floorY = base + 0.55;
  const G = H >= 14 ? Math.min(8.8, 8.2 + (H - 14) * 0.25) : 8.0, U = H - G;
  const J = style === "timber" ? 0.6 : 0; // a timber upper storey jetties out over the ground floor
  const shut = p.shutters ?? ((style === "plaster" || style === "stone") && r() < 0.5);
  // shuttered windows need room for the open leaves: fewer, wider bays
  const n = shut ? (W >= 21 ? 3 : 2) : W >= 21 ? 4 : 3, margin = 1.8, bay = (W - 2 * margin) / n;
  const bays = Array.from({ length: n }, (_, i) => -W / 2 + margin + bay * (i + 0.5));
  const shop = p.shop ?? r() < 0.22;
  // the door: a given z, or an end bay (shops always), or the middle bay of three
  let doorZ = p.doorZ !== undefined ? Math.max(-W / 2 + 2.6, Math.min(W / 2 - 2.6, p.doorZ)) : NaN;
  if (Number.isNaN(doorZ)) doorZ = shop || n === 4 || r() < 0.55 ? bays[r() < 0.5 ? 0 : n - 1] : bays[1];
  const arched = (style === "stone" || style === "plaster") && r() < 0.4;
  const open: Opening[] = [];
  const dw = arched ? 3.2 : 3.0, dh = arched ? 7.0 : 6.3;
  open.push({ kind: "door", z: doorZ, y0: floorY, w: dw, h: dh, xf: 0, arch: arched });
  const free = bays.filter((z) => Math.abs(z - doorZ) > dw / 2 + 1.4 + 0.9);
  const shopOk = free.length > 0 && !(Math.min(...free) < doorZ && Math.max(...free) > doorZ);
  if (shop && shopOk) {
    // one wide shop window over the free bays next to each other (the door is at an end)
    const z0 = Math.min(...free) - bay / 2 + 0.5, z1 = Math.max(...free) + bay / 2 - 0.5;
    const zz0 = Math.max(z0, -W / 2 + 1.6), zz1 = Math.min(z1, W / 2 - 1.6);
    open.push({ kind: "shop", z: (zz0 + zz1) / 2, y0: base + 1.5, w: zz1 - zz0, h: 5.0, xf: 0 });
  } else for (const z of free) open.push({ kind: "win", z, y0: base + 2.6, w: 2.8, h: 3.9, xf: 0 });
  // upper storey: full windows, or low frieze windows under the eaves of a low house
  if (U >= 5.2) for (const z of bays) open.push({ kind: "win", z, y0: G + 1.0, w: 2.6, h: Math.min(4.0, U - 2.2), xf: J });
  else for (const z of bays) open.push({ kind: "frieze", z, y0: G + 0.55, w: 2.6, h: Math.max(1.3, Math.min(2.4, U - 1.6)), xf: J });
  // the gable: one or two attic windows, and a small loft window above on tall gables
  if (front !== "eaves") {
    const ah = Math.min(3.0, R * 0.4), ay = H + 0.7, half = (W / 2) * (1 - (ay + ah - H) / R);
    if (half >= 4.6) for (const s of [-1, 1]) open.push({ kind: "attic", z: s * 2.1, y0: ay, w: 2.2, h: ah, xf: J });
    else open.push({ kind: "attic", z: 0, y0: ay, w: 2.4, h: ah, xf: J });
    const ly = ay + ah + 0.9, lh = 1.6;
    if ((W / 2) * (1 - (ly + lh - H) / R) >= 1.3) open.push({ kind: "attic", z: 0, y0: ly, w: 1.4, h: lh, xf: J });
  }
  // dormers on the front slope of an eaves-front roof (always on a low house, whose upper rooms are in the roof)
  const nd = front === "eaves" ? p.dormers ?? (U < 5.2 ? (n === 4 ? 2 : r() < 0.5 ? 1 : 2) : r() < 0.4 ? 1 : 0) : 0;
  const dormerZ = nd === 0 ? [] : nd === 1 ? [bays[Math.floor(n / 2)] * (n === 4 ? 0 : 1)] : nd === 2 ? [bays[0] + (n === 4 ? bay * 0.5 : 0), bays[n - 1] - (n === 4 ? bay * 0.5 : 0)] : bays.slice(0, nd);
  const tanT = R / (D / 2);
  for (const z of dormerZ) {
    const xf = -1.5, yr = H + 1.5 * tanT; // dormer front face, roof surface at it
    open.push({ kind: "dormer", z, y0: yr + 0.45, w: 2.0, h: 2.3, xf });
  }
  const ends: [boolean, boolean] = p.ends ?? [true, true];
  return {
    W, D, H, R, style, front, pal, far: p.lod === "far", base, G, J, floorY, ends,
    shop: shop && shopOk, sign: p.sign ?? (shop || r() < 0.12), lantern: p.lantern ?? r() < 0.45, shutters: shut,
    flowers: p.flowers ?? r() < 0.45, dormerZ, chimneys: p.chimneys ?? (r() < 0.6 ? 1 : 2), arched, keystones: r() < 0.5, hoods: r() < 0.4, open,
  };
};

// ---------------------------------------------------------------- the house
/** crow-stepped gable: five steps a side, each tread above the roof line at its inner edge, a pinnacle at the top */
const STEPS = 5, STEP_TOP = 1.3;
const stepRun = (W: number) => (W / 2 - STEP_TOP) / STEPS;
const stepTop = (H: number, R: number, W: number, i: number) => H + R * (1 - (W / 2 - (i + 1) * stepRun(W)) / (W / 2)) + 0.75;
/** glass rectangle of an opening: inside the outer frame, just in front of the glass */
const FW = 0.16; // outer frame member width
const glassOf = (o: Opening): WindowGlass => ({ pos: [o.xf - 0.45 + 0.016, o.y0 + o.h / 2, o.z], size: [o.w - 2 * FW, o.h - 2 * FW] });

/** a curtain hanging in folds: w wide, h tall, centred, facing +x */
const curtainGeo = (w: number, h: number, folds: number) => {
  const n = 12, pos: number[] = [], A = 0.06;
  const pt = (i: number, y: number) => [Math.sin((i / n) * folds * Math.PI * 2) * A, y, -w / 2 + (w * i) / n];
  for (let i = 0; i < n; i++) {
    const a = pt(i, -h / 2), b = pt(i + 1, -h / 2), c = pt(i + 1, h / 2), d = pt(i, h / 2);
    pos.push(...a, ...c, ...b, ...a, ...d, ...c);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
};
/** casement window joinery in an opening of a wall whose face is at x = xf: outer frame, glass, sashes, glazing bars */
const joinery = (k: Kit, M: HouseMats, o: Opening, far: boolean) => {
  const { xf, z, y0, w, h } = o, gx = xf - 0.45, gw = w - 2 * FW, gh = h - 2 * FW, gy = y0 + h / 2;
  if (far) k.box([0.02, gh, gw], M.glass, { pos: [gx, gy, z] });
  else {
    // glass you can see into: a dark room behind, curtains drawn back to the sides (none in a shop window)
    k.box([0.02, gh, gw], M.pane, { pos: [gx, gy, z] });
    k.box([0.02, gh + 1.6, gw + 2.4], M.room, { pos: [xf - 1.1, gy, z] });
    if (o.kind !== "shop") {
      const cwid = gw * (0.24 + 0.08 * hash01(Math.round(z * 10), Math.round(y0 * 10))), drop = gh + 0.1;
      for (const sd of [-1, 1]) k.add(curtainGeo(cwid, drop, 2.5), M.curtain, { pos: [xf - 0.62, gy - 0.05, z + sd * (gw / 2 - cwid / 2 + 0.05)] });
      k.box([0.05, 0.05, gw + 0.2], M.iron, { pos: [xf - 0.58, y0 + h - FW - 0.02, z] });
    }
  }
  const fx = xf - 0.4, fd = 0.3;
  k.box([fd, FW, w], M.trim, { pos: [fx, y0 + FW / 2, z] });
  k.box([fd, FW, w], M.trim, { pos: [fx, y0 + h - FW / 2, z] });
  k.box([fd, gh, FW], M.trim, { pos: [fx, gy, z - w / 2 + FW / 2] });
  k.box([fd, gh, FW], M.trim, { pos: [fx, gy, z + w / 2 - FW / 2] });
  if (far) { if (gw > 1.6) k.box([0.12, gh, 0.14], M.trim, { pos: [xf - 0.43, gy, z] }); return; }
  // sashes: one or two casements (more for a shop window), a transom on tall windows, glazing bars between the panes
  const shop = o.kind === "shop", nc = shop ? Math.max(2, Math.round(gw / 1.3)) : gw > 1.6 ? 2 : 1;
  const sx = xf - 0.43, sd = 0.12, bx = xf - 0.4225, bd = 0.045, cw = gw / nc;
  const transom = shop ? gh * 0.72 : gh > 3.0 ? gh * 0.72 : 0;
  for (let i = 1; i < nc; i++) k.box([sd + 0.02, gh, shop ? 0.16 : 0.12], M.trim, { pos: [sx, gy, z - gw / 2 + i * cw] });
  if (transom) k.box([sd + 0.02, 0.12, gw], M.trim, { pos: [sx, y0 + FW + transom, z] });
  for (let i = 0; i < nc; i++) {
    const cz = z - gw / 2 + (i + 0.5) * cw;
    // sash frame: stiles and rails (the bottom rail is deeper)
    k.box([sd, gh, 0.08], M.trim, { pos: [sx, gy, cz - cw / 2 + 0.04] });
    k.box([sd, gh, 0.08], M.trim, { pos: [sx, gy, cz + cw / 2 - 0.04] });
    k.box([sd, 0.08, cw], M.trim, { pos: [sx, y0 + h - FW - 0.04, cz] });
    k.box([sd, 0.13, cw], M.trim, { pos: [sx, y0 + FW + 0.065, cz] });
    // glazing bars: panes about 0.9 wide and 1.1 tall
    const lowH = transom || gh, cols = Math.max(1, Math.round(cw / 0.95)), rows = Math.max(1, Math.round(lowH / 1.15));
    for (let c = 1; c < cols; c++) k.box([bd, lowH, bd], M.trim, { pos: [bx, y0 + FW + lowH / 2, cz - cw / 2 + (c * cw) / cols] });
    for (let rr = 1; rr < rows; rr++) k.box([bd, bd, cw], M.trim, { pos: [bx, y0 + FW + (rr * lowH) / rows, cz] });
    if (transom) { const th = gh - transom; if (cols > 1 || shop) k.box([bd, th, bd], M.trim, { pos: [bx, y0 + FW + transom + th / 2, cz] }); }
  }
};

/** the stone (or brick, or timber) dressing of a window opening, by wall style */
const windowDressing = (k: Kit, M: HouseMats, s: Spec, o: Opening, upper: boolean, r: () => number, sn: Snow = null) => {
  const { xf, z, y0, w, h } = o, timberUp = s.style === "timber" && upper;
  // sill: a projecting stone with a chamfered nose (timber storeys have a timber sill rail instead)
  if (timberUp) k.box([0.32, 0.22, w + 0.5], M.timber, { pos: [xf + 0.06, y0 - 0.11, z] });
  else cbox(k, [0.62, 0.24, w + 0.7], M.dressed, { pos: [xf + 0.06, y0 - 0.12, z], rot: [0, 0, -4] }, 0.05);
  if (sn) {
    // snow on the sill, banked against the bottom of the window frame; a line on the head of the opening
    capOn(k, 0.78, w + (timberUp ? 0.45 : 0.62), 0.24, [xf + 0.02, y0 - 0.01, z], { seed: z * 3 + y0, seg: 14 });
  }
  if (timberUp) return;
  if (s.style === "plaster" || (s.style === "timber" && !upper)) {
    // a flat stone architrave round the opening, a keystone or a hood moulding on top
    slab(k, uFrame(w, h, 0.42), 0.12, M.dressed, xf + 0.1, y0, z);
    if (s.hoods && !upper) { moulding(k, HOOD, w + 1.4, M.dressed, [xf + 0.08, y0 + h + 0.42, z - (w + 1.4) / 2]); }
    else if (s.keystones) cbox(k, [0.3, 0.9, 0.62], M.dressed, { pos: [xf + 0.1, y0 + h + 0.25, z] }, 0.05, true);
    if (sn) {
      if (s.hoods && !upper) capOn(k, 0.5, w + 1.5, 0.26, [xf + 0.26, y0 + h + 0.77, z], { seed: z + 5, seg: 12 });
      else {
        capOn(k, 0.17, w + 0.86, 0.1, [xf + 0.16, y0 + h + 0.42, z], { seed: z + 6, seg: 10, lumpy: 0.3 });
        if (s.keystones) capOn(k, 0.34, 0.66, 0.12, [xf + 0.1, y0 + h + 0.7, z], { seed: z + 7, seg: 10 });
      }
    }
  } else if (s.style === "stone") {
    // dressed jamb stones, long and short, and a lintel of three stones with a raised keystone
    const n = Math.max(2, Math.round(h / 1.0));
    for (let i = 0; i < n; i++) {
      const hh = h / n, long = (i % 2 === 0) !== (r() < 0.1), lw = long ? 0.95 : 0.6;
      for (const sd of [-1, 1]) cbox(k, [0.12, hh - 0.06, lw], M.dressed, { pos: [xf + 0.04, y0 + hh * (i + 0.5), z + sd * (w / 2 + lw / 2 - 0.02)] }, 0.03, true);
    }
    cbox(k, [0.14, 0.8, w + 1.6], M.dressed, { pos: [xf + 0.05, y0 + h + 0.4, z] }, 0.04, true);
    cbox(k, [0.24, 0.95, 0.6], M.dressed, { pos: [xf + 0.1, y0 + h + 0.42, z] }, 0.05, true);
    if (sn) {
      capOn(k, 0.2, w + 1.6, 0.1, [xf + 0.06, y0 + h + 0.8, z], { seed: z + 8, seg: 10, lumpy: 0.3 });
      capOn(k, 0.3, 0.64, 0.13, [xf + 0.1, y0 + h + 0.895, z], { seed: z + 9, seg: 10 });
    }
  } else if (s.style === "brick") {
    // stone lintel with a keystone, quoined stone jambs at the corners of the opening
    cbox(k, [0.14, 0.7, w + 1.0], M.dressed, { pos: [xf + 0.05, y0 + h + 0.35, z] }, 0.04, true);
    if (s.keystones) cbox(k, [0.22, 0.85, 0.55], M.dressed, { pos: [xf + 0.09, y0 + h + 0.38, z] }, 0.05, true);
    if (sn) {
      capOn(k, 0.2, w + 1.0, 0.1, [xf + 0.06, y0 + h + 0.7, z], { seed: z + 8, seg: 10, lumpy: 0.3 });
      if (s.keystones) capOn(k, 0.28, 0.6, 0.12, [xf + 0.09, y0 + h + 0.805, z], { seed: z + 9, seg: 10 });
    }
  }
};

/** a pair of board shutters folded back against the wall either side of a window */
const shutters = (k: Kit, M: HouseMats, o: Opening, sn: Snow = null) => {
  const { xf, z, y0, w, h } = o, sw = w / 2 + 0.05;
  for (const sd of [-1, 1]) {
    const cz = z + sd * (w / 2 + 0.45 + sw / 2), x = xf + 0.18;
    k.box([0.09, h, sw], M.shutter, { pos: [x, y0 + h / 2, cz] });
    if (sn) capOn(k, 0.15, sw + 0.03, 0.08, [x + 0.01, y0 + h, cz], { seed: cz + y0, seg: 8, lumpy: 0.35 });
    // louvred upper part and a fielded panel below, on the outer face
    const lh = h * 0.6, n = Math.max(4, Math.round(lh / 0.32));
    for (let i = 0; i < n; i++) k.box([0.05, 0.12, sw - 0.22], M.shutter, { pos: [x + 0.06, y0 + h - 0.2 - (i + 0.5) * (lh / n), cz], rot: [25, 0, 0] });
    k.box([0.05, h - lh - 0.45, sw - 0.32], M.shutter, { pos: [x + 0.06, y0 + 0.2 + (h - lh - 0.45) / 2, cz] });
    for (const yy of [y0 + 0.5, y0 + h - 0.5]) k.box([0.1, 0.08, 0.32], M.iron, { pos: [x - 0.02, yy, z + sd * (w / 2 + 0.38)] }); // hinge straps
  }
};

/** a timber window box of flowers on a sill */
const flowerBox = (k: Kit, M: HouseMats, o: Opening, r: () => number, sn: Snow = null) => {
  const { xf, z, y0, w } = o, bw = w + 0.1, x = xf + 0.5;
  k.box([0.62, 0.5, bw], M.oak, { pos: [x, y0 + 0.06, z] });
  k.box([0.5, 0.04, bw - 0.12], M.dark, { pos: [x, y0 + 0.31, z] });
  for (const sd of [-1, 1]) k.box([0.5, 0.06, 0.06], M.iron, { pos: [x - 0.05, y0 - 0.24, z + sd * (bw / 2 - 0.3)] });
  if (sn) {
    // winter: the box is heaped with snow, a few dark evergreen sprigs poking through
    capOn(k, 0.7, bw + 0.06, 0.3, [x, y0 + 0.3, z], { seed: z * 7 + y0, seg: 14, lumpy: 0.3 });
    const ev = leaf("#2a4a34");
    for (let i = 0; i < 3; i++) {
      const cz = z + (hash01(i, Math.round(z * 10 + y0 * 100)) - 0.5) * (bw - 0.6), cy = y0 + 0.45;
      k.add(new THREE.ConeGeometry(0.16, 0.55, 5), ev, { pos: [x + 0.05, cy + 0.2, cz], rot: [(i - 1) * 14, i * 40, 8] });
    }
    return;
  }
  const greens = [leaf("#3e6a34"), leaf("#4e7a3a")], blooms = [paint("#d84a5a", 0.6), paint("#f0c040", 0.6), paint("#e88ab0", 0.6), paint("#f4f0ec", 0.6), paint("#9a6ad8", 0.6)];
  const bl = pick(r, blooms), bl2 = pick(r, blooms), n = Math.round(bw / 0.45);
  for (let i = 0; i < n; i++) {
    const cz = z - bw / 2 + 0.25 + (i * (bw - 0.5)) / Math.max(1, n - 1), cy = y0 + 0.45 + r() * 0.12;
    k.sphere(0.3 + r() * 0.08, greens[i % 2], { pos: [x + (r() - 0.5) * 0.15, cy, cz], scale: [0.9, 0.75, 1] }, 7, 5);
    for (let j = 0; j < 3; j++) k.sphere(0.09, r() < 0.6 ? bl : bl2, { pos: [x + 0.1 + r() * 0.2, cy + 0.12 + r() * 0.2, cz + (r() - 0.5) * 0.45] }, 5, 4);
  }
  // a trailing stem or two over the front
  for (let i = 0; i < 2; i++) { const cz = z + (r() - 0.5) * (bw - 0.6); k.tube([[x + 0.3, y0 + 0.3, cz], [x + 0.36, y0 - 0.1, cz + 0.1], [x + 0.34, y0 - 0.5, cz + 0.05]], 0.07, greens[0], undefined, 6, 4); }
};

/** the front door: frame, panelled leaf, fanlight (arched doors), handle and knocker, steps; the surround by style */
const door = (k: Kit, M: HouseMats, s: Spec, o: Opening, r: () => number, sn: Snow = null): V3 | null => {
  const { xf, z, y0, w, h } = o, arch = !!o.arch, spring = arch ? y0 + h - w / 2 : y0 + h;
  let head: V3 | null = null; // the top of the snow on the door head (what a knock shakes down)
  const lh = (arch ? spring - y0 - 0.15 : h - 0.12), lw = w - 0.3, lx = xf - 0.5;
  // frame (jambs and head) and threshold
  k.box([0.3, spring - y0, 0.16], M.trim, { pos: [xf - 0.45, (y0 + spring) / 2, z - w / 2 + 0.08] });
  k.box([0.3, spring - y0, 0.16], M.trim, { pos: [xf - 0.45, (y0 + spring) / 2, z + w / 2 - 0.08] });
  k.box([0.3, 0.16, w], M.trim, { pos: [xf - 0.45, (arch ? spring : y0 + h) - 0.08, z] });
  cbox(k, [0.8, 0.12, w + 0.2], M.dressed, { pos: [xf - 0.25, y0 - 0.06, z] }, 0.03);
  // the leaf: boards with a frame of stiles and rails, six fielded panels
  k.box([0.14, lh, lw], M.door, { pos: [lx, y0 + lh / 2, z] });
  const px = lx + 0.1;
  for (const sd of [-1, 1]) k.box([0.06, lh, 0.22], M.door, { pos: [px, y0 + lh / 2, z + sd * (lw / 2 - 0.11)] });
  for (const yy of [0.12, lh * 0.36, lh * 0.66, lh - 0.12]) k.box([0.06, 0.2, lw], M.door, { pos: [px, y0 + yy, z] });
  k.box([0.06, lh, 0.16], M.door, { pos: [px, y0 + lh / 2, z] });
  const pw = lw / 2 - 0.3;
  for (const sd of [-1, 1]) for (const [a, b] of [[0.22, lh * 0.36 - 0.1], [lh * 0.36 + 0.1, lh * 0.66 - 0.1], [lh * 0.66 + 0.1, lh - 0.22]]) {
    cbox(k, [0.08, b - a - 0.12, pw - 0.12], M.door, { pos: [lx + 0.08, y0 + (a + b) / 2, z + sd * (lw / 4 + 0.02)] }, 0.04, true);
  }
  // brass: a knob, a knocker ring on the middle rail, a keyhole plate, a letter plate
  const hz = z + lw / 2 - 0.42;
  k.sphere(0.1, M.brass, { pos: [px + 0.1, y0 + lh * 0.48, hz] }, 10, 8);
  k.cyl(0.05, 0.05, 0.12, M.brass, { pos: [px + 0.04, y0 + lh * 0.48, hz], rot: [0, 0, 90] }, 8);
  k.box([0.03, 0.26, 0.1], M.brass, { pos: [px + 0.04, y0 + lh * 0.42, hz] });
  k.add(new THREE.TorusGeometry(0.17, 0.035, 6, 16), M.brass, { pos: [px + 0.08, y0 + lh * 0.62, z], rot: [0, 90, 0] });
  k.sphere(0.07, M.brass, { pos: [px + 0.05, y0 + lh * 0.62 + 0.17, z] }, 8, 6);
  k.box([0.03, 0.14, 0.6], M.brass, { pos: [px + 0.04, y0 + lh * 0.52, z] });
  if (arch) {
    // fanlight: half-round glass with radiating bars above a transom
    const fr = w / 2 - 0.1;
    k.box([0.3, 0.16, w], M.trim, { pos: [xf - 0.45, spring - 0.02, z] });
    k.add(new THREE.CircleGeometry(fr, 16, 0, Math.PI), M.glass, { pos: [xf - 0.45, spring, z], rot: [0, 90, 0] });
    for (let i = 1; i < 5; i++) { const a = (i / 5) * Math.PI; k.box([0.06, fr, 0.05], M.trim, { pos: [xf - 0.41, spring + Math.sin(a) * fr / 2, z - Math.cos(a) * fr / 2], rot: [-(90 - i * 36), 0, 0] }); }
    k.add(new THREE.TorusGeometry(fr, 0.07, 4, 16, Math.PI), M.trim, { pos: [xf - 0.42, spring, z], rot: [0, 90, 0] });
  }
  // steps up from the street (or pavement) to the threshold
  const st = (y0 - s.base) / 2;
  cbox(k, [1.1, s.base + st, w + 1.4], M.dressed, { pos: [0.55 + xf, (s.base + st) / 2, z] }, 0.05, true);
  cbox(k, [0.56, s.base + 2 * st, w + 0.8], M.dressed, { pos: [0.28 + xf, (s.base + 2 * st) / 2, z] }, 0.05, true);
  if (sn) {
    // a thin layer on the lower tread, heaped at its ends where nobody steps; drifts in the corners of the top step
    capOn(k, 0.6, w + 1.46, 0.09, [xf + 0.84, s.base + st, z], { seed: z + 11, seg: 12, lumpy: 0.4 });
    for (const sd of [-1, 1]) {
      capOn(k, 0.62, 0.8, 0.2, [xf + 0.84, s.base + st, z + sd * ((w + 1.4) / 2 - 0.36)], { seed: z + sd + 12, seg: 10, lumpy: 0.35 });
      capOn(k, 0.56, 0.42, 0.15, [xf + 0.3, y0, z + sd * ((w + 0.8) / 2 - 0.2)], { seed: z + sd + 13, seg: 10, lumpy: 0.35 });
    }
  }
  // the surround
  if (s.style === "plaster" || s.style === "brick" || (s.style === "timber" && r() < 0.6)) {
    if (arch) {
      slab(k, uArch(w, h, 0.5), 0.14, M.dressed, xf + 0.12, y0, z);
      cbox(k, [0.26, 1.0, 0.7], M.dressed, { pos: [xf + 0.14, y0 + h + 0.15, z] }, 0.05, true);
      if (sn) { capOn(k, 0.36, 0.8, 0.2, [xf + 0.16, y0 + h + 0.65, z], { seed: z + 14, seg: 10 }); head = [xf + 0.16, y0 + h + 0.85, z]; }
    } else {
      slab(k, uFrame(w, h, 0.5), 0.14, M.dressed, xf + 0.12, y0, z);
      // a hood on two scrolled consoles
      moulding(k, HOOD, w + 2.0, M.dressed, [xf + 0.12, y0 + h + 0.5, z - (w + 2.0) / 2]);
      for (const sd of [-1, 1]) {
        const c = new THREE.Shape(); c.moveTo(0, 0); c.lineTo(0, 1.0); c.lineTo(0.32, 1.0); c.quadraticCurveTo(0.32, 0.45, 0.1, 0.2); c.lineTo(0.1, 0); c.lineTo(0, 0);
        k.extrude(c, 0.3, M.dressed, { pos: [xf + 0.12, y0 + h - 0.5, z + sd * (w / 2 + 0.45) - 0.15] }, 0, 4);
      }
      // the canopy carries a thick roll of snow that hangs over its front edge
      if (sn) { capOn(k, 0.56, w + 2.12, 0.34, [xf + 0.3, y0 + h + 0.85, z], { seed: z + 15, seg: 14 }); head = [xf + 0.3, y0 + h + 1.19, z]; }
    }
  } else if (s.style === "stone") {
    // quoined jambs and a big lintel with a keystone, or a voussoired arch
    const n = 5;
    for (let i = 0; i < n; i++) {
      const hh = (spring - y0) / n, lw = i % 2 === 0 ? 1.0 : 0.65;
      for (const sd of [-1, 1]) cbox(k, [0.14, hh - 0.06, lw], M.dressed, { pos: [xf + 0.05, y0 + hh * (i + 0.5), z + sd * (w / 2 + lw / 2 - 0.02)] }, 0.03, true);
    }
    if (arch) {
      const nv = 9, rr = w / 2 + 0.45;
      for (let i = 0; i < nv; i++) {
        const a = ((i + 0.5) / nv) * Math.PI, big = i === (nv - 1) / 2;
        cbox(k, [big ? 0.24 : 0.14, 0.95, (Math.PI * rr) / nv - 0.06], M.dressed, { pos: [xf + (big ? 0.1 : 0.05), spring + Math.sin(a) * rr, z - Math.cos(a) * rr], rot: [-(90 - a / D2R), 0, 0] }, 0.03, true);
      }
      if (sn) { capOn(k, 0.34, 0.6, 0.18, [xf + 0.12, spring + rr + 0.46, z], { seed: z + 16, seg: 10 }); head = [xf + 0.12, spring + rr + 0.64, z]; }
    } else {
      cbox(k, [0.16, 1.0, w + 2.0], M.dressed, { pos: [xf + 0.06, y0 + h + 0.5, z] }, 0.04, true);
      cbox(k, [0.26, 1.15, 0.7], M.dressed, { pos: [xf + 0.12, y0 + h + 0.55, z] }, 0.05, true);
      if (sn) {
        // a ridge of snow along the lintel, bulging out past its face, heaped higher on the keystone
        capOn(k, 0.38, w + 2.1, 0.22, [xf + 0.12, y0 + h + 1.0, z], { seed: z + 17, seg: 12, lumpy: 0.3 });
        capOn(k, 0.42, 0.86, 0.2, [xf + 0.15, y0 + h + 1.125, z], { seed: z + 18, seg: 10 });
        head = [xf + 0.12, y0 + h + 1.22, z];
      }
    }
  } else {
    // timber: heavy oak door posts and a lintel beam
    for (const sd of [-1, 1]) k.box([0.3, h + 0.4, 0.4], M.timber, { pos: [xf + 0.05, y0 + (h + 0.4) / 2 - 0.2, z + sd * (w / 2 + 0.2)] });
    k.box([0.34, 0.5, w + 1.4], M.timber, { pos: [xf + 0.06, y0 + h + 0.25, z] });
    if (sn) { capOn(k, 0.44, w + 1.5, 0.22, [xf + 0.08, y0 + h + 0.5, z], { seed: z + 19, seg: 12 }); head = [xf + 0.08, y0 + h + 0.72, z]; }
  }
  return head;
};

/** a carriage lantern on a scrolled iron bracket, unlit (dark glass) */
const wallLantern = (k: Kit, M: HouseMats, xf: number, y: number, z: number, sn: Snow = null) => {
  k.box([0.08, 0.7, 0.36], M.iron, { pos: [xf + 0.04, y + 0.1, z] });
  k.tube([[xf + 0.05, y + 0.3, z], [xf + 0.45, y + 0.45, z], [xf + 0.8, y + 0.3, z], [xf + 0.85, y + 0.05, z]], 0.035, M.iron, undefined, 10, 5);
  k.tube([[xf + 0.05, y - 0.15, z], [xf + 0.4, y + 0.25, z], [xf + 0.7, y + 0.42, z]], 0.03, M.iron, undefined, 8, 5);
  lantern(k, M.iron, M.pane, [xf + 0.85, y - 0.95, z], 0.55, 0.95, paint("#e8dcc4", 0.6), undefined, !!sn);
  if (sn) capOn(k, 0.12, 0.36, 0.09, [xf + 0.04, y + 0.45, z], { seed: z + 21, seg: 8 }); // on the back plate
};
/** a four-sided lantern (cage, glass, cap, finial), bottom centre at p */
const lantern = (kk: Kit, iron: THREE.Material, glassM: THREE.Material, p: V3, w: number, h: number, flame?: THREE.Material, base = new THREE.Matrix4(), sn = false) => {
  const [x, y, z] = p, k = under(kk, base);
  k.box([w * 0.8, 0.08, w * 0.8], iron, { pos: [x, y + 0.04, z] });
  k.cyl(w * 0.18, w * 0.3, 0.16, iron, { pos: [x, y - 0.06, z] }, 8);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box([0.05, h, 0.05], iron, { pos: [x + (a * w) / 2, y + h / 2 + 0.08, z + (b * w) / 2] });
  k.box([w - 0.04, h - 0.04, w - 0.04], glassM, { pos: [x, y + h / 2 + 0.08, z] });
  if (flame) { k.cyl(0.06, 0.07, 0.3, flame, { pos: [x, y + 0.25, z] }, 6); k.cyl(0.12, 0.14, 0.05, iron, { pos: [x, y + 0.1, z] }, 8); }
  k.cyl(0.02, w * 0.78, h * 0.42, iron, { pos: [x, y + h + 0.08 + h * 0.21, z], rot: [0, 45, 0] }, 4);
  k.box([w + 0.08, 0.06, w + 0.08], iron, { pos: [x, y + h + 0.1, z] });
  k.sphere(0.07, iron, { pos: [x, y + h + 0.08 + h * 0.46, z] }, 6, 4);
  k.cyl(0.04, 0.04, 0.22, iron, { pos: [x, y + h + 0.6 * h, z] }, 6);
  // snow heaped on the cap; the finial pokes out of it
  if (sn) k.add(snowMound(w * 1.02, w * 1.02, h * 0.3 + 0.1, { seed: x * 13 + z * 7, seg: 12 }), SNOW(), { pos: [x, y + h + 0.1, z], rot: [0, 45, 0] });
};

/** emblems for hanging signs: simple silhouettes (a candle, a key, a boot, a mug, a loaf, a pretzel) */
const emblem = (kind: number): THREE.Shape[] => {
  const s = new THREE.Shape();
  switch (kind % 6) {
    case 0: s.moveTo(-0.14, -0.4); s.lineTo(0.14, -0.4); s.lineTo(0.14, 0.18); s.lineTo(0.03, 0.2); s.quadraticCurveTo(0.12, 0.34, 0, 0.5); s.quadraticCurveTo(-0.12, 0.34, -0.03, 0.2); s.lineTo(-0.14, 0.18); s.lineTo(-0.14, -0.4); break; // candle
    case 1: s.absarc(-0.25, 0, 0.18, 0, Math.PI * 2, false); { const h = new THREE.Shape(); h.moveTo(-0.1, -0.05); h.lineTo(0.42, -0.05); h.lineTo(0.42, -0.2); h.lineTo(0.34, -0.2); h.lineTo(0.34, -0.12); h.lineTo(0.26, -0.12); h.lineTo(0.26, -0.2); h.lineTo(0.18, -0.2); h.lineTo(0.18, -0.05); h.lineTo(-0.1, -0.05); return [s, h]; } // key
    case 2: s.moveTo(-0.3, 0.4); s.lineTo(-0.02, 0.4); s.lineTo(-0.02, -0.05); s.quadraticCurveTo(0.35, -0.08, 0.38, -0.3); s.lineTo(0.38, -0.4); s.lineTo(-0.3, -0.4); s.lineTo(-0.3, 0.4); break; // boot
    case 3: s.moveTo(-0.28, -0.35); s.lineTo(0.16, -0.35); s.lineTo(0.16, -0.18); s.quadraticCurveTo(0.42, -0.2, 0.4, 0.05); s.quadraticCurveTo(0.38, 0.28, 0.16, 0.25); s.lineTo(0.16, 0.35); s.lineTo(-0.28, 0.35); s.lineTo(-0.28, -0.35); break; // mug
    case 4: s.absellipse(0, 0, 0.42, 0.24, 0, Math.PI * 2, false, 0); break; // loaf
    default: s.absarc(0, 0, 0.36, 0, Math.PI * 2, false); { const h = new THREE.Path(); h.absarc(-0.13, 0.05, 0.12, 0, Math.PI * 2, true); const h2 = new THREE.Path(); h2.absarc(0.13, 0.05, 0.12, 0, Math.PI * 2, true); s.holes.push(h, h2); } // pretzel-ish
  }
  return [s];
};
/** a hanging shop sign: a scrolled wrought-iron bracket and a framed board hanging from two rings */
const hangingSign = (k: Kit, M: HouseMats, xf: number, y: number, z: number, kind: number, color: THREE.Material, sn: Snow = null) => {
  const L = 1.5;
  k.box([0.06, 0.9, 0.3], M.iron, { pos: [xf + 0.03, y - 0.2, z] });
  k.box([L, 0.07, 0.07], M.iron, { pos: [xf + L / 2, y, z] });
  k.tube([[xf + 0.05, y - 0.6, z], [xf + 0.45, y - 0.35, z], [xf + 0.85, y - 0.12, z], [xf + 1.1, y - 0.02, z]], 0.03, M.iron, undefined, 10, 4);
  k.add(new THREE.TorusGeometry(0.16, 0.025, 4, 14), M.iron, { pos: [xf + 0.55, y - 0.25, z] });
  k.sphere(0.06, M.iron, { pos: [xf + L, y, z] }, 6, 4);
  const bw = 1.3, bh = 1.05, by = y - 0.3 - bh / 2, bxc = xf + 0.8;
  for (const sd of [-1, 1]) k.add(new THREE.TorusGeometry(0.07, 0.018, 4, 8), M.iron, { pos: [bxc + sd * 0.45, y - 0.14, z], rot: [0, 0, 0] });
  k.box([bw, bh, 0.08], color, { pos: [bxc, by, z] });
  k.extrude(frameShape(bw + 0.12, bh + 0.12, 0.1), 0.14, M.oak, { pos: [bxc, by, z - 0.07] }, 0, 1);
  // the emblem on both faces
  for (const sd of [-1, 1]) k.extrude(emblem(kind), 0.04, M.dark, { pos: [bxc, by, z + sd * 0.05], rot: [0, sd > 0 ? 0 : 180, 0], scale: 1.1 }, 0, 6);
  if (sn) {
    capOn(k, L - 0.1, 0.13, 0.08, [xf + L / 2 + 0.05, y + 0.035, z], { seed: z + 22, seg: 8, lumpy: 0.4 });
    capOn(k, bw + 0.14, 0.22, 0.13, [bxc, by + bh / 2 + 0.06, z], { seed: z + 23, seg: 10 });
  }
};

/** a chimney stack with a corbelled cap and pots; base centre (x, y0, z), top at yTop */
const chimney = (k: Kit, M: HouseMats, mat: THREE.Material, x: number, y0: number, z: number, yTop: number, wx: number, wz: number, pots: number, far: boolean, roofY: number, sn: Snow = null) => {
  const hgt = yTop - y0;
  k.box([wx, hgt, wz], mat, { pos: [x, y0 + hgt / 2, z] });
  cbox(k, [wx + 0.4, 0.3, wz + 0.4], M.dressed, { pos: [x, yTop + 0.15, z] }, 0.06);
  if (far) {
    k.box([wx * 0.3, 0.5, wz * 0.3], M.pot, { pos: [x, yTop + 0.55, z] });
    if (sn) capOn(k, wx + 0.5, wz + 0.5, 0.42, [x, yTop + 0.29, z], { seed: x + z, seg: 8 });
    return;
  }
  if (sn) {
    // a cushion on the cap, the pots standing out of it, and a rim of snow on each pot
    capOn(k, wx + 0.52, wz + 0.52, 0.24, [x, yTop + 0.29, z], { seed: x * 3 + z, seg: 14 });
    capOn(k, wx + 0.12, wz + 0.12, 0.36, [x, yTop + 0.49, z], { seed: x * 5 + z, seg: 14 });
    for (let i = 0; i < pots; i++) {
      const pz = z + (pots === 1 ? 0 : (i - (pots - 1) / 2) * (wz / pots));
      k.add(new THREE.TorusGeometry(0.23, 0.065, 5, 12), SNOW(), { pos: [x, yTop + 0.5 + 0.935, pz], rot: [90, 0, 0], scale: [1, 1, 0.75] });
    }
  }
  cbox(k, [wx + 0.2, 0.22, wz + 0.2], M.dressed, { pos: [x, yTop - 0.35, z] }, 0.04);
  cbox(k, [wx - 0.05, 0.2, wz - 0.05], mat, { pos: [x, yTop + 0.4, z] }, 0.03);
  k.box([wx + 0.24, 0.5, wz + 0.24], M.lead, { pos: [x, roofY + 0.05, z] }); // lead flashing where the stack meets the roof
  for (let i = 0; i < pots; i++) {
    const pz = z + (pots === 1 ? 0 : (i - (pots - 1) / 2) * (wz / pots));
    k.lathe([[0, 0], [0.26, 0], [0.24, 0.1], [0.2, 0.55], [0.22, 0.78], [0.27, 0.84], [0.27, 0.92], [0.19, 0.92], [0.17, 0.84], [0, 0.84]], M.pot, { pos: [x, yTop + 0.5, pz] }, 12);
  }
};

/** roof-local frame: u across the slope (0 at the ridge), y up, v along the ridge */
type RoofFrame = { m: THREE.Matrix4; s: number; len: number; v0: number; ov: number; tan: number; H: number; R: number };
const rf = (F: RoofFrame, x: Xf | THREE.Matrix4) => F.m.clone().multiply(x instanceof THREE.Matrix4 ? x : matrixOf(x));
/** a box along a slope: centre at (u, y) on the slope's underside line, `along` long, side +1 = the u > 0 slope */
const slopeMatrix = (F: RoofFrame, side: number, uMid: number, yMid: number, v: number, offN: number) => {
  const th = Math.atan(F.tan), c = Math.cos(th), sn = Math.sin(th);
  const d = new THREE.Vector3(-side * c, sn, 0), n = new THREE.Vector3(side * sn, c, 0), a = new THREE.Vector3(0, 0, side > 0 ? -1 : 1);
  const m = new THREE.Matrix4().makeBasis(d, n, a);
  m.setPosition(uMid + n.x * offN, yMid + n.y * offN, v);
  return m;
};
/** the tiled roof: slabs with their own UVs, soffit boards, fascia and gutter, ridge tiles, barge boards; returns the y of the roof at (u) */
const roofSlabs = (k: Kit, M: HouseMats, F: RoofFrame, o: { far: boolean; front0: number; front1: number; gutters: [boolean, boolean]; barge: [boolean, boolean]; rafters: boolean; uvSeed: number }) => {
  const { s, ov, tan, H, R } = F, th = Math.atan(tan), c = Math.cos(th);
  const t = 0.26, Ls = (s + ov) / c + 0.12, len = o.front1 - o.front0, vC = (o.front0 + o.front1) / 2;
  for (const side of [1, -1]) {
    // underside line from the ridge (0, H + R) to the eaves edge (s + ov, H - ov tan); slab centre half way, raised t/2
    const um = (s + ov) / 2 - 0.06 * c, uMid = side * um, yMid = H + R - um * tan;
    const g = new THREE.BoxGeometry(Ls, t, len), p = g.getAttribute("position"), uv = g.getAttribute("uv");
    const du = hash01(o.uvSeed, 3) * 6, dv = hash01(o.uvSeed, 5) * 6;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) + du) / 6, (p.getX(i) + Ls / 2 + dv) / 6);
    k.add(g, M.tiles, rf(F, slopeMatrix(F, side, uMid, yMid, vC, t / 2)));
    if (o.far) continue;
    // soffit boards under the overhang, and rafter tails or a plain soffit
    const sL = ov / c, sU = side * (s + ov / 2), sY = H - (ov / 2) * tan;
    k.add(new THREE.BoxGeometry(sL, 0.06, len), M.soffit, rf(F, slopeMatrix(F, side, sU, sY, vC, -0.04)));
    if (o.rafters) for (let v = o.front0 + 0.6; v < o.front1 - 0.4; v += 1.25)
      k.add(new THREE.BoxGeometry(sL + 0.1, 0.24, 0.18), M.timber, rf(F, slopeMatrix(F, side, sU + side * 0.05, sY - 0.05 * tan, v, -0.18)));
    // fascia board at the eaves edge, then the gutter
    const eu = side * (s + ov), ey = H - ov * tan;
    if (o.gutters[side > 0 ? 0 : 1]) {
      k.add(new THREE.BoxGeometry(0.1, 0.5, len), M.trim, rf(F, { pos: [eu + side * 0.05, ey - 0.05, vC] }));
      const gs = new THREE.Shape(); gs.absarc(0, 0, 0.24, Math.PI, Math.PI * 2, false); gs.lineTo(0.2, 0); gs.absarc(0, 0, 0.2, 0, -Math.PI, true); gs.lineTo(-0.24, 0);
      k.add(new THREE.ExtrudeGeometry(gs, { depth: len, bevelEnabled: false, curveSegments: 5 }), M.iron, rf(F, { pos: [eu + side * 0.33, ey - 0.12, o.front0] }));
    }
  }
  // ridge tiles: a rounded roll with a collar at each tile joint
  const ry = H + R + t / Math.cos(th) - 0.04;
  k.add(new THREE.CylinderGeometry(0.27, 0.27, len + 0.1, o.far ? 6 : 10, 1), M.ridge, rf(F, { pos: [0, ry, vC], rot: [90, 0, 0] }));
  if (!o.far) for (let v = o.front0 + 0.7; v < o.front1 - 0.3; v += 1.4) k.add(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10, 1), M.ridge, rf(F, { pos: [0, ry, v], rot: [90, 0, 0] }));
  // barge boards along the verges
  if (!o.far) for (const [i, v] of [[0, o.front0], [1, o.front1]] as [number, number][]) {
    if (!o.barge[i]) continue;
    for (const side of [1, -1]) {
      const uMid = side * ((s + ov) / 2), yMid = H + R - ((s + ov) / 2) * tan;
      k.add(new THREE.BoxGeometry(Ls, 0.55, 0.1), M.trim, rf(F, slopeMatrix(F, side, uMid, yMid, v + (i ? 0.05 : -0.05), -0.1)));
    }
  }
  return (u: number) => H + R - Math.abs(u) * tan + t / Math.cos(th);
};

/** the snow blanket on a roof (frame F as for roofSlabs): thick snow following the pitch (thinner on a steeper roof,
 *  a little thicker towards the eaves, wind-scoured over the ridge, which it rounds over), a lip that overhangs the eaves
 *  and droops over the gutter with a rounded nose, and rounded ends a little past the verges. One closed loft. */
const roofSnow = (k: Kit, F: RoofFrame, o: { far: boolean; front0: number; front1: number; depth: number; seed: number; lip: [number, number]; over: [number, number]; ends?: [number, number] }) => {
  const { s, ov, tan, H, R } = F, th = Math.atan(tan), c = Math.cos(th), sn = Math.sin(th), t = 0.26;
  const Y0 = H + R + t / c, E = s + ov, aE = E / c, kr = 0.5, U = 0.05;
  const T0 = o.depth * Math.min(1.05, Math.max(0.45, 1.32 - 0.5 * tan));
  // rounded ends: a verge gets a wide round-off, a party wall (snow butting against the neighbour) a short one
  const v0 = o.front0 - o.over[0], v1 = o.front1 + o.over[1], rE = (o.ends ?? [0.9, 0.9]).map((x) => Math.min(x, (v1 - v0) / 3));
  const vs: number[] = [], nEnd = o.far ? 3 : 6, step = o.far ? 1.6 : 0.45, mid = v1 - v0 - rE[0] - rE[1];
  for (let i = 0; i <= nEnd; i++) vs.push(v0 + rE[0] * (1 - Math.cos((i / nEnd) * Math.PI / 2)));
  const nm = Math.max(1, Math.ceil(mid / step));
  for (let i = 1; i < nm; i++) vs.push(v0 + rE[0] + (mid * i) / nm);
  for (let i = nEnd; i >= 0; i--) vs.push(v1 - rE[1] * (1 - Math.cos((i / nEnd) * Math.PI / 2)));
  const nTop = Math.max(o.far ? 3 : 8, Math.ceil(E / (o.far ? 1.1 : 0.32))), nNose = o.far ? 3 : 7;
  const lump = (a: number, v: number) => 1 + 0.34 * (fbm(v / 3.4, a / 2.6, o.seed) - 0.5) + (o.far ? 0 : 0.1 * (vnoise(v / 0.8, a / 0.8, o.seed + 3) - 0.5));
  const ring = (v: number, e: number) => {
    const pts: [number, number][] = [];
    const uy = (side: number, a: number, n: number): [number, number] => [side * (a * c + n * sn), Y0 - a * sn + n * c];
    const thick = (side: number, a: number) => (T0 * (0.88 + 0.16 * Math.min(1, Math.max(0, a / aE))) * lump(side * a, v) + U) * e - U;
    const topY = (u: number, T: number) => Y0 - tan * (Math.abs(u) + e * (Math.sqrt(u * u + kr * kr) - Math.abs(u))) + T / c;
    const side = (sd: number) => {
      // [underside at the eaves, the lip's underside, the nose from bottom to top, the lip's top, the top back towards the ridge]
      const TE = thick(sd, aE), L = o.lip[sd > 0 ? 0 : 1] * e * (0.8 + 0.4 * vnoise(v / 2.1, sd * 5, o.seed + 9)), dr = 0.3 * e * T0;
      const nt = TE - dr, nb = -U - dr * 0.7, rN = (nt - nb) / 2, rA = Math.min(L * 0.6, rN * 0.9), ac = aE + L - rA, nc = (nt + nb) / 2;
      const out: [number, number][] = [uy(sd, aE, -U), uy(sd, aE + (L - rA) * 0.5, -U - dr * 0.7 * 0.3)];
      for (let i = 0; i <= nNose; i++) { const f = -Math.PI / 2 + (Math.PI * i) / nNose; out.push(uy(sd, ac + rA * Math.cos(f), nc + rN * Math.sin(f))); }
      out.push(uy(sd, aE + (L - rA) * 0.5, TE - dr * 0.25));
      const uE = E + TE * sn;
      for (let j = nTop; j >= 1; j--) { const u = (uE * j) / nTop; out.push([sd * u, topY(u, thick(sd, u / c))]); }
      return out;
    };
    const right = side(1), left = side(-1);
    pts.push([0, Y0 - U / c], ...right, [0, topY(0, thick(1, 0))], ...left.reverse());
    return pts;
  };
  const endE = (d: number, r: number) => (d >= r - 1e-6 ? 1 : Math.sqrt(Math.max(0, 1 - (1 - d / r) ** 2)));
  const rings = vs.map((v) => ring(v, Math.min(endE(v - v0, rE[0]), endE(v1 - v, rE[1]))));
  const P = rings[0].length, pos = new Float32Array(rings.length * P * 3), idx: number[] = [];
  rings.forEach((rg, i) => rg.forEach(([u, y], j) => pos.set([u, y, vs[i]], (i * P + j) * 3)));
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < P; j++) {
    const a = i * P + j, b = i * P + ((j + 1) % P), cc = (i + 1) * P + ((j + 1) % P), d = (i + 1) * P + j;
    idx.push(a, b, cc, a, cc, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  k.add(g, SNOW(), F.m);
};
/** icicles hanging from the gutter along one eaves of a roof (frame F), in clusters; amount 0..1 */
const icicles = (k: Kit, F: RoofFrame, side: number, va: number, vb: number, seed: number, amount: number) => {
  const { s, ov, tan, H } = F, E = s + ov, ey = H - ov * tan, u = side * (E + 0.33), y = ey - 0.3, rr = rng(seed * 31 + 7);
  for (let v = va + 0.25; v < vb - 0.25; v += 0.14 + rr() * 0.26) {
    const cl = fbm(v / 2.2, side * 3 + 0.5, seed + 41, 2), on = cl - (0.9 - amount * 0.8);
    if (on <= 0 || rr() < 0.2) continue;
    // a few long spears in each cluster among many short drips (real icicles: 10 cm .. 1 m)
    const L = 0.22 + Math.min(2.4, on * 9) * (0.25 + 0.75 * rr() * rr() * rr()), r = 0.06 + 0.05 * rr() + L * 0.045;
    k.add(icicleGeo(r, L, Math.floor(rr() * 10)), ICE(), F.m.clone().multiply(matrixOf({ pos: [u + side * (rr() - 0.5) * 0.18, y, v], rot: [(rr() - 0.5) * 6, rr() * 60, (rr() - 0.5) * 6] })));
  }
};

/** the whole house */
export const buildTownhouse = (p: TownhouseParams, seed: number): TownhouseBuilt => {
  const s = resolve(p, seed), r = rng(seed * 131 + 7), M = houseMats(s.pal), k = new Kit(), far = s.far;
  const { W, D, H, R, G, J, style, front } = s, T = 0.7;
  const sn = houseSnowOf(p.snow), segM = far ? 8 : 12; // snow (null: none), mound detail
  const chims: [number, number, number, number, number][] = [];
  let doorHead: V3 | null = null; // top of the snow on the door head (anchor doorSnow)
  const groundMat = style === "stone" ? M.rubble : style === "brick" ? M.brick : style === "timber" ? (hash01(seed, 9) < 0.5 ? M.rubble : M.plaster) : M.plaster;
  const upperMat = style === "timber" ? M.infill : groundMat;
  const sideMat = groundMat;
  const groundOpen = s.open.filter((o) => o.kind === "door" || o.kind === "win" || o.kind === "shop");
  const upperOpen = s.open.filter((o) => o.kind === "frieze" || (o.kind === "win" && o.y0 > G) || o.kind === "attic");
  const gable = front !== "eaves";

  // ---- the front wall: ground storey and upper storey (with the gable) as slabs with the openings cut through
  const ground = poly([[-W / 2, 0], [W / 2, 0], [W / 2, G], [-W / 2, G]]);
  for (const o of groundOpen) ground.holes.push(o.arch ? archPath(o.z, o.y0, o.w, o.h) : rectPath(o.z, o.y0, o.w, o.h));
  slab(k, ground, T, groundMat, 0);
  let upPts: [number, number][] = [[-W / 2, G], [W / 2, G], [W / 2, H]];
  if (front === "gable") upPts.push([0, H + R]);
  if (front === "stepped") {
    // crow steps: five steps a side rising above the roof line, a little pinnacle at the top
    upPts = [[-W / 2, G], [W / 2, G]];
    for (let i = 0; i < STEPS; i++) { const x0 = W / 2 - i * stepRun(W); upPts.push([x0, stepTop(H, R, W, i)], [x0 - stepRun(W), stepTop(H, R, W, i)]); }
    upPts.push([STEP_TOP, H + R + 1.4], [-STEP_TOP, H + R + 1.4]);
    for (let i = STEPS - 1; i >= 0; i--) { const x0 = -W / 2 + i * stepRun(W); upPts.push([x0 + stepRun(W), stepTop(H, R, W, i)], [x0, stepTop(H, R, W, i)]); }
  } else upPts.push([-W / 2, H]);
  const upper = poly(upPts);
  for (const o of upperOpen) upper.holes.push(rectPath(o.z, o.y0, o.w, o.h));
  slab(k, upper, T, upperMat, J);
  // side and back walls: gable ends for an eaves-front house, plain walls under the eaves of a gable-front one
  // (outline x = distance back from the facade; turned 180 degrees, so it runs to -x and is extruded towards -z)
  const sideShape = front === "eaves" ? poly([[0.05, 0], [D, 0], [D, H], [D / 2, H + R], [0.05, H]]) : poly([[0.05, 0], [D - 0.01, 0], [D - 0.01, H], [0.05, H]]);
  for (const sd of [-1, 1]) k.extrude(sideShape, T, sideMat, { pos: [0, 0, sd > 0 ? W / 2 : -W / 2 + T], rot: [0, 180, 0] }, 0, 1);
  const backShape = gable ? poly([[-W / 2, 0], [W / 2, 0], [W / 2, H], [0, H + R], [-W / 2, H]]) : poly([[-W / 2, 0], [W / 2, 0], [W / 2, H], [-W / 2, H]]);
  slab(k, backShape, T, sideMat, -D + T);
  // a few back windows (dark panes with sills) for views from above and behind
  for (const z of [-W / 4, W / 4]) for (const y of [3.2, G + 1.2]) {
    if (y + 2.8 > H - 0.5) continue;
    k.box([0.05, 2.6, 2.0], M.glass, { pos: [-D - 0.03, y + 1.3, z] });
    k.box([0.3, 0.2, 2.4], M.dressed, { pos: [-D - 0.1, y - 0.1, z] });
    if (sn) capOn(k, 0.38, 2.5, 0.18, [-D - 0.12, y - 0.01, z], { seed: z + y, seg: segM });
  }

  // ---- plinth (base course) with a weathered top, broken by the door
  const dOpen = s.open.find((o) => o.kind === "door")!;
  const Pb = s.base + 1.1, pd = 0.38;
  const segs: [number, number][] = [[-W / 2, dOpen.z - dOpen.w / 2 - 0.05], [dOpen.z + dOpen.w / 2 + 0.05, W / 2]];
  for (const [a, b] of segs) {
    if (b - a < 0.1) continue;
    k.box([pd, Pb, b - a], M.plinth, { pos: [0.18 - pd / 2, Pb / 2, (a + b) / 2] });
    if (!far) k.add(new THREE.ExtrudeGeometry(poly([[0.18, 0], [0.18, 0.06], [0.0, 0.22], [-0.1, 0.22], [-0.1, 0]]), { depth: b - a, bevelEnabled: false }), M.plinth, { pos: [0, Pb, a] });
    if (sn && !far) capOn(k, 0.3, b - a, 0.13, [0.09, Pb + 0.1, (a + b) / 2], { seed: a, seg: 10, lumpy: 0.35 });
  }
  // ---- string course between the storeys (a jetty bressumer on timber houses)
  if (J > 0) {
    k.box([J + 0.3, 0.5, W + 0.02], M.timber, { pos: [J / 2 - 0.05, G - 0.05, 0] });
    if (!far) for (let z = -W / 2 + 0.6; z < W / 2 - 0.3; z += 1.15) k.box([J + 0.05, 0.28, 0.26], M.timber, { pos: [J / 2, G - 0.44, z] });
  } else if (far) k.box([0.2, 0.36, W], M.dressed, { pos: [0.05, G + 0.18, 0] });
  else moulding(k, STRING, W, M.dressed, [0, G, -W / 2]);
  if (sn && J === 0) capOn(k, 0.27, W - 0.05, 0.13, [0.07, G + 0.34, 0], { seed: G * 7, seg: segM, lumpy: 0.35 });

  // ---- quoins at the front corners (stone, plaster and brick walls; the ground storey of a timber house)
  if (!far && style !== "timber") {
    const qTop = H - 0.1, qh = 0.85;
    for (const sd of [-1, 1]) {
      const exposed = s.ends[sd > 0 ? 1 : 0];
      for (let y = Pb, i = 0; y + qh * 0.6 < qTop; y += qh, i++) {
        // long and short stones in turn; on an exposed corner they wrap round onto the side wall
        const hh = Math.min(qh, qTop - y) - 0.06, long = i % 2 === 0, fz = long ? 1.5 : 0.95, rx = exposed ? (long ? 0.95 : 1.5) : 0.5, e = exposed ? 0.08 : 0;
        cbox(k, [rx + 0.08, hh, fz + e], M.dressed, { pos: [(0.08 - rx) / 2, y + 0.03 + hh / 2, sd * (W / 2 - fz / 2 + e / 2)] }, 0.04, true);
      }
    }
  } else if (!far && style === "timber") {
    const qh = 0.85;
    for (const sd of [-1, 1]) for (let y = Pb, i = 0; y + qh * 0.6 < G - 0.3; y += qh, i++) {
      const hh = Math.min(qh, G - 0.3 - y) - 0.06, fz = i % 2 === 0 ? 1.5 : 0.95;
      cbox(k, [0.6, hh, fz], M.dressed, { pos: [0.08 - 0.3, y + 0.03 + hh / 2, sd * (W / 2 - fz / 2)] }, 0.04, true);
    }
  }

  // ---- timber framing of a timber upper storey: plates, posts, rails and braces proud of the infill
  if (style === "timber") {
    const tx = J + 0.04, td = 0.16, tb = (k2: V3, pos: V3, rot?: V3) => k.box(k2, M.timber, { pos, rot });
    const top = gable ? H : H - 0.15;
    tb([td, 0.32, W], [tx, G + 0.16, 0]);
    tb([td, 0.3, W], [tx, top - 0.15, 0]);
    const posts = new Set<number>([-W / 2 + 0.2, W / 2 - 0.2]);
    const ups = upperOpen.filter((o) => o.y0 < H);
    for (const o of ups) { posts.add(o.z - o.w / 2 - 0.16); posts.add(o.z + o.w / 2 + 0.16); }
    const ps = [...posts].sort((a, b) => a - b);
    for (const z of ps) tb([td, top - G - 0.3, 0.3], [tx, (G + top) / 2, z]);
    if (ups.length) {
      const sy = ups[0].y0 - 0.12, hy = ups[0].y0 + ups[0].h + 0.12;
      tb([td, 0.22, W - 0.4], [tx, sy, 0]);
      if (hy < top - 0.4) tb([td, 0.22, W - 0.4], [tx, hy, 0]);
    }
    if (!far) for (let i = 0; i + 1 < ps.length; i++) {
      const a = ps[i] + 0.15, b = ps[i + 1] - 0.15, gap = b - a;
      if (gap < 1.0 || ups.some((o) => o.z > a && o.z < b)) continue;
      // a brace across the panel (both ways on wide panels)
      const y0 = G + 0.32, y1 = top - 0.3, len = Math.hypot(gap, y1 - y0), ang = Math.atan2(y1 - y0, gap) / D2R;
      tb([td * 0.9, 0.26, len], [tx - 0.01, (y0 + y1) / 2, (a + b) / 2], [ang * (i % 2 ? 1 : -1), 0, 0]);
      if (gap > 2.6) tb([td * 0.9, 0.26, len], [tx - 0.01, (y0 + y1) / 2, (a + b) / 2], [-ang * (i % 2 ? 1 : -1), 0, 0]);
    }
    if (gable && front === "gable") {
      // the gable: a tie beam, a collar rail, close studding between the attic windows, timbers along the verges
      const tie = H + 0.15, col = H + R * 0.5, halfAt = (y: number) => (W / 2) * (1 - (y - H) / R);
      tb([td, 0.3, W - 0.2], [tx, tie, 0]);
      tb([td, 0.26, 2 * halfAt(col) - 0.2], [tx, col, 0]);
      const att = upperOpen.filter((o) => o.kind === "attic");
      const blocked = (z: number, y0: number, y1: number) => att.some((o) => Math.abs(z - o.z) < o.w / 2 + 0.25 && y1 > o.y0 - 0.2 && y0 < o.y0 + o.h + 0.2);
      for (const o of att) for (const sd of [-1, 1]) {
        const top = Math.min(H + R - 0.2, o.y0 + o.h + 0.15), z = o.z + sd * (o.w / 2 + 0.16);
        tb([td, top - tie, 0.26], [tx, (tie + top) / 2, z]);
      }
      if (!far) for (let z = -W / 2 + 1.4; z < W / 2 - 1.0; z += 1.5) {
        for (const [y0, y1] of [[tie + 0.15, col - 0.13], [col + 0.13, H + R]] as [number, number][]) {
          const top = Math.min(y1, H + R * (1 - (Math.abs(z) + 0.15) / (W / 2)) - 0.05);
          if (top - y0 < 0.4 || blocked(z, y0, top)) continue;
          tb([td * 0.9, top - y0, 0.2], [tx - 0.01, (y0 + top) / 2, z]);
        }
      }
      const a = Math.atan2(R, W / 2) / D2R, len = Math.hypot(R, W / 2);
      for (const sd of [-1, 1]) tb([td, 0.3, len], [tx, H + R / 2 - 0.1, sd * W / 4], [sd * a, 0, 0]);
    }
  }

  // ---- windows and the door
  for (const o of s.open) {
    if (o.kind === "dormer") continue;
    if (o.kind === "door") {
      if (far) {
        k.box([0.14, o.h - 0.2, o.w - 0.3], M.door, { pos: [o.xf - 0.5, o.y0 + (o.h - 0.2) / 2, o.z] }); k.box([0.6, o.y0, o.w + 0.6], M.dressed, { pos: [o.xf + 0.3, o.y0 / 2, o.z] });
        if (sn) capOn(k, 0.62, o.w + 0.62, 0.12, [o.xf + 0.3, o.y0, o.z], { seed: o.z, seg: segM });
        continue;
      }
      doorHead = door(k, M, s, o, r, sn); continue;
    }
    joinery(k, M, o, far);
    const upperW = o.y0 > G;
    if (far) {
      k.box([0.5, 0.2, o.w + 0.5], upperW && style === "timber" ? M.timber : M.dressed, { pos: [o.xf + 0.05, o.y0 - 0.1, o.z] });
      if (sn) capOn(k, 0.62, o.w + 0.56, 0.22, [o.xf + 0.02, o.y0 - 0.01, o.z], { seed: o.z + o.y0, seg: segM });
      continue;
    }
    if (o.kind === "shop") continue;
    windowDressing(k, M, s, o, upperW, r, sn);
    if (s.shutters && (o.kind === "win") && !(upperW && style === "timber")) shutters(k, M, o, sn);
    if (s.flowers && upperW && (o.kind === "win" || o.kind === "frieze") && r() < 0.75) flowerBox(k, M, o, r, sn);
  }
  // shop front: pilasters, fascia board and cornice over the shop window, a panelled stall riser below
  const shopO = s.open.find((o) => o.kind === "shop");
  if (shopO && !far) {
    const { z, y0, w, h } = shopO, fy = y0 + h + 0.55;
    for (const sd of [-1, 1]) cbox(k, [0.3, h + 1.4, 0.55], M.door, { pos: [0.15, s.base + (h + 1.4) / 2 + 0.2, z + sd * (w / 2 + 0.28)] }, 0.05, true);
    k.box([0.24, 0.9, w + 1.3], M.door, { pos: [0.14, fy, z] });
    k.box([0.06, 0.6, w + 0.6], M.trim, { pos: [0.28, fy, z] });
    moulding(k, HOOD, w + 1.7, M.door, [0.12, fy + 0.45, z - (w + 1.7) / 2]);
    k.box([0.26, y0 - s.base - 0.1, w + 0.1], M.door, { pos: [0.0, s.base + (y0 - s.base) / 2, z] });
    cbox(k, [0.5, 0.18, w + 0.3], M.trim, { pos: [0.1, y0 - 0.02, z] }, 0.04);
    if (sn) {
      capOn(k, 0.56, w + 1.8, 0.32, [0.3, fy + 0.8, z], { seed: z + 31, seg: 14 });
      capOn(k, 0.55, w + 0.32, 0.2, [0.1, y0 + 0.06, z], { seed: z + 32, seg: 12 });
    }
  }
  // wall lantern by the door, hanging sign at the end of the facade nearer the door
  const doorO = dOpen;
  if (!far && s.lantern) {
    const sd = doorO.z > 0 ? -1 : 1, lz = doorO.z + sd * (doorO.w / 2 + 1.05);
    if (Math.abs(lz) < W / 2 - 0.6) wallLantern(k, M, 0.16, doorO.y0 + 5.6, lz, sn);
  }
  if (!far && s.sign) {
    const sd = doorO.z >= 0 ? 1 : -1, z = sd * (W / 2 - 0.9);
    hangingSign(k, M, 0.06, G - (J > 0 ? 0.9 : 0.4), z, Math.floor(hash01(seed, 4) * 6), pick(r, [paint("#e8d8a8", 0.7), paint("#c8a040", 0.6), paint("#d8c8b0", 0.7), paint("#b84a3a", 0.7)]), sn);
  }

  // ---- eaves cornice (plaster, stone and brick eaves-front houses), dentils on brick
  if (front === "eaves" && style !== "timber") {
    if (far) k.box([0.4, 0.5, W], M.dressed, { pos: [0.15, H - 0.25, 0] });
    else {
      moulding(k, CORNICE, W, style === "brick" ? M.dressed : M.dressed, [0, H - 0.62, -W / 2]);
      if (style === "brick") for (let z = -W / 2 + 0.3; z < W / 2 - 0.2; z += 0.55) k.box([0.2, 0.2, 0.26], M.brick, { pos: [0.08, H - 0.8, z] });
    }
  }

  // ---- the roof
  const eavesFront = front === "eaves";
  const ovE = 0.9, vo = 0.45;
  let roofY: (u: number) => number;
  if (eavesFront) {
    const F: RoofFrame = { m: new THREE.Matrix4().makeTranslation(-D / 2, 0, 0), s: D / 2, len: W, v0: 0, ov: ovE, tan: R / (D / 2), H, R };
    roofY = roofSlabs(k, M, F, { far, front0: -W / 2 - (s.ends[0] ? vo : 0.02), front1: W / 2 + (s.ends[1] ? vo : 0.02), gutters: [true, true], barge: [s.ends[0], s.ends[1]], rafters: style === "timber", uvSeed: seed });
    if (sn) {
      const f0 = -W / 2 - (s.ends[0] ? vo : 0.02), f1 = W / 2 + (s.ends[1] ? vo : 0.02);
      roofSnow(k, F, { far, front0: f0, front1: f1, depth: sn.depth, seed, lip: [0.55, 0.45], over: [s.ends[0] ? 0.22 : 0, s.ends[1] ? 0.22 : 0], ends: [s.ends[0] ? 0.9 : 0.3, s.ends[1] ? 0.9 : 0.3] });
      if (!far && hash01(seed, 23) < sn.icicles) icicles(k, F, 1, f0, f1, seed, 0.45 + 0.55 * hash01(seed, 24));
    }
  } else {
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0));
    const F: RoofFrame = { m, s: W / 2, len: D, v0: 0, ov: 0.25, tan: R / (W / 2), H, R };
    const f0 = front === "stepped" ? 0.4 : -(J + 0.6);
    roofY = roofSlabs(k, M, F, { far, front0: f0, front1: D + 0.4, gutters: [true, true], barge: [front === "gable", true], rafters: false, uvSeed: seed });
    if (sn) {
      const st = front === "stepped";
      roofSnow(k, F, { far, front0: f0, front1: D + 0.4, depth: sn.depth, seed, lip: [0.45, 0.45], over: [st ? 0 : 0.25, 0.25], ends: [st ? 0.3 : 0.9, 0.9] });
      if (!far && hash01(seed, 23) < sn.icicles) for (const sd of [1, -1]) if (s.ends[sd > 0 ? 1 : 0]) icicles(k, F, sd, f0, f0 + 8, seed + sd, 0.4 + 0.5 * hash01(seed, 24));
    }
    if (!far && front === "gable") {
      // a turned finial at the apex of the barge boards
      k.lathe([[0, 0], [0.16, 0], [0.16, 0.2], [0.24, 0.35], [0.1, 0.6], [0.14, 0.8], [0, 1.1]], M.trim, { pos: [J + 0.62, H + R + 0.1, 0] }, 10);
      k.box([0.2, 0.9, 0.2], M.trim, { pos: [J + 0.62, H + R - 0.35, 0] });
    }
    if (front === "stepped") {
      // coping stones on the crow steps and the pinnacle
      const run = stepRun(W);
      for (let i = 0; i < STEPS; i++) for (const sd of [-1, 1]) {
        const zc = sd * (W / 2 - i * run - run / 2);
        cbox(k, [T + 0.24, 0.22, run + 0.14], M.dressed, { pos: [-T / 2 + 0.06, stepTop(H, R, W, i) + 0.11, zc] }, 0.05);
        if (sn) capOn(k, T + 0.32, run + 0.2, 0.3, [-T / 2 + 0.06, stepTop(H, R, W, i) + 0.21, zc], { seed: zc * 5 + i, seg: segM });
      }
      cbox(k, [T + 0.3, 0.3, 2 * STEP_TOP + 0.3], M.dressed, { pos: [-T / 2 + 0.06, H + R + 1.55, 0] }, 0.06);
      if (sn) capOn(k, T + 0.38, 2 * STEP_TOP + 0.38, 0.32, [-T / 2 + 0.06, H + R + 1.69, 0], { seed: 3, seg: segM });
      if (!far) k.lathe([[0, 0], [0.3, 0], [0.3, 0.2], [0.14, 0.3], [0.2, 0.55], [0, 0.95]], M.dressed, { pos: [-T / 2, H + R + 1.7, 0] }, 10);
    }
  }
  // downpipe from the front gutter (at the end away from the door) to the street
  if (!far) {
    const sd = doorO.z > 0 ? -1 : 1, z = sd * (W / 2 - 0.45), x = 0.26 + J;
    const gy = eavesFront ? H - ovE * (R / (D / 2)) - 0.3 : H - 0.25 * (R / (W / 2)) - 0.3, gx = eavesFront ? ovE + 0.33 : x;
    const pts: V3[] = eavesFront ? [[gx, gy, z], [gx - 0.1, gy - 0.5, z], [x + 0.05, gy - 1.0, z], [x, gy - 1.5, z]] : [[x, gy + 0.2, z + sd * 0.3], [x, gy - 0.4, z], [x, gy - 1.2, z]];
    k.tube(pts, 0.12, M.iron, undefined, 10, 8);
    const yb = s.base + 0.35, top = gy - 1.5 + (eavesFront ? 0 : 0.3);
    k.cyl(0.12, 0.12, top - yb, M.iron, { pos: [x, (top + yb) / 2, z] }, 8);
    k.tube([[x, yb + 0.05, z], [x + 0.08, yb - 0.15, z], [x + 0.3, yb - 0.25, z]], 0.12, M.iron, undefined, 6, 8);
    for (let y = yb + 1.4; y < top - 0.4; y += 2.6) { k.cyl(0.16, 0.16, 0.14, M.iron, { pos: [x, y, z] }, 8); k.box([0.3, 0.1, 0.08], M.iron, { pos: [x - 0.16, y, z] }); }
  }

  // ---- chimneys: on the ridge near the party walls (eaves-front), or on a side slope towards the back (gable-front)
  const chMat = style === "brick" || hash01(seed, 11) < 0.5 ? M.brick : M.rubble;
  const nch = s.chimneys;
  for (let i = 0; i < nch; i++) {
    const sd = nch === 1 ? (hash01(seed, 12) < 0.5 ? -1 : 1) : i === 0 ? -1 : 1;
    if (eavesFront) {
      const z = sd * (W / 2 - 1.5), x = -D / 2 + (hash01(seed, 13 + i) - 0.5) * 1.2, ridgeTop = H + R + 0.3;
      const yT = ridgeTop + 2.2 + hash01(seed, 15 + i) * 1.2;
      chimney(k, M, chMat, x, H, z, yT, 1.8, 2.2, 1 + Math.floor(hash01(seed, 17 + i) * 3), far, ridgeTop - 0.35, sn);
      chims.push([x, z, yT + 0.5, 0.9, 1.1]);
    } else {
      const z = sd * (W / 2 - 2.4), x = -D * (0.55 + 0.25 * hash01(seed, 13 + i)), ry = roofY(z);
      const yT = Math.max(ry + 2.6, H + R * 0.6 + 1.5);
      chimney(k, M, chMat, x, H, z, yT, 2.0, 1.7, 1 + Math.floor(hash01(seed, 17 + i) * 2), far, ry - 0.2, sn);
      chims.push([x, z, yT + 0.5, 1.0, 0.85]);
    }
  }

  // ---- dormers on the front slope
  const tanT = R / (D / 2);
  for (const o of s.open.filter((q) => q.kind === "dormer")) {
    const { z, xf } = o, dw = 3.2, yr = H + (-xf) * tanT, yE = o.y0 + o.h + 0.5, rr = 1.3;
    const backX = -(yE + rr - H) / tanT - 0.2, cheekL = xf - backX;
    // the front wall with its window opening, down into the roof
    const fs = poly([[-dw / 2, yr - 0.7], [dw / 2, yr - 0.7], [dw / 2, yE], [0, yE + rr], [-dw / 2, yE]]);
    fs.holes.push(rectPath(0, o.y0, o.w, o.h));
    slab(k, fs, 0.3, style === "timber" ? M.infill : M.plaster, xf, 0, z);
    for (const sd of [-1, 1]) k.box([cheekL, yE - yr + 0.7, 0.25], style === "brick" ? M.brick : M.plaster, { pos: [xf - cheekL / 2, (yr - 0.7 + yE) / 2, z + sd * (dw / 2 - 0.125)] });
    joinery(k, M, o, far);
    if (!far) k.box([0.4, 0.16, o.w + 0.4], M.trim, { pos: [xf + 0.05, o.y0 - 0.08, z] });
    // its own little gable roof running back into the main roof
    const Fd: RoofFrame = { m: new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)).setPosition(xf, 0, z), s: dw / 2, len: cheekL, v0: 0, ov: 0.3, tan: rr / (dw / 2), H: yE, R: rr };
    roofSlabs(k, M, Fd, { far, front0: -0.35, front1: cheekL + 0.6, gutters: [false, false], barge: [true, false], rafters: false, uvSeed: seed + z });
    if (sn) {
      capOn(k, 0.52, o.w + 0.46, 0.2, [xf + 0.03, o.y0 - 0.005, z], { seed: z + 41, seg: segM });
      roofSnow(k, Fd, { far, front0: -0.35, front1: cheekL + 0.6, depth: sn.depth * 0.75, seed: seed + Math.round(z * 10), lip: [0.3, 0.3], over: [0.15, 0], ends: [0.5, 0.2] });
    }
  }

  const windows = s.open.filter((o) => o.kind !== "door").map(glassOf);
  const obj = k.build(far ? "townhouse-far" : "townhouse");
  return { object: obj, anchors: { door: [dOpen.xf + 1.1, s.base, dOpen.z], doorStep: [0.3, dOpen.y0, dOpen.z], top: [eavesFront ? -D / 2 : 0, H + R, 0], ...(doorHead ? { doorSnow: doorHead } : {}) }, windows,
    info: { shop: s.shop, doorZ: dOpen.z, style, front, palette: s.pal, chimneys: chims } };
};
/** the same house again (a street is rebuilt for every shot): built once, then cloned (clones share geometry and materials) */
const houseCache = new Map<string, TownhouseBuilt>();
export const townhouse = (p: TownhouseParams, seed: number): TownhouseBuilt => {
  const key = JSON.stringify(p) + "|" + seed;
  let b = houseCache.get(key);
  if (!b) { b = buildTownhouse(p, seed); houseCache.set(key, b); }
  return { ...b, object: b.object.clone() };
};
models.add("townhouse", (p, seed) => { const b = townhouse(p as TownhouseParams, seed); return { object: b.object, anchors: b.anchors }; });

// ---------------------------------------------------------------- street furniture
// Each builder draws into a kit at a transform, so a street can merge dozens of them into a few meshes; each is also a
// registered model (origin on the ground at its footprint centre; the long side along z unless noted).
const IRON = () => metal("#24252a", 0.55, 0.6);
const STAVE = () => wood("#7a5636", { scale: 2.5, rough: 0.8, seed: 3 });
const BOARD = () => wood("#8a6a48", { scale: 3, rough: 0.85, seed: 5 });
const GRANITE = () => stone("#8e8c8a", "#5e5c5c", { courses: { rows: 3, width: [2.0, 4.0], rowVar: 0.1, joint: 0.08, round: 0.1, wobble: 0.03 }, scale: 6, seed: 41, strength: 1.6 });
type Put = (k: Kit, m: THREE.Matrix4, o?: Record<string, any>) => void;
/** a kit that adds every part under a base matrix */
const under = (k: Kit, base: THREE.Matrix4) => ({
  box: (size: V3, mat: THREE.Material, x?: Xf, c = 0) => (c > 0 ? k.add(chamferGeo(size[0], size[1], size[2], c), mat, base.clone().multiply(matrixOf(x))) : k.add(new THREE.BoxGeometry(...size), mat, base.clone().multiply(matrixOf(x)))),
  add: (g: THREE.BufferGeometry, mat: THREE.Material, x?: Xf) => k.add(g, mat, base.clone().multiply(matrixOf(x))),
  cyl: (rt: number, rb: number, h: number, mat: THREE.Material, x?: Xf, seg = 12) => k.add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, base.clone().multiply(matrixOf(x))),
  lathe: (prof: [number, number][], mat: THREE.Material, x?: Xf, seg = 16) => k.add(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(Math.max(0, a), b)), seg), mat, base.clone().multiply(matrixOf(x))),
  tube: (pts: V3[], r: number, mat: THREE.Material, seg = 12, radial = 6) => k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, radial, false), mat, base),
  sphere: (r: number, mat: THREE.Material, x?: Xf, seg = 10, rings = 8) => k.add(new THREE.SphereGeometry(r, seg, rings), mat, base.clone().multiply(matrixOf(x))),
});

/** a cast-iron street lamp: moulded base, fluted shaft, ladder bar, a lantern on scrolled brackets. Unlit unless lit. */
export const putLampPost: Put = (k, m, o = {}) => {
  const u = under(k, m), I = IRON(), G = glass("#5a6a88", 0.3);
  u.lathe([[0, 0], [0.46, 0], [0.46, 0.28], [0.38, 0.36], [0.34, 0.9], [0.4, 0.98], [0.4, 1.08], [0.22, 1.2], [0.17, 1.6], [0, 1.6]], I, undefined, 8);
  u.cyl(0.11, 0.14, 5.6, I, { pos: [0, 4.4, 0] }, 10);
  for (const y of [1.65, 4.0, 7.15]) u.cyl(0.18, 0.18, 0.12, I, { pos: [0, y, 0] }, 10);
  u.box([1.2, 0.07, 0.07], I, { pos: [0, 6.85, 0] });
  for (const sd of [-1, 1]) { u.sphere(0.06, I, { pos: [sd * 0.6, 6.85, 0] }, 6, 4); u.tube([[0, 6.9, 0], [sd * 0.3, 7.05, 0], [sd * 0.42, 7.3, 0], [sd * 0.28, 7.45, 0]], 0.03, I, 8, 4); }
  u.cyl(0.24, 0.13, 0.25, I, { pos: [0, 7.35, 0] }, 8);
  lantern(k, I, G, [0, 7.48, 0], 0.72, 1.15, o.lit ? glowMat() : paint("#e8dcc4", 0.6), m, !!o.snow);
  if (o.snow) {
    // rings of snow on the collars and the base, a line along the ladder bar
    for (const [y, rr] of [[1.71, 0.16], [4.06, 0.16], [7.21, 0.16], [1.1, 0.31]]) u.add(new THREE.TorusGeometry(rr, rr > 0.2 ? 0.1 : 0.055, 5, 14), SNOW(), { pos: [0, y, 0], rot: [90, 0, 0], scale: [1, 1, 0.7] });
    capOn(u, 1.1, 0.1, 0.07, [0, 6.88, 0], { seed: 5, seg: 8, lumpy: 0.4 });
  }
};
const glowMat = () => cached("lampglow", () => new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd28a").multiplyScalar(0.8), toneMapped: false }));
/** an oak barrel: bulging staves, iron hoops, a lid */
export const putBarrel: Put = (k, m, o = {}) => {
  const u = under(k, m), S = STAVE(), I = IRON();
  const prof: [number, number][] = [[0, 0.02], [0.5, 0.02], [0.55, 0.2], [0.59, 0.5], [0.6, 0.75], [0.59, 1.0], [0.55, 1.3], [0.5, 1.48], [0.45, 1.48], [0.45, 1.44], [0, 1.44]];
  u.lathe(prof, S, undefined, 18);
  for (const [y, r] of [[0.12, 0.535], [0.42, 0.59], [1.08, 0.59], [1.38, 0.52]]) u.add(new THREE.CylinderGeometry(r, r, 0.07, 18, 1, true), I, { pos: [0, y, 0] });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; u.box([0.015, 1.3, 0.02], paint("#3a2818", 0.9), { pos: [Math.cos(a) * 0.598, 0.75, Math.sin(a) * 0.598], rot: [0, -a / D2R, 0] }); }
  if (o.snow) capOn(u, 1.02, 1.02, 0.3, [0, 1.44, 0], { round: true, seed: 7, seg: 14 });
};
/** a slatted crate */
export const putCrate: Put = (k, m, o = {}) => {
  const u = under(k, m), B = BOARD(), s = o.size ?? 1.2, h = s * 0.85;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) u.box([0.12, h, 0.12], B, { pos: [a * (s / 2 - 0.06), h / 2, b * (s / 2 - 0.06)] });
  for (let i = 0; i < 3; i++) {
    const y = 0.12 + i * (h - 0.24) / 2;
    u.box([s, 0.2, 0.06], B, { pos: [0, y + 0.1, s / 2 - 0.03] }); u.box([s, 0.2, 0.06], B, { pos: [0, y + 0.1, -s / 2 + 0.03] });
    u.box([0.06, 0.2, s - 0.12], B, { pos: [s / 2 - 0.03, y + 0.1, 0] }); u.box([0.06, 0.2, s - 0.12], B, { pos: [-s / 2 + 0.03, y + 0.1, 0] });
  }
  for (let i = 0; i < 4; i++) u.box([s - 0.04, 0.06, s / 4 - 0.05], B, { pos: [0, h + 0.03, -s / 2 + (i + 0.5) * s / 4] });
  u.box([0.06, 0.06, s * 1.3], B, { pos: [s / 2 + 0.03, h / 2, 0], rot: [Math.atan2(h, s) / D2R, 0, 0] });
  if (o.snow) capOn(u, s + 0.06, s + 0.06, 0.26, [0, h + 0.05, 0], { seed: Math.round(s * 10), seg: 12 });
};
/** a park bench: cast-iron ends, timber slats; seat along z, facing +x */
export const putBench: Put = (k, m, o = {}) => {
  const u = under(k, m), I = IRON(), B = BOARD(), L = 3.8;
  for (const z of [-L / 2 + 0.3, L / 2 - 0.3]) {
    const e = new THREE.Shape(); // the side frame: front leg, seat bearer, raked back
    e.moveTo(0.42, 0); e.lineTo(0.3, 0); e.quadraticCurveTo(0.36, 0.7, 0.42, 1.22); e.lineTo(-0.4, 1.22); e.lineTo(-0.52, 2.5); e.lineTo(-0.64, 2.5);
    e.lineTo(-0.56, 1.3); e.quadraticCurveTo(-0.6, 0.6, -0.48, 0); e.lineTo(-0.36, 0); e.quadraticCurveTo(-0.44, 0.6, -0.4, 1.1); e.lineTo(0.3, 1.1); e.quadraticCurveTo(0.34, 0.6, 0.42, 0);
    u.add(new THREE.ExtrudeGeometry(e, { depth: 0.1, bevelEnabled: false, curveSegments: 4 }), I, { pos: [0, 0, z - 0.05] });
    u.box([0.9, 0.08, 0.14], I, { pos: [0.05, 1.0, z] });
  }
  for (let i = 0; i < 4; i++) u.box([0.2, 0.1, L], B, { pos: [0.32 - i * 0.24, 1.28, 0] }, 0.02);
  for (let i = 0; i < 3; i++) u.box([0.08, 0.2, L], B, { pos: [-0.47 - i * 0.04, 1.6 + i * 0.34, 0], rot: [0, 0, -8] }, 0.02);
  if (o.snow) {
    capOn(u, 1.0, L - 0.2, 0.22, [-0.03, 1.32, 0], { seed: 3, seg: 12 });
    capOn(u, 0.15, L - 0.1, 0.08, [-0.56, 2.38, 0], { seed: 4, seg: 8, lumpy: 0.4 });
  }
};
/** a cast-iron hand pump on a stone step against a wall (behind it, -x). The spout points +z over a stone trough that
 *  runs along the wall, the handle swings towards -z: from the wall it reaches only about 0.8 into +x */
export const putPump: Put = (k, m, o = {}) => {
  const u = under(k, m), I = IRON(), St = GRANITE();
  u.box([0.75, 0.35, 0.75], St, { pos: [0, 0.175, 0] }, 0.06);
  u.lathe([[0, 0.35], [0.3, 0.35], [0.3, 0.55], [0.22, 0.65], [0.19, 1.2], [0.22, 2.3], [0.27, 2.4], [0.27, 2.55], [0.15, 2.62], [0.17, 2.8], [0.07, 3.0], [0, 3.05]], I, undefined, 14);
  u.sphere(0.1, I, { pos: [0, 3.05, 0] }, 8, 6);
  u.tube([[0, 1.9, 0.12], [0, 1.92, 0.42], [0, 1.82, 0.68], [0, 1.6, 0.78]], 0.07, I, 10, 6);
  u.tube([[0, 2.55, -0.2], [0, 2.62, -0.5], [0, 2.4, -1.0], [0, 1.98, -1.3]], 0.045, I, 12, 5);
  u.sphere(0.07, I, { pos: [0, 1.98, -1.3] }, 6, 4);
  // the trough: a stone basin on the ground under the spout, long side along the wall
  const tz = 1.1, tw = 0.75, tl = 1.4, th = 0.75;
  u.box([tw, 0.2, tl], St, { pos: [0, 0.1, tz] });
  for (const sd of [-1, 1]) {
    u.box([0.14, th, tl], St, { pos: [sd * (tw / 2 - 0.07), th / 2, tz] }, 0.04);
    u.box([tw, th, 0.14], St, { pos: [0, th / 2, tz + sd * (tl / 2 - 0.07)] }, 0.04);
  }
  u.box([tw - 0.26, 0.04, tl - 0.26], paint("#1a2230", 0.15, 0.3), { pos: [0, th - 0.14, tz] });
  if (o.snow) {
    // the trough is full of snow, the head and the shoulder carry caps
    capOn(u, tw + 0.04, tl + 0.04, 0.3, [0, th - 0.06, tz], { seed: 8, seg: 12 });
    capOn(u, 0.58, 0.58, 0.12, [0, 2.53, 0], { round: true, seed: 9, seg: 12 });
    capOn(u, 0.24, 0.24, 0.12, [0, 3.08, 0], { round: true, seed: 10, seg: 10 });
  }
};
/** a two-wheeled hand cart with sacks, shafts down to the ground towards -x */
export const putCart: Put = (k, m, o = {}) => {
  const u = under(k, m), B = BOARD(), I = IRON(), W = 1.7, L = 2.6, axY = 0.85;
  const sack = cached("sack", () => new THREE.MeshStandardMaterial({ color: "#b8a27a", roughness: 0.95 }));
  for (const sd of [-1, 1]) {
    const z = sd * (W / 2 + 0.18);
    u.add(new THREE.TorusGeometry(0.8, 0.06, 6, 20), I, { pos: [0.2, axY, z] });
    u.add(new THREE.TorusGeometry(0.74, 0.07, 6, 20), B, { pos: [0.2, axY, z] });
    u.cyl(0.14, 0.14, 0.24, B, { pos: [0.2, axY, z], rot: [90, 0, 0] }, 10);
    for (let i = 0; i < 10; i++) u.box([0.06, 1.4, 0.06], B, { pos: [0.2, axY, z], rot: [0, 0, i * 18] });
  }
  u.cyl(0.06, 0.06, W + 0.6, I, { pos: [0.2, axY, 0], rot: [90, 0, 0] }, 6);
  // the bed tilts down to the shafts' ends on the ground
  const tilt = 12, bed = new THREE.Matrix4().makeTranslation(0.2, axY + 0.25, 0).multiply(new THREE.Matrix4().makeRotationZ(tilt * D2R));
  const b = under(k, m.clone().multiply(bed));
  b.box([L, 0.1, W], B, { pos: [-0.3, 0, 0] });
  for (const sd of [-1, 1]) { b.box([L, 0.5, 0.08], B, { pos: [-0.3, 0.3, sd * (W / 2 - 0.04)] }); b.box([L + 1.6, 0.12, 0.12], B, { pos: [-0.9, -0.12, sd * (W / 2 - 0.2)] }); }
  b.box([0.08, 0.5, W], B, { pos: [0.98, 0.3, 0] });
  for (const [x, z, s] of [[0.4, -0.4, 1], [0.35, 0.4, 0.9], [-0.5, 0, 1.05], [-0.1, -0.2, 0.85]] as [number, number, number][]) {
    b.sphere(0.45 * s, sack, { pos: [x, 0.45 * s, z], scale: [1.1, 0.75, 0.8] }, 8, 6);
    if (o.snow) capOn(b, 0.8 * s, 0.6 * s, 0.2, [x, 0.72 * s, z], { round: true, seed: Math.round(x * 10 + z * 7), seg: 12 });
  }
  if (o.snow) {
    capOn(b, L - 0.2, W - 0.2, 0.14, [-0.3, 0.05, 0], { seed: 12, seg: 12, lumpy: 0.4 });
    for (const sd of [-1, 1]) capOn(b, L, 0.13, 0.07, [-0.3, 0.55, sd * (W / 2 - 0.04)], { seed: 13 + sd, seg: 8, lumpy: 0.4 });
  }
};
/** a well-head: round stone wall, two posts and a little tiled roof, a winch and bucket */
export const putWell: Put = (k, m, o = {}) => {
  const u = under(k, m), St = stone("#9a968e", "#5e5a54", { cells: 10, scale: 4, seed: 51 }), B = BOARD(), I = IRON();
  u.lathe([[1.0, 0], [1.25, 0], [1.25, 1.2], [1.35, 1.25], [1.35, 1.4], [1.0, 1.4], [1.0, 0.2]], St, undefined, 20);
  u.add(new THREE.CircleGeometry(1.0, 20), paint("#0e1016", 0.2, 0.3), { pos: [0, 0.9, 0], rot: [-90, 0, 0] });
  for (const sd of [-1, 1]) u.box([0.22, 2.6, 0.22], B, { pos: [0, 2.6, sd * 1.15] });
  u.cyl(0.12, 0.12, 2.5, B, { pos: [0, 2.9, 0], rot: [90, 0, 0] }, 8);
  u.tube([[0, 2.9, 1.3], [0.3, 2.9, 1.35], [0.3, 2.6, 1.4]], 0.035, I, 6, 4);
  u.cyl(0.02, 0.02, 1.0, paint("#a8946a", 0.9), { pos: [0, 2.35, 0] }, 4);
  u.lathe([[0, 0], [0.22, 0], [0.26, 0.4], [0.24, 0.4], [0.2, 0.04], [0, 0.04]], B, { pos: [0, 1.6, 0] }, 10);
  const pal = HOUSE_PALETTES[0], T = tilesOwnUv(pal);
  for (const sd of [-1, 1]) {
    const g = new THREE.BoxGeometry(2.9, 0.14, 1.2), p = g.getAttribute("position"), uv = g.getAttribute("uv");
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 6, p.getZ(i) / 6);
    u.add(g, T, { pos: [0, 4.15, sd * 0.5], rot: [sd * 32, 90, 0] });
    if (o.snow) u.add(snowMound(3.0, 1.3, 0.3, { seed: 14 + sd, seg: 14 }).clone().translate(0, 0.06, 0.02 * sd), SNOW(), { pos: [0, 4.15, sd * 0.5], rot: [sd * 32, 90, 0] });
  }
  if (o.snow) u.add(new THREE.TorusGeometry(1.17, 0.18, 6, 28), SNOW(), { pos: [0, 1.43, 0], rot: [90, 0, 0], scale: [1, 1, 0.6] });
};
const reg = (name: string, put: Put) => models.add(name, (p) => { const k = new Kit(); put(k, new THREE.Matrix4(), p); return { object: k.build(name) }; });
reg("lampPost", putLampPost); reg("barrel", putBarrel); reg("crate", putCrate); reg("bench", putBench); reg("pump", putPump); reg("handcart", putCart); reg("well", putWell);
