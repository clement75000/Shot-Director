"""A teaser or showcase cut from a list of beats (references/editing.md, edit-recipes.md).

Copy to out/media/<project>/<cut>/build.py, edit RAW, BEATS, NAMES, TEXTS and the cards, then from
the repo root:  python -I out/media/<project>/<cut>/build.py [gfx|beats|join|all]

gfx: titles (transparent .mov), intro and outro cards (animated part as PNGs, held and faded).
beats: one file per beat (crop the Dev Mode bar or punch in on the panel, blur the airline name,
the take label, 40 ms audio fades), plus the intro and outro with the neighbouring shot's sound.
join: concat, overlay the titles, loudnorm, NVENC -> <project>/<cut>.mp4 and <cut>/timeline.json.
This is the build of the 2026-12-14 showcase teaser (A32NX), kept as the worked example.
"""
import json
import os
import subprocess
import sys

T = os.path.dirname(os.path.abspath(__file__))  # this cut's folder
P = os.path.dirname(T)                          # the project
ROOT = os.path.abspath(os.path.join(P, "..", "..", ".."))
OUT = os.path.join(P, os.path.basename(T) + ".mp4")
K = os.path.join(ROOT, ".claude", "skills", "media-generator")
RAW = {k: os.path.join(P, "raw", v) for k, v in {
    "A": "shotlist-A-parked.mp4", "P": "panel-A.mp4", "B": "shotlist-B-departure.mp4",
    "W": "shotlist-W-windows.mp4", "X": "shotlist-X-extcams.mp4", "T": "shotlist-T-travelling-day.mp4"}.items()}

# (source, in, duration, framing). full: crop the Dev Mode bar; panel: punch-in on the panel (1.29x);
# pfull: the whole frame with the panel (airline name blurred).
BEATS = [
    # hook montage (each within its take's own start and end: logs/*.shots.jsonl)
    ("T", 99.0, 9.0, "full"),    # gear belly, day (T7 98.2-110.2)
    ("T", 43.0, 10.0, "full"),   # head-on pass (T3 39.5-53.5)
    ("X", 41.2, 7.6, "full"),    # engine fan, then the take cuts to the next exterior cam
    ("B", 205.5, 10.0, "full"),  # takeoff chase, sunset (B4 202.0-216.1)
    ("T", 57.0, 9.0, "full"),    # low hang (T4 54.6-66.7)
    # no hands on the camera
    ("B", 247.0, 10.0, "full"),  # high orbit over the airport, sunset (B7 243.6-263.6)
    # one click: Play gate orbit -> the orbit
    ("P", 16.4, 5.2, "panel"),   # click at 17.64, then the panel shows it playing
    ("A", 24.6, 9.2, "full"),    # gate orbit (A2 24.4-48.5; behind the jet bridge and a building at 34.5-36)
    # ready-made moves
    ("A", 9.0, 4.4, "full"),     # crane reveal (A1 5.1-21.2)
    ("A", 75.0, 4.0, "full"),    # engine (A4 72.8-84.8)
    ("A", 104.0, 4.0, "full"),   # walk-around (A5 87.9-173.0)
    ("A", 55.0, 4.4, "full"),    # high arc over the apron (A3 51.6-69.6)
    ("B", 231.5, 6.0, "full"),   # air flyby, sunset (B6 230.4-242.4)
    # window seat / their own cameras
    ("W", 18.0, 4.0, "full"),    # window over the engine (cam 17.1-23.1)
    ("W", 67.0, 4.4, "full"),    # left wing (the shipped Wing view, W3 65.5-79.5)
    ("X", 29.3, 3.6, "full"),    # tail fin cam (29.1-33.1)
    # shape your own
    ("P", 37.8, 8.8, "panel"),   # height then distance climbs, the guard appears
    ("P", 57.0, 6.8, "pfull"),   # live preview in the sim
    # share in one line
    ("P", 84.6, 8.0, "panel"),   # Share (84.97) -> SD1 code -> Copy (90.0)
    # hero
    ("B", 296.0, 7.2, "full"),   # tail chase over the clouds, sunset (B10 293.1-307.1)
    ("T", 85.0, 6.0, "full"),    # side arc, sun glint (T6 83.0-97.1)
    ("B", 267.0, 6.0, "full"),   # head-on pass, sunset (B8 264.7-278.8)
    ("T", 23.0, 8.0, "full"),    # high orbit, day (T2 18.3-38.3)
]
STING = 6.0   # outro card
INTRO = 5.0   # intro card
TEXT_DUR = 3.6

