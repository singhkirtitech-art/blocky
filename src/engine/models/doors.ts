// The street door that the blue kids freeze shut (and the dark wind slides under), the ice that grows over it, the
// frost patches that spread on the cobbles, and lanterns (the lit wall lantern by the door; Grandma's closed lantern).
// Local frame of the door and its ice: the wall face is the plane z = 0 facing +Z, the door is centred on x = 0 and the
// ground is y = 0. In the street the wall faces +X: place both at [-9.9, 0, -12] with rotY 90.
import * as THREE from "three";
import { rng } from "../core/rng";
import { makeCanvas, toTexture } from "../tex/textures";
import { noiseField, reliefMaterial, type Field } from "../tex/relief";
import { Kit, type V3 } from "./kit";
import { glow, metal, paint, plaster, stone, wax, wood } from "./mats";
import { basis, coilPoints, planarUv, taperTube } from "./nature";
import { models, type Built } from "./registry";

const cache = new Map<string, THREE.Material>();
const once = <M extends THREE.Material>(key: string, make: () => M): M => (cache.get(key) as M) ?? (cache.set(key, make()).get(key) as M);

/** wood with its grain running up the part (the kit's world UVs put the grain along x on walls; planks stand upright) */
const vwood = (color: string, o: Parameters<typeof wood>[1] = {}) => once(`vwood ${color} ${JSON.stringify(o)}`, () => {
  const m = (wood(color, o) as THREE.MeshStandardMaterial).clone();
  for (const key of ["map", "normalMap", "roughnessMap"] as const) {
    const t = m[key]; if (!t) continue;
    const c = t.clone(); c.rotation = Math.PI / 2; c.needsUpdate = true; m[key] = c;
  }
  return m;
});
/** dressed stone (door surround, step, plinth): fine-grained, no courses */
const dressed = (color: string, seed = 41) => plaster(color, { dark: "#" + new THREE.Color(color).multiplyScalar(0.72).getHexString(), scale: 2.2, seed, rough: 0.88 });
const IRON = () => metal("#2a2a30", 0.5, 0.65);

/** annular sector (an arch stone) between radii r0 and r1, angles a0..a1 (radians, counter-clockwise from +x) */
const sector = (r0: number, r1: number, a0: number, a1: number) => {
  const s = new THREE.Shape();
  s.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0); s.lineTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
  s.absarc(0, 0, r1, a0, a1, false); s.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0); s.absarc(0, 0, r0, a1, a0, true);
  return s;
};

// ---------------------------------------------------------------- lantern
export type LanternParams = {
  /** a lit lantern: warm glass and a burning candle; false: dark smoked glass */ lit?: boolean;
  /** body width and glass height (Grandma's: 0.62 x 1.05) */ width?: number; height?: number;
  /** "wall": hangs from a scrolled iron bracket fixed to a wall behind it (-Z); "stand": stands on its base */ mount?: "wall" | "stand";
  /** candle wax colour (black for Grandma's) */ wax?: string;
  /** thin slits of light under the roof, as on the lantern Grandma carries */ slits?: boolean;
  /** a point light inside (intensity; 0 = none) */ light?: number;
  glass?: string;
};
/** a lantern: moulded base on little feet, four corner posts framing glass panes, a candle inside, a hipped roof with
 *  a vented chimney cap and a carrying ring. Built into kit `k` with its base at `at`. Returns the flame point. */
