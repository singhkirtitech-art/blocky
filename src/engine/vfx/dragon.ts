// "dragon": the dragons of "Dragons Hatch On Birthdays", posed and animated. Every frame is a pure function of the frame.
//
// The models are Blender skinned meshes (blender/dragons.py -> public/models/dragon*.glb) on one shared bone layout:
// root > hips > spine > chest > neck1..3 > head > jaw / eyeL eyeR / lidL lidR; hips > tail1..6; legs thigh/shin/foot,
// arm/forearm/paw (L and R); chest > wingL1 > wingL2 > fingerL1..3. This effect clones a model, re-colours it from its
// mask channels, and poses the bones every frame (rotations about the model's own axes, so every kind shares the poses).
//
// params:
//   kind      "pip" | "fire" | "hugo" | "wind" | "stone"   (default "fire")
//   colors    { body, belly, accent, horn, wing, spike, eye }   any subset; defaults per kind (KINDS below)
//   pos [x, y, z], rotY (degrees; 0 faces +z), scale (1 = the model's own size: pip 0.92 long, fire 7.5, hugo 28, ...)
//   pose      "stand" | "sit" | "lie" | "fly" | "perch" | "run" | "wade" (treading deep water) | "egg" (= perch, for a
//             hatch) | "squashed" (curled in a ball CENTRED on pos, e.g. inside a bubble), or a list [{f, pose}]
//             (blends over 12 frames)
//   bob 1     0 = keep the body still relative to pos (no breathing sway, flap heave or stride bounce): for a rider
//   path      [{f, pos: [x, y, z]}]  smooth path (Catmull-Rom); the dragon faces along it, banks in turns, pitches
//             when it climbs. On the ground ("stand"/"run") the legs walk in step with the distance covered.
//   bank 1    how hard it banks in turns (0 = level)
//   acts      [{f, act, ...}] on a timeline:
//     {f, act: "blink"}                                one blink (they also blink on their own: blink: false stops it)
//     {f, act: "look", at: [x, y, z], dur: 60}         head, neck and eyes turn to a world point, then back
//     {f, act: "breathe", dur: 60, at | dir, length, width, hit}   fire from the mouth. at: world point to aim at; dir:
//                                                      world direction ([0, 1, 0] = up into the sky); length / width in
//                                                      studs (defaults scale with the dragon); hit: [x,y,z] steam bursts
//                                                      where the fire meets water. fizzle: true = a baby's try
//                                                      (a breath in, a snout-long sputter of sparks, smoke, a cough)
//     {f, act: "blow", dur: 60, at | dir, length}      a gust: white streaks and spray from the mouth
//     {f, act: "sneeze", power: 1}                     wind-up from f-14, the head snaps forward AT f, mouth opens
//     {f, act: "bow", dur: 90, at | to: [x, y, z]}     lowers its head slowly all the way to the ground (looking at `at`)
//                                                      and holds it there
//     {f, act: "shiver", dur: 90}                      trembling, wings tight, tail curled in, eyes wide
//     {f, act: "sink", dur: 60, depth}                 tilts and drops straight down (a stone dragon in the flood)
//     {f, act: "out", dur: 60}                         its flame gutters and dies; from then on it sulks and steams
//                                                      (head low, eyes half closed, steam from nostrils and back)
//     {f, act: "hatch", dur: 150, out: [dx, dz]}       (pip) the egg (built by this effect at pos) wobbles, cracks,
//                                                      the cap pops off, Pip's head pops out, Pip climbs out onto the
//                                                      table at out (default [0, 0.55] in front). Shell pieces stay.
//                                                      pop: the frame the cap pops off (default f + 58)
//     {f, act: "happy", dur: 40}                       a little bounce with the eyes closed in a smile
//     {f, act: "run", dur?}                            moving along a path from f: a scamper instead of a trot
//     {f, act: "stomp", foot: "L" | "R"}               a front foot lifts from f-18 and slams down AT f; dust puff
//     {f, act: "twitch", power: 1}                     (pip) a sharp sniff over ~10 frames: head jerks back, squint
//     {f, act: "sleep", dur: 300}                      curls into the lie pose, eyes shut, slow breathing, tail curls
//   egg       {color, color2, speck, speck2, stand: true}   the egg's look (hatch); stand puts it on the nest cushion
//   steam     true   steam from the start (a dragon that has already been put out)
//   glow      0..1   ember glow in the throat and nostrils (default 1 for hugo, 0.5 fire, 0 others)
//   blink     true   automatic blinks every 3-4 s
//   lid 0..1  hold the lids part-closed; lidRest: resting half-lid (hugo 0.3, stone 0.18; softens in a bow)
//   selfShadow  receive shadows on itself (default: only dragons longer than 3 studs)
//   attach    (engine) ride on a body part: see the report for Pip's palm / shoulder / collar offsets
import * as THREE from "three";
import { hash01 } from "../core/rng";
import { models } from "../models";
import { eggPieces, STAND_TOP } from "../models/dragons";
import { vfx, type Vfx } from "./index";

type V3 = [number, number, number];
export type DragonKind = "pip" | "fire" | "hugo" | "wind" | "stone";
type Cols = { body: string; belly: string; accent: string; horn: string; wing: string; spike: string; eye: string; blush: string; mouth: string };
type KindDef = {
  model: string; cols: Cols; len: number; flap: number; sheen: number; glow: number;
  belly: number;     // height of the belly's lowest point above the ground when standing (for lying down)
  sitDrop: number;   // how far the root drops when sitting
  fire: { len: number; width: number };
  /** the tight wing fold, as where the left wing's joints go (model rest coordinates; the right wing is mirrored):
   *  elbow, wrist, the three finger tips, and the membrane's outward normal. rest: how far a standing dragon folds */
  fold?: { elbow: V3; wrist: V3; tips: V3[]; n: V3; rest: number };
  /** resting upper-lid closure (0 open .. 1 shut): a proud half-lidded look */
  lidRest?: number;
  /** a flickering flame on the tail tip: its height in studs at scale 1 */
  tailFlame?: number;
};
export const DRAGON_KINDS: Record<DragonKind, KindDef> = {
  pip: { model: "dragonPip", len: 0.92, flap: 5, sheen: 1, glow: 0, belly: 0.045, sitDrop: 0.05, fire: { len: 1.2, width: 0.25 },
    fold: { elbow: [0.105, 0.335, -0.1], wrist: [0.13, 0.3, -0.18], tips: [[0.125, 0.34, -0.08], [0.155, 0.3, -0.06], [0.17, 0.255, -0.05]], n: [0.65, 0.76, 0.06], rest: 1 },
    cols: { body: "#a996e6", belly: "#c8f0e4", accent: "#c8f0e4", horn: "#f4ead2", wing: "#c8f0e4", spike: "#c8f0e4", eye: "#2a1846", blush: "#ff9cc0", mouth: "#a8406a" } },
  fire: { model: "dragonFire", tailFlame: 0.85, len: 7.5, flap: 16, sheen: 0, glow: 0.5, belly: 1.0, sitDrop: 0.4, fire: { len: 12, width: 1.6 },
    cols: { body: "#e0482a", belly: "#ffb04a", accent: "#ffd166", horn: "#4a2a22", wing: "#ff9040", spike: "#ffb04a", eye: "#2a1408", blush: "#ff8a6a", mouth: "#7a1a1a" } },
  hugo: { model: "dragonHugo", tailFlame: 2.6, lidRest: 0.3, len: 28, flap: 30, sheen: 0, glow: 1, belly: 3.6, sitDrop: 1.3, fire: { len: 34, width: 5.5 },
    cols: { body: "#b8282a", belly: "#f0a040", accent: "#ffcf6a", horn: "#3a2420", wing: "#e0603a", spike: "#3a2420", eye: "#3a1606", blush: "#e86a50", mouth: "#5a0c0c" } },
  wind: { model: "dragonWind", len: 13, flap: 12, sheen: 0.4, glow: 0, belly: 1.6, sitDrop: 0.62, fire: { len: 16, width: 2.2 },
    cols: { body: "#6ab8f0", belly: "#f4fbff", accent: "#ffffff", horn: "#f4fbff", wing: "#c8ecff", spike: "#ffffff", eye: "#0c2a4a", blush: "#ffb0c8", mouth: "#5a2a4a" } },
  stone: { model: "dragonStone", lidRest: 0.18, len: 11, flap: 10, sheen: 0, glow: 0, belly: 0.9, sitDrop: 0.2, fire: { len: 10, width: 2 },
    cols: { body: "#8a8d8c", belly: "#c4bfae", accent: "#6f9a3a", horn: "#5a5650", wing: "#7c8a6a", spike: "#76787a", eye: "#1e2418", blush: "#b89a8a", mouth: "#4a2a2a" } },
};

const D2R = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** 0 before f0, eases to 1 over `inn` frames, holds, eases back to 0 over `out` frames ending at f1 */
const env = (f: number, f0: number, f1: number, inn: number, out: number) => sstep(f0, f0 + inn, f) * (1 - sstep(f1 - out, f1, f));

// ---------------------------------------------------------------------------------------------------- materials
const colourCache = new Map<string, THREE.BufferGeometry>();
/** a copy of a body-material geometry with vertex colours mixed from its masks: uv = (belly, accent), uv1 = (blush, mouth) */
const colourGeometry = (g: THREE.BufferGeometry, c: Cols, key: string) => {
  const k = g.uuid + key;
  const hit = colourCache.get(k);
  if (hit) return hit;
  const out = g.clone();
  const m0 = g.getAttribute("uv"), m1 = g.getAttribute("uv1"), n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3), glow = new Float32Array(n);
  const C = { body: new THREE.Color(c.body), belly: new THREE.Color(c.belly), accent: new THREE.Color(c.accent), blush: new THREE.Color(c.blush), mouth: new THREE.Color(c.mouth) };
  const t = new THREE.Color();
  for (let i = 0; i < n; i++) {
    // glTF stores v flipped (1 - v): the second mask of each pair is 1 - v
    const belly = m0 ? m0.getX(i) : 0, acc = m0 ? 1 - m0.getY(i) : 0, blush = m1 ? m1.getX(i) : 0, mouth = m1 ? 1 - m1.getY(i) : 0;
    t.copy(C.body).lerp(C.belly, belly).lerp(C.accent, acc).lerp(C.blush, blush * 0.85).lerp(C.mouth, mouth);
    col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
    glow[i] = mouth;
  }
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.setAttribute("aGlow", new THREE.BufferAttribute(glow, 1));
  colourCache.set(k, out);
  return out;
};
const irisCache = new Map<string, THREE.BufferGeometry>();
const irisGeometry = (g: THREE.BufferGeometry, eye: string) => {
  const k = g.uuid + eye, hit = irisCache.get(k);
  if (hit) return hit;
  const out = g.clone(), m0 = g.getAttribute("uv"), n = g.getAttribute("position").count, col = new Float32Array(n * 3);
  const a = new THREE.Color(eye), b = new THREE.Color(eye).offsetHSL(0.0, 0.1, 0.28), t = new THREE.Color();
  for (let i = 0; i < n; i++) { t.copy(a).lerp(b, m0 ? m0.getX(i) : 0); col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b; }
  out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  irisCache.set(k, out);
  return out;
};

