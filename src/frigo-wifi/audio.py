"""Génère la voix off (espeak-ng + MBROLA), les timings mot par mot et
les enveloppes d'amplitude utilisées pour animer les bouches.

Usage : python3 audio.py <dossier_sortie>
"""
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
SR = 22050          # fréquence commune (fr1 est en 16 kHz, fr4 en 22 kHz)
FPS = 30
DURATION = 8.0

# Une voix par personnage.
#  - l'homme : MBROLA fr1 (voix masculine), débit naturel
#  - le frigo : MBROLA fr4, plus grave et plus lent, + effet « électroménager »
LINES = [
    dict(who="homme", start=0.55, voice="mb-fr1", speed=155, pitch=55,
         text="Quoi ? Tu veux mon téléphone ?",
         words=["Quoi ?", "Tu", "veux", "mon", "téléphone ?"]),
    dict(who="frigo", start=3.0, voice="mb-fr4", speed=105, pitch=22,
         text="Passe-moi ton mot de passe wifi.",
         words=["Passe-moi", "ton", "mot", "de", "passe", "wifi."]),
]


def synth(text, voice, speed, pitch, path):
    raw = path.with_suffix(".raw.wav")
    subprocess.run(["espeak-ng", "-v", voice, "-s", str(speed), "-p", str(pitch),
                    "-w", str(raw), text], check=True, stderr=subprocess.DEVNULL)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-ar", str(SR),
                    "-ac", "1", str(path)], check=True)
    with wave.open(str(path)) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return a.astype(np.float32) / 32768.0


def trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[idx[0]: idx[-1] + 1] if len(idx) else a


def fridge_fx(a):
    """Petit effet « frigo qui parle » : léger chorus métallique + ronronnement."""
    t = np.arange(len(a)) / SR
    d = int(0.012 * SR)
    delayed = np.concatenate([np.zeros(d), a[:-d]])
    mod = a * (1 + 0.18 * np.sin(2 * np.pi * 38 * t))        # vibration légère
    hum = 0.012 * np.sin(2 * np.pi * 60 * t) * (np.abs(a) > 0.02)
    return 0.75 * mod + 0.35 * delayed + hum


tmp = OUT / "tmp"
tmp.mkdir(exist_ok=True)
mix = np.zeros(int(DURATION * SR), dtype=np.float32)
n_frames = int(DURATION * FPS)
envelopes = {}
cues = []

for i, ln in enumerate(LINES):
    a = trim(synth(ln["text"], ln["voice"], ln["speed"], ln["pitch"], tmp / f"l{i}.wav"))
    if ln["who"] == "frigo":
        a = fridge_fx(a)
    a = 0.9 * a / np.max(np.abs(a))
    s = int(ln["start"] * SR)
    mix[s: s + len(a)] += a[: len(mix) - s]
    dur = len(a) / SR

    # Timings des mots : on synthétise chaque mot seul pour connaître son poids
    # relatif, puis on répartit la durée réelle de la phrase au prorata.
    weights = []
    for j, w in enumerate(ln["words"]):
        wa = trim(synth(w.strip("?.!"), ln["voice"], ln["speed"], ln["pitch"],
                        tmp / f"l{i}w{j}.wav"))
        weights.append(len(wa))
    weights = np.array(weights, dtype=float)
    bounds = np.concatenate([[0], np.cumsum(weights / weights.sum())]) * dur
    for j, w in enumerate(ln["words"]):
        cues.append(dict(who=ln["who"], word=w,
                         start=round(ln["start"] + bounds[j], 3),
                         end=round(ln["start"] + bounds[j + 1], 3)))
    print(f'{ln["who"]}: {ln["start"]:.2f}s -> {ln["start"] + dur:.2f}s')

    # Enveloppe RMS par image vidéo (0..1) pour animer la bouche du personnage.
    track = np.zeros_like(mix)
    track[s: s + len(a)] = a[: len(mix) - s]
    spf = SR // FPS
    env = np.array([np.sqrt(np.mean(track[k * spf:(k + 1) * spf] ** 2)) for k in range(n_frames)])
    env = np.clip(env / (env.max() + 1e-9) * 1.3, 0, 1)
    envelopes[ln["who"]] = [round(float(x), 3) for x in env]

mix = np.clip(mix, -1, 1)
with wave.open(str(OUT / "voix.wav"), "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())

(OUT / "timeline.json").write_text(json.dumps(
    dict(fps=FPS, duration=DURATION, cues=cues, envelopes=envelopes), ensure_ascii=False))
for c in cues:
    print(c)
