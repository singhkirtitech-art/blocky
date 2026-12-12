"""The dragons of "Dragons Hatch On Birthdays": dragonPip, dragonFire, dragonHugo, dragonWind, dragonStone.
Run: .venv-blender/bin/python blender/dragons.py [pip fire hugo wind stone]   (no names = all)
Each is a skinned mesh on the shared bone layout of dragon_build.py; src/engine/vfx/dragon.ts poses them.
All sizes in studs at scale 1, engine coordinates (y up, facing +z, origin on the ground under the body)."""
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import reset
from dragon_lib import (SDF, chain, curve, ellipsoid, frame, nrm, round_cone, round_box, squash, union_prim, sstep, _len,
                        mat, srgb, loft, mesh_normals, Part)
from dragon_build import Dragon


def mirror(p):
    return (-p[0], p[1], p[2])


def legs4(d, hind, front, R):
    """hind / front: dict(hip, knee, ankle, toe) / dict(shoulder, elbow, wrist, toe), LEFT side; bones for both sides"""
    for side, L in ((1, "L"), (-1, "R")):
        S = np.array([side, 1, 1.0])
        h = {k: np.asarray(v, float) * S for k, v in hind.items()}
        f = {k: np.asarray(v, float) * S for k, v in front.items()}
        d.bone("thigh" + L, h["hip"], h["knee"], "hips", R["thigh"], side)
        d.bone("shin" + L, h["knee"], h["ankle"], "thigh" + L, R["shin"], side)
        d.bone("foot" + L, h["ankle"], h["toe"], "shin" + L, R["foot"], side)
        d.bone("arm" + L, f["shoulder"], f["elbow"], "chest", R["arm"], side)
        d.bone("forearm" + L, f["elbow"], f["wrist"], "arm" + L, R["forearm"], side)
        d.bone("paw" + L, f["wrist"], f["toe"], "forearm" + L, R["paw"], side)


def spine_bones(d, hips, spine, chest, neck, headbase, snout, hinge, chin, tail, R):
    d.bone("root", (0, 0, 0), (0, 0, 0.1 * max(1.0, abs(snout[2]))), None, 1e-3)
    d.bone("hips", hips, spine, "root", R["hips"])
    d.bone("spine", spine, chest, "hips", R["spine"])
    d.bone("chest", chest, neck[0], "spine", R["chest"])
    pts = list(neck) + [headbase]
    for i in range(3):
        d.bone("neck%d" % (i + 1), pts[i], pts[i + 1], "chest" if i == 0 else "neck%d" % i, R["neck"][i])
    d.bone("head", headbase, snout, "neck3", R["head"])
    d.bone("jaw", hinge, chin, "head", 1e-3)
    for i in range(6):
        d.bone("tail%d" % (i + 1), tail[i], tail[i + 1], "hips" if i == 0 else "tail%d" % i, R["tail"][i])


def eye_bones(d, c, f, side):
    L = "L" if side > 0 else "R"
    # eyeBase (local y = the eye's forward axis) carries the ball, both lids and the highlights; the effect squashes it
    # along y as the lids close so a closed eye sits flush with the face
    tip = np.asarray(c) + np.asarray(f) * 0.05
    d.bone("eyeBase" + L, c, tip, "head", 1e-3)
    for nm in ("eye", "lid", "lidLow"):
        d.bone(nm + L, c, tip, "eyeBase" + L, 1e-3)


