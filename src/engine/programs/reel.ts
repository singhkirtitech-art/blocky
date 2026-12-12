// The reel program: renders a list of shots (shots.json) back to back. Each shot gets its own stage (scene, camera,
// post chain), built the first time one of its frames is requested. Everything is a pure function of the frame.
import * as THREE from "three";
import cast from "../../../data/cast.json";
import { castFile } from "../../schema/cast";
import { shotsFile, type ShotSpec } from "../../schema/shots";
import { evalClip, clips, type Pose } from "../anim/clips";
import { Avatar } from "../avatar/build";
import { EXPRESSIONS } from "../avatar/faces";
import { cameraSpeed, evalCamera } from "../camera/eval";
import { evalStep } from "../core/ease";
import { programs, type Engine, type Stage } from "../Engine";
import { applyLook, contactShadow, looks } from "../looks";
import { sets } from "../sets";
import { buildCrowd } from "../avatar/crowd";
import { vfx } from "../vfx";
import "../vfx/magic";
import "../vfx/winter";
import "../vfx/dragonsWorld";
import { hash01 } from "../core/rng";
import { makeFlame } from "../vfx";
import { candleModel, lanternModel } from "../models/props";
import type { Mouth } from "../avatar/faces";
const UP = new THREE.Vector3(0, 1, 0), QT = new THREE.Quaternion(), AM = new THREE.Matrix4();

const STRIDE: Record<string, number> = { walk: 4.6, runLeaning: 6.5 }; // studs covered by one loop of the clip
const TALK: Mouth[] = ["smallD", "o", "smallD", "smile"];                 // mouth shapes cycled while a word is spoken, 3 frames each

const SAMPLES = 8; // the reference smears into about 8 discrete ghost copies
const BLUR_DEG = 0.45, BLUR_MOVE = 0.35; // per-frame camera turn (deg) / travel (studs) above which a frame is blurred

type Built = { stage: Stage; spec: ShotSpec; start: number; update: (local: number) => void; seed: number };

// Roblox motion (shots file "motion": "roblox"). The keyed pose is followed by a damped spring: each joint's angle is the
// keyed pose convolved with the spring's impulse response, so a 2-frame snap becomes a ~6-frame ease with a small
// overshoot and settle (Moon Animator's Back easing), and a held pose stays exactly as keyed. Frames stay pure functions
// of time: the filter only looks at the keyed pose of earlier instants.
const SPRING = (() => {
  const wn = (2 * Math.PI) / 10, z = 0.66, wd = wn * Math.sqrt(1 - z * z), h: number[] = [];
  for (let k = 0; k < 24; k++) { const t = k + 0.5; h.push(Math.exp(-z * wn * t) * Math.sin(wd * t)); }
  const sum = h.reduce((a, b) => a + b, 0);
  return h.map((v) => v / sum);
})();
/** Roblox's R6 idle, added on top of whatever the body does (not while walking): the arms float out and in with the
 *  breath, the head and chest follow it, and the head drifts slowly from side to side. Degrees; per-actor phase. */
const addIdle = (pose: Pose, t: number, phase: number) => {
  const br = (2 * Math.PI * t) / 84 + phase, add = (k: string, v: number) => (pose[k] = (pose[k] ?? 0) + v);
  add("L.shoulderRoll", 2 + 2 * Math.sin(br)); add("R.shoulderRoll", 2 + 2 * Math.sin(br + 0.3));
  add("L.shoulderPitch", 1.6 * Math.sin(br + 1.2)); add("R.shoulderPitch", 1.6 * Math.sin(br + 1.5));
  add("headPitch", 1.2 * Math.sin(br + 2.0)); add("torsoPitch", 0.7 * Math.sin(br));
  add("headYaw", 3.5 * Math.sin((2 * Math.PI * t) / 170 + phase * 1.7) + 1.5 * Math.sin((2 * Math.PI * t) / 61 + phase * 2.3));
};

