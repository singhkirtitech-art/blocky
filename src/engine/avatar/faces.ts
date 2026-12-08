// Flat face decals in the classic Roblox style (the user, round 4: the earlier googly-eyed faces looked "weird"):
// solid black oval eyes with a small shine, set close together just above the middle of the head, thin brows only
// when the expression needs them, a simple line mouth below, no nose and no blush. Coordinates are (u, v) in the
// head's front bounding square (0..1, origin top-left). A face is eyes + brows + mouth; expressions are named
// combinations. Closed mouths are the default: the narration is a voice-over, nobody on screen lip-syncs it.
export type Eyes = "open" | "closedWavy" | "arcs" | "hollow" | "halfLid" | "chevron" | "dots" | "lines";
export type Brows = "none" | "angry" | "worried" | "oneArch" | "raised";
export type Mouth = "smile" | "smallD" | "bigD" | "frown" | "dash" | "smirk" | "grit" | "teethGrid" | "zigzag" | "smileU" | "wideU" | "o" | "scream" | "wavy";
export type FaceSpec = { eyes: Eyes; brows?: Brows; mouth: Mouth; look?: [number, number]; cheeks?: boolean };
/** per-frame changes laid over an expression: a talking mouth, a blink, where the eyes look */
export type FaceOpts = { mouth?: Mouth; blink?: boolean; look?: [number, number] };
const LOCKED_MOUTHS: Mouth[] = ["scream", "grit", "teethGrid", "zigzag"]; // too specific to be replaced by a talking mouth
const BLINKABLE: Eyes[] = ["open", "halfLid", "hollow", "dots"];
export const faceKey = (name: string, o?: FaceOpts) => name + (o?.mouth ?? "") + (o?.blink ? "b" : "") + (o?.look ? o.look.join(",") : "");

export const EXPRESSIONS: Record<string, FaceSpec> = {
  neutralTalk: { eyes: "open", mouth: "smile" }, // the plain Roblox smile (the name is kept for old stories)
  laugh: { eyes: "closedWavy", mouth: "bigD" },
  bigHappy: { eyes: "open", mouth: "bigD" },
  angryTalk: { eyes: "open", brows: "angry", mouth: "dash" },
  angryFrown: { eyes: "open", brows: "angry", mouth: "frown" },
  smug: { eyes: "halfLid", brows: "oneArch", mouth: "smirk" },
  hollowShock: { eyes: "hollow", brows: "raised", mouth: "o" },
  deadpan: { eyes: "lines", mouth: "dash" },
  blank: { eyes: "open", mouth: "dash" },
  worried: { eyes: "open", brows: "worried", mouth: "frown", look: [0.02, 0] },
  disgust: { eyes: "chevron", mouth: "wavy" },
  scream: { eyes: "hollow", brows: "raised", mouth: "scream" },
  nervous: { eyes: "open", brows: "worried", mouth: "zigzag" },
  grittedAngry: { eyes: "open", brows: "angry", mouth: "teethGrid" },
  happyArcs: { eyes: "arcs", mouth: "smileU" },
  dotSmile: { eyes: "dots", mouth: "wideU" },
  eyesClosedTalk: { eyes: "lines", mouth: "smile" },
  mouthSmall: { eyes: "open", mouth: "o" },
};

const INK = "#111012";

