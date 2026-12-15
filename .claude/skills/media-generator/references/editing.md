# Editing craft: cuts, montage, rhythm

How to cut Shot Director footage so it feels like a launch film, not a screen recording. The
ffmpeg side of each idea is in `edit-recipes.md`. The build pattern is
`templates/teaser-build.py`: a timeline as data, one file per beat, then a join.

## Shot length

Hold a shot long enough to read it, then cut before it goes flat. The user's taste on the
2026-12 showcase teaser was **longer than the usual trailer pace**: 1.3 s hook cuts were "really
too fast"; 4–5 s hook cuts and 4–10 s feature shots were right. Start there and shorten only on
request.

| Shot                                          | Length                                                         |
| --------------------------------------------- | -------------------------------------------------------------- |
| Hook montage (long form)                      | 4–5 s each, 5 shots                                            |
| Hook (Shorts)                                 | 1.5–2.5 s, the first one under 2 s                             |
| A take's hero moment (orbit, chase, flyby)    | 6–10 s: smoothness is the product, let it run                  |
| Detail / cutaway (engine fan, tail fin, wing) | 3–4.5 s                                                        |
| Panel shot (a click, a slider)                | 4–9 s: the cause has to be seen, then cut to the effect        |
| On-screen title                               | 3.6 s or more on screen (2.6 s was too short), on a ≥ 4 s shot |
| Intro card                                    | 5 s (3 s was "barely visible")                                 |
| Outro card                                    | 6 s                                                            |

Double a cut by moving its in-point earlier and its out-point later **inside the same take**
(`t0`/`t1` in `logs/<pass>.shots.jsonl`), never across the camera switch at either end. If the
take is shorter, take what it has and say so.

## Where to cut

- **Inside the take, away from its edges.** Most takes open with ~1 s of the cockpit or the last
  view before the camera moves, and close with it. Trim at least 0.5–1 s off each end (the
  "heads").
- **Check every frame you keep**, not just the middle: an orbit can pass behind a jet bridge or a
  building (the gate orbit at Athens shows only a wall for 1.5 s). Sample the whole range at 1 fps
  (`fps=1,tile=8x3`) and cut around it.
- **Cut on motion.** Cut while the camera is moving, never on a pause. A cut from one moving shot
  to another with the same screen direction reads as one move.
- **Match cuts.** End shot A and start shot B with the aircraft at the same place and size in the
  frame (gate orbit on two aircraft at the same angle, a flyby leaving left into a chase entering
  left). This is the strongest transition and costs nothing.
- **Screen direction.** Keep the aircraft travelling the same way across consecutive shots (left
  to right, say) unless you mean to signal a change (outbound/inbound, a new chapter). Flip only
  through a head-on or tail-on shot.
- **Shot size variety.** Alternate wide (high orbit, crane), medium (flyby, chase) and close
  (engine, wing, gear). Two wides in a row read as one; two closes in a row lose the aircraft.
- **Light continuity.** Don't intercut night, sunset and noon in one sequence without a reason:
  group by light (day block, sunset block), and change light at a chapter or with a hard cut on a
  big sound. Too-dark footage (night taxi) goes, even if it's the only taxi shot.
- **Cause, then effect.** A feature beat is the panel action (click, slider, paste), then the
  camera result. Cut from the panel at the moment of the click, or a few frames after it, to the
  move it starts.

## Montage structures

- **Cold open**: 4–5 of the most striking shots, no text, game sound only, then the intro card.
  Order them so each shot is more surprising than the last; end on the widest or most beautiful.
- **Feature beats**: kicker + line (PLAY · One click.), panel cause, sim effect, 2–4 supporting
  takes, each labelled with its take name.
- **Build-up**: shot lengths that shorten as a section nears its peak (6 → 4 → 3 → 2 s), then one
  long hero shot that lets it breathe.
- **Hero run**: the best 4–5 flight shots at golden hour, longest cuts of the film, no text but the
  take labels, ending on a wide.
- **Outro**: card fades in over the last shot's sound fading out.

A teaser follows cold open → intro card → 4–6 feature beats → hero run → outro card. At 4–10 s per
shot this lands near 2:30–3:00; at 2–3 s per shot near 1:15.

## Transitions: which, when

The hard cut is the default: 90 % of joins. Everything else is punctuation and needs a reason.