const lanternParts = (k: Kit, at: V3, p: LanternParams) => {
  const W = p.width ?? 0.62, Hg = p.height ?? 1.05, lit = p.lit ?? true, I = IRON(), hw = W / 2, [x0, y0, z0] = at;
  const P = (x: number, y: number, z: number): V3 => [x0 + x, y0 + y, z0 + z];
  // base: a stepped, moulded tray on four ball feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.sphere(0.035, I, { pos: P(sx * (hw - 0.04), 0.03, sz * (hw - 0.04)) }, 8, 6);
  k.box([W + 0.04, 0.05, W + 0.04], I, { pos: P(0, 0.08, 0) }, 0.015);
  k.box([W - 0.02, 0.05, W - 0.02], I, { pos: P(0, 0.125, 0) }, 0.012);
  const g0 = 0.15, g1 = g0 + Hg;
  // the candle inside, on a little cup
  const cw = p.wax ?? (lit ? "#efe6d2" : "#2a2430"), ch = Hg * 0.5, cr = W * 0.13;
  k.cyl(cr * 1.3, cr * 1.5, 0.05, I, { pos: P(0, g0 + 0.025, 0) }, 12);
  k.lathe([[0, 0], [cr, 0], [cr * 0.98, ch - 0.03], [cr * 0.85, ch], [cr * 0.4, ch - 0.02], [0, ch - 0.025]], wax(cw), { pos: P(0, g0 + 0.05, 0) }, 14);
  k.cyl(0.008, 0.008, 0.06, paint("#141010", 0.9), { pos: P(0, g0 + 0.05 + ch + 0.01, 0) }, 4);
  const flame = P(0, g0 + 0.05 + ch + 0.08, 0);
  if (lit) {
    k.lathe([[0, 0], [0.035, 0.025], [0.04, 0.06], [0.025, 0.11], [0, 0.16]], glow("#ffd27a", 1.6), { pos: P(0, g0 + 0.05 + ch + 0.02, 0) }, 10);
    k.sphere(0.16, glass_("#ffcf80", 0.18, 1.2), { pos: [flame[0], flame[1] - 0.02, flame[2]], scale: [1, 1.3, 1] }, 12, 8); // the glow filling the glass
  }
  // glass panes and the posts between them
  const G = lit ? glass_(p.glass ?? "#ffe6b0", 0.32, 0.55) : glass_(p.glass ?? "#2a2620", 0.88, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, cx = Math.sin(a) * (hw - 0.03), cz = Math.cos(a) * (hw - 0.03);
    k.box([W - 0.08, Hg - 0.02, 0.012], G, { pos: P(cx, (g0 + g1) / 2, cz), rot: [0, (a * 180) / Math.PI, 0] });
    // a thin glazing bar across the middle of each pane
    k.box([W - 0.08, 0.025, 0.02], I, { pos: P(Math.sin(a) * (hw - 0.02), g0 + Hg * 0.55, Math.cos(a) * (hw - 0.02)), rot: [0, (a * 180) / Math.PI, 0] }, 0.006);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box([0.05, Hg + 0.04, 0.05], I, { pos: P(sx * (hw - 0.025), (g0 + g1) / 2, sz * (hw - 0.025)) }, 0.01);
  // top frame, hipped roof, vent cap, ring
  k.box([W + 0.05, 0.05, W + 0.05], I, { pos: P(0, g1 + 0.025, 0) }, 0.012);
  if (p.slits ?? !lit) {
    const sl = glow("#fff1d0", 1.0);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; k.box([W * 0.58, 0.035, 0.012], sl, { pos: P(Math.sin(a) * (hw + 0.027), g1 + 0.075, Math.cos(a) * (hw + 0.027)), rot: [0, (a * 180) / Math.PI, 0] }); }
  }
  k.box([W + 0.02, 0.04, W + 0.02], I, { pos: P(0, g1 + 0.1, 0) }, 0.01);
  k.add(new THREE.ConeGeometry(hw * 1.45, W * 0.55, 4, 1), I, { pos: P(0, g1 + 0.12 + W * 0.275, 0), rot: [0, 45, 0] });
  k.cyl(0.07, 0.09, 0.1, I, { pos: P(0, g1 + 0.12 + W * 0.5, 0) }, 10);
  k.lathe([[0, 0], [0.13, 0], [0.11, 0.03], [0.05, 0.06], [0, 0.065]], I, { pos: P(0, g1 + 0.17 + W * 0.5, 0) }, 12);
  k.add(new THREE.TorusGeometry(0.1, 0.018, 6, 16), I, { pos: P(0, g1 + 0.33 + W * 0.5, 0) });
  if (p.light) {
    const L = new THREE.PointLight(lit ? "#ffc070" : "#c8b8ff", p.light, 9, 2); L.position.set(...flame); k.keep(L);
  }
  return { flame, top: P(0, g1 + 0.43 + W * 0.5, 0) };
};
const glass_ = (color: string, opacity: number, glowK: number) => once(`lglass ${color} ${opacity} ${glowK}`, () => new THREE.MeshStandardMaterial({
  color, roughness: 0.1, metalness: 0.1, transparent: true, opacity, depthWrite: false, emissive: new THREE.Color(color), emissiveIntensity: glowK }));

/** a lantern on its own: Grandma's closed iron lantern (lit: false, black wax) or a lit one. Origin: the base centre. */
export const lanternModel = (p: LanternParams, _seed: number): Built => {
  const k = new Kit();
  if (p.mount === "wall") {
    const W = p.width ?? 0.62, Hg = p.height ?? 1.05, drop = Hg + 0.6 + W * 0.5;
    const { flame } = lanternParts(k, [0, -drop, 0], p);
    wallBracket(k, [0, 0, 0]);
    return { object: k.build("lantern"), anchors: { flame } };
  }
  const { flame } = lanternParts(k, [0, 0, 0], p);
  return { object: k.build("lantern"), anchors: { flame } };
};
/** a scrolled iron bracket: wall plate at z = -0.75 behind `at`, arm out to `at` where the lantern's ring hangs */
const wallBracket = (k: Kit, at: V3) => {
  const I = IRON(), [x, y, z] = at, back = z - 0.75;
  k.box([0.26, 0.6, 0.04], I, { pos: [x, y - 0.12, back + 0.02] }, 0.012);
  for (const dy of [0.08, -0.32]) k.sphere(0.03, I, { pos: [x, y + dy, back + 0.05], scale: [1, 1, 0.6] }, 8, 6);
  k.tube([[x, y + 0.08, back + 0.04], [x, y + 0.1, back + 0.4], [x, y + 0.06, z + 0.02], [x, y - 0.02, z + 0.06]], 0.028, I, undefined, 20, 6); // arm
  k.tube([[x, y - 0.38, back + 0.04], [x, y - 0.2, back + 0.25], [x, y + 0.02, back + 0.55]], 0.022, I, undefined, 14, 6);          // brace
  k.add(taperTube(coilPoints([x, y + 0.1, back + 0.42], [0, 1, 0.2], 0.25, 1.4, 0.09, 3), () => 0.016, 24, 5), I);                 // scrolls
  k.add(taperTube(coilPoints([x, y - 0.16, back + 0.3], [0, -1, 0.3], 0.22, 1.3, 0.08, 4), () => 0.016, 24, 5), I);
  k.add(new THREE.TorusGeometry(0.05, 0.012, 5, 12), I, { pos: [x, y - 0.07, z + 0.06], rot: [0, 90, 0] }); // hook eye
};
models.add("wallLantern", (p, seed) => lanternModel(p as LanternParams, seed));