/** draw a face on a square canvas of side S (transparent background) */
export const drawFace = (g: CanvasRenderingContext2D, S: number, base: FaceSpec, opts: FaceOpts = {}, dy = 0) => {
  const spec: FaceSpec = { ...base };
  if (opts.mouth && !LOCKED_MOUTHS.includes(spec.mouth)) spec.mouth = opts.mouth;
  if (opts.blink && BLINKABLE.includes(spec.eyes)) spec.eyes = "lines";
  if (opts.look) spec.look = opts.look;
  const P = (u: number) => u * S;
  // drawn at a compact size, then enlarged around the face centre so it still reads in medium and wide shots
  const K = 1.3, C = 0.55;
  g.save(); g.translate(P(0.5), P(C + dy)); g.scale(K, K); g.translate(-P(0.5), -P(C));
  const lw = 0.026 * S;
  g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = lw; g.strokeStyle = INK; g.fillStyle = INK;
  const ex = [0.385, 0.615], ey = 0.45, rx = 0.04, ry = 0.068;
  const [lx, ly] = spec.look ?? [0, 0];
  const line = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(P(x), P(y)) : g.moveTo(P(x), P(y)))); g.stroke(); };
  const curve = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number) => { g.beginPath(); g.moveTo(P(x0), P(y0)); g.quadraticCurveTo(P(cx), P(cy), P(x1), P(y1)); g.stroke(); };
  const oval = (cx: number, cy: number, a: number, b: number, shine = true) => {
    g.fillStyle = INK; g.beginPath(); g.ellipse(P(cx), P(cy), P(a), P(b), 0, 0, Math.PI * 2); g.fill();
    if (shine) { g.fillStyle = "#fff"; g.beginPath(); g.ellipse(P(cx - a * 0.32), P(cy - b * 0.42), P(a * 0.3), P(b * 0.24), 0, 0, Math.PI * 2); g.fill(); g.fillStyle = INK; }
  };

  ex.forEach((cx0, i) => {
    const side = i === 0 ? -1 : 1; // -1 = viewer's left eye
    const cx = cx0 + lx * 0.5, cy = ey + ly * 0.5;
    switch (spec.eyes) {
      case "open": oval(cx, cy, rx, ry); break;
      case "hollow": oval(cx, cy, rx * 1.22, ry * 1.22); break; // wide-eyed: the same eyes, bigger
      case "dots": oval(cx, cy, rx * 0.7, ry * 0.62); break;
      case "halfLid": // the top of the eye hidden under a flat lid
        g.save(); g.beginPath(); g.rect(P(cx - 0.1), P(cy - ry * 0.1), P(0.2), P(0.2)); g.clip(); oval(cx, cy, rx, ry, false); g.restore();
        line([[cx - rx * 1.25, cy - ry * 0.1], [cx + rx * 1.25, cy - ry * 0.1]]);
        break;
      case "closedWavy": // laughing: eyes squeezed into upturned arcs
        curve(cx - 0.05, cy + 0.015, cx, cy - 0.05, cx + 0.05, cy + 0.015); break;
      case "arcs": curve(cx - 0.048, cy + 0.02, cx, cy - 0.045, cx + 0.048, cy + 0.02); break;
      case "lines": curve(cx - 0.045, cy + 0.005, cx, cy + 0.02, cx + 0.045, cy + 0.005); break;
      case "chevron": line([[cx - side * 0.04, cy - 0.04], [cx + side * 0.035, cy], [cx - side * 0.04, cy + 0.04]]); break;
    }
    const by = ey - 0.1; // brows sit just above the eyes
    switch (spec.brows) {
      case "angry": line([[cx0 + side * 0.055, by - 0.025], [cx0 - side * 0.04, by + 0.012]]); break;
      case "worried": line([[cx0 + side * 0.055, by + 0.01], [cx0 - side * 0.04, by - 0.025]]); break;
      case "raised": curve(cx0 - 0.045, by - 0.012, cx0, by - 0.05, cx0 + 0.045, by - 0.012); break;
      case "oneArch": if (i === 1) curve(cx0 - 0.045, by - 0.005, cx0, by - 0.045, cx0 + 0.05, by - 0.01); break;
    }
  });

  const mx = 0.5, my = 0.66;
  const openD = (w: number, h: number) => { // open smile: black, white top teeth, a little tongue
    g.fillStyle = INK; g.beginPath(); g.moveTo(P(mx - w / 2), P(my - h * 0.3));
    g.quadraticCurveTo(P(mx), P(my - h * 0.12), P(mx + w / 2), P(my - h * 0.3));
    g.quadraticCurveTo(P(mx + w * 0.42), P(my + h * 0.75), P(mx), P(my + h * 0.72));
    g.quadraticCurveTo(P(mx - w * 0.42), P(my + h * 0.75), P(mx - w / 2), P(my - h * 0.3)); g.closePath(); g.fill();
    g.save(); g.clip();
    g.fillStyle = "#fff"; g.fillRect(P(mx - w / 2), P(my - h * 0.4), P(w), P(h * 0.36));
    g.fillStyle = "#d9677e"; g.beginPath(); g.ellipse(P(mx), P(my + h * 0.75), P(w * 0.26), P(h * 0.28), 0, 0, Math.PI * 2); g.fill();
    g.restore(); g.fillStyle = INK;
  };
  switch (spec.mouth) {
    case "smile": curve(mx - 0.1, my - 0.02, mx, my + 0.06, mx + 0.1, my - 0.02); break;
    case "smallD": openD(0.16, 0.1); break;
    case "bigD": openD(0.22, 0.14); break;
    case "frown": curve(mx - 0.065, my + 0.025, mx, my - 0.035, mx + 0.065, my + 0.025); break;
    case "dash": line([[mx - 0.045, my + 0.01], [mx + 0.045, my + 0.01]]); break;
    case "wavy": g.beginPath(); g.moveTo(P(mx - 0.05), P(my + 0.01)); g.quadraticCurveTo(P(mx - 0.025), P(my - 0.015), P(mx), P(my + 0.01)); g.quadraticCurveTo(P(mx + 0.025), P(my + 0.035), P(mx + 0.05), P(my + 0.01)); g.stroke(); break;
    case "smirk": curve(mx - 0.06, my + 0.015, mx + 0.02, my + 0.04, mx + 0.075, my - 0.025); break;
    case "grit":
      g.fillStyle = "#fff"; g.beginPath(); g.roundRect(P(mx - 0.065), P(my - 0.025), P(0.13), P(0.055), P(0.015)); g.fill(); g.stroke();
      line([[mx - 0.06, my + 0.002], [mx + 0.06, my + 0.002]]); g.fillStyle = INK; break;
    case "teethGrid":
      g.fillStyle = "#fff"; g.beginPath(); g.roundRect(P(mx - 0.085), P(my - 0.035), P(0.17), P(0.075), P(0.02)); g.fill(); g.stroke();
      line([[mx - 0.08, my + 0.002], [mx + 0.08, my + 0.002]]);
      for (let k = -1; k <= 1; k++) line([[mx + k * 0.042, my - 0.03], [mx + k * 0.042, my + 0.035]]);
      g.fillStyle = INK; break;
    case "zigzag": line([[mx - 0.06, my + 0.01], [mx - 0.03, my - 0.012], [mx, my + 0.014], [mx + 0.03, my - 0.012], [mx + 0.06, my + 0.01]]); break;
    case "smileU": curve(mx - 0.065, my - 0.01, mx, my + 0.05, mx + 0.065, my - 0.01); break;
    case "wideU": curve(mx - 0.11, my - 0.025, mx, my + 0.075, mx + 0.11, my - 0.025); break;
    case "o": g.beginPath(); g.ellipse(P(mx), P(my + 0.01), P(0.032), P(0.042), 0, 0, Math.PI * 2); g.fill(); break;
    case "scream": {
      const w = 0.2, h = 0.17, y0 = my - 0.05;
      g.fillStyle = INK; g.beginPath(); g.ellipse(P(mx), P(y0 + h / 2), P(w / 2), P(h / 2), 0, 0, Math.PI * 2); g.fill();
      g.save(); g.clip();
      g.fillStyle = "#fff"; g.fillRect(P(mx - w / 2), P(y0 - 0.01), P(w), P(0.04));
      g.fillStyle = "#d9677e"; g.beginPath(); g.ellipse(P(mx), P(y0 + h), P(w * 0.3), P(h * 0.32), 0, 0, Math.PI * 2); g.fill();
      g.restore(); g.fillStyle = INK; break;
    }
  }
  if (spec.cheeks) for (const cx of [0.3, 0.7]) { g.fillStyle = "rgba(232,110,120,0.35)"; g.beginPath(); g.ellipse(P(cx), P(0.58), P(0.045), P(0.025), 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = INK;
  g.restore();
};
