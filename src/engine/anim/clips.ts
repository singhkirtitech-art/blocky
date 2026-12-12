// Animation clips as keyframe data (degrees, frames at 30 fps) and a seekable evaluator.
// Conventions: shoulderPitch 0 = arm down, 90 = forward, 180 = up; shoulderRoll 0 = against body, 90 = straight out;
// hipPitch + = leg forward; headYaw + = to the left of the character; headPitch + = down; torsoPitch + = lean forward.
// Timings measured on the reference (reconstruction report D, section 8); rig-space angles are estimates.
import { evalTrack, Key } from "../core/ease";
import { Registry } from "../core/registry";

export type Pose = Record<string, number>;
export type Clip = { loop?: boolean; period?: number; tracks: Record<string, Key[]> };

export const clips = new Registry<Clip>("clip");
const both = (name: string, keys: Key[]) => ({ ["L." + name]: keys, ["R." + name]: keys });

clips.add("rest", { tracks: {} });
clips.add("shrugOut", { tracks: both("shoulderRoll", [{ f: 0, v: 0 }, { f: 2, v: 40, ease: "backOut" }, { f: 3, v: 42 }, { f: 15, v: 35, ease: "settle" }]) });
clips.add("wave", {
  tracks: {
    "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 3, v: 165, ease: "snap" }, { f: 26, v: 165 }, { f: 28, v: 0, ease: "snap" }],
    "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 3, v: 72, ease: "snap" }, { f: 8.75, v: 24, ease: "sine" }, { f: 14.5, v: 72, ease: "sine" }, { f: 20.25, v: 24, ease: "sine" }, { f: 26, v: 72, ease: "sine" }, { f: 28, v: 0, ease: "snap" }],
  },
});
clips.add("handUpQuick", { tracks: { "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 2, v: 120, ease: "snap" }], "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 2, v: 15, ease: "snap" }] } });
clips.add("pointUp", {
  tracks: {
    "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 2, v: 135, ease: "snap" }, { f: 3, v: 145, ease: "backOut" }, { f: 5, v: 140 }, { f: 18, v: 140 }, { f: 20, v: 0, ease: "snap" }],
    "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 3, v: 20, ease: "snap" }, { f: 18, v: 20 }, { f: 20, v: 0, ease: "snap" }],
  },
});
clips.add("armsUp", { tracks: { ...both("shoulderPitch", [{ f: 0, v: 0 }, { f: 2, v: 160, ease: "backOut" }]), ...both("shoulderRoll", [{ f: 0, v: 0 }, { f: 2, v: 20, ease: "snap" }]) } });
clips.add("castForward", { tracks: { "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 7, v: 95, ease: "snap" }, { f: 9, v: 90 }], torsoPitch: [{ f: 0, v: 0 }, { f: 9, v: 0 }, { f: 11, v: -10, ease: "snap" }] } });
clips.add("castUpBoth", { tracks: { ...both("shoulderPitch", [{ f: 0, v: 0 }, { f: 4, v: 150, ease: "snap" }]), ...both("shoulderRoll", [{ f: 0, v: 0 }, { f: 4, v: 25, ease: "snap" }]) } });
clips.add("reachForward", { tracks: { "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 3, v: 62, ease: "snap" }] } }); // arm held forward and down, as in S24
// candle gestures (The Candles Pick Your Magic) and a look up at the tower
clips.add("holdCandle", { tracks: { "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 3, v: 72, ease: "snap" }] } });
clips.add("raiseCandle", { tracks: { "R.shoulderPitch": [{ f: 0, v: 72 }, { f: 4, v: 168, ease: "backOut" }], "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 4, v: 8, ease: "snap" }] } });
clips.add("cupCandle", { tracks: { ...both("shoulderPitch", [{ f: 0, v: 0 }, { f: 4, v: 68, ease: "snap" }]), "L.shoulderRoll": [{ f: 0, v: 0 }, { f: 4, v: -14, ease: "snap" }], "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 4, v: -10, ease: "snap" }] } });
clips.add("lookUp", { tracks: { headPitch: [{ f: 0, v: 0 }, { f: 6, v: -24, ease: "smooth" }] } });
clips.add("presentPlate", { tracks: { "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 14, v: 80, ease: "smooth" }] } });
clips.add("cheerLoop", {
  loop: true, period: 12,
  tracks: {
    "L.shoulderPitch": [{ f: 0, v: 150 }, { f: 6, v: 175, ease: "sine" }, { f: 12, v: 150, ease: "sine" }],
    "R.shoulderPitch": [{ f: 0, v: 175 }, { f: 6, v: 150, ease: "sine" }, { f: 12, v: 175, ease: "sine" }],
    ...both("shoulderRoll", [{ f: 0, v: 20 }]),
    rootY: [{ f: 0, v: 0 }, { f: 3, v: 0.15, ease: "sine" }, { f: 6, v: 0, ease: "sine" }, { f: 9, v: 0.15, ease: "sine" }, { f: 12, v: 0, ease: "sine" }],
  },
});
clips.add("walk", {
  loop: true, period: 20,
  tracks: {
    "L.shoulderPitch": [{ f: 0, v: -30 }, { f: 10, v: 30, ease: "sine" }, { f: 20, v: -30, ease: "sine" }],
    "R.shoulderPitch": [{ f: 0, v: 30 }, { f: 10, v: -30, ease: "sine" }, { f: 20, v: 30, ease: "sine" }],
    "L.hipPitch": [{ f: 0, v: 35 }, { f: 10, v: -35, ease: "sine" }, { f: 20, v: 35, ease: "sine" }],
    "R.hipPitch": [{ f: 0, v: -35 }, { f: 10, v: 35, ease: "sine" }, { f: 20, v: -35, ease: "sine" }],
  },
});
clips.add("runLeaning", {
  loop: true, period: 14,
  tracks: {
    torsoPitch: [{ f: 0, v: 28 }], ...both("shoulderPitch", [{ f: 0, v: -40 }]), headPitch: [{ f: 0, v: -25 }],
    "L.hipPitch": [{ f: 0, v: 55 }, { f: 7, v: -55, ease: "sine" }, { f: 14, v: 55, ease: "sine" }],
    "R.hipPitch": [{ f: 0, v: -55 }, { f: 7, v: 55, ease: "sine" }, { f: 14, v: -55, ease: "sine" }],
  },
});

/** pose of a clip at local frame f (frames since the clip started). Pure and seekable. */
export const evalClip = (id: string, f: number): Pose => {
  const c = clips.get(id);
  const lf = c.loop && c.period ? ((f % c.period) + c.period) % c.period : f;
  const pose: Pose = {};
  for (const [name, keys] of Object.entries(c.tracks)) pose[name] = evalTrack(keys, lf);
  return pose;
};
// ---- Don't Answer The Midnight Knock
// a fist knocking on a door: the (rigid) right arm raised above horizontal, chopping down to horizontal on each strike.
// Strike frames (local): knock3 = "knock, knock, knock" at 8, 17, 26; knockGran = "knock-knock, knock" at 8, 13, 27.
// Give the frontDoor effect the same frames (+ the clip's "at") as its knocks.
const strikes = (fs: number[]) => {
  const k: { f: number; v: number; ease?: "snap" | "smooth" | "sine" }[] = [{ f: 0, v: 0 }, { f: 4, v: 112, ease: "smooth" }];
  for (const f of fs) k.push({ f: f - 2, v: 116, ease: "smooth" }, { f, v: 90, ease: "snap" }, { f: f + 2, v: 108, ease: "smooth" });
  k.push({ f: fs[fs.length - 1] + 8, v: 100, ease: "smooth" });
  return k;
};
clips.add("knock3", { tracks: { "R.shoulderPitch": strikes([8, 17, 26]), "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 4, v: -8, ease: "smooth" }], torsoPitch: [{ f: 0, v: 0 }, { f: 4, v: 6, ease: "smooth" }] } });
clips.add("knockGran", { tracks: { "R.shoulderPitch": strikes([8, 13, 27]), "R.shoulderRoll": [{ f: 0, v: 0 }, { f: 4, v: -8, ease: "smooth" }], torsoPitch: [{ f: 0, v: 0 }, { f: 4, v: 6, ease: "smooth" }] } });
// hammering boards: the right arm chops down every 14 frames, the left holds the board against the door
clips.add("hammer", {
  loop: true, period: 14,
  tracks: {
    "R.shoulderPitch": [{ f: 0, v: 150 }, { f: 9, v: 158, ease: "smooth" }, { f: 12, v: 96, ease: "snap" }, { f: 14, v: 150, ease: "smooth" }],
    "L.shoulderPitch": [{ f: 0, v: 88 }, { f: 14, v: 88 }], "L.shoulderRoll": [{ f: 0, v: 10 }, { f: 14, v: 10 }],
  },
});
// "sorry!": a quick little bow with the head down, then back up
clips.add("bowSorry", { tracks: { torsoPitch: [{ f: 0, v: 0 }, { f: 6, v: 32, ease: "smooth" }, { f: 22, v: 32 }, { f: 30, v: 0, ease: "smooth" }], headPitch: [{ f: 0, v: 0 }, { f: 6, v: 14, ease: "smooth" }, { f: 22, v: 14 }, { f: 30, v: 0, ease: "smooth" }] } });
// both hands forward on a bike's handlebar (layer after "walk": it takes over the arms)
clips.add("pushBike", { tracks: { ...both("shoulderPitch", [{ f: 0, v: 52 }]), "L.shoulderRoll": [{ f: 0, v: -6 }], "R.shoulderRoll": [{ f: 0, v: -6 }] } });
// ---- Dragons Hatch On Birthdays
// "no": the head shakes three times, then settles
clips.add("shakeHead", { tracks: { headYaw: [{ f: 0, v: 0 }, { f: 4, v: 20, ease: "smooth" }, { f: 9, v: -20, ease: "smooth" }, { f: 14, v: 18, ease: "smooth" }, { f: 19, v: -14, ease: "smooth" }, { f: 25, v: 0, ease: "smooth" }] } });
// shaking a pepper pot over something: the right arm forward and a little up, jerking up and down every 6 frames
clips.add("shakePot", { loop: true, period: 6, tracks: { "R.shoulderPitch": [{ f: 0, v: 96 }, { f: 2, v: 122, ease: "snap" }, { f: 6, v: 96, ease: "smooth" }], "R.shoulderRoll": [{ f: 0, v: -10 }], torsoPitch: [{ f: 0, v: 6 }] } });
// begging: both hands forward and together, leaning in, looking up
clips.add("plead", { tracks: { ...both("shoulderPitch", [{ f: 0, v: 0 }, { f: 6, v: 72, ease: "smooth" }]), ...both("shoulderRoll", [{ f: 0, v: 0 }, { f: 6, v: -16, ease: "smooth" }]), torsoPitch: [{ f: 0, v: 0 }, { f: 6, v: 10, ease: "smooth" }], headPitch: [{ f: 0, v: 0 }, { f: 6, v: -10, ease: "smooth" }] } });
// sitting on the ground, legs out in front (the body drops so the seat is on the ground), hands resting on the knees
clips.add("sitGround", { tracks: { "L.hipPitch": [{ f: 0, v: 90 }], "R.hipPitch": [{ f: 0, v: 90 }], rootY: [{ f: 0, v: -1.5 }], ...both("shoulderPitch", [{ f: 0, v: 34 }]), torsoPitch: [{ f: 0, v: -4 }] } });
// sitting on the ground hugging the knees (cold, wet, worried): knees up is not possible with rigid legs, so the arms wrap forward
clips.add("sitHug", { tracks: { "L.hipPitch": [{ f: 0, v: 90 }], "R.hipPitch": [{ f: 0, v: 90 }], rootY: [{ f: 0, v: -1.5 }], ...both("shoulderPitch", [{ f: 0, v: 62 }]), ...both("shoulderRoll", [{ f: 0, v: -22 }]), torsoPitch: [{ f: 0, v: 14 }] } });
// warming both hands at a fire: arms forward, palms toward it, a slight lean in
clips.add("warmHands", { tracks: { ...both("shoulderPitch", [{ f: 0, v: 0 }, { f: 8, v: 78, ease: "smooth" }]), ...both("shoulderRoll", [{ f: 0, v: 0 }, { f: 8, v: 6, ease: "smooth" }]), torsoPitch: [{ f: 0, v: 0 }, { f: 8, v: 7, ease: "smooth" }] } });
// pointing at someone and laughing: the right arm snaps forward and stays, the body leans back
clips.add("pointAt", { tracks: { "R.shoulderPitch": [{ f: 0, v: 0 }, { f: 3, v: 92, ease: "snap" }, { f: 5, v: 88 }], torsoPitch: [{ f: 0, v: 0 }, { f: 4, v: -9, ease: "smooth" }, { f: 12, v: -5, ease: "smooth" }] } });
// laughing: the shoulders bounce
clips.add("laughLoop", { loop: true, period: 8, tracks: { torsoPitch: [{ f: 0, v: -6 }, { f: 4, v: -2, ease: "sine" }, { f: 8, v: -6, ease: "sine" }], headPitch: [{ f: 0, v: -8 }, { f: 4, v: -3, ease: "sine" }, { f: 8, v: -8, ease: "sine" }] } });
// both arms out for balance (standing on a roof ridge), a little wobble
clips.add("balance", { loop: true, period: 40, tracks: { ...both("shoulderRoll", [{ f: 0, v: 62 }, { f: 20, v: 70, ease: "sine" }, { f: 40, v: 62, ease: "sine" }]), torsoPitch: [{ f: 0, v: 2 }, { f: 20, v: -2, ease: "sine" }, { f: 40, v: 2, ease: "sine" }] } });
// cuddling something in both arms (Mrs. Pell and her cats, Dragons Hatch On Birthdays): arms forward and in, the hands
// meeting under the cat, a slow rocking sway, the head tipped down to it. Hold a sitting cat with the "torso" attach.
clips.add("cradle", { loop: true, period: 60, tracks: { ...both("shoulderPitch", [{ f: 0, v: 58 }, { f: 30, v: 63, ease: "sine" }, { f: 60, v: 58, ease: "sine" }]), ...both("shoulderRoll", [{ f: 0, v: -30 }]), torsoPitch: [{ f: 0, v: 4 }, { f: 30, v: 7, ease: "sine" }, { f: 60, v: 4, ease: "sine" }], headPitch: [{ f: 0, v: 12 }], headRoll: [{ f: 0, v: -5 }, { f: 30, v: 5, ease: "sine" }, { f: 60, v: -5, ease: "sine" }] } });