/** warm light fanning out over the step from the gap under the door (additive, fades to nothing) */
const spillMat = () => once("doorSpill", () => {
  const W = 256, H = 128, { canvas, ctx } = makeCanvas(W, H);
  // bright along the door's edge (the canvas top), fading out over the step, soft at both ends
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "rgba(255,180,100,0.55)"); g.addColorStop(0.3, "rgba(255,160,80,0.22)"); g.addColorStop(1, "rgba(255,140,60,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "destination-in";
  const e = ctx.createLinearGradient(0, 0, W, 0);
  e.addColorStop(0, "rgba(0,0,0,0)"); e.addColorStop(0.15, "rgba(0,0,0,1)"); e.addColorStop(0.85, "rgba(0,0,0,1)"); e.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = e; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "source-over";
  return new THREE.MeshBasicMaterial({ map: toTexture(canvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
});

// ---------------------------------------------------------------- the street door
export type StreetDoorParams = {
  /** door leaf colour (stained oak) */ wood?: string;
  /** wall stone light and dark */ wall?: string; wallDark?: string;
  /** surround stone */ dressing?: string;
  /** the fanlight's glow strength and the light under the door (0 = dark house) */ glowing?: number;
  /** the wall lantern: point light intensity (0 = lantern unlit, no light) */ lamp?: number;
};
/** a plank door with iron strap hinges, nail studs, a ring handle and keyhole, in a wooden frame under a glazed
 *  sunburst fanlight; a dressed-stone surround of alternating jamb blocks and an arch of voussoirs with a keystone;
 *  a worn threshold step with a gap under the door (warm light shows through it); a wall section 9 wide x 9 high
 *  of rubble stone with a plinth and string course; a lit lantern on a scrolled bracket; a boot scraper.
 *  Origin: the ground at the door's centre on the wall face; the wall face looks along +Z. */
export const streetDoorModel = (p: StreetDoorParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed);
  const WALL = stone(p.wall ?? "#7c808e", p.wallDark ?? "#4a4e5c", { cells: 9, scale: 7, seed: 31, strength: 2.5 });
  const DS = dressed(p.dressing ?? "#a6a298"), DS2 = dressed("#9a968c", 43);
  const LEAF = [vwood(p.wood ?? "#6a4428", { dark: "#3a2414", scale: 3, seed: 3 }), vwood("#634026", { dark: "#36200f", scale: 3, seed: 4 })];
  const FRAME = vwood("#4a2e1c", { dark: "#2a180c", scale: 3, seed: 5 }), I = IRON();
  const OW = 2.6, OH = 4.95, AR = OW / 2, step = 0.24, gapTop = step + 0.14, leafTop = 4.75, zLeaf = -0.3;
  // ---- the wall section with a round-headed opening down to the ground
  const outline = new THREE.Shape(); outline.moveTo(-4.5, 0); outline.lineTo(4.5, 0); outline.lineTo(4.5, 9); outline.lineTo(-4.5, 9); outline.lineTo(-4.5, 0);
  const hole = new THREE.Path(); hole.moveTo(-AR, 0.001); hole.lineTo(-AR, OH); hole.absarc(0, OH, AR, Math.PI, 0, true); hole.lineTo(AR, 0.001); hole.lineTo(-AR, 0.001);
  outline.holes.push(hole);
  k.extrude(outline, 0.8, WALL, { pos: [0, 0, -0.8] }, 0, 24);
  // inside the house: a dark lobby behind the door, and warm light showing under it
  k.box([OW + 0.2, OH + AR, 0.05], paint("#0b090c", 1), { pos: [0, (OH + AR) / 2, -0.78] });
  const warm = p.glowing ?? 1;
  if (warm > 0) {
    k.box([OW - 0.3, gapTop - step + 0.02, 0.02], glow("#ffb45a", 1.3 * warm), { pos: [0, (step + gapTop) / 2, -0.62] });
    // the light spilling out under the door onto the step: a warm fan on the stone
    k.add(new THREE.PlaneGeometry(OW, 0.9), spillMat(), { pos: [0, step + 0.006, 0.15], rot: [-90, 0, 0] });
  }
  // ---- plinth and string course, stopped either side of the door
  for (const s of [-1, 1]) {
    const x0 = s * 2.3, x1 = s * 4.5, cx = (x0 + x1) / 2, w = Math.abs(x1 - x0);
    k.box([w, 0.55, 0.16], DS2, { pos: [cx, 0.275, 0.06] }, 0.02);
    k.box([w, 0.08, 0.2], DS2, { pos: [cx, 0.57, 0.05] }, 0.03); // chamfered weathering on top
  }
  k.box([9, 0.24, 0.2], DS2, { pos: [0, 7.45, 0.08] }, 0.03);
  k.box([9, 0.1, 0.12], DS2, { pos: [0, 7.29, 0.05] }, 0.02);
  k.box([9, 0.3, 0.3], DS2, { pos: [0, 8.85, 0.12] }, 0.04);
  // ---- threshold: a worn stone step under the door, running out into the street, and a sill inside the opening
  k.box([3.5, step, 1.15], DS, { pos: [0, step / 2, 0.3] }, 0.05);
  k.box([2.2, 0.02, 0.5], dressed("#b2aea4", 45), { pos: [0, step + 0.003, 0.25] }, 0.01); // the hollow worn by feet, paler
  // ---- the dressed surround: alternating long and short jamb blocks, impost blocks, voussoirs and a keystone
  const blocks = 7, bh = (OH - 0.24 - step) / blocks;
  for (const s of [-1, 1]) for (let i = 0; i < blocks; i++) {
    const w = i % 2 ? 0.48 : 0.78, y = step + bh * (i + 0.5);
    k.box([w, bh - 0.04, 0.14], DS, { pos: [s * (AR + w / 2), y, 0.05] }, 0.035);
  }
  for (const s of [-1, 1]) { // imposts: a moulded block at the springing of the arch
    k.box([0.9, 0.24, 0.22], DS, { pos: [s * (AR + 0.38), OH - 0.12, 0.08] }, 0.03);
    k.box([0.96, 0.06, 0.26], DS, { pos: [s * (AR + 0.38), OH + 0.03, 0.09] }, 0.02);
  }
  const nv = 9, R0 = AR, R1 = AR + 0.62;
  for (let i = 0; i < nv; i++) {
    if (i === (nv - 1) / 2) continue;
    const a0 = Math.PI - (i / nv) * Math.PI - 0.012, a1 = Math.PI - ((i + 1) / nv) * Math.PI + 0.012;
    k.extrude(sector(R0, R1 + (i % 2 ? 0 : 0.1), a1, a0), 0.12, DS, { pos: [0, OH, 0.0] }, 0.02, 6);
  }
  // keystone: taller, standing proud, with a sunk panel
  const ka = Math.PI / 2, kw = Math.PI / nv / 2 + 0.03;
  const key = new THREE.Shape(); key.moveTo(Math.cos(ka + kw) * R0, Math.sin(ka + kw) * R0); key.lineTo(-0.36, R1 + 0.42); key.lineTo(0.36, R1 + 0.42);
  key.lineTo(Math.cos(ka - kw) * R0, Math.sin(ka - kw) * R0); key.lineTo(Math.cos(ka + kw) * R0, Math.sin(ka + kw) * R0);
  k.extrude(key, 0.2, DS, { pos: [0, OH, 0.0] }, 0.025, 4);
  k.box([0.3, 0.36, 0.04], DS2, { pos: [0, OH + R1 + 0.05, 0.24] }, 0.015);
  // ---- door frame: jambs, head transom, the fanlight's arched frame
  for (const s of [-1, 1]) k.box([0.14, OH - step, 0.24], FRAME, { pos: [s * (AR - 0.07), (OH + step) / 2, zLeaf - 0.06] }, 0.02);
  k.box([OW, 0.2, 0.26], FRAME, { pos: [0, leafTop + 0.1, zLeaf - 0.04] }, 0.025);
  k.extrude(sector(AR - 0.14, AR, 0, Math.PI), 0.22, FRAME, { pos: [0, OH, zLeaf - 0.18] }, 0.015, 20);
  // ---- fanlight: warm glass behind sunburst glazing bars and a half-round hub
  k.add(new THREE.CircleGeometry(AR - 0.1, 32, 0, Math.PI), glow("#ffc46e", 1.05 * Math.max(0.15, warm)), { pos: [0, OH, zLeaf - 0.12] });
  k.extrude(sector(0.22, 0.32, 0, Math.PI), 0.06, FRAME, { pos: [0, OH, zLeaf - 0.08] }, 0.01, 12);
  k.add(new THREE.CircleGeometry(0.22, 16, 0, Math.PI), FRAME, { pos: [0, OH, zLeaf - 0.03] });
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI, len = AR - 0.14 - 0.3;
    k.box([len, 0.045, 0.06], FRAME, { pos: [Math.cos(a) * (0.3 + len / 2), OH + Math.sin(a) * (0.3 + len / 2), zLeaf - 0.08], rot: [0, 0, (a * 180) / Math.PI] }, 0.01);
  }
  // ---- the door leaf: six upright planks with rounded edges (the grooves between them read as joints)
  const lw = OW - 0.28, n = 6, pw = lw / n, lh = leafTop - gapTop;
  for (let i = 0; i < n; i++) {
    const x = -lw / 2 + pw * (i + 0.5);
    k.box([pw - 0.006, lh - (r() * 0.02), 0.14], LEAF[i % 2], { pos: [x, gapTop + lh / 2, zLeaf - 0.07] }, 0.022);
  }
  // strap hinges on the left, ending in spear points, held by domed nails; pintle knuckles on the frame
  const strap = new THREE.Shape(), L0 = -lw / 2 - 0.08, L1 = 0.55;
  strap.moveTo(L0, -0.075); strap.lineTo(L1, -0.075); strap.quadraticCurveTo(L1 + 0.12, -0.16, L1 + 0.2, -0.13); strap.lineTo(L1 + 0.42, 0);
  strap.lineTo(L1 + 0.2, 0.13); strap.quadraticCurveTo(L1 + 0.12, 0.16, L1, 0.075); strap.lineTo(L0, 0.075); strap.lineTo(L0, -0.075);
  const hingeY = [gapTop + 0.6, leafTop - 0.62];
  for (const y of hingeY) {
    k.extrude(strap, 0.025, I, { pos: [0, y, zLeaf] }, 0.008, 6);
    k.cyl(0.055, 0.055, 0.36, I, { pos: [L0 - 0.02, y, zLeaf + 0.02] }, 10);
    for (let j = 0; j < 5; j++) k.sphere(0.032, I, { pos: [L0 + 0.15 + j * ((L1 - L0) / 5), y, zLeaf + 0.04], scale: [1, 1, 0.55] }, 8, 5);
  }
  // nails where the ledges behind hold the planks: a pair per plank, three rows
  const rows = [hingeY[0], (hingeY[0] + hingeY[1]) / 2, hingeY[1]];
  for (const y of rows) for (let i = 0; i < n; i++) {
    const x = -lw / 2 + pw * (i + 0.5);
    if (x < L1 + 0.3 && y !== rows[1]) continue; // the straps carry their own nails
    for (const dy of [-0.06, 0.06]) k.sphere(0.03, I, { pos: [x + (i % 2 ? 0.04 : -0.04), y + dy, zLeaf + 0.012], scale: [1, 1, 0.55] }, 8, 5);
  }
  // ring handle: a rose with a pivot, the ring hanging down; keyhole escutcheon below
  const hx = lw / 2 - 0.36, hy = 2.45;
  k.lathe([[0, 0], [0.13, 0], [0.12, 0.025], [0.07, 0.045], [0.04, 0.07], [0, 0.075]], I, { pos: [hx, hy, zLeaf], rot: [90, 0, 0] }, 16);
  k.cyl(0.025, 0.025, 0.1, I, { pos: [hx, hy - 0.02, zLeaf + 0.09], rot: [0, 0, 90] }, 8);
  k.add(new THREE.TorusGeometry(0.17, 0.026, 8, 24), I, { pos: [hx, hy - 0.19, zLeaf + 0.1], rot: [-14, 0, 0] });
  const esc = new THREE.Shape(); esc.moveTo(-0.07, -0.13); esc.lineTo(0.07, -0.13); esc.quadraticCurveTo(0.1, 0, 0.07, 0.13); esc.lineTo(-0.07, 0.13); esc.quadraticCurveTo(-0.1, 0, -0.07, -0.13);
  k.extrude(esc, 0.012, metal("#a88a48", 0.35, 0.8), { pos: [hx, hy - 0.62, zLeaf] }, 0.006, 6);
  k.box([0.03, 0.08, 0.02], paint("#050405", 1), { pos: [hx, hy - 0.64, zLeaf + 0.015] });
  k.cyl(0.026, 0.026, 0.02, paint("#050405", 1), { pos: [hx, hy - 0.59, zLeaf + 0.015], rot: [90, 0, 0] }, 10);
  // ---- the wall lantern on a scrolled bracket, to the right of the surround
  const lampX = 2.95, armY = 6.25, lamp = p.lamp ?? 4;
  wallBracket(k, [lampX, armY, 0.75]);
  const lw2 = 0.5, lh2 = 0.8;
  lanternParts(k, [lampX, armY - 0.07 - (0.43 + lw2 * 0.5) - lh2 - 0.15, 0.75], { lit: true, width: lw2, height: lh2, light: lamp });
  // ---- a boot scraper set into the plinth left of the step
  const bx = -2.15;
  for (const s of [-1, 1]) k.add(taperTube([[bx + s * 0.22, 0, 0.22], [bx + s * 0.22, 0.32, 0.24], [bx + s * 0.3, 0.46, 0.2], [bx + s * 0.36, 0.4, 0.12]], () => 0.025, 14, 6), I);
  k.box([0.46, 0.06, 0.015], I, { pos: [bx, 0.28, 0.23] }, 0.005);
  return { object: k.build("streetDoor"), anchors: { handle: [hx, hy, zLeaf + 0.1], gap: [0, (step + gapTop) / 2, zLeaf], lamp: [lampX, armY - 0.8, 0.75] } };
};
models.add("streetDoor", (p, seed) => streetDoorModel(p as StreetDoorParams, seed));

// ---------------------------------------------------------------- ice
/** clear blue ice with a web of bright cracks (normal + emissive map), for sheets and plates; UVs: 3 studs a tile */
const iceSheetMat = (opacity = 0.5, glowK = 0.35) => once(`icesheet ${opacity} ${glowK}`, () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(91);
  ctx.fillStyle = "#3a5a74"; ctx.fillRect(0, 0, S, S);
  const height: Field = noiseField(S, 92, 6, 4);
  for (let i = 0; i < S * S; i++) height.data[i] = 0.6 + 0.4 * height.data[i];
  const crack = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    let cx = x, cy = y;
    ctx.lineWidth = w; ctx.strokeStyle = "#e8f8ff"; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(cx, cy);
    const steps = Math.ceil(len / 12);
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.7; cx += Math.cos(a) * 12; cy += Math.sin(a) * 12; ctx.lineTo(cx, cy);
      const px = ((Math.round(cx) % S) + S) % S, py = ((Math.round(cy) % S) + S) % S;
      for (let d = -1; d <= 1; d++) { const q = ((py + d + S) % S) * S + px; height.data[q] = 0.15; }
      if (depth > 0 && r() < 0.12) crack(cx, cy, a + (r() < 0.5 ? 1 : -1) * (0.6 + r() * 0.6), len * 0.45, w * 0.6, depth - 1);
    }
    ctx.stroke();
  };
  for (let i = 0; i < 14; i++) crack(r() * S, r() * S, r() * 6.3, 120 + r() * 220, 1.6 + r() * 1.6, 2);
  ctx.globalAlpha = 1;
  const m = reliefMaterial(canvas, height, { repeat: [1 / 3, 1 / 3], strength: 2.2, cavity: 0, roughness: 0.12 });
  m.emissiveMap = m.map; m.emissive = new THREE.Color("#9fd8ff"); m.emissiveIntensity = glowK;
  m.map = null; m.color = new THREE.Color("#bfe6ff"); m.metalness = 0.1; m.roughness = 1;
  m.transparent = true; m.opacity = opacity; m.depthWrite = false; m.side = THREE.DoubleSide;
  return m;
});
/** clear and frosted crystal ice for shards and spikes */
const crystalMat = (color: string, opacity: number, glowK: number) => once(`crystal ${color} ${opacity} ${glowK}`, () => new THREE.MeshStandardMaterial({
  color, roughness: 0.06, metalness: 0.15, transparent: true, opacity, depthWrite: false, flatShading: true, emissive: new THREE.Color(color), emissiveIntensity: glowK }));
