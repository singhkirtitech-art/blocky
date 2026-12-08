"""Writes story.json for 'The Candles Pick Your Magic'. Shots are listed in order with the word index they start on.
usage: .venv/bin/python -I projects/candles/make_story.py   (run from the studio folder)"""
import json, os, math

HERE = os.path.dirname(os.path.abspath(__file__))
W = json.load(open(os.path.join(HERE, "words.json"), encoding="utf-8"))["words"]
fr = lambda i: round(W[i]["t"] * 30)
shots = []
CUE = [0]
L = lambda w: fr(w) - fr(CUE[0])          # a word's frame inside the current shot

# ---------------------------------------------------------------- looks
EVE = {"sky": {"top": "#1f2c58", "horizon": "#b07a86", "gradientHeight": 0.5, "haze": "#9a7a90", "hazeHeight": 0.05, "cloudLight": "#c48a96", "cloudDark": "#2a2c50", "cloudCover": 0.4, "cloudScale": 1.2, "cloudSeed": 4},
       "fog": {"color": "#4a4466", "density": 0.004},
       "lights": {"hemi": {"sky": "#a8b0d8", "ground": "#3a2e36", "intensity": 1.45}, "key": {"color": "#ffd2b8", "intensity": 2.7, "from": [0.4, 0.55, 0.75], "shadow": True}}}
ROOM = {"lights": {"hemi": {"sky": "#b0a4c8", "ground": "#4a3a3a", "intensity": 1.5}, "key": {"color": "#d2dcff", "intensity": 2.0, "from": [-0.8, 0.55, 0.45], "shadow": True}}}
BELFRY_WIND = {"lights": {"hemi": {"sky": "#a8a2d8", "ground": "#3a3448", "intensity": 1.9}, "key": {"color": "#d8dcff", "intensity": 1.7, "from": [-0.4, 0.7, 0.6], "shadow": True}}}
STAIRS_L = {"lights": {"hemi": {"sky": "#9aa8d8", "ground": "#3a3a48", "intensity": 2.0}, "key": {"color": "#d8e0ff", "intensity": 1.6, "from": [-0.3, 0.9, 0.3], "shadow": True}}}
DARK = {"lights": {"hemi": {"sky": "#6a76a8", "ground": "#1c1a24", "intensity": 1.05}, "key": {"color": "#c8d2ff", "intensity": 2.3, "from": [-0.35, 0.6, 0.8], "shadow": True}}}

ALL_OUT = {"out": {"f0": -1000, "from": [0, 0], "speed": 1000}}
# hand-modelled townhouses and street dressing: clear points keep houses back from cameras that stand at the facade line
# (31 longest, 41 swallowed, 15 weird) and keep street furniture off the left pavement where the frozen door and the
# walk-out are (43 froze, 44 underneath, 77 still); a side street opens on the right at z -36.5 to -57, and the left row
# leaves a gap at z -7.3 to -16.7 that the frozen door's own wall fills
STREET_CLEAR = [[11.5, -11], [10.5, -11.2], [10, -10], [10, -18], [10, -26], [10, -33], [14, -40], [13.4, -43], [12.7, -47], [12, -51], [11.3, -54.3], [-8.4, -12], [-9.5, -14]]
def street(windows=None, tower="black", ignite=None):
    sp = {"flames": False, "bowls": None, "kerb": None, "houses": {"sides": ["left", "right"], "x": 10, "rightX": 10, "lit": 0.7, "z0": 30,
          "model": True, "clear": STREET_CLEAR, "gaps": [[1, -36.5, -57], [-1, -7.3, -16.7]]}, "dress": True, "hills": -260,
          "windows": windows if windows is not None else {}, "tower": {"x": 0, "z": -95, "flame": tower, **({"ignite": ignite} if ignite is not None else {})}}
    return sp
ROOM_SET = {"chairs": [], "table": None, "wall": "#6e6480", "wallDark": "#585070", "mortar": "#463e56", "tile": "#6e6480", "tileDark": "#585070", "stoneBand": None,
            "floor": "#8a6a4e", "floorDark": "#6a4e38", "ceiling": "#4a4458", "window": {"z": -5.5, "width": 5, "y0": 6.0, "y1": 9.8, "glow": 0.45, "sky": "#24305a"},
            # dressing (models/furniture.ts): floorboards, skirting, cornice, a real window, a rug; at the far left (x < -8, clear of
            # the back-wall shadows) a chest of drawers, a shelf of books and a picture (hung on the tile band's face, z -10.475)
            "floorPlanks": {"board": 0.8}, "skirting": {"color": "#4e4052", "height": 0.7}, "cornice": {"color": "#5a5270"},
            "windowFrame": {"color": "#d8d0e0", "curtain": "#4a3060"},
            "rug": {"x": 0.4, "z": -5.8, "width": 9, "depth": 6, "color": "#5a2a3a", "accent": "#b89a6a", "border": "#2a2840"},
            "dressing": [{"model": "dresser", "pos": [-11.4, 0, -9.95]}, {"model": "shelf", "pos": [-11.4, 5.3, -10.7]},
                         {"model": "picture", "params": {"picture": "moon"}, "pos": [-11.0, 7.7, -10.47]}]}
SCENES = {
    "eve":    dict(set="fireStreet", setParams=street(), look="NIGHT_MOON", lookOverrides=EVE, shadow={"focus": [0, 0, -8], "extent": 44}),
    "night":  dict(set="fireStreet", setParams=street(), look="NIGHT_MOON", shadow={"focus": [0, 0, -8], "extent": 44}),
    "night0": dict(set="fireStreet", setParams=street(tower="none"), look="NIGHT_MOON", shadow={"focus": [0, 0, -8], "extent": 44}),
    "dark":   dict(set="fireStreet", setParams=street(ALL_OUT, tower="none"), look="NIGHT_MOON", lookOverrides=DARK, shadow={"focus": [0, 0, -8], "extent": 44}),
    "room":   dict(set="kitchen", setParams=ROOM_SET, look="NIGHT_MOON", lookOverrides=ROOM, shadow={"focus": [0, 3, -4], "extent": 24}),
    "belfry": dict(set="belfry", setParams={"flame": "none"}, look="NIGHT_MOON", shadow={"focus": [0, 0, 0], "extent": 12}),
    "stairs": dict(set="towerStairs", setParams={}, look="NIGHT_MOON", lookOverrides=STAIRS_L, shadow={"focus": [0, 8, 0], "extent": 16}),
}

# ---------------------------------------------------------------- helpers
def A(ch, x, z, yaw=0, face="neutralTalk", faces=(), clips=(), **kw):
    a = {"character": ch, "pos": [x, z], **({} if yaw is None else {"yaw": yaw}), "faces": [{"f": 0, "v": face}] + [{"word": w, "v": v} for w, v in faces]}
    if clips: a["clips"] = [({"clip": c, "word": w} if isinstance(w, int) and w >= 0 else {"clip": c, "at": -w - 1000}) for c, w in clips]
    a.update(kw); return a
HELD = lambda clip: (clip, -990)          # pose already held when the shot starts
KID = 0.75                                 # little kids' scale
PAIR = {"neutralTalk": "eyesClosedTalk", "bigHappy": "laugh", "laugh": "bigHappy", "worried": "nervous", "nervous": "worried", "blank": "worried", "deadpan": "blank", "smug": "happyArcs",
        "dotSmile": "happyArcs", "happyArcs": "dotSmile", "angryFrown": "angryTalk", "angryTalk": "angryFrown", "hollowShock": "blank", "scream": "hollowShock", "grittedAngry": "angryTalk", "disgust": "deadpan"}
def C(flame="gold", **kw): return {"flame": flame, **kw}   # a candle in the right hand

