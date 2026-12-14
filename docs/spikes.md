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

- The panel header shows the module version and the aircraft title within a second of opening.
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

## S5: field of view in 6DOF

**Steps.** During a 6DOF take, zoom (default `=`/`-`), or send the `ZOOM_IN` / `ZOOM_OUT` /
`ZOOM_1X` events through SimConnect. (The 2020 SDK has no zoom or FOV SimVar to watch or set.)

**Pass.** Zoom changes stay applied while the module keeps placing the camera, and can be written.

**Fallback.** No FOV keys in v1.

## S6: reading the free camera's pose

**Steps.** In drone mode, watch `CAMERA REQUEST ACTION`, `CAMERA GAMEPLAY PITCH YAW:0/1` and any
camera position SimVars in the watcher while you move it.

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

## Results

| Spike                    | 2020                          | 2024           | Notes                                                                      |
| ------------------------ | ----------------------------- | -------------- | -------------------------------------------------------------------------- |
| S1 6DOF from WASM        | ✓ 2026-12-13 (A32NX)          |                | Gate orbit to the end, Stop, replace; driven over client data              |
| S2 CommBus               |                               |                |                                                                            |
| S3 panel lifecycle       | ✓ 2026-12-14 (A32NX)          |                | Closed, reopened and undocked during Walk-around; Stop from the undocked   |
| S4 eyepoint / size       | ✓ 2026-12-13 (CT, A32NX)      |                | Eyepoint read live; shape estimated; checked by screenshots on both        |
| S5 FOV                   | ✗ 2026-12-14 (A32NX)          |                | Zoom keys and zoom events do nothing: see below. No FOV in v1 (ADR-0006)   |
| S6 camera pose           |                               |                |                                                                            |
| S7 hotkeys               | ✗ 2026-12-13 (A32NX)          |                | No key reaches a take: see below. Kill switch: the panel's Stop            |
| S8 paste                 | ✓ 2026-12-13 (A32NX)          |                | A code copied with Share pasted into Import and added the take             |
| S9 CI toolchain          | ✓ 2026-12-13                  | ✓ same package | cargo-msfs + clang 17; the module imports SimConnect_CameraSetRelative6DOF |
| S10 `.spb`               | ✓ built 2026-12-13 (SDK 2020) |                | Toolbar button still to check in the sim                                   |
| S11 one package          |                               |                |                                                                            |
| S12 other camera add-ons |                               |                |                                                                            |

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

**S5 in MSFS 2020, 2026-12-14 (A32NX, parked).** Zoom can't be changed during a take, nor set
from outside the simulator:

- The player's zoom keys did nothing while a 6DOF take played.
- 15 `ZOOM_IN`, 30 `ZOOM_OUT` and one `ZOOM_1X` sent from a SimConnect client during a fixed shot
  were accepted (no exception) and left the frame unchanged. The same events did nothing in the
  cockpit view either, with no take playing: the simulator ignores them.
- `SimConnect_CameraSetRelative6DOF` takes a position and angles only, and the SDK has no zoom
  SimVar, so the module can't set it either.

The fallback is taken: no FOV in takes for now ([ADR-0006](adr/0006-no-fov-in-msfs-2020.md)).
Still to try: MSFS 2024, whose Camera API may offer a field of view.
