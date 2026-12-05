# Frigo wifi — vidéo test 3D (three.js)

Rendu : `videos/frigo-wifi.mp4` (1080x1920, 30 i/s, 8 s).

```bash
W=/chemin/de/travail && cd $W && npm i three           # three.js
apt-get install -y espeak-ng mbrola-fr1 mbrola-fr4      # synthèse vocale gratuite
python3 audio.py $W/build                               # voix.wav + timeline.json (mots, enveloppes)
NODE_PATH=$(npm root -g) node render.mjs $W/build $W/node_modules   # 240 PNG via Playwright
ffmpeg -framerate 30 -i $W/build/frames/f%04d.png -i $W/build/voix.wav \
  -c:v libx264 -crf 18 -pix_fmt yuv420p -c:a aac -t 8 videos/frigo-wifi.mp4
```

Voix : homme = MBROLA fr1, frigo = MBROLA fr4 grave + effet « vibration » (numpy).
