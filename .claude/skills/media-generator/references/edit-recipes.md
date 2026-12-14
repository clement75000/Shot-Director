# Cut recipes (ffmpeg)

All of these were run on this PC (ffmpeg from WinGet, on PATH). Log each render to a file and read
its end, rather than piping through `tail`, which hides ffmpeg errors:
`… > render.log 2>&1; echo "exit $?" >> render.log`. Finals use NVENC
(`-c:v h264_nvenc -preset p5 -cq 19 -bf 2`), tests `libx264 -preset veryfast`. Never encode while
recording.

## Approach

1. **Normalise** every source to one format, so joins and xfades work:
   `-vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x0E141B,fps=30,format=yuv420p,setsar=1" -af "aresample=48000,aformat=channel_layouts=stereo"`.
   A clip without sound gets one: `-f lavfi -i anullsrc=r=48000:cl=stereo -shortest`.
2. Cut each **beat** to its own file (`beats/NN-name.mp4`) with its zooms and graphics baked in.
3. **Join**: hard cuts with the concat demuxer (`-f concat -safe 0 -i list.txt -c copy`),
   transitions with xfade between neighbours.
4. **Logo**, then **narration** (`narrate.py mix`), then the **music** bed (only tracks the user
   supplies or names as licensed or royalty-free; never pick one off the web yourself).
5. **Check** (end of this file).

In and out points come from the timeline, `logs/director.shots.jsonl` and the contact sheets,
never from memory. A take's own start and end (t0/t1) are the cleanest cut points: the camera
switches there.

## Transitions

```sh
# A (length LA) → B with a 0.5 s zoom: offset = LA - 0.5
ffmpeg -i a.mp4 -i b.mp4 -filter_complex "[0:v][1:v]xfade=transition=zoomin:duration=0.5:offset=3.5[v];[0:a][1:a]acrossfade=d=0.5[a]" -map "[v]" -map "[a]" out.mp4
```