def cam(target, frm, push=0.2, whip=None, out=None, shake=None, fov=47, rise=0, pan=None, to=None):
    t = list(target); p0 = list(frm)
    near = math.dist(p0, t) < 9.5
    p1 = list(to) if to else [p0[i] + (t[i] - p0[i]) * (min(push, 0.06) if near else push * 1.3) for i in range(3)]; p1[1] += rise
    if not to: p1[0] += 0.9 * (1 if p0[0] >= t[0] else -1) * (-1 if len(shots) % 2 else 1)
    keys = []
    if whip: keys += [{"f": -1, "pos": p0, "target": [t[0] + whip, t[1], t[2]]}, {"f": 4, "pos": p0, "target": t, "ease": "easeOutCubic"}]
    else: keys += [{"u": 0, "pos": p0, "target": t}]
    t1 = pan if pan else t
    if out: keys += [{"u": 0.9, "pos": p1, "target": t1, "ease": "linear"}, {"u": 1.07, "pos": p1, "target": [t1[0] + out, t1[1], t1[2]], "ease": "easeInQuart"}]
    else: keys += [{"u": 1, "pos": p1, "target": t1, "ease": "linear"}]
    c = {"fov": fov, "keys": keys}
    if shake: c["shake"] = shake
    return c
def med(x, z, side=3.0, dist=11.5, h=4.4, ty=3.9, **kw): return cam([x, ty, z], [x + side, h, z + dist], **kw)
def close(x, z, side=1.6, dist=8.0, h=4.8, ty=4.7, **kw): return cam([x, ty, z], [x + side, h, z + dist], **kw)
def wide(x, z, side=7, dist=30, h=8, ty=5, **kw): return cam([x, ty, z], [x + side, h, z + dist], **kw)
def keys(*ks, fov=47, shake=None):
    c = {"fov": fov, "keys": [dict(zip(("u", "pos", "target", "ease"), k)) if len(k) == 4 else dict(zip(("u", "pos", "target"), k)) for k in ks]}
    if shake: c["shake"] = shake
    return c
IMPACT = lambda f=0, a=0.5: [{"f0": f, "f1": f + 10, "ampDeg": [a, a], "mode": "alt", "decay": 0.75}]
RUMBLE = lambda f=0, n=50, a=0.5: [{"f0": f, "f1": f + n, "ampDeg": [0.04, a], "mode": "alt", "bursts": 2}]

def crowd(area, n, pal="town", facing=0, cheer=0.0, seed=1, **kw): return {"palette": pal, "count": n, "area": list(area), "facing": facing, "cheer": cheer, "seed": seed, **kw}
def TOWN(seed=1, mood="calm", walk=0.4, z0=-70, z1=-16, cheer=0.0):
    w = dict(mood=mood, walk=walk, walkDir=0, bothWays=True)
    return [crowd([-8, z0, 8, z1], 30, "town", 0, cheer, seed, **w), crowd([-8, z0 - 60, 8, z0 - 4], 22, "town", 0, cheer, seed + 3, **w)]
def SIDES(seed=1, mood="calm", z0=-60, z1=-2, facing=0):
    return [crowd([-9, z0, -3.5, z1], 16, "town", facing + 60, 0, seed, mood=mood), crowd([4.5, z0, 9, z1], 16, "town", facing - 60, 0, seed + 4, mood=mood)]
MOON = {"type": "moon", "pos": [-70, 95, -300], "size": 18}
def WIND(centre=(0, 4, -20), box=(26, 10, 60), d=(0, 0, 1), start=-1000, speed=1.2, **kw):
    return {"type": "darkwind", "box": list(box), "centre": list(centre), "dir": list(d), "start": start, "speed": speed, **kw}
def props(*items): return {"type": "props", "items": [dict(i) for i in items]}
def FLAME(pos, kind="gold", size=0.6, **kw): return {"type": "flame", "pos": list(pos), "kind": kind, "size": size, "light": kw.pop("light", 0 if kind == "black" else 2.5), **kw}
def STEAM(pos, n=10, size=2.5, color="#dff4ff", op=0.45, spread=3, rise=5): return {"type": "steam", "pos": list(pos), "count": n, "spread": spread, "rise": rise, "size": size, "color": color, "opacity": op}
def grow(f, dur=8, to=1.0): return [{"f": 0, "scale": 0.01}, {"f": max(0, f), "scale": 0.01}, {"f": max(1, f + dur), "scale": to}]

# stairs geometry (STAIRS_DEFAULTS): radius 7, well 2.8, rise 0.5, 18 degrees a step
def SP(i, off=0.0):
    a = math.radians(i * 18); r = 4.9 + off
    return [round(math.cos(a) * r, 3), round(-math.sin(a) * r, 3)], round(i * 0.5 + 0.5, 3)
def SCAM(i, up=4.6, back=2.2, look=4.3):
    """a camera across the stair well from step i, at head height, looking at whoever stands there"""
    (x, z), y = SP(i); r = math.hypot(x, z)
    return [round(-x / r * back, 3), round(y + up, 3), round(-z / r * back, 3)], [x, round(y + look, 3), z]
def SCAMS(i0, i1, n=4, up=(4.6, 4.6), look=(4.3, 4.3), back=2.2):
    """SCAM keys from step i0 to i1 in n even segments: the engine slerps the camera around its moving target, so a single
    long segment swings the camera out of the well into the steps; short segments keep it in the well (r <= 2.3)"""
    return [(k / n, *SCAM(i0 + (i1 - i0) * k / n, up=up[0] + (up[1] - up[0]) * k / n, look=look[0] + (look[1] - look[0]) * k / n, back=back), *(("linear",) if k else ()))
            for k in range(n + 1)]
def stairPath(i0, i1, f1, off=0.0, f0=0):
    n = max(1, abs(i1 - i0)); out = []
    for k in range(n + 1):
        i = i0 + (i1 - i0) * k / n; p, y = SP(i, off)
        out.append({"f": round(f0 + (f1 - f0) * k / n), "pos": p, "y": y})
    return out

# set dressing
def _off(dx, dz, deg):
    """where a model's anchor offset (dx, dz) goes when the model is turned by deg about y"""
    a = math.radians(deg); return dx * math.cos(a) + dz * math.sin(a), -dx * math.sin(a) + dz * math.cos(a)
TABLE = lambda x, z: [dict(shape="model", model="table", params={"runner": "#7a2a3a", "runnerAccent": "#e8dcc8"}, pos=[x, 0, z])]
def CAKE(x, y, z, rotY=15):
    """the birthday cake on the table's runner (0.016 thick); its candle's wick tip lands exactly on (x, y + 1.65, z)"""
    ox, oz = _off(0.006, 0.003, rotY)
    return [dict(shape="model", model="cake", params={"flameY": 1.634}, pos=[round(x - ox, 4), y + 0.016, round(z - oz, 4)], rotY=rotY),
            dict(shape="model", model="gift", params={"size": [0.8, 0.62, 0.8]}, pos=[x - 1.4, y + 0.016, z - 0.5], rotY=-20)]   # a present behind it
BED = [dict(shape="model", model="bed", params={}, pos=[8, 0, -6.9])]           # headboard against the back wall (z -10.7), foot at z -3.1
_so = _off(0.018, 0.01, -60)                                                     # the black candle's wick tip lands on STAND_FLAME's point
STAND = [dict(shape="model", model="nightstand", params={}, pos=[3.6, 0, -9.85]),
         dict(shape="model", model="candle", params={"wax": "#2a2430", "height": 0.925, "radius": 0.17}, pos=[round(3.6 - _so[0], 4), 2.4, round(-9.8 - _so[1], 4)], rotY=-60)]
STAND_FLAME = lambda: FLAME([3.6, 3.45, -9.8], "black", 0.75)
def WALL_SHADOWS(f0=0, f1=40):
    """dark shapes on the back wall (lamp, chair, a teddy on a shelf) that slide and stretch away from the black candle"""
    def sh(x0, x1, y, size, shape="box", grow=1.6):
        return dict(shape=shape, pos=[x0, y, -10.15], size=size, color="#040206", opacity=0.85, shadow=False,
                    keys=[{"f": f0, "pos": [x0, y, -10.15], "scale": [1, 1, 1]}, {"f": f1, "pos": [x1, y, -10.15], "scale": [grow, 1, 1]}])
    return [sh(1.4, -2.2, 5.2, [1.6, 4.4, 0.04]), sh(0.6, -3.4, 7.8, [2.6, 1.2, 0.04]), sh(5.8, 9.6, 5.0, [1.4, 5.2, 0.04]), sh(6.6, 11.0, 8.6, [1.2, 1.4, 0.04]),
            sh(-4.0, -7.5, 4.0, [2.2, 3.0, 0.04], grow=1.4), sh(11.5, 13.6, 4.2, [1.6, 2.4, 0.04], grow=1.3)]