type Mats = { body: THREE.MeshPhysicalMaterial; glow: { value: THREE.Color }; wet: { value: number }; wing: THREE.MeshPhysicalMaterial };
const makeMaterials = (kind: DragonKind, c: Cols): Record<string, THREE.Material> & Mats => {
  const K = DRAGON_KINDS[kind];
  const glowU = { value: new THREE.Color(0, 0, 0) }, wetU = { value: 0 };
  const body = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: kind === "stone" ? 0.85 : 0.48, metalness: 0,
    clearcoat: kind === "stone" ? 0.0 : 0.25, clearcoatRoughness: 0.45,
    sheen: K.sheen * 0.8, sheenColor: new THREE.Color(kind === "pip" ? "#ffe2f4" : "#ffffff"), sheenRoughness: 0.45,
    iridescence: kind === "pip" ? 0.35 : 0, iridescenceIOR: 1.4,
  });
  body.onBeforeCompile = (s) => {
    s.uniforms.uGlow = glowU; s.uniforms.uWet = wetU;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aGlow; varying float vGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vGlow; uniform vec3 uGlow; uniform float uWet;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1.0 - 0.35 * uWet;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * vGlow * vGlow;");
  };
  body.customProgramCacheKey = () => "dragonBody";
  const wing = new THREE.MeshPhysicalMaterial({ color: c.wing, roughness: 0.72, side: THREE.DoubleSide, emissive: new THREE.Color(c.wing).multiplyScalar(0.14), sheen: 0.12, sheenColor: new THREE.Color("#ffffff") });
  const lash = new THREE.MeshStandardMaterial({ color: new THREE.Color(c.eye).lerp(new THREE.Color(c.body), 0.15), roughness: 0.55 });
  const horn = new THREE.MeshPhysicalMaterial({ color: c.horn, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const spike = new THREE.MeshPhysicalMaterial({ color: c.spike, roughness: kind === "stone" ? 0.9 : 0.42, clearcoat: kind === "stone" ? 0 : 0.4 });
  const eyeWhite = new THREE.MeshPhysicalMaterial({ color: "#fbfaff", roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08 });
  const iris = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const pupil = new THREE.MeshPhysicalMaterial({ color: "#07050a", roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
  const shine = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.97, 0.97, 0.97), toneMapped: false });
  return { body, wing, horn, spike, eyeWhite, iris, pupil, shine, lash, glow: glowU, wet: wetU } as any;
};

// ---------------------------------------------------------------------------------------------------- rig
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), M4 = new THREE.Matrix4();
export class Rig {
  bones = new Map<string, THREE.Bone>();
  private restQ = new Map<string, THREE.Quaternion>();
  private restP = new Map<string, THREE.Vector3>();
  private parQ = new Map<string, THREE.Quaternion>();
  private restInv = new Map<string, THREE.Matrix4>();
  data: any;
  constructor(readonly model: THREE.Object3D) {
    model.updateMatrixWorld(true);
    const rootInv = model.matrixWorld.clone().invert();
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone);
      if (typeof o.userData?.dragon === "string") this.data = JSON.parse(o.userData.dragon);
    });
    for (const [n, b] of this.bones) {
      this.restQ.set(n, b.quaternion.clone()); this.restP.set(n, b.position.clone());
      const pm = rootInv.clone().multiply(b.parent!.matrixWorld), q = new THREE.Quaternion();
      pm.decompose(new THREE.Vector3(), q, new THREE.Vector3());
      this.parQ.set(n, q);
      this.restInv.set(n, rootInv.clone().multiply(b.matrixWorld).invert());
    }
  }
  reset() { for (const [n, b] of this.bones) { b.quaternion.copy(this.restQ.get(n)!); b.position.copy(this.restP.get(n)!); b.scale.set(1, 1, 1); } }
  /** the rotations (model axes, each in its parent's carried frame, as rotate() takes them) that move a wing's joints
   *  from rest onto a fold target (given for the left wing; mirrored for R), keeping the membrane facing F.n */
  wingFold(S: "L" | "R", F: NonNullable<KindDef["fold"]>) {
    const w = this.data?.wings?.[S];
    if (!w || !this.bones.has("wing" + S + "1")) return null;
    const m = S === "L" ? 1 : -1, mir = (v: number[]) => new THREE.Vector3(v[0] * m, v[1], v[2]);
    const v3 = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]);
    const root = v3(w.root), elbow = v3(w.elbow), wrist = v3(w.wrist), tips: THREE.Vector3[] = w.tips.map(v3);
    const n0 = tips[0].clone().sub(wrist).cross(tips[tips.length - 1].clone().sub(wrist)).normalize();
    if (n0.y < 0) n0.negate();
    const n1 = mir(F.n).normalize();
    const basis = (a: THREE.Vector3, n: THREE.Vector3) => {
      const x = a.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(), z = x.clone().cross(y);
      return new THREE.Matrix4().makeBasis(x, y, z);
    };
    const rot = (a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3) =>
      new THREE.Quaternion().setFromRotationMatrix(basis(a1, b1).multiply(basis(a0, b0).transpose()));
    const q1 = rot(elbow.clone().sub(root), n0, mir(F.elbow).sub(root), n1), q1i = q1.clone().invert();
    const q2 = rot(wrist.clone().sub(elbow), n0, mir(F.wrist).sub(mir(F.elbow)).applyQuaternion(q1i), n1.clone().applyQuaternion(q1i));
    const q12i = q1.clone().multiply(q2).invert();
    const qf = tips.map((t, i) => rot(t.clone().sub(wrist), n0, mir(F.tips[i]).sub(mir(F.wrist)).applyQuaternion(q12i), n1.clone().applyQuaternion(q12i)));
    return { q1, q2, qf };
  }
  /** rotate a bone by q, given in the model's own axes (relative to its parent's rest frame, carried by the parent) */
  rotate(name: string, q: THREE.Quaternion) {
    const b = this.bones.get(name), p = this.parQ.get(name);
    if (!b || !p) return;
    Q2.copy(p).invert().multiply(q).multiply(p);
    b.quaternion.premultiply(Q2);
  }
  /** pitch (+ = nose down / a backward-pointing bone's tip up), yaw (+ = turn to its left), roll, degrees */
  euler(name: string, p: number, y: number, r: number) {
    if (!p && !y && !r) return;
    Q.setFromEuler(E.set(p * D2R, y * D2R, r * D2R, "YXZ"));
    this.rotate(name, Q);
  }
  axis(name: string, ax: THREE.Vector3, deg: number) { if (deg) { Q.setFromAxisAngle(ax, deg * D2R); this.rotate(name, Q); } }
  /** a point given in the model's rest space, carried by a bone, in world space */
  track(bone: string, p: V3 | number[], out = new THREE.Vector3()) {
    const b = this.bones.get(bone)!;
    return out.set(p[0], p[1], p[2]).applyMatrix4(this.restInv.get(bone)!).applyMatrix4(b.matrixWorld);
  }
}

// ---------------------------------------------------------------------------------------------------- poses
type Ang = Record<string, V3>;
type St = { a: Ang; lift: number; fwd: number; side: number; pitch: number; roll: number; yaw: number; jaw: number; lid: number; lidL: number; lidR: number;
  eyeY: number; eyeP: number; flap: number; flapAmp: number; wf: number };