| Join                                         | Use                                                                                                                                                                        |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hard cut                                     | Almost everything. Add a 40 ms audio fade at each side so it doesn't click.                                                                                                |
| Match cut / cut on motion                    | Between two takes with the same screen direction or framing.                                                                                                               |
| Whip (`hblur`, 0.2–0.3 s)                    | Energy between two fast exterior shots moving the same way. Never on the panel.                                                                                            |
| Fade through white (`fadewhite`, 0.1–0.15 s) | A "flash" on a hard music hit, or into the hook's first shot. Once or twice per film.                                                                                      |
| Fade through black (`fadeblack`, 0.4–0.6 s)  | Between chapters, or day → night.                                                                                                                                          |
| Zoom (`zoomin`, ≤ 0.3 s)                     | From the panel's ▶ into the move it starts. It dives into the centre of shot A, so the ▶ must be central (punch in on it first). Longer than 0.3 s it shows a flat colour. |
| Dissolve (`dissolve` / `fade`, 0.5–1 s)      | Time passing (taxi → hold short), or a calm ending. Never in a hook.                                                                                                       |
| Directional slide (`smoothleft` etc.)        | Matching the camera's motion when no match cut exists.                                                                                                                     |
| L-cut / J-cut (sound leads or trails)        | Smooths any cut: shot B's engines start under shot A's last second (J), or A's sound trails into B (L).                                                                    |

Avoid: `pixelize`, `radial`, `circleopen` and other novelty wipes in a cinematic piece; stacking
two transitions back to back; a transition on every cut.

## Effects and looks

- **Grade** the whole film the same way: a little contrast and saturation, a slight warm/cool
  split, a soft vignette. It hides the sim's flat look. Check sunset footage doesn't go orange.
- **Letterbox** (2.39:1 bars) for the hero run or a whole trailer: instant "film". Keep text and
  labels inside the picture, not on the bars.
- **Bloom** (soft glow) on sunset or sun-glint shots. Blend in RGB (`format=gbrp`), or the screen
  blend turns the picture purple.
- **Film grain**: very light (`noise=alls=4..6`). It also hides banding in skies.
- **Camera shake**: only on a "spotter" or ground shot, small (≤ 12 px). Never on an orbit:
  smoothness is the selling point.
- **Slow motion** (×0.5, `minterpolate` mci) on one hero moment (rotation, a close pass). Mci
  smears propellers and text: crop them out or use blend mode.
- **Speed ramp**: B-roll only, never a take the viewer must judge for smoothness, and never the
  panel. Keep each take real-time at least once.
- **Freeze frame + title**: hold the last frame 1–1.5 s under a chapter title.
- **Ken Burns** (slow zoom on a still) for a thumbnail frame or an end card background.
- **Punch-in**: a 6-frame 1.15× zoom on a hit. On the panel, a static crop (1.29× around the panel)
  makes its text readable; blur private details (the airline and registration in the status line).

## Text on screen

- One idea per title: a blue kicker (PLAY, SHAPE, SHARE) and one short white line.
- **One animation per element.** Two CSS animations on one element (an in and an out, both with
  `fill-mode: both`) fight: the out's backward fill wins and the text pops or blinks. Use one
  keyframes animation with percentages over the whole duration (in, hold, out).
- **Cards fade**, they don't slide: logo, name, tagline and facts fade in one after another
  (0.8 s each, staggered 0.2–0.3 s); the whole card fades out at the end.
- **Take labels** advertise the product: every sim shot carries its take's name (the preset's
  `title` exactly) in a small "TAKE · Name" chip, bottom-right, fading in after 0.15 s. Label only
  shipped presets; a custom take gets no preset name.
- Bottom-left for titles, bottom-right for take labels, top-right for the logo when used: never
  two in one corner.
- No airline or livery names in text. Name the aircraft model only in a credit line.

## Sound

- Game sound carries a teaser without music: engines, wind, the gear. Cut sound with the picture,
  with 40 ms fades, or J/L-cut it.
- Under a card, use the neighbouring shot's sound: fade it in under the intro (from the seconds
  before the first shot), out under the outro.
- Music only from the user. When there is music, cut on its beats (find them with
  `ffmpeg -af "ebur128"` peaks or by ear from a waveform) and let the transitions land on hits.
- Master at about −14 LUFS for YouTube. `loudnorm` single pass lands near −17 with game sound
  only; run two-pass if it must be exact.

## Check before hand-over

Frames at 10 % and 90 % of every beat (catches heads, tails and occlusions), every title at mid
life, the cards at 0.3 s / 1 s / end, a 5 fps strip across one title (catches blinking), the
scene list for any shot under 1 s, loudness, and silences.
