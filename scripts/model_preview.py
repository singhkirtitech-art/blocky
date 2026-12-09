"""model_preview.py <spec.json> <out.json>
Turns a model-preview spec into props for the Final composition: one single-frame shot per view.
spec: {"look": "INTERIOR_NEUTRAL", "set": "modelStudio", "setParams": {}, "scaleRef": true,
       "views": [{"label": "cake 3/4", "items": [props items], "cam": {"pos": [x,y,z], "target": [x,y,z], "fov": 40},
                  "actors": [...], "look": "...", "set": "...", "setParams": {...}, "lookOverrides": {...}, "vfx": [...]}]}
castFile (optional) adds/overrides characters from a project's cast.json.
scaleRef puts the narrator (5 studs tall) beside the model at x = scaleRef_x (default 4) so sizes can be judged."""
import json, os, sys
spec = json.load(open(sys.argv[1]))
here = os.path.dirname(os.path.abspath(__file__))
cast = json.load(open(os.path.join(here, "..", "projects", "candles", "final.json")))["shots"]["cast"]
if spec.get("castFile"): cast = {**cast, **json.load(open(spec["castFile"]))}  # e.g. projects/knock/cast.json
shots, caps = [], []
for i, v in enumerate(spec["views"]):
    actors = list(v.get("actors", []))
    if v.get("scaleRef", spec.get("scaleRef", False)):
        actors.append({"character": "kxyloc", "pos": [v.get("refX", spec.get("refX", 4.0)), v.get("refZ", spec.get("refZ", 0.0))], "yaw": 0, "faces": [{"f": 0, "v": "neutralTalk"}], "blink": False})
    c = v["cam"]
    shot = {"id": f"{i:02d}_{v['label'][:20].replace(' ', '_')}", "frames": 1, "set": v.get("set", spec.get("set", "modelStudio")),
            "setParams": v.get("setParams", spec.get("setParams", {})), "look": v.get("look", spec.get("look", "INTERIOR_NEUTRAL")),
            "actors": actors, "camera": {"fov": c.get("fov", 40), "keys": [{"f": 0, "pos": c["pos"], "target": c["target"]}]},
            "vfx": [{"type": "props", "items": v.get("items", [])}] + v.get("vfx", []), "motionBlur": "off"}
    if v.get("lookOverrides") or spec.get("lookOverrides"): shot["lookOverrides"] = v.get("lookOverrides", spec.get("lookOverrides"))
    if v.get("shadow"): shot["shadow"] = v["shadow"]
    shots.append(shot); caps.append({"w": v["label"], "f": i})
out = {"shots": {"fps": 30, "width": spec.get("width", 720), "height": spec.get("height", 960), "shots": shots, "cast": cast, "shadowMap": 2048}, "captions": caps, "scale": 1}
json.dump(out, open(sys.argv[2], "w"))
print(len(shots), "views")
