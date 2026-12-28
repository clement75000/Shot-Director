# Roadmap

The market analysis puts making and sharing moves first. The first public release is therefore
Play + Shape + Share, not Play alone.

_Status as of 2026-12-28._ ✅ done · 🟡 in progress or partly done · ⬜ not started

MSFS 2020 and MSFS 2024 are checked separately, in the **2020** and **2024** columns of each phase:
✅ checked live · 🟡 partly · ❌ doesn't work there · ⬜ not checked yet · – doesn't apply. A phase's
status is about the work itself. ⬜ under 2024 means that nobody has recorded that check, not that it
fails: the package as a whole was confirmed to work there on 2026-12-20 (S11). What came after that
date, including the module's new calls for airport data, has not been run in 2024.

## Overview

| Phase                | Status         | Content                                                                                                                                                                                   | Exit criteria                                                                                                                                                                     |
| -------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0 Foundations**    | 🟡 closing     | Spec, ADRs, repository, CI/CD, take format v1, presets, the module (6DOF + views), a minimal panel (Play + import), spikes                                                                | CI green, including the WASM build. Spikes S1–S12 run in both simulators and recorded in [spikes.md](spikes.md), with ADRs for the fallbacks taken                                |
| **1 Play + Shape**   | 🟡 in progress | Fit by points of interest + calibration, guards, Shape templates with sliders and live preview, kill switch                                                                               | A new player makes a good orbit within a minute without help                                                                                                                      |
| **2 Share → v1.0**   | ✅ done        | File import/export in the work folder, share-code export, packs, the format spec published, the npm package `@shot-director/take-format`, App-Installer folder tools, more built-in takes | Public release on flightsim.to and App-Installer's Stable channel; page, tutorial and showcase videos (YouTube + Shorts) by the `media:studio` skill (clement75000/Claude-Skills) |
| **3 Compose**        | ⬜             | Keyframe editor, timeline, scrub, live record, undo/redo, drafts                                                                                                                          | A creator can rebuild any preset in the editor                                                                                                                                    |
| **4 Direct**         | 🟡 started     | Sequences with cuts and blends, triggers, aircraft-rigid and world anchors, airport spots                                                                                                 | An armed sequence films a whole departure on its own                                                                                                                              |
| **5 Remote Cockpit** | 🟡 groundwork  | Remote Cockpit imports takes and plays them through the client data API (falls back to its own driver)                                                                                    | A take made in Shot Director plays from the tablet                                                                                                                                |
| Later                | ⬜             | Community gallery; console through the Marketplace programme; the MSFS 2024 Camera API variant                                                                                            |                                                                                                                                                                                   |

## Phase 0: Foundations — 🟡 closing

The code is in place; what is left is running the spikes in the simulators and writing them down.

- ✅ Spec, UX flows, market analysis and ADRs 0001–0005.
- ✅ Monorepo, CI (lint, typecheck, tests, golden vectors, native C++ tests with sanitizers and
  clang 17), the WASM build, the `dev-build` prerelease, the Release and installer-notify
  workflows.
- ✅ Take format with migrations (now v6: `fit.noseM`, points of interest, view roles, the gear, level and world cameras), `.sdtake` / `.sdpack`, `SD1.` share
  codes, 20 built-in takes (CC0).
- ✅ WASM module: 6DOF moves and the aircraft's own views every frame, Stop gives the view back,
  client data API for external apps. (Picking a view would end the take, but MSFS 2020 ignores
  view keys while one plays: see S7.)
- ✅ Minimal panel: library (Fits now / All, with reasons), play/stop, hold time, share-code
  import, module and aircraft status; runs in Coherent GT.
- ✅ Toolbar `.spb` built and packaged (S10).
- 🟡 Spikes, recorded in [spikes.md](spikes.md):
  - MSFS 2020: S1 to S10 are recorded; S12 is postponed.
  - MSFS 2024: S1 to S3 and S9 to S11 are recorded; S4 to S8 are still to run, S12 is postponed.