# the street door (models/doors.ts): wall face at x = -9.9, door centred on z = -12, 2.6 wide x 4.6 high, the wall section 9 x 9
DOOR = [dict(shape="model", model="streetDoor", pos=[-9.9, 0, -12], rotY=90)]
def ICE(f): return [dict(shape="model", model="doorIce", pos=[-9.9, 0, -12], rotY=90, keys=grow(f, 10)),
                    dict(shape="model", model="frostPatch", params={"radius": 1.6}, pos=[-8.0, 0, -12], rotY=90, scale=[1.3, 1, 1], seed=7, keys=grow(f + 4, 8))]
def VINES(f, eat=None):
    """a wall of 11 vines (models/nature.ts); eat: each turns near-black from its own colours, then sinks to the ground"""
    it = []
    for k in range(11):
        x = -8 + k * 1.6; h = 5.5 + (k * 37 % 5) * 0.5
        ks = grow(f + k, 9)
        if eat is not None: ks = [{"f": 0, "scale": 1}, {"f": eat + k * 2, "scale": 1}, {"f": eat + k * 2 + 6, "scale": 1, "color": "#0a0810"}, {"f": eat + k * 2 + 16, "scale": [1, 0.02, 1], "color": "#0a0810"}]
        it.append(dict(shape="model", model="vine", params={"height": h}, seed=11 + k * 7, pos=[x, 0, -16 + (k % 2) * 0.6], rotY=(k * 53) % 50 - 25, keys=ks))
    return it
def PLANTS(f):
    """flowers bursting out of the cobbles (models/nature.ts): the stem grows, then the head opens on top of it"""
    it = []
    for k, (x, z, h, kind, col) in enumerate([(-1.9, -5.4, 2.4, "tulip", "#e8384a"), (2.1, -6.4, 3.3, "sunflower", None), (-0.9, -4.4, 1.9, "daisy", None),
                                              (1.4, -4.2, 2.1, "tulip", "#f4a6c4"), (-2.7, -7.8, 3.5, "sunflower", None), (0.8, -1.6, 1.8, "daisy", None)]):
        p = {"kind": kind, "height": h, **({"petals": col} if col else {})}
        it += [dict(shape="model", model="flowerPlant", params=dict(p, part="stem"), seed=20 + k, pos=[x, 0, z], rotY=-10, keys=grow(f + k * 2, 8)),
               dict(shape="model", model="flowerPlant", params=dict(p, part="head"), seed=20 + k, pos=[x, h, z], rotY=-10, keys=grow(f + k * 2 + 5, 6))]
    return it
LETTUCE = [dict(shape="model", model="lettuce", params={"size": r, "color": c}, seed=30 + i, pos=[x, 0, z], rotY=(i * 67) % 360) for i, (x, z, r, c) in enumerate(
           [(-4.3, -5.4, 1.3, "#6ac04a"), (0.4, -6.8, 1.6, "#58b040"), (4.8, -6.0, 1.2, "#7ad05a"), (2.6, -9.4, 1.7, "#5ab848"), (-1.9, -9.0, 1.4, "#6ac04a"), (-0.9, -2.9, 0.9, "#8ae06a")])]
# the toast (models/food.ts): a pale slice on a plate, and a toasted copy over it that fades in as the gold magic browns it
def TOAST(f0, f1):   # tilted a little toward the camera so the cut face shows
    t = dict(rotY=-15, rotX=14, rotZ=-8)
    return [dict(shape="model", model="toast", params={"plate": True}, pos=[-1.5, 4.12, -4.4], **t),
            dict(shape="model", model="toast", params={"toasted": 1, "plate": True}, pos=[-1.5, 4.12, -4.4], **t, scale=1.004, keys=[{"f": 0, "opacity": 0}, {"f": f0, "opacity": 0}, {"f": f1, "opacity": 1}])]
JUICE = [dict(shape="model", model="juiceGlass", params={"saucer": True}, pos=[-1.5, 4.2, -4.3], rotY=20)]
# frost spreading over the cobbles from Wren's feet (models/doors.ts)
def FROST(f): return [dict(shape="model", model="frostPatch", params={"radius": rad}, seed=40 + k, pos=[x, 0, z], rotY=ry, keys=grow(f + k * 2, 6))
                      for k, (x, z, rad, ry) in enumerate([(0.3, -6.1, 1.1, 10), (1.8, -6.8, 1.0, 40), (-1.5, -6.6, 1.0, 70), (0.6, -7.9, 1.0, 25), (2.9, -7.6, 0.9, 55), (-0.9, -8.7, 1.1, 5), (2.1, -9.1, 1.0, 80), (-2.7, -7.8, 0.9, 30)])]
GRANDMA_LANTERN = dict(shape="model", model="candleLantern", pos=[-0.4, 0, -8.4], rotY=20)   # her lantern, set down on the floor while she is sick

def S(id, cue, scene, actors, camera, vfx=(), crowds=(), sound=None, sfx=(), moon=True, **over):
    CUE[0] = cue
    vfx = list(vfx)
    if moon and SCENES[scene]["set"] == "fireStreet": vfx.append(MOON)
    for i, a in enumerate(actors):
        if a.get("talk") is False: del a["talk"]
        elif "talk" not in a and a["character"] == "kxyloc": a["talk"] = True    # the narrator mouths his own words
    s = {"id": f"{len(shots) + 1:02d}_{id}", "cue": cue, **json.loads(json.dumps(SCENES[scene])), "actors": actors, "camera": camera}
    if vfx: s["vfx"] = vfx
    if crowds: s["crowds"] = list(crowds)
    if sound: s["sound"] = sound
    if sfx: s["sfx"] = list(sfx)
    for k, v in over.items():
        if isinstance(v, dict) and isinstance(s.get(k), dict): s[k] = {**s[k], **v}
        else: s[k] = v
    shots.append(s)
def at(cue): CUE[0] = cue; return cue
SFX = lambda t, w=None, at_=None, **kw: {"type": t, **({"word": w} if w is not None else {"at": at_ or 0}), **kw}

# ================================================================ A. the premise (0-21)
S("world", at(0), "eve", [], cam([0, 12, -70], [16, 30, 34], push=0.18, whip=-14), crowds=TOWN(1, walk=0.5, z0=-80, z1=-8), sfx=[SFX("whoosh_air", at_=0)])
S("turnten", at(3), "room", [A("otto", -1.5, -4, 15, "bigHappy", clips=[("handUpQuick", 5)])],
  cam([0, 3.9, -3.5], [2.2, 4.6, 9.5], push=0.22), vfx=[props(*TABLE(1.6, -2.2), *CAKE(1.6, 2.75, -2.2))], sfx=[SFX("pop_soft_in", 6)])
S("lights", at(7), "room", [A("otto", -1.5, -4, 15, "blank", faces=[(9, "hollowShock"), (12, "bigHappy")])],
  cam([1.6, 4.1, -2.2], [3.6, 4.6, 3.2], push=0.12), vfx=[props(*TABLE(1.6, -2.2), *CAKE(1.6, 2.75, -2.2)), FLAME([1.6, 4.4, -2.2], "gold", 0.55, startOn=False, on=L(9))],
  sfx=[SFX("bell_pop", 9)])
KIDS4 = [("bram", "gold"), ("wren", "blue"), ("ivy", "green"), ("otto", "blue")]
S("colour", at(13), "eve", [A(c, (i - 1.5) * 4.0, -6, (1.5 - i) * 6, "happyArcs", faces=[(21, "bigHappy")], clips=[HELD("holdCandle")], candle=C(fl)) for i, (c, fl) in enumerate(KIDS4)],
  cam([0, 4.0, -6], [1.5, 4.6, 15.5], push=0.2), crowds=TOWN(2, z0=-80, z1=-20), sfx=[SFX("pop_c", 18)])

