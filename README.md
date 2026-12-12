# blocky studio

Code-only story-video studio: Three.js scenes rendered frame by frame with Remotion. Every model is built in code
(TypeScript in `src/engine/models`, plus Blender scripts in `blender/` for the dragons, cats and quilt, saved as
`public/models/*.glb`), and every texture is drawn in code.

Current video: **Dragons Hatch On Birthdays** (`projects/dragons`), 2:15.

## Render the video (Windows, NVIDIA GPU)

```
npm ci
npx remotion gpu
npx remotion render src/index.ts Final out/dragons.mp4 --props=projects/dragons/final.json --scale=1.5 --gl=angle --crf=16 --concurrency=4 --timeout=180000
```

`npx remotion gpu` should report hardware-accelerated WebGL. If it shows software rendering (SwiftShader), try `--gl=vulkan`.
If the render runs out of memory, lower `--concurrency` to 2.
The video is written to `out/dragons.mp4` (2:15, 1080×1440 thanks to `--scale=1.5`, with the narration and sound mix
from `public/audio/dragons.wav`).

The previous video still renders the same way:

```
npx remotion render src/index.ts Final out/candles.mp4 --props=projects/candles/final.json --scale=1.5 --gl=angle --crf=16 --concurrency=4 --timeout=180000
```

## Change a shot

The shots are written by a generator: edit `projects/dragons/story_shots.py` (or the helpers in `make_story.py`), then

```
python projects/dragons/make_story.py
npx tsx scripts/build-video.ts projects/dragons
```

Not in this repository: installed packages (`node_modules`, `.venv`), renders (`out/`), the sound-effect library and the
raw voice recordings.
