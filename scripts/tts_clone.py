"""tts_clone.py <script.txt> <reference.wav|mp3> <out.wav> [--cache DIR] [--exaggeration 0.6] [--cfg 0.35]
                [--gap 0.2] [--para-gap 0.38] [--redo 3,17 [--takes 3]] [--say say.json] [--seed 7]
Reads a script in a voice cloned from a short reference recording (Chatterbox, MIT licence; offline on the CPU after
the first download; run with .venv-clone/bin/python). Each sentence is generated on its own and cached as
DIR/NNN.wav, so a sentence that comes out wrong can be generated again with --redo (with a new seed) without touching
the others; with --takes N it makes N takes of each redone sentence (NNN.t1.wav ...) for clone_check.py --pick to
choose from. A cached sentence is made again whenever its text changes. --say names a JSON file of spellings to speak
instead of the script's ({"Achoo": "Ah-CHOO"}); the script itself, and so the captions, keep the original.
Sentences are joined with `gap` seconds of silence, paragraphs with `para-gap`. Writes a 48 kHz mono WAV.
Then run clone_check.py, align.py and voice_check.py on the result as for a recorded voice-over.
Only clone a voice you have the right to use."""
import argparse, json, os, re, shutil, subprocess, tempfile
import numpy as np, torch, torchaudio
from chatterbox.tts import ChatterboxTTS

ap = argparse.ArgumentParser()
ap.add_argument("script"); ap.add_argument("ref"); ap.add_argument("out")
ap.add_argument("--cache", default=None); ap.add_argument("--exaggeration", type=float, default=0.6)
ap.add_argument("--cfg", type=float, default=0.35); ap.add_argument("--temperature", type=float, default=0.8)
ap.add_argument("--gap", type=float, default=0.2); ap.add_argument("--para-gap", type=float, default=0.38)
ap.add_argument("--redo", default=""); ap.add_argument("--seed", type=int, default=7)
ap.add_argument("--takes", type=int, default=1); ap.add_argument("--say", default=None)
a = ap.parse_args()

def split_sentences(script_path):
    """(paragraph index, sentence) pairs; titles such as Mrs. do not end a sentence."""
    paras = [re.sub(r"\s+", " ", p).strip() for p in open(script_path, encoding="utf-8").read().split("\n\n") if p.strip()]
    out = []
    for i, p in enumerate(paras):
        for s in re.split(r"(?<!\bMr\.)(?<!\bMrs\.)(?<!\bMs\.)(?<!\bDr\.)(?<!\bSt\.)(?<=[.!?])\s+", p):
            if s.strip(): out.append((i, s.strip()))
    return out
sents = split_sentences(a.script)
say = json.load(open(a.say, encoding="utf-8")) if a.say else {}
def spoken(s):
    for k, v in say.items(): s = re.sub(rf"\b{re.escape(k)}\b", v, s)
    return s
cache = a.cache or os.path.splitext(a.out)[0] + "_sentences"
os.makedirs(cache, exist_ok=True)
redo = {int(x) for x in a.redo.split(",") if x.strip()}

with tempfile.TemporaryDirectory() as d:     # the model wants a WAV prompt
    ref = os.path.join(d, "ref.wav")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", a.ref, "-ac", "1", "-ar", "24000", ref], check=True)
    model = None
    for k, (_, s) in enumerate(sents):
        path, txt, text = os.path.join(cache, f"{k:03d}.wav"), os.path.join(cache, f"{k:03d}.txt"), spoken(s)
        same = os.path.exists(path) and os.path.exists(txt) and open(txt, encoding="utf-8").read() == text
        if same and k not in redo: continue
        if model is None:
            torch.set_num_threads(os.cpu_count() or 4)
            model = ChatterboxTTS.from_pretrained(device="cpu")
        takes = a.takes if k in redo else 1
        for t in range(1, takes + 1):
            torch.manual_seed(a.seed + k + (1000 * k + 7919 * t if k in redo else 0))
            wav = model.generate(text, audio_prompt_path=ref, exaggeration=a.exaggeration, cfg_weight=a.cfg, temperature=a.temperature)
            torchaudio.save(path if takes == 1 else os.path.join(cache, f"{k:03d}.t{t}.wav"), wav.cpu(), model.sr)
            print(f"{k:03d}{f'.t{t}' if takes > 1 else ''} {wav.shape[-1] / model.sr:5.2f}s  {text}", flush=True)
        if takes > 1: shutil.copyfile(os.path.join(cache, f"{k:03d}.t1.wav"), path)
        open(txt, "w", encoding="utf-8").write(text)

SR = 24000
out = []
for k, (pi, s) in enumerate(sents):
    w, sr = torchaudio.load(os.path.join(cache, f"{k:03d}.wav"))
    if sr != SR: w = torchaudio.functional.resample(w, sr, SR)
    x = w.mean(0).numpy()
    on = np.flatnonzero(np.abs(x) > 0.02)    # trim the model's own leading and trailing silence
    if len(on): x = x[max(0, on[0] - int(0.03 * SR)): on[-1] + int(0.06 * SR)]
    out.append(x.astype(np.float32))
    if k < len(sents) - 1:
        out.append(np.zeros(int((a.para_gap if sents[k + 1][0] != pi else a.gap) * SR), np.float32))
wav = np.concatenate(out)
wav = wav / max(1e-6, np.abs(wav).max()) * 0.89                     # peak at -1 dBFS
with tempfile.TemporaryDirectory() as d:
    tmp = os.path.join(d, "c.wav"); torchaudio.save(tmp, torch.from_numpy(wav)[None], SR)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", tmp, "-ar", "48000", "-ac", "1", a.out], check=True)
words = sum(len(s.split()) for _, s in sents); dur = len(wav) / SR
print(f"{a.out}: {dur:.1f} s, {len(sents)} sentences, {words} words, {words / dur * 60:.0f} words/min")