# ================================================================ B. how it works (22-55)
S("sunlight", at(22), "eve", [A("bram", 0, -6, 15, "smug", faces=[(27, "bigHappy")], clips=[("castUpBoth", 26)])],
  med(0, -6, side=-3, push=0.22, whip=8), vfx=[{"type": "jet", "from": [0, 6.2, -6], "dir": [0, 1, 0], "length": 12, "start": L(26) + 3, "core": "#fffbe6", "mid": "#ffd75a", "tip": "#ffb020", "lightColor": "#ffd25a"}],
  crowds=TOWN(3, z0=-80, z1=-20), sfx=[SFX("whoosh_short", at_=0), SFX("riser_burst", 27, lead=2.0, gain=-3)])
S("toast", at(28), "eve", [A("bram", 0, -6, 0, "dotSmile", faces=[(33, "smug")], clips=[HELD("presentPlate")])],
  cam([-1.0, 4.4, -5], [2.6, 4.9, 1.8], push=0.08),
  vfx=[props(*TOAST(L(31), L(34) + 4)),
       STEAM([-1.5, 4.6, -4.4], 5, 0.5, "#f4ece0", 0.3, 0.3, 1.4)], sfx=[SFX("hiss", 31, gain=-8)])
S("frost", at(35), "eve", [A("wren", 0, -6, 30, "grittedAngry", faces=[(38, "bigHappy")], clips=[("castForward", 36)])],
  med(0, -6, side=4, push=0.22),
  vfx=[STEAM([1.8, 0.8, -4.4], 8, 1.4, "#dff4ff", 0.32, 2.5, 1.2), props(*FROST(L(37)))],
  crowds=TOWN(4, z0=-80, z1=-20), sfx=[SFX("whoosh_quick", 36), SFX("hiss", 37, gain=-6)])
S("juice", at(39), "eve", [A("otto", 0, -6, 0, "dotSmile", faces=[(43, "smug")], clips=[HELD("presentPlate")])],
  cam([-1.0, 4.5, -5], [2.4, 4.9, 1.8], push=0.08),
  vfx=[props(*JUICE), STEAM([-1.5, 5.3, -4.3], 6, 0.9, "#e6f6ff", 0.45, 0.5, 1.5)], sfx=[SFX("pop_soft", 42)])
S("grow", at(45), "eve", [A("ivy", 0, -6.5, 10, "happyArcs", faces=[(49, "bigHappy")], clips=[("castUpBoth", 47)])],
  med(0, -5, side=-3, push=0.22, h=4.0, ty=3.4), vfx=[props(*PLANTS(L(48)))], crowds=TOWN(5, z0=-80, z1=-20), sfx=[SFX("pop_b", 48), SFX("pop_c", 49)])
S("salad", at(50), "eve", [A("moss", -2.4, -4, 25, "happyArcs"), A("town3", 2.6, -4.5, -25, "deadpan", faces=[(55, "blank")])],
  cam([0, 3.6, -4], [1.2, 4.2, 9.5], push=0.22), vfx=[props(*LETTUCE)], crowds=TOWN(6, z0=-80, z1=-20), sfx=[SFX("pop_soft_in", 53)])

# ================================================================ C. the rule (56-74)
S("rule", at(56), "night", [A("grandma", 0, -6, 0, "neutralTalk", faces=[(60, "eyesClosedTalk")], clips=[HELD("holdCandle")], candle=C("black", lantern=True), talk=False),
                           A("wren", -4.2, -3.5, 50, "blank", clips=[HELD("holdCandle")], candle=C("blue")), A("ivy", 4.2, -3.2, -50, "blank", clips=[HELD("holdCandle")], candle=C("green"))],
  cam([0, 4.4, -6], [1.0, 4.9, 6.5], push=0.15), sfx=[SFX("transition", at_=0)])
S("never", at(61), "night", [A("wren", 0, -6, 10, "worried", faces=[(65, "nervous")], clips=[("cupCandle", -995)], candle=C("blue"))],
  close(0, -6, side=-1.2, dist=7.5, ty=4.4, h=4.6), sfx=[SFX("pop_soft", 64)])
S("goesout", at(67), "night", [A("town6", 0, -6, 10, "worried", faces=[(70, "hollowShock")], clips=[HELD("holdCandle")], candle=C("gold", out=L(70)))],
  close(0, -6, side=1.4, dist=7.8, ty=4.4), sfx=[SFX("whoosh_quick", 70, gain=-4)])
S("nomagic", at(71), "night", [A("town6", 0, -6, 20, "grittedAngry", faces=[(73, "deadpan")], clips=[("castForward", 71)])],
  med(0, -6, side=3.5, push=0.22), vfx=[STEAM([-0.2, 3.9, -3.6], 4, 0.8, "#8a8a92", 0.5, 0.4, 1.5)], sfx=[SFX("click", 72)])

# ================================================================ D. the weird part (75-94)
S("weird", at(75), "night", [], cam([0, 30, -95], [14, 6, -40], push=0.2, whip=12), crowds=TOWN(7, z0=-85, z1=-45), sfx=[SFX("whoosh_air", at_=0)])
S("climbs", at(80), "stairs", [A("grandma", 0, 0, None, "neutralTalk", faces=[(87, "eyesClosedTalk")], clips=[("walk", -1000), HELD("holdCandle")], candle=C("black", lantern=True), talk=False,
                                  path=[{"u": u, "pos": p, "y": y} for u, (p, y) in [(k / 5, SP(3 + k)) for k in range(6)]])],
  keys(*SCAMS(3.6, 7.4, 4), fov=50), sfx=[SFX("transition", at_=0)])
S("nobody", at(90), "night", [A("town1", -2.6, -10, 175, "worried", clips=[("lookUp", -995)], talk=False), A("tilly", 0.2, -11, 185, "blank", clips=[("lookUp", -995)], scale=KID, talk=False),
                              A("town2", 3.0, -10.5, 190, "worried", faces=[(93, "blank")], clips=[("lookUp", -995)], talk=False)],
  cam([0, 14, -95], [1.0, 6.6, -1.5], push=0.12), crowds=TOWN(8, z0=-85, z1=-30))

# ================================================================ E. the narrator (95-122)
S("andme", at(95), "night", [A("kxyloc", 0, -6, 10, "deadpan", clips=[HELD("holdCandle")], candle=C("black"))], med(0, -6, push=0.25, whip=-9), crowds=TOWN(9), sfx=[SFX("whoosh_short", at_=0)])
S("burnsblack", at(97), "night", [A("kxyloc", 0, -6, 20, "blank", clips=[HELD("holdCandle")], candle=C("black", size=1.3))],
  cam([-1.6, 5.0, -4.6], [1.0, 5.2, 0.8], push=0.08), crowds=TOWN(9), sfx=[SFX("pop_b", 100)])
S("warm", at(101), "room", [A("kxyloc", 0, -4, 15, "neutralTalk", faces=[(106, "happyArcs")], clips=[("cupCandle", -995)], candle=C("black"))],
  close(0, -4, side=-1.5, dist=7.6), vfx=[props(*BED, *STAND)])
S("shadows", at(107), "room", [A("kxyloc", -1.6, -5.0, 20, "blank", faces=[(113, "hollowShock")], look=[0.15, 0.05], talk=False)],
  cam([2.0, 5.0, -10], [-4.2, 5.6, 6.5], push=0.12), vfx=[props(*BED, *STAND, *WALL_SHADOWS(L(112) - 2, L(115) + 8)), STAND_FLAME()], sfx=[SFX("whoosh_quick", 112)])
S("horns", at(116), "room", [A("kxyloc", 0, -4, 10, "worried", faces=[(122, "hollowShock")], clips=[("lookUp", 121)])],
  close(0, -4, side=1.3, dist=7.6, shake=IMPACT(L(122))), vfx=[props(*BED, *STAND), STAND_FLAME()], sfx=[SFX("bell_pop", 122)])

