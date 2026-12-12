"""Writes story.json for 'Dragons Hatch On Birthdays'. Shots are listed in order with the word index they start on.
usage: .venv/bin/python -I projects/dragons/make_story.py   (run from the studio folder)
The world's pieces (dragons, bubbles, flood, hill, rooms, props) are wrapped in the helpers below; their params come from
the helpers' reports (scratchpad dragons/*/report and lab notes in projects/dragons/notes.md)."""
import json, os, math

HERE = os.path.dirname(os.path.abspath(__file__))
W = json.load(open(os.path.join(HERE, "words.json"), encoding="utf-8"))["words"]
fr = lambda i: round(W[i]["t"] * 30)
shots = []
CUE = [0]
L = lambda w: fr(w) - fr(CUE[0])          # a word's frame inside the current shot

# ================================================================ looks (lessons: blue sky with cumulus and haze by day,
# cooler, less saturated key at night; the coda is late afternoon, not noon)
SUMMER = {"sky": {"top": "#4f86d6", "horizon": "#b9d2ee", "gradientHeight": 0.32, "haze": "#d8e6f4", "hazeHeight": 0.05, "cloudLight": "#ffffff",
                  "cloudDark": "#a9b8cf", "cloudCover": 0.35, "cloudScale": 1.1, "cloudSeed": 5},
          "fog": {"color": "#c8d8ec", "density": 0.004},
          "lights": {"hemi": {"sky": "#dfe9ff", "ground": "#9a8f7c", "intensity": 1.05}, "key": {"color": "#fff0d8", "intensity": 3.1, "from": [-0.7, 0.72, 0.45], "shadow": True}},
          # lookOverrides replace a whole top-level key, so "post" is given in full (DAY_SUN's, with more bloom)
          "post": {"toneMapping": "none", "exposure": 1, "bloom": {"strength": 0.3, "radius": 0.6, "threshold": 0.92},
                   "grade": {"saturation": 1.04, "contrast": 1.02, "lift": [0, 0, 0], "gain": [1, 1, 1], "gamma": 1, "vignette": 0}}}
AFTERNOON = {**SUMMER, "lights": {"hemi": {"sky": "#e8e0ff", "ground": "#9a8470", "intensity": 1.0}, "key": {"color": "#ffd9a8", "intensity": 2.8, "from": [-0.8, 0.45, 0.4], "shadow": True}}}
ROOM_DAY = {"lights": {"hemi": {"sky": "#fff4e4", "ground": "#8a7462", "intensity": 1.6}, "key": {"color": "#fff0dc", "intensity": 2.2, "from": [-0.8, 0.55, 0.45], "shadow": True}}}
ROOM_RAIN = {"lights": {"hemi": {"sky": "#c8d0e0", "ground": "#5a5450", "intensity": 1.4}, "key": {"color": "#e4ecf8", "intensity": 1.3, "from": [-0.8, 0.5, 0.4], "shadow": True}}}
DREAM = {"lights": {"hemi": {"sky": "#9aa0d0", "ground": "#2a2438", "intensity": 1.2}, "key": {"color": "#e0e4ff", "intensity": 2.0, "from": [-0.3, 0.45, 0.85], "shadow": True}},   # DREAM2 (bubbles helper)
         "post": {"toneMapping": "none", "exposure": 1.1, "bloom": {"strength": 0.45, "radius": 0.8, "threshold": 0.8}, "ao": {"radius": 1.2, "intensity": 1.2},
                  "grade": {"saturation": 0.92, "contrast": 1.05, "lift": [0, 0, 0.02], "gain": [0.94, 0.97, 1.06], "gamma": 1, "vignette": 0.4}}}
# the rainy days: RAIN_OVERCAST's own fog (0.02) washes the street out to grey at 30 studs; keep the mood, see the town
RAINY = {"sky": {"top": "#5e6878", "horizon": "#8a94a4", "gradientHeight": 0.45, "haze": "#8f98a8", "hazeHeight": 0.05, "cloudLight": "#a8b0bc",
                 "cloudDark": "#4a5260", "cloudCover": 0.85, "cloudScale": 1.0, "cloudSeed": 8},
         "fog": {"color": "#7c8696", "density": 0.0075},
         "lights": {"hemi": {"sky": "#a8b2c4", "ground": "#5a5c60", "intensity": 1.5}, "key": {"color": "#d8e0ec", "intensity": 0.9, "from": [0.3, 0.9, 0.5], "shadow": True}}}
NIGHT_LOOK = "NIGHT_RAIN"   # added by the flood helper

