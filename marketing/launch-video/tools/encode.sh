#!/usr/bin/env bash
# Encodes captured frame folders (captures/bNN/) into assets/captures/bNN.mp4 (30 fps, near lossless H.264).
# b03, b07 and b12 get 0.4 s of cloned last frame so the cross-scene transitions have footage to dissolve over.
set -euo pipefail
cd "$(dirname "$0")/.."
enc() { # name inputArgs... 
  local out="assets/captures/$1.mp4"; shift
  ffmpeg -v error -y -framerate 30 "$@" -c:v libx264 -crf 13 -preset medium -pix_fmt yuv420p -g 15 -r 30 -movflags +faststart "$out"
}
for b in b01 b02 b04 b05 b06 b08 b09 b10 b11; do enc $b -i captures/$b/%05d.jpg; done
for b in b03 b07; do enc $b -i captures/$b/%05d.jpg -vf "tpad=stop_mode=clone:stop_duration=0.4"; done
# beat 12: 90 frames of the dashboard (chart, then scrolled to low stock), then 60 frames of the product editor with the live 3D preview
enc b12 -i captures/b12/%05d.jpg -framerate 30 -start_number 0 -i captures/b12e/%05d.jpg \
  -filter_complex "[0:v]trim=end_frame=90,setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=1,tpad=stop_mode=clone:stop_duration=0.4"
