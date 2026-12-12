// Models made in Blender (blender/*.py writes public/models/<name>.glb and lists it in public/models/manifest.json).
// They are loaded once, before the engine is built, and registered as ordinary models: a shot or set names "quilt"
// exactly as it would name a kit model. Empties called "anchor_<name>" in the Blender scene become the model's anchors.
// Params: scale (number or [x,y,z]), color (tints every material whose name starts with "tint").
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { staticFile } from "remotion";
import { models } from "./registry";

const cache = new Map<string, THREE.Object3D>();
let ready: Promise<void> | null = null;

const prep = (root: THREE.Object3D) => {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true; m.receiveShadow = true;
    for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) {
      if (mat.map) mat.map.anisotropy = 8;
      mat.envMapIntensity = mat.envMapIntensity ?? 1;
    }
  });
};

const anchorsOf = (root: THREE.Object3D) => {
  const out: Record<string, [number, number, number]> = {};
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.name.startsWith("anchor_")) return;
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    out[o.name.slice(7)] = [p.x, p.y, p.z];
  });
  return out;
};

const tinted = new Map<string, THREE.Material>();
const tint = (root: THREE.Object3D, color: string) => {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = ([m.material].flat() as THREE.MeshStandardMaterial[]).map((mat) => {
      if (!mat.name.startsWith("tint")) return mat;
      const k = mat.uuid + color;
      if (!tinted.has(k)) { const c = mat.clone(); c.color = new THREE.Color(color); tinted.set(k, c); }
      return tinted.get(k)!;
    }) as any;
    if ((m.material as any).length === 1) m.material = (m.material as any)[0];
  });
};

/** Load every listed model once; resolves at once when there are none. Call before building the engine. */
export const loadGlbs = () =>
  (ready ??= (async () => {
    const res = await fetch(staticFile("models/manifest.json"));
    if (!res.ok) return;
    const names: string[] = await res.json();
    const loader = new GLTFLoader();
    await Promise.all(names.map(async (n) => {
      const g = await loader.loadAsync(staticFile(`models/${n}.glb`));
      prep(g.scene);
      cache.set(n, g.scene);
      if (models.has(n)) throw new Error(`Blender model "${n}" has the same name as a kit model`);
      models.add(n, (p) => {
        const o = cloneSkinned(cache.get(n)!); // keeps armatures working (skinned meshes bound to the copy's bones)
        if (p.color) tint(o, p.color);
        if (p.scale != null) Array.isArray(p.scale) ? o.scale.set(p.scale[0], p.scale[1], p.scale[2]) : o.scale.setScalar(p.scale);
        return { object: o, anchors: anchorsOf(o) };
      });
    }));
  })());
