"""Mrs. Pell's cats (Dragons Hatch On Birthdays): three poses, one mesh each, written as public/models/catSit.glb,
catStand.glb, catCurl.glb. Run: .venv-blender/bin/python blender/cats.py

Engine coordinates throughout (y up, the cat faces +z, its left = +x; origin on the ground under the middle of the cat);
converted to Blender's z-up only when the mesh is made. The body is a signed distance field (ellipsoids and round cones
joined with smooth-min: chest, belly, haunches, shoulders, legs, paws, neck, a tail; a head with a domed cranium, full
cheeks, a short muzzle with whisker pads, a chin, eye sockets, and thin, cupped ears), polygonised with surface nets and
projected onto the field (soft, seamless). About 1.35 studs nose to rump standing.

The coat is NOT baked: every vertex carries masks the engine model "cat" (models/townProps.ts) colours per coat:
  TEXCOORD_0 = (stripe, white)   tabby stripes (mackerel stripes round the body, rings on legs and tail, the M on the
                                 forehead, lines on the cheeks); white bib, belly, muzzle and socks
  TEXCOORD_1 = (pink, dark)      nose leather and the insides of the ears; eyelid lines and the dark rims of the eyes
Empties (anchors): eyeL, eyeR (eyeball centres), lookL, lookR (a point in front of each eye, along its gaze), nose,
whiskerL, whiskerR (the whisker pads), head (cranium centre), top.
"""
import math, os, sys
import numpy as np
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import OUT  # noqa: E402
from cat_lib import (SDF, Prim, ellipsoid, round_cone, chain, smin, smax, sstep, surface_nets, to_b, nrm, rot_x, rot_y,  # noqa: E402
                     rot_z, squash, union_prim, _len)
import json  # noqa: E402

CELL = 0.0115


def xform(prim, R, t, sc=1.0):
    """prim built in a local frame, placed with rotation R (columns = local axes in world), uniform scale sc and translation t"""
    R = np.asarray(R, float); t = np.asarray(t, float)
    def f(P):
        return prim.f(((P - t) @ R) / sc) * sc
    corners = np.array([[x, y, z] for x in (prim.lo[0], prim.hi[0]) for y in (prim.lo[1], prim.hi[1]) for z in (prim.lo[2], prim.hi[2])])
    W = corners @ R.T * sc + t
    return Prim(f, W.min(0), W.max(0))


# ---------------------------------------------------------------------------------------------------- the head (local)
# local frame: origin at the cranium's centre, +z = the nose's direction, +y = up. Units: studs before the HS scale.
# Toy proportions to sit beside Pip and the blocky cast: a big round head, chubby cheeks, a small muzzle, big eyes
# (about a third of the face's height) set in sockets the engine fills with glossy eyeballs.
HS = 1.3
EYE_R = 0.046


def head_parts():
    H = {}
    cran = ellipsoid((0, 0.0, 0.0), (0.15, 0.128, 0.13))
    brow = ellipsoid((0, 0.015, 0.045), (0.125, 0.092, 0.1))
    cheeks = [ellipsoid((s * 0.082, -0.05, 0.045), (0.09, 0.074, 0.08)) for s in (-1, 1)]
    muzzle = [ellipsoid((s * 0.027, -0.068, 0.11), (0.036, 0.03, 0.036)) for s in (-1, 1)]   # the two whisker pads
    nose = ellipsoid((0, -0.042, 0.124), (0.022, 0.017, 0.022))
    bridge = round_cone((0, 0.0, 0.1), (0, -0.034, 0.122), 0.026, 0.019)
    chin = ellipsoid((0, -0.1, 0.088), (0.028, 0.02, 0.03))
    H["skull"] = [cran, brow] + cheeks
    H["muzzle"] = muzzle + [nose, bridge, chin]
    # ears: a flattened, tapering cone, cupped (hollowed) on its front face
    ears = []
    for s in (-1, 1):
        base, tip = np.array([s * 0.088, 0.08, -0.01]), np.array([s * 0.13, 0.215, -0.025])
        cone = round_cone(base, tip, 0.062, 0.009)
        flat = squash(cone, (base + tip) / 2, (1.0, 1.0, 0.5))
        hollow = squash(round_cone(base + (0, 0.028, 0.03), tip + (0, -0.014, 0.022), 0.044, 0.004), (base + tip) / 2 + (0, 0, 0.02), (1, 1, 0.42))
        ears.append((flat, hollow))
    H["ears"] = ears
    H["eyes"] = [np.array([s * 0.064, 0.004, 0.09]) for s in (-1, 1)]
    H["look"] = [nrm((s * 0.12, 0.0, 1.0)) for s in (-1, 1)]
    return H