const iceClear = () => crystalMat("#8cc8f0", 0.55, 0.3);
const iceFrost = () => crystalMat("#cfeaff", 0.8, 0.28);

/** one ice crystal: a hexagonal prism with a pyramid point, `len` long, `rad` across, standing on the origin along +Y */
const crystalGeo = (rad: number, len: number, sides = 6) =>
  new THREE.LatheGeometry([[0, -0.02], [rad * 0.8, 0], [rad, len * 0.12], [rad * 0.92, len * 0.72], [0, len]].map(([a, b]) => new THREE.Vector2(a, b)), sides);
/** a cluster of crystals radiating from `at` around direction `dir` (spread in radians) */
const cluster = (k: Kit, r: () => number, at: V3, dir: V3, n: number, len: number, rad: number, spread = 0.9) => {
  const d0 = new THREE.Vector3(...dir).normalize();
  for (let i = 0; i < n; i++) {
    const d = d0.clone().add(new THREE.Vector3((r() - 0.5) * 2 * spread, (r() - 0.5) * 2 * spread, (r() - 0.5) * 2 * spread)).normalize();
    const L = len * (0.45 + r() * 0.75), R = rad * (0.6 + r() * 0.6);
    const m = basis(at, d, [r() - 0.5, r() - 0.5, r() - 0.5]).multiply(new THREE.Matrix4().makeScale(1, 1, 0.65 + r() * 0.35));
    k.add(crystalGeo(R, L), r() < 0.5 ? iceClear() : iceFrost(), m);
  }
};
/** a jagged outline around a rectangle (x0..x1, y0..y1): points every `step`, pushed in and out at random */
const jagged = (x0: number, x1: number, y0: number, y1: number, step: number, amp: number, r: () => number, bottomAmp = amp) => {
  const s = new THREE.Shape(), pts: [number, number][] = [];
  const edge = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number, a: number) => {
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 0; i < n; i++) { const t = i / n, o = (i % 2 ? 1 : -0.4) * a * (0.4 + r() * 0.6); pts.push([ax + (bx - ax) * t + nx * o, ay + (by - ay) * t + ny * o]); }
  };
  edge(x0, y0, x1, y0, 0, -1, bottomAmp); edge(x1, y0, x1, y1, 1, 0, amp); edge(x1, y1, x0, y1, 0, 1, amp); edge(x0, y1, x0, y0, -1, 0, amp);
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.lineTo(pts[0][0], pts[0][1]);
  return s;
};
export type DoorIceParams = { /** how far the ice reaches up (studs) */ height?: number };
/** ice grown over the street door: a cracked, glowing sheet filling the doorway (stopping short of the gap under the
 *  door), overlapping plates over the jambs and arch, clusters of hexagonal crystals bursting out of the corners and
 *  edges, icicles hanging from the imposts and arch, rime on the step. Same local frame as streetDoor (origin on the
 *  ground at the door's centre on the wall face), so it grows out of the threshold when scaled up from 0. */
