"""clone_check.py <script.txt> <cache dir> [--only 3,17] [--pick]
Checks the sentences tts_clone.py made: transcribes each one (faster-whisper, run with .venv/bin/python) and compares
what is heard with the script. A sentence is flagged (<<) when the words differ or the pace is outside 120 to 280
words a minute; read the flagged ones, then make them again with tts_clone.py --redo (numbers as printed).
With --pick, for every sentence that has takes (NNN.t1.wav, NNN.t2.wav ...), the take that matches the script best
(then the one nearest 190 words a minute) becomes NNN.wav. Whisper writes numbers as words and mishears short names,
so a flag is a reason to look, not proof of a fault."""
import argparse, difflib, glob, os, re, shutil, wave
import numpy as np
from faster_whisper import WhisperModel

ap = argparse.ArgumentParser()
ap.add_argument("script"); ap.add_argument("cache")
ap.add_argument("--only", default=""); ap.add_argument("--pick", action="store_true")
a = ap.parse_args()

def split_sentences(script_path):          # the same rule as tts_clone.py
    paras = [re.sub(r"\s+", " ", p).strip() for p in open(script_path, encoding="utf-8").read().split("\n\n") if p.strip()]
    return [s.strip() for p in paras
            for s in re.split(r"(?<!\bMr\.)(?<!\bMrs\.)(?<!\bMs\.)(?<!\bDr\.)(?<!\bSt\.)(?<=[.!?])\s+", p) if s.strip()]
sents = split_sentences(a.script)
only = {int(x) for x in a.only.split(",") if x.strip()}
model = WhisperModel("small.en", device="cpu", compute_type="int8")

def load16(path):
    with wave.open(path) as w:
        sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
    if ch > 1: x = x.reshape(-1, ch).mean(1)
    if sr != 16000: x = np.interp(np.arange(0, len(x), sr / 16000), np.arange(len(x)), x).astype(np.float32)
    return x, n / sr

def letters(t): return re.sub(r"[^a-z0-9]", "", t.lower())
def judge(path, want):
    x, dur = load16(path)
    heard = " ".join(s.text for s in model.transcribe(x, language="en", beam_size=5)[0]).strip()
    match = difflib.SequenceMatcher(None, letters(want), letters(heard)).ratio()
    return match, len(want.split()) / dur * 60, dur, heard

for k, want in enumerate(sents):
    if only and k not in only: continue
    takes = sorted(glob.glob(os.path.join(a.cache, f"{k:03d}.t*.wav")))
    if a.pick and takes:
        scored = [(judge(t, want), t) for t in takes]
        for (m, wpm, dur, heard), t in scored: print(f"    {os.path.basename(t)} match {m:.2f} {wpm:4.0f}wpm  {heard}")
        best = max(scored, key=lambda r: (round(r[0][0], 2), -abs(r[0][1] - 190)))[1]
        shutil.copyfile(best, os.path.join(a.cache, f"{k:03d}.wav")); print(f"    -> {os.path.basename(best)}")
    path = os.path.join(a.cache, f"{k:03d}.wav")
    if not os.path.exists(path): print(f"{k:03d} missing"); continue
    m, wpm, dur, heard = judge(path, want)
    bad = m < 0.85 or not 120 <= wpm <= 280
    print(f"{k:03d} {dur:5.2f}s {wpm:4.0f}wpm match {m:.2f}{'  <<' if bad else ''}  {want}")
    if bad: print(f"      heard: {heard}")
