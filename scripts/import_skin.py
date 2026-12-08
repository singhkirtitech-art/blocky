"""Imports a Roblox R6 avatar export (OBJ + MTL + one texture PNG) as an engine model.
usage: python import_skin.py <avatar.obj> <texture.png> <name> [--keep-face] [--brow Y]
  --keep-face  keep a face shell that came with an accessory (a head-sized piece printed with a face). By default it
               is dropped, because the engine draws its own face so that it can talk, blink and change expression.
  --brow Y     cut an eye window: accessory triangles in front of the face and below height Y (studs, feet = 0) are
               dropped (hair bases, fringe strands), so the drawn eyes show. The engine's eyes span y 4.49 to 4.77;
               --brow 4.8 shows them whole. Without it, hair that covers the eyes stays as it is.
Writes src/engine/avatar/models/<name>.json and registers nothing else: add the name to models/index.ts, then give a
character "model": "<name>" in cast.json.

What it does
- Turns the model to face +Z (Roblox exports face -Z) and puts the feet at y = 0. One Roblox stud = one engine stud,
  so the R6 parts already have the engine's sizes (legs 1x2x1, torso 2x2x1, arms 1x2x1, head r 0.6 x 1.2).
- Sorts the groups into body parts by position: the 1x2x1 boxes low = legs, high = arms, the 2x2x1 box = torso,
  the 1.2 head mesh = head (not exported: the engine draws its own head so the face can animate), every
  accessory ("Handle") goes on the head if its centre is above the neck and over the head, otherwise on the torso.
- Stores each part relative to the joint it hangs from (hips, shoulders, head), so gestures and walking move it.
- Stores the texture as raw RGBA pixels (rows bottom-up) so the engine can make it synchronously: a frame must never
  be drawn before its texture has arrived.
- Reads the skin colour off the head's texture, for the engine-drawn head."""
import sys, os, json, base64, re
import numpy as np, cv2

args = sys.argv[1:]
keep_face = "--keep-face" in args
if keep_face: args.remove("--keep-face")
brow = None
if "--brow" in args: i = args.index("--brow"); brow = float(args[i + 1]); del args[i:i + 2]
obj_path, png_path, name = args[:3]
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out_path = os.path.join(here, "src", "engine", "avatar", "models", name + ".json")

V, VT, VN, groups, mtl_of, cur, cur_m = [], [], [], {}, {}, None, None
for line in open(obj_path, encoding="utf-8", errors="replace"):
    p = line.split()
    if not p: continue
    if p[0] == "v": V.append([float(x) for x in p[1:4]])
    elif p[0] == "vt": VT.append([float(x) for x in p[1:3]])
    elif p[0] == "vn": VN.append([float(x) for x in p[1:4]])
    elif p[0] == "g": cur = p[1]; groups.setdefault(cur, [])
    elif p[0] == "usemtl": cur_m = p[1]; mtl_of[cur] = cur_m
    elif p[0] == "f":
        corners = []
        for t in p[1:]:
            a = t.split("/")
            idx = lambda s, n: (int(s) - 1 if int(s) > 0 else n + int(s)) if s else None
            corners.append((idx(a[0], len(V)), idx(a[1], len(VT)) if len(a) > 1 else None, idx(a[2], len(VN)) if len(a) > 2 else None))
        for k in range(1, len(corners) - 1):  # fan
            groups[cur].append((corners[0], corners[k], corners[k + 1]))
V, VT, VN = np.array(V), np.array(VT), np.array(VN)

# Kd tint per material from the MTL next to the OBJ
tint = {}
mtl_file = os.path.splitext(obj_path)[0] + ".mtl"
if os.path.exists(mtl_file):
    m = None
    for line in open(mtl_file, encoding="utf-8", errors="replace"):
        p = line.split()
        if p and p[0] == "newmtl": m = p[1]
        elif p and p[0] == "Kd" and m: tint[m] = [float(x) for x in p[1:4]]

# turn to face +Z (x -> -x, z -> -z) and drop the feet to y = 0
body_y = min(V[[c[0] for g, tris in groups.items() if g.startswith("Player") for t in tris for c in t], 1])
def place(v): return np.array([-v[0], v[1] - body_y, -v[2]])
def placen(n): return np.array([-n[0], n[1], -n[2]])

def bounds(tris):
    pts = np.array([place(V[c[0]]) for t in tris for c in t]); return pts.min(0), pts.max(0)

