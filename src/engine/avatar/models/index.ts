// Imported avatar skins (scripts/import_skin.py): textured body parts and accessories that replace the flat boxes of
// a character whose cast entry has "model": "<name>". The head stays engine-drawn so the face can animate.
// Everything is built synchronously from bundled data (no loaders): a frame must never be drawn half-loaded.
import * as THREE from "three";
import { roundImportedBox } from "../roundbox";
import itskxyloc from "./itskxyloc.json";

type RawPart = { attach: string; accessory: boolean; tint: number[]; pos: number[]; uv: number[]; nrm: number[] };
type RawModel = { name: string; skin: string; tex: { w: number; h: number; rgba: string }; parts: Record<string, RawPart> };
const RAW: Record<string, RawModel> = { itskxyloc: itskxyloc as RawModel };
export const MODEL_NAMES = Object.keys(RAW);

export type Joint = "lean" | "head" | "hipL" | "hipR" | "shoulderL" | "shoulderR";
export type BuiltPart = { attach: Joint; geometry: THREE.BufferGeometry; material: THREE.Material; depth: THREE.Material };
export type BuiltModel = { skin: string; parts: BuiltPart[] };

const cache = new Map<string, BuiltModel>();
const bytes = (b64: string) => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };

// Pieces of a skin's accessories that a cast entry can leave off ("without"). An accessory mesh is split into its
// connected pieces (triangles sharing vertices); each piece is judged by its bounding box in the joint's space.
type Piece = { part: string; minY: number; meanAbsX: number };
const PIECES: Record<string, Record<string, (q: Piece) => boolean>> = {
  itskxyloc: {
    pet: (q) => q.part === "Handle2",                                         // the little can-creature on the left shoulder
    horns: (q) => q.part === "Handle1" && q.meanAbsX > 0.7,                    // the two curved horns and their 14 spikes
    crown: (q) => q.part === "Handle1" && q.meanAbsX <= 0.7 && q.minY >= 0.8,  // the band round the top of the hair and its studs
  },
};
/** the triangles of a mesh, grouped into connected pieces: piece id per triangle */
const piecesOf = (pos: number[]) => {
  const n = pos.length / 9, ids = new Map<string, number>(), vid: number[] = [];
  for (let i = 0; i < pos.length; i += 3) {
    const k = `${pos[i].toFixed(4)},${pos[i + 1].toFixed(4)},${pos[i + 2].toFixed(4)}`;
    if (!ids.has(k)) ids.set(k, ids.size);
    vid.push(ids.get(k)!);
  }
  const par = Array.from({ length: ids.size }, (_, i) => i);
  const find = (a: number): number => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < n; t++) { const a = find(vid[3 * t]); par[find(vid[3 * t + 1])] = a; par[find(vid[3 * t + 2])] = a; }
  return Array.from({ length: n }, (_, t) => find(vid[3 * t]));
};
const dropPieces = (name: string, part: string, p: RawPart, without: string[]): RawPart | null => {
  const rules = without.map((w) => PIECES[name]?.[w]).filter(Boolean) as ((q: Piece) => boolean)[];
  if (!rules.length) return p;
  const comp = piecesOf(p.pos), stats = new Map<number, { minY: number; sx: number; n: number }>();
  comp.forEach((c, t) => {
    const s = stats.get(c) ?? { minY: Infinity, sx: 0, n: 0 };
    for (let v = 0; v < 3; v++) { s.minY = Math.min(s.minY, p.pos[9 * t + 3 * v + 1]); s.sx += Math.abs(p.pos[9 * t + 3 * v]); s.n++; }
    stats.set(c, s);
  });
  const drop = new Set<number>();
  for (const [c, s] of stats) if (rules.some((r) => r({ part, minY: s.minY, meanAbsX: s.sx / s.n }))) drop.add(c);
  if (!drop.size) return p;
  const keep = (a: number[], k: number) => a.filter((_, i) => !drop.has(comp[Math.floor(i / (3 * k))]));
  const out = { ...p, pos: keep(p.pos, 3), uv: keep(p.uv, 2), nrm: keep(p.nrm, 3) };
  return out.pos.length ? out : null;
};

export const skinModel = (name: string, without: string[] = []): BuiltModel => {
  const key = [name, ...[...without].sort()].join("|");
  const hit = cache.get(key);
  if (hit) return hit;
  const raw = RAW[name];
  if (!raw) throw new Error(`unknown model "${name}". Known: ${MODEL_NAMES.join(", ")}`);
  const tex = new THREE.DataTexture(bytes(raw.tex.rgba), raw.tex.w, raw.tex.h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  // Roblox ignores a part's colour when it has a texture, so the MTL tint (usually the default grey) is not applied.
  const body = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0, alphaTest: 0.5 });
  const acc = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
  // shadows respect the texture's cut-outs (hair strands), or the hair would throw a solid block of shadow on the face
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  const kept = Object.entries(raw.parts).map(([k, p]) => (without.length ? dropPieces(name, k, p, without) : p)).filter((p): p is RawPart => !!p);
  const parts = kept.map((p): BuiltPart => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(p.uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(p.nrm, 3));
    // body parts get the same rounded edges as the rest of the cast; the texture is carried over face by face
    const geometry = (!p.accessory && roundImportedBox(g)) || g;
    return { attach: p.attach as Joint, geometry, material: p.accessory ? acc : body, depth };
  });
  const built = { skin: raw.skin, parts };
  cache.set(key, built);
  return built;
};