# ================================================================ sets
STREET_CLEAR = []           # filled from the helpers' reports if a camera needs houses held back
def street(season="summer", wet=None, night=False, **extra):
    sp = {"flames": False, "bowls": None, "kerb": None, "dress": True,
          "windows": {"colors": ["#ffc46a", "#ffb85a", "#ffd27a", "#ffc070"]} if night else {},
          "houses": {"sides": ["left", "right"], "x": 10, "rightX": 10, "lit": 0.85 if night else 0.3, "z0": 30, "z1": -150, "model": True},
          "hills": -260,
          "summer": {"rain": season != "summer"},
          "greenHill": {"season": "summer" if season == "summer" else "rain", **({"night": True} if night else {})}}
    if wet: sp["wet"] = wet
    sp.update(extra)
    return sp
def room(name, look="DAY", **over): return {"room": name, **over}

SCENES = {
    "sun":     dict(set="fireStreet", setParams=street(), look="DAY_SUN", lookOverrides=SUMMER, shadow={"focus": [0, 0, -10], "extent": 46}),
    "coda":    dict(set="fireStreet", setParams=street(), look="DAY_SUN", lookOverrides=AFTERNOON, shadow={"focus": [0, 0, -10], "extent": 46}),
    "rainday": dict(set="fireStreet", setParams=street("rain", wet={"amount": 1}), look="RAIN_OVERCAST", lookOverrides=RAINY, shadow={"focus": [0, 0, -10], "extent": 46}),
    "night":   dict(set="fireStreet", setParams=street("rain", wet={"amount": 1}, night=True), look=NIGHT_LOOK, shadow={"focus": [0, 0, -10], "extent": 46}),
    "hill":    dict(set="fireStreet", setParams=street("rain", wet={"amount": 1}, night=True), look=NIGHT_LOOK, shadow={"focus": [0, 24, 100], "extent": 40}),
    "kitchen": dict(set="kitchen", setParams=room("birthdayKitchen"), look="INTERIOR_NEUTRAL", lookOverrides=ROOM_DAY, shadow={"focus": [0, 3, -4], "extent": 24}),
    "kitchenRain": dict(set="kitchen", setParams=room("birthdayKitchen", window={"sky": "#8a94a6"}), look="INTERIOR_NEUTRAL", lookOverrides=ROOM_RAIN, shadow={"focus": [0, 3, -4], "extent": 24}),
    "lounge":  dict(set="kitchen", setParams=room("fireLounge"), look="INTERIOR_NEUTRAL", lookOverrides=ROOM_DAY, shadow={"focus": [0, 3, -4], "extent": 24}),
    "corner":  dict(set="kitchen", setParams=room("grandpaCorner"), look="INTERIOR_NEUTRAL", lookOverrides=ROOM_DAY, shadow={"focus": [0, 3, -4], "extent": 24}),
    "kidroom": dict(set="kitchen", setParams=room("kidRoom"), look="INTERIOR_NEUTRAL", lookOverrides=ROOM_DAY, shadow={"focus": [0, 3, -4], "extent": 24}),
    "hall":    dict(set="kitchen", setParams=room("townHall"), look="INTERIOR_NEUTRAL", lookOverrides=ROOM_DAY, shadow={"focus": [0, 4, -6], "extent": 30}),
    "hallDream": dict(set="kitchen", setParams=room("townHall"), look="INTERIOR_NEUTRAL", lookOverrides=DREAM, shadow={"focus": [0, 4, -6], "extent": 30}),
}

# ================================================================ actors and cameras (as in the candles generator)
def A(ch, x, z, yaw=0, face="neutralTalk", faces=(), clips=(), **kw):
    a = {"character": ch, "pos": [x, z], **({} if yaw is None else {"yaw": yaw}), "faces": [{"f": 0, "v": face}] + [{"word": w, "v": v} for w, v in faces]}
    if clips: a["clips"] = [({"clip": c, "word": w} if isinstance(w, int) and w >= 0 else {"clip": c, "at": -w - 1000}) for c, w in clips]
    a.update(kw); return a
HELD = lambda clip: (clip, -990)          # pose already held when the shot starts
KID = 0.8
PAIR = {"neutralTalk": "eyesClosedTalk", "bigHappy": "laugh", "laugh": "bigHappy", "worried": "nervous", "nervous": "worried", "blank": "worried", "deadpan": "blank",
        "smug": "happyArcs", "dotSmile": "happyArcs", "happyArcs": "dotSmile", "angryFrown": "angryTalk", "angryTalk": "angryFrown", "hollowShock": "blank",
        "scream": "hollowShock", "grittedAngry": "angryTalk", "disgust": "deadpan"}

