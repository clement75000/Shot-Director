# Roadmap

The market analysis puts making and sharing moves first. The first public release is therefore
Play + Shape + Share, not Play alone.

_Status as of 2026-12-21._ ✅ done · 🟡 in progress or partly done · ⬜ not started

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
- 🟡 Spikes: 10 of 12 recorded for MSFS 2020 in [spikes.md](spikes.md); in MSFS 2024 the same
  package runs (S11, 2026-12-20), the Camera API spikes are still to run.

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

**Next:** MSFS 2024: S5 and S6 with its Camera API, S7 with its input events. S12
(ChasePlane or CineCam) is postponed.

## Phase 1: Play + Shape — 🟡 in progress

- ✅ **Fit.** Takes fit any aircraft axis by axis (wingspan across, length along with the noses
  lined up); the module reads the eyepoint, engines and wingspan and estimates length and nose.
  Takes can be bound to aircraft types (`when.aircraft`). **Measure** (Settings) finds the nose
  and tail with Shot Director's own camera and keeps them per aircraft type in the work folder,
  because the estimate can be metres off (the A32NX's eyepoint sits at its nose, S4). **Points of
  interest** (format v3): shots can be placed near an engine and find it on any aircraft, with
  the Engine template in Shape. **Measurements are shared** as `.sdfit` files and `SD1.` codes
  (Settings → Measured aircraft → Share), and import from a pasted code or the Inbox (checked live
  in MSFS 2020, 2026-12-14: an imported A20N measurement applied at once to the parked A320neo). **The gear
  is a point of interest too** (format v5, 2026-12-21): MSFS 2020 returns zeros for contact points, so the
  wheels of its own aircraft come from their files (28 types, told by wingspan and first engine) and
  others are estimated. Shape has a Gear template, and Nose gear and Main gear follow the wheels. Checked live in MSFS 2020 the same day, parked, with still cameras aimed at each wheel: exact on the FlyByWire A32NX, the NXCub and the XCub (told apart by its tail wheel); estimated on iniBuilds' A310 and A320neo, within about a metre, with the wheels in frame in every shot. Checked in flight on the A32NX (2026-12-21, autopilot on, 220 kt): exact, and the wheels stay in frame while the gear retracts. Not yet tried in MSFS 2024. Measure was checked
  live in MSFS 2020, 2026-12-14, on the A32NX (nose 13.6 m, length 38.0 m) and the C172 (spinner
  tip at 2.8 m; slim tips pass beside the camera, which runs 0.1–0.2 m right of the centreline, so
  the player stops where the tip is level with it). Measured again on 2026-12-15 (747-8i, CJ4,
  TBM 930): the nose sits at 0.42 of the length without a propeller in it, so the estimate uses
  that instead of the eyepoint (it was 7.5 m off on the 747 and 10.6 m on the CJ4). Checked on the
  787-8, measured afterwards: 1.2 m off, where the eyepoint put it 30.2 m off.
- 🟡 **Views by role** (format v4). A view shot can say what it shows (`role`: captain, first
  officer, left/right window, wing and engine, tail, belly) and plays the flown aircraft's own view
  of it, from a view map, or a still camera standing in. Maps are built in for the aircraft that
  come with MSFS 2020 (from their `cameras.cfg`: fixed views are numbered in the order of the
  `FixedOnPlane` cameras, seats in the order of the `Pilot` ones, found live on the A310,
  2026-12-15), and players name views themselves in **Views** (Settings), by hand or with **Scan**
  (`CAMERA VIEW TYPE AND INDEX MAX` counts them), and share them as `.sdviews` files and codes.
  Seats & windows and Exterior cams now play on any aircraft. The simulator gives the type
  translated when it can (`ATC MODEL` is "Caravan" for the C208), so the built-in maps carry those
  names too. Checked live in MSFS 2020 on the A310 and the C208 (2026-12-15): the presets play
  each aircraft's own views, Scan skips the seats the aircraft lacks (the simulator reports one for
  a frame before showing another, so a view must hold for a second), and stand-ins sit clear of
  nacelles and wing struts. Not yet tried in MSFS 2024.
- ✅ **Presets for any aircraft.** Walk-around, Engine and Wing view were drawn for the A320 family
  and rebuilt elsewhere (checked live on the A310 and the C208, 2026-12-15). Since 2026-12-18 every
  built-in take is a recipe for any aircraft (Phase 2, "Built-in takes for the aircraft flown").
- ✅ **Guards.** The Shape preview flags a path past the LOD ring, through the fuselage, or a
  fixed camera that loses the aircraft early. Ground floor applied by the evaluator. The LOD ring
  is set per aircraft type in Shape (from its wingspan until set), and every take plays with it.
- ✅ **Shape templates.** Orbit, Flyby, Chase, Reveal, Roadside, Walk-around and Fixed cuts, with
  3–4 sliders, top and side vector previews, a live preview in the simulator, Save, Edit, and
  Remove with Undo. Takes are kept between sessions (DataStorage). Walk-around and Fixed cuts
  checked live on the A32NX in MSFS 2020, 2026-12-13.
