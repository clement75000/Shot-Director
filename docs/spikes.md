# Phase 0 spikes

The spikes answer the questions that decide how Phase 1 is built. Each one has steps to run in the
simulator, the result that confirms the plan, and the fallback to use if it fails. Record the
outcome in the table at the end, and write an ADR for each fallback taken.

## Before you start

1. Download the `shot-director-<version>` zip from the latest CI run (Actions → CI → artifact), or
   from the `dev-build` prerelease.
2. Unzip it into the Community folder, so you get `Community/shot-director/manifest.json`.
3. Watch the logs:
   - **Developer Mode → Debug → Console** shows lines starting `[Shot Director]`;
   - `shot-director.log` sits in the package's work folder:
     `…\LocalState\packages\shot-director\work\` (MS Store) or
     `…\Microsoft Flight Simulator\packages\shot-director\work\` (Steam).
4. Until the `.spb` is built (S10), there is no toolbar button. Do S10 first.

## S10: the toolbar `.spb` (do this first)

**Steps.** Follow `package/README.md`: build the `.spb` with the MSFS 2020 SDK, copy it, run
`pnpm package --record-spb`, and commit.

**Pass.** A local `pnpm package` puts `InGamePanels/InGamePanel_ShotDirector.spb` in the zip.
With it installed, the toolbar shows a camera icon named "Shot Director".

**Fallback.** None needed: this is the documented route. If the package tool fails, try Project
Editor → Build All in Developer Mode.

## S1: placing the camera from the module

**Steps (2020).**

1. Load a flight at a gate with the A32NX.
2. Open the panel and play **Gate orbit**.

**Pass.**

- The camera orbits smoothly around the aircraft for 20 s, then the cockpit view comes back.
- The log shows no `CameraSetRelative6DOF failed`.
- The module loaded at all: the log has `Shot Director … starting`. If
  `SimConnect_CameraSetRelative6DOF` isn't available to WASM, the module fails to load instead.

**Steps (2024).** The same, with the same package.

**Fallback.**

- 2024: a 2024-only build with the SU5 Camera API.
- 2020: relay through an external companion exe (as Remote Cockpit does).

## S2: CommBus between the panel and the module

**Pass.**

- The panel header shows the aircraft title within a second of opening, and Settings shows the
  module's version.
- Play and Stop answer at once. Errors come back as notices (for example, play **Air flyby**
  while parked: "Only in flight.").

**Fallback.** L:vars or client data polled from the panel.

## S3: panel lifecycle

**Steps.** Start **High orbit** in flight, then:

1. close the panel;
2. reopen it;
3. undock it (or move it to another monitor);
4. press Stop.

**Pass.**

- The take keeps playing while the panel is closed.
- The reopened panel shows it playing, with the right elapsed time.
- Stop works from the undocked panel.
- Note the window size you like: `defaultWidth`/`defaultHeight` in
  `InGamePanel_ShotDirector.xml` are a first guess.

**Fallback.** None needed: all state is already in the module.

## S4: eyepoint and size

The module reads `EYEPOINT POSITION` and `WING SPAN`, and estimates the length and nose
(`docs/architecture.md`, "Fitting any aircraft").

Found on 2026-12-13 (MSFS 2020, Flight Design CT): with the A32NX eyepoint assumed, every 6DOF
camera landed 15 m aft and 2.35 m low, under the apron. `EYEPOINT POSITION` and
`STRUCT ENGINE POSITION:n` (from 1) work from SimConnect, in feet from the reference point;
`CONTACT POINT POSITION` returns zeros. On the A32NX (FlyByWire, Air France livery) the simulator
gives the eyepoint (−0.53, 1.33, 13.33), not the `[0, 2.5, 15]` assumed before: cameras were 0.53 m
left and 1.17 m low (the walk-around's eye at 0.5 m). Its estimated nose, 15.83 m, lines the
presets up along the length exactly where they played before. `ATC MODEL` reads `A20N`.

**Steps.** Play **Walk-around** on the A32NX, then on a small aircraft (for example the C172).

**Pass.**

- On the A32NX, the camera walks at eye height around the aircraft and doesn't sit in the fuselage.
- On the C172, the panel shows a scale of about ×0.31, and the walk-around stays around the
  aircraft. The log has an `aircraft:` line with its estimated length (about 8.3 m) and nose.
- Write down where the camera ends up wrong. For a DevMode check, these SimVars may give the
  eyepoint: `EYEPOINT POSITION` (if it exists in your SDK), `STATIC CG TO GROUND`.

**Fallback.** A per-aircraft calibration wizard (20 s), saved in an aircraft fit profile.

Found on 2026-12-14 (MSFS 2020, A32NX parked), with still cameras played through the client data
API and screenshots, then with Measure itself: in the frame takes play in, the A32NX's nose tip
is at **13.6 m** (1 m up; inside at 13.5) and the end of its tail cone at **−24.4 m** (2.5 m up),
so 38.0 m long (the real aircraft is 37.57 m; the APU exhaust sticks out). The
estimated nose, 15.83 m, is 2.2 m too far forward: the aircraft's `cameras.cfg` puts its
`eyepoint` 0.3 m behind the nose tip and moves the pilot camera 2.3 m aft
(`InitialXyz = -0.045, 0.77, -2.274`), so "a little ahead of the eyepoint" misses. No SimVar shows
that. A camera on the axis looking at the nose makes the nose easy to find: just outside, the view
shows the radome; once inside the skin, it changes at once (the nose-gear bay, or the world). The
height matters, as the nose curves back below its tip, and the tail cone sweeps up: at the
eyepoint's height the camera passes under it. This became Measure (`docs/ux-flows.md`): the
fallback, built. Measured, the presets play the A32NX a little better than estimated (Nose gear
centres the wheel), so their A320 fit stays as it is.

## S5: field of view in 6DOF

**Steps.** During a 6DOF take, zoom (default `=`/`-`), send the `ZOOM_IN` / `ZOOM_OUT` /
`ZOOM_1X` events through SimConnect, or write the zoom SimVars (`COCKPIT CAMERA ZOOM`,
`CHASE CAMERA ZOOM`, `DRONE CAMERA FOV`).

**Pass.** Zoom changes stay applied while the module keeps placing the camera, and can be written.

**Fallback.** No FOV keys in v1.

## S6: reading the free camera's pose

**Steps.** In drone mode, record `CAMERA REQUEST ACTION`, `CAMERA GAMEPLAY PITCH YAW:0/1` and any
camera position SimVars from a SimConnect client while you move it.

**Pass.** Position and orientation can be read relative to the aircraft. This would make a
"capture this view as a keyframe" button possible.

**Fallback.** Capture only from Shot Director's own camera, whose pose we always know.

## S7: hotkeys and controller buttons

**Steps.** No code yet: in DevMode, look at whether the input events (2024) or a
`MapInputEventToClientEvent` mapping (2020) can reach the module.

**Pass.** One bindable key could stop a take with the panel closed (the kill switch).

**Fallback.** Panel buttons only.

## S8: pasting a share code

**Steps.**

1. Copy a share code to the clipboard: **Share** → **Copy** on one of your takes in the panel, or
   any `SD1.` code.
2. Paste it into the Import field (Ctrl+V).

**Pass.** The code appears in the field, Import adds the take, and typing in the field doesn't
move the aircraft or the camera (the panel asks the simulator to stop reading keys while the
field has focus).

**Fallback.** Files only, through the work folder.

## S9: CI toolchain (checked by CI)

**Pass.** The `Build package` job downloads the SDK through cargo-msfs, compiles with clang 17,
and the zip contains `modules/shot-director.wasm`.

**Fallback.** A self-hosted Windows runner on the development PC, private repository only.

## S11: one package for both simulators

**Pass.** S1 to S3 pass in MSFS 2024 with the package built against the 2020 SDK.

**Fallback.** Two package variants from the same CI.

## S12: living with other camera add-ons

**Steps.** With ChasePlane (or CineCam) running, play a take, then use their camera.

**Pass.**

- Shot Director either plays, or ends cleanly with "viewPicked" or "notShown".
- The other add-on keeps working afterwards.
- Nothing fights over the camera frame by frame.

**Fallback.** Detect the other add-on, warn in the panel, and document it.

## S13: the camera's angles in a bank

**Steps.** Freeze the aircraft nose up and banked. Hold a camera whose level position and aim are
turned into the aircraft's axes, from behind, the side and the front.

**Pass.** The horizon is straight and the aircraft stays in the middle.

**Fallback.** Level the position only, and document the tilted horizon.

## S14: a camera far from the aircraft

**Steps.** Hold cameras 30 m to 2 km out, then leave one at a world point beside a runway while
the aircraft passes at 70 and 140 kt.

**Pass.** The camera holds, the aircraft can be made out, and the background stays still.

**Fallback.** A shorter range, or no far cameras.

## S15: airport data in the module

**Steps.** From the module, ask SimConnect for the airports around and the nearest one's tower and
runways.

**Pass.** The module still loads, and the data matches the airport.

**Fallback.** The panel's own airport listener.

## S16: the ground's height at a runway

**Steps.** Compare the altitude and slope of the airport data with `GROUND ALTITUDE` along runways, read
under the aircraft. Then read it from a small object put there instead.

**Pass.** The camera's height above the ground is known to about a metre.

**Fallback.** Cameras well above the ground, or no spots.

## S17: the ground shaking in shots from a still camera

**Steps.** Leave a camera beside a runway, facing one way, while an aircraft flies by. Measure how much
the ground moves in the picture, with the camera placed for the aircraft's last position and for
predicted ones.

**Pass.** A prediction that clearly lowers the shaking.

**Fallback.** Leave it as it is.

## S18: what the triggers read

**Question.** Do `GEAR HANDLE POSITION`, `BRAKE PARKING POSITION` and `ON ANY RUNWAY` follow the aircraft,
third-party ones included (the A32NX), and does opening the pause menu send `SimStop`, which disarms?

**Status.** Run on 2026-12-28 in MSFS 2020 at Orlando. With the A32NX:

- `BRAKE PARKING POSITION` stays off. `L:A32NX_PARK_BRAKE_LEVER_POS` follows the brake.
- `GEAR HANDLE POSITION` follows the gear, not the lever: a Gear up cue fired 12 s late.
  `L:A32NX_GEAR_HANDLE_POSITION` follows within half a second.
- `ON ANY RUNWAY` read 1 when the flight loaded on the runway. After a flight and a move back to the same
  place, it read 0 there and further along the runway. The module works it out from the runways instead.

With the A32NX's own variables, the Parking brake cue fires, and Gear up and Gear down fire 0.6 s after
the lever is moved. After a landing, Runway vacated fired 3 s after the aircraft crossed the edge, worked out
from the runways. The pause menu leaves the cues armed. Quitting, a crash, or moving the aircraft over SimConnect
disarms them.

The TBM 930, a stock aircraft, uses the simulator's own variables: the Parking brake cue fires, and the gear
cues fire 0.2 s after the lever.

## Results

| Spike                    | 2020                     | 2024           | Notes                                                                         |
| ------------------------ | ------------------------ | -------------- | ----------------------------------------------------------------------------- |
| S1 6DOF from WASM        | ✓ 2026-12-13 (A32NX)     | ✓ 2026-12-20   | Gate orbit to the end, Stop, replace; driven over client data                 |
| S2 CommBus               | ✓ 2026-12-14 (A32NX)     | ✓ 2026-12-20   | Status under a second after opening; Play, Stop and notices within 0.15 s     |
| S3 panel lifecycle       | ✓ 2026-12-14 (A32NX)     | ✓ 2026-12-20   | Closed, reopened and undocked during Walk-around; Stop from the undocked      |
| S4 eyepoint / size       | ✓ 2026-12-13 (CT, A32NX) |                | Eyepoint read live; shape estimated; checked by screenshots on both           |
| S5 FOV                   | ✗ 2026-12-14, 12-18      |                | Nothing changes the zoom during a take: see below. No FOV (ADR-0006)          |
| S6 camera pose           | ✗ 2026-12-14 (A32NX)     |                | The drone's pose can't be read; the cockpit look can. ADR-0007                |
| S7 hotkeys               | ✗ 2026-12-13 (A32NX)     |                | No key reaches a take: see below. Kill switch: the panel's Stop               |
| S8 paste                 | ✓ 2026-12-13 (A32NX)     |                | A code copied with Share pasted into Import and added the take                |
| S9 CI toolchain          | ✓ 2026-12-14             | ✓ same package | cargo-msfs + clang 17 with `-mcpu=mvp`; the CI module plays in the sim        |
| S10 `.spb`               | ✓ 2026-12-14             | ✓ 2026-12-20   | Built with SDK 2020; the toolbar button opened the panel all session          |
| S11 one package          | –                        | ✓ 2026-12-20   | The 2020-built package works in MSFS 2024, confirmed by the user              |
| S12 other camera add-ons |                          |                |                                                                               |
| S13 camera angles        | ✓ 2026-12-24 (XCub)      |                | Position and angles are in the aircraft's axes; bank has the other sign       |
| S14 far cameras          | partly, 2026-12-24       |                | Holds to 2 km; a light aircraft is a dot by 500 m; judder in fast passes      |
| S15 airport data         | ✓ 2026-12-24             |                | The module loads and reads runways; towers are missing or at ground level     |
| S16 ground height        | ✓ 2026-12-24             |                | Runway altitudes are wrong by up to 52 m; an unseen object reads it. ADR-0009 |
| S17 ground shaking       | ✓ 2026-12-24 (NXCub)     |                | One frame late; the next step can be known. About half the shaking. ADR-0010  |
| S18 trigger readings     | ✓ 2026-12-28             |                | A32NX, TBM 930. The A32NX needs its own variables; the runway is worked out   |

**S13 in MSFS 2020, 2026-12-24 (XCub at Amsterdam, frozen 10° nose up in a 25° right bank).** Judged
on screenshots:

- `SimConnect_CameraSetRelative6DOF` reads the angles in the aircraft's axes, like the position.
  Sent as given, the horizon leans with the aircraft.
- Turned into those axes as heading, then pitch, then bank, a level aim gives a straight horizon
  from behind, the side and the front quarter. The bank argument is positive to the **left**: a
  right bank is sent negative.
- Parked on its tailwheel (10° nose up), a camera 12 m behind at 1.7 m above the ground, placed the
  way `fromGround` paths are now, was **under the runway**. Levelled, it was where it should be.

**S14 in MSFS 2020, 2026-12-24 (XCub, 10.5 m span, 1920 × 1080).**

- The camera holds at every distance tried, 30 m to 2 km.
- The aircraft can be made out to 100–200 m, is a few pixels at 300 m and a dot by 500 m. A bigger
  aircraft was not tried.
- In a pass, the ground near a camera left at a world point jumps from frame to frame: 9 to 12 px
  RMS (of 1280) with the module's own `fixed` shot, 7 to 12 px from an external client, and 0.01 px
  with the aircraft still. The simulator ran at about 27 frames a second. The camera is placed
  from the aircraft's last known position, so uneven frames move it; roadside takes already do this.
  The jumps were measured on grass close by, with peaks over 40 px: take them as an order of size.

**S15 in MSFS 2020, 2026-12-24.** A module that calls `SimConnect_RequestFacilitiesList_EX1`,
`SimConnect_AddToFacilityDefinition` and `SimConnect_RequestFacilityData` loads and gets answers:

- At Amsterdam: 310 airports around, in one message, then all six runways with their centre,
  length, width and slope. At the main menu the list is empty, with `dwOutOf` 0.
- Runway headings are **true** (Page 15 reads 170°). Displaced thresholds come in metres
  (`PRIMARY_THRESHOLD`, `SECONDARY_THRESHOLD`).
- **Towers are no use as cameras.** Of 16 airports, 5 have none (Nice, Seattle and Los Angeles among
  them, given as 0, 0). The altitude is the ground's, in metres, not the cab's. At the other 11 the
  nearest threshold is 435 m to 1.8 km away, where S14 shows a dot.
- Moving the aircraft (`Initial Position`) clears the module's aircraft for about a second: a take
  sent at once is refused with "Load a flight first."

**S16 in MSFS 2020, 2026-12-24.** The airport data can't place a camera; an object can:

- `SLOPE` is in degrees and rises along the primary heading (Aspen: 1.145°, 49 m over 2,440 m).
- `ALTITUDE` has no fixed meaning. It is the primary end's at Aspen and the middle's at Courchevel. At
  Madrid one end's ground is 17 m above it, at one of Seattle's runways 32 to 52 m below. The
  airport's `START` records repeat it, the same at both ends.
- `SimConnect_AICreateSimulatedObject` with the stock `VfxSpawner` (an empty model) on the ground, then
  `GROUND ALTITUDE` from it: within 2 cm of the aircraft's own reading at 5 places in Madrid. 16 objects
  were made and read in 0.08 s, and gave the same heights (to 0.2 m) with the aircraft 0.5, 3, 8 and
  15 km away.
- Where the terrain is not loaded yet, just after the aircraft is moved, the height reads 0.

**S17 in MSFS 2020, 2026-12-24 (NXCub at Saint-Barthélemy, 60 to 80 kt, camera 300 to 480 m away, about 30
frames a second).**

- A camera sent on one frame is drawn on the next, from the module as from an external client. With one
  frame of prediction the distant hills stand still, to 0.1 px.
- The ground close by still jumps, in step with how uneven the frames are. A prediction by the usual step
  doesn't help: the steps vary by 2 to 4 ms.
- The simulator's step is the real time between two earlier frames. `Frame` and `PauseFrame` only give
  the step just made. The best estimate of the next frame's time is the real time of the frame before
  this one, plus a constant: 1.4 to 1.9 ms off, where the usual step is 2 to 4.4 ms off.
- The simulator sometimes sends the same frame twice. The first version took that for a pause, and the
  camera jumped.
- Five flights without the prediction and five with it, in turn: frame-to-frame jumps of 6.1 px
  against 2.8 px (80th percentile), and 11.1 against 6.0 px (95th). Every flight with it shook less than
  every one without. Five more with the merged build, after a restart: 3.2 px and 5.6 px.
- Real take-offs shake more than the first ones measured (0.5 to 1.8 px RMS sideways with the prediction,
  0.9 to 2.9 without). Four with the merged build gave 1.2 to 4.7 px: most frames move by 1 or 2 px, and
  now and then one jumps by 5 to 20 px. The cause is not confirmed; a frame much longer or shorter than
  expected is the likely one. No take-off without the prediction was flown in that session to compare.

**S7 in MSFS 2020, 2026-12-13 (A32NX, parked).** No key can stop a take:

- `SimConnect_MapInputEventToClientEvent` from a SimConnect client (Shift+Ctrl+U, Shift+Ctrl+K,
  Ctrl+Shift+F11, the input group on at the highest priority): every call is accepted, but key
  presses never arrive.
- While a take plays, the simulator ignores the player's view keys: End (view mode), Insert
  (drone), F10 (cockpit view), Ctrl+1, keypad 8 and the joystick hat left the camera in our 6DOF
  state (`CAMERA STATE` 7) and the take played on. So `viewPicked` doesn't fire from keys; it
  stays as a guard for anything else that changes the camera.
- Keys synthesized with `SendInput` don't reach the simulator at all (End did nothing even with
  no take playing), so this can only be checked by hand.

The kill switch is therefore the panel's Stop (the toolbar button reopens the panel), and Stop
through the client data API for external apps. Still to try: a joystick button through the same
mapping, and the input events of MSFS 2024.

**S3 in MSFS 2020, 2026-12-14 (A32NX, parked).** Walk-around (1:25) started from the panel:

- The panel was closed 23 s in and reopened from the toolbar 8 s later. The take played on, and the
  reopened panel showed it with 0:53 left, the right time.
- In a second run the panel was undocked, and Stop in the undocked window ended the take
  (`take ended: stopped`).
- The default size (`defaultWidth="22"`, `defaultHeight="60"`, 616 × 972 px on a 1080p screen)
  was kept: nothing to change.

**S5 in MSFS 2020, 2026-12-14 (A32NX, parked).** The 6DOF camera has a field of view of its own,
and nothing changes it:

- The player's zoom keys did nothing while a 6DOF take played.
- 15 `ZOOM_IN`, 30 `ZOOM_OUT` and one `ZOOM_1X` sent from a SimConnect client were accepted (no
  exception) and left the frame unchanged, during a take and in the cockpit view alike.
- `COCKPIT CAMERA ZOOM`, `CHASE CAMERA ZOOM` and `DRONE CAMERA FOV` exist (percent, 50 by default)
  and can be written. Writing `COCKPIT CAMERA ZOOM` = 95 zooms the cockpit view at once. During a
  take (`CAMERA STATE` 7), writing each of the three to 95 (and the drone's to 5) left the frame
  unchanged, and a cockpit zoom of 95 set before the take started wasn't carried into it.
- `SimConnect_CameraSetRelative6DOF` takes a position and angles only.

The fallback is taken: no FOV in takes for now ([ADR-0006](adr/0006-no-fov-in-msfs-2020.md)).
Still to try: MSFS 2024, whose Camera API may offer a field of view.

**S5 re-run in MSFS 2020, 2026-12-18 (A32NX, parked).** The routes the first run left out, during
a still 6DOF take (`CAMERA STATE` 7), each compared with the frame before it (SSIM over the 3D
view, screenshots looked at too). Nothing changed the frame:

- From a SimConnect client: 20 `ZOOM_PLUS`, 40 `ZOOM_MINUS`, 40 `ZOOM_IN_FINE`, 40
  `ZOOM_OUT_FINE`, `VIEW1_ZOOM_SET` at 512 and at 16, `VIEW2_ZOOM_SET` at 512, 20 `ZOOM_IN`.
- From inside the simulator, through `SimVar.SetSimVarValue` in an A32NX instrument page (the route a
  gauge or `trigger_key_event` takes): 40 each of `K:ZOOM_IN`, `K:ZOOM_PLUS` and
  `K:ZOOM_IN_FINE`, then `K:VIEW1_ZOOM_SET` and `K:VIEW2_ZOOM_SET` at 1024.
- `COCKPIT CAMERA ZOOM` and `CHASE CAMERA ZOOM` at 95 and `DRONE CAMERA FOV` at 5, written from the
  same page: they read back as written (an L var written there read back too), the frame stayed the
  same.

ADR-0006 stands for MSFS 2020. MSFS 2024's Camera API is still the only open route.

**S6 in MSFS 2020, 2026-12-14 (A32NX, parked).** The free camera's pose can't be read:

- No SimVar gives the camera's position: `CAMERA POSITION`, `CAMERA LATITUDE`, `CAMERA ALTITUDE`
  and similar names are unrecognised (SimConnect exception 7). The SDK has no camera call besides
  `SimConnect_CameraSetRelative6DOF`, which only writes.
- The drone was switched on by writing `CAMERA STATE` = 4, then flown and turned by hand for 37 s.
  Every camera SimVar stayed the same throughout: `CAMERA GAMEPLAY PITCH YAW:0/1` stayed at 0,
  `CAMERA REQUEST ACTION` at 0, `DRONE CAMERA FOCUS` at 0.
- In the cockpit view, `CAMERA GAMEPLAY PITCH YAW:0/1` (degrees) follows the player's head look,
  from −24° to +28° in pitch and −143° to +101° in yaw. With the eyepoint already known (S4), a
  cockpit look can be captured: a direction, from a known place.

The fallback is taken: keyframes come from Shot Director's own camera
([ADR-0007](adr/0007-keyframes-from-our-own-camera.md)).

**S2 in MSFS 2020, 2026-12-14 (A32NX, parked).** Timed through the Coherent GT debugger:

- After a reload of the panel, the header showed "Airbus A320 Neo Air France F-GITK · On the
  ground · 0 kt" within about 0.75 s. Settings showed "Module 0.1.0-local".
- Play on Gate orbit showed it playing 72 ms after the click, and Stop cleared it 131 ms after.
- Play on Air flyby while parked showed the notice "Only in flight." 33 ms after the click.
- The console had no warnings or errors.

**S10 in MSFS 2020, 2026-12-14.** The panel was opened, closed and reopened from its toolbar
button throughout the S2, S3, S5 and S6 runs.

**S9 in MSFS 2020, 2026-12-14.** CI's module built until then never started: MSFS didn't compile
it and it wrote no log. Clang 17 uses sign-ext and mutable-globals by default, and MSFS 2020 skips
a module that declares them. The SDK's own clang (LLVM 15) uses bulk-memory only.
`wasm/build-wasm.sh` now builds with `-mcpu=mvp -mbulk-memory`, and the package assembly refuses a
module that uses anything else. The CI package 0.1.0-dev.76 then started, and played Gate orbit
to the end on the A32NX.