# ================================================================ F. the villain (123-156)
S("villain", at(123), "night", [A("kxyloc", 1, -20, None, "deadpan", clips=[("walk", -1000), HELD("holdCandle")], candle=C("black"), to=[1, -12])],
  keys((0, [3.2, 4.6, -10], [1, 4.0, -20]), (1, [3.2, 4.6, -2.5], [1, 4.0, -12], "linear")), crowds=SIDES(11, mood="worried", z0=-50, z1=-4), sfx=[SFX("transition", at_=0)])
S("mums", at(128), "night", [A("mumrose", -1, -12, None, "worried", clips=[("walk", -1000)], to=[-7.5, -15.5], talk=False, look=[0.08, 0]),
                            A("tilly", 0.4, -11.2, None, "nervous", clips=[("walk", -1000)], to=[-6.0, -14.5], scale=KID, talk=False),
                            A("kxyloc", 4.0, -3, 200, "deadpan", clips=[("walk", -1000), HELD("holdCandle")], candle=C("black"), to=[3.4, -6.5])],
  cam([-2.5, 3.6, -12], [-1.0, 4.8, 3.5], push=0.15), crowds=TOWN(12, z0=-80, z1=-24), sfx=[SFX("whoosh_quick", 130)])
S("walkby", at(135), "night", [A("kxyloc", 0, -6, None, "blank", faces=[(138, "deadpan")], clips=[("walk", -1000), HELD("holdCandle")], candle=C("black"), to=[0, -1.5], look=[-0.12, 0])],
  keys((0, [1.6, 4.8, 1.8], [0, 4.6, -6]), (1, [1.6, 4.8, 6.3], [0, 4.6, -1.5], "linear")), crowds=SIDES(12, mood="worried", z0=-40, z1=-8))
S("bram", at(139), "night", [A("bram", 0, -6, 0, "smug", faces=[(147, "bigHappy")], clips=[HELD("holdCandle"), ("raiseCandle", 142)], candle=C("gold", size=1.4, light=4))],
  cam([0, 4.6, -6], [-2.0, 3.0, 4.5], push=0.22, whip=9), crowds=[crowd([-8, -26, 8, -12], 26, "town", 0, 0.7, 13)], sfx=[SFX("whoosh_short", at_=0), SFX("crowd_cheer", 142, dur="shot", gain=-6)])
S("smudge", at(148), "night", [A("bram", 0, -8, 0, "laugh", faces=[(151, "smug")], clips=[("pointUp", -995)], talk=False),
                              A("kxyloc", 2.6, -2.5, 200, "deadpan", clips=[HELD("holdCandle")], candle=C("black"), talk=False)],
  cam([0.2, 4.4, -8], [-1.2, 5.0, 2.0], push=0.15), crowds=TOWN(14, z0=-70, z1=-22), sfx=[SFX("pop_c", 151)])
S("everyone", at(152), "night", [A("kxyloc", 2.8, -2.0, 190, "deadpan", faces=[(156, "blank")], clips=[HELD("holdCandle")], candle=C("black")),
                                A("wren", -2.5, -9, 20, "laugh", talk=False), A("ivy", 0.8, -10.5, 10, "laugh", talk=False), A("town7", -5.0, -11, 25, "laugh", talk=False)],
  cam([-1.0, 4.2, -9], [-3.8, 4.8, 3.0], push=0.2), crowds=[crowd([-9, -22, 7, -13], 22, "town", 10, 0, 15, mood="laugh")], sfx=[SFX("pop_b", 156)])

# ================================================================ G. grandma (157-166)
S("grandma", at(157), "room", [A("grandma", -2.2, -5, 30, "happyArcs", clips=[HELD("holdCandle")], candle=C("black", lantern=True), talk=False), A("kxyloc", 2.6, -4.5, -35, "dotSmile", talk=False)],
  cam([0, 4.3, -5], [0.8, 4.8, 6.5], push=0.2), vfx=[props(*BED, *STAND)], sfx=[SFX("transition", at_=0)])
S("knows", at(162), "room", [A("grandma", 0, -5, 0, "eyesClosedTalk", faces=[(164, "neutralTalk")], talk=True, look=[0, 0])],
  close(0, -5, side=0.6, dist=7.2, push=0.1), vfx=[props(*BED, *STAND)], lookOverrides={"lights": {"hemi": {"sky": "#8a7aa8", "ground": "#2a2030", "intensity": 1.0}, "key": {"color": "#c8d0ff", "intensity": 2.2, "from": [-0.8, 0.4, 0.5], "shadow": True}}},
  sfx=[SFX("riser", 166, lead=1.84, gain=-4)])

# ================================================================ H. the longest night (167-188)
S("longest", at(167), "night0", [], cam([0, 16, -95], [10, 6, -10], push=0.25), crowds=TOWN(16, mood="worried", walk=0.2, z0=-80, z1=-20),
  lookOverrides=DARK, sfx=[SFX("riser_fear", 167, gain=-6)])
S("sick", at(172), "room", [A("grandma", -2.4, -6, 30, "worried", faces=[(177, "eyesClosedTalk")], talk=False), A("kxyloc", 2.4, -4.6, -40, "worried", faces=[(175, "nervous")], talk=False)],
  cam([0, 4.0, -5.5], [1.0, 4.6, 6], push=0.2), vfx=[props(*BED, *STAND, GRANDMA_LANTERN)],
  lookOverrides=DARK)
S("sixty", at(178), "night0", [], cam([0, 37, -93], [4, 22, -62], push=0.2), sfx=[SFX("clock_tick", 178, gain=-4)])
S("dark", at(185), "night0", [A("town4", -2.6, -10, 175, "worried", clips=[("lookUp", -995)], talk=False), A("mumhazel", 0.4, -10.8, 185, "worried", clips=[("lookUp", -995)], talk=False),
                              A("town9", 3.2, -10.2, 190, "hollowShock", clips=[("lookUp", -995)], talk=False)],
  cam([0, 14, -95], [-1.0, 6.6, -1.5], push=0.12), crowds=TOWN(17, mood="worried", walk=0.1, z0=-85, z1=-30))

# ================================================================ I. the wind (189-254)
S("midnight", at(189), "night0", [], cam([-25, 50, -200], [6, 16, -40], push=0.12), lookOverrides=DARK, sfx=[SFX("transition", at_=0)])
S("hills", at(191), "night0", [], cam([0, 10, -230], [4, 14, -112], push=0.18), vfx=[WIND((0, 8, -190), (140, 20, 150), (0, -0.12, 1), start=-20, speed=1.4, count=340, size=15, opacity=0.95)],
  lookOverrides=DARK, sfx=[SFX("wind_dark", 191, dur="shot", gain=-2)])
OUTS = [L(204) - 6, L(204), L(204) + 7]
S("goingout", at(199), "night0", [A(c, (i - 1) * 4.4, -6, (1 - i) * 8, "worried", faces=[(203, "hollowShock")], clips=[HELD("holdCandle")], candle=C(fl, out=OUTS[i]), talk=False)
                                  for i, (c, fl) in enumerate([("wren", "blue"), ("town6", "gold"), ("ivy", "green")])],
  cam([0, 4.1, -6], [1.2, 4.6, 7.5], push=0.15), vfx=[WIND((0, 4, -14), (24, 9, 30), start=L(202) - 14, speed=1.3)], sfx=[SFX("wind_dark", at_=0, dur="shot", gain=-6)])
S("onewindow", at(205), "night0", [], cam([-10, 6.5, -34], [3.5, 4.8, -4], push=0.18),
  setParams=street({"out": {"f0": L(206) - 2, "from": [-10, -18], "speed": 0.5}}, tower="none"), vfx=[WIND((-4, 2, -34), (10, 4, 14), start=-20, speed=1.0, opacity=0.5)])