const buildShot = (e: Engine, spec: ShotSpec, start: number, index: number, CAST: ReturnType<typeof castFile.parse>, shadowMap = 4096, motion?: string): Built => {
  const scene = new THREE.Scene();
  const camera = e.makeCamera(spec.camera.fov ?? 47);
  const look = { ...looks.get(spec.look), ...(spec.lookOverrides as object | undefined) } as ReturnType<typeof looks.get>;
  const focus = spec.actors[0] ? new THREE.Vector3(spec.actors[0].pos[0], 2, spec.actors[0].pos[1]) : new THREE.Vector3(0, 2, 0);
  applyLook(scene, look, spec.shadow ? new THREE.Vector3(...spec.shadow.focus) : focus, spec.shadow?.extent ?? 14, shadowMap);
  const setFx = sets.get(spec.set)(scene, spec.setParams ?? {}, index * 7919 + 13) ?? [];
  const actors = spec.actors.map((a) => {
    const def = CAST[a.character];
    if (!def) throw new Error(`shot ${spec.id}: unknown character "${a.character}". Known: ${Object.keys(CAST).join(", ")}`);
    for (const c of a.clips ?? []) clips.get(c.clip); // fail early on unknown clips
    for (const f of a.faces ?? []) if (!EXPRESSIONS[f.v]) throw new Error(`shot ${spec.id}: unknown expression "${f.v}"`);
    const av = new Avatar(def, a.faces?.[0]?.v ?? "neutralTalk");
    av.root.position.set(a.pos[0], 0, a.pos[1]);
    av.root.rotation.y = THREE.MathUtils.degToRad(a.yaw ?? 0);
    av.root.scale.setScalar(a.scale ?? 1);
    scene.add(av.root);
    if (a.prop === "spear") {
      // a pole standing on the ground beside the hand, with a small square flag (the arm stays down in the reference)
      const hand = av.handAnchor("R"), g = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: "#6a4a32", roughness: 0.8 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 9, 8), wood);
      pole.position.y = 2.5;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 6), new THREE.MeshStandardMaterial({ color: "#2a2422", roughness: 0.5 }));
      tip.position.y = 7.45;
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2, 0.05), new THREE.MeshStandardMaterial({ color: a.propColor ?? "#c8201c", roughness: 0.8 }));
      flag.position.set(-0.38, 5.4, 0); // small narrow flag below the tip, as on f01779
      g.add(pole, tip, flag);
      g.position.set(-0.05, 0, 0.66); // measured on f01779: the pole stands 1.55 studs from the body centre, in front of the arm
      g.traverse((o) => { o.castShadow = true; });
      hand.add(g);
    }
    const blob = contactShadow(3.4, a.contactShadow ?? 0.7);
    blob.position.set(a.pos[0], 0.02, a.pos[1]);
    scene.add(blob);
    // where the actor is at local frame f, and how far they have travelled by then
    const path = a.path && a.path.length > 1 ? a.path : null;
    const y0 = a.y ?? 0;
    const at = (f: number): [number, number, number, number, number] => {   // x, z, distance so far, heading (radians), height
      if (!path) return [a.pos[0], a.pos[1], 0, THREE.MathUtils.degToRad(a.yaw ?? 0), y0];
      let dist = 0, x = path[0].pos[0], z = path[0].pos[1], y = path[0].y ?? y0, head = THREE.MathUtils.degToRad(a.yaw ?? 0);
      for (let i = 1; i < path.length; i++) {
        const p = path[i - 1], q = path[i], dx = q.pos[0] - p.pos[0], dz = q.pos[1] - p.pos[1], len = Math.hypot(dx, dz);
        const u = q.f === p.f ? 1 : Math.min(1, Math.max(0, (f - p.f) / (q.f - p.f)));
        if (len > 0.001 && (u > 0 || i === 1)) head = Math.atan2(dx, dz);
        const py = p.y ?? y0, qy = q.y ?? y0;
        x = p.pos[0] + dx * u; z = p.pos[1] + dz * u; y = py + (qy - py) * u; dist += Math.hypot(len, qy - py) * u;
        if (u < 1) break;
      }
      return [x, z, dist, a.yaw !== undefined ? THREE.MathUtils.degToRad(a.yaw) : head, y];
    };
    // a candle held upright in one hand: placed at the hand every frame (it stays upright whatever the arm does)
    let candle: { g: THREE.Group; anchor: THREE.Object3D; flame: ReturnType<typeof makeFlame> | null; turn: number } | null = null;
    if (a.candle) {
      // the hand-made candle in its brass chamberstick (models/props.ts), or, for a lantern, the closed iron lantern
      // with a short candle inside; the group's origin is the bottom of the holder, the flame sits on the wick tip
      const c = a.candle, g = new THREE.Group(), sz = c.size ?? 1, sc = a.scale ?? 1, ai = spec.actors.indexOf(a);
      const waxColour = c.wax ?? (c.flame === "black" ? "#2a2430" : "#efe6d2");
      const held = c.lantern ? lanternModel({ wax: waxColour }, 4211 + ai * 13) : candleModel({ wax: waxColour, holder: "chamberstick" }, 4211 + ai * 13);
      g.add(held.object);
      const tip = held.anchors!.flame;
      let flame: ReturnType<typeof makeFlame> | null = null;
      if (c.flame !== "none" && !c.lantern) { // a closed lantern shows only the slits of light in its top, never the flame's colour
        flame = makeFlame({ kind: c.flame, size: 0.42 * sz, light: c.light ?? (c.flame === "black" ? 0 : 2.2), reach: 9, out: c.out, on: c.on, shrink: c.shrink, gain: 1.6 }, 977 + ai * 31);
        flame.object.position.set(...tip);
        if (flame.light) { flame.light.position.y = 0.14; flame.light.decay = 1.6; }
        g.add(flame.object);
      }
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh && !flame?.object.getObjectById(o.id)) o.castShadow = !((o as THREE.Mesh).material as THREE.Material).transparent; });
      g.scale.setScalar(sc);
      scene.add(g);
      // the finger ring points away from the body, on the outside of the holding hand
      candle = { g, anchor: av.handAnchor(c.hand ?? "R"), flame, turn: (c.hand ?? "R") === "R" ? Math.PI : 0 };
    }
    return { av, a, at, blob, path, candle };
  });
  const seed = index * 7919 + 13;
  const fx = (spec.vfx ?? []).map((v, k) => {
    const built = vfx.get(v.type)(v as Record<string, any>, seed + k * 101);
    scene.add(built.object);
    const q = v as Record<string, any>;   // "follow": index of the actor this effect travels with, "lag": frames it trails behind
    // "attach": {actor, part: handL|handR|head|torso|root, offset: [x,y,z] in the part's frame, rot: [x,y,z] degrees}:
    // the effect rides on that body part (e.g. a tiny dragon on a shoulder or in a palm), pose and all
    const at = q.attach as { actor: number; part: "handL" | "handR" | "head" | "torso" | "root"; offset?: number[]; rot?: number[] } | undefined;
    const attach = at ? { ...at, local: new THREE.Matrix4().compose(new THREE.Vector3(...((at.offset ?? [0, 0, 0]) as [number, number, number])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...((at.rot ?? [0, 0, 0]).map((d) => d * Math.PI / 180) as [number, number, number]), "YXZ")), new THREE.Vector3(1, 1, 1)) } : null;
    return { ...built, follow: typeof q.follow === "number" ? (q.follow as number) : -1, lag: (q.lag as number) ?? 0, attach };
  });
  const crowds = (spec.crowds ?? []).map((c, k) => {
    const { y: cy, ...cs } = c;
    const built = buildCrowd({ ...cs, seed: c.seed ?? seed + k });
    built.object.position.y = cy ?? 0;
    scene.add(built.object);
    return built;
  });
  const update = (local: number) => {
    actors.forEach(({ av, a, at, blob, path, candle }, ai) => {
      const [x, z, dist, heading, y] = at(local);
      av.root.position.set(x, y, z); av.root.rotation.y = heading; blob.position.set(x, y + 0.02, z);
      const order = [...(a.clips ?? [])].sort((p, q) => p.at - q.at);
      const keyed = (u: number) => {
        const p: Pose = {};
        for (const c of order) if (u >= c.at) {
          // a walker's steps follow the ground: the loop advances with the distance covered, not with time
          const t = path && STRIDE[c.clip] ? (dist / STRIDE[c.clip]) * (clips.get(c.clip).period ?? 20) : u - c.at;
          Object.assign(p, evalClip(c.clip, t));
        }
        return p;
      };
      let pose: Pose;
      if (motion !== "roblox") pose = keyed(local);
      else {
        pose = {};
        SPRING.forEach((w, k) => { const p = keyed(local - k); for (const j in p) pose[j] = (pose[j] ?? 0) + w * p[j]; });
        const walking = !!path && order.some((c) => STRIDE[c.clip] && local >= c.at);
        if (!walking && (a as { idle?: boolean }).idle !== false) addIdle(pose, local, hash01(ai * 31 + 7, seed) * 6.283);
      }
      const k = Math.ceil(local);                                   // faces change on whole frames
      const word = (a.talk ?? []).find(([f0, f1]) => k >= f0 && k < f1);
      const mouth = word ? TALK[(Math.floor((k - word[0]) / 3) + (word[1] - word[0] > 9 ? 0 : 1)) % TALK.length] : undefined;
      if (word && k - word[0] < 3) pose.headPitch = (pose.headPitch ?? 0) + 4;   // a small nod on each word
      const period = 78 + Math.floor(hash01(ai * 17 + 3, seed) * 44), off = Math.floor(hash01(ai * 29 + 11, seed) * period);
      const blink = a.blink !== false && ((k + off) % period) < 3;
      av.setPose(pose);
      av.setExpression(a.faces?.length ? evalStep(a.faces, k) : "neutralTalk", mouth || blink || a.look ? { mouth, blink, look: a.look } : undefined);
      if (candle) {
        av.root.updateMatrixWorld(true);
        // the holder stands on the top of the hand, whatever the arm does: from the middle of the hand, go straight up
        // (in the arm's own frame) until leaving the arm's box, so the candle never sinks into the arm
        const sh = candle.anchor.parent!, hx = candle.anchor.position.x;
        const u = UP.clone().applyQuaternion(sh.getWorldQuaternion(QT).invert());
        let t = Infinity;
        if (Math.abs(u.x) > 1e-4) t = Math.min(t, 0.5 / Math.abs(u.x));
        if (Math.abs(u.z) > 1e-4) t = Math.min(t, 0.5 / Math.abs(u.z));
        if (u.y < -1e-4) t = Math.min(t, 0.4 / -u.y);
        const p = new THREE.Vector3(hx, -1.6, 0).addScaledVector(u, Number.isFinite(t) ? t : 0.5);
        candle.g.position.copy(sh.localToWorld(p));
        candle.g.position.y -= 0.05 * (a.scale ?? 1); // the fingers close round the holder
        candle.g.rotation.y = heading + candle.turn;
        candle.flame?.update(local, camera);
      }
    });
    evalCamera(camera, spec.camera, local, seed);
    for (const c of crowds) c.update(local);
    for (const v of fx) {
      if (v.follow >= 0 && actors[v.follow]) {
        const who = actors[v.follow], [x, z, , , y] = who.at(local - v.lag);
        v.object.position.set(x - who.a.pos[0], y - (who.a.y ?? 0), z - who.a.pos[1]);
      }
      if (v.attach && actors[v.attach.actor]) {
        const av = actors[v.attach.actor].av;
        av.root.updateMatrixWorld(true);
        AM.copy(av.part(v.attach.part).matrixWorld).multiply(v.attach.local).decompose(v.object.position, v.object.quaternion, v.object.scale);
      }
      v.update(local, camera);
    }
    for (const v of setFx) v.update(local, camera);
  };
  return { stage: { scene, camera, post: look.post }, spec, start, update, seed };
};