def head_sdf_ops(R, t, closed=False):
    """the head's operations placed in the world: returns (adds, subs, info)"""
    H = head_parts()
    P = lambda p: xform(p, R, t, HS)
    adds = [("skull", P(q)) for q in H["skull"]] + [("muzzle", P(q)) for q in H["muzzle"]] + [("ears", P(e[0])) for e in H["ears"]]
    hollows = [P(e[1]) for e in H["ears"]]
    subs = list(hollows)
    for e in H["eyes"]:
        if not closed:
            subs.append(P(ellipsoid(e + (0, 0, 0.004), (EYE_R * 1.06, EYE_R * 1.0, EYE_R * 0.98))))
    W = lambda v: (np.asarray(v, float) * HS) @ np.asarray(R, float).T + t
    info = {"eyes": [W(e) for e in H["eyes"]], "look": [np.asarray(R, float) @ l for l in H["look"]], "nose": W((0, -0.042, 0.146)),
            "whisk": [W((s * 0.04, -0.07, 0.13)) for s in (-1, 1)], "head": W((0, 0, 0)), "headF": W((0, 0, 0.2)), "headU": W((0, 0.2, 0)),
            "R": np.asarray(R, float), "t": np.asarray(t, float), "hollows": hollows}
    return adds, subs, info


# ---------------------------------------------------------------------------------------------------- poses
def C(kind, pts, radii):
    """a limb or tail: its round cones joined exactly (no swelling at the joints), as one part"""
    return [(kind, union_prim(chain(pts, radii), 0.0))]


def pose_stand():
    """standing four-square, chubby, head up, tail raised in a question mark"""
    g = []
    g += [("body", ellipsoid((0, 0.52, 0.17), (0.19, 0.19, 0.24))), ("body", ellipsoid((0, 0.51, -0.17), (0.185, 0.185, 0.23)))]
    g += [("body", ellipsoid((0, 0.45, 0.0), (0.175, 0.16, 0.2)))]                                    # belly
    g += [("body", ellipsoid((s * 0.11, 0.44, -0.25), (0.1, 0.16, 0.14))) for s in (-1, 1)]            # thighs
    g += [("body", ellipsoid((s * 0.11, 0.5, 0.24), (0.09, 0.14, 0.11))) for s in (-1, 1)]             # shoulders
    g += [("neck", round_cone((0, 0.58, 0.3), (0, 0.74, 0.42), 0.14, 0.125))]
    for s in (-1, 1):
        g += C("leg", [(s * 0.1, 0.42, 0.26), (s * 0.1, 0.22, 0.27), (s * 0.1, 0.07, 0.28)], [0.08, 0.066, 0.06])
        g += [("paw", ellipsoid((s * 0.1, 0.045, 0.31), (0.068, 0.045, 0.075)))]
        g += C("leg", [(s * 0.11, 0.4, -0.27), (s * 0.11, 0.26, -0.2), (s * 0.105, 0.14, -0.31), (s * 0.1, 0.07, -0.29)], [0.095, 0.075, 0.062, 0.058])
        g += [("paw", ellipsoid((s * 0.1, 0.043, -0.27), (0.066, 0.043, 0.075)))]
    tail = [(0, 0.57, -0.37), (0, 0.66, -0.47), (0, 0.8, -0.53), (0, 0.95, -0.54), (0.01, 1.06, -0.5), (0.03, 1.12, -0.43), (0.05, 1.12, -0.37)]
    g += C("tail", tail, [0.065, 0.062, 0.058, 0.054, 0.05, 0.045, 0.038])
    R = rot_x(-0.1)
    return g, (R, np.array((0, 0.86, 0.47))), tail