| Spike                    | What it checks                                                      | 2020 | 2024 | Note                                                         |
| ------------------------ | ------------------------------------------------------------------- | ---- | ---- | ------------------------------------------------------------ |
| S1 6DOF from WASM        | The module can place the camera with `CameraSetRelative6DOF`        | ✅   | ✅   | Gate orbit on the A32NX, 2026-12-13; see the live test below |
| S2 CommBus               | The panel and the module talk over the CommBus                      | ✅   | ✅   | Status in under a second; Play, Stop, notices in 0.15 s      |
| S3 panel lifecycle       | A take keeps playing when the panel is closed, reopened or undocked | ✅   | ✅   | Closed, reopened, undocked during Walk-around, 2026-12-14    |
| S4 eyepoint / size       | Cameras fit any aircraft from its eyepoint and size                 | ✅   | ⬜   | Eyepoint read live; shape estimated (CT, A32NX)              |
| S5 FOV                   | Zoom can be set and stays applied during a 6DOF take                | ❌   | ⬜   | Nothing changes the zoom during a take; no FOV (ADR-0006)    |
| S6 camera pose           | The free camera's pose can be read, to capture a view as a keyframe | ❌   | ⬜   | Drone pose unreadable; cockpit look readable (ADR-0007)      |
| S7 hotkeys               | A bindable key can stop a take with the panel closed                | ❌   | ⬜   | No key reaches a take in 2020; the kill switch is Stop       |
| S8 paste                 | A share code can be pasted into the panel                           | ✅   | ⬜   | Share → Copy, then paste into Import, 2026-12-13             |
| S9 CI toolchain          | CI builds the WASM module with the SDK and clang 17                 | ✅   | ✅   | CI's module starts in 2020 since `-mcpu=mvp`, 2026-12-14     |
| S10 `.spb`               | The toolbar button shows up and opens the panel                     | ✅   | ✅   | Opened the panel throughout the 2026-12-14 runs              |
| S11 one package          | The package built with the 2020 SDK also runs in 2024               | –    | ✅   | Works in MSFS 2024, confirmed by the user, 2026-12-20        |
| S12 other camera add-ons | Takes work alongside ChasePlane or CineCam                          | ⬜   | ⬜   | Postponed (2026-12-19)                                       |

**Live test, 2026-12-13 (MSFS 2020, A32NX parked at the gate).** Takes were driven through the
client data API, as Remote Cockpit will drive them, with the panel closed.

| Check                            | Result | What happened                                                                    |
| -------------------------------- | ------ | -------------------------------------------------------------------------------- |
| Play Gate orbit to the end       | ✅     | A full circle in 24 s; the camera goes to 6DOF, then the cockpit view comes back |
| Stop during a take               | ✅     | Ends with `stopped`; the cockpit view is back within 0.1 s                       |
| A new take during a take         | ✅     | The first ends with `replaced`, the second plays                                 |
| A take that can't play here      | ✅     | Air flyby on the ground is refused: "Only in flight."                            |
| Picking a view during a take     | ❌     | By hand: End, Insert, F10, Ctrl+1, keypad 8 and the hat do nothing (S7)          |
| Takes play with the panel closed | ✅     | All of the above ran without the panel open (part of S3)                         |

**Next in MSFS 2020:** nothing, apart from S12 (ChasePlane or CineCam), which is postponed.

**Next in MSFS 2024:** S4 and S8 as in 2020, S5 and S6 with its Camera API, S7 with its input
events. S12 is postponed there too.

## Phase 1: Play + Shape — 🟡 in progress

- ✅ **Fit.** Takes fit any aircraft axis by axis (wingspan across, length along with the noses
  lined up); the module reads the eyepoint, engines and wingspan and estimates length and nose.
  Takes can be bound to aircraft types (`when.aircraft`).
  - **Measure** (Settings) finds the nose and tail with Shot Director's own camera and keeps them
    per aircraft type in the work folder, because the estimate can be metres off (the A32NX's
    eyepoint sits at its nose, S4). The estimate puts the nose at 0.42 of the length, without a
    propeller in it, from the aircraft measured on 2026-12-15 (747-8i, CJ4, TBM 930); the eyepoint
    was 7.5 m off on the 747 and 10.6 m on the CJ4.
  - **Measurements are shared** as `.sdfit` files and `SD1.` codes (Settings → Measured aircraft →
    Share), and import from a pasted code or the Inbox.
  - **Points of interest** (format v3): shots can be placed near an engine and find it on any
    aircraft, with the Engine template in Shape.
  - **The gear is a point of interest too** (format v5, 2026-12-21): Shape has a Gear template, and
    Nose gear and Main gear follow the wheels. MSFS 2020 returns zeros for contact points, so the
    wheels of its own aircraft come from their files (28 types, told by wingspan and first engine)
    and others are estimated.