programs.add("reel", (e, props) => {
  const file = shotsFile.parse(props);
  const CAST = castFile.parse(file.cast ?? cast); // a video brings its own characters; data/cast.json is only the fallback
  const starts: number[] = [];
  let total = 0;
  for (const s of file.shots) { starts.push(total); total += s.frames; }
  const built = new Map<number, Built>();
  // a time t in (n-1, n] belongs to whole frame n, so sub-frame samples never cross a cut
  const at = (t: number) => {
    const n = Math.min(total - 1, Math.max(0, Math.ceil(t)));
    let i = starts.length - 1;
    while (i > 0 && starts[i] > n) i--;
    let b = built.get(i);
    if (!b) {
      // keep at most two shots alive (the one being drawn and its neighbour); a 100-shot video would otherwise exhaust the GPU
      for (const [k, old] of built) if (built.size >= 2 && k !== i) { e.release(old.stage); built.delete(k); }
      built.set(i, (b = buildShot(e, file.shots[i], starts[i], i, CAST, file.shadowMap, file.motion)));
    }
    return b;
  };
  return {
    update: (t) => {
      const b = at(t);
      b.update(t - b.start + (b.spec.startAt ?? 0));
      e.setStage(b.stage);
    },
    samples: (frame) => {
      const b = at(frame), mb = b.spec.motionBlur ?? "auto", local = frame - b.start + (b.spec.startAt ?? 0);
      if (mb === "off") return 1;
      if (Array.isArray(mb)) return mb.some(([a, z]) => local >= a && local <= z) ? SAMPLES : 1;
      const sp = cameraSpeed(b.stage.camera, b.spec.camera, local, b.seed);
      return sp.deg > BLUR_DEG || sp.move > BLUR_MOVE ? SAMPLES : 1;
    },
  };
});
