// "Dragons Hatch On Birthdays": the street dressed for summer (setParams.summer on the street sets).
// On the hand-modelled townhouse street (houses.model + dress) it adds, house by house:
//   - window boxes under many windows, planted with geraniums, petunias, marigolds or daisies over trailing lobelia,
//     ivy or petunias; each house its own box colour and planting, some windows left bare, some houses with none;
//   - hanging baskets on scrolled iron brackets between ground-floor windows;
//   - terracotta pots by front doors (geraniums, lavender, grasses, a little clipped bay);
//   - striped canvas awnings over the shop windows;
//   - bunting zigzagging across the street from facade to facade (it flutters in the breeze: an effect);
// The townhouses' own little winter-ready window boxes are hidden (their planting replaced by these).
// Param `rain: true`: the same dressing after nine days of rain: everything dark and wet, the flowers closed and
// drooping, the awnings and the bunting sodden and sagging, the pennants hanging limp. Other params:
//   boxes (0..1, the share of houses with window boxes, default 0.6), baskets (default true), pots (default true),
//   awnings (default true), bunting (default true; or { y, step, height } to move it).
import * as THREE from "three";
import { hash01, rng } from "../core/rng";
import type { Vfx } from "../vfx";
import type { Pane, TownStreetParams } from "./townStreet";
import { townhouse, type TownhouseParams, type TownhouseBuilt } from "../models/buildings";
import { leaf, paint } from "../models/mats";
import { awningParts, basketParts, flowerBoxParts, potParts, SCHEMES, setWind, windy, type FlowerBoxParams, type PotParams, type WindMode } from "../models/townProps";
/** the parts of a variant, their materials swapped for copies that move in the wind */
const blow = (parts: [THREE.Material, THREE.BufferGeometry][], mode: WindMode): [THREE.Material, THREE.BufferGeometry][] => parts.map(([m, g]) => [windy(m, mode), g]);
import { makeCanvas, noiseCanvas, toTexture } from "../tex/textures";

export type SummerParams = {
  rain?: boolean;
  boxes?: number; baskets?: boolean; pots?: boolean; awnings?: boolean;
  bunting?: boolean | { y?: number; step?: number };
};

