#!/usr/bin/env bash
# model_preview.sh <spec.json> <out_dir> [columns] [concurrency]: render one frame per view and tile them into <out_dir>/sheet.jpg
set -e
cd "$(dirname "$0")/.."
SPEC="$1"; OUT="$2"; COLS="${3:-4}"; CONC="${4:-2}"
mkdir -p "$OUT"; rm -f "$OUT"/element-*.jpeg "$OUT"/sheet.jpg
.venv/bin/python -I scripts/model_preview.py "$SPEC" "$OUT/props.json"
N=$(.venv/bin/python -I -c "import json,sys; print(len(json.load(open(sys.argv[1]))['shots']['shots']))" "$OUT/props.json")
npx remotion render src/index.ts Final "$OUT" --props="$OUT/props.json" --sequence --image-format=jpeg --gl=swangle --concurrency="$CONC" --timeout=240000 --frames=0-$((N-1)) > "$OUT/render.log" 2>&1 || { tail -30 "$OUT/render.log"; exit 1; }
.venv/bin/python -I - "$OUT" "$COLS" <<'PY'
import glob, subprocess, sys
out, cols = sys.argv[1], int(sys.argv[2])
fs = sorted(glob.glob(f"{out}/element-*.jpeg"), key=lambda p: int(p.rsplit("-", 1)[1].split(".")[0]))
n = len(fs); cols = min(cols, n); rows = (n + cols - 1) // cols
args = []
for f in fs: args += ["-i", f]
layout = "|".join(f"{(i % cols) * 360}_{(i // cols) * 480}" for i in range(n))
flt = "".join(f"[{i}:v]scale=360:480[s{i}];" for i in range(n)) + "".join(f"[s{i}]" for i in range(n)) + f"xstack=inputs={n}:layout={layout}:fill=black" if n > 1 else "[0:v]scale=360:480"
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args, "-filter_complex", flt, f"{out}/sheet.jpg"], check=True)
print(f"{out}/sheet.jpg  ({n} views)")
PY