def components(tris):
    """split triangles into connected pieces (corners welded by position, so texture seams do not split a piece)"""
    key = lambda c: tuple(np.round(V[c[0]], 4))
    ids = {}
    for t in tris:
        for c in t: ids.setdefault(key(c), len(ids))
    par = list(range(len(ids)))
    def root(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for t in tris:
        r0 = root(ids[key(t[0])])
        for c in t[1:]: par[root(ids[key(c)])] = r0
    out = {}
    for t in tris: out.setdefault(root(ids[key(t[0])]), []).append(t)
    return list(out.values())

HEAD_C, HEAD_S = np.array([0, 3.96 + 0.6, 0]), 1.2
def is_face_shell(piece):
    lo, hi = bounds(piece); uvs = np.array([VT[c[1]] for t in piece for c in t if c[1] is not None])
    return (np.allclose(hi - lo, HEAD_S, atol=0.12) and np.allclose((lo + hi) / 2, HEAD_C, atol=0.12)
            and len(uvs) and np.ptp(uvs, axis=0).max() > 0.01)   # printed, not a one-colour cap
def in_eye_window(t):
    p = np.mean([place(V[c[0]]) for c in t], axis=0)
    return p[2] > 0.25 and abs(p[0]) < 0.62 and 3.96 < p[1] < brow

JOINTS = {"lean": (0, 0, 0), "head": (0, 3.96, 0), "hipL": (0.5, 2, 0), "hipR": (-0.5, 2, 0), "shoulderL": (1, 4, 0), "shoulderR": (-1, 4, 0)}
parts, report, head_uv = {}, [], []
for g, tris in groups.items():
    if not tris: continue
    lo, hi = bounds(tris); size = hi - lo; c = (lo + hi) / 2
    is_box = lambda w, h, d: np.allclose(size, [w, h, d], atol=0.08)
    if g.startswith("Player") and is_box(2, 2, 1): attach = "lean"
    elif g.startswith("Player") and is_box(1, 2, 1): attach = ("hip" if c[1] < 2 else "shoulder") + ("L" if c[0] > 0 else "R")
    elif g.startswith("Player") and np.allclose(size, [1.2, 1.2, 1.2], atol=0.15):
        head_uv += [VT[cc[1]] for t in tris for cc in t if cc[1] is not None]; report.append(f"{g}: head (engine-drawn)"); continue
    else:
        attach = "head" if c[1] > 3.9 and abs(c[0]) < 0.7 else "lean"   # hats and hair; shoulder pets stay on the torso
        if attach == "head":
            kept, dropped = [], 0
            for piece in components(tris):
                if not keep_face and is_face_shell(piece): report.append(f"{g}: dropped a face shell ({len(piece)} triangles)"); continue
                for t in piece:
                    if brow is not None and in_eye_window(t): dropped += 1
                    else: kept.append(t)
            if dropped: report.append(f"{g}: eye window below y {brow}: {dropped} triangles dropped")
            tris = kept
    j = np.array(JOINTS[attach])
    pos, uv, nrm = [], [], []
    for t in tris:
        for cc in t:
            pos += list(np.round(place(V[cc[0]]) - j, 4))
            uv += list(np.round(VT[cc[1]], 5)) if cc[1] is not None else [0, 0]
            nrm += list(np.round(placen(VN[cc[2]]), 3)) if cc[2] is not None else [0, 1, 0]
    key = g
    parts[key] = {"attach": attach, "accessory": not g.startswith("Player"), "tint": tint.get(mtl_of.get(g), [1, 1, 1]),
                  "pos": [float(x) for x in pos], "uv": [float(x) for x in uv], "nrm": [float(x) for x in nrm]}
    report.append(f"{g}: {attach:10s} {len(tris):5d} triangles, size {np.round(size, 2).tolist()}, centre {np.round(c, 2).tolist()}")

img = cv2.imread(png_path, cv2.IMREAD_UNCHANGED)
if img.ndim == 2: img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGRA)
if img.shape[2] == 3: img = cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)
rgba = cv2.cvtColor(img, cv2.COLOR_BGRA2RGBA)
H, W = rgba.shape[:2]

skin = "#e8d7c8"
if head_uv:
    px = np.array([rgba[int((1 - v) * (H - 1)) % H, int(u * (W - 1)) % W] for u, v in head_uv])
    px = px[px[:, 3] > 128][:, :3]
    if len(px): skin = "#%02x%02x%02x" % tuple(int(x) for x in np.median(px, axis=0))

data = np.ascontiguousarray(rgba[::-1])  # bottom row first: OBJ v = 0 is the bottom of the image
model = {"name": name, "skin": skin, "tex": {"w": W, "h": H, "rgba": base64.b64encode(data.tobytes()).decode()}, "parts": parts}
os.makedirs(os.path.dirname(out_path), exist_ok=True)
json.dump(model, open(out_path, "w"), separators=(",", ":"))
print("\n".join(report))
print(f"skin colour from the head texture: {skin}")
print(f"wrote {out_path} ({os.path.getsize(out_path) / 1e6:.1f} MB)")