# the take on screen, per beat (None: a panel shot). Names are the presets' titles.
NAMES = ["Gear and belly", "Head-on pass", "Exterior cams", "Take-off", "Low hang",
         "High orbit", None, "Gate orbit",
         "Crane reveal", "Engine", "Walk-around", "High arc", "Air flyby",
         "Seats & windows", "Wing view", "Exterior cams",
         None, None, None,
         "Tail chase", "Side arc", "Head-on pass", "High orbit"]
FONT = "C\\:/Windows/Fonts/segoeuib.ttf"


def label(name, dur):
    a = f"alpha='min(1,max(0,(t-0.15)/0.3))*min(1,max(0,({dur}-t)/0.25))'"
    return (f",drawtext=fontfile='{FONT}':text='{name}':fontsize=38:fontcolor=0xEEF3F7:{a}"
            f":box=1:boxcolor=0x0E141B@0.72:boxborderw=16|22:x=w-tw-70:y=h-th-80"
            f",drawtext=fontfile='{FONT}':text='TAKE':fontsize=22:fontcolor=0x5CB2FF:{a}"
            f":x=w-tw-70:y=h-80-38-16-34")

# text overlays: (beat index it starts on, offset in that beat, kicker, line)
TEXTS = [
    (5, 0.4, "Shot Director", "No hands on the camera."),
    (6, 0.2, "Play", "One click."),
    (8, 0.2, "20 ready-made takes", "Gate. Taxi. Takeoff. Flight."),
    (13, 0.2, "Inside too", "The window seat."),
    (16, 0.2, "Shape", "Make your own."),
    (18, 0.2, "Share", "One line of text."),
]

BLUR = "[0:v]split[m][c];[c]crop=96:26:1458:223,boxblur=luma_radius=8:luma_power=2:chroma_radius=5:chroma_power=2[b];[m][b]overlay=1458:223"
FRAME = {
    "full": "crop=1880:1058:20:22,scale=1920:1080",
    "panel": "crop=1493:840:407:162,scale=1920:1080",
    "pfull": "crop=1880:1058:20:22,scale=1920:1080",
}


def run(args, log):
    with open(log, "w", encoding="utf-8") as f:
        r = subprocess.run(args, stdout=f, stderr=subprocess.STDOUT)
    if r.returncode:
        print(open(log, encoding="utf-8").read()[-2000:])
        sys.exit(f"failed: {log}")


