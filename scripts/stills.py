"""stills.py <final.json> <out.json> <id-substring>:<frac>[,<frac>] ...   one-frame shots at chosen points of chosen shots"""
import json, sys
f = json.load(open(sys.argv[1])); out = []; caps = []
for spec in sys.argv[3:]:
    key, fr = spec.split(":"); fracs = [float(x) for x in fr.split(",")]
    s = next(s for s in f["shots"]["shots"] if key in s["id"])
    for u in fracs:
        t = dict(s, frames=1, startAt=round(u * (s["frames"] - 1)), motionBlur="off")
        caps.append({"w": f"{s['id'][:12]} {int(u*100)}", "f": len(out)}); out.append(t)
f["shots"]["shots"] = out; f["captions"] = caps; f["scale"] = 1; f.pop("audio", None)
json.dump(f, open(sys.argv[2], "w")); print(len(out), "stills")