export const doorIceModel = (p: DoorIceParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), top = p.height ?? 5.6, AR = 1.3, OH = 4.95, step = 0.24, zLeaf = -0.3;
  // the door encased: three overlapping slabs of clear ice at different depths and tilts, edges ragged, the lowest
  // edge hanging in points just above the gap under the door
  k.extrude(jagged(-1.42, 1.42, 0.43, top - 0.3, 0.32, 0.1, r, 0.04), 0.16, iceSheetMat(0.34, 0.32), { pos: [0, 0, zLeaf + 0.01] }, 0.05, 2);
  k.extrude(jagged(-1.2, 0.95, 0.62, top - 1.3, 0.45, 0.16, r, 0.1), 0.12, iceSheetMat(0.3, 0.3), { pos: [0.1, 0, zLeaf + 0.24], rot: [4, -5, 2] }, 0.05, 2);
  k.extrude(jagged(-0.7, 1.25, 2.2, top - 0.6, 0.5, 0.18, r, 0.12), 0.1, iceSheetMat(0.3, 0.3), { pos: [-0.05, 0, zLeaf + 0.4], rot: [-3, 6, -3] }, 0.05, 2);
  // angular shards crusting the jamb blocks and the arch stones: random flat polygons, tilted
  const shardShape = (w: number, h: number) => {
    const s = new THREE.Shape(), n = 5 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r() * 0.5, rr = 0.6 + r() * 0.4; const x = Math.cos(a) * w * rr, y = Math.sin(a) * h * rr; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
    s.closePath(); return s;
  };
  for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 1 : -1, onArch = i >= 13, a = Math.PI * (0.06 + r() * 0.88);
    const pos: V3 = onArch ? [Math.cos(a) * (AR + 0.32), OH + Math.sin(a) * (AR + 0.32), 0.2] : [side * (AR + 0.2 + r() * 0.5), step + 0.2 + r() * (OH - 0.5), 0.2];
    k.extrude(shardShape(0.16 + r() * 0.2, 0.16 + r() * 0.24), 0.05, r() < 0.65 ? iceClear() : iceFrost(), { pos, rot: [(r() - 0.5) * 50, (r() - 0.5) * 60, r() * 360] }, 0.02, 1);
  }
  // crystals all down both jambs, pointing out and forward
  for (const s2 of [-1, 1]) for (let y = step + 0.3; y < OH; y += 0.38) cluster(k, r, [s2 * (AR + 0.1), y + r() * 0.2, 0.18], [s2 * 0.9, (r() - 0.4) * 0.6, 0.8], 2, 0.75, 0.09, 0.4);
  // big clusters bursting from the bottom corners, the arch shoulders and the crown; smaller ones on the face
  const spots: [V3, V3, number, number, number][] = [
    [[-1.5, 0.45, 0.2], [-0.9, 0.6, 0.6], 11, 1.3, 0.15], [[1.5, 0.45, 0.2], [0.9, 0.6, 0.6], 11, 1.3, 0.15],
    [[-1.5, 4.9, 0.2], [-0.8, 0.5, 0.7], 9, 1.2, 0.13], [[1.5, 4.9, 0.2], [0.8, 0.5, 0.7], 9, 1.2, 0.13],
    [[0, OH + AR + 0.5, 0.2], [0, 1, 0.6], 9, 1.1, 0.12], [[-0.5, 1.5, 0.15], [-0.2, 0.2, 1], 7, 0.8, 0.1], [[0.55, 3.2, 0.2], [0.2, 0, 1], 7, 0.8, 0.1],
    [[-2.0, 0.25, 0.4], [-1, 0.7, 0.5], 7, 1.0, 0.11], [[2.0, 0.25, 0.4], [1, 0.7, 0.5], 7, 1.0, 0.11],
  ];
  for (const [at, d, n, len, rad] of spots) cluster(k, r, at, d, n, len, rad, 0.75);
  for (let i = 0; i < 18; i++) cluster(k, r, [(r() - 0.5) * 2.4, 0.7 + r() * (top - 1.4), 0.12], [0, 0, 1], 1, 0.4, 0.06, 1.1);
  // icicles: from the imposts and the arch's underside
  const icicle = (x: number, y: number, z: number, len: number) => k.add(crystalGeo(0.035 + len * 0.06, len, 7), iceClear(), basis([x, y, z], [0, -1, 0], [0, 0, 1]));
  for (const s2 of [-1, 1]) for (let i = 0; i < 5; i++) icicle(s2 * (AR + 0.1 + i * 0.17), OH - 0.24, 0.16 + r() * 0.05, 0.2 + r() * 0.5);
  for (let i = 0; i < 9; i++) { const a = Math.PI * (0.1 + (i / 8) * 0.8); icicle(Math.cos(a) * (AR + 0.65), OH + Math.sin(a) * (AR + 0.6) - 0.04, 0.12, 0.15 + Math.sin(a) * 0.4 + r() * 0.2); }
  // rime on the step: a frosted crust with little spikes, leaving the gap clear
  k.extrude(jagged(-1.7, 1.7, -0.32, 0.3, 0.3, 0.06, r), 0.025, iceSheetMat(0.4, 0.3), { pos: [0, step + 0.004, 0.32], rot: [-90, 0, 0] }, 0.01, 1);
  for (let i = 0; i < 26; i++) { // spikes along the step's outer edge and ends, none in front of the gap
    const x = (r() - 0.5) * 3.3, z = Math.abs(x) < 1.35 ? 0.5 + r() * 0.2 : 0.05 + r() * 0.6;
    cluster(k, r, [x, step, z], [0, 1, 0.3], 1, 0.18, 0.03, 0.6);
  }
  return { object: k.build("doorIce") };
};
models.add("doorIce", (p, seed) => doorIceModel(p as DoorIceParams, seed));