# ================================================================================================ Pip
def pip():
    d = Dragon("dragonPip", 0.0075)
    d.cols = dict(body="#a996e6", belly="#c8f0e4", accent="#c8f0e4", horn="#f4ead2", wing="#c8f0e4", spike="#c8f0e4",
                  blush="#ff9cc0", mouth="#a8406a")
    tail = [(0, 0.17, -0.15), (0, 0.13, -0.25), (0, 0.108, -0.33), (0, 0.102, -0.40), (0, 0.106, -0.46), (0, 0.116, -0.51), (0, 0.127, -0.55)]
    traw = [0.085, 0.06, 0.043, 0.033, 0.026, 0.021, 0.017]
    neck = [(0, 0.29, 0.10), (0, 0.33, 0.12), (0, 0.365, 0.135)]
    spine_bones(d, (0, 0.20, -0.10), (0, 0.21, 0.0), (0, 0.25, 0.07), neck, (0, 0.40, 0.15), (0, 0.40, 0.37),
                (0, 0.362, 0.15), (0, 0.33, 0.34), tail,
                dict(hips=0.16, spine=0.16, chest=0.14, neck=[0.1, 0.095, 0.09], head=0.16, tail=traw[:6]))
    legs4(d, dict(hip=(0.105, 0.17, -0.09), knee=(0.125, 0.09, -0.06), ankle=(0.125, 0.04, -0.07), toe=(0.125, 0.03, 0.02)),
          dict(shoulder=(0.09, 0.22, 0.10), elbow=(0.105, 0.12, 0.13), wrist=(0.105, 0.04, 0.14), toe=(0.105, 0.03, 0.2)),
          dict(thigh=0.075, shin=0.05, foot=0.045, arm=0.048, forearm=0.042, paw=0.038))
    # ---- body
    d.core.add([ellipsoid((0, 0.20, -0.05), (0.165, 0.158, 0.18)), ellipsoid((0, 0.255, 0.06), (0.135, 0.14, 0.13))], 0.06)
    d.core.add(round_cone((0, 0.28, 0.09), (0, 0.37, 0.14), 0.1, 0.085), 0.03)
    d.core.add(chain(tail, traw), 0.03)
    # ---- head: a big round cranium, a soft wide muzzle, chubby cheeks
    d.headg.add(ellipsoid((0, 0.445, 0.155), (0.165, 0.15, 0.148)))
    d.headg.add(ellipsoid((0, 0.386, 0.262), (0.114, 0.074, 0.107)), 0.06)
    for s in (1, -1):
        d.headg.add(ellipsoid((s * 0.098, 0.392, 0.2), (0.072, 0.062, 0.068)), 0.045)
    d.k_head = 0.05
    # ---- legs: plump haunches, little feet with three toe pads
    for s in (1, -1):
        d.legs.add(ellipsoid((s * 0.113, 0.15, -0.085), (0.07, 0.088, 0.095)), 0.0)
        d.legs.add(ellipsoid((s * 0.125, 0.033, -0.035), (0.056, 0.035, 0.075)), 0.03)
        for dx in (-0.027, 0, 0.027):
            d.legs.add(ellipsoid((s * 0.125 + s * dx, 0.026, 0.035 - abs(dx) * 0.3), (0.022, 0.024, 0.024)), 0.012)
        d.legs.add(round_cone((s * 0.093, 0.2, 0.1), (s * 0.105, 0.05, 0.14), 0.046, 0.038), 0.025)
        d.legs.add(ellipsoid((s * 0.105, 0.03, 0.158), (0.045, 0.031, 0.05)), 0.02)
        for dx in (-0.022, 0, 0.022):
            d.legs.add(ellipsoid((s * 0.105 + s * dx, 0.022, 0.196 - abs(dx) * 0.3), (0.017, 0.019, 0.019)), 0.01)
    d.k_legs = 0.03
    # ---- nostrils, eye sockets, mouth
    for s in (1, -1):
        d.holes.add(ellipsoid((s * 0.031, 0.427, 0.343), (0.011, 0.008, 0.011)))
    d.k_hole = 0.006; d.k_socket = 0.011
    eyes = []
    for s in (1, -1):
        c = np.array([s * 0.083, 0.458, 0.243]); f = nrm((s * 0.28, 0.03, 1))
        eyes.append((c, f, s))
        d.sockets.add(ellipsoid(c, (0.064 * 1.03, 0.068 * 1.04, 0.064 * 1.03), frame(f)))
    d.mouth = dict(y=0.362, z0=0.27, smile=2.2, tilt=-0.08, region=ellipsoid((0, 0.33, 0.275), (0.16, 0.085, 0.135)), gap=0.0032, k=0.004)
    d.jaw_extra.add(ellipsoid((0, 0.352, 0.275), (0.05, 0.012, 0.055)))
    d.blush_pts = [((s * 0.13, 0.392, 0.245), 0.05) for s in (1, -1)]
    d.belly_poly = list(zip(tail[::-1], traw[::-1])) + [((0, 0.2, -0.05), 0.16), ((0, 0.25, 0.06), 0.14), ((0, 0.3, 0.1), 0.1), ((0, 0.355, 0.13), 0.085)]
    d.belly_poly = d.belly_poly[:]
    d.plates = dict(depth=0.005, spacing=0.55, a_in=48, a_out=66)
    # ---- eyes
    for c, f, s in eyes:
        eye_bones(d, c, f, s)
    for c, f, s in eyes:
        d.eye(c, f, 0.064, iris=58, pupil=34, sc=(1, 1.07, 1), lid_open=24, side=s, iris_col="#2a1846", iris_col2="#7a5ac0",
              shine=((32, 24, 0.2), (-28, -20, 0.085)))
    # ---- horns: two cream nubs
    hs = []
    for s in (1, -1):
        hs.append(d.horn([(s * 0.062, 0.555, 0.12), (s * 0.07, 0.605, 0.1), (s * 0.082, 0.64, 0.072)], 0.03, power=0.55, n=12))
    d.extra += hs
    # ---- wings, ridge, tail tip, claws
    for s in (1, -1):
        d.wing(s, (0.05, 0.355, 0.0), (0.05, 0.33, -0.09), (0.13, 0.44, -0.02), (0.2, 0.49, -0.05),
               [(0.29, 0.52, -0.1), (0.285, 0.46, -0.165), (0.22, 0.405, -0.19)], 0.0085, scallop=0.26, billow=0.012,
               thumb=((0.2, 0.6, 0.5), 0.025))
    parts = d.build()
    for s in (1, -1):
        d.folded_wing(s, (0.05, 0.355, 0.0), (0.115, 0.36, -0.12), [(0.12, 0.25, -0.235), (0.16, 0.2, -0.16), (0.17, 0.2, -0.07)],
                      (0.15, 0.27, 0.04), 0.0085, claw=((0.1, 0.6, 0.6), 0.022))
    ridge_pts = [(0, 0.6, 0.06), (0, 0.55, 0.0), (0, 0.4, -0.03), (0, 0.38, -0.1), (0, 0.33, -0.165), (0, 0.24, -0.225), (0, 0.18, -0.29), (0, 0.15, -0.36), (0, 0.13, -0.43)]
    sizes = [(0.02, 0.024), (0.024, 0.028), (0.028, 0.032), (0.03, 0.035), (0.028, 0.032), (0.023, 0.027), (0.018, 0.022), (0.014, 0.017), (0.011, 0.014)]
    for sp in d.ridge(ridge_pts, sizes, lean=0.35, flat=0.8, shape="nub"):
        d.extra.append(d.weights_like_body(sp, d.body_V, d.body_W))
    tipc = np.array(tail[-1]); ax = nrm(np.array(tail[-1]) - np.array(tail[-2]))
    spade = union_prim([ellipsoid(tipc + ax * 0.03 + np.array([0.024, 0, 0]), (0.03, 0.03, 0.032)),
                        ellipsoid(tipc + ax * 0.03 - np.array([0.024, 0, 0]), (0.03, 0.03, 0.032)),
                        round_cone(tipc + ax * 0.02, tipc + ax * 0.085, 0.03, 0.003)], 0.012)
    d.extra.append(d.sdf_part("tailtip", squash(spade, tipc + ax * 0.04, (1, 0.38, 1)), 0.0042, "tail6", masks=(0, 1, 0, 0)))
    tips = []
    for s in (1, -1):
        for dx in (-0.027, 0, 0.027):
            tips.append(((s * 0.125 + s * dx, 0.024, 0.056 - abs(dx) * 0.3), (0, -0.25, 1), "foot" + ("L" if s > 0 else "R")))
        for dx in (-0.022, 0, 0.022):
            tips.append(((s * 0.105 + s * dx, 0.02, 0.212 - abs(dx) * 0.3), (0, -0.25, 1), "paw" + ("L" if s > 0 else "R")))
    d.extra += d.claws(tips, 0.0065, 0.016)
    d.rig.update(dict(kind="pip", length=0.92, nose=[0, 0.43, 0.372], nostrils=[[0.031, 0.427, 0.35], [-0.031, 0.427, 0.35]],
                      mouth=[0, 0.36, 0.36], throat=[0, 0.36, 0.2], back=[[0, 0.4, -0.03], [0, 0.36, -0.12]],
                      headTop=[0, 0.6, 0.12], ground=0.0))
    d.finish(parts)