def pose_sit():
    """sitting up neatly: haunches down, front legs straight, tail curled round the front paws, head a little turned"""
    g = []
    g += [("body", ellipsoid((0, 0.26, -0.08), (0.19, 0.22, 0.2))), ("body", ellipsoid((0, 0.44, 0.05), (0.17, 0.2, 0.16)))]
    g += [("body", ellipsoid((s * 0.12, 0.17, -0.1), (0.12, 0.15, 0.18))) for s in (-1, 1)]            # haunches
    g += [("body", ellipsoid((0, 0.36, 0.11), (0.145, 0.17, 0.12)))]                                   # chest
    g += [("neck", round_cone((0, 0.54, 0.07), (0, 0.68, 0.13), 0.13, 0.12))]
    for s in (-1, 1):
        g += C("leg", [(s * 0.08, 0.4, 0.14), (s * 0.08, 0.22, 0.17), (s * 0.08, 0.07, 0.19)], [0.07, 0.06, 0.054])
        g += [("paw", ellipsoid((s * 0.08, 0.042, 0.22), (0.062, 0.042, 0.07)))]
        g += [("paw", ellipsoid((s * 0.165, 0.038, 0.04), (0.06, 0.038, 0.085)))]                       # hind feet beside them
    tail = [(-0.04, 0.065, -0.29), (0.13, 0.058, -0.27), (0.25, 0.055, -0.1), (0.25, 0.055, 0.08), (0.17, 0.055, 0.25), (0.03, 0.06, 0.32), (-0.08, 0.065, 0.31)]
    g += C("tail", tail, [0.062, 0.06, 0.057, 0.054, 0.05, 0.045, 0.038])
    R = rot_y(0.16) @ rot_x(-0.05)
    return g, (R, np.array((0, 0.8, 0.16))), tail


def pose_curl():
    """asleep, curled in a crescent: the back arcs round from the haunch (left) behind to the shoulders (right), the head
    rests on the front paws with the ears up, and the tail wraps round the front under the chin"""
    g = []
    spine = [(-0.2, 0.17, 0.07), (-0.21, 0.175, -0.09), (-0.07, 0.18, -0.2), (0.09, 0.178, -0.19), (0.2, 0.172, -0.06), (0.21, 0.165, 0.07)]
    back = union_prim(chain(spine, [0.17, 0.175, 0.175, 0.17, 0.165, 0.152]), 0.0)
    g += [("body", squash(back, (0, 0, 0), (1.0, 0.8, 1.0)))]
    g += [("body", ellipsoid((0.0, 0.08, -0.02), (0.17, 0.075, 0.14)))]                                 # the folded legs inside
    g += [("body", ellipsoid((-0.2, 0.13, 0.07), (0.15, 0.125, 0.16)))]                                 # haunch (hind leg folded)
    g += [("paw", ellipsoid((-0.11, 0.045, 0.21), (0.058, 0.042, 0.075), rot_y(-0.3)))]                 # hind paw, tucked forward
    g += [("paw", ellipsoid((0.07, 0.045, 0.28), (0.07, 0.042, 0.06), rot_y(0.5))), ("paw", ellipsoid((0.2, 0.045, 0.24), (0.068, 0.042, 0.058), rot_y(0.3)))]
    tail = [(-0.33, 0.08, -0.05), (-0.36, 0.075, 0.12), (-0.27, 0.07, 0.28), (-0.12, 0.07, 0.36), (0.03, 0.075, 0.39), (0.14, 0.08, 0.37)]
    g += C("tail", tail, [0.062, 0.06, 0.057, 0.052, 0.046, 0.038])
    R = rot_y(-0.55) @ rot_x(0.18) @ rot_z(0.12)
    return g, (R, np.array((0.12, 0.23, 0.17))), tail