// ---------------------------------------------------------------- frost on the ground
/** frost ferns: feathery white dendrites over a thin, pale-blue ice film; tiles, alpha in the texture */
const frostFilmMat = () => once("frostFilm", () => {
  const S = 512, { canvas, ctx } = makeCanvas(S), r = rng(17);
  ctx.fillStyle = "rgba(190,226,250,0.4)"; ctx.fillRect(0, 0, S, S);
  ctx.lineCap = "round";
  const fern = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    const step = 6, n = Math.ceil(len / step);
    let cx = x, cy = y;
    for (let i = 0; i < n; i++) {
      const nx = cx + Math.cos(a) * step, ny = cy + Math.sin(a) * step;
      ctx.lineWidth = w * (1 - i / n * 0.6); ctx.globalAlpha = 0.85;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { ctx.beginPath(); ctx.moveTo(cx + ox, cy + oy); ctx.lineTo(nx + ox, ny + oy); ctx.stroke(); }
      if (depth > 0 && i % 2 === 0 && i < n - 1) { // side barbs at 60 degrees, both sides, shrinking toward the tip
        const bl = len * 0.35 * (1 - i / n);
        fern(nx, ny, a + 1.05, bl, w * 0.55, depth - 1); fern(nx, ny, a - 1.05, bl, w * 0.55, depth - 1);
      }
      cx = nx; cy = ny; a += (r() - 0.5) * 0.15;
    }
  };
  ctx.strokeStyle = "#ffffff";
  for (let i = 0; i < 9; i++) { // bursts of six arms, like big snowflakes grown flat
    const x = r() * S, y = r() * S, a0 = r() * 6.3;
    for (let j = 0; j < 6; j++) fern(x, y, a0 + (j * Math.PI) / 3, 50 + r() * 70, 2.2, 2);
  }
  ctx.globalAlpha = 1;
  const t = toTexture(canvas);
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color("#a8dcff"), emissiveIntensity: 0.32, transparent: true, depthWrite: false,
    roughness: 0.25, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
});
export type FrostParams = { /** patch radius (studs) */ radius?: number; /** crystal spikes, 0..2 (density) */ spikes?: number };
/** a frost patch: a thin ice film with a fractal, fingered edge, frost ferns on it, upright hexagonal crystal spikes and
 *  a few tilted plates, densest at the middle. Origin: its centre on the ground; it grows outward when scaled from 0. */
