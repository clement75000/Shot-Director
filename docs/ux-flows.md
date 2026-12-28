# UX flows

The mock-ups are about 360 px wide, the default panel width. ✓ marks what the Phase 0 panel
already does.

## Play ✓

```
┌ Shot Director ─────────────── 0.1.0 ┐
│ A32NX · on ground · 0 kt            │  ← aircraft and module state (or why nothing works)
├─────────────────────────────────────┤
│ [Fits now 4][All 15] ▯▯Cut [−] 6 s [+]│  ← hold time only when a take listed holds
│ [Airport spots  Cameras beside… ›]  │
│ ON THE GROUND                       │
│ ▶ Gate orbit  (Playing)        0:20 │  ← lengths in one column at the right
│   A slow full turn around…          │
│ ▶ Close orbit                  0:20 │
│   Orbit: 39 m out, 5 m up, 180°.    │
│   (Yours)          [✎] [≺]   [✕]  │  ← where it came from, and its actions
│ ▷ Taxi roadside                0:14 │  ← greyed, with the reason
│   Above 3 kt only.                  │
│ …                                   │
│ ┃ Stopped: you picked another view ✕│  ← notices, above the buttons
│ PLAYING Gate orbit         [■ Stop] │  ← now playing, with a big Stop
│ ███████░░░  6 s left                │
│ [Shape a take]  [Import] [Settings] │
└─────────────────────────────────────┘
```

1. Opening the panel shows takes that fit now ("Fits now"). "All" shows every take. When nothing
   fits, **Show all takes** says why each one can't play. The built-in takes are built for the
   aircraft flown now (its size and engines), so every one of them fits any aircraft.
2. ▶ plays the take; it shows "…" until the module answers. The row says "Playing", and the
   now-playing card at the bottom, above the buttons, shows its progress; ■ stops it. The card
   takes its room from the bottom of the list, so the row just pressed stays where it was. If the module or the simulator goes quiet while a take plays, the
   card says "Status lost: Stop may not reach it".
3. When the take ends, a one-line notice says why: finished, stopped, "you picked another view",
   or "the simulator did not show the camera (menu or replay?)". Notices sit above the buttons,
   so the list never moves. One that only says something went well goes after 6 s; errors and
   Undo stay until replaced or closed with ✕.
4. Each row has its title and length on the first line, the lengths in one column. Takes of
   the player's own and imported ones have a line of their own for where they came from and
   their actions as icon keys (✎ Edit, three-dot Share, and ✕ Remove set apart). In a narrow
   window (the panel can be undocked and resized), the hold time goes under the filter when it
   can't fit beside it. The Cut setting carries a small two-frame mark, and so does the length
   of every take it sets (one that holds its shots), so the player sees which takes it changes.
   Each group heading has an icon: a parked aircraft, a climbing one, a globe.
5. Everything that can be pressed changes on hover and when pressed. The status line is read out
   by screen readers only when the connection changes, not with every change of speed.

## Import a share code ✓

**Import**, under the library, opens **Import & share**: the share-code field, **Import Inbox
files** with what waits in the Inbox ("Inbox: 2 files"), and **Make a pack**. The library keeps its
room for the takes.

1. Paste `SD1.…` into the Share code field. While the field has focus, the simulator stops reading
   keys.
2. Import validates the code. The take, or every take of a pack, joins the library with an
   "Imported" chip.
3. Errors are said in plain words, e.g. "This file needs a newer Shot Director".

## Shape (Phase 1) ✓

```
┌ [←] Shape a take ────────────────────┐
│ [Orbit] [Flyby] [Chase] [Reveal]     │  ← template
│ [Roadside] [Walk-around] [Engine]    │
│ [Fixed cuts]                         │
│ Circles the aircraft on one side…    │
│  [from above]      [from the side]   │  ← vector preview, LOD ring dashed
│ LOD RING  For the A20N   [−] 70 m [+]│  ← per aircraft type
│ Check: Goes 80 m out: past 70 m…     │  ← guards, live
│ SIDE                   [Left][Right] │
│ CAMERA [Rides with the…][Stays level]│
│ DISTANCE  [−] ───●───────────── [+]  │
│ 40 m                                 │
│ HEIGHT    [−] ──●────────────── [+]  │
│ SWEEP     [−] ────●──────────── [+]  │
│ DURATION  [−] ──●────────────── [+]  │
│ [▶ Preview]        [Save as take…]   │
└──────────────────────────────────────┘
```