S("street", at(210), "night0", [], cam([0, 6, -60], [4, 6.5, 14], push=0.15),
  setParams=street({"out": {"f0": 0, "from": [0, -140], "speed": 4}}, tower="none"), vfx=[WIND((0, 5, -40), (24, 12, 110), start=-30, speed=1.6)], crowds=TOWN(18, mood="worried", walk=0.6, z0=-60, z1=-8),
  sfx=[SFX("crowd_panic", at_=0, dur="shot", gain=-9)])
S("bramthrew", at(214), "dark", [A("bram", 0, -4, 180, "grittedAngry", clips=[HELD("holdCandle"), ("castForward", 215)], candle=C("gold"), talk=False)],
  cam([-1, 4.2, -12], [6.5, 4.8, 3.5], push=0.15), vfx=[{"type": "jet", "from": [-1.5, 4.0, -6.2], "dir": [0, 0, -1], "length": 16, "start": L(215) + 6, "core": "#fffbe6", "mid": "#ffd75a", "tip": "#ffb020", "lightColor": "#ffd25a"},
                                                         WIND((0, 4, -24), (26, 10, 30), start=-40, speed=1.2)], sfx=[SFX("whoosh_air", 216)])
S("swallowed", at(219), "dark", [A("bram", 0, -4, 180, "grittedAngry", faces=[(221, "hollowShock")], clips=[HELD("holdCandle"), ("castForward", -1000)], candle=C("gold"), talk=False)],
  cam([-0.5, 4.2, -12], [11.5, 5.2, -11], push=0.12, fov=52), vfx=[{"type": "jet", "from": [-1.5, 4.0, -6.2], "dir": [0, 0, -1], "length": 16, "start": -40, "swallow": L(221) - 4, "core": "#fffbe6", "mid": "#ffd75a", "tip": "#ffb020", "lightColor": "#ffd25a"},
                                                          WIND((0, 4, -24), (16, 10, 14), (0, 0, 1), start=-40, speed=1.3, count=150, opacity=0.9)], sfx=[SFX("whoosh_quick", 221)])
S("bramout", at(223), "dark", [A("bram", 0, -6, 15, "hollowShock", faces=[(227, "blank")], clips=[HELD("holdCandle")], candle=C("gold", out=L(226)), talk=False)],
  close(0, -6, side=-1.4, dist=7.6), vfx=[WIND((0, 4, -10), (20, 9, 24), start=-40, speed=1.3, opacity=0.6)])
S("froze", at(228), "dark", [A("wren", -5.6, -7.2, -108, "grittedAngry", clips=[("castForward", 229)], talk=False), A("otto", -3.8, -8.6, -100, "grittedAngry", clips=[("castForward", 230)], talk=False)],
  cam([-6.4, 3.4, -10.0], [-1.0, 4.8, -28.0], push=0.12, fov=40), vfx=[props(*DOOR, *ICE(L(230))), STEAM([-8.2, 1.2, -11.4], 10, 2.0, "#dff4ff", 0.4, 2, 1.5)], sfx=[SFX("hiss", 230, gain=-5), SFX("pop_c", 232)])
S("underneath", at(234), "dark", [], cam([-9.4, 0.6, -12], [-4, 0.9, -8.5], push=0.1, fov=55),
  vfx=[props(*DOOR, *[dict(i, keys=[]) for i in ICE(0)]), WIND((-6, 0.35, -12), (8, 0.7, 6), (-1, 0, 0), start=-60, speed=0.7, count=90, streaks=8, size=1.6, opacity=0.9, streakColor="#5a6488")], sfx=[SFX("whoosh_quick", 235)])
S("vines", at(237), "dark", [A("ivy", -2.0, -6, 15, "grittedAngry", clips=[("castUpBoth", 238)], talk=False), A("moss", 2.0, -6.5, -15, "grittedAngry", clips=[("castUpBoth", 239)], talk=False)],
  cam([0, 4.6, -12], [-1.4, 3.4, 8.5], push=0.12), vfx=[props(*VINES(L(239))), WIND((0, 4, -36), (26, 10, 30), start=-40, speed=1.2)], sfx=[SFX("loading_soft", 239, gain=-6), SFX("pop_b", 241)])
S("atewall", at(244), "dark", [A("ivy", -2.0, -6, 15, "hollowShock", clips=[("handUpQuick", 245)], talk=False), A("moss", 2.0, -6.5, -15, "scream", clips=[("armsUp", 246)], talk=False)],
  cam([0, 4.0, -12], [0.6, 4.8, 9.0], push=0.06, shake=RUMBLE(L(245), 20)), vfx=[props(*VINES(-50, eat=L(245) - 6)), WIND((0, 4, -20), (26, 10, 10), start=L(245) - 30, speed=1.3)], sfx=[SFX("hiss", 245, gain=-4)])
S("onlymine", at(248), "dark", [A("kxyloc", 0, -6, 0, "blank", faces=[(254, "deadpan")], clips=[HELD("holdCandle")], candle=C("black", size=1.2)),
                               A("wren", -4.2, -8, 30, "worried", clips=[HELD("holdCandle")], candle=C("none"), talk=False), A("bram", 4.4, -8.5, -30, "worried", clips=[HELD("holdCandle")], candle=C("none"), talk=False)],
  cam([0, 4.2, -6.5], [1.5, 6.5, 14], push=0.3), vfx=[WIND((0, 4, -6), (30, 10, 40), start=-60, speed=1.1, hole=3.2, holeAt=[0, -6])], sfx=[SFX("wind_dark", at_=0, dur="shot", gain=-8)])

# ================================================================ J. the reframe (255-297)
S("lookedup", at(255), "dark", [A("kxyloc", 0, -60, 180, "blank", clips=[HELD("holdCandle"), ("lookUp", 256)], candle=C("black"))],
  cam([0, 8, -75], [2.4, 1.8, -47.5], push=0.02, rise=0.6, pan=[-0.5, 30, -95]), vfx=[WIND((0, 5, -66), (30, 12, 28), start=-60, speed=1.0, hole=3.2, holeAt=[0, -60])], sfx=[SFX("transition", at_=0)])
S("understood", at(262), "dark", [A("kxyloc", 0, -6, 10, "blank", faces=[(265, "hollowShock")], clips=[HELD("holdCandle")], candle=C("black"))],
  close(0, -6, side=1.2, dist=7.4, push=0.1), sfx=[SFX("riser", 265, lead=1.84, gain=-3)])
S("showed", at(266), "belfry", [A("grandma", 0, -0.4, 180, "neutralTalk", clips=[("cupCandle", -995)], candle=C("black", lantern=True), talk=False)],
  cam([0, 4.2, -1.0], [2.4, 5.6, 11.0], push=0.18), lookOverrides=EVE, sfx=[SFX("transition", at_=0)])
S("black", at(272), "belfry", [A("grandma", 0, 0.6, 160, "happyArcs", clips=[HELD("holdCandle")], candle=C("black", size=1.4), talk=False)],
  cam([-0.8, 4.8, 0.2], [3.0, 5.0, -6.2], push=0.08), setParams={"flame": "black"}, lookOverrides=EVE, sfx=[SFX("bell_pop", 275)])
S("likemine", at(276), "dark", [A("kxyloc", 0, -6, 20, "blank", faces=[(277, "dotSmile")], clips=[HELD("holdCandle")], candle=C("black", size=1.4))],
  close(0, -6, side=-1.4, dist=7.2, ty=4.9, h=5.0))
S("knows2", at(278), "room", [A("grandma", 0, -5, 0, "eyesClosedTalk", faces=[(280, "neutralTalk")], talk=True)],
  close(0, -5, side=-0.6, dist=7.2, push=0.1), vfx=[props(*BED, *STAND)], lookOverrides={"lights": {"hemi": {"sky": "#6a5a88", "ground": "#1a1420", "intensity": 0.9}, "key": {"color": "#c8d0ff", "intensity": 2.2, "from": [0.8, 0.4, 0.5], "shadow": True}}},
  sfx=[SFX("transition", at_=0)])
