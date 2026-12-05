# mes-videos

Vidéos verticales en 3D (three.js), rendues image par image avec Playwright et assemblées avec ffmpeg.

## Série « Conseil de vie »

- [`STYLE.md`](STYLE.md) : la bible de la série (style visuel, personnages, voix off, rythme, sous-titres, format).
- [`lib/`](lib/README.md) : le code réutilisable (personnages, décors, accessoires, caméra, sous-titres, voix, rendu).
- `episodes/<nom>/` : un épisode = `script.json` (voix off) + `scene.js` (mise en scène).
- `videos/` : les MP4. `videos/tests/` contient les rendus de test.

```bash
npm install                                          # three.js
bash lib/voice/setup.sh                              # voix off (Kokoro, voix française ff_siwis)
python3 lib/voice/narration.py episodes/test-style
node lib/render/render.mjs episodes/test-style       # Playwright doit être installé (npm i -g playwright)
bash lib/assemble.sh episodes/test-style videos/tests/test-style.mp4
```

## Vidéos test

- `videos/tests/test-style.mp4` : rendu test du style (5 s).
- `videos/test-roux.mp4` : test « roux » en 2 scènes (≈ 19 s), scènes séparées dans `videos/test-roux/`, épisodes `episodes/test-roux-1` et `episodes/test-roux-2`, contrôles dans `docs/test-roux/`.

## Autres essais

- `src/frigo-wifi/` → `videos/frigo-wifi.mp4` : premier test (mannequins en capsules, voix MBROLA).