# ---------------------------------------------------------------------------------------------------- masks
def masks(V, N, groups, info, tail, pose):
    """per-vertex continuous fields (stripe, white, pink, dark); the engine thresholds them per pixel, so the edges of
    stripes and patches are crisp and smooth whatever the mesh density. Parts are blended softly (no seams)."""
    n = len(V)
    names = sorted(set(k for k, _ in groups))
    D = np.stack([np.min(np.stack([p.f(V) for k, p in groups if k == nm]), 0) for nm in names], 1)
    Wt = np.exp(-(D - D.min(1, keepdims=True)) / 0.014); Wt /= Wt.sum(1, keepdims=True)
    wp = lambda *nm: sum((Wt[:, names.index(k)] for k in nm if k in names), np.zeros(n))
    R, t = info["R"], info["t"]
    L = ((V - t) @ R) / HS
    hx, hy, hz = L[:, 0], L[:, 1], L[:, 2]
    def noise(P, f, seed):
        k = np.array([[1.7, 0.3, 2.1], [0.4, 2.3, 1.1], [2.2, 1.3, 0.2]]) * f
        return np.sin(P @ k[0] + seed) * 0.5 + np.sin(P @ k[1] + seed * 2) * 0.3 + np.sin(P @ k[2] + seed * 3) * 0.2
    up = np.clip(N[:, 1] * 0.5 + 0.5, 0, 1)
    wave = lambda x: 0.5 + 0.5 * np.sin(x)
    # stripes: round the barrel (thinning down the flanks, a dark line along the spine), rings on legs and tail, the M
    # on the forehead and lines back from the eyes on the cheeks
    if pose == "curl":
        bodyS = wave(np.arctan2(V[:, 2], V[:, 0]) * 9 + noise(V, 9, 1) * 1.2)
    else:
        bodyS = wave(V[:, 2] * 40 + noise(V, 10, 1) * 1.3 + np.abs(V[:, 0]) * 7)
    bodyS = np.maximum(bodyS - (1 - up) * 0.55, sstep(0.88, 0.97, up) * 0.9)
    legS = wave(V[:, 1] * 58 + noise(V, 8, 2)) - 0.08
    T = np.asarray(tail, float); seglen = np.linalg.norm(np.diff(T, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(seglen)])
    best = np.full(n, 1e9); sv = np.zeros(n)
    for i in range(len(T) - 1):
        a, b = T[i], T[i + 1]; ab = b - a; u = np.clip(((V - a) @ ab) / (ab @ ab), 0, 1); d = np.linalg.norm(V - (a + u[:, None] * ab), axis=1)
        w = d < best; best[w] = d[w]; sv[w] = cum[i] + u[w] * seglen[i]
    tt = sv / cum[-1]
    tailS = np.maximum(wave(tt * 2 * math.pi * 6), sstep(0.84, 0.94, tt))
    foreS = wave(hx * 115 + math.pi / 2) - (1 - sstep(0.03, 0.075, hy) * sstep(0.135, 0.09, np.abs(hx)) * sstep(-0.03, 0.02, hz))
    crownS = wave(hx * 85 + math.pi / 2) - (1 - sstep(0.07, 0.1, hy) * sstep(0.03, -0.02, hz))
    cheekS = wave(hy * 140 + 1.2) * 0.95 - (1 - sstep(0.075, 0.1, np.abs(hx)) * sstep(0.03, 0.0, hy) * sstep(-0.09, -0.06, hy) * sstep(0.1, 0.07, hz))
    headS = np.maximum(np.maximum(foreS, crownS), cheekS)
    stripe = wp("body", "neck") * bodyS + wp("leg", "paw") * legS + wp("tail") * tailS + wp("skull", "muzzle", "ears") * headS
    # white: muzzle and chin, throat and bib, belly, socks and paws
    headW = np.maximum(sstep(-0.035, -0.075, hy) * sstep(0.02, 0.085, hz), wp("muzzle") * sstep(-0.015, -0.05, hy))
    neckW = sstep(0.1, 0.6, N[:, 2] - N[:, 1] * 0.6)
    if pose == "stand":
        chest = sstep(0.2, 0.7, N[:, 2]) * sstep(0.56, 0.4, V[:, 1])
    elif pose == "sit":
        chest = sstep(0.3, 0.8, N[:, 2]) * sstep(0.55, 0.25, V[:, 1])
    else:
        chest = sstep(0.4, 0.8, N[:, 2]) * sstep(0.12, 0.25, V[:, 0])
    bodyW = np.maximum(sstep(-0.2, -0.7, N[:, 1]), chest)
    legW = sstep(0.17, 0.08, V[:, 1])
    white = wp("skull", "muzzle", "ears") * headW + wp("neck") * neckW + wp("body") * bodyW + wp("leg") * legW + wp("paw")
    white = np.clip(white + noise(V, 30, 5) * 0.06, 0, 1)
    # pink: the cupped insides of the ears (the surface the hollows cut)
    dh = np.min(np.stack([h.f(V) for h in info["hollows"]]), 0)
    pink = sstep(0.014, 0.004, np.abs(dh)) * wp("ears", "skull")
    # dark: a soft rim round the open eyes
    dark = np.zeros(n)
    if pose != "curl":
        for e in info["eyes"]:
            d = np.linalg.norm(V - e, axis=1)
            dark = np.maximum(dark, np.clip(1.0 - (d - EYE_R * HS) / 0.03, 0, 1))   # wide, linear: the engine thresholds it
    return np.stack([np.clip(stripe, 0, 1), white, pink, dark], 1)


