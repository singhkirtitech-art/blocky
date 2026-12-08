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

export const skinModel = (name: string): BuiltModel => {
  const hit = cache.get(name);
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
  const parts = Object.values(raw.parts).map((p): BuiltPart => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p.pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(p.uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(p.nrm, 3));
    // body parts get the same rounded edges as the rest of the cast; the texture is carried over face by face
    const geometry = (!p.accessory && roundImportedBox(g)) || g;
    return { attach: p.attach as Joint, geometry, material: p.accessory ? acc : body, depth };
  });
  const built = { skin: raw.skin, parts };
  cache.set(name, built);
  return built;
};