- 🟡 **Kill switch.** Spike S7 found that no key reaches a take in MSFS 2020: neither a key
  mapped through SimConnect nor the player's own view keys. Until 2024's input events are tried,
  the way back is the panel's big Stop (the toolbar button reopens the panel), and Stop through
  the client data API.

## Phase 2: Share → v1.0 — ✅ done

- ✅ Packs in the format (`.sdpack`) and share-code import in the panel.
- ✅ Format spec written in [take-format.md](take-format.md).
- ✅ Release workflow publishes the package and notifies the App-Installer repo.
- ✅ Share-code export in the panel: **Share** on the player's and imported takes shows the code,
  and **Copy** puts it on the clipboard (checked live in MSFS 2020, 2026-12-13).
- ✅ File import/export in the work folder: **Save file** writes a take to `Exports`, **Import
  Inbox files** reads `Inbox` (checked live in MSFS 2020, 2026-12-13).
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
  (App-Installer#44, checked on MSFS 2020 Steam, 2026-12-13).
- ✅ **More built-in takes** (42 in all, instead of launch packs: a pack only helps to share, and
  every player already has these): 14 takes made with the Shape templates and a sequence, for the
  departure, light aircraft and air to air (`SHAPED_PRESETS` in take-format). Tests keep every
  take inside the LOD ring and clear of the fuselage on a Cessna and an A320. All 40 have now
  played live on the A32NX in MSFS 2020 (2026-12-18): the taxi, takeoff and flight takes on a
  departure from Athens to FL270, each started by the aircraft's state through the client data
  API. Taxi roadside went under the engine when the aircraft turned towards it, so a fixed camera
  the aircraft reaches now ends the take (`tooClose`), and Roadside stands 24 m out. A fixed camera
  also starts inside the player's LOD ring now, and a pass-by that reaches the ring ends as
  finished, without a message. All checked live the same day. Strip side was the same shot as
  Runway edge once fitted, so it became a pull-back (Chase with a negative push-in, which the
  template now allows), with two more in flight, Pull away and Wide pull-back: zoom-outs made by
  distance (ADR-0006), also checked live.
- ✅ **Built-in takes for the aircraft flown.** Every built-in take is a recipe, built in the panel
  for the aircraft flown now from its size and engines, and recorded with that size as its fit, so
  it plays as built: no fit clamp (4×) between a Cessna and a 747, and no take bound to the A320
  family. A camera framing the whole aircraft keeps its angle round the middle, at a distance in
  proportion to the aircraft's biggest dimension; a point on the airframe keeps its place across
  the wingspan and along the length; Walk-around and Engine come from their templates everywhere,
  finding the aircraft's engines; Wing view keeps clear of the fuselage side and above the near
  nacelle. On the A320 the 26 drawn takes build exactly as drawn (golden vectors unchanged for
  them). Checked live on the DA62 in flight (2026-12-18): Wing view, Main gear, Fuselage dolly,
  Gear and belly, Head-on, Tail chase, Wide pull-back, Wingman and Fixed cuts all finished, framed
  on the twin. Walk-around and Engine, now from their templates on the A32NX too, played live
  parked at the gate the same day: Engine from the fan back to the wing, Walk-around round the
  tail and up the other side to the nose gear, both finished.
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
- ✅ **Public release**: 0.1.1 on GitHub, flightsim.to and App-Installer's Stable channel
  (2026-12-20).

## Phase 3: Compose — ⬜

Keyframe editor, timeline, scrub, live record, undo/redo, drafts. Spike S6 found that the free
camera's pose can't be read in MSFS 2020, so keys are placed with Shot Director's own camera
(ADR-0007).

## Phase 4: Direct — 🟡 started

- ✅ **Sequences** (Shape a take → Sequence…): the aircraft's views by role and library takes, in
  order, cut or glided, saved as one take that fits any aircraft. Previewed live on the A310
  (views, a stand-in and a take, with a glide), 2026-12-15. A saved sequence opens again in
  Sequence with **Edit**, step by step (2026-12-18); imported ones carry only their shots.
- ✅ **Anchors**: cameras ride with the aircraft, as they always did, or stay level (Shape's Camera choice);
  a `world` shot stands at a place in the world (format v6, ADR-0008). Checked live in MSFS 2020 on
  the X Cub and the 747-8, 2026-12-24.
- ✅ **Airport spots**: cameras beside the runways of the airport around, found and measured by themselves
  (ADR-0009). Checked live in MSFS 2020 on the 747-8 at Schiphol, Madrid and Aspen, 2026-12-24.
- ⬜ Triggers.

## Phase 5: Remote Cockpit — 🟡 groundwork

- ✅ The module's client data API (`ShotDirector.Command` and `ShotDirector.Status`).
- ⬜ Import and playback on the Remote Cockpit side.