# ================================================================================================ shared parts
def leg_geom(d, hind, front, sz, toes=3, toe_r=None):
    """haunches, shins, feet with toe pads; upper arms, forearms, paws with toes (both sides). Returns claw tips.
    sz: dict(haunch=(rx,ry,rz), shin=(r1,r2), foot=(rx,ry,rz), arm=(r1,r2), fore=(r1,r2), paw=(rx,ry,rz), toe=r)"""
    tips = []
    tr = toe_r or sz["toe"]
    for s, L in ((1, "L"), (-1, "R")):
        S = np.array([s, 1, 1.0])
        h = {k: np.asarray(v, float) * S for k, v in hind.items()}
        f = {k: np.asarray(v, float) * S for k, v in front.items()}
        hc = h["hip"] * 0.55 + h["knee"] * 0.45 + np.array([s * 0.01, 0.0, 0.0])
        d.legs.add(ellipsoid(hc, sz["haunch"]), 0.0)
        d.legs.add(round_cone(h["knee"], h["ankle"], *sz["shin"]), sz["k"])
        fc = (h["ankle"] + h["toe"]) / 2 + np.array([0, -h["ankle"][1] * 0.35, 0])
        d.legs.add(ellipsoid(fc, sz["foot"]), sz["k"] * 0.8)
        d.legs.add(round_cone(f["shoulder"], f["elbow"], *sz["arm"]), sz["k"])
        d.legs.add(round_cone(f["elbow"], f["wrist"], *sz["fore"]), sz["k"])
        pc = (f["wrist"] + f["toe"]) / 2 + np.array([0, -f["wrist"][1] * 0.3, 0])
        d.legs.add(ellipsoid(pc, sz["paw"]), sz["k"] * 0.8)
        for (base, w, bone) in ((fc, sz["foot"], "foot" + L), (pc, sz["paw"], "paw" + L)):
            for i, dx in enumerate(np.linspace(-0.6, 0.6, toes)):
                tp = np.array([base[0] + dx * w[0], tr * 1.05, base[2] + w[2] * (0.85 - abs(dx) * 0.35)])
                d.legs.add(ellipsoid(tp, (tr, tr * 1.05, tr * 1.1)), tr * 0.6)
                tips.append(((tp[0], tr * 0.9, tp[2] + tr * 0.9), (0, -0.25, 1), bone))
    return tips


def ridge_on(d, pts, sizes, **kw):
    for sp in d.ridge(pts, sizes, **kw):
        d.extra.append(d.weights_like_body(sp, d.body_V, d.body_W))


def spade_tip(d, tail, size, flat=0.38, pointy=1.0, masks=(0, 1, 0, 0), cell=None):
    tipc = np.array(tail[-1]); ax = nrm(np.array(tail[-1]) - np.array(tail[-2]))
    side = nrm(np.cross(ax, (0, 1, 0)))
    u = size
    spade = union_prim([ellipsoid(tipc + ax * u + side * u * 0.8, (u, u, u * 1.05)),
                        ellipsoid(tipc + ax * u - side * u * 0.8, (u, u, u * 1.05)),
                        round_cone(tipc + ax * u * 0.6, tipc + ax * u * 2.9 * pointy, u, u * 0.1)], u * 0.4)
    return d.sdf_part("tailtip", squash(spade, tipc + ax * u * 1.3, (1, flat, 1)), cell or d.cell * 0.6, "tail6", masks=masks)


def dragon_eyes(d, eyes, rad, iris, pupil, lid_open, iris_col, iris_col2, sc=(1, 1.07, 1)):
    for c, f, s in eyes:
        eye_bones(d, c, f, s)
        d.sockets.add(ellipsoid(c, (rad * 1.03, rad * sc[1] * 1.03, rad * 1.03), frame(f)))
    for c, f, s in eyes:
        d.eye(c, f, rad, iris=iris, pupil=pupil, sc=sc, lid_open=lid_open, side=s, iris_col=iris_col, iris_col2=iris_col2,
              shine=((32, 24, 0.2), (-28, -20, 0.085)))


