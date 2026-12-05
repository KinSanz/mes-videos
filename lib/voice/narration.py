#!/usr/bin/env python3
"""Voix off « Conseil de vie » : un seul narrateur, sérieux, pince-sans-rire, débit lent.

Entrée : episodes/<nom>/script.json
  {
    "titre": "...",
    "plans": [ {"texte": "Voici Marc.", "avant": 0.35, "apres": 0.7}, ... ]   # une phrase = un plan
  }
Sortie : episodes/<nom>/build/narration.wav et build/timeline.json
  timeline = { fps, duration, shots: [{index, texte, start, end, voix_start, voix_end}], words: [{word, start, end, shot}] }

Synthèse : Kokoro-82M (ONNX) voix française ff_siwis (la meilleure voix FR libre accessible ici).
Synchronisation mot à mot : Kokoro ne donne pas de minutage ; on répartit la durée de la phrase
au prorata des phonèmes de chaque mot, puis on recale chaque frontière sur le creux d'énergie
le plus proche (±90 ms) de l'audio réel.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "kokoro"

VOIX = "ff_siwis"
VITESSE = 0.86          # débit lent
AVANT = 0.35            # silence avant chaque phrase (s)
APRES = 0.75            # pause après chaque phrase (s) — le gag visuel « respire »
FPS = 30


def load_kokoro():
    from kokoro_onnx import Kokoro
    if not (CACHE / "kokoro.onnx").exists():
        sys.exit("Modèle absent : lancez d'abord  bash lib/voice/setup.sh")
    return Kokoro(str(CACHE / "kokoro.onnx"), str(CACHE / "voices.npz"))


def words_of(text):
    # garde la ponctuation collée au mot (« Marc. » → un mot), et les apostrophes (« l'herbe »)
    return [w for w in re.split(r"\s+", text.strip()) if w and not re.fullmatch(r"[—–-]", w)]


def energy(a, sr, hop=0.01):
    n = int(sr * hop)
    frames = len(a) // n
    e = np.array([np.sqrt(np.mean(a[i * n:(i + 1) * n] ** 2)) for i in range(frames)])
    return e, hop


def align(kokoro, text, audio, sr):
    ws = words_of(text)
    weights = []
    for w in ws:
        clean = re.sub(r"[^\w'’-]", "", w)
        ph = kokoro.tokenizer.phonemize(clean, "fr-fr") if clean else ""
        weights.append(len(ph.replace(" ", "")) + 1.5)
    weights = np.array(weights, float)
    # bornes de la parole réelle
    e, hop = energy(audio, sr)
    thr = max(e.max() * 0.04, 1e-4)
    voiced = np.where(e > thr)[0]
    s0, s1 = (voiced[0] * hop, (voiced[-1] + 1) * hop) if len(voiced) else (0, len(audio) / sr)
    bounds = s0 + np.concatenate([[0], np.cumsum(weights / weights.sum())]) * (s1 - s0)
    # recalage des frontières internes sur un creux d'énergie
    smooth = np.convolve(e, np.ones(3) / 3, mode="same")
    # (fenêtre limitée à ±35 % de la durée estimée des mots voisins : un mot court ne disparaît jamais)
    est = bounds.copy()
    for i in range(1, len(bounds) - 1):
        left = 0.35 * (est[i] - est[i - 1]); right = 0.35 * (est[i + 1] - est[i])
        lo, hi = int((est[i] - min(left, 0.09)) / hop), int((est[i] + min(right, 0.09)) / hop) + 1
        lo, hi = max(lo, 0), min(hi, len(smooth) - 1)
        if hi > lo:
            bounds[i] = (lo + int(np.argmin(smooth[lo:hi]))) * hop
    # durée d'affichage minimale (lisibilité) : on prend le temps manquant sur les mots les plus longs
    d = np.diff(bounds)
    MIN = 0.16
    if d.sum() > MIN * len(d):
        for _ in range(10):
            short = d < MIN
            if not short.any():
                break
            need = (MIN - d[short]).sum()
            d[short] = MIN
            spare = np.where(~short, d - MIN, 0)
            d -= spare / max(spare.sum(), 1e-9) * need
    bounds = bounds[0] + np.concatenate([[0], np.cumsum(d)])
    return [(w, float(bounds[i]), float(bounds[i + 1])) for i, w in enumerate(ws)]


def main(ep_dir):
    ep = Path(ep_dir)
    script = json.loads((ep / "script.json").read_text())
    kokoro = load_kokoro()
    voix = script.get("voix", VOIX)
    vitesse = script.get("vitesse", VITESSE)
    out = []
    shots, words = [], []
    t = 0.0
    sr = 24000
    for i, plan in enumerate(script["plans"]):
        avant, apres = plan.get("avant", AVANT), plan.get("apres", APRES)
        a, sr = kokoro.create(plan["texte"], voice=voix, speed=plan.get("vitesse", vitesse), lang="fr-fr")
        a = a.astype(np.float32)
        start = t
        vs = t + avant
        for w, b0, b1 in align(kokoro, plan["texte"], a, sr):
            words.append({"word": w, "start": round(vs + b0, 3), "end": round(vs + b1, 3), "shot": i})
        out += [np.zeros(int(avant * sr), np.float32), a, np.zeros(int(apres * sr), np.float32)]
        t = vs + len(a) / sr + apres
        shots.append({"index": i, "texte": plan["texte"], "start": round(start, 3), "end": round(t, 3),
                      "voix_start": round(vs, 3), "voix_end": round(vs + len(a) / sr, 3)})
    # un mot reste affiché jusqu'au mot suivant de la même phrase ; le dernier tient 0,25 s de plus
    for k, w in enumerate(words):
        nxt = words[k + 1] if k + 1 < len(words) else None
        if nxt and nxt["shot"] == w["shot"]:
            w["end"] = nxt["start"]
        else:
            w["end"] = round(min(w["end"] + 0.25, shots[w["shot"]]["end"]), 3)
    audio = np.concatenate(out)
    audio = 0.89 * audio / max(1e-6, np.abs(audio).max())
    (ep / "build").mkdir(exist_ok=True)
    sf.write(ep / "build" / "narration.wav", audio, sr)
    duration = round(len(audio) / sr, 3)
    timeline = {"fps": FPS, "duration": duration, "voix": voix, "vitesse": vitesse, "shots": shots, "words": words}
    (ep / "build" / "timeline.json").write_text(json.dumps(timeline, ensure_ascii=False, indent=1))
    print(f"{ep.name} : {duration:.2f} s, {len(shots)} plans, {len(words)} mots")
    for s in shots:
        print(f"  plan {s['index']} {s['start']:6.2f} → {s['end']:6.2f}  {s['texte']}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage : python3 lib/voice/narration.py episodes/<nom>")
    main(sys.argv[1])