// ---------------------------------------------------------------- the street's houses, as townStreet.ts lays them out
// (the same plan, the same draws, in the same order: keep in step with buildModelHouses in sets/townStreet.ts)
const PAVE = 0.24;
export type StreetHouse = {
  sx: number; fx: number; zc: number; W: number; H: number; seed: number; hp: TownhouseParams; built: TownhouseBuilt;
  /** model space -> world */ m: THREE.Matrix4;
};
export const streetHouses = (p: TownStreetParams): StreetHouse[] => {
  const h = p.houses, base = p.dress ? PAVE : 0, out: StreetHouse[] = [];
  if (!h.model) return out;
  for (const side of h.sides) {
    const sx = side === "left" ? -1 : 1, hx = side === "right" ? h.rightX ?? h.x : h.x;
    const r = rng(p.seed * 977 + (sx < 0 ? 3 : 5));
    let z = side === "right" ? h.rightZ0 ?? h.z0 : h.z0, left = 0, prevH = -99, idx = 0;
    type Plan = { W: number; H: number; R: number; z: number; first: boolean; last: boolean };
    const plan: Plan[] = [];
    const gaps = (h.gaps ?? []).filter((g) => Math.sign(g[0]) === sx).map((g) => [Math.max(g[1], g[2]), Math.min(g[1], g[2])] as [number, number]);
    while (z > h.z1) {
      let first = false;
      const gap = gaps.find(([a, b]) => z > b && z - h.width[1] - 1 < a);
      if (gap && z - gap[0] < 16) {
        if (plan.length) plan[plan.length - 1].last = true;
        z = gap[1]; left = 0; continue;
      }
      if (left <= 0) {
        if (plan.length) { plan[plan.length - 1].last = true; const g = 3.2 + r() * 1.8; z -= g; }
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
      let set = hash01(idx * 3 + 1, p.seed + sx) < 0.35 ? hash01(idx * 3 + 2, p.seed + sx) * 0.5 : 0;
      for (const [cx, cz] of h.clear ?? []) if (Math.sign(cx) === sx && cz <= q.z + 0.6 && cz >= q.z - q.W - 0.6) set = Math.max(set, Math.abs(cx) - hx + 1.3);
      const fx = hx + set;
      const lzOf = (wzz: number) => (sx < 0 ? wzz - zc : zc - wzz);
      const dw = (h.doors ?? []).find(([dx, dz]) => Math.sign(dx) === sx && dz < q.z - 2.2 && dz > q.z - q.W + 2.2);
      const endPlusZ = q.first, endMinusZ = q.last;
      const ends: [boolean, boolean] = sx < 0 ? [endMinusZ, endPlusZ] : [endPlusZ, endMinusZ];
      const seed = p.seed * 1000 + (sx < 0 ? 0 : 500) + idx;
      const busy = (h.clear ?? []).some(([cx, cz]) => Math.sign(cx) === sx && cz <= q.z + 7 && cz >= q.z - q.W - 7);
      const sn = p.snow ? (p.snow === true ? {} : p.snow) : null;
      const hp: TownhouseParams = { width: q.W, depth: h.depth, height: q.H, roof: q.R, base, ends, doorZ: dw ? lzOf(dw[1]) : undefined, ...(busy ? { sign: false, lantern: false } : {}),
        ...(sn ? { snow: { depth: sn.roofs ?? 1.1, icicles: sn.icicles ?? 0.55 } } : {}) };
      const built = townhouse(hp, seed); // cached: the very house the street built
      const m = new THREE.Matrix4().makeTranslation(sx * fx, 0, zc).multiply(new THREE.Matrix4().makeRotationY(sx < 0 ? 0 : Math.PI));
      out.push({ sx, fx, zc, W: q.W, H: q.H, seed, hp, built, m });
      idx++;
    }
  }
  return out;
};

/** a window opening of a house, in its model space (facade face x = xf, facing +x) */
type Opening = { kind: "ground" | "upper" | "attic" | "dormer" | "shop"; xf: number; y0: number; w: number; h: number; z: number };
const openingsOf = (hs: StreetHouse): Opening[] => hs.built.windows.map((g) => {
  const w = g.size[0] + 0.32, h = g.size[1] + 0.32, y0 = g.pos[1] - h / 2, xf = g.pos[0] + 0.45 - 0.016, z = g.pos[2];
  const kind = xf < -1 ? "dormer" : w > 3.6 ? "shop" : y0 > hs.H + 0.4 ? "attic" : y0 < 4.5 ? "ground" : "upper";
  return { kind, xf, y0, w, h, z } as Opening;
});

// ---------------------------------------------------------------- instancing helpers
type Variant = { parts: [THREE.Material, THREE.BufferGeometry][] };
const variants = new Map<string, Variant>();
const kitParts = (k: { build: (n?: string) => THREE.Group }): [THREE.Material, THREE.BufferGeometry][] => {
  const g = k.build(); const out: [THREE.Material, THREE.BufferGeometry][] = [];
  g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) out.push([m.material as THREE.Material, m.geometry]); });
  return out;
};
const variant = (key: string, make: () => [THREE.Material, THREE.BufferGeometry][]) => variants.get(key) ?? variants.set(key, { parts: make() }).get(key)!;
/** instance every part of a variant at the matrices */
const instance = (grp: THREE.Group, v: Variant, mats: THREE.Matrix4[], shadow: boolean) => {
  if (!mats.length) return;
  for (const [mat, geo] of v.parts) {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); im.frustumCulled = false;
    grp.add(im);
  }
};

