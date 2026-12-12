"""voice_similarity.py <reference> <candidate> [<candidate> ...]
How close each candidate voice is to the reference speaker: cosine similarity of speaker embeddings (Chatterbox's
voice encoder; run with .venv-clone/bin/python). Same speaker is usually above about 0.8, different speakers below about
0.65. Long files are judged on 8-second windows, averaged."""
import sys, subprocess, tempfile, os
import numpy as np, soundfile as sf
from huggingface_hub import hf_hub_download
from safetensors.torch import load_file
from chatterbox.models.voice_encoder import VoiceEncoder

def load16(p):
    with tempfile.TemporaryDirectory() as d:
        o = os.path.join(d, "a.wav"); subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", p, "-ac", "1", "-ar", "16000", o], check=True)
        x, _ = sf.read(o, dtype="float32")
    return x

ve = VoiceEncoder()  # only the speaker encoder, not the whole voice model
ve.load_state_dict(load_file(hf_hub_download(repo_id="ResembleAI/chatterbox", filename="ve.safetensors")))
ve.eval()
def embed(x):
    W = 16000 * 8
    parts = [x[i:i + W] for i in range(0, max(1, len(x) - W // 2), W)] or [x]
    e = ve.embeds_from_wavs([p for p in parts if len(p) > 16000 * 2], sample_rate=16000, as_spk=True)
    return e / np.linalg.norm(e)
ref = embed(load16(sys.argv[1]))
for c in sys.argv[2:]:
    print(f"{float(np.dot(ref, embed(load16(c)))):.3f}  {c}")