def cam(target, frm, push=0.2, whip=None, out=None, shake=None, fov=47, rise=0, pan=None, to=None):
    t = list(target); p0 = list(frm)
    near = math.dist(p0, t) < 9.5
    p1 = list(to) if to else [p0[i] + (t[i] - p0[i]) * (min(push, 0.08) if near else push * 1.3) for i in range(3)]; p1[1] += rise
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
def med(x, z, side=3.0, dist=11.5, h=4.4, ty=3.9, y=0, **kw): return cam([x, ty + y, z], [x + side, h + y, z + dist], **kw)
def close(x, z, side=1.6, dist=8.0, h=4.8, ty=4.7, y=0, **kw): return cam([x, ty + y, z], [x + side, h + y, z + dist], **kw)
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
    return [crowd([-8, z0, 8, z1], 26, "town", 0, cheer, seed, **w), crowd([-8, z0 - 60, 8, z0 - 4], 20, "town", 0, cheer, seed + 3, **w)]
def props(*items, **kw): return {"type": "props", "items": [dict(i) for i in items], **kw}
def M(model, pos, rotY=0, params=None, **kw): return dict(shape="model", model=model, params=params or {}, pos=list(pos), rotY=rotY, **kw)
def STEAM(pos, n=10, size=2.5, color="#dff4ff", op=0.45, spread=3, rise=5): return {"type": "steam", "pos": list(pos), "count": n, "spread": spread, "rise": rise, "size": size, "color": color, "opacity": op}
def grow(f, dur=8, to=1.0): return [{"f": 0, "scale": 0.01}, {"f": max(0, f), "scale": 0.01}, {"f": max(1, f + dur), "scale": to}]
def RAIN(heavy=1.0, **kw): return {"type": "downpour", "intensity": heavy, **kw}
NIGHT_RAIN_DP = {"opacity": 0.55, "length": 2.2, "width": 0.016}
RAIN_SCENES = ("rainday", "night", "hill")   # indoors (kitchenRain) they wear their own clothes
CAST_NAMES = set(json.load(open(os.path.join(HERE, "cast.json"), encoding="utf-8")))

# ================================================================ the world's pieces (params from the helpers' reports)
def DRAGON(kind, pos, rotY=0, pose="stand", acts=(), path=None, scale=None, colors=None, **kw):
    d = {"type": "dragon", "kind": kind, "pos": list(pos), "rotY": rotY, "pose": pose, "acts": [dict(a) for a in acts], **kw}
    if path: d["path"] = path
    if scale is not None: d["scale"] = scale
    if colors: d["colors"] = colors
    return d
def ACT(act, f, **kw): return {"act": act, "f": f, **kw}
SEAT = (0, 3.62, -0.72)                   # the wind dragon's saddle top, local, scale 1 (dragon helper)
def RIDE(path, actor=0, kid=KID, scale=1.0, **kw):
    """a wind dragon under a rider: the rider (actor, clip sitChair, facing +z) owns the path; the dragon follows it rigidly"""
    x, z = path[0]["pos"]   # follow adds the rider's whole height (actor y defaults to 0), so the dragon's y is only the seat offset
    seat_up = 1.65 * kid                    # sitChair: the seat top is 1.65 above the actor's root (scaled)
    return DRAGON("wind", [x, seat_up - SEAT[1] * scale, z - SEAT[2] * scale], 0, "fly", scale=scale, follow=actor, bob=0, **kw)
# Pip riding on an actor's body part: spot -> attach params (from the dragons report)
PIP_SPOTS = {"palm": {"part": "handR", "offset": [-0.5, -1.55, 0.5], "rot": [80, 0, 0]},        # with clip presentPlate: on the hand end
             "shoulder": {"part": "torso", "offset": [1.08, 4.0, 0.0], "rot": [0, 0, 0]},        # LEFT shoulder (clear of a raised right arm)
             "collar": {"part": "torso", "offset": [-0.95, 3.98, 0.12], "rot": [0, -20, 0]},     # beside the neck, seen from the front
             "back": {"part": "torso", "offset": [0.0, 3.62, -0.72], "rot": [0, 180, 0]}}         # behind the neck (cameras behind only)
PIP_SPOTS["hood"] = PIP_SPOTS["collar"]   # "shaking in my hood": the avatar has no hood mesh, so Pip huddles at the collar where we can see it
def PIP_ON(actor, spot, acts=(), pose="perch", **kw):
    s = PIP_SPOTS[spot]
    return DRAGON("pip", [0, 0, 0], 0, pose, acts, attach={"actor": actor, **s}, **kw)