// ---------------------------------------------------------------- bunting
const PENNANT_COLORS = ["#d8262c", "#f2c21a", "#2a64c8", "#2e9a4a", "#f4f0e6", "#f07a1a", "#e85a9a", "#7a4ab8"];
let buntingMats: Record<string, THREE.MeshStandardMaterial> = {};
const buntingMat = (wet: boolean) => buntingMats[String(wet)] ??= (() => {
  const c = noiseCanvas({ size: 128, seed: 93, dark: "#c8c8c8", light: "#ffffff", baseCells: 24, octaves: 3, contrast: 1, grain: 0.5 });
  const m = new THREE.MeshStandardMaterial({ map: toTexture(c, [1, 1]), vertexColors: true, side: THREE.DoubleSide, roughness: wet ? 0.42 : 0.9 });
  m.userData.uT = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = m.userData.uT;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 aFlap;\nuniform float uT;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        // aFlap: x = how far down the pennant (0 at the string), y = a phase, z = flutter strength
        float fl = aFlap.x * aFlap.z;
        transformed.x += fl * (0.16 * sin(uT * 7.0 + aFlap.y) + 0.07 * sin(uT * 13.0 + aFlap.y * 2.3));
        transformed.z += fl * 0.12 * sin(uT * 5.0 + aFlap.y * 1.7);
        transformed.y += fl * 0.05 * sin(uT * 9.0 + aFlap.y);`);
  };
  m.customProgramCacheKey = () => "bunting" + wet;
  return m;
})();
/** a string of pennants hanging between a and b with sag; returns geometry pieces pushed into the arrays */
const pennantString = (a: THREE.Vector3, b: THREE.Vector3, sag: number, wet: boolean, palette: string[], seed: number,
  out: { pos: number[]; nrm: number[]; uv: number[]; col: number[]; flap: number[] }, line: THREE.Vector3[][]) => {
  const r = rng(seed), L = a.distanceTo(b), n = Math.max(2, Math.round(L / 0.78));
  const at = (t: number) => a.clone().lerp(b, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0));
  const pts: THREE.Vector3[] = []; for (let i = 0; i <= 24; i++) pts.push(at(i / 24));
  line.push(pts);
  const along = b.clone().sub(a).setY(0).normalize(), side = new THREE.Vector3(-along.z, 0, along.x);
  for (let i = 0; i < n; i++) {
    const t0 = (i + 0.12) / n, t1 = (i + 0.88) / n, p0 = at(t0), p1 = at(t1);
    const wv = 0.6, hgt = wet ? 0.78 : 0.68, mid = p0.clone().lerp(p1, 0.5);
    // the tip hangs down, blown a little to the side in summer, straight down (and twisted) in the rain
    const blow = wet ? 0 : (r() - 0.3) * 0.25, twist = wet ? (r() - 0.5) * 0.9 : (r() - 0.5) * 0.2;
    const tip = mid.clone().add(new THREE.Vector3(0, -hgt, 0)).addScaledVector(side, blow);
    const c = new THREE.Color(palette[i % palette.length]).multiplyScalar(wet ? 0.5 : 0.92 + r() * 0.12);
    if (wet) c.lerp(new THREE.Color("#3a3c44"), 0.35);
    // two triangles fanned from the top edge (a little curve), with a phase for the flutter
    const ph = r() * 6.3, k = wet ? 0 : 1;
    const q0 = p0, q1 = p1, qm = p0.clone().lerp(p1, 0.5).add(new THREE.Vector3(0, -0.02, 0)).addScaledVector(side, twist * 0.1);
    const tri = (A: THREE.Vector3, B: THREE.Vector3, C: THREE.Vector3, fa: number, fb: number, fc: number, ua: [number, number], ub: [number, number], uc: [number, number]) => {
      const nn = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize();
      for (const [P, f, u] of [[A, fa, ua], [B, fb, ub], [C, fc, uc]] as [THREE.Vector3, number, [number, number]][]) {
        out.pos.push(P.x, P.y, P.z); out.nrm.push(nn.x, nn.y, nn.z); out.uv.push(u[0], u[1]); out.col.push(c.r, c.g, c.b); out.flap.push(f, ph, k);
      }
    };
    const tipT = tip.clone().addScaledVector(side, twist * 0.25);
    tri(q0, qm, tipT, 0, 0, 1, [0, 1], [0.5, 1], [0.5, 0]);
    tri(qm, q1, tipT, 0, 0, 1, [0.5, 1], [1, 1], [0.5, 0]);
    void wv;
  }
};

// ---------------------------------------------------------------- the summer dressing
const OLD_BOX_MATS = () => new Set<THREE.Material>([leaf("#3e6a34"), leaf("#4e7a3a"), paint("#d84a5a", 0.6), paint("#f0c040", 0.6), paint("#e88ab0", 0.6), paint("#f4f0ec", 0.6), paint("#9a6ad8", 0.6)]);
const BOX_STYLES = ["#2e5a46", "#f2efe6", "wood", "#3a5a8a", "terracotta", "#8a2a2a", "#4a6a3a", "#2a3a5e"];

const built = new Map<string, { grp: THREE.Group; bunting: THREE.MeshStandardMaterial | null }>();
export const buildSummer = (scene: THREE.Scene, pIn: SummerParams | true, street: TownStreetParams, _panes: Pane[], _shotSeed: number): Vfx[] => {
  // the shot's seed changes from shot to shot; the dressing must not: everything here follows the street's own seed
  const p: SummerParams = pIn === true ? {} : pIn, wet = !!p.rain, seed = street.seed * 101 + 7;
  const houses = streetHouses(street);
  // hide the houses' own window-box planting (always: these boxes replace it), and note which windows had a box
  const oldMats = OLD_BOX_MATS(), oldBox = new Map<StreetHouse, Set<number>>();
  const lods = scene.children.filter((o) => (o as THREE.LOD).isLOD) as THREE.LOD[];
  for (const hs of houses) {
    const lod = lods.find((l) => Math.abs(l.position.x - hs.sx * hs.fx) < 0.01 && Math.abs(l.position.z - hs.zc) < 0.01);
    const had = new Set<number>(); oldBox.set(hs, had);
    if (!lod) continue;
    const near = lod.levels[0].object, ops = openingsOf(hs);
    near.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !oldMats.has(m.material as THREE.Material)) return;
      m.visible = false;
      const pa = m.geometry.getAttribute("position");
      ops.forEach((op, i) => {
        if (op.kind !== "upper" || had.has(i)) return;
        for (let k = 0; k < pa.count; k += 3) {
          const x = pa.getX(k), y = pa.getY(k), z = pa.getZ(k);
          if (x > op.xf + 0.1 && x < op.xf + 1.2 && y > op.y0 - 0.6 && y < op.y0 + 1.4 && Math.abs(z - op.z) < op.w / 2 + 0.4) { had.add(i); break; }
        }
      });
    });
  }
  const key = JSON.stringify({ p, s: street.seed, h: street.houses, d: street.dress, seed, had: houses.map((h) => [...oldBox.get(h)!]) });
  let hit = built.get(key);
  if (!hit) {
    const grp = new THREE.Group(); grp.name = "summer dressing";
    const boxMats = new Map<string, THREE.Matrix4[]>(), plantMats = new Map<string, THREE.Matrix4[]>(), basketM = new Map<string, THREE.Matrix4[]>(), potM = new Map<string, THREE.Matrix4[]>();
    const push = (m: Map<string, THREE.Matrix4[]>, k: string, x: THREE.Matrix4) => (m.get(k) ?? m.set(k, []).get(k)!).push(x);
    const share = p.boxes ?? 0.6;
    const awn = new (class { k: ReturnType<typeof awningParts>[] = []; })();
    for (const hs of houses) {
      const r = rng(seed * 31 + hs.seed * 7 + 1), ops = openingsOf(hs), had = oldBox.get(hs)!;
      const info = hs.built.info, pal = info.palette;
      const any = had.size > 0 || r() < share;
      const boxStyle = r() < 0.4 ? pal.shutter : BOX_STYLES[Math.floor(r() * BOX_STYLES.length)];
      const schemeA = Math.floor(r() * SCHEMES.length), schemeB = r() < 0.35 ? Math.floor(r() * SCHEMES.length) : schemeA, groundToo = r() < 0.45;
      if (any) ops.forEach((op, i) => {
        const want = had.has(i) || (op.kind === "upper" && r() < 0.82) || (op.kind === "ground" && groundToo && r() < 0.8);
        if (!want || (op.kind !== "upper" && op.kind !== "ground")) return;
        const L = op.w > 2.7 ? 3.05 : 2.85, sch = op.kind === "ground" ? schemeB : schemeA, v = Math.floor(r() * 2);
        const m = hs.m.clone().multiply(new THREE.Matrix4().makeTranslation(op.xf + 0.1, op.y0 - 0.26, op.z));
        push(boxMats, JSON.stringify([L, boxStyle, wet]), m);
        push(plantMats, JSON.stringify([L, sch, v, wet]), m);
      });
      // hanging baskets between two ground-floor windows (never next to the door: its lantern is there)
      if (p.baskets !== false && !info.shop) {
        const g = ops.filter((o) => o.kind === "ground").map((o) => o.z).sort((a, b) => a - b);
        for (let i = 0; i + 1 < g.length; i++) {
          const z = (g[i] + g[i + 1]) / 2;
          if (Math.abs(z - info.doorZ) < 3.6 || r() < 0.35) continue;
          const upper = ops.find((o) => o.kind === "upper");
          const y = Math.min(8.3, (upper ? upper.y0 - 1.25 : 8.0));
          push(basketM, JSON.stringify([Math.floor(r() * SCHEMES.length), wet]), hs.m.clone().multiply(new THREE.Matrix4().makeTranslation(0.02, y, z)));
        }
      }
      // pots by the front door of a house that is not a shop
      if (p.pots !== false && !info.shop && r() < 0.6) {
        const kinds: PotParams["plant"][] = ["geranium", "lavender", "bay", "grass", "marigold", "petunia"];
        const a = kinds[Math.floor(r() * kinds.length)], both = r() < 0.5;
        for (const sd of both ? [-1, 1] : [r() < 0.5 ? -1 : 1]) {
          const z = info.doorZ + sd * 2.25;
          if (Math.abs(z) > hs.W / 2 - 0.6) continue;
          const sz = 0.62 + r() * 0.12;
          push(potM, JSON.stringify([both ? a : kinds[Math.floor(r() * kinds.length)], wet]), hs.m.clone().multiply(new THREE.Matrix4().makeTranslation(0.5, PAVE, z)).multiply(new THREE.Matrix4().makeRotationY(r() * 6.3)).multiply(new THREE.Matrix4().makeScale(sz, sz, sz)));
        }
      }
      // an awning over a shop window
      if (p.awnings !== false && info.shop) {
        const sh = ops.find((o) => o.kind === "shop");
        if (sh) {
          const pair = ([["#2e7a4a", "#f2ece0"], ["#b8302a", "#f2ece0"], ["#2a4a8a", "#f2ece0"], ["#d8a020", "#f6f0e2"], ["#6a2a5a", "#efe6da"]] as [string, string][])[Math.floor(r() * 5)];
          const k = awningParts({ width: sh.w + 0.6, depth: 2.2, colors: pair, wet });
          const o = k.build("awning"); o.applyMatrix4(hs.m.clone().multiply(new THREE.Matrix4().makeTranslation(sh.xf + 0.3, sh.y0 + sh.h + 0.22, sh.z)));
          o.traverse((c) => { c.castShadow = true; c.receiveShadow = true; });
          grp.add(o); void awn;
        }
      }
    }
    for (const [k, ms] of boxMats) { const [L, box, w] = JSON.parse(k); instance(grp, variant("box" + k, () => kitParts(flowerBoxParts({ length: L, box, wet: w, scheme: 0 } as FlowerBoxParams, 1).kit)), ms, true); }
    for (const [k, ms] of plantMats) { const [L, sch, v, w] = JSON.parse(k); instance(grp, variant("plants" + k, () => blow(flowerBoxParts({ length: L, scheme: sch, wet: w }, 101 + sch * 7 + v * 131).plants.geometries(), "box")), ms, true); }
    for (const [k, ms] of basketM) {
      const [sch, w] = JSON.parse(k);
      const v = variant("basket" + k, () => { const b = basketParts({ scheme: sch, wet: w }, 41 + sch); return blow([...kitParts(b.kit), ...b.plants.geometries()], "basket"); });
      instance(grp, v, ms, true);
    }
    for (const [k, ms] of potM) {
      const [plant, w] = JSON.parse(k);
      const v = variant("pot" + k, () => { const b = potParts({ plant, wet: w }, 7 + plant.length); return [...kitParts(b.kit), ...blow(b.plants.geometries(), "pot")]; });
      instance(grp, v, ms, true);
    }
    // ---- bunting: zigzag strings between the facades, a few studs under the lowest eaves
    let bmat: THREE.MeshStandardMaterial | null = null;
    if (p.bunting !== false) {
      const bo = typeof p.bunting === "object" ? p.bunting : {};
      const step = bo.step ?? 13, out = { pos: [] as number[], nrm: [] as number[], uv: [] as number[], col: [] as number[], flap: [] as number[] }, lines: THREE.Vector3[][] = [];
      const front = (sx: number, z: number) => houses.find((h) => h.sx === sx && z <= h.zc + h.W / 2 - 0.5 && z >= h.zc - h.W / 2 + 0.5);
      const attach = (sx: number, z: number) => {
        let hs = front(sx, z), zz = z;
        for (let d = 1; !hs && d < 8; d++) { hs = front(sx, z - d) ?? front(sx, z + d); zz = front(sx, z - d) ? z - d : z + d; }
        if (!hs) return null;
        const y = bo.y ?? Math.min(10.6, hs.H - 1.2);
        return new THREE.Vector3(sx * (hs.fx - 0.05), y, zz);
      };
      const z0 = (street.houses.z0 ?? 30) - 6, z1 = street.houses.z1 + 6;
      const r = rng(seed + 77);
      let prev = attach(-1, z0), sx = 1, i = 0;
      const palettes = [PENNANT_COLORS, ["#d8262c", "#f4f0e6", "#2a64c8"], ["#f2c21a", "#2e9a4a", "#f07a1a", "#e85a9a"], ["#e85a9a", "#f4f0e6", "#7a4ab8", "#2a64c8"]];
      for (let z = z0 - step; z > z1; z -= step, sx = -sx, i++) {
        const next = attach(sx, z);
        if (!prev || !next) { prev = next; continue; }
        const span = prev.distanceTo(next), sag = (wet ? 0.1 : 0.06) * span;
        pennantString(prev, next, sag, wet, palettes[Math.floor(r() * palettes.length)], seed + i * 13, out, lines);
        prev = next;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(out.nrm, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(out.uv, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(out.col, 3)); g.setAttribute("aFlap", new THREE.Float32BufferAttribute(out.flap, 3));
      g.computeBoundingSphere();
      bmat = buntingMat(wet);
      const mesh = new THREE.Mesh(g, bmat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = "bunting";
      grp.add(mesh);
      // the string itself, and a hook plate on each wall
      const cord = paint(wet ? "#3a3a40" : "#e8e4da", 0.8), hook = paint("#2a2a30", 0.6);
      for (const pts of lines) {
        const t = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 4, false), cord); grp.add(t);
        for (const e of [pts[0], pts[pts.length - 1]]) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), hook); pl.position.copy(e); grp.add(pl); }
      }
    }
    hit = { grp, bunting: bmat };
    built.set(key, hit);
  }
  const obj = hit.grp.clone();
  scene.add(obj);
  const bm = hit.bunting;
  const amp = wet ? 1 : 0.35;
  return [{ object: new THREE.Group(), update: (f) => { if (bm) bm.userData.uT.value = f / 30; setWind(f, amp); } }];
};
void makeCanvas;