# ================================================================================================ fire / Hugo
def fire(name="dragonFire", grand=False):
    """a friendly fire dragon (7.5 studs at scale 1); grand=True: Hugo's dragon, broader and more magnificent"""
    G = 1.0 if not grand else 1.15
    d = Dragon(name, 0.0105 if not grand else 0.0115)
    if grand:
        d.cols = dict(body="#b8282a", belly="#f0a040", accent="#ffcf6a", horn="#3a2420", wing="#e0603a", spike="#3a2420",
                      blush="#e86a50", mouth="#5a0c0c")
    else:
        d.cols = dict(body="#e0482a", belly="#ffb04a", accent="#ffd166", horn="#4a2a22", wing="#ff9040", spike="#ffb04a",
                      blush="#ff8a6a", mouth="#7a1a1a")
    tl = 1.0 if not grand else 1.18
    tail = [(0, 0.30, -0.27), (0, 0.27, -0.27 - 0.13 * tl), (0, 0.235, -0.27 - 0.26 * tl), (0, 0.215, -0.27 - 0.37 * tl),
            (0, 0.215, -0.27 - 0.47 * tl), (0, 0.235, -0.27 - 0.56 * tl), (0, 0.27, -0.27 - 0.63 * tl)]
    traw = [0.095 * G, 0.07 * G, 0.052 * G, 0.04 * G, 0.03 * G, 0.023 * G, 0.017 * G]
    nk = [(0, 0.43, 0.17), (0, 0.51, 0.215), (0, 0.59, 0.245)] if not grand else [(0, 0.45, 0.18), (0, 0.55, 0.225), (0, 0.64, 0.25)]
    hb = (0, 0.655, 0.27) if not grand else (0, 0.71, 0.275)
    hy = hb[1] - 0.655                                  # head height offset (grand: higher)
    spine_bones(d, (0, 0.30, -0.14), (0, 0.33, -0.02), (0, 0.36, 0.10), nk, hb, (0, 0.645 + hy, 0.48), (0, 0.615 + hy, 0.28),
                (0, 0.575 + hy, 0.44), tail, dict(hips=0.15 * G, spine=0.15 * G, chest=0.15 * G, neck=[0.09 * G, 0.075 * G, 0.07 * G],
                                                head=0.11, tail=traw[:6]))
    hind = dict(hip=(0.1, 0.29, -0.16), knee=(0.13, 0.17, -0.10), ankle=(0.13, 0.06, -0.18), toe=(0.13, 0.02, -0.08))
    front = dict(shoulder=(0.09, 0.33, 0.12), elbow=(0.11, 0.2, 0.15), wrist=(0.11, 0.06, 0.15), toe=(0.11, 0.02, 0.23))
    legs4(d, hind, front, dict(thigh=0.08 * G, shin=0.05 * G, foot=0.045, arm=0.055 * G, forearm=0.045 * G, paw=0.04))
    # ---- body: a deep chest, a round belly, strong hips
    d.core.add([ellipsoid((0, 0.30, -0.07), (0.15 * G, 0.145 * G, 0.21)), ellipsoid((0, 0.365, 0.09), (0.138 * G, 0.16 * G, 0.135 * G)),
                ellipsoid((0, 0.31, -0.18), (0.125 * G, 0.13, 0.13))], 0.06)
    d.core.add(chain([(0, 0.36, 0.11)] + nk + [hb], [0.105 * G, 0.085 * G, 0.072 * G, 0.064 * G, 0.062 * G]), 0.035)
    d.core.add(chain(tail, traw), 0.03)
    # ---- head: rounded cranium, a soft muzzle, cheeks; the eyes big and set forward
    d.headg.add(ellipsoid((0, 0.69 + hy, 0.30), (0.098, 0.09, 0.1)))
    d.headg.add(ellipsoid((0, 0.642 + hy, 0.40), (0.07, 0.056, 0.088)), 0.05)
    for s in (1, -1):
        d.headg.add(ellipsoid((s * 0.058, 0.64 + hy, 0.33), (0.05, 0.045, 0.055)), 0.04)
        if grand:   # a heavy brow and cheek frills
            d.headg.add(ellipsoid((s * 0.052, 0.733 + hy, 0.345), (0.05, 0.027, 0.055)), 0.028)
    d.k_head = 0.05
    leg_sz = dict(haunch=(0.075 * G, 0.11 * G, 0.115 * G), shin=(0.046 * G, 0.036 * G), foot=(0.05 * G, 0.032, 0.075 * G),
                  arm=(0.056 * G, 0.043 * G), fore=(0.042 * G, 0.034 * G), paw=(0.042 * G, 0.03, 0.05 * G), toe=0.017 * G, k=0.03)
    claw_tips = leg_geom(d, hind, front, leg_sz)
    d.k_legs = 0.035
    for s in (1, -1):
        d.holes.add(ellipsoid((s * 0.021, 0.668 + hy, 0.478), (0.008, 0.006, 0.009)))
    d.k_hole = 0.005; d.k_socket = 0.009
    rad = 0.041
    eyes = []
    for s in (1, -1):
        eyes.append((np.array([s * 0.058, 0.70 + hy, 0.372]), nrm((s * 0.42, 0.05, 1)), s))
    d.mouth = dict(y=0.62 + hy, z0=0.40, smile=3.2, tilt=-0.12, region=ellipsoid((0, 0.598 + hy, 0.405), (0.09, 0.05, 0.1)), gap=0.003, k=0.004)
    d.jaw_extra.add(ellipsoid((0, 0.61 + hy, 0.40), (0.03, 0.008, 0.04)))
    d.blush_pts = [((s * 0.075, 0.645 + hy, 0.385), 0.028) for s in (1, -1)]
    d.belly_poly = list(zip(tail[::-1], traw[::-1])) + [((0, 0.30, -0.07), 0.15), ((0, 0.34, 0.08), 0.14)] + \
        [(p, r) for p, r in zip(nk + [(0, 0.6 + hy, 0.3)], [0.085, 0.072, 0.064, 0.06])]
    d.plates = dict(depth=0.006, spacing=0.5, a_in=46, a_out=64)
    dragon_eyes(d, eyes, rad if not grand else 0.038, 55, 33, 26, "#2a1408" if not grand else "#3a1606", "#9a5a28")
    # ---- horns swept back (grand: big, ridged, a second small pair)
    hs = []
    for s in (1, -1):
        if grand:
            hs.append(d.horn([(s * 0.05, 0.77 + hy, 0.29), (s * 0.075, 0.83 + hy, 0.22), (s * 0.1, 0.86 + hy, 0.12), (s * 0.115, 0.85 + hy, 0.03)], 0.034, power=0.7, n=16))
            hs.append(d.horn([(s * 0.085, 0.70 + hy, 0.26), (s * 0.12, 0.72 + hy, 0.2), (s * 0.14, 0.72 + hy, 0.14)], 0.018, power=0.7, n=10))
        else:
            hs.append(d.horn([(s * 0.048, 0.765 + hy, 0.28), (s * 0.066, 0.815 + hy, 0.21), (s * 0.085, 0.83 + hy, 0.13)], 0.024, power=0.6, n=12))
    d.extra += hs
    # ---- wings
    W = 1.0 if not grand else 1.12
    for s in (1, -1):
        d.wing(s, (0.06, 0.49, 0.08), (0.06, 0.44, -0.08), (0.2 * W, 0.64, 0.03), (0.33 * W, 0.72, -0.04),
               [(0.6 * W, 0.74, -0.16), (0.56 * W, 0.57, -0.3), (0.38 * W, 0.46, -0.3)], 0.012, scallop=0.22, billow=0.02,
               thumb=((0.2, 0.6, 0.5), 0.035))
    parts = d.build()
    for s in (1, -1):
        d.folded_wing(s, (0.06, 0.49, 0.08), (0.13, 0.53, -0.08), [(0.15, 0.36, -0.31), (0.19, 0.28, -0.18), (0.2, 0.3, -0.02)],
                      (0.17, 0.42, 0.13), 0.012, claw=((0.1, 0.6, 0.6), 0.032))
    rp = [(0, 0.79 + hy, 0.24), (0, 0.71 + hy, 0.2), (0, 0.61, 0.2), (0, 0.53, 0.16), (0, 0.5, 0.07), (0, 0.48, -0.04), (0, 0.46, -0.16),
          (0, 0.42, -0.27), (0, 0.36, -0.4), (0, 0.31, -0.52), (0, 0.28, -0.63), (0, 0.27, -0.73), (0, 0.28, -0.81)]
    k = 1.0 if not grand else 1.35
    sz = [(0.016, 0.03), (0.018, 0.034), (0.021, 0.04), (0.024, 0.046), (0.027, 0.052), (0.028, 0.055), (0.028, 0.055),
          (0.026, 0.05), (0.022, 0.044), (0.019, 0.037), (0.016, 0.03), (0.013, 0.025), (0.011, 0.02)]
    ridge_on(d, [(x, y, z * (1 if z > -0.27 else 1)) for x, y, z in rp][: len(rp)], [(a * k, b * k) for a, b in sz], lean=0.5, flat=0.5)
    d.extra += d.claws(claw_tips, 0.008 * G, 0.022 * G)
    nose = [0, 0.66 + hy, 0.488]
    d.rig.update(dict(kind="hugo" if grand else "fire", length=round(0.49 + 0.27 + 0.63 * tl + 0.05, 3), nose=nose,
                      nostrils=[[0.021, 0.668 + hy, 0.48], [-0.021, 0.668 + hy, 0.48]], mouth=[0, 0.615 + hy, 0.47],
                      throat=[0, 0.6 + hy, 0.3], back=[[0, 0.5, -0.02], [0, 0.47, -0.14]], headTop=[0, 0.84 + hy, 0.26], ground=0.0))
    d.finish(parts)


