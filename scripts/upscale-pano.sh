#!/bin/sh
# Gera os panoramas HD: ver scripts/upscale-pano.mjs. Uso: scripts/upscale-pano.sh <realesrgan-ncnn-vulkan> [filtro]
set -e
BIN="$1"; FILTER="$2"; WORK="${WORK:-work/upscale}"
[ -x "$BIN" ] || { echo "Indique o executável realesrgan-ncnn-vulkan."; exit 1; }
MODELS="$(cd "$(dirname "$BIN")" && pwd)/models"
node scripts/upscale-pano.mjs prep "$WORK" $FILTER
# O Real-ESRGAN rebenta (segfault) com caminhos longos ou com espaços: corre dentro de $WORK, com nomes curtos e relativos
# (os modelos são lidos através de uma ligação "models" dentro de $WORK).
ln -sfn "$MODELS" "$WORK/models"
BIN="$(cd "$(dirname "$BIN")" && pwd)/$(basename "$BIN")"
( cd "$WORK" && for f in [0-9]*.png; do
  case "$f" in *-x4.png) continue;; esac
  out="${f%.png}-x4.png"; [ -f "$out" ] && continue
  "$BIN" -i "$f" -o "$out" -n realesrgan-x4plus -m models >/dev/null 2>&1
  echo "ampliada: $f"
done )
node scripts/upscale-pano.mjs finish "$WORK"