1. **Shape a take** under the library opens Shape on an Orbit. Each template has three or
   four sliders, in metres on the aircraft flown now, starting from values sized to it, and a
   side (left or right). Each template's button has a small line icon of its move before its name.
   Every page opened from the library goes back with the arrow before its title, named **Back
   to takes** (or **Back** for a page opened from another page).
   **Camera** says how it is attached: **Rides with the aircraft**, as every take does by default
   (the aircraft stays still and the horizon tilts), or **Stays level** (the horizon stays straight
   and the aircraft pitches and banks). Cameras on the ground (Roadside, Walk-around) are always
   level, and Fixed cuts always ride along, so they don't ask. The choice stays from one template to
   the next, and **Edit** opens with it.
2. Moving a slider redraws the path from above and from the side. Guards appear under it: past
   the LOD ring, through the fuselage, or a fixed camera that the aircraft would reach. The LOD
   ring is set under the drawing for the aircraft type flown now (its `ATC MODEL`, so every
   livery shares it; until set, twice the wingspan and at least 45 m), and every take then plays
   with it: a fixed camera lets the aircraft go there, or farther out when it starts farther.
3. **▶ Preview** plays the take in the simulator at once. While it plays, it restarts with the
   new values once the sliders rest. A template that can't play now (Roadside while parked,
   Walk-around while rolling) says why instead.
4. **Save as take…** asks only for a title. The take joins the library with a "Yours" chip, and
   is kept between sessions.
5. On the player's takes, **Edit** reopens Shape with the same values, and **✕** removes the take
   (imported ones too), with **Undo** in the notice.

The nine templates:

| Template    | Sliders                                  | Plays                                                                                                                                    |
| ----------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Orbit       | Distance, Height, Sweep, Duration        | A circle on one side, from behind round to the nose                                                                                      |
| Flyby       | Distance, Height, Travel, Duration       | A camera beside the aircraft that it overtakes                                                                                           |
| Chase       | Distance, Height, Push in, Duration      | Behind and above the tail, easing in                                                                                                     |
| Reveal      | Distance, Start height, End height, Dur. | A crane shot from low behind to high above the nose                                                                                      |
| Roadside    | Distance, Height, Ahead, Duration        | A tripod beside the taxiway; the aircraft rolls past (rolling only)                                                                      |
| Walk-around | Distance, Eye height, Duration           | On foot round the parked aircraft: nose, engine, wing tip, gear, tail, then the other side (parked)                                      |
| Engine      | Start, Draw back, Height, Duration       | Close before an engine (the one on that side, or a single's propeller), drawing back along the wing; it finds the engine on any aircraft |
| Gear        | Start, Push in, Height, Duration         | Low behind the main gear on that side, closing in on the wheels; it finds the gear on any aircraft                                       |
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
  `<take id>.sdtake`. In Import & share, **Import Inbox files** reads every `.sdtake`,
  `.sdpack`, `.sdfit` and `.sdviews` in its `Inbox` and says which files could not be read (see
  [take-format.md](take-format.md#the-work-folder)).
- **Make a pack**, in Import & share (its **Back** goes back there): pick the player's and imported takes (the presets
  are in every library), give a title, an optional author and how others may reuse them (Credit
  me = CC-BY-4.0, Credit, share alike = CC-BY-SA-4.0, No conditions = CC0-1.0, or All rights
  reserved, which leaves the licence out). The pack's share code shows below, with **Copy** and
  **Save file** (`Exports/<title>.sdpack`), as soon as it is valid; until then a note says what
  is missing. ✓

## Settings ✓

**Settings**, under the library, opens a page with its back arrow (**Back to takes**). It is made of cards, each a
list of rows: the setting's name and a one-line hint at the left, its control at the right. What
matters in flight comes first; the other cards are folded until opened, and their header says what
they hold while folded:

```
┌ [←] Settings ─────────────────────────┐
│ ┌ This aircraft ─────────── A20N ───┐ │
│ │ LOD ring                [−] 45 m [+]│ │
│ │ Full detail up to here…           │ │
│ │ Keep it detailed        [On][Off] │ │
│ │ Fit                  [Measure again]│ │
│ │ 38.1 m long, nose 15.3 m · measured│ │
│ │ Views                   [Name views]│ │
│ │ 24 named · built in               │ │
│ └───────────────────────────────────┘ │
│ ┌ Measured aircraft ── 2 aircraft  › ┐ │
│ ┌ Other aircraft ───── 1 ring set  › ┐ │
│ ┌ Work folder ──────── Inbox: empty › ┐ │
│ ┌ About ─────────── dev-173-b7d18a0 › ┐ │
└───────────────────────────────────────┘
```

- **This aircraft**, named in its header: its LOD ring (how far out the simulator still draws the
  full aircraft; fixed cameras let go past it; automatic until set: twice the wingspan, at least
  45 m), **Keep it detailed** (below), and its **Fit**: its length and
  nose and whether they are estimated or measured ("Size unknown: measure it" when the aircraft
  does not say), with **Measure** (below), and its **Views**: how many of its own views are named,
  built in or by the player, with **Name views** ([Views](#views), below).
- **Keep it detailed** (on by default, for every aircraft): a take whose moving camera goes past the
  ring plays closer in, with a **Closer** button on its row: pressing it
  plays that take at its **Full distance** on this aircraft type, until pressed again. Each shot's distances are pressed
  together, so a push-in stays one, and the aircraft is seen from the same angles. Past the ring the
  simulator's simpler model can look wrong: the A32NX shows a gear door open from 90 m. Takes the
  player shaped, sequences, and fixed, world and walk-around cameras play as made. Off, every take plays as made.
- **Measured aircraft** (folded, "2 aircraft"): every measurement kept, with **Share** and
  **Forget** (below).
- **Other aircraft** (folded, "2 rings set"): the rings set for other aircraft, each with
  **Reset**.
- **Work folder** (folded, "Inbox: 2 files"): the **Inbox** row ("Inbox: 2 files · Exports: 1
  file") with **Import** and **Refresh**; then where the folder is: a **Steam** / **Microsoft
  Store** switch (the module can't tell which store MSFS 2020 came from) and that path with
  **Copy**, to paste in File Explorer's address bar. Opening the folder or picking a file needs
  Windows: App-Installer offers "Open takes folder" and "Import file…".
- **About** (folded, "dev-173-b7d18a0"): the **Version**, named as App-Installer names builds,
  with the day the package was built ("dev-173-b7d18a0 · Dec 19, 2026"; a release says "0.1.0"),
  then **Support Shot Director**: the
  Ko-fi link for donations and the project's GitHub link, each with **Copy** (the simulator can't
  open a browser).

## Views

An aircraft's own views (seats, fixed cameras) are numbered differently on every aircraft: the
A310's right passenger window is fixed camera 11, the A32NX's is 13. **Views**, from Settings,
says what each view of this aircraft shows, so a take made on one aircraft plays the same view on
another ([roles](take-format.md#view)).

```
┌ [←] Views ───────────────────────────┐
│ ┌ The A310 ──────── 17 views · yours ┐│
│ │ [Name the view on screen]  [Scan]  ││
│ │ On screen: Fixed camera 8 (Light). ││
│ │ Porthole 01      [Show][Edit][Remove]│
│ │ Right window · Fixed camera 11     ││
│ └────────────────────────────────────┘│
│ ┌ Share ─────────────── Code or file ›┐│
└──────────────────────────────────────┘
```

- The list starts from the map built in for the aircraft type, when there is one; the first change
  makes it the player's own (header: "built in" / "yours").
- **Name the view on screen** names the view the simulator shows now (picked in the simulator): a
  name, and what it shows: one of ten roles (Captain, First officer, Left and Right window, wing
  and engine, Tail, Belly) or Something else.
- **Scan** shows every seat from 1, then every fixed camera from 0, as many as the simulator counts
  (`CAMERA VIEW TYPE AND INDEX MAX`), and asks for each one: **Keep**, **Skip** or **Stop scan**.
  The counts are an upper bound: a view the camera never reaches within 2.5 s (an index past the
  last shows the last) is skipped. A view counts as reached once the camera holds it for a
  second: the simulator reports a seat it doesn't have for one frame before it shows another.
- **Show**, **Edit** and **Remove** on each view. A role belongs to one view: giving it to another
  takes it from the first.
- **Share** gives the map's `SD1.` code and **Save file** (`Exports/<aircraft>-views.sdviews`);
  **Forget my names** goes back to the built-in map. Shared maps come in through Import & share
  and the Inbox, like takes.

## Sequence

**Sequence…**, the last kind of move in Shape a take, strings the aircraft's own views and library
takes into one take:

```
┌ [←] Sequence ─────────────────────────┐
│ ┌ Steps ───────────────── 3 · 0:34 ─┐ │
│ │ 1. Captain   View · 0:05 [▲][▼][✕]│ │
│ │ 2. Gate orbit Take · 0:24         │ │
│ │ 3. Right window View · 0:05       │ │
│ ┌ Add a view ───────────── 5 s each ┐ │
│ │ [3 s][5 s][8 s]                   │ │
│ │ [Captain] [First officer] [Left…] │ │
│ ┌ Add a take ──────── 9 play here › ┐ │
│ ┌ Finish ───────────────────────────┐ │
│ │ Title [My sequence]               │ │
│ │ [Cut][Glide 2 s][Glide 4 s]       │ │
│ │ [Preview] [Save to my takes]      │ │
└───────────────────────────────────────┘
```

- Views are added by role, so the sequence plays on any aircraft: each plays that aircraft's own
  view of the role, or a still camera standing in (marked \* when this aircraft has no view of it).
  Views of this aircraft without a role are offered too; one of them keeps the sequence to this
  aircraft type.
- **Add a take** lists the library's takes that play here now. Each is copied onto this aircraft
  (an orbit drawn as an ellipse becomes the path it draws), so all steps share one fit and the
  sequence adapts to other aircraft like any take.
- **Glide** inserts a move from the end of one camera move to the start of the next; views and
  fixed cameras always cut.
- A saved sequence keeps its steps in the panel's storage, so its **Edit** button opens it here
  again: the steps in order, the title and the glide. Steps can be moved, removed and added, and
  **Save changes** replaces it. A take added as a step is a copy, so changing the take later
  doesn't change the sequence. An imported sequence (a file or a code) carries only its shots,
  and has no Edit.
- **Preview** plays it; **Save to my takes** adds it to the library. A sequence holds 64 shots at
  most, and its takes must be able to play together (ground or air, speeds, aircraft).

## Measure the aircraft ✓

Takes line up with the aircraft's nose and tail, which the module only estimates. **Measure**, in
Settings, finds them with Shot Director's camera, parked:

```
┌─────────────────────────────────────┐
│ [←] Measure the A20N                │
│ Now: length 37.6 m, nose 15.8 m     │
│ ahead (estimated).                  │
│ MEASURE            [Nose ✓] [Tail]  │  ← ✓ once the camera moved there
│ The camera looks back at the nose…  │
│ Tips: slim noses and fins, why…     │  ← on request
│ ●─═══════════════════════════════●  │  ← whole aircraft, both cameras
│ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒╲  ┊                 │  ← the end close up: where the
│ - - - - - - - -▶■ ┊                 │    module puts it now (┊), the
│ ╵╵╵╵┴╵╵╵╵┴╵╵╵╵╵┴╵╵╵╵┴╵╵╵╵┴╵╵╵╵╵     │    camera and its sight, a ruler
│ 2 m      1 m   0    1 m     2 m     │    in metres from that end
│ 15.8 m ahead, 1.0 m up   1.0 m out… │
│ [◀◀ 1 m][◀ 10 cm][▲][10 cm ▶][1 m ▶▶]│  ← the way the drawing faces
│                  [▼]                │
│ [Hide the camera]  [Save]   [Forget]│  ← Save is the main button once shown
└─────────────────────────────────────┘
```

1. **Show the camera** puts it on the aircraft's axis 1 m ahead of the nose it knows, a little
   below the eyepoint, looking back at the nose. (The tail camera starts 1 m above the eyepoint,
   where an airliner's tail cone ends.)
2. The pad moves it: ◀◀ and ▶▶ by 1 m, ◀ and ▶ by 10 cm along the axis, ▲ and ▼ by 20 cm. The
   arrows point the way the camera moves in the drawing, nose to the right, and each says
   whether that is in or out (in is ◀ at the nose, ▶ at the tail). The drawing shows the whole
   aircraft with both cameras, then the end close up: where the module puts it now (a dashed
   outline labelled "saved" or "estimated", since that is the value being corrected), the camera,
   where it looks, and a ruler in metres and tenths from that end, so every step can be seen.
   Under it, how far the camera is from that end, ahead or behind only ("0.4 m behind the saved
   nose"): whether it is inside the skin is what the game view shows. The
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

- In Settings, **Measured aircraft** lists each one ("FlyByWire A320neo (A20N)", then "38.0 m
  long, nose 13.6 m ahead").
  **Share** shows its `SD1.` code (about 180 characters) with **Copy**, and **Save file** writes
  it to `Exports/<aircraft>-measurement.sdfit`. **Forget** drops it, with **Undo**.
- Pasting the code in Import & share's **Share code** field, or dropping the `.sdfit` in the Inbox
  and importing, keeps it. The note says what it changes: "Takes now fit this aircraft as
  measured" when it is the aircraft flown now; "for when you fly it" otherwise; and when it is
  the same type but measured with another eyepoint (another version of the aircraft), that it
  doesn't apply and the player should measure their own.

## Airport spots ✓

```
│ [←] Airport spots                   │
│ Schiphol (EHAM)                     │
│ A spot plays while you are within   │
│ 400 m of it. Beyond 70 m the        │
│ simulator draws a simpler aircraft. │
│ ┌ Runway 09 / 27 ─────────────── ⌄ ┐│
│ │ ▷ 09 threshold                   ││  ← greyed, with the reason
│ │   Too far: 3.4 km from the camera││
│ │ ▶ 09 departure end          82 m ││
│ │ ▶ 27 threshold (Playing)   131 m ││
│ └──────────────────────────────────┘│
│ ┌ Runway 18C / 36C ─── 3.6 km away ›│
```

1. **Airport spots**, above the library's list, opens the page. It finds the airport around by itself:
   nothing to place, name or save.
2. One card per runway: first and open, the one the aircraft is on or lined up with; the others folded, with their distance. The order is
   the one from when the airport was found, so rows don't move under the hand; the distances do change.
3. Three spots for each way a runway is used: **threshold** (landings come over it), **touchdown** and
   **departure end** (take-offs climb past). All look at the aircraft from 3 m above the ground. They stand 15 to
   20 m from the edge of a runway 45 m wide, and closer in proportion beside a narrower one (8 m at least).
4. ▶ plays a spot like any take. It ends when the aircraft leaves the range, and the view comes back.
5. When there is nothing to list, the page says why: no simulator, no flight, or no airport within 10 km.
   A spot whose ground could not be measured stays greyed, and is tried again every 10 s.

## Director

```
│ ● FlyByWire A3… (Armed · 3 left) [Disarm]│
│ [←] Director                        │
│ ┌ Cues ────────────────────────────┐│
│ │ Take-off roll            (Played)││
│ │ Take-off                         ││
│ │ Rotation                (Waiting)││
│ │ Wheels up                        ││
│ │ Climbing through 1,000 ft (Waiting)│
│ │ Full circle                      ││
│ └──────────────────────────────────┘│
```

1. **Director**, beside Airport spots, opens the page. An empty list offers two to start from:
   **Departure** and **Arrival**, made of built-in takes.
2. **Add a cue**: when it starts (eleven triggers, in the order of a flight; climbing and descending
   ask for a height above the ground), then the take. Only takes that can play at that moment are
   offered. Cues can be moved and removed. One whose take was removed says so and is left out.
3. **Arm** hands the list to the module, which starts each take by itself, once, with the panel open or
   closed. The player's own view comes back in between. The list can't be changed while armed, and
   each cue says Waiting, Starting, Played or Skipped.
4. While armed, the header of every page has a red **Armed** pill with the cues left, and **Disarm**.
   A notice names each cue as it starts ("Gear up: playing “Gear and belly”.") or why it was skipped.
5. **Stop** on a take a cue started disarms the rest too. The end of the flight disarms as well, and
   so does the last cue. The list is kept between sessions; being armed is not.