def BUBBLES(**kw): return {"type": "bubbles", **kw}
def path_at(keys, f, ease="ease"):
    """the bubble centre at frame f: mirrors pathAt in vfx/bubbles.ts (bubbles helper)"""
    n = len(keys)
    if f <= keys[0]["f"] or n == 1: return list(keys[0]["pos"])
    if f >= keys[-1]["f"]: return list(keys[-1]["pos"])
    i = 0
    while i < n - 2 and f > keys[i + 1]["f"]: i += 1
    a, b = keys[i], keys[i + 1]; h = max(1e-6, b["f"] - a["f"]); u = (f - a["f"]) / h
    if ease == "linear": return [a["pos"][k] + (b["pos"][k] - a["pos"][k]) * u for k in range(3)]
    def tan(j, k):
        if j == 0 or j == n - 1 or keys[j].get("stop"): return 0.0
        return (keys[j + 1]["pos"][k] - keys[j - 1]["pos"][k]) / max(1e-6, keys[j + 1]["f"] - keys[j - 1]["f"])
    u2, u3 = u * u, u * u * u
    h00, h10, h01, h11 = 2*u3 - 3*u2 + 1, u3 - 2*u2 + u, -2*u3 + 3*u2, u3 - u2
    return [h00 * a["pos"][k] + h10 * h * tan(i, k) + h01 * b["pos"][k] + h11 * h * tan(i + 1, k) for k in range(3)]
def rider_path(keys, size, floor, dx, dz, f_from, f_to, step=2, ease="ease"):
    """actor path keys that keep a passenger standing in a moving bubble (feet at centre - floor * size / 2)"""
    out, f = [], f_from
    while True:
        c = path_at(keys, f, ease)
        out.append({"f": f, "pos": [round(c[0] + dx, 3), round(c[2] + dz, 3)], "y": round(c[1] - floor * size / 2, 3)})
        if f >= f_to: break
        f = min(f_to, f + step)
    return out
def FLOOD(level, **kw): return {"type": "flood", "level": level if isinstance(level, list) else [{"f": 0, "y": level}], "debris": 12, **kw}
NIGHT_WATER = 6.8                         # flood level on the night (first-floor windows)
def held(item, actor, part="handR", offset=(-0.5, -2.1, 0.0), rot=(0, 0, 0)):
    """a prop riding in a hand (props effect with attach)"""
    return props(item, attach={"actor": actor, "part": part, "offset": list(offset), "rot": list(rot)})

# ================================================================ places
NARR_HOUSE_Z = -24                       # the narrator's house: left side of the street
# roof spots measured on the real roofs (flood helper, sets/wetStreet.ts roofSpots): feet height and facing
ROOFS = json.load(open(os.path.join(HERE, "roofs.json"), encoding="utf-8"))
ROOF = {"narrator": (-19.0, 19.56, -47.3, 90),     # house 3, left: a long ridge along the street (grandpa 3 studs along it)
        "family": (-19.43, 22.58, -69.0, 90)}      # house 4, left: the family the bubble scoops up
def ROOF_CROWDS(mood="worried", cheer=0.0, skip=(), seed=40):
    """people standing along every ridge (crowd figures: cheap, for the wide night shots); skip: house numbers left empty"""
    out = []
    for h in ROOFS:
        if h["house"] in skip: continue
        st = [p["at"] for p in h["spots"] if p["kind"] == "ridge" and p["pose"] == "stand"]
        if not st: continue
        xs, zs = [p[0] for p in st], [p[2] for p in st]; y, yaw = st[0][1], st[0][3]
        if max(xs) - min(xs) < 0.5:   # ridge along the street
            area = [xs[0] - 0.2, min(zs), xs[0] + 0.2, max(zs)]
        else:                          # gable or stepped: ridge across the street
            area = [min(xs), zs[0] - 0.2, max(xs), zs[0] + 0.2]
        out.append({"palette": "town", "count": max(2, min(len(st) - 1, 5)), "area": area, "facing": yaw, "y": y, "mood": mood,
                    "cheer": cheer, "seed": seed + h["house"], "walk": 0})
    return out
def roof(name, dx=0.0, dz=0.0):
    x, y, z, yaw = ROOF.get(name, (-12.0, 20.0, NARR_HOUSE_Z, 90))
    return x + dx, y, z + dz, yaw

