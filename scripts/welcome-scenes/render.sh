#!/bin/bash
# Renders and encodes the welcome page film. About 70 minutes on an M2.
# usage: render.sh <work folder> [encode]   then copy <work folder>/out/* to public/media/welcome/
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); W=$1; mkdir -p "$W/out"
BLENDER=${BLENDER:-$HOME/Applications/Blender.app/Contents/MacOS/Blender}
shot() { mkdir -p "$W/$1"; "$BLENDER" -b --factory-startup --python-exit-code 1 -P "$HERE/scene.py" -- "$1" "$W/$1/" 100 40 > "$W/$1.log"; }
if [ "${2:-}" != encode ]; then shot filmrig; shot filmset; fi
[ "$(ls "$W/filmrig" | wc -l)" -eq 82 ] && [ "$(ls "$W/filmset" | wc -l)" -eq 366 ]
# out, set and return, back in. Three blended frames hide each join, where the strut fills the picture.
ffmpeg -v error -y -framerate 24 -i "$W/filmrig/%04d.png" -framerate 24 -i "$W/filmset/%04d.png" -framerate 24 -i "$W/filmrig/%04d.png" -filter_complex \
  "[2]reverse[c];[0][1]xfade=duration=0.125:offset=3.2917[a];[a][c]xfade=duration=0.125:offset=18.4167,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -an -c:v libx264 -preset slow -crf 24 -movflags +faststart "$W/out/film.mp4"
ffmpeg -v error -y -i "$W/filmset/0222.png" -q:v 3 "$W/out/film.jpg"
ls -la "$W/out"