S("badmagic", at(283), "dark", [A("kxyloc", 0, -6, 10, "worried", faces=[(287, "angryFrown")], clips=[HELD("holdCandle")], candle=C("black"))],
  med(0, -6, side=-2.6, push=0.22), vfx=[WIND((0, 4, -10), (30, 10, 40), start=-60, speed=1.1, hole=3.0, holeAt=[0, -6])])
S("scared", at(289), "dark", [A("kxyloc", 0, -6, 10, "angryFrown", faces=[(296, "grittedAngry")], clips=[HELD("holdCandle"), ("raiseCandle", 290)], candle=C("black", size=1.3))],
  cam([0, 5.2, -6], [1.4, 1.8, 3.5], push=0.22), vfx=[WIND((0, 4, -8), (34, 12, 44), start=-60, speed=1.1, hole=9, holeStart=3.0, holeAt=[0, -6], hole0=L(292))],
  sfx=[SFX("riser_burst", 296, lead=2.31, gain=-4)])

# ================================================================ K. the act (298-347)
S("ran", at(298), "dark", [A("kxyloc", 0, -8, None, "grittedAngry", clips=[("runLeaning", -1000), HELD("holdCandle")], candle=C("black"), to=[0, -24])],
  keys((0, [2.2, 5.0, -1], [0, 4.4, -12]), (1, [2.2, 5.0, -17], [0, 4.4, -28], "linear"), shake=RUMBLE(0, 60, 0.25)),
  vfx=[WIND((0, 5, 0), (30, 10, 50), start=-60, speed=1.2, hole=4, follow=0)], sfx=[SFX("whoosh_air", at_=0), SFX("wind_dark", at_=0, dur="shot", gain=-8)])
S("leaned", at(303), "dark", [A("kxyloc", 0, -30, None, "grittedAngry", clips=[("runLeaning", -1000), HELD("holdCandle")], candle=C("black"), to=[0, -44])],
  keys((0, [1.4, 6.5, -42], [0, 4.2, -30]), (1, [1.4, 6.5, -54], [0, 4.2, -44], "linear")),
  vfx=[WIND((0, 4, 0), (30, 10, 50), (0, 0, 1), start=-60, speed=1.2, hole=4.5, follow=0)])
S("myroom", at(310), "room", [], cam([3.6, 4.2, -8.5], [0.5, 5.4, 5], push=0.15), vfx=[props(*BED, *STAND, *WALL_SHADOWS(0, 22)), STAND_FLAME()], sfx=[SFX("transition", at_=0)])
S("stairs", at(316), "stairs", [A("kxyloc", 0, 0, None, "grittedAngry", clips=[("runLeaning", -1000), HELD("holdCandle")], candle=C("black"), path=stairPath(0, 8, L(319)))],
  keys(*SCAMS(1.5, 7.0, 6, up=(4.2, 5.0), look=(3.8, 4.2)), fov=52), sfx=[SFX("transition", at_=0)])
S("upupup", at(319), "stairs", [A("kxyloc", 0, 0, None, "grittedAngry", clips=[("runLeaning", -1000), HELD("holdCandle")], candle=C("black"), path=stairPath(30, 44, L(322)))],
  keys((0, [0.1, 2.0, 0.1], [0.4, 60, -0.6]), (1, [0.1, 9.5, 0.1], [0.4, 67, -0.6], "easeInQuad"), fov=72), sfx=[SFX("whoosh_quick", 319), SFX("whoosh_quick", 320), SFX("whoosh_short", 321)])
S("uptop", at(322), "belfry", [A("kxyloc", 0, 3.2, 10, "grittedAngry", faces=[(326, "scream")], clips=[HELD("holdCandle")], candle=C("black"))],
  cam([0, 4.3, 3.2], [-2.0, 5.0, 11.5], push=0.15, shake=RUMBLE(L(326), 30, 0.7)),
  vfx=[WIND((0, 4, 2), (20, 8, 14), (1, 0, 0.25), hole=3.2, holeAt=[0, 0], streaks=24, start=L(325) - 10, speed=1.8, opacity=0.6)], sfx=[SFX("wind_dark", at_=0, dur="shot", gain=0), SFX("whoosh_air", 326)], lookOverrides=BELFRY_WIND)
S("dot", at(329), "belfry", [A("kxyloc", 0, 3.2, 20, "nervous", clips=[HELD("holdCandle")], candle=C("black", size=1.3, shrink=[0, L(334), 0.15]))],
  cam([-1.5, 5.0, 5.1], [-2.6, 5.5, 9.0], push=0.06, shake=RUMBLE(0, 30, 0.4)),
  vfx=[WIND((0, 4, 2), (20, 8, 14), (1, 0, 0.25), hole=3.2, holeAt=[0, 0], streaks=24, start=-40, speed=1.8, opacity=0.55)], sfx=[SFX("wind_dark", at_=0, dur="shot", gain=-3)], lookOverrides=BELFRY_WIND)
S("cupped", at(335), "belfry", [A("kxyloc", 0, 3.2, 20, "worried", faces=[(340, "grittedAngry")], clips=[("cupCandle", 336)], candle=C("black", size=1.3, shrink=[-30, 0, 0.15]))],
  close(0, 3.2, side=-1.4, dist=7.2), vfx=[WIND((0, 4, 2), (20, 8, 14), (1, 0, 0.25), hole=3.2, holeAt=[0, 0], streaks=24, start=-40, speed=1.8, opacity=0.45)], sfx=[SFX("pop_soft", 336)], lookOverrides=BELFRY_WIND)
S("lit", at(341), "belfry", [A("kxyloc", 0, -0.2, 180, "grittedAngry", faces=[(343, "hollowShock")], clips=[("cupCandle", -995)], candle=C("black", size=1.2))],
  cam([0, 4.0, -1.2], [10.5, 4.8, 0.8], push=0.12), setParams={"flame": "black", "ignite": L(343) + 2},
  vfx=[WIND((0, 4, 0), (20, 8, 14), (1, 0, 0.25), hole=3.2, holeAt=[0, 0], streaks=24, start=-40, speed=1.6, end=L(344), opacity=0.55)], sfx=[SFX("click", 343)], lookOverrides=BELFRY_WIND)
S("whoomph", at(347), "belfry", [A("kxyloc", 0, -0.2, 180, "hollowShock", clips=[("cupCandle", -995)], candle=C("black", size=1.2))],
  cam([0, 4.8, 0.2], [-1.6, 6.2, -11.5], push=0.12, shake=IMPACT(0, 0.9)), setParams={"flame": "black", "ignite": -4},
  vfx=[{"type": "firering", "centre": [0, -38, 0], "r0": 4, "r1": 40, "f0": 0, "f1": 14, "count": 30, "size": 5}], sfx=[SFX("riser_burst", 347, lead=2.0), SFX("pop", 347)])

# ================================================================ the payoff (348-395)
S("ring", at(348), "dark", [], cam([0, 6, -70], [30, 70, 40], push=0.12, shake=RUMBLE(0, 30, 0.3)),
  setParams=street(ALL_OUT, tower="black"), vfx=[{"type": "firering", "centre": [0, 15, -93], "r0": 8, "r1": 170, "f0": 2, "f1": L(357) + 6, "count": 46, "size": 7},
                                                WIND((0, 8, -60), (80, 14, 140), start=-60, speed=1.2, opacity=0.65)], sfx=[SFX("whoosh_air", at_=2), SFX("fire", at_=0, dur="shot", gain=-4)])
S("screamed", at(357), "night0", [], cam([0, 12, -230], [6, 16, -104], push=0.2), setParams=street(ALL_OUT, tower="black"),
  vfx=[WIND((0, 10, -200), (140, 24, 160), (0, 0.05, -1), start=-60, speed=2.4, count=240, size=11, end=L(361))], lookOverrides=DARK,
  sfx=[SFX("crowd_panic", at_=0, dur=0.8, gain=-14), SFX("whoosh_air", 361)])
S("relit", at(365), "night", [], cam([0, 7, -40], [5, 7, 12], push=0.15), setParams=street({"out": {"f0": -1000, "from": [0, 0], "speed": 1000}, "on": {"f0": L(369) - 8, "from": [0, -95], "speed": 2.5}}),
  crowds=TOWN(19, z0=-60, z1=-14), sfx=[SFX("pop_b", 369), SFX("pop_c", 370)])
