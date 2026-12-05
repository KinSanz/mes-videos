#!/usr/bin/env bash
# Assemble les images + la voix off en MP4 vertical 1080x1920, 30 i/s, H.264 + AAC, volume normalisé.
#   bash lib/assemble.sh episodes/<nom> videos/<nom>.mp4 [durée_max_en_s]
set -euo pipefail
EP="${1%/}"; OUT="$2"; MAX="${3:-}"
FPS=$(python3 -c "import json;print(json.load(open('$EP/build/timeline.json'))['fps'])")
DUR=$(python3 -c "import json;print(json.load(open('$EP/build/timeline.json'))['duration'])")
[ -n "$MAX" ] && DUR=$(python3 -c "print(min($DUR,$MAX))")
mkdir -p "$(dirname "$OUT")"
ffmpeg -y -v error -framerate "$FPS" -i "$EP/build/frames/f%04d.png" -i "$EP/build/narration.wav" \
  -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high \
  -af "loudnorm=I=-16:TP=-1.5:LRA=11,apad" -c:a aac -b:a 192k -ar 48000 \
  -t "$DUR" -movflags +faststart "$OUT"
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate:format=duration -of compact "$OUT"