const newSt = (): St => ({ a: {}, lift: 0, fwd: 0, side: 0, pitch: 0, roll: 0, yaw: 0, jaw: 0, lid: 0, lidL: 0, lidR: 0, eyeY: 0, eyeP: 0, flap: 0, flapAmp: 0, wf: 0 });
const add = (s: St, b: string, p: number, y = 0, r = 0, k = 1) => { const a = (s.a[b] ??= [0, 0, 0]); a[0] += p * k; a[1] += y * k; a[2] += r * k; };
/** the same angles on the left and (mirrored) right bone */
const side = (b: string, s: "L" | "R") => (b.includes("%") ? b.replace("%", s) : b + s);
const addLR = (s: St, b: string, p: number, y = 0, r = 0, k = 1) => { add(s, side(b, "L"), p, y, r, k); add(s, side(b, "R"), p, -y, -r, k); };
const addFinger = (s: St, p: number, y: number, r: number, k = 1) => { for (let i = 1; i <= 3; i++) addLR(s, "finger%" + i, p, y * (0.6 + i * 0.25), r, k); };
const lerpSt = (A: St, B: St, t: number): St => {
  if (t <= 0) return A; if (t >= 1) return B;
  const o = newSt();
  for (const k of new Set([...Object.keys(A.a), ...Object.keys(B.a)])) {
    const a = A.a[k] ?? [0, 0, 0], b = B.a[k] ?? [0, 0, 0];
    o.a[k] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  for (const k of ["lift", "fwd", "side", "pitch", "roll", "yaw", "jaw", "lid", "lidL", "lidR", "eyeY", "eyeP", "flap", "flapAmp", "wf"] as const) (o as any)[k] = (A as any)[k] + ((B as any)[k] - (A as any)[k]) * t;
  return o;
};
const mergeSt = (s: St, d: St, k = 1) => {
  for (const [b, v] of Object.entries(d.a)) add(s, b, v[0], v[1], v[2], k);
  for (const key of ["lift", "fwd", "side", "pitch", "roll", "yaw", "jaw", "lid", "lidL", "lidR", "eyeY", "eyeP", "wf"] as const) (s as any)[key] += (d as any)[key] * k;
};

/** fold the wings (k = 1: the kind's standing fold; tight() for the full tuck; negative k opens them a little) */
const foldWings = (s: St, kind: DragonKind, k = 1) => { s.wf += k * (DRAGON_KINDS[kind].fold?.rest ?? 1); };
const tuckWings = (s: St) => { s.wf = 1; };
/** tail curve: per-bone pitch (+ = up for a tail) and yaw (+ = towards the dragon's left) */
const curlTail = (s: St, pitch: number[], yaw: number[], k = 1) => { for (let i = 0; i < 6; i++) add(s, "tail" + (i + 1), pitch[i] ?? 0, yaw[i] ?? 0, 0, k); };

export const basePose = (name: string, kind: DragonKind): St => {
  const s = newSt(), pip = kind === "pip", K = DRAGON_KINDS[kind];
  switch (name) {
    case "sit": {
      add(s, "hips", -38); add(s, "spine", -10); add(s, "chest", -6);
      add(s, "neck1", 18); add(s, "neck2", 12); add(s, "head", 16);
      addLR(s, "thigh", -12); addLR(s, "shin", 50); addLR(s, "foot", 0);
      addLR(s, "arm", 24, 0, -6); addLR(s, "forearm", -40); addLR(s, "paw", 30);
      curlTail(s, [32, 10, -6, -8, -8, -8], pip ? [10, 25, 30, 35, 40, 40] : [8, 16, 20, 22, 22, 18]);
      s.lift = -K.sitDrop; tuckWings(s);
      break;
    }
    case "lie": {
      // curled up asleep: belly on the ground, hind legs tucked, front paws forward, the head resting on them turned a
      // little to one side, the tail wrapped round, wings tucked, eyes closed
      addLR(s, "thigh", -45); addLR(s, "shin", 95); addLR(s, "foot", -50);
      if (pip) {
        addLR(s, "arm", -30); addLR(s, "forearm", -10); addLR(s, "paw", 20);
        add(s, "neck1", 22, 10); add(s, "neck2", 16, 10); add(s, "head", 10, 2, -8);
      } else { // the neck round to the side, the head on the ground by the front paws
        addLR(s, "arm", 50); addLR(s, "forearm", -110); addLR(s, "paw", 60);
        add(s, "spine", 0, -8); add(s, "chest", 0, -10);
        add(s, "neck1", 14, -24); add(s, "neck2", 14, -24); add(s, "neck3", 10, -20); add(s, "head", 10, -22, 14);
      }
      curlTail(s, [-10, -4, 0, 0, 0, 0], [-30, -40, -45, -45, -42, -36]);
      s.lift = -K.belly * (pip ? 0.45 : 0.92); s.lid = 1; tuckWings(s);
      break;
    }
    case "fly": {
      addLR(s, "thigh", 60); addLR(s, "shin", 25); addLR(s, "foot", 30);
      addLR(s, "arm", 30); addLR(s, "forearm", -100); addLR(s, "paw", 40);
      add(s, "neck1", 10); add(s, "neck2", 6); add(s, "head", -4);
      curlTail(s, [-10, -6, -4, -2, 2, 4], [0, 0, 0, 0, 0, 0]);
      s.flapAmp = 1; s.wf = 0;
      break;
    }
    case "perch": {
      // sitting up small and neat (in a palm, on a shoulder): like sit, a bit more upright, paws together in front
      add(s, "hips", -46); add(s, "spine", -12); add(s, "chest", -6);
      add(s, "neck1", 20); add(s, "neck2", 14); add(s, "head", 20);
      addLR(s, "thigh", -14); addLR(s, "shin", 58); addLR(s, "foot", 0);
      addLR(s, "arm", 10, 0, -14); addLR(s, "forearm", -60); addLR(s, "paw", 40);
      curlTail(s, [40, 12, -10, -14, -16, -16], [14, 30, 38, 40, 42, 40]);
      s.lift = -K.sitDrop * 1.1; tuckWings(s);
      break;
    }
    case "wade": {
      // standing in deep water: the neck up and stretched, head level, tail floating up, wings held tight
      add(s, "spine", -4); add(s, "chest", -6); add(s, "neck1", -10); add(s, "neck2", -6); add(s, "head", 14);
      addLR(s, "arm", -8); addLR(s, "forearm", 10);
      curlTail(s, [6, 6, 6, 4, 2, 0], [0, 3, 5, 6, 6, 5]);
      tuckWings(s);
      break;
    }
    case "egg": return basePose("perch", kind);
    case "squashed": {
      // crammed into a ball (inside a bubble): the back arched round, the head tucked down under the chest, legs drawn in,
      // the tail wrapped round under and beside the head, wings tight, eyes squeezed half shut
      add(s, "spine", 30); add(s, "chest", 30);
      add(s, "neck1", 18, 4); add(s, "neck2", 14, 4); add(s, "neck3", 8, 2); add(s, "head", -38, 4, 8);
      addLR(s, "thigh", -45); addLR(s, "shin", 95); addLR(s, "foot", -50);
      addLR(s, "arm", 50); addLR(s, "forearm", -110); addLR(s, "paw", 60);
      curlTail(s, [-50, -44, -38, -32, -26, -20], [-6, -8, -10, -10, -8, -6]);
      s.pitch = -22; s.lid = 0.5; tuckWings(s);
      // centre the ball on pos (measured: the curled body's bounding-box centre, in lengths)
      const c = ({ pip: [0.185, 0.016], fire: [0.141, 0], hugo: [0.15, 0.0045], wind: [0.1215, 0.0416], stone: [0.095, -0.037] } as Record<string, number[]>)[kind];
      s.lift = -c[0] * K.len; s.fwd = -c[1] * K.len;
      // (head tucked over the paws with the face looking out and down: seen from the front of the ball)
      break;
    }
    case "run":
    case "stand":
    default: {
      curlTail(s, pip ? [14, 18, 22, 30, 38, 46] : [4, 4, 5, 6, 8, 10], pip ? [0, 4, 8, 10, 12, 14] : [0, 2, 3, 4, 4, 4]);
      if (pip) add(s, "head", 0, 0, 6);
      foldWings(s, kind);
    }
  }
  return s;
};

// ---------------------------------------------------------------------------------------------------- path
type PathKey = { f: number; pos: V3 };
const pathPos = (keys: PathKey[], f: number, out: THREE.Vector3) => {
  const n = keys.length;
  if (f <= keys[0].f) return out.set(...keys[0].pos);
  if (f >= keys[n - 1].f) return out.set(...keys[n - 1].pos);
  let i = 0;
  while (i < n - 2 && keys[i + 1].f <= f) i++;
  const k0 = keys[Math.max(0, i - 1)], k1 = keys[i], k2 = keys[i + 1], k3 = keys[Math.min(n - 1, i + 2)];
  const dt = k2.f - k1.f, u = (f - k1.f) / dt;
  const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
  const r: number[] = [];
  for (let a = 0; a < 3; a++) {
    const m1 = i === 0 ? (k2.pos[a] - k1.pos[a]) : ((k2.pos[a] - k0.pos[a]) / (k2.f - k0.f)) * dt;
    const m2 = i + 2 >= n ? (k2.pos[a] - k1.pos[a]) : ((k3.pos[a] - k1.pos[a]) / (k3.f - k1.f)) * dt;
    r.push(h00 * k1.pos[a] + h10 * m1 + h01 * k2.pos[a] + h11 * m2);
  }
  return out.set(r[0], r[1], r[2]);
};
const PA = new THREE.Vector3(), PB = new THREE.Vector3();
/** heading (rad, 0 = +z), climb (rad), speed (studs/frame) and turn rate on a path at frame f */
const pathMotion = (keys: PathKey[], f: number) => {
  const a = pathPos(keys, f - 1, PA.clone()), b = pathPos(keys, f + 1, PB.clone());
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, hs = Math.hypot(dx, dz) / 2;
  const a2 = pathPos(keys, f - 3, new THREE.Vector3()), b2 = pathPos(keys, f + 3, new THREE.Vector3());
  const h0 = Math.atan2(a.x - a2.x, a.z - a2.z), h1 = Math.atan2(b2.x - b.x, b2.z - b.z);
  let dh = h1 - h0; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
  return { heading: hs > 1e-4 ? Math.atan2(dx, dz) : NaN, climb: Math.atan2(dy / 2, Math.max(hs, 1e-4)), speed: Math.hypot(dx, dy, dz) / 2, turn: dh / 4 };
};
/** distance walked along the path up to frame f (for the leg cycle) */
const pathDist = (keys: PathKey[], f: number) => {
  let d = 0; const a = new THREE.Vector3(), b = new THREE.Vector3();
  const f0 = keys[0].f, f1 = Math.min(f, keys[keys.length - 1].f);
  pathPos(keys, f0, a);
  for (let t = f0 + 1; t <= f1; t += 1) { pathPos(keys, t, b); d += Math.hypot(b.x - a.x, b.z - a.z); a.copy(b); }
  if (f1 > f0 && f1 % 1) { pathPos(keys, f1, b); d += Math.hypot(b.x - a.x, b.z - a.z); }
  return d;
};

// ---------------------------------------------------------------------------------------------------- particles
const NOISE = /* glsl */ `
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }`;
const BILL_VERT = /* glsl */ `
  attribute vec3 iPos; attribute vec4 iA; attribute float iSize;
  varying vec2 vUv; varying vec4 vA;
  void main() {
    vUv = uv; vA = iA;
    vec4 mv = viewMatrix * vec4(iPos, 1.0);
    float c = cos(iA.w * 6.2831), s = sin(iA.w * 6.2831);
    mv.xy += mat2(c, s, -s, c) * position.xy * iSize;
    gl_Position = projectionMatrix * mv;
  }`;
/** camera-facing quads in world space, one draw call; per particle: position, size, (age, seed, alpha, spin) */
class Billboards {
  mesh: THREE.Mesh; pos: Float32Array; a: Float32Array; size: Float32Array;
  constructor(readonly n: number, mat: THREE.ShaderMaterial) {
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.setAttribute("uv", q.getAttribute("uv"));
    this.pos = new Float32Array(n * 3); this.a = new Float32Array(n * 4); this.size = new Float32Array(n);
    g.setAttribute("iPos", new THREE.InstancedBufferAttribute(this.pos, 3));
    g.setAttribute("iA", new THREE.InstancedBufferAttribute(this.a, 4));
    g.setAttribute("iSize", new THREE.InstancedBufferAttribute(this.size, 1));
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.matrixWorldAutoUpdate = false;
  }
  set(i: number, p: THREE.Vector3, size: number, age: number, seed: number, alpha: number, spin: number) {
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.size[i] = size; this.a[i * 4] = age; this.a[i * 4 + 1] = seed; this.a[i * 4 + 2] = alpha; this.a[i * 4 + 3] = spin;
  }
  hide(i: number) { this.size[i] = 0; this.a[i * 4 + 2] = 0; }
  flush() { const g = this.mesh.geometry; for (const k of ["iPos", "iA", "iSize"]) (g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true; }
}
const premult = { transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation } as const;
const fireMaterial = () => new THREE.ShaderMaterial({
  ...premult, uniforms: { uT: { value: 0 }, uGain: { value: 0.95 }, uOcc: { value: 0.9 } }, vertexShader: BILL_VERT,
  // mostly "over" blended (not additive), so a thick jet keeps its colour instead of adding up to white: a yellow-white
  // core only where the jet leaves the mouth, then yellow, orange, red, and soot at the tip; ragged licking edges
  fragmentShader: /* glsl */ `${NOISE}
    uniform float uT, uGain, uOcc; varying vec2 vUv; varying vec4 vA;
    void main() {
      vec2 p = vUv * 2.0 - 1.0; float r = length(p);
      float n = fbm(vUv * 2.6 + vec2(vA.y * 17.0, vA.y * 5.0 - uT * 2.6 - vA.x * 3.0));
      float n2 = fbm(vUv * 6.0 + vec2(vA.y * 3.0 - uT * 1.7, vA.y * 11.0));
      float d = r + (n - 0.5) * 0.75 + (n2 - 0.5) * 0.32;
      float edge = 0.66 - vA.x * 0.12;
      float body = smoothstep(edge, edge - 0.16, d);
      float inner = smoothstep(edge - 0.12, edge - 0.55, d);
      float heat = clamp(1.0 - vA.x * 1.2 + inner * 0.22 + (n - 0.5) * 0.22, 0.0, 1.0);
      vec3 cCore = vec3(1.0, 0.9, 0.62), cYel = vec3(1.0, 0.68, 0.14), cOr = vec3(0.95, 0.34, 0.05), cRed = vec3(0.55, 0.09, 0.02), cSoot = vec3(0.11, 0.07, 0.05);
      vec3 col = heat > 0.84 ? mix(cYel, cCore, (heat - 0.84) / 0.16) : heat > 0.52 ? mix(cOr, cYel, (heat - 0.52) / 0.32)
        : heat > 0.24 ? mix(cRed, cOr, (heat - 0.24) / 0.28) : mix(cSoot, cRed, heat / 0.24);
      float a = body * vA.z;
      gl_FragColor = vec4(col * a * uGain, a * uOcc);
    }` });
const smokeMaterial = (color: string) => new THREE.ShaderMaterial({
  ...premult, uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color(color) } }, vertexShader: BILL_VERT,
  fragmentShader: /* glsl */ `${NOISE}
    uniform float uT; uniform vec3 uColor; varying vec2 vUv; varying vec4 vA;
    void main() {
      vec2 p = vUv * 2.0 - 1.0; float r = length(p);
      float n = fbm(vUv * 2.0 + vec2(vA.y * 13.0, vA.y * 7.0 - uT * 0.6));
      float a = smoothstep(1.0, 0.2, r * (0.8 + 0.7 * (1.0 - n))) * vA.z;
      vec3 c = uColor * (0.8 + 0.4 * n);
      gl_FragColor = vec4(c * a, a);
    }` });

