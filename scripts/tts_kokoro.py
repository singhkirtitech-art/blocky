"""tts_kokoro.py <script.txt> <out.wav> [--voice af_heart] [--speed 0.95] [--gap 0.32]
Reads a script with the Kokoro neural voice (offline, CPU; run with .venv-tts/bin/python, Python 3.12) and writes a
48 kHz mono WAV. Each paragraph is read as one passage; `gap` seconds of silence separate paragraphs.
Then run align.py and voice_check.py on the result as for a recorded voice-over."""
import argparse, subprocess, tempfile, os
import numpy as np, soundfile as sf
from kokoro import KPipeline

ap = argparse.ArgumentParser()
ap.add_argument("script"); ap.add_argument("out")
ap.add_argument("--voice", default="af_heart"); ap.add_argument("--speed", type=float, default=0.95)
ap.add_argument("--gap", type=float, default=0.32)
a = ap.parse_args()

paras = [p.strip() for p in open(a.script, encoding="utf-8").read().split("\n\n") if p.strip()]
pipe = KPipeline(lang_code=a.voice[0])          # 'a' American, 'b' British
SR = 24000
out = []
for i, para in enumerate(paras):
    for _, _, audio in pipe(para.replace("\n", " "), voice=a.voice, speed=a.speed, split_pattern=None):
        out.append(np.asarray(audio, dtype=np.float32))
    if i < len(paras) - 1: out.append(np.zeros(int(a.gap * SR), np.float32))
wav = np.concatenate(out)
wav = wav / max(1e-6, np.abs(wav).max()) * 0.89                     # peak at -1 dBFS
with tempfile.TemporaryDirectory() as d:
    tmp = os.path.join(d, "k.wav"); sf.write(tmp, wav, SR)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tmp, "-ar", "48000", "-ac", "1", a.out], check=True)
words = sum(len(p.split()) for p in paras); dur = len(wav) / SR
print(f"{a.out}: {dur:.1f} s, {words} words, {words / dur * 60:.0f} words/min, voice {a.voice} speed {a.speed}")
