# UX flows

The mock-ups are about 360 px wide, the default panel width. ✓ marks what the Phase 0 panel
already does.

## Play ✓

```
┌ Shot Director ─────────────── 0.1.0 ┐
│ A32NX · on ground · 0 kt            │  ← aircraft and module state (or why nothing works)
├─────────────────────────────────────┤
│ [Fits now] [All]       Hold  − 6 s +│
│ ON THE GROUND                       │
│ ▶ Gate orbit        20 s            │
│ ▶ Walk-around       85 s            │
│ ▷ Taxi roadside     Above 3 kt only │  ← greyed, with the reason
│ IN FLIGHT                           │
│ …                                   │
├─────────────────────────────────────┤
│ ■ Gate orbit   ███████░░░  14/20 s  │  ← now playing, with a big Stop
└─────────────────────────────────────┘
```

1. Opening the panel shows takes that fit now ("Fits now"). "All" shows every take.
2. ▶ plays the take. The row becomes the now-playing bar, and ■ stops it.
3. When the take ends, a one-line notice says why: finished, stopped, "you picked another view",
   or "the simulator did not show the camera (menu or replay?)".

## Import a share code ✓

1. Paste `SD1.…` into the Import field. While the field has focus, the simulator stops reading
   keys.
2. Import validates the code. The take, or every take of a pack, joins the library with an
   "Imported" chip.
3. Errors are said in plain words, e.g. "This file needs a newer Shot Director".

## Shape (Phase 1) ✓

```
┌ Shape a take ──────── [Back to takes]┐
│ [Orbit] [Flyby] [Chase] [Reveal]     │  ← template
│ [Roadside] [Walk-around] [Engine]    │
│ [Fixed cuts]                         │
│ Circles the aircraft on one side…    │
│  [from above]      [from the side]   │  ← vector preview, LOD ring dashed
│ LOD RING  For the A20N   [−] 55 m [+]│  ← per aircraft type
│ Check: Goes 80 m out: past 55 m…     │  ← guards, live
│ SIDE                   [Left][Right] │
│ DISTANCE  [−] ───●───────────── [+]  │
│ 40 m                                 │
│ HEIGHT    [−] ──●────────────── [+]  │
│ SWEEP     [−] ────●──────────── [+]  │
│ DURATION  [−] ──●────────────── [+]  │
│ [▶ Preview]        [Save as take…]   │
└──────────────────────────────────────┘
```

1. **Shape a new take** under the library opens Shape on an Orbit. Each template has three or
   four sliders, in metres on the aircraft flown now, starting from values sized to it, and a
   side (left or right).
2. Moving a slider redraws the path from above and from the side. Guards appear under it: past
   the LOD ring, through the fuselage, or a fixed camera that loses the aircraft early. The LOD
   ring is set under the drawing for the aircraft type flown now (its `ATC MODEL`, so every
   livery shares it; 55 m until set), and every take then plays with it: a fixed camera lets the
   aircraft go there.
3. **▶ Preview** plays the take in the simulator at once. While it plays, it restarts with the
   new values once the sliders rest. A template that can't play now (Roadside while parked,
   Walk-around while rolling) says why instead.
4. **Save as take…** asks only for a title. The take joins the library with a "Yours" chip, and
   is kept between sessions.
5. On the player's takes, **Edit** reopens Shape with the same values, and **✕** removes the take
   (imported ones too), with **Undo** in the notice.

The eight templates:

| Template    | Sliders                                  | Plays                                                                                                                                    |
| ----------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Orbit       | Distance, Height, Sweep, Duration        | A circle on one side, from behind round to the nose                                                                                      |
| Flyby       | Distance, Height, Travel, Duration       | A camera beside the aircraft that it overtakes                                                                                           |
| Chase       | Distance, Height, Push in, Duration      | Behind and above the tail, easing in                                                                                                     |
| Reveal      | Distance, Start height, End height, Dur. | A crane shot from low behind to high above the nose                                                                                      |
| Roadside    | Distance, Height, Ahead, Duration        | A tripod beside the taxiway; the aircraft rolls past (rolling only)                                                                      |
| Walk-around | Distance, Eye height, Duration           | On foot round the parked aircraft: nose, engine, wing tip, gear, tail, then the other side (parked)                                      |
| Engine      | Start, Draw back, Height, Duration       | Close before an engine (the one on that side, or a single's propeller), drawing back along the wing; it finds the engine on any aircraft |
| Fixed cuts  | Distance, Height, Cameras, Each camera   | 3–8 still cameras round the aircraft, alternately high and low, cutting from one to the next                                             |

## Compose (Phase 3)

```
┌ My take ─────────────── ↶ ↷  [Save] ┐
│ ◆───◆──────◆────◆   timeline (scrub)│
│ Key 3 of 4   at 7.5 s   ease: in-out│
│ [⊕ Add key here] [Update key] [✕]   │
│ Look: [target ▾] nose               │
└─────────────────────────────────────┘
```

1. Fly the drone or our camera to a spot, then ⊕ to add a key there (needs spike S6, or uses our
   own camera's pose).
2. Dragging the playhead moves the simulator's camera to that moment.
3. Live record samples the camera while you fly it, then simplifies the samples to keys.

## Share (Phase 2)

- On the player's takes and imported ones (not the presets, which everyone has): **Share** opens
  the take's `SD1.` code under its row. **Copy** puts it on the clipboard and gives the keys back
  to the simulator; if the copy fails, the code stays selected for Ctrl+C. ✓
- Under the share code, **Save file** writes the take to the work folder's `Exports` as
  `<take id>.sdtake`. Next to the share-code field, **Import Inbox files** reads every `.sdtake`,
  `.sdpack` and `.sdfit` in its `Inbox` and says which files could not be read (see
  [take-format.md](take-format.md#the-work-folder)).
- **Make a pack**, next to **Shape a new take**: pick the player's and imported takes (the presets
  are in every library), give a title, an optional author and how others may reuse them (Credit
  me = CC-BY-4.0, Credit, share alike = CC-BY-SA-4.0, No conditions = CC0-1.0, or All rights
  reserved, which leaves the licence out). The pack's share code shows below, with **Copy** and
  **Save file** (`Exports/<title>.sdpack`), as soon as it is valid; until then a note says what
  is missing. ✓

## Settings ✓

**Settings**, next to **Shape a new take**, opens a page with **Back to takes**:

- **Work folder**: its path for Steam and for the Microsoft Store (MSFS 2020), each with **Copy**,
  to paste in File Explorer's address bar. The module can't tell which store it runs from, so both
  are shown. Then what is in it ("Inbox: 2 files · Exports: 1 file"), **Import Inbox files** and
  **Refresh**. Opening the folder or picking a file needs Windows: App-Installer offers "Open
  takes folder" and "Import file…".
- **Aircraft**: this aircraft's LOD ring, and the rings set for other aircraft, each with **Reset**.
  Then its **Fit**: its length and nose and whether they are estimated or measured, with
  **Measure** (below). Then **Measured aircraft**: every measurement kept, with **Share** and
  **Forget** (below).
- **About**: the module's version.

## Measure the aircraft ✓

Takes line up with the aircraft's nose and tail, which the module only estimates. **Measure**, in
Settings, finds them with Shot Director's camera, parked:

```
┌─────────────────────────────────────┐
│ Measure the A20N              Back  │
│ Now: length 37.6 m, nose 15.8 m     │
│ ahead (estimated).                  │
│ MEASURE              [Nose] [Tail]  │
│ The camera looks back at the nose…  │
│ [In 1 m][In 10 cm][Out 10 cm][Out 1 m]│
│ [Down] [Up]   13.6 m ahead, 1.0 m up│
│ Nose 13.6 m ahead · tail 24.4 m     │
│ behind · length 38.0 m              │
│ [Hide the camera]   [Save]  [Forget]│
└─────────────────────────────────────┘
```

1. **Show the camera** puts it on the aircraft's axis 1 m ahead of the nose it knows, a little
   below the eyepoint, looking back at the nose. (The tail camera starts 1 m above the eyepoint,
   where an airliner's tail cone ends.)
2. **In** and **Out** move it along the axis by 1 m or 10 cm; **Up** and **Down** by 20 cm. The
   camera follows once the buttons rest. Inside the skin the view changes at once (the inside of
   the nose, or the world through it): the player moves in until that happens, then out until the
   camera is just outside. A slim tip (a spinner, a fin) may pass beside the camera instead: then
   the player stops where the tip is level with it.
3. **Tail** does the same from behind, looking forward.
4. **Save** keeps the nose and the length (nose to tail) for this aircraft; every take fits to
   them from then on, in Shape too. **Forget** goes back to the estimate. **Back** gives the view
   back.

## Share a measurement ✓

Measuring takes a minute, and everyone flying the same aircraft would find the same nose and
tail. So a measurement can be shared like a take:

- In Settings, **Measured aircraft** lists each one ("A20N · 38.0 m long, nose 13.6 m ahead").
  **Share** shows its `SD1.` code (about 180 characters) with **Copy**, and **Save file** writes
  it to `Exports/<aircraft>-measurement.sdfit`. **Forget** drops it, with **Undo**.
- Pasting the code in the library's **Share code** field, or dropping the `.sdfit` in the Inbox
  and importing, keeps it. The note says what it changes: "Takes now fit this aircraft as
  measured" when it is the aircraft flown now; "for when you fly it" otherwise; and when it is
  the same type but measured with another eyepoint (another version of the aircraft), that it
  doesn't apply and the player should measure their own.

## Direct (Phase 4)

A sequence's page has an **Arm** switch with the trigger list. While armed, the header shows a
red "Armed" pill and the kill key. Firing shows a toast naming the trigger.