def hugo():
    fire("dragonHugo", grand=True)


# ================================================================================================ wind
def wind():
    """the wind dragon (13 studs at scale 1): slim, long-necked, streamer fins, swept wings, sky blue and white,
    a saddle on its back for a rider"""
    d = Dragon("dragonWind", 0.0095)
    d.cols = dict(body="#6ab8f0", belly="#f4fbff", accent="#ffffff", horn="#f4fbff", wing="#c8ecff", spike="#ffffff",
                  blush="#ffb0c8", mouth="#5a2a4a")
    tail = [(0, 0.30, -0.26), (0, 0.285, -0.41), (0, 0.275, -0.56), (0, 0.275, -0.70), (0, 0.285, -0.83), (0, 0.305, -0.95), (0, 0.33, -1.05)]
    traw = [0.075, 0.055, 0.041, 0.031, 0.023, 0.017, 0.012]
    nk = [(0, 0.45, 0.19), (0, 0.57, 0.25), (0, 0.68, 0.29)]
    hb = (0, 0.77, 0.32)
    spine_bones(d, (0, 0.30, -0.13), (0, 0.32, -0.01), (0, 0.35, 0.10), nk, hb, (0, 0.77, 0.5), (0, 0.745, 0.34), (0, 0.712, 0.47),
                tail, dict(hips=0.11, spine=0.11, chest=0.11, neck=[0.075, 0.062, 0.055], head=0.09, tail=traw[:6]))
    hind = dict(hip=(0.08, 0.29, -0.15), knee=(0.1, 0.17, -0.09), ankle=(0.1, 0.06, -0.17), toe=(0.1, 0.02, -0.08))
    front = dict(shoulder=(0.075, 0.32, 0.12), elbow=(0.09, 0.2, 0.15), wrist=(0.09, 0.06, 0.14), toe=(0.09, 0.02, 0.21))
    legs4(d, hind, front, dict(thigh=0.065, shin=0.04, foot=0.035, arm=0.045, forearm=0.036, paw=0.032))
    d.core.add([ellipsoid((0, 0.30, -0.06), (0.112, 0.115, 0.2)), ellipsoid((0, 0.35, 0.09), (0.105, 0.125, 0.12)),
                ellipsoid((0, 0.30, -0.17), (0.1, 0.11, 0.12))], 0.05)
    d.core.add(chain([(0, 0.35, 0.1)] + nk + [hb], [0.085, 0.066, 0.056, 0.05, 0.05]), 0.03)
    d.core.add(chain(tail, traw), 0.025)
    d.headg.add(ellipsoid((0, 0.80, 0.35), (0.08, 0.075, 0.085)))
    d.headg.add(ellipsoid((0, 0.765, 0.43), (0.055, 0.045, 0.075)), 0.045)
    for s_ in (1, -1):
        d.headg.add(ellipsoid((s_ * 0.046, 0.765, 0.37), (0.04, 0.036, 0.045)), 0.035)
    d.k_head = 0.045
    leg_sz = dict(haunch=(0.06, 0.09, 0.095), shin=(0.036, 0.028), foot=(0.04, 0.026, 0.062), arm=(0.044, 0.034),
                  fore=(0.033, 0.027), paw=(0.034, 0.025, 0.042), toe=0.014, k=0.025)
    claw_tips = leg_geom(d, hind, front, leg_sz)
    d.k_legs = 0.03
    for s_ in (1, -1):
        d.holes.add(ellipsoid((s_ * 0.016, 0.783, 0.502), (0.006, 0.005, 0.007)))
    d.k_hole = 0.004; d.k_socket = 0.008
    eyes = [(np.array([s_ * 0.048, 0.81, 0.405]), nrm((s_ * 0.42, 0.05, 1)), s_) for s_ in (1, -1)]
    d.mouth = dict(y=0.746, z0=0.44, smile=3.6, tilt=-0.1, region=ellipsoid((0, 0.728, 0.445), (0.07, 0.042, 0.08)), gap=0.0026, k=0.0035)
    d.jaw_extra.add(ellipsoid((0, 0.737, 0.44), (0.025, 0.006, 0.032)))
    d.blush_pts = [((s_ * 0.06, 0.77, 0.41), 0.024) for s_ in (1, -1)]
    d.belly_poly = list(zip(tail[::-1], traw[::-1])) + [((0, 0.30, -0.06), 0.11), ((0, 0.34, 0.08), 0.1)] + \
        [(p_, r) for p_, r in zip(nk + [(0, 0.74, 0.34)], [0.066, 0.056, 0.05, 0.048])]
    d.plates = dict(depth=0.005, spacing=0.5, a_in=44, a_out=62)
    dragon_eyes(d, eyes, 0.034, 55, 33, 24, "#0c2a4a", "#4a8ac8")
    hs = []
    for s_ in (1, -1):
        hs.append(d.horn([(s_ * 0.038, 0.862, 0.33), (s_ * 0.048, 0.9, 0.27), (s_ * 0.056, 0.915, 0.2)], 0.015, power=0.6, n=10))
        # streamer fins: long ribbons from behind the head, trailing back over the neck
        hs.append(d.horn([(s_ * 0.05, 0.83, 0.3), (s_ * 0.075, 0.85, 0.22), (s_ * 0.095, 0.83, 0.12), (s_ * 0.11, 0.79, 0.03), (s_ * 0.12, 0.76, -0.04)],
                         0.022, name="fins", material="spike", flat=0.25, power=0.8, n=16, bone="head"))
    d.extra += hs
    for s_ in (1, -1):
        d.wing(s_, (0.05, 0.44, 0.08), (0.05, 0.41, -0.08), (0.2, 0.56, 0.0), (0.36, 0.62, -0.1),
               [(0.72, 0.6, -0.34), (0.56, 0.48, -0.42), (0.32, 0.41, -0.36)], 0.009, scallop=0.16, billow=0.015,
               thumb=((0.2, 0.6, 0.5), 0.025))
    parts = d.build()
    for s_ in (1, -1):
        d.folded_wing(s_, (0.05, 0.44, 0.08), (0.11, 0.46, -0.08), [(0.11, 0.34, -0.33), (0.14, 0.27, -0.2), (0.15, 0.29, -0.04)],
                      (0.13, 0.37, 0.11), 0.009, claw=((0.1, 0.6, 0.6), 0.022))
    # a dorsal fin: thin swept sails from the neck down the tail
    rp = [(0, 0.72, 0.27), (0, 0.6, 0.22), (0, 0.49, 0.15), (0, 0.37, -0.3), (0, 0.34, -0.42), (0, 0.32, -0.55), (0, 0.31, -0.68), (0, 0.31, -0.8)]
    sz = [(0.016, 0.03), (0.02, 0.036), (0.022, 0.04), (0.022, 0.04), (0.02, 0.036), (0.017, 0.03), (0.014, 0.025), (0.011, 0.02)]
    ridge_on(d, rp, sz, lean=0.75, flat=0.3)
    d.extra.append(spade_tip(d, tail, 0.02, flat=0.22, pointy=2.6))
    d.extra += d.claws(claw_tips, 0.006, 0.016)
    # the saddle: a leather seat with a pommel and cantle on a red blanket, stirrups at the sides
    leather = mat("saddle", srgb("#7a4a2a"), rough=0.6)
    # where the back really is under the seat (bisection on the body field: Newton projection from far outside the
    # body's bounding boxes sees a flat field and does not move, which left the saddle hovering)
    def edge_point(a, b):
        a, b = np.asarray(a, float), np.asarray(b, float)      # a inside, b outside
        for _ in range(40):
            m = (a + b) / 2
            if d.body_d(m[None])[0] < 0: a = m
            else: b = m
        return a
    seat_c = edge_point((0, 0.30, -0.09), (0, 0.7, -0.09)) + np.array([0, 0.004, 0])
    blanket = d.sdf_part("saddleBlanket", round_box(seat_c + np.array([0, -0.005, 0]), (0.1, 0.012, 0.11), 0.01), d.cell * 0.5,
                         material=mat("blanket", srgb("#d84a4a"), rough=0.8))
    seat = d.sdf_part("saddle", union_prim([round_box(seat_c + np.array([0, 0.016, 0]), (0.065, 0.014, 0.075), 0.012),
                                             ellipsoid(seat_c + np.array([0, 0.042, 0.07]), (0.03, 0.03, 0.018)),
                                             ellipsoid(seat_c + np.array([0, 0.034, -0.075]), (0.055, 0.024, 0.016))], 0.012),
                      d.cell * 0.5, material=leather)
    stir = []
    for s_ in (1, -1):
        # the stirrup strap hugs the flank: points on the body side at falling heights, 6 thou out
        side = [edge_point((0, y, -0.09), (s_ * 0.4, y, -0.09)) + np.array([s_ * 0.007, 0, 0]) for y in (seat_c[1] - 0.035, seat_c[1] - 0.09, seat_c[1] - 0.15)]
        P = curve([seat_c + np.array([s_ * 0.06, 0.0, 0.0])] + side, 10)
        V, F = loft(P, np.full(len(P), 0.005), ring=6); sp_ = Part("saddleStrap", leather); sp_.add(V, F, mesh_normals(V, F)); stir.append(sp_)
    for p_ in [blanket, seat] + stir:
        d.extra.append(d.weights_nearest(p_))
    nose = [0, 0.785, 0.51]
    d.rig.update(dict(kind="wind", length=1.62, nose=nose, nostrils=[[0.016, 0.783, 0.505], [-0.016, 0.783, 0.505]], mouth=[0, 0.745, 0.49],
                      throat=[0, 0.73, 0.35], back=[[0, 0.47, -0.02], [0, 0.45, -0.14]], seat=(seat_c + np.array([0, 0.03, 0])).tolist(),
                      headTop=[0, 0.92, 0.3], ground=0.0))
    d.finish(parts)