export const frostModel = (p: FrostParams, seed: number): Built => {
  const k = new Kit(), r = rng(seed), R = p.radius ?? 1, sp = p.spikes ?? 1;
  const s = new THREE.Shape(), N = 90, ph = r() * 6.3;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, finger = i % 4 === 0 ? 1.08 + r() * 0.14 : 0.9 + r() * 0.08;
    const rr = R * finger * (0.86 + 0.09 * Math.sin(a * 3 + ph) + 0.05 * Math.sin(a * 7 + ph * 2));
    if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else if (i < N) s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else s.closePath();
  }
  const film = new THREE.ShapeGeometry(s, 2);
  planarUv(film.rotateX(-Math.PI / 2), 1.6); // (repeats every 3.2 studs)
  k.add(film, frostFilmMat(), { pos: [0, 0.03, 0] });
  // a glassy underlayer, slightly smaller, that gives the patch body
  k.extrude(s, 0.02, iceSheetMat(0.22, 0.22), { pos: [0, 0.005, 0], rot: [-90, 0, 0], scale: [0.9, 0.9, 1] }, 0, 2);
  const n = Math.round(22 * R * R * sp);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = R * Math.pow(r(), 0.8) * 0.9, at: V3 = [Math.cos(a) * d, 0.02, Math.sin(a) * d];
    const near = 1 - d / R, L = 0.06 + near * 0.22 * (0.5 + r()), lean = 0.25 + r() * 0.6;
    k.add(crystalGeo(0.02 + L * 0.1, L), r() < 0.65 ? iceClear() : iceFrost(), basis(at, [Math.cos(a) * lean, 1, Math.sin(a) * lean], [r(), 0, r()]));
  }
  for (let i = 0; i < Math.round(5 * R * sp); i++) { // flat hexagonal plates, half sunk, tilted
    const a = r() * Math.PI * 2, d = R * r() * 0.7;
    k.cyl(0.1 + r() * 0.12, 0.1 + r() * 0.12, 0.025, iceFrost(), { pos: [Math.cos(a) * d, 0.04, Math.sin(a) * d], rot: [20 + r() * 40, r() * 180, r() * 30] }, 6);
  }
  return { object: k.build("frost") };
};
models.add("frostPatch", (p, seed) => frostModel(p as FrostParams, seed));