/** a continuous stream of particles born between t0 and t1: slot i holds every particle born at t0 + (i + kN) * life / N */
/** a little flame on a tail tip: three additive teardrops (red-orange, orange-yellow, a white-yellow core) that
 *  stand upright and flicker every frame */
class TailFlame {
  group = new THREE.Group(); planes: THREE.Mesh[] = []; mats: THREE.ShaderMaterial[] = [];
  constructor(seed: number) {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.38, 0);
    const cols: [string, string][] = [["#ff3a0a", "#ff8a1a"], ["#ff8a1a", "#ffd23a"], ["#ffd23a", "#fff6d0"]];
    cols.forEach(([edge, core], i) => {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
        uniforms: { uEdge: { value: new THREE.Color(edge) }, uCore: { value: new THREE.Color(core) }, uT: { value: 0 }, uA: { value: 1 }, uS: { value: seed * 0.37 + i * 1.7 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: /* glsl */ `
          uniform vec3 uEdge, uCore; uniform float uT, uA, uS; varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;                       // x -1..1, y -1 (bottom) .. 1 (tip)
            float t = clamp((p.y + 0.45) / 1.45, 0.0, 1.0);
            float sway = (sin(p.y * 4.0 - uT * 9.0 + uS) * 0.12 + sin(p.y * 7.0 - uT * 13.0 + uS * 2.0) * 0.05) * t;
            float x = p.x - sway;
            float w = p.y < -0.45 ? sqrt(max(0.0, 0.3025 - (p.y + 0.45) * (p.y + 0.45))) * 1.09 : 0.6 * pow(1.0 - t, 1.25);
            float a = smoothstep(w, w * 0.35, abs(x)) * smoothstep(-1.0, -0.8, p.y);
            float core = smoothstep(w * 0.75, 0.0, abs(x)) * (1.0 - t * 0.7);
            vec3 col = mix(uEdge, uCore, core);
            gl_FragColor = vec4(col * a * uA, a * uA);
          }` });
      const pl = new THREE.Mesh(geo, m);
      pl.matrixAutoUpdate = false; pl.matrixWorldAutoUpdate = false; pl.frustumCulled = false; pl.renderOrder = 3 + i;
      this.planes.push(pl); this.mats.push(m); this.group.add(pl);
    });
  }
  /** at: the tail tip (world); h: flame height; cam: to face */
  update(f: number, at: THREE.Vector3, h: number, alpha: number, cam: THREE.Camera, seed: number) {
    const camP = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const yaw = Math.atan2(camP.x - at.x, camP.z - at.z);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.planes.forEach((pl, i) => {
      const k = [1, 0.72, 0.42][i];
      const fl = 1 + 0.16 * Math.sin(f * 0.83 + i * 2.1 + seed) + 0.1 * Math.sin(f * 1.91 + i + seed * 3) + 0.12 * (hash01(Math.floor(f) * 3 + i, seed) - 0.5);
      const hh = h * k * fl, ww = h * k * (0.62 + 0.06 * Math.sin(f * 1.3 + i));
      pl.matrixWorld.compose(at, q, new THREE.Vector3(ww, hh, 1));
      this.mats[i].uniforms.uT.value = f / 30; this.mats[i].uniforms.uA.value = alpha * (i === 2 ? 0.9 : 0.8);
    });
    this.group.visible = alpha > 0.01;
  }
}
const streamSlots = (f: number, t0: number, t1: number, life: number, n: number, seed: number, each: (i: number, u: number, born: number, k: number) => void, hide: (i: number) => void) => {
  const dt = life / n;
  for (let i = 0; i < n; i++) {
    const c = Math.floor((f - t0 - i * dt) / life);
    let born = t0 + (i + c * n) * dt + hash01(i + c * n * 7, seed) * dt * 0.8, k = c;
    if (born > f) { born -= life; k -= 1; }
    const age = f - born;
    if (born < t0 - 1e-6 || born > t1 || age < 0 || age > life) { hide(i); continue; }
    each(i, age / life, born, i + k * n);
  }
};

type Breath = { f0: number; f1: number; origin: THREE.Vector3; dir: THREE.Vector3; len: number; width: number; power: number; gutter: number };
class FireJet {
  group = new THREE.Group(); fire: Billboards; smoke: Billboards; light: THREE.PointLight; light2: THREE.PointLight; mat = fireMaterial(); smat = smokeMaterial("#2e2826");
  constructor(readonly seed: number) {
    this.fire = new Billboards(150, this.mat); this.smoke = new Billboards(40, this.smat);
    this.fire.mesh.renderOrder = 6; this.smoke.mesh.renderOrder = 5;
    this.light = new THREE.PointLight("#ff8a2a", 0, 10, 1.6); this.light2 = new THREE.PointLight("#ff7a1a", 0, 10, 1.6);
    this.group.add(this.smoke.mesh, this.fire.mesh, this.light, this.light2);
  }
  update(f: number, b: Breath | null) {
    this.mat.uniforms.uT.value = f / 30; this.smat.uniforms.uT.value = f / 30;
    if (!b) { for (let i = 0; i < this.fire.n; i++) this.fire.hide(i); for (let i = 0; i < this.smoke.n; i++) this.smoke.hide(i); this.fire.flush(); this.smoke.flush(); this.light.intensity = this.light2.intensity = 0; return; }
    const life = 22, P = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const s1 = new THREE.Vector3().crossVectors(b.dir, Math.abs(b.dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize(), s2 = new THREE.Vector3().crossVectors(b.dir, s1).normalize();
    const vis = (born: number) => b.power * (b.gutter > 0 ? 0.35 + 0.65 * hash01(Math.floor(born / 3), this.seed + 5) ** 2 : 1);
    streamSlots(f, b.f0, b.f1, life, this.fire.n, this.seed, (i, u, born, k) => {
      const h = (a: number) => hash01(k * 5 + a, this.seed) - 0.5, L = b.len * (1 - b.gutter * 0.75) * vis(born);
      const d = L * (1.25 * u - 0.25 * u * u);
      const spread = b.width * (0.1 + 0.95 * u);
      P.copy(b.origin).addScaledVector(b.dir, d).addScaledVector(s1, h(1) * spread).addScaledVector(s2, h(2) * spread).addScaledVector(up, b.len * 0.08 * u * u);
      const sz = b.width * (0.28 + 1.5 * u) * (0.75 + 0.5 * (h(3) + 0.5)) * Math.max(0.3, vis(born));
      const a = sstep(0, 0.06, u) * (1 - sstep(0.55, 1, u)) * vis(born);
      this.fire.set(i, P, sz, u, h(4) + 0.5, a, h(5));
    }, (i) => this.fire.hide(i));
    // dark smoke curling off the tip: born where the flame dies, drifting on, rising and swirling round the jet's axis
    streamSlots(f, b.f0 + 5, b.f1 + 8, life * 2.2, this.smoke.n, this.seed + 1, (i, u, born, k) => {
      const h = (a: number) => hash01(k * 3 + a, this.seed + 9) - 0.5, L = b.len * (1 - b.gutter * 0.75) * (b.gutter > 0 ? Math.max(0.3, vis(born)) : 1);
      const d = L * (0.62 + 0.55 * u);
      const spread = b.width * (0.35 + 1.1 * u), ang = h(1) * 6.28 + u * 2.6 * (h(6) > 0 ? 1 : -1);
      P.copy(b.origin).addScaledVector(b.dir, d).addScaledVector(s1, Math.cos(ang) * spread * (0.6 + h(2))).addScaledVector(s2, Math.sin(ang) * spread * (0.6 + h(2)))
        .addScaledVector(up, b.len * 0.22 * u);
      this.smoke.set(i, P, b.width * (0.9 + 1.9 * u) * (b.gutter > 0 ? 0.6 : 1), u, h(4) + 0.5, 0.5 * sstep(0, 0.15, u) * (1 - sstep(0.4, 1, u)) * b.power * (b.gutter > 0 ? 0.55 : 1), h(5));
    }, (i) => this.smoke.hide(i));
    this.fire.flush(); this.smoke.flush();
    const on = env(f, b.f0, b.f1 + 10, 4, 12) * b.power, fl = 0.8 + 0.3 * hash01(Math.floor(f), this.seed + 2);
    const reach = b.len * 1.6;
    this.light.distance = this.light2.distance = reach;
    this.light.intensity = on * fl * b.width * b.width * 6;
    this.light2.intensity = on * fl * b.width * b.width * 7;
    this.light.position.copy(b.origin).addScaledVector(b.dir, b.width * 0.8);
    this.light2.position.copy(b.origin).addScaledVector(b.dir, b.len * 0.45);
  }
}

/** wind: thin streaks flying out along a direction, spiralling a little, plus fine spray */
const streakMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color("#f4fbff") } },
  vertexShader: /* glsl */ `
    attribute vec3 iPos; attribute vec3 iDir; attribute vec2 iWL; attribute float iAlpha;
    varying vec2 vUv; varying float vA;
    void main() {
      vUv = uv; vA = iAlpha;
      vec3 p = iPos + iDir * (position.y * iWL.y);
      vec3 toCam = normalize(cameraPosition - p);
      vec3 side = normalize(cross(iDir, toCam));
      p += side * position.x * iWL.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor; varying vec2 vUv; varying float vA;
    void main() { float a = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y); gl_FragColor = vec4(uColor, a * vA); }`,
});
class Gust {
  group = new THREE.Group(); mesh: THREE.Mesh; pos: Float32Array; dir: Float32Array; wl: Float32Array; al: Float32Array; spray: Billboards; n = 80;
  constructor(readonly seed: number) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    q.translate(0, 0.5, 0);
    g.index = q.index; g.setAttribute("position", q.getAttribute("position")); g.setAttribute("uv", q.getAttribute("uv"));
    this.pos = new Float32Array(this.n * 3); this.dir = new Float32Array(this.n * 3); this.wl = new Float32Array(this.n * 2); this.al = new Float32Array(this.n);
    g.setAttribute("iPos", new THREE.InstancedBufferAttribute(this.pos, 3)); g.setAttribute("iDir", new THREE.InstancedBufferAttribute(this.dir, 3));
    g.setAttribute("iWL", new THREE.InstancedBufferAttribute(this.wl, 2)); g.setAttribute("iAlpha", new THREE.InstancedBufferAttribute(this.al, 1));
    g.instanceCount = this.n;
    this.mesh = new THREE.Mesh(g, streakMaterial());
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.matrixWorldAutoUpdate = false; this.mesh.renderOrder = 6;
    this.spray = new Billboards(60, smokeMaterial("#ffffff"));
    this.group.add(this.mesh, this.spray.mesh);
  }
  update(f: number, b: { f0: number; f1: number; origin: THREE.Vector3; dir: THREE.Vector3; len: number; width: number } | null) {
    const flush = () => { for (const k of ["iPos", "iDir", "iWL", "iAlpha"]) ((this.mesh.geometry as THREE.InstancedBufferGeometry).getAttribute(k) as THREE.BufferAttribute).needsUpdate = true; this.spray.flush(); };
    if (!b) { this.al.fill(0); for (let i = 0; i < this.spray.n; i++) this.spray.hide(i); flush(); return; }
    const life = 16, up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), D = new THREE.Vector3();
    const s1 = new THREE.Vector3().crossVectors(b.dir, Math.abs(b.dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize(), s2 = new THREE.Vector3().crossVectors(b.dir, s1).normalize();
    streamSlots(f, b.f0, b.f1, life, this.n, this.seed, (i, u, _born, k) => {
      const h = (a: number) => hash01(k * 7 + a, this.seed);
      const ang = h(1) * Math.PI * 2 + u * (h(6) - 0.5) * 3, rad = b.width * (0.1 + 0.9 * u) * Math.sqrt(h(2));
      const d = b.len * u;
      P.copy(b.origin).addScaledVector(b.dir, d).addScaledVector(s1, Math.cos(ang) * rad).addScaledVector(s2, Math.sin(ang) * rad);
      D.copy(b.dir).addScaledVector(s1, -Math.sin(ang) * (h(6) - 0.5) * 0.6).addScaledVector(s2, Math.cos(ang) * (h(6) - 0.5) * 0.6).normalize();
      this.pos.set([P.x, P.y, P.z], i * 3); this.dir.set([D.x, D.y, D.z], i * 3);
      this.wl[i * 2] = b.width * (0.02 + 0.03 * h(3)); this.wl[i * 2 + 1] = b.len * (0.14 + 0.2 * h(4));
      this.al[i] = 0.85 * sstep(0, 0.15, u) * (1 - sstep(0.6, 1, u)) * (0.55 + 0.45 * h(5));
    }, (i) => { this.al[i] = 0; });
    streamSlots(f, b.f0, b.f1, life * 1.4, this.spray.n, this.seed + 3, (i, u, _b, k) => {
      const h = (a: number) => hash01(k * 5 + a, this.seed + 7) - 0.5;
      P.copy(b.origin).addScaledVector(b.dir, b.len * 0.9 * u).addScaledVector(s1, h(1) * b.width * (0.2 + u)).addScaledVector(s2, h(2) * b.width * (0.2 + u));
      this.spray.set(i, P, b.width * (0.06 + 0.3 * u), u, h(3) + 0.5, 0.3 * (1 - u), h(4));
    }, (i) => this.spray.hide(i));
    flush();
  }
}

