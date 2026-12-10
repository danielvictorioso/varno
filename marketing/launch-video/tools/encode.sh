#!/usr/bin/env bash
# Encodes captured frame folders (captures/cNN/) into assets/captures/cNN.mp4 (30 fps H.264, 2x device scale, keyframe every 15 frames).
# Also writes one blurred still per clip (assets/captures/cNN-ghost.jpg) used as the blurred neighbouring panel.
# Usage: tools/encode.sh [clip ...]   (default: every folder in captures/)
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p assets/captures
clips=("$@")
if [ ${#clips[@]} -eq 0 ]; then for d in captures/c*/; do clips+=("$(basename "$d")"); done; fi
for c in "${clips[@]}"; do
  n=$(ls captures/$c | wc -l)
  ffmpeg -v error -y -framerate 30 -i captures/$c/%05d.jpg -c:v libx264 -crf 17 -preset medium -pix_fmt yuv420p -g 15 -r 30 -movflags +faststart assets/captures/$c.mp4
  mid=$((n / 2))
  ffmpeg -v error -y -i captures/$c/$(printf %05d $mid).jpg -vf "scale=960:-2,gblur=sigma=14" -q:v 4 assets/captures/$c-ghost.jpg
  echo "$c: $n frames, $(du -h assets/captures/$c.mp4 | cut -f1)"
done