# ================================================================================================ stone
def stone():
    """the stone dragon (11 studs at scale 1): stocky and low, a back of mossy rock plates, short heavy legs, small
    wings, a club tail; sleepy heavy lids"""
    d = Dragon("dragonStone", 0.0115)
    d.cols = dict(body="#8a8d8c", belly="#c4bfae", accent="#6f9a3a", horn="#5a5650", wing="#7c8a6a", spike="#76787a",
                  blush="#b89a8a", mouth="#4a2a2a")
    tail = [(0, 0.27, -0.33), (0, 0.245, -0.45), (0, 0.215, -0.56), (0, 0.195, -0.66), (0, 0.185, -0.75), (0, 0.185, -0.83), (0, 0.19, -0.89)]
    traw = [0.12, 0.09, 0.07, 0.056, 0.046, 0.04, 0.036]
    nk = [(0, 0.36, 0.22), (0, 0.41, 0.27), (0, 0.45, 0.3)]
    hb = (0, 0.49, 0.32)
    spine_bones(d, (0, 0.28, -0.18), (0, 0.29, -0.03), (0, 0.31, 0.12), nk, hb, (0, 0.49, 0.53), (0, 0.468, 0.34), (0, 0.43, 0.5),
                tail, dict(hips=0.2, spine=0.2, chest=0.18, neck=[0.12, 0.11, 0.1], head=0.12, tail=traw[:6]))
    hind = dict(hip=(0.14, 0.25, -0.2), knee=(0.17, 0.14, -0.15), ankle=(0.17, 0.05, -0.2), toe=(0.17, 0.02, -0.11))
    front = dict(shoulder=(0.13, 0.28, 0.15), elbow=(0.16, 0.16, 0.17), wrist=(0.16, 0.05, 0.17), toe=(0.16, 0.02, 0.25))
    legs4(d, hind, front, dict(thigh=0.1, shin=0.07, foot=0.06, arm=0.08, forearm=0.065, paw=0.055))
    d.core.add([ellipsoid((0, 0.27, -0.06), (0.2, 0.15, 0.25)), ellipsoid((0, 0.31, 0.12), (0.17, 0.16, 0.15)),
                ellipsoid((0, 0.28, -0.2), (0.16, 0.14, 0.15))], 0.07)
    d.core.add(chain([(0, 0.31, 0.12)] + nk + [hb], [0.13, 0.11, 0.1, 0.095, 0.09]), 0.04)
    d.core.add(chain(tail, traw), 0.035)
    d.headg.add(ellipsoid((0, 0.52, 0.35), (0.11, 0.09, 0.1)))
    d.headg.add(ellipsoid((0, 0.48, 0.44), (0.09, 0.066, 0.09)), 0.05)
    for s_ in (1, -1):
        d.headg.add(ellipsoid((s_ * 0.08, 0.48, 0.37), (0.06, 0.05, 0.06)), 0.04)
        d.headg.add(ellipsoid((s_ * 0.058, 0.578, 0.4), (0.05, 0.024, 0.045)), 0.03)     # heavy brows
    d.k_head = 0.055
    leg_sz = dict(haunch=(0.1, 0.12, 0.13), shin=(0.068, 0.058), foot=(0.07, 0.04, 0.09), arm=(0.078, 0.064),
                  fore=(0.062, 0.056), paw=(0.062, 0.036, 0.066), toe=0.023, k=0.035)
    claw_tips = leg_geom(d, hind, front, leg_sz)
    d.k_legs = 0.04
    for s_ in (1, -1):
        d.holes.add(ellipsoid((s_ * 0.03, 0.502, 0.527), (0.009, 0.007, 0.009)))
    d.k_hole = 0.005; d.k_socket = 0.009
    eyes = [(np.array([s_ * 0.068, 0.53, 0.425]), nrm((s_ * 0.45, 0.05, 1)), s_) for s_ in (1, -1)]
    d.mouth = dict(y=0.466, z0=0.44, smile=2.4, tilt=-0.1, region=ellipsoid((0, 0.448, 0.45), (0.11, 0.05, 0.1)), gap=0.0035, k=0.0045)
    d.jaw_extra.add(ellipsoid((0, 0.458, 0.44), (0.04, 0.009, 0.045)))
    d.blush_pts = []
    d.belly_poly = list(zip(tail[::-1], traw[::-1])) + [((0, 0.27, -0.06), 0.15), ((0, 0.3, 0.1), 0.15)] + \
        [(p_, r) for p_, r in zip(nk + [(0, 0.45, 0.36)], [0.11, 0.1, 0.095, 0.09])]
    d.plates = dict(depth=0.007, spacing=0.45, a_in=44, a_out=62)

    def moss(V, N):
        n1 = np.sin(V[:, 0] * 31 + 1.3) * np.sin(V[:, 2] * 27 + 0.4) + 0.6 * np.sin(V[:, 0] * 53 + V[:, 2] * 47 + V[:, 1] * 29)
        return sstep(0.15, 0.55, n1) * sstep(0.35, 0.75, N[:, 1]) * sstep(0.3, 0.38, V[:, 1]) * sstep(0.26, 0.16, V[:, 2])
    d.accent_fn = moss
    dragon_eyes(d, eyes, 0.036, 52, 32, 40, "#1e2418", "#5a6a3a")
    hs = []
    for s_ in (1, -1):
        hs.append(d.horn([(s_ * 0.06, 0.6, 0.33), (s_ * 0.075, 0.635, 0.29), (s_ * 0.085, 0.65, 0.25)], 0.03, power=0.5, n=8))
    d.extra += hs
    for s_ in (1, -1):
        d.wing(s_, (0.08, 0.42, 0.06), (0.08, 0.4, -0.08), (0.18, 0.52, 0.02), (0.26, 0.57, -0.04),
               [(0.4, 0.56, -0.14), (0.37, 0.47, -0.2), (0.27, 0.41, -0.2)], 0.011, scallop=0.2, billow=0.01,
               thumb=((0.2, 0.6, 0.5), 0.025))
    parts = d.build()
    for s_ in (1, -1):
        d.folded_wing(s_, (0.08, 0.42, 0.06), (0.15, 0.43, -0.07), [(0.17, 0.33, -0.22), (0.2, 0.28, -0.12), (0.2, 0.29, -0.01)],
                      (0.18, 0.35, 0.1), 0.011, claw=((0.1, 0.6, 0.6), 0.02))
    # rock plates down the back: rounded slabs, a little tilted, sunk into the hide
    rng = np.random.default_rng(7)
    rocks = []
    spots = [((0, 0.5, 0.25), 0.05), ((0, 0.45, 0.16), 0.065), ((0, 0.44, 0.04), 0.08), ((0, 0.43, -0.08), 0.085), ((0, 0.42, -0.2), 0.08),
             ((0, 0.38, -0.32), 0.065), ((0, 0.33, -0.45), 0.05), ((0, 0.29, -0.57), 0.04), ((0, 0.26, -0.68), 0.032),
             ((0.11, 0.4, -0.02), 0.05), ((-0.11, 0.4, -0.03), 0.05), ((0.1, 0.39, -0.16), 0.045), ((-0.1, 0.39, -0.15), 0.045),
             ((0.09, 0.42, 0.1), 0.04), ((-0.09, 0.42, 0.1), 0.04)]
    for i, (p_, r) in enumerate(spots):
        base, n_ = d.surface_point(p_)
        up = nrm(n_ + np.array([0, 0.6, 0])); R = frame(nrm(np.cross(up, (1, 0, 0)) + rng.normal(0, 0.15, 3)), up)
        c = base + up * r * 0.12
        rock = round_box(c, (r * (0.9 + rng.random() * 0.3), r * 0.55, r * (0.85 + rng.random() * 0.3)), r * 0.42, R)
        rp_ = d.sdf_part("rocks", rock, d.cell * 0.85, material=mat("spike", srgb(d.cols["spike"]), rough=0.9))
        rocks.append(d.weights_like_body(rp_, d.body_V, d.body_W))
    d.extra += rocks
    # a club of rock on the tail
    tipc = np.array(tail[-1]); club = union_prim([ellipsoid(tipc + np.array([0, 0.01, -0.03]), (0.07, 0.06, 0.08)),
                                                 ellipsoid(tipc + np.array([0.04, 0.03, -0.06]), (0.04, 0.035, 0.045)),
                                                 ellipsoid(tipc + np.array([-0.04, 0.025, -0.05]), (0.04, 0.035, 0.04))], 0.02)
    d.extra.append(d.sdf_part("tailtip", club, d.cell * 0.6, "tail6", masks=(0, 0, 0, 0), material=mat("spike", srgb(d.cols["spike"]), rough=0.9)))
    d.extra += d.claws(claw_tips, 0.01, 0.022)
    nose = [0, 0.505, 0.535]
    d.rig.update(dict(kind="stone", length=1.42, nose=nose, nostrils=[[0.03, 0.502, 0.53], [-0.03, 0.502, 0.53]], mouth=[0, 0.465, 0.52],
                      throat=[0, 0.45, 0.35], back=[[0, 0.46, -0.04], [0, 0.44, -0.16]], headTop=[0, 0.62, 0.32], ground=0.0))
    d.finish(parts)


KINDS = dict(pip=pip, fire=fire, hugo=hugo, wind=wind, stone=stone)
if __name__ == "__main__":
    names = [a for a in sys.argv[1:] if a in KINDS] or list(KINDS)
    for n in names:
        reset()
        KINDS[n]()
