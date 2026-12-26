# Welcome page media (#442)

## Footage on the page (recut 2026-12-25)

All footage is from one U.S. government work, public domain:
[DVIDS 1013363](https://www.dvidshub.net/video/1013363/), "Urban Search and
Rescue teams continue the search for survivors". Real earthquake response, La
Guaira, Venezuela, 2026, U.S. Department of State. Usage terms:
https://www.dvidshub.net/about/copyright (no endorsement implied).

| File | Source time | Content |
|---|---|---|
| `hero-void.mp4`, `hero-void-portrait.mp4` | 593.35 to 597.6 s, half speed | A rescuer goes under a slab into the void |
| `hero-void.jpg`, `hero-void-portrait.jpg`, `og.jpg` | 593.8 s | Stills of the same shot |
| `close-handler.mp4` | 17.5 to 23.5 s, plays once | Dog handler on the street |
| `close-handler.jpg` | 22.5 s | Still of the same shot |

Rules for a recut: real incidents only, no visible casualties, no hazmat, no rope
rescue. Do not use 24 s and later in this source: people in hazmat suits show.

The department patch and the helmet name on the hero rescuer are blurred (Alex,
2026-12-25). Keep the blur in any recut.

Source file: H.264, 1984x1116, 59.94 fps, 656.5 s, saved as `src.mp4`.

1. Make the blur filter: `python3 mkblur.py`

```python
D=1/7
P=[(90,110),(94,105),(97,104),(103,102),(118,100),(137,92),(148,85),(160,83),(163,78),(162,77),(157,77),(147,78),(137,78),(125,78),(120,75),(115,72)]
N=[(138,60),(137,57),(140,57),(150,53),(167,47),(183,39),(193,32),(208,30),(213,24),(212,20),(206,20),(197,18),(187,20),(175,20),(162,20),(155,20),(150,18)]
def ex(v,o,half):
    p=[o+a-half for a in v]; e=f"{p[-1]:.1f}"
    for i in range(len(p)-2,-1,-1): e=f"if(lt(t,{(i+1)*D:.4f}),{p[i]:.1f}+({p[i+1]-p[i]:.1f})*(t-{i*D:.4f})/{D:.4f},{e})"
    return "'"+e+"'"
def blur(src,dst,pts,W,H,s,n):
    x,y=ex([a for a,_ in pts],900,W/2),ex([b for _,b in pts],460,H/2)
    return (f"{src}split[bg{n}][p{n}];[p{n}]crop={W}:{H}:x={x}:y={y},gblur=sigma={s}:steps=3,format=yuva444p,"
     f"geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*clip((1-hypot((X-W/2)/(W/2),(Y-H/2)/(H/2)))*4,0,1)'[b{n}];"
     f"[bg{n}][b{n}]overlay=x={x}:y={y}:eval=frame:format=yuv444{dst}")
open('blur.txt','w').write("[0:v]setpts=PTS-STARTPTS[s];"+blur("[s]","[m]",P,170,96,14,1)+";"+blur("[m]","[f]",N,80,48,7,2)+";[f]format=yuv420p[v]")
```

2. Apply it:
   `ffmpeg -ss 593.35 -t 4.25 -i src.mp4 -/filter_complex blur.txt -map "[v]" -an -c:v libx264 -crf 10 tr/blurred.mp4`
3. Encode `hero` and `portrait`:

```bash
#!/bin/bash
# usage: encode2.sh hero|portrait  (tr/blurred.mp4 = source 593.35 s + 4.25 s with the jacket patch and helmet name blurred, see mkblur.py)
set -e
G="hue=s=0.5,curves=all='0/0 0.25/0.22 0.6/0.55 1/0.88'"
case $1 in
 hero) C="crop=1500:844:0:150,scale=1600:900:flags=lanczos"; O=hero-void;;
 portrait) C="crop=660:1000:690:0,scale=720:1090:flags=lanczos"; O=hero-void-portrait;;
esac
ffmpeg -v error -y -i tr/blurred.mp4 -filter_complex "[0:v]$C,$G,setpts=2*(PTS-STARTPTS),fps=30,split=3[a][b][c];[a]trim=0.8:7.6,setpts=PTS-STARTPTS[m];[b]trim=7.6:8.4,setpts=PTS-STARTPTS[t];[c]trim=0:0.8,setpts=PTS-STARTPTS[h];[t][h]blend=all_expr='A*(1-T/0.8)+B*(T/0.8)'[x];[m][x]concat=n=2:v=1[v]" -map "[v]" -an -c:v libx264 -preset slow -pix_fmt yuv420p -movflags +faststart -crf 27 out/$O.mp4
ffmpeg -v error -y -ss 0.45 -i tr/blurred.mp4 -frames:v 1 -vf "$C,$G" -q:v 4 out/$O.jpg
```

4. Encode the close: `ffmpeg -ss 17.5 -t 6 -i src.mp4 -vf "scale=1600:900:flags=lanczos,$G,fps=30" -an -c:v libx264 -preset slow -pix_fmt yuv420p -movflags +faststart -crf 27 close-handler.mp4`

`og.jpg` is `hero-void.jpg` scaled to 1200x675 and cropped to 1200x630.

## Strut film (2026-12-26)

Our own 3D models of an LS 304, a rig compartment, a miter saw and a wood post, made in Blender
5.3 for this page. No third-party pictures or models are in them. The strut stands shaft down with
both bases attached, and the collar follows the tube in steps, as in Paratech's LongShore
application manual (2-3, vertical shores). The bases follow Paratech's product pictures,
with a blank label. The wood post is in place before the collar moves on the way out: keep
it, because the film must not show a strut that leaves an opening with no support.

The saw is a 15 inch miter saw with no brand. That size cuts a 6x6 in one pass (a trade review
measured 5 3/4 inches square: proremodeler.com, "Pro's Picks: Hitachi 15 inch Miter Saw", 2019). A 12 inch saw
must flip the post. The blade stays square to the post, with its guard on (Alex).

| File | Content |
|---|---|
| `film.mp4` | Three struts leave the rig, one is measured for, set and locked, the saw cuts the post, wood takes over, all three return |
| `film.jpg` | The frame with the collar seated, shown until the film plays |

Source and full recipe: `scripts/welcome-scenes/render.sh` (about 100 minutes on an M2).
The seconds in `data-at` and `data-count` in `welcome.html` follow this film. Change both together.

## Sizing tool pictures (2026-12-26)

`tool/*.webp` are parts from the same Blender file (`scene.py`, shot `tool`): two backgrounds, two
footers, two headers with the slab, one threaded shaft on its base, and one tube for each
of LS 203, 304, 406 and 610. The camera has no perspective, so `welcome-tool.ts` moves the parts
and each 1/8 inch stays true to scale. `src/app/welcome-tool-parts.json` holds the size and place of each part
in inches, and `scene.py` writes it. The tube (3.5 in), the shaft (3 in) and the place of
the labels follow Paratech's "Struts and Extensions" brochure. `welcome.test.ts` fails if the engine
picks a strut that has no part here.

## App pictures

`app-*.jpg` are the real v4 app with demo data. `app-find.jpg` is a capture from
2026-12-25. The other six are crops of `docs/manual-assets/v4-*.png` (staged incident
"Cascade Building Fire", 54-inch opening).
