#!/usr/bin/env bash
# Installe la voix off : Kokoro-82M (ONNX, Apache-2.0) + voix française « ff_siwis ».
# Le modèle est récupéré depuis le registre npm (paquet expo-kokoro), car huggingface.co
# est bloqué dans l'environnement de rendu. Rien n'est versionné : tout va dans .cache/kokoro.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="$ROOT/.cache/kokoro"
mkdir -p "$DEST"

pip install --quiet kokoro-onnx soundfile numpy

if [ ! -f "$DEST/kokoro.onnx" ] || [ ! -f "$DEST/voices.npz" ]; then
  TMP="$(mktemp -d)"
  URL="$(curl -s https://registry.npmjs.org/expo-kokoro/1.1.9 | python3 -c 'import json,sys;print(json.load(sys.stdin)["dist"]["tarball"])')"
  echo "Téléchargement de $URL"
  curl -sSfL "$URL" | tar xz -C "$TMP"
  cp "$TMP/package/build/kokoro-quantized.onnx" "$DEST/kokoro.onnx"
  python3 - "$TMP/package/build/voices" "$DEST/voices.npz" <<'EOF'
import sys, glob, os, numpy as np
src, out = sys.argv[1], sys.argv[2]
v = {os.path.basename(p)[:-4]: np.fromfile(p, dtype=np.float32).reshape(-1, 1, 256) for p in glob.glob(src + "/*.bin")}
np.savez(out, **v)
print("voix :", len(v), "dont ff_siwis" if "ff_siwis" in v else "SANS ff_siwis")
EOF
  rm -rf "$TMP"
fi
echo "OK : $DEST"