KICKER = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:transparent;width:1920px;height:1080px;overflow:hidden}
.lt{position:absolute;left:110px;bottom:120px;font-family:'Segoe UI',sans-serif}
.bar{position:absolute;left:0;top:16px;bottom:24px;width:8px;background:#5cb2ff;transform-origin:top;animation:bar 3.6s linear both}
.in{margin-left:22px;padding:10px 40px 18px 8px;text-shadow:0 2px 14px rgba(0,0,0,.6);animation:wipe 3.6s linear both}
.k{color:#5cb2ff;font-weight:700;font-size:28px;letter-spacing:4px;text-transform:uppercase}
.t{color:#eef3f7;font-weight:900;font-size:76px;line-height:1.02;margin-top:4px}
@keyframes bar{0%{transform:scaleY(0);animation-timing-function:cubic-bezier(.2,.8,.2,1)}10%{transform:scaleY(1)}92%{transform:scaleY(1);animation-timing-function:ease-in}100%{transform:scaleY(0)}}
@keyframes wipe{0%{clip-path:inset(0 100% 0 0);animation-timing-function:cubic-bezier(.2,.8,.2,1)}17%{clip-path:inset(0 0 0 0)}91%{clip-path:inset(0 0 0 0);animation-timing-function:ease-in}100%{clip-path:inset(0 0 0 100%)}}
</style></head><body><div class="lt"><div class="bar"></div><div class="in"><div class="k">%K%</div><div class="t">%T%</div></div></div></body></html>"""

CARD_CSS = """html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:radial-gradient(ellipse at 50% 42%,#1d2b38 0%,#0e141b 72%);font-family:'Segoe UI',sans-serif}
.c{position:absolute;left:0;right:0;text-align:center}
img{width:220px;height:220px;animation:fade .8s ease-out both}
.k{color:#5cb2ff;font-weight:700;font-size:36px;letter-spacing:12px;text-transform:uppercase;animation:fade .8s .3s ease-out both}
.n{color:#eef3f7;font-weight:900;font-size:130px;letter-spacing:6px;margin-top:20px;text-shadow:0 4px 30px rgba(0,0,0,.5);animation:fade .8s .5s ease-out both}
.g{color:#5cb2ff;font-weight:700;font-size:46px;letter-spacing:2px;margin-top:6px;animation:fade .8s .8s ease-out both}
.rule{width:420px;height:4px;margin:34px auto 0;background:#5cb2ff;border-radius:2px;animation:fade .8s 1s ease-out both}
.s{color:#eef3f7;font-weight:800;font-size:56px;margin-top:30px;animation:fade .8s 1.1s ease-out both}
.f{color:#9fb0be;font-weight:600;font-size:30px;letter-spacing:4px;text-transform:uppercase;margin-top:16px;animation:fade .8s 1.3s ease-out both}
.d{position:absolute;left:0;right:0;bottom:46px;text-align:center;color:#6d7e8c;font-size:20px;animation:fade .8s 1.3s ease-out both}
@keyframes fade{from{opacity:0}}"""

INTRO_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>%CSS%</style></head><body>
<div class="c" style="top:235px"><img src="%LOGO%"><div class="k" style="margin-top:36px">Introducing</div>
<div class="n" style="margin-top:4px">SHOT DIRECTOR</div><div class="g">Cinematic camera moves for MSFS 2020 &amp; 2024</div></div></body></html>"""

STING_HTML = """<!doctype html><html><head><meta charset="utf-8"><style>%CSS%</style></head><body>
<div class="c" style="top:215px"><img src="%LOGO%"><div class="n">SHOT DIRECTOR</div><div class="g">A film crew in your toolbar.</div>
<div class="rule"></div><div class="s">Soon on flightsim.to</div><div class="f">Free · MSFS 2020 &amp; 2024</div></div>
<div class="d">Filmed on the FlyByWire A32NX in Microsoft Flight Simulator. Not affiliated with Microsoft or Asobo Studio.</div></body></html>"""


assert len(NAMES) == len(BEATS)


def gfx():
    g = os.path.join(T, "gfx")
    os.makedirs(g, exist_ok=True)
    for i, (_, _, k, t) in enumerate(TEXTS):
        if os.path.exists(os.path.join(g, f"text{i}.mov")) and "--force" not in sys.argv:
            continue
        page = os.path.join(g, f"text{i}.html")
        open(page, "w", encoding="utf-8").write(KICKER.replace("%K%", k).replace("%T%", t))
        run(["node", os.path.join(K, "scripts", "graphic.mjs"), page, os.path.join(g, f"text{i}.mov"), "--dur", str(TEXT_DUR)],
            os.path.join(g, f"text{i}.log"))
        run(["node", os.path.join(K, "scripts", "graphic.mjs"), page, os.path.join(g, f"text{i}.png"), "--size", "1920x1080", "--at", "1.2"],
            os.path.join(g, f"text{i}-png.log"))
    import base64
    logo = "data:image/png;base64," + base64.b64encode(open(os.path.join(K, "brand", "logo-1024.png"), "rb").read()).decode()
    for name, html, dur in (("intro", INTRO_HTML, INTRO), ("sting", STING_HTML, STING)):
        page = os.path.join(g, f"{name}.html")
        open(page, "w", encoding="utf-8").write(html.replace("%CSS%", CARD_CSS).replace("%LOGO%", logo))
        # the capture slows down with the frame count: render only the animated 2.1 s, then hold it
        run(["node", os.path.join(K, "scripts", "graphic.mjs"), page, os.path.join(g, f"{name}.mov"), "--dur", "2.1", "--png"],
            os.path.join(g, f"{name}.log"))
        run(["ffmpeg", "-y", "-framerate", "30", "-i", os.path.join(g, name, "f%05d.png"), "-vf",
             f"tpad=stop_mode=clone:stop_duration={dur},fade=t=out:st={dur - 0.45}:d=0.45,format=yuv420p",
             "-t", str(dur), "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", os.path.join(g, f"{name}.mp4")],
            os.path.join(g, f"{name}-enc.log"))


def beats():
    b = os.path.join(T, "beats")
    os.makedirs(b, exist_ok=True)
    for i, (src, t_in, dur, kind) in enumerate(BEATS):
        pre = BLUR + "," if src == "P" else "[0:v]"
        fade = f"afade=t=in:d=0.04,afade=t=out:st={dur - 0.04:.2f}:d=0.04"
        lab = label(NAMES[i], dur) if NAMES[i] else ""
        vf = f"{pre}{FRAME[kind]}{lab},fps=30,format=yuv420p,setsar=1[v];[0:a]aresample=48000,aformat=channel_layouts=stereo,{fade}[a]"
        run(["ffmpeg", "-y", "-ss", f"{t_in}", "-t", f"{dur}", "-i", RAW[src], "-filter_complex", vf,
             "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
             "-c:a", "aac", "-b:a", "192k", os.path.join(b, f"{i:02}.mp4")], os.path.join(b, f"{i:02}.log"))
    # the intro card: the engines of the first shot's lead-in fading up under it
    src, t_in, _, _ = BEATS[0]
    run(["ffmpeg", "-y", "-i", os.path.join(T, "gfx", "intro.mp4"), "-ss", f"{t_in - INTRO}", "-t", f"{INTRO}", "-i", RAW[src],
         "-filter_complex", f"[0:v]fps=30,format=yuv420p,setsar=1[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d={INTRO - 0.3}[a]",
         "-map", "[v]", "-map", "[a]", "-t", f"{INTRO}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
         "-c:a", "aac", "-b:a", "192k", os.path.join(b, "00-intro.mp4")], os.path.join(b, "00-intro.log"))
    # the sting: its own picture, the last shot's sound tail fading out under it
    src, t_in, dur, _ = BEATS[-1]
    run(["ffmpeg", "-y", "-i", os.path.join(T, "gfx", "sting.mp4"), "-ss", f"{t_in + dur}", "-t", f"{STING}", "-i", RAW[src],
         "-filter_complex", f"[0:v]fps=30,format=yuv420p,setsar=1[v];[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=out:st=0.5:d={STING - 0.6}[a]",
         "-map", "[v]", "-map", "[a]", "-t", f"{STING}", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
         "-c:a", "aac", "-b:a", "192k", os.path.join(b, "99-sting.mp4")], os.path.join(b, "99.log"))


def join():
    b = os.path.join(T, "beats")
    files = [os.path.join(b, "00-intro.mp4")] + [os.path.join(b, f"{i:02}.mp4") for i in range(len(BEATS))] + [os.path.join(b, "99-sting.mp4")]
    lst = os.path.join(T, "list.txt")
    open(lst, "w").write("".join(f"file '{f.replace(os.sep, '/')}'\n" for f in files))
    pic = os.path.join(T, "picture.mp4")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", pic], os.path.join(T, "join.log"))
    starts, t = [], INTRO
    for (_, _, d, _) in BEATS:
        starts.append(t)
        t += d
    inputs, chain, last = ["-i", pic], [], "0:v"
    for i, (bi, off, _, _) in enumerate(TEXTS):
        inputs += ["-itsoffset", f"{starts[bi] + off:.3f}", "-i", os.path.join(T, "gfx", f"text{i}.mov")]
        chain.append(f"[{last}][{i + 1}:v]overlay=eof_action=pass[o{i}]")
        last = f"o{i}"
    fc = ";".join(chain) + f";[{last}]format=yuv420p[v];[0:a]loudnorm=I=-14:TP=-1:LRA=11,aresample=48000[a]"
    run(["ffmpeg", "-y", *inputs, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-c:v", "h264_nvenc",
         "-preset", "p5", "-cq", "19", "-bf", "2", "-c:a", "aac", "-b:a", "192k", OUT],
        os.path.join(T, "final.log"))
    json.dump({"beats": [{"i": i, "src": s, "in": a, "dur": d, "kind": k, "at": round(starts[i], 2)}
                         for i, (s, a, d, k) in enumerate(BEATS)], "stingAt": round(t, 2)},
              open(os.path.join(T, "timeline.json"), "w"), indent=1)
    print(OUT, round(t + STING, 2), "s")


if __name__ == "__main__":
    step = sys.argv[1] if len(sys.argv) > 1 else "all"
    if step in ("gfx", "all"):
        gfx()
    if step in ("beats", "all"):
        beats()
    if step in ("join", "all"):
        join()