- 🟡 **Views by role** (format v4). A view shot can say what it shows (`role`: captain, first
  officer, left/right window, wing and engine, tail, belly) and plays the flown aircraft's own view
  of it, from a view map, or a still camera standing in. Seats & windows and Exterior cams now play
  on any aircraft.
  - Maps are built in for the aircraft that come with MSFS 2020 (from their `cameras.cfg`: fixed
    views are numbered in the order of the `FixedOnPlane` cameras, seats in the order of the
    `Pilot` ones). The simulator gives the type translated when it can (`ATC MODEL` is "Caravan"
    for the C208), so the maps carry those names too.
  - Players name views themselves in **Views** (Settings), by hand or with **Scan** (`CAMERA VIEW
TYPE AND INDEX MAX` counts them), and share them as `.sdviews` files and codes.
- ✅ **Presets for any aircraft.** Walk-around, Engine and Wing view were drawn for the A320 family
  and rebuilt elsewhere. Since 2026-12-18 every built-in take is a recipe for any aircraft (Phase 2,
  "Built-in takes for the aircraft flown").
- ✅ **Guards.** The Shape preview flags a path past the LOD ring, through the fuselage, or a
  fixed camera that loses the aircraft early. Ground floor applied by the evaluator. The LOD ring
  is set per aircraft type in Shape (from its wingspan until set), and every take plays with it.
- ✅ **Shape templates.** Orbit, Flyby, Chase, Reveal, Roadside, Walk-around and Fixed cuts, with
  3–4 sliders, top and side vector previews, a live preview in the simulator, Save, Edit, and
  Remove with Undo. Takes are kept between sessions (DataStorage).
- 🟡 **Kill switch.** No key reaches a take in MSFS 2020 (S7): neither a key mapped through
  SimConnect nor the player's own view keys. The way back there is the panel's big Stop (the
  toolbar button reopens the panel), and Stop through the client data API. MSFS 2024's input events
  are still to be tried.

| Check                            | 2020 | 2024 | Note                                                                                      |
| -------------------------------- | ---- | ---- | ----------------------------------------------------------------------------------------- |
| Measure                          | ✅   | ⬜   | 2026-12-14: A32NX (nose 13.6 m, length 38.0 m), C172 (spinner tip at 2.8 m)               |
| Estimated nose                   | ✅   | ⬜   | 787-8, measured afterwards: 1.2 m off, where the eyepoint put it 30.2 m off               |
| Shared measurements              | ✅   | ⬜   | 2026-12-14: an imported A20N measurement applied at once to the parked A320neo            |
| Gear, exact wheels, parked       | ✅   | ⬜   | 2026-12-21: FlyByWire A32NX, NXCub, XCub (told apart by its tail wheel)                   |
| Gear, estimated wheels, parked   | ✅   | ⬜   | 2026-12-21: iniBuilds' A310 and A320neo, within about a metre, wheels in frame every time |
| Gear in flight                   | ✅   | ⬜   | 2026-12-21: A32NX at 220 kt; the wheels stay in frame while the gear retracts             |
| Views by role, Scan, stand-ins   | ✅   | ⬜   | 2026-12-15: A310 and C208                                                                 |
| Built-in view maps               | 🟡   | ⬜   | 2020's own aircraft; numbering found on the A310. None made from 2024's aircraft          |
| Presets rebuilt for the aircraft | ✅   | ⬜   | 2026-12-15: A310 and C208                                                                 |
| Automatic LOD ring               | ✅   | ⬜   | Filmed on the CJ4, C172, A310-300 and 747-8; at least 45 m                                |
| Walk-around and Fixed cuts       | ✅   | ⬜   | 2026-12-13: A32NX                                                                         |
| A key that stops a take          | ❌   | ⬜   | S7; 2024's input events are the open route                                                |

Found in MSFS 2020 along the way:

- **Measure**: slim tips pass beside the camera, which runs 0.1–0.2 m right of the centreline, so
  the player stops where the tip is level with it.