| Feel                   | xfade `transition=`                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| Clean product cut      | a hard cut (concat), `fade` 0.3 s, `fadeblack` between chapters                           |
| Zoom transition        | `zoomin` (0.4–0.6 s): from the panel's ▶ into the move it starts                          |
| Masking / reveal       | `circleopen`, `circleclose`, `radial`, `rectcrop`, `horzopen`, `vertopen`                 |
| Directional energy     | `smoothleft/right/up/down`, `slideleft`, `wipeleft` (match the camera's motion direction) |
| Brand sweep            | `wiperight` under a blue arc graphic (the logo's motion arc, `graphic.mjs`)               |
| Glitch accent (rarely) | `pixelize`, `hblur`, `squeezeh`                                                           |
| Impact cut             | a hard cut on the beat + 2 white frames (`color=white:d=0.067`) or a 6-frame punch-in     |

In a chain, each next offset is the output length so far minus the duration. Compute the offsets
in a script, not by hand. Camera-move transitions (match cut, whip, overtake wipe;
`shot-director.md`) beat any xfade: use one only when the cut needs it.

## Speed ramp and time

Stepped 1× → 2× → 4× → 2× → 1×, smooth enough at 30 fps. The ramp is silent: put music or a whoosh
over it, or crossfade the game sound back in afterwards.

```sh
ffmpeg -i b.mp4 -filter_complex "[0:v]split=5[s1][s2][s3][s4][s5];[s1]trim=0:1,setpts=PTS-STARTPTS[p1];[s2]trim=1:1.6,setpts=(PTS-STARTPTS)/2[p2];[s3]trim=1.6:3.2,setpts=(PTS-STARTPTS)/4[p3];[s4]trim=3.2:3.6,setpts=(PTS-STARTPTS)/2[p4];[s5]trim=3.6:4,setpts=PTS-STARTPTS[p5];[p1][p2][p3][p4][p5]concat=n=5:v=1:a=0,fps=30[v]" -map "[v]" -an ramp.mp4
```

Ramp B-roll only, never a panel interaction the viewer must follow. In a feature demo, keep the
take itself in real time at least once, because smoothness is the selling point. Slow motion
(×0.5) on a hero moment: `setpts=2*PTS,minterpolate=fps=30:mi_mode=blend` (`mci` smears propellers
and text). Time-lapse for taxi or a long turn: ×6–×12 with a `»×8` badge in a corner.

## Split view: panel | camera (the cause-effect shot)

The panel sits inside the sim picture, so crop it out of the same capture (find its box on a frame:
it is docked at the left by default) and put it beside the move:

```sh
ffmpeg -i raw/director.mp4 -filter_complex "color=c=0x0E141B:s=1920x1080:d=<len>[bg];[0:v]crop=<pw>:<ph>:<px>:<py>,scale=-2:900[p];[0:v]scale=1280:-2[s];[bg][s]overlay=600:(H-h)/2[t];[t][p]overlay=48:(H-h)/2,drawtext=fontfile='C\:/Windows/Fonts/segoeuib.ttf':text='THE PANEL':fontcolor=0x5CB2FF:fontsize=26:x=48:y=40,drawtext=fontfile='C\:/Windows/Fonts/segoeuib.ttf':text='THE SHOT':fontcolor=0x5CB2FF:fontsize=26:x=600:y=40[v]" -map "[v]" -map 0:a -t <len> split.mp4
```

The tested equal-halves layout: two 928 px pictures at x=24 and x=968, labels above them. Its
variant: the sim large with the panel as a framed card (`#2A3846` 3 px border via `pad`). Animate
the split in: start the sim full-frame, then scale it down over 0.4 s while the panel slides in
(`overlay` x with `t`, e.g. `x='if(lt(t,0.4),-600+648*t/0.4,48)'`). For pure B-roll, ask the
user to close the panel: takes keep playing with it closed.

## Punch-in zoom / callout (and the "focal length")

There's no field of view in takes (ADR-0006), so tighter framing is a crop. Zoom 1 → 1.6× over
0.6 s towards a point at (0.7, 0.4) of the frame:

```sh
-filter_complex "[0:v]crop=w='iw/(1+0.6*min(t/0.6\,1))':h='ih/(1+0.6*min(t/0.6\,1))':x='(iw-out_w)*0.7':y='(ih-out_h)*0.4',scale=1920:1080,setsar=1[z]"
```

Keep it ≤ 1.5× on 1080p footage (it softens). Record at 1440p or 4K when a beat needs more. A
static crop (`crop=…,scale=1920:1080`) is a "longer lens". A slow 1.0 → 1.1× creep adds life to a
held shot. A callout on a panel control: an HTML graphic (ring pulse + label) rendered with
`graphic.mjs`, overlaid at the click's time.

## Logo

```sh
-i .claude/skills/media-generator/brand/logo-1024.png -filter_complex "[1:v]scale=96:-1,format=rgba,colorchannelmixer=aa=0.92[lg];[0:v][lg]overlay=W-w-48:48"
```

Top-right by default (48 px margins at 1080p, 84–110 px wide), on every frame except the
intro and outro stings, which carry it large. Move it to the bottom-right
(`overlay=W-w-48:H-h-48`) when the top-right holds the subject or a callout. In vertical video,
keep it inside the safe band, never in the top 130 px. Never over the aircraft or the control the
beat is about: check a frame.

## Motion graphics

`node $K/scripts/graphic.mjs <page.html> <out.mov> [--size 1920x1080] [--dur s]` renders CSS
animations frame by frame (headless Edge) to a transparent QuickTime PNG. Overlay it at time T:

```sh
ffmpeg -i cut.mp4 -itsoffset T -i lt.mov -filter_complex "[0][1]overlay=eof_action=pass" …
```

Templates in `templates/`. Copy one per use, change the text, keep the brand (`brand/brand.md`):

- `lower-third.html`: a feature label or lower third (blue bar, dark box, wipe in and out, 3.7 s).
- `thumbnail.html`: the thumbnail layout (`references/thumbnails.md`).
- For a **chapter card**, an **intro/outro sting**, a **version banner** or a **transition sweep**,
  build from the lower third's vocabulary: a `#0E141B`→`#16202A` gradient, the blue accent, Segoe
  UI Black upper case, `cubic-bezier(.2,.8,.2,1)`, 0.3–0.6 s in and 0.3 s out. The intro sting:
  the logo's arc draws left to right (SVG `stroke-dashoffset`), the camera fades up, then
  "SHOT DIRECTOR" and the tagline. The outro: the logo, "Free · MSFS 2020 & 2024", where to get
  it, 4–6 s. Save new templates here when they turn out well.
- Read a frame of each graphic before you overlay it: `--png` keeps the frames, or render a still
  with `out.png --at <s>`.

## Vertical (Shorts / TikTok / Reels)

- Exterior: `crop=ih*9/16:ih:(iw-ow)*X:0,scale=1080:1920` (X = the aircraft's horizontal position,
  0–1). Check a frame with the aircraft inside. A wide aircraft in a side view needs the wider
  shot in a band over a blurred fill:
  `split[a][b];[a]scale=1080:-2[fg];[b]crop=ih*9/16:ih,scale=1080:1920,boxblur=20[bg];[bg][fg]overlay=0:(H-h)*0.6`.
- Stacked: the sim (1080×608) on top, the panel crop below, the logo under the panel.
- Captions burned in from `narration.srt`:
  `subtitles=narration.srt:force_style='FontName=Segoe UI Black,FontSize=16,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=3,Alignment=2,MarginV=420'`.
- Keep the text out of the top 130 px, the bottom 330 px and the right-hand buttons.

## Narration and sound

- `narrate.py mix` ducks the cut's sound under the voice (sidechain) and normalises the voice to
  −16 LUFS.
- Loudness per second, to check the ducking:
  `ffmpeg -i x.mp4 -af "asetnsamples=48000,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level" -f null - 2>&1 | grep -o "RMS_level=-[0-9.]*"`.
  Expect the voice around −18 dB and the game ~10 dB under it.
- YouTube master: about −14 LUFS integrated (`loudnorm=I=-14:TP=-1:LRA=11`, two-pass if it must
  be exact).
- Silences: `ffmpeg -i cut.mp4 -af silencedetect=noise=-45dB:d=2 -f null -`. A near-silent
  exterior (high orbit, crane) gets a bed: a few seconds of steady engine or wind from the same
  recording, looped with crossfades, ~10 dB under the normal level. Or music.
- Offline voice: Piper (`pip install piper-tts`, voices `en_US-hfc_female-medium`,
  `en_GB-cori-high`). It sounds less natural, so tell the user about the trade-off.

## Checks before hand-over

- Frames at every beat boundary, every graphic, every split and the logo in each layout: Read them.
- No static shot over 5 s: `-vf "select='gt(scene,0.3)',showinfo"` lists the cuts. Look at the
  gaps between them.
- No shot under ~1 s that nobody can read (a camera switch just inside a clip edge).
- Duration vs target. Audio: peaks < −1 dB, no silence over 2 s.
- Vertical: text and logo inside the platform's safe areas.