# ---------------------------------------------------------------------------------------------------- build
def build(name, pose_fn, pose):
    groups, (R, t), tail = pose_fn()
    adds, subs, info = head_sdf_ops(R, t, closed=(pose == "curl"))
    allg = groups + adds
    sdf = SDF()
    for k, p in allg:
        blend = {"ears": 0.012, "paw": 0.025, "muzzle": 0.03, "leg": 0.04, "tail": 0.03}.get(k, 0.06)
        sdf.add(p, blend)
    for s in subs:
        sdf.sub(s, 0.012)
    sdf.margin = 0.06
    V, Q, N = surface_nets(sdf, CELL)
    M = masks(V, N, allg, info, tail, pose)
    print(name, len(V), "verts", len(Q), "quads")
    # the Blender mesh
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_b(V).tolist(), [], Q.tolist())
    me.update()
    for poly in me.polygons: poly.use_smooth = True
    me.normals_split_custom_set_from_vertices(to_b(N).tolist())
    for li, (a, b) in enumerate([(0, 1), (2, 3)]):
        uv = me.uv_layers.new(name=f"mask{li}")
        loops = np.zeros(len(me.loops), int); me.loops.foreach_get("vertex_index", loops)
        data = np.stack([M[loops, a], M[loops, b]], 1).ravel()
        uv.data.foreach_set("uv", data)
    mat = bpy.data.materials.new("catFur"); mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.45, 0.2, 1)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    objs = [ob]
    def empty(nm, p):
        e = bpy.data.objects.new("anchor_" + nm, None); e.location = to_b(np.asarray(p, float)).tolist(); bpy.context.scene.collection.objects.link(e); objs.append(e)
    for side, e, l in zip(("R", "L"), info["eyes"], info["look"]):
        empty("eye" + side, e); empty("look" + side, e + l * 0.1)
    empty("nose", info["nose"]); empty("whiskerR", info["whisk"][0]); empty("whiskerL", info["whisk"][1]); empty("head", info["head"])
    empty("headF", info["headF"]); empty("headU", info["headU"])
    empty("top", (0, float(V[:, 1].max()), 0))
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=False, export_yup=True,
                              export_texcoords=True, export_normals=True, export_materials="EXPORT", export_animations=False)
    mf = os.path.join(OUT, "manifest.json")
    names = json.load(open(mf)) if os.path.exists(mf) else []
    if name not in names: names.append(name)
    json.dump(sorted(names), open(mf, "w"))
    print(f"wrote {path} ({os.path.getsize(path) // 1024} KB)")
    for o in objs: bpy.data.objects.remove(o)


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["stand", "sit", "curl"]
    for pose in only:
        build("cat" + pose.capitalize(), {"stand": pose_stand, "sit": pose_sit, "curl": pose_curl}[pose], pose)
