#!/bin/bash
# Renders and encodes the welcome page film and the parts of the sizing tool. About 100 minutes on an M2.
# usage: render.sh <work folder> [encode]
# then copy <work folder>/out/film.* and out/tool to public/media/welcome/, and out/welcome-tool-parts.json to src/app/
# Needs ffmpeg and cwebp (brew install ffmpeg webp).
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); W=$1; mkdir -p "$W/out/tool"
BLENDER=${BLENDER:-$HOME/Applications/Blender.app/Contents/MacOS/Blender}
shot() { mkdir -p "$W/$1"; "$BLENDER" -b --factory-startup --python-exit-code 1 -P "$HERE/scene.py" -- "$1" "$W/$1/" 100 "$2" > "$W/$1.log"; }
if [ "${2:-}" != encode ]; then shot filmrig 40; shot filmset 40; shot filmwipe 40; shot filmsaw 40; shot tool 128; fi
n() { find "$W/$1" -name '*.png' | wc -l; }
[ "$(n filmrig)" -eq 82 ] && [ "$(n filmset)" -eq 366 ] && [ "$(n filmwipe)" -eq 16 ] && [ "$(n filmsaw)" -eq 126 ]
# out, set, saw, wood shore and return, back in. Three blended frames hide each join, where the strut
# or the post fills the picture. The set stops after frame 222, and goes on from 223 after the saw.
frames() { echo "-framerate 24 -start_number $2 -i $W/$1/%04d.png"; }
# shellcheck disable=SC2046 # the work folder must have no spaces in its name
ffmpeg -v error -y $(frames filmrig 1) $(frames filmset 1) $(frames filmwipe 1) $(frames filmsaw 1) $(frames filmwipe 9) $(frames filmset 223) $(frames filmrig 1) -filter_complex \
  "[1]trim=end_frame=222[s1];[2]trim=end_frame=8[w1];[s1][w1]concat,fps=24[b];[4][5]concat,fps=24[d];[6]reverse[e];\
[0][b]xfade=duration=0.125:offset=3.2917[x];[x][3]xfade=duration=0.125:offset=12.75[y];[y][d]xfade=duration=0.125:offset=17.875[z];\
[z][e]xfade=duration=0.125:offset=24.0833,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -an -c:v libx264 -preset slow -crf 24 -movflags +faststart "$W/out/film.mp4"
ffmpeg -v error -y -i "$W/filmset/0222.png" -q:v 3 "$W/out/film.jpg"
for f in "$W"/tool/*.png; do p=$(basename "$f" .png); [ "$p" = check ] || cwebp -quiet -q 82 -m 6 "$f" -o "$W/out/tool/$p.webp"; done
cp "$W/tool/parts.json" "$W/out/welcome-tool-parts.json"
ls -la "$W/out" "$W/out/tool"
