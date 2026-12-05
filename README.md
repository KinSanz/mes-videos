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

## Autres essais

- `src/frigo-wifi/` → `videos/frigo-wifi.mp4` : premier test (mannequins en capsules, voix MBROLA).
