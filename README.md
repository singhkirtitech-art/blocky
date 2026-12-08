# blocky studio

Code-only story-video studio: Three.js scenes rendered frame by frame with Remotion. Every model is built by hand in
TypeScript (`src/engine/models`), every texture is drawn in code.

Current video: **The Candles Pick Your Magic** (`projects/candles`).

## Render the video (Windows, NVIDIA GPU)

```
npm ci
npx remotion gpu
npx remotion render src/index.ts Final out/candles.mp4 --props=projects/candles/final.json --scale=1.5 --gl=angle --crf=16 --concurrency=4 --timeout=180000
```

`npx remotion gpu` should report hardware-accelerated WebGL. If it shows software rendering (SwiftShader), try `--gl=vulkan`.
The video is written to `out/candles.mp4` (1:47, 1080×1440 thanks to `--scale=1.5`, with the narration and sound mix from `public/audio/candles.wav`).

Not in this repository: installed packages (`node_modules`, `.venv`), renders (`out/`), the sound-effect library and the
raw voice recordings.