S("gbg", at(371), "night", [A(c, (i - 1) * 4.4, -6, (1 - i) * 8, "blank", faces=[(371 + i, "bigHappy")], clips=[HELD("holdCandle")], candle=C(fl, out=-100, on=L(371 + i)), talk=False)
                            for i, (c, fl) in enumerate([("bram", "gold"), ("wren", "blue"), ("ivy", "green")])],
  keys((0, [-4.4, 4.8, 1.8], [-4.4, 4.4, -6]), (0.55, [0.0, 4.8, 1.8], [0.0, 4.4, -6], "easeInOutSine"), (1, [4.4, 4.8, 2.4], [4.4, 4.4, -6], "easeInOutSine")),
  sfx=[SFX("pop_soft_in", 371), SFX("pop_soft", 372), SFX("pop_c", 373)])
S("square", at(374), "night", [], cam([0, 2, -55], [3, 40, -86], push=0.1),
  crowds=[crowd([-9, -78, 9, -44], 70, "town", 180, 0, 21, mood="blank"), crowd([-9, -40, 9, -20], 30, "town", 180, 0, 22, mood="blank")], sfx=[SFX("transition", at_=0)])
S("noword", at(383), "night", [A("wren", -2.6, -8, 180, "blank", clips=[HELD("holdCandle"), ("lookUp", -995)], candle=C("blue"), talk=False),
                              A("town5", 0.3, -9, 178, "blank", clips=[("lookUp", -995)], talk=False), A("ivy", 3.0, -8.2, 186, "blank", clips=[HELD("holdCandle"), ("lookUp", -995)], candle=C("green"), talk=False)],
  cam([0, 4.4, -8.5], [0.6, 3.8, -18.5], push=0.12), crowds=[crowd([-9, -44, 9, -24], 30, "town", 180, 0, 23, mood="blank")])
S("raised", at(387), "night", [A("bram", 0, -8, 180, "blank", faces=[(390, "dotSmile")], clips=[HELD("holdCandle"), ("lookUp", -995), ("raiseCandle", 389)], candle=C("gold", size=1.3, light=4), talk=False)],
  cam([0, 4.6, -8], [-1.4, 3.2, -16], push=0.15), crowds=[crowd([-9, -44, 9, -24], 30, "town", 180, 0, 24, mood="blank")])
S("smudge2", at(392), "night", [A("bram", 0, -8, 180, "happyArcs", clips=[HELD("holdCandle"), ("raiseCandle", -999), ("lookUp", -995)], candle=C("gold", size=1.3, light=4), talk=True)],
  close(0, -8, side=-0.8, dist=-7.2, h=4.8, ty=4.1), sfx=[SFX("pop_soft_in", 392)])
S("cheered", at(393), "belfry", [A("kxyloc", 0, 4.6, 0, "blank", faces=[(394, "bigHappy")], clips=[("armsUp", 394)], candle=C("black"), talk=False)],
  cam([0, 5.4, 4.6], [1.8, 2.6, 15.5], push=0.2), setParams={"flame": "black", "windows": {}},
  crowds=[crowd([-14, 8, 14, 22], 80, "town", 180, 0.9, 25, y=-40)], sfx=[SFX("crowd_cheer", 394, dur="shot", gain=2)])

# ================================================================ L. coda (396-422)
S("together", at(396), "stairs", [A("grandma", 0, 0, None, "happyArcs", clips=[("walk", -1000), HELD("holdCandle")], candle=C("black"), path=stairPath(4, 7, 61), talk=False),
                                  A("kxyloc", 0, 0, None, "dotSmile", clips=[("walk", -1000), HELD("holdCandle")], candle=C("black"), path=stairPath(2, 5, 61), talk=False)],
  keys((0, [SP(11.5, -0.6)[0][0], SP(11.5)[1] + 4.6, SP(11.5, -0.6)[0][1]], [SP(5.5)[0][0], SP(5.5)[1] + 4.0, SP(5.5)[0][1]]), (1, [SP(12, -0.6)[0][0], SP(12)[1] + 4.6, SP(12, -0.6)[0][1]], [SP(6.5)[0][0], SP(6.5)[1] + 4.2, SP(6.5)[0][1]], "linear"), fov=52), sfx=[SFX("transition", at_=0)])
S("horns2", at(404), "eve", [A("tillyhorns", -1.6, -6, 20, "laugh", clips=[("armsUp", 406)], scale=KID, talk=False), A("nicohorns", 1.6, -6.4, -20, "bigHappy", clips=[("armsUp", 407)], scale=KID, talk=False)],
  cam([0, 2.9, -6], [0.8, 3.4, 4.5], push=0.22), crowds=TOWN(26, z0=-80, z1=-18), sfx=[SFX("bell_pop", 407)])
S("still", at(409), "eve", [A("mumrose", -7, -10, None, "worried", faces=[(413, "nervous")], clips=[("walk", -1000)], to=[0.5, -7.5], talk=False),
                           A("tillyhorns", -7.6, -8.6, None, "laugh", clips=[("walk", -1000)], to=[-0.4, -6.4], scale=KID, talk=False),
                           A("mumhazel", -9.5, -14, None, "worried", clips=[("walk", -1000)], to=[-2.5, -11.5], talk=False)],
  cam([-3, 3.6, -9], [6.5, 4.4, 4], push=0.15), crowds=TOWN(27, z0=-80, z1=-22), sfx=[SFX("whoosh_quick", 412)])
S("onlynow", at(418), "eve", [A("kxyloc", 7.0, -7, -35, "smug", clips=[HELD("holdCandle")], candle=C("black"))],
  cam([7.0, 4.7, -7], [4.6, 4.9, 0.6], push=0.1, whip=-10), crowds=TOWN(27, z0=-80, z1=-22), sfx=[SFX("whoosh_short", at_=0)])
S("towardme", at(420), "eve", [A("kxyloc", 4.2, -7, -80, "bigHappy", faces=[(422, "laugh")], clips=[HELD("holdCandle")], candle=C("black")),
                              A("tillyhorns", 2.0, -6.4, 80, "bigHappy", clips=[("armsUp", -995)], scale=KID, talk=False), A("nicohorns", 2.4, -8.4, 70, "laugh", clips=[("armsUp", -995)], scale=KID, talk=False),
                              A("mumrose", -0.6, -6.6, 75, "happyArcs", talk=False), A("mumhazel", -0.8, -9.4, 65, "dotSmile", talk=False)],
  cam([3.6, 4.4, -7.2], [-3.8, 4.9, -2.4], push=0.22), crowds=TOWN(27, z0=-80, z1=-22, cheer=0.3), sfx=[SFX("pop_b", 421), SFX("crowd_cheer", 421, dur="shot", gain=-10)])

# every face must stay alive: an actor left on one expression gets a second one half-way through the shot
for i, s in enumerate(shots):
    nxt = shots[i + 1]["cue"] if i + 1 < len(shots) else len(W) - 1
    if fr(nxt) - fr(s["cue"]) < 34 or nxt - s["cue"] < 2: continue
    for a in s["actors"]:
        if len(a["faces"]) == 1 and a["faces"][0]["v"] in PAIR:
            a["faces"].append({"word": s["cue"] + (nxt - s["cue"] + 1) // 2, "v": PAIR[a["faces"][0]["v"]]})
            if nxt - s["cue"] >= 6: a["faces"].append({"word": nxt - 1, "v": a["faces"][0]["v"]})

story = {"audio": "audio/candles.wav", "names": ["Grandma", "Bram", "Smudge", "Smudge.\"", "\"Smudge.\""], "sfx": ["Whoomph!"], "endHoldFrames": 32,
         "shadowMap": 2048, "scale": 1.5, "shots": shots}
json.dump(story, open(os.path.join(HERE, "story.json"), "w", encoding="utf-8"), indent=1)
print(f"{len(shots)} shots -> story.json; mean shot {W[-1]['end'] / len(shots):.2f} s")