- **Scan** skips the seats the aircraft lacks: the simulator reports one for a frame before showing
  another, so a view must hold for a second.
- **Stand-ins** sit clear of nacelles and wing struts.

## Phase 2: Share → v1.0 — ✅ done

- ✅ Packs in the format (`.sdpack`) and share-code import in the panel.
- ✅ Format spec written in [take-format.md](take-format.md).
- ✅ Release workflow publishes the package and notifies the App-Installer repo.
- ✅ Share-code export in the panel: **Share** on the player's and imported takes shows the code,
  and **Copy** puts it on the clipboard.
- ✅ File import/export in the work folder: **Save file** writes a take to `Exports`, **Import
  Inbox files** reads `Inbox`.
- ✅ **Make a pack** in the panel: the player's and imported takes, with a title, author and
  licence, shared as a code or saved as an `.sdpack`.
- ✅ A Settings page in the panel: the work folder's path with Copy, what waits in the Inbox, and
  the LOD ring of each aircraft. Opening the folder stays with App-Installer.
- ✅ The npm package `@shot-director/take-format` is ready to publish: built `dist` with types,
  a pack check in CI, and a tag-triggered workflow with trusted publishing. It is **not
  published yet**, and it will be when a tool outside this repository needs it (Remote Cockpit or
  another). Nothing in the add-on depends on npm. The steps are in CONTRIBUTING.md, "Releasing".