def S(id, cue, scene, actors, camera, vfx=(), crowds=(), sfx=(), **over):
    CUE[0] = cue
    for a in actors: a.pop("talk", None)    # nobody lip-syncs: the narration is a voice-over
    s = {"id": f"{len(shots) + 1:02d}_{id}", "cue": cue, **json.loads(json.dumps(SCENES[scene])), "actors": actors, "camera": camera}
    if vfx: s["vfx"] = list(vfx)
    if crowds: s["crowds"] = list(crowds)
    if sfx: s["sfx"] = list(sfx)
    for k, v in over.items():
        if isinstance(v, dict) and isinstance(s.get(k), dict): s[k] = {**s[k], **v}
        else: s[k] = v
    if scene in RAIN_SCENES:                # rain clothes from the day the rain comes (the narrator keeps their own avatar)
        for a in s["actors"]:
            if a["character"] + "_rain" in CAST_NAMES: a["character"] += "_rain"
    for v in s.get("vfx", []):              # the flood helper's settings for a visible night downpour; hill splashes land at y 24
        if v.get("type") != "downpour": continue
        if scene in ("night", "hill"): v.update({k: x for k, x in NIGHT_RAIN_DP.items() if k not in v})
        if scene == "hill": v.setdefault("splashY", 24)
    for v in s.get("vfx", []):              # night water: stronger reflections of the lit windows, more debris
        if v.get("type") == "flood" and scene in ("night", "hill"): v.setdefault("reflect", 1.4); v["debris"] = 14
    if scene in ("night", "hill") and "lights" not in (s.get("lookOverrides") or {}):
        key_from_camera(s)
    shots.append(s)
NIGHT_LIGHTS = {"hemi": {"sky": "#7e8ba8", "ground": "#2a2b33", "intensity": 1.3}, "key": {"color": "#cdd6ec", "intensity": 2.3, "from": [-0.35, 0.6, 0.8], "shadow": True}}
def key_from_camera(s):
    """NIGHT_RAIN's pale key comes from +z (the usual camera side). A camera on another side would see faces black against
    the night, so the key swings round to come from that camera's side (24 degrees off it, as in the preset)."""
    k = next(k for k in s["camera"]["keys"] if "pos" in k)
    dx, dz = k["pos"][0] - k["target"][0], k["pos"][2] - k["target"][2]
    n = math.hypot(dx, dz)
    if n < 1e-6: return
    ang = math.atan2(dx / n, dz / n) - math.radians(23.6)
    if abs((ang - math.atan2(-0.35, 0.8) + math.pi) % (2 * math.pi) - math.pi) < math.radians(60): return
    L = json.loads(json.dumps(NIGHT_LIGHTS)); L["key"]["from"] = [round(0.87 * math.sin(ang), 3), 0.6, round(0.87 * math.cos(ang), 3)]
    s["lookOverrides"] = {**(s.get("lookOverrides") or {}), "lights": L}
def at(cue): CUE[0] = cue; return cue
SFX = lambda t, w=None, at_=None, **kw: {"type": t, **({"word": w} if w is not None else {"at": at_ or 0}), **kw}

STORY_FILE = os.path.join(HERE, "story_shots.py")
exec(open(STORY_FILE, encoding="utf-8").read())   # the shot list lives in its own file (long)

# every face must stay alive: an actor left on one expression gets a second one half-way through the shot
for i, s in enumerate(shots):
    nxt = shots[i + 1]["cue"] if i + 1 < len(shots) else len(W) - 1
    if fr(nxt) - fr(s["cue"]) < 34 or nxt - s["cue"] < 2: continue
    for a in s["actors"]:
        if len(a["faces"]) == 1 and a["faces"][0]["v"] in PAIR:
            a["faces"].append({"word": s["cue"] + (nxt - s["cue"] + 1) // 2, "v": PAIR[a["faces"][0]["v"]]})
            if nxt - s["cue"] >= 6: a["faces"].append({"word": nxt - 1, "v": a["faces"][0]["v"]})

story = {"audio": "audio/dragons.wav", "names": ["Pip", "Pip.", "Hugo", "Hugo,", "Hugo.", "Hugo's", "Soap.", "Pell", "Grandpa"],
         "sfx": ["Achoo.", "Achoo!"], "endHoldFrames": 32, "shadowMap": 2048, "scale": 1.5, "motion": "roblox", "shots": shots}
json.dump(story, open(os.path.join(HERE, "story.json"), "w", encoding="utf-8"), indent=1)
print(f"{len(shots)} shots -> story.json; mean shot {W[-1]['end'] / len(shots):.2f} s")