// ---------------------------------------------------------------------------------------------------- the effect
type Act = { f: number; act: string; dur?: number; at?: V3; to?: V3; dir?: V3; length?: number; width?: number; power?: number; depth?: number; out?: [number, number]; hit?: V3; foot?: "L" | "R"; fizzle?: boolean; pop?: number };

export const buildDragon = (p: Record<string, any>, seed: number): Vfx & { rig: Rig } => {
  const kind: DragonKind = (p.kind as DragonKind) in DRAGON_KINDS ? p.kind : "fire";
  const K = DRAGON_KINDS[kind];
  const cols: Cols = { ...K.cols, ...(p.colors ?? {}) };
  const top = new THREE.Group(), inner = new THREE.Group(), world = new THREE.Group();
  world.matrixAutoUpdate = false; world.matrixWorldAutoUpdate = false;
  top.add(inner, world);
  const model = models.get(K.model)({}, seed).object;
  inner.add(model);
  const rig = new Rig(model);
  const data = rig.data ?? {};
  // models are built about a stud long; K.len is the length at scale 1
  model.scale.setScalar(K.len / (data.length ?? K.len));
  // the fold target: the kind's own, or where the model's folded wing lies (its knuckle and finger tips)
  let fold = K.fold;
  if (!fold && data.folded?.L && data.wings?.L) {
    const w = data.wings.L, fl = data.folded.L, r = w.root as V3, k = fl.knuckle as V3;
    const a = new THREE.Vector3(...k).sub(new THREE.Vector3(...r)), t3 = new THREE.Vector3(...(fl.tips[fl.tips.length - 1] as V3)).sub(new THREE.Vector3(...r));
    const n = a.clone().cross(t3).normalize(); if (n.x < 0) n.negate();
    fold = { elbow: [r[0] + (k[0] - r[0]) * 0.5 + n.x * 0.02, r[1] + (k[1] - r[1]) * 0.5 + 0.03, r[2] + (k[2] - r[2]) * 0.5] as V3, wrist: k, tips: fl.tips, n: n.toArray() as V3, rest: 1 };
  }
  const wingQ = fold ? { L: rig.wingFold("L", fold), R: rig.wingFold("R", fold) } : { L: null, R: null }, QW = new THREE.Quaternion();
  const openParts: THREE.Object3D[] = [], foldParts: THREE.Object3D[] = [], foldMats: THREE.Material[] = [];
  const fade = (m: THREE.Material, a: number) => { m.opacity = a; m.transparent = a < 0.999; m.depthWrite = a > 0.5; };
  // ---- materials
  const ckey = JSON.stringify(cols);
  const selfShadow: boolean = p.selfShadow ?? K.len * (p.scale ?? 1) > 3;
  const mats = makeMaterials(kind, cols);
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    m.frustumCulled = false; m.castShadow = true; m.receiveShadow = selfShadow;
    const name = ((Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material).name;
    if (name === "body") { m.geometry = colourGeometry(m.geometry, cols, ckey); m.material = mats.body; }
    else if (name === "iris") { m.geometry = irisGeometry(m.geometry, cols.eye); m.material = mats.iris; }
    else if ((mats as any)[name]) m.material = (mats as any)[name];
    if (name === "shine") m.castShadow = false;
    if ((p.hide as string[] | undefined)?.includes(m.name)) m.visible = false; // debugging: hide named parts
    if (p.debug === "normals") m.material = new THREE.MeshNormalMaterial({ flatShading: false });
    if (p.debug === "wire") m.material = new THREE.MeshBasicMaterial({ color: "#203040", wireframe: true });
    if (/^wing(bone|claw)?$/.test(m.name)) openParts.push(m);
    if (/^wingFold/.test(m.name)) { // the folded wing has its own materials so it can fade in
      foldParts.push(m);
      const fm = name === "body" ? new THREE.MeshPhysicalMaterial({ color: cols.body, roughness: mats.body.roughness, clearcoat: mats.body.clearcoat, clearcoatRoughness: 0.45, sheen: mats.body.sheen, sheenColor: mats.body.sheenColor, sheenRoughness: 0.45 })
        : ((mats as any)[name] as THREE.Material).clone();
      m.material = fm; foldMats.push(fm);
    }
    if (name === "wing") m.receiveShadow = false; // a thin lit membrane: no self-shadowing on its back face
  });
  const scale: number = p.scale ?? 1;
  // bob: 0 keeps the body (and a rider's seat) still relative to pos: no idle breathing sway, no flap or stride bounce
  const bobK: number = p.bob ?? 1;
  const glowAmt: number = p.glow ?? K.glow;
  const L = K.len;
  // ---- timeline
  const acts: Act[] = [...((p.acts ?? []) as Act[])].sort((a, b) => a.f - b.f);
  const poses: { f: number; pose: string }[] = typeof p.pose === "string" || p.pose === undefined ? [{ f: -1e9, pose: p.pose ?? "stand" }] : [...p.pose].sort((a: any, b: any) => a.f - b.f);
  const path: PathKey[] | null = Array.isArray(p.path) && p.path.length ? [...p.path].sort((a: any, b: any) => a.f - b.f) : null;
  const pos0 = new THREE.Vector3(...((p.pos ?? [0, 0, 0]) as V3));
  const rotY0 = (p.rotY ?? 0) * D2R;
  // ---- particle systems (world space)
  const jet = new FireJet(seed + 11), gust = new Gust(seed + 23);
  world.add(jet.group, gust.group);
  const tailFlame = K.tailFlame ? new TailFlame(seed) : null;
  if (tailFlame) world.add(tailFlame.group);
  const steamN = vfx.get("steam")({ count: 7, spread: 0.06 * L, rise: 0.55 * L, size: 0.22 * L, period: 50, opacity: 0.4, color: "#eeeeec" }, seed + 31);
  const steamB = vfx.get("steam")({ count: 12, spread: 0.3 * L, rise: 1.0 * L, size: 0.5 * L, period: 80, opacity: 0.33, color: "#e8e8e6" }, seed + 37);
  const steamHit = vfx.get("steam")({ count: 16, spread: 0.5 * K.fire.width * 2, rise: 0.6 * L, size: 1.2 * K.fire.width * 2, period: 45, opacity: 0.5, color: "#f0f0ee" }, seed + 41);
  const dust = vfx.get("steam")({ count: 14, spread: 0.2 * L, rise: 0.1 * L, size: 0.2 * L, period: 26, opacity: 0.5, color: "#b8a68a" }, seed + 53);
  const puff = vfx.get("steam")({ count: 7, spread: 0.05 * L, rise: 0.55 * L, size: 0.3 * L, period: 36, opacity: 0.6, color: "#d6d0ca" }, seed + 59);
  for (const s of [steamN, steamB, steamHit, dust, puff]) { s.object.visible = false; world.add(s.object); }
  // ember sprites in the nostrils (hugo, fire)
  // ---- the egg (hatch)
  const hatch = acts.find((a) => a.act === "hatch");
  let egg: ReturnType<typeof eggPieces> | null = null;
  const eggG = new THREE.Group();
  let stand: THREE.Object3D | null = null;
  if (hatch) {
    const ep = p.egg ?? {};
    egg = eggPieces(ep, (ep.seed as number) ?? seed);
    eggG.add(egg.bottom, egg.cap, ...egg.shards);
    if (ep.stand) { stand = models.get("dragonEggStand")({ color: ep.standColor }, seed).object; top.add(stand); eggG.position.y = STAND_TOP; }
    top.add(eggG);
  }
  const lookTarget = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), modelInv = new THREE.Matrix4();
  const eyes: any[] = data.eyes ?? [];
  const blinkPeriod = 90 + Math.floor(hash01(3, seed) * 50), blinkOff = Math.floor(hash01(7, seed) * blinkPeriod);

  const update = (f: number, cam: THREE.PerspectiveCamera) => {
    rig.reset();
    // ---------------- pose (blend between listed poses)
    let pi = 0;
    while (pi < poses.length - 1 && poses[pi + 1].f <= f) pi++;
    let st = basePose(poses[pi].pose, kind);
    if (pi > 0) { const prev = basePose(poses[pi - 1].pose, kind); st = lerpSt(prev, st, sstep(poses[pi].f, poses[pi].f + 12, f)); }
    const poseName = poses[pi].pose;
    // ---------------- where it is
    let px = pos0.x, py = pos0.y, pz = pos0.z, heading = rotY0, bank = 0, climb = 0, speed = 0, dist = 0;
    if (path) {
      const P = pathPos(path, f, tmp);
      px = P.x; py = P.y; pz = P.z;
      const m = pathMotion(path, f);
      if (!Number.isNaN(m.heading)) heading = m.heading + rotY0;
      else { // standing still at an end: keep the heading it arrived with
        const m2 = pathMotion(path, f <= path[0].f ? path[0].f + 1 : path[path.length - 1].f - 1);
        if (!Number.isNaN(m2.heading)) heading = m2.heading + rotY0;
      }
      speed = m.speed; climb = m.climb;
      bank = Math.max(-0.9, Math.min(0.9, -m.turn * (p.bank ?? 1) * 22));
      dist = pathDist(path, f);
    }
    // ---------------- idle life: breathing, a slow tail sway, blinking
    const breathe = Math.sin((f / (kind === "pip" ? 38 : 70)) * Math.PI * 2 + seed) * bobK;
    add(st, "spine", breathe * 1.2); add(st, "chest", -breathe * 1.6); add(st, "neck1", breathe * 0.8);
    for (let i = 1; i <= 6; i++) add(st, "tail" + i, 0, Math.sin(f / 45 + i * 0.6 + seed) * (poseName === "lie" ? 0.6 : 2.2));
    let blink = 0;
    if (p.blink !== false && poseName !== "lie") { const k = (Math.floor(f) + blinkOff) % blinkPeriod; blink = k < 5 ? Math.sin((k / 5) * Math.PI) : 0; }
    // ---------------- moving: flying flaps, walking legs
    const flying = poseName === "fly";
    if (flying || st.flapAmp > 0) {
      // one wingbeat: a quick powerful downstroke (42% of the beat) and a slower upstroke with the wing half folded;
      // the forearm and fingers follow the arm a little late, the body rises on the downstroke
      const A = st.flapAmp * (kind === "pip" ? 1.15 : 1), cyc = f / K.flap + seed * 0.137;
      const stroke = (x: number) => { const v = x - Math.floor(x); return v < 0.42 ? Math.cos((Math.PI * v) / 0.42) : -Math.cos((Math.PI * (v - 0.42)) / 0.58); };
      const upK = (x: number) => { const v = x - Math.floor(x); return v < 0.42 ? 0 : Math.sin((Math.PI * (v - 0.42)) / 0.58); };
      addLR(st, "wing%1", -6 * A * stroke(cyc - 0.05), -22 * A, (-12 + 44 * stroke(cyc)) * A); // swept forward, spread wide
      addLR(st, "wing%2", 0, 10 * A * upK(cyc - 0.06), 22 * A * stroke(cyc - 0.08));
      addFinger(st, 0, -6 * A * upK(cyc - 0.1), 14 * A * stroke(cyc - 0.14));
      st.wf += 0.3 * A * upK(cyc - 0.04);
      st.lift += 0.025 * L * A * stroke(cyc - 0.3) * bobK; st.pitch += 2.5 * A * stroke(cyc - 0.25) * bobK;
      add(st, "neck1", 3 * A * stroke(cyc - 0.35)); add(st, "head", -3 * A * stroke(cyc - 0.4));
      for (let i = 1; i <= 6; i++) add(st, "tail" + i, 4 * A * stroke(cyc - 0.3 - i * 0.07));
    }
    if (poseName === "wade") { // treading water: slow paddling legs, a bob, the tail swaying
      const ph = (f / 44) * Math.PI * 2 + seed;
      add(st, "thighL", Math.sin(ph) * 16); add(st, "thighR", Math.sin(ph + Math.PI) * 16);
      add(st, "armL", Math.sin(ph + Math.PI) * 20); add(st, "armR", Math.sin(ph) * 20);
      add(st, "forearmL", Math.max(0, Math.sin(ph + 2)) * 18); add(st, "forearmR", Math.max(0, Math.sin(ph + Math.PI + 2)) * 18);
      st.lift += Math.sin(ph * 2) * 0.012 * L * bobK; st.pitch += Math.sin(ph * 2 - 0.8) * 1.2 * bobK; st.roll += Math.sin(ph) * 1.5 * bobK;
      for (let i = 1; i <= 6; i++) add(st, "tail" + i, 0, Math.sin(ph * 0.5 - i * 0.5) * 4);
    }
    if (path && !flying && speed > 0.002 * L) {
      const run = poseName === "run" || acts.some((a) => a.act === "run" && f >= a.f - 2 && f < a.f + (a.dur ?? 1e9));
      const stride = L * (run ? 0.22 : 0.3), ph = (dist / stride) * Math.PI * 2, amp = run ? 38 : 24;
      if (run) { // a scamper: front and hind pairs together, a bounding back
        addLR(st, "thigh", Math.sin(ph) * amp); addLR(st, "shin", -Math.max(0, Math.sin(ph + 1)) * amp);
        addLR(st, "arm", Math.sin(ph + Math.PI) * amp); addLR(st, "forearm", Math.max(0, Math.sin(ph + Math.PI + 1)) * amp);
        add(st, "spine", Math.sin(ph) * 6 * bobK); st.lift += Math.abs(Math.sin(ph)) * 0.06 * L * bobK; st.pitch += Math.sin(ph) * 4 * bobK;
        for (let i = 1; i <= 6; i++) add(st, "tail" + i, -6, Math.sin(ph - i * 0.5) * 6);
        // wings stay tucked while scampering
      } else { // a trot: diagonal pairs
        add(st, "thighL", Math.sin(ph) * amp); add(st, "thighR", Math.sin(ph + Math.PI) * amp);
        add(st, "armL", Math.sin(ph + Math.PI) * amp); add(st, "armR", Math.sin(ph) * amp);
        add(st, "shinL", -Math.max(0, Math.sin(ph + 1.2)) * amp); add(st, "shinR", -Math.max(0, Math.sin(ph + Math.PI + 1.2)) * amp);
        add(st, "forearmL", Math.max(0, Math.sin(ph + Math.PI + 1.2)) * amp); add(st, "forearmR", Math.max(0, Math.sin(ph + 1.2)) * amp);
        st.lift += Math.abs(Math.sin(ph)) * 0.015 * L * bobK; st.roll += Math.sin(ph) * 2 * bobK;
        for (let i = 1; i <= 6; i++) add(st, "tail" + i, 0, Math.sin(ph - i * 0.6) * 4);
      }
    }
    // ---------------- acts
    let breath: Breath | null = null, gustB: { f0: number; f1: number; origin: THREE.Vector3; dir: THREE.Vector3; len: number; width: number } | null = null;
    let sulk = p.steam ? 1 : 0, wet = p.steam ? 0.6 : 0, look: { at: THREE.Vector3; k: number } | null = null, aim: { dir: THREE.Vector3; k: number } | null = null;
    let hatchT = -1, hatchOut: [number, number] = [0, 0.55], hitSteam: { at: V3; k: number } | null = null;
    let fireK = 0, gentle = 0, puffK = 0; const dustAt: { f0: number; foot: string }[] = [];
    // model-space conversion (the model's world matrix before posing)
    inner.position.set(px, py, pz); inner.rotation.set(climb * -0.55 * (flying ? 1 : 0), heading, 0, "YXZ"); inner.scale.setScalar(scale);
    top.updateMatrixWorld(true);
    modelInv.copy(model.matrixWorld).invert();
    for (const a of acts) {
      const f0 = a.f, dur = a.dur ?? 60, f1 = f0 + dur;
      switch (a.act) {
        case "blink": { const k = f - f0; if (k >= 0 && k < 6) blink = Math.max(blink, Math.sin((k / 6) * Math.PI)); break; }
        case "look": {
          const k = env(f, f0, f1, 10, 12);
          if (k > 0 && a.at) look = { at: new THREE.Vector3(...a.at), k };
          break;
        }
        case "breathe": {
          if (a.fizzle) {
            // a baby's try: a deep breath in, a sputter of sparks no longer than its snout, a puff of smoke and a cough
            const t = f - f0, d = Math.max(6, dur);
            if (t < -14 || t > d + 40) break;
            const inK = sstep(-14, -2, t) * (1 - sstep(0, 3, t)), outK = env(f, f0, f1, 2, 4);
            const cough = t > d ? Math.exp(-(t - d) / 7) * Math.sin(((t - d) / 5) * Math.PI) * (t - d < 15 ? 1 : 0) : 0;
            add(st, "chest", -8 * inK + 3 * outK); add(st, "spine", -3 * inK); add(st, "head", -10 * inK + 4 * outK + 8 * cough);
            add(st, "neck2", -4 * inK + 4 * cough); st.fwd += (-0.015 * inK + 0.02 * outK) * L;
            st.jaw += 26 * outK + 8 * inK + 14 * Math.max(0, cough);
            st.lid = Math.max(st.lid, 0.55 * outK, 0.6 * Math.max(0, cough));
            if (a.at || a.dir) aim = { dir: a.dir ? new THREE.Vector3(...a.dir) : new THREE.Vector3(...a.at!), k: outK };
            if (a.at && !a.dir) (aim as any).point = true;
            if (t >= -2 && t <= d + 6) breath = { f0, f1, origin: new THREE.Vector3(), dir: new THREE.Vector3(), len: (a.length ?? K.fire.len * 0.28) * scale, width: (a.width ?? K.fire.width * 0.5) * scale, power: (a.power ?? 1) * 0.8, gutter: 0.85 };
            puffK = Math.max(puffK, sstep(d - 6, d + 2, t) * (1 - sstep(d + 14, d + 40, t)));
            fireK = Math.max(fireK, 0.4 * outK);
            break;
          }
          const k = env(f, f0 - 8, f1 + 10, 10, 14);
          if (k <= 0) break;
          st.jaw += 30 * env(f, f0 - 3, f1 + 4, 5, 8);
          add(st, "spine", -4 * k); add(st, "chest", -6 * k);
          if (a.at || a.dir) aim = { dir: a.dir ? new THREE.Vector3(...a.dir) : new THREE.Vector3(...a.at!), k };
          if (a.at && !a.dir) (aim as any).point = true;
          if (f >= f0 - 2 && f <= f1 + 30) breath = { f0, f1, origin: new THREE.Vector3(), dir: new THREE.Vector3(), len: (a.length ?? K.fire.len) * scale, width: (a.width ?? K.fire.width) * scale, power: a.power ?? 1, gutter: 0 };
          if (a.hit) hitSteam = { at: a.hit, k: env(f, f0 + 8, f1 + 40, 10, 30) };
          fireK = Math.max(fireK, k);
          break;
        }
        case "blow": {
          const k = env(f, f0 - 8, f1 + 6, 8, 10);
          if (k <= 0) break;
          st.jaw += 16 * env(f, f0 - 3, f1 + 2, 4, 6);
          add(st, "chest", -8 * k); add(st, "head", -4 * k);
          if (a.at || a.dir) aim = { dir: a.dir ? new THREE.Vector3(...a.dir) : new THREE.Vector3(...a.at!), k };
          if (a.at && !a.dir) (aim as any).point = true;
          if (f >= f0 - 2 && f <= f1 + 20) gustB = { f0, f1, origin: new THREE.Vector3(), dir: new THREE.Vector3(), len: (a.length ?? L * 2.2) * scale, width: (a.width ?? L * 0.35) * scale };
          break;
        }
        case "sneeze": {
          const t = f - f0, pw = a.power ?? 1;
          if (t < -16 || t > 22) break;
          // wind-up: head tips back, eyes squeeze, a breath in; the snap at t = 0; recover
          const up = sstep(-16, -2, t) * (1 - sstep(0, 2, t));
          const snap = sstep(-1, 1.5, t) * (1 - sstep(6, 20, t));
          add(st, "head", (-20 * up + 16 * snap) * pw); add(st, "neck2", (-8 * up + 8 * snap) * pw); add(st, "neck1", (-6 * up + 6 * snap) * pw);
          add(st, "chest", (-6 * up + 4 * snap) * pw);
          st.fwd += (-0.02 * up + 0.04 * snap) * L * pw;
          st.jaw += 34 * sstep(-1, 1, t) * (1 - sstep(4, 14, t)) + 6 * up;
          st.lid = Math.max(st.lid, sstep(-8, -3, t) * (1 - sstep(6, 12, t)) * 0.95);
          foldWings(st, kind, -0.5 * snap);
          for (let i = 1; i <= 6; i++) add(st, "tail" + i, 10 * snap);
          break;
        }
        case "bow": {
          const k0 = clamp01((f - f0) / (f1 - f0)), k = k0 * k0 * k0 * (k0 * (k0 * 6 - 15) + 10); // smootherstep: heavy, slow
          if (k <= 0) break;
          // front legs fold, the chest goes down, the neck curves down to the ground, the head stays level
          // (solved so the chin comes down to the ground ~13 lengths/28 in front, head level, front feet planted)
          addLR(st, "arm", -43 * k); addLR(st, "forearm", 62 * k); addLR(st, "paw", -18 * k);
          add(st, "spine", 37 * k); add(st, "chest", 36 * k);
          add(st, "neck1", 18 * k); add(st, "neck2", 5 * k); add(st, "neck3", 3 * k); add(st, "head", -96 * k);
          for (let i = 1; i <= 6; i++) add(st, "tail" + i, (i < 3 ? 6 : -3) * k);
          gentle = Math.max(gentle, k); st.fwd += 0.04 * L * k;
          const bt = a.at ?? a.to;
          if (bt) look = { at: new THREE.Vector3(...bt), k: 0.45 * k };
          break;
        }
        case "stomp": {
          // a front foot lifts (anticipation, the body leans back), slams down AT f, the body jolts; dust puff at f
          const t = f - f0, sd = a.foot === "R" ? "R" : "L";
          if (t < -18 || t > 24) break;
          const lift = sstep(-18, -5, t) * (1 - sstep(-2, 0, t));
          const hit = sstep(-1, 0, t) * (1 - sstep(2, 16, t));
          add(st, "arm" + sd, -55 * lift, 0, 0); add(st, "forearm" + sd, 70 * lift); add(st, "paw" + sd, -20 * lift);
          add(st, "chest", -6 * lift + 5 * hit); add(st, "spine", -4 * lift); st.pitch += -4 * lift + 2.5 * hit;
          st.lift += (0.025 * lift - 0.02 * hit) * L; st.side += (sd === "L" ? -1 : 1) * 0.02 * L * lift;
          add(st, "neck1", 6 * lift - 8 * hit); add(st, "head", -6 * lift + 10 * hit);
          st.lid = Math.max(st.lid, 0.5 * hit);
          for (let i = 1; i <= 6; i++) add(st, "tail" + i, 6 * hit * Math.sin(t * 0.8 - i * 0.6));
          if (t >= 0) dustAt.push({ f0, foot: "paw" + sd });
          break;
        }
        case "twitch": {
          // about to sneeze: a sharp sniff (head jerks back, eyes squint, snout wrinkles) over ~9 frames
          const t = f - f0, pw = a.power ?? 1;
          if (t < 0 || t > 12) break;
          const k = sstep(0, 2, t) * (1 - sstep(4, 11, t));
          add(st, "head", -12 * k * pw, 0, 4 * k * pw * (hash01(f0, seed) > 0.5 ? 1 : -1)); add(st, "neck2", -5 * k * pw);
          add(st, "chest", -3 * k * pw); st.fwd -= 0.01 * L * k * pw;
          st.lid = Math.max(st.lid, 0.45 * k); st.jaw += 5 * k;
          break;
        }
        case "sleep": {
          // curled up asleep: the lie pose, slow deep breaths, a tiny tail curl now and then
          const k = env(f, f0, f1, 14, 14);
          if (k <= 0) break;
          st = lerpSt(st, basePose("lie", kind), k);
          const br = Math.sin(((f - f0) / (kind === "pip" ? 70 : 110)) * Math.PI * 2);
          add(st, "chest", 2.5 * br * k); add(st, "spine", -1.5 * br * k); st.lift += 0.004 * L * br * k;
          const curl = Math.max(0, Math.sin(((f - f0) / 150) * Math.PI * 2 + 0.5)) ** 3;
          curlTail(st, [0, 0, 2, 4, 6, 8], [0, -2, -4, -8, -12, -16], curl * k);
          st.lid = Math.max(st.lid, k);
          break;
        }
        case "shiver": {
          const k = env(f, f0, f1, 6, 10);
          if (k <= 0) break;
          const j = (n: number) => (hash01(Math.floor(f) * 13 + n, seed) - 0.5) * 2;
          st.roll += j(1) * 2.2 * k; st.pitch += j(2) * 1.2 * k; st.side += j(3) * 0.006 * L * k;
          add(st, "neck2", j(4) * 3 * k, j(5) * 3 * k); add(st, "head", 8 * k + j(6) * 3 * k);
          foldWings(st, kind, 0.35 * k); addLR(st, "wing%1", 0, 0, -10 * k);
          curlTail(st, [10, 14, 16, 16, 14, 12], [12, 16, 18, 18, 16, 14], k);
          st.lid -= 0.12 * k; st.lift -= 0.03 * L * k;
          addLR(st, "arm", 10 * k, 0, -6 * k);
          break;
        }
        case "sink": {
          const k = sstep(f0, f1, f), kk = sstep(f0 - 6, f0 + 10, f);
          if (kk <= 0) break;
          st.lift -= (a.depth ?? 1.6 * L * 0.4) * k * k;
          st.pitch += -22 * kk; st.roll += 9 * kk;
          add(st, "neck1", -16 * kk); add(st, "neck2", -14 * kk); add(st, "head", -14 * kk);
          const ph = f * 0.5;
          addLR(st, "thigh", Math.sin(ph) * 30 * kk); addLR(st, "arm", Math.sin(ph + 1.5) * 34 * kk);
          foldWings(st, kind, -0.7 * kk); addLR(st, "wing%1", 0, 0, (20 + Math.sin(f * 0.4) * 25) * kk);
          st.lid -= 0.15 * kk; st.jaw += 10 * kk;
          break;
        }
        case "out": {
          const t = f - f0;
          if (t < 0) break;
          // the flame gutters for the first half (a weakening, stuttering breath), then the sulk
          const gut = 1 - sstep(dur * 0.15, dur * 0.6, t);
          if (gut > 0.01) {
            breath = { f0, f1: f0 + dur * 0.6, origin: new THREE.Vector3(), dir: new THREE.Vector3(), len: (a.length ?? K.fire.len) * scale * 0.7, width: (a.width ?? K.fire.width) * scale * 0.8, power: gut, gutter: 1 - gut * 0.4 };
            st.jaw += 26 * gut; fireK = Math.max(fireK, gut);
            if (a.at || a.dir) aim = { dir: a.dir ? new THREE.Vector3(...a.dir) : new THREE.Vector3(...a.at!), k: gut };
            if (a.at && !a.dir) (aim as any).point = true;
          }
          sulk = Math.max(sulk, sstep(dur * 0.4, dur, t)); wet = Math.max(wet, 0.6 * sstep(0, dur, t));
          break;
        }
        case "happy": {
          const k = env(f, f0, f0 + (a.dur ?? 40), 6, 10);
          if (k <= 0) break;
          st.lift += Math.abs(Math.sin(((f - f0) / 10) * Math.PI)) * 0.08 * L * k;
          st.lid = Math.max(st.lid, 0.75 * k); add(st, "head", -8 * k, 0, 10 * k);
          foldWings(st, kind, -0.4 * k); addLR(st, "wing%1", 0, 0, Math.sin(f * 0.9) * 18 * k);
          break;
        }
        case "hatch": {
          if (f >= f0 - 1000) {
            // pop: the frame the cap pops off (default f + 58). Earlier: the wobble and cracks play faster; later: the egg
            // keeps still until 58 frames before it
            const tp = a.pop !== undefined ? Math.max(16, a.pop - f0) : 58, t = f - f0;
            hatchT = t >= tp ? 58 + (t - tp) : tp >= 58 ? t - (tp - 58) : (t * 58) / tp;
            hatchOut = a.out ?? hatchOut;
          }
          break;
        }
      }
    }
    if (sulk > 0) { // head low, eyes half shut, a sulky droop
      add(st, "neck1", 14 * sulk); add(st, "neck2", 10 * sulk); add(st, "head", 14 * sulk, 0, 4 * sulk);
      st.lid = Math.max(st.lid, 0.5 * sulk); foldWings(st, kind, 0.1 * sulk);
    }
    // ---------------- head and eye aim (look / breathe / blow at a point)
    const headRest = data.bones?.head?.[0] ?? [0, L * 0.4, L * 0.3];
    const aimHead = (dirModel: THREE.Vector3, k: number, eyesToo: boolean) => {
      const yaw = Math.atan2(dirModel.x, dirModel.z) / D2R, pitch = Math.atan2(-dirModel.y, Math.hypot(dirModel.x, dirModel.z)) / D2R;
      const cy = Math.max(-110, Math.min(110, yaw)), cp = Math.max(-95, Math.min(70, pitch));
      add(st, "neck1", cp * 0.18 * k, cy * 0.2 * k); add(st, "neck2", cp * 0.18 * k, cy * 0.2 * k); add(st, "neck3", cp * 0.14 * k, cy * 0.15 * k);
      add(st, "head", cp * 0.5 * k, cy * 0.45 * k);
      if (eyesToo) { st.eyeY += Math.max(-18, Math.min(18, (yaw - cy * 1.0) + cy * 0.15)) * k; st.eyeP += Math.max(-14, Math.min(14, (pitch - cp) + cp * 0.12)) * k; }
    };
    if (look) {
      tmp.copy(look.at).applyMatrix4(modelInv).sub(tmp2.set(headRest[0], headRest[1], headRest[2]));
      aimHead(tmp, look.k, true);
    }
    if (aim) {
      const d = aim.dir.clone();
      if ((aim as any).point) d.applyMatrix4(modelInv).sub(tmp2.set(headRest[0], headRest[1], headRest[2]));
      else d.transformDirection(modelInv);
      aimHead(d, aim.k, false);
    }
    // ---------------- hatch overrides the whole placement (Pip in and out of the egg)
    let hatchVis = true;
    if (hatch && egg) {
      const H = egg.height, t = hatchT;
      // wobble and cracks
      const wob = t < 0 ? 0 : Math.min(1, t / 50) * (t < 60 ? 1 : Math.max(0, 1 - (t - 60) / 30));
      const wobA = (Math.sin(t * 0.55) * 7 + Math.sin(t * 1.3) * 3) * wob * (t < 20 ? 0.4 : 1) * (Math.sin(t * 0.09) > -0.3 ? 1 : 0.2);
      eggG.rotation.set(0, 0, 0);
      egg.bottom.rotation.z = wobA * D2R; egg.bottom.rotation.x = wobA * 0.3 * D2R;
      (egg.material.userData.crack as { value: number }).value = t < 0 ? 0 : Math.min(1, t / 55);
      // the cap: on the egg (wobbling with it) until it pops at t = 58, then it flies off in an arc and lands
      const pop = 58, land = 74;
      const cc = egg.capCentre;
      if (t < pop) {
        egg.cap.position.copy(cc).applyEuler(egg.bottom.rotation); egg.cap.rotation.copy(egg.bottom.rotation);
        egg.cap.position.y += t > pop - 6 ? Math.sin((t - pop + 6) * 2.4) * 0.006 : 0;
      } else {
        const u = Math.min(1, (t - pop) / (land - pop)), side = new THREE.Vector3(0.62, 0, -0.25);
        egg.cap.position.set(cc.x + side.x * u, cc.y + 0.55 * Math.sin(u * Math.PI) - (cc.y - 0.17) * u * u, cc.z + side.z * u);
        egg.cap.rotation.set(-0.5 * u, 0.6 * u, -(2.2 + 0.25 * Math.max(0, Math.sin((t - land) * 0.5)) * Math.exp(-(t - land) * 0.12)) * u);
        if (t > land) egg.cap.position.y = 0.17 + Math.abs(Math.sin((t - land) * 0.45)) * 0.05 * Math.exp(-(t - land) * 0.15);
      }
      egg.shards.forEach((s, i) => {
        const home = s.userData.home as THREE.Vector3, t0 = pop - 4 + i * 2;
        if (t < t0) { s.position.copy(home).applyEuler(egg!.bottom.rotation); s.rotation.copy(egg!.bottom.rotation); return; }
        const u = Math.min(1, (t - t0) / 14), out = new THREE.Vector3(home.x, 0, home.z).normalize();
        s.position.set(home.x + out.x * 0.35 * u, home.y + 0.25 * Math.sin(u * Math.PI * 0.7) - (home.y - 0.025) * u * u, home.z + out.z * 0.35 * u);
        s.rotation.set(u * (1.5 + i), u * i, u * (2 + i * 0.7));
      });
      // Pip: hidden inside, the head pops out, climbs out over the rim, slides down, sits
      const rimY = H * 0.66, outP = new THREE.Vector3(hatchOut[0], 0, hatchOut[1]);
      const ins = new THREE.Vector3(0, 0.05, 0);
      const keys: [number, THREE.Vector3, number][] = [
        [pop - 2, ins.clone(), 0], [pop + 8, new THREE.Vector3(0, rimY - 0.32, 0), 0], [pop + 30, new THREE.Vector3(0, rimY - 0.3, 0.02), 0],
        [pop + 48, new THREE.Vector3(0, rimY - 0.12, 0.14), 0.4], [pop + 64, new THREE.Vector3(0, rimY - 0.08, 0.36), 1],
        [pop + 80, new THREE.Vector3(outP.x * 0.8, 0.12, outP.z * 0.85), 1.4], [pop + 92, outP.clone(), 2],
      ];
      let hp = keys[0][1].clone(), hk = 0;
      if (t <= keys[0][0]) { hp.copy(keys[0][1]); hk = 0; }
      else if (t >= keys[keys.length - 1][0]) { hp.copy(keys[keys.length - 1][1]); hk = 2; }
      else for (let i = 0; i < keys.length - 1; i++) if (t >= keys[i][0] && t < keys[i + 1][0]) {
        const u = sstep(keys[i][0], keys[i + 1][0], t); hp.lerpVectors(keys[i][1], keys[i + 1][1], u); hk = keys[i][2] + (keys[i + 1][2] - keys[i][2]) * u; break;
      }
      hatchVis = t >= pop - 2;
      const base = new THREE.Vector3(px, py + (stand ? STAND_TOP : 0), pz);
      // the climbing pose: perched upright in the egg, paws up on the rim, then leaning over and down
      if (hk < 1.5) {
        const sitK = 1 - sstep(0.6, 1.4, hk);
        st = lerpSt(st, basePose("perch", "pip"), sitK);
        const reach = sstep(0.0, 0.5, hk) * (1 - sstep(1.0, 1.4, hk));
        addLR(st, "arm", 60 * reach + 30 * sitK * (t < pop + 40 ? 1 : 0), 0, -10 * reach); addLR(st, "forearm", -30 * reach); add(st, "hips", 20 * reach);
        st.pitch += 25 * sstep(0.4, 1.2, hk) * (1 - sstep(1.2, 1.8, hk));
        if (t < pop + 30) { const lk = Math.sin((t - pop) * 0.2); add(st, "head", 0, lk * 22); add(st, "neck2", 0, lk * 8); }
      }
      if (t > pop + 92 && t < pop + 130) { const k2 = env(t, pop + 94, pop + 130, 6, 10); st.lid = Math.max(st.lid, 0.7 * k2); add(st, "head", -8 * k2, 0, 12 * k2); }
      if (t >= pop - 2 && t < pop + 8) blink = 0; else if (t >= pop + 10 && t < pop + 14) blink = 1;
      px = base.x + hp.x * Math.cos(rotY0) + hp.z * Math.sin(rotY0); py = base.y + hp.y; pz = base.z - hp.x * Math.sin(rotY0) + hp.z * Math.cos(rotY0);
      eggG.position.set(pos0.x, pos0.y + (stand ? STAND_TOP : 0), pos0.z); eggG.rotation.y = rotY0;
      if (stand) { stand.position.copy(pos0); stand.rotation.y = rotY0; }
    }
    model.visible = hatchVis;
    // ---------------- apply
    for (const [b, a] of Object.entries((p.ang ?? {}) as Record<string, V3>)) add(st, b, a[0], a[1], a[2]); // per-shot tweaks
    // resting lids: proud and half-lidded (hugo); in a bow they soften into a gentle, smiling look
    const lidRest = (p.lidRest ?? K.lidRest ?? 0) * (1 - gentle);
    st.lid = Math.max(st.lid + lidRest * (st.lid < 0.5 ? 1 - st.lid * 2 : 0), blink, 0.42 * gentle);
    if (typeof p.lid === "number") st.lid = Math.max(st.lid, p.lid); // a held lid (sleepy, sulky)
    const wf = Math.max(0, Math.min(1.15, st.wf));
    // the membrane wings fold in and shrink away while the folded wing (its own neat part) grows in on the flank
    const hasFold = foldParts.length > 0;
    const sOpen = hasFold ? 1 - sstep(0.62, 0.94, wf) : 1, sFold = hasFold ? sstep(0.62, 0.94, wf) : 0;
    for (const o of openParts) o.visible = sOpen > 0.01;
    for (const o of foldParts) o.visible = sFold > 0.01;
    for (const S of ["L", "R"] as const) rig.bones.get("wing" + S + "1")?.scale.setScalar(Math.max(1e-3, 0.3 + 0.7 * sOpen));
    fade(mats.wing, sOpen);
    for (const m of foldMats) fade(m, sFold);
    if (wf > 0) for (const S of ["L", "R"] as const) {
      const W = wingQ[S];
      if (!W) continue;
      rig.rotate("wing" + S + "1", QW.identity().slerp(W.q1, wf));
      rig.rotate("wing" + S + "2", QW.identity().slerp(W.q2, wf));
      W.qf.forEach((q, i) => rig.rotate("finger" + S + (i + 1), QW.identity().slerp(q, wf)));
    }
    for (const [b, a] of Object.entries(st.a)) rig.euler(b, a[0], a[1], a[2]);
    st.jaw = Math.max(0, st.jaw);
    rig.euler("jaw", st.jaw * (kind === "pip" ? 0.8 : 1), 0, 0);
    for (const e of eyes) {
      const side = e.side as string, ax = new THREE.Vector3(...(e.s as V3)), upv = new THREE.Vector3(...(e.u as V3));
      const lidClose = e.lidClose ?? 180 - e.lidOpen + 8, lid = Math.max(-0.25, Math.min(1, st.lid + (side === "L" ? st.lidL : st.lidR)));
      rig.axis("lid" + side, ax, lid * lidClose);
      if (e.lowClose) rig.axis("lidLow" + side, ax, -Math.max(0, lid) * e.lowClose);
      const eb = rig.bones.get("eyeBase" + side);
      if (eb) eb.scale.set(1, 1 - (e.flat ?? 0.4) * sstep(0.35, 1, lid), 1); // closed eyes settle flush into the face
      rig.axis("eye" + side, upv, st.eyeY); rig.axis("eye" + side, ax, st.eyeP);
    }
    model.position.set(st.side, st.lift, st.fwd);
    model.rotation.set(st.pitch * D2R, st.yaw * D2R, (st.roll + bank / D2R) * D2R, "YXZ");
    inner.position.set(px, py, pz); inner.rotation.set((flying ? -climb * 0.55 : 0), heading, 0, "YXZ"); inner.scale.setScalar(scale);
    mats.glow.value.setRGB(1.0, 0.42, 0.1).multiplyScalar(glowAmt * 2.2 * (0.8 + 0.25 * Math.sin(f * 0.21 + seed)) * (1 - sulk) * (0.06 + 0.94 * fireK));
    mats.wet.value = wet;
    top.updateMatrixWorld(true);
    // ---------------- particles from the mouth
    const mouth = rig.track("head", data.mouth ?? [0, 0, 0], new THREE.Vector3());
    const back = rig.track("head", [(data.mouth ?? [0, 0, 0])[0], (data.mouth ?? [0, 0, 0])[1], (data.mouth ?? [0, 0, 0])[2] - 1], new THREE.Vector3());
    const fwd = mouth.clone().sub(back).normalize();
    if (breath) {
      breath.origin.copy(mouth);
      breath.dir.copy(fwd);
      if (aim) {
        if ((aim as any).point) breath.dir.copy(aim.dir).sub(mouth).normalize(); else breath.dir.copy(aim.dir).normalize();
        breath.dir.lerp(fwd, 0.25).normalize();
      }
    }
    jet.update(f, breath);
    if (gustB) {
      gustB.origin.copy(mouth); gustB.dir.copy(fwd);
      if (aim) { if ((aim as any).point) gustB.dir.copy(aim.dir).sub(mouth).normalize(); else gustB.dir.copy(aim.dir).normalize(); }
    }
    gust.update(f, gustB);
    // the tail-tip flame (dies when put out)
    if (tailFlame) {
      const tb = data.bones?.tail6;
      const tip = tb ? rig.track("tail6", [tb[1][0] + (tb[1][0] - tb[0][0]) * 0.1, tb[1][1] + (tb[1][1] - tb[0][1]) * 0.1, tb[1][2] + (tb[1][2] - tb[0][2]) * 0.1], tmp) : tmp.set(px, py, pz);
      tailFlame.update(f, tip.clone(), K.tailFlame! * scale, model.visible ? 1 - sulk : 0, cam, seed);
    }
    // dust puffs where a stomping foot lands
    dust.object.visible = false;
    for (const dA of dustAt) {
      const t = f - dA.f0; if (t < 0 || t > 40) continue;
      const pp = rig.track(dA.foot, data.bones?.[dA.foot]?.[1] ?? [0, 0, 0], tmp2);
      dust.object.visible = true; dust.object.position.set(pp.x, py, pp.z); dust.update(f, cam);
      const k = (1 - sstep(4, 40, t)) * sstep(0, 2, t);
      dust.object.traverse((o) => { const sp = o as THREE.Sprite; if (sp.isSprite) sp.material.opacity *= k; });
    }
    // a fizzled breath's smoke puff
    puff.object.visible = puffK > 0.01;
    if (puffK > 0.01) {
      puff.object.position.copy(mouth); puff.update(f, cam);
      puff.object.traverse((o) => { const sp = o as THREE.Sprite; if (sp.isSprite) sp.material.opacity *= puffK; });
    }
    // steam: nostrils and back while sulking; where the fire meets water
    steamN.object.visible = steamB.object.visible = sulk > 0.01;
    if (sulk > 0.01) {
      rig.track("head", data.nose ?? [0, 0, 0], steamN.object.position);
      rig.track("chest", (data.back ?? [[0, 0, 0]])[0], steamB.object.position);
      steamN.update(f, cam); steamB.update(f, cam);
      for (const s of [steamN, steamB]) s.object.traverse((o) => { const sp = o as THREE.Sprite; if (sp.isSprite) sp.material.opacity *= sulk; });
    }
    steamHit.object.visible = !!hitSteam && hitSteam.k > 0.01;
    if (hitSteam && hitSteam.k > 0.01) {
      steamHit.object.position.set(...hitSteam.at); steamHit.update(f, cam);
      const k = hitSteam.k;
      steamHit.object.traverse((o) => { const sp = o as THREE.Sprite; if (sp.isSprite) sp.material.opacity *= k; });
    }
  };
  const off: number = p.fOffset ?? 0; // previews: render frame f of the timeline at shot frame f - fOffset
  return { object: top, update: (f, cam) => update(f + off, cam), rig };
};

vfx.add("dragon", (p, seed) => buildDragon(p, seed));