- ✅ App-Installer folder tools: on Shot Director's page, **Import file…** copies `.sdtake` /
  `.sdpack` files into the work folder's `Inbox`, and **Open takes folder** opens it
  (App-Installer#44).
- ✅ **More built-in takes** (42 in all, instead of launch packs: a pack only helps to share, and
  every player already has these): 14 takes made with the Shape templates and a sequence, for the
  departure, light aircraft and air to air (`SHAPED_PRESETS` in take-format). Tests keep every
  take inside the LOD ring and clear of the fuselage on a Cessna and an A320. Playing them live in
  MSFS 2020 (2026-12-18) changed a few:
  - Taxi roadside went under the engine when the aircraft turned towards it, so a fixed camera the
    aircraft reaches now ends the take (`tooClose`), and Roadside stands 24 m out.
  - A fixed camera starts inside the player's LOD ring, and a pass-by that reaches the ring ends as
    finished, without a message.
  - Strip side was the same shot as Runway edge once fitted, so it became a pull-back (Chase with a
    negative push-in, which the template now allows), with two more in flight, Pull away and Wide
    pull-back: zoom-outs made by distance (ADR-0006).
- ✅ **Built-in takes for the aircraft flown.** Every built-in take is a recipe, built in the panel
  for the aircraft flown now from its size and engines, and recorded with that size as its fit, so
  it plays as built: no fit clamp (4×) between a Cessna and a 747, and no take bound to the A320
  family. A camera framing the whole aircraft keeps its angle round the middle, at a distance in
  proportion to the aircraft's biggest dimension; a point on the airframe keeps its place across
  the wingspan and along the length; Walk-around and Engine come from their templates everywhere,
  finding the aircraft's engines; Wing view keeps clear of the fuselage side and above the near
  nacelle. On the A320 the 26 drawn takes build exactly as drawn (golden vectors unchanged for
  them).
- ✅ **Page**: the flightsim.to copy (kept with the launch media, outside the repo) covers Shape,
  Measure, views, sequences, sharing and the known limits, with the trailer and the screenshots
  (done 2026-12-20).
- ✅ **Launch videos**, made with the `media:studio` skill and filmed in the simulator by playing
  takes through the client data API. Long-form videos are narrated in a natural female voice.
  - YouTube, 16:9: the trailer, a **full tutorial** (12:45, seven chapters: playing takes, Shape,
    Measure, sharing and packs; filmed at Innsbruck on the CJ4, C172 and A32NX), a **full
    showcase** (one flight from the gate to the cruise) and a **quick showcase**.
  - YouTube Shorts, 9:16: a **showcase** and a **tutorial** ("a cinematic camera in 3 clicks").
  - Each comes with thumbnails, a title, a description, tags and subtitles (all done 2026-12-20).
- ✅ **Public releases** on GitHub, flightsim.to and App-Installer's Stable channel: 0.1.1
  (2026-12-20) and 0.2.0 (2026-12-28), with the airport spots and the Director.

| Check                            | 2020 | 2024 | Note                                                                                             |
| -------------------------------- | ---- | ---- | ------------------------------------------------------------------------------------------------ |
| Share and Copy a code            | ✅   | ⬜   | 2026-12-13                                                                                       |
| Save file, Import Inbox files    | ✅   | ⬜   | 2026-12-13                                                                                       |
| App-Installer folder tools       | ✅   | ⬜   | 2026-12-13, on the Steam edition                                                                 |
| Built-in takes, parked to cruise | ✅   | ⬜   | 2026-12-18: 40 takes on the A32NX, on a departure from Athens to FL270, started over client data |
| Fixed-camera endings, pull-backs | ✅   | ⬜   | 2026-12-18                                                                                       |
| Takes built for a light twin     | ✅   | ⬜   | 2026-12-18, DA62 in flight: 9 takes finished, framed on the twin                                 |
| Walk-around, Engine by template  | ✅   | ⬜   | 2026-12-18, A32NX at the gate: both finished                                                     |
| The package loads and plays      | ✅   | ✅   | 2024 confirmed by the user, 2026-12-20 (S11)                                                     |

## Phase 3: Compose — ⬜

Keyframe editor, timeline, scrub, live record, undo/redo, drafts. Spike S6 found that the free
camera's pose can't be read in MSFS 2020, so keys are placed with Shot Director's own camera
(ADR-0007).

## Phase 4: Direct — 🟡 started

- ✅ **Sequences** (Shape a take → Sequence…): the aircraft's views by role and library takes, in
  order, cut or glided, saved as one take that fits any aircraft. A saved sequence opens again in
  Sequence with **Edit**, step by step (2026-12-18); imported ones carry only their shots.
- ✅ **Anchors**: cameras ride with the aircraft, as they always did, or stay level (Shape's Camera choice);
  a `world` shot stands at a place in the world (format v6, ADR-0008).
- ✅ **Airport spots**: cameras beside the runways of the airport around, found and measured by themselves
  (ADR-0009).
- ✅ **Triggers** (Director page): cues that start a take on a flight event, armed as a list and watched
  by the module (ADR-0011).

| Check                          | 2020 | 2024 | Note                                                                     |
| ------------------------------ | ---- | ---- | ------------------------------------------------------------------------ |
| Sequences                      | ✅   | ⬜   | 2026-12-15, A310: views, a stand-in and a take, with a glide             |
| Level and world cameras        | ✅   | ⬜   | 2026-12-24: X Cub and 747-8                                              |
| Airport spots                  | ✅   | ⬜   | 2026-12-24, 747-8 at Schiphol, Madrid and Aspen                          |
| S13 camera angles in a bank    | ✅   | ⬜   | XCub, 2026-12-24                                                         |
| S14 far cameras                | 🟡   | ⬜   | Holds to 2 km, but a light aircraft is a dot by 500 m                    |
| S15 airport data in the module | ✅   | ⬜   | Runways are read; towers are no use as cameras                           |
| S16 ground height at a runway  | ✅   | ⬜   | Read from an unseen object (ADR-0009)                                    |
| S17 ground shaking             | ✅   | ⬜   | About half the shaking (ADR-0010); 2024 may time its frames differently  |
| S18 what the triggers read     | ✅   | ⬜   | A32NX and TBM 930; the A32NX needs its own variables                     |
| Director, a whole departure    | ✅   | ⬜   | 2026-12-28, A32NX and TBM 930, flown by script; arrival whole on the TBM |

## Phase 5: Remote Cockpit — 🟡 groundwork

- ✅ The module's client data API (`ShotDirector.Command` and `ShotDirector.Status`).
- ⬜ Import and playback on the Remote Cockpit side.

| Check           | 2020 | 2024 | Note                                                                 |
| --------------- | ---- | ---- | -------------------------------------------------------------------- |
| Client data API | ✅   | ⬜   | 2026-12-13: Play, Stop, replace and a refusal, with the panel closed |
| Remote Cockpit  | ⬜   | ⬜   | Import and playback are not built yet                                |
