# Changelog

All notable changes. Versions follow [Semantic Versioning](https://semver.org/). The Release
workflow publishes the section whose heading matches the tag.

## [Unreleased]

## [0.2.0] - 2026-12-28

### Added

- Director: cues that start takes by themselves as the flight goes, such as Rotation, Gear up or
  climbing through 1,000 ft, even with the panel closed. Start from the Departure or Arrival list, or
  make your own, then Arm. Stop gives your view back and disarms.
- Take format v6: an orbit or a path can ask for `level`, a straight horizon while the aircraft
  pitches and banks, and a `world` shot puts a camera at a place in the world, with a range of its
  own. Version 5 files read as they are; takes saved or shared from this version need it to be read.
- Airport spots: cameras beside the runways of the airport around you, at the threshold, the touchdown
  and the departure end of each. They are found by themselves and play while you are within 400 m.
- Shape has a Camera choice: Rides with the aircraft, as before, or Stays level, with a straight
  horizon.
- The landing gear is a point of interest (take format v5: `gearNose`, `gearLeft`, `gearRight`), so a
  shot near a wheel finds it on any aircraft: from the files of MSFS 2020's own aircraft, estimated
  for others. Version 4 files read as they are; takes shared from this version need it to be read.
- The package carries its takes as files, in `takes`: the built-in ones and the packs, for other apps
  such as Sim Pilot to list.
- Shape has a Gear template: low behind the main gear, closing in on the wheels. The Nose gear and
  Main gear takes now follow the flown aircraft's wheels.
- Keep it detailed (Settings, on by default): imported takes whose camera goes past the LOD ring play
  closer in, so the simulator keeps drawing the full aircraft. On the A32NX its simpler model shows a
  gear door open. For a wide shot, press Closer on the take: it plays at its full distance on that
  aircraft.

### Changed

- The LOD ring follows the aircraft's size until you set one: twice the wingspan, at least 45 m.

### Fixed

- A fixed camera placed past the aircraft's LOD ring now plays, and Shape warns about it. It used to
  end at once, such as the pack's Threshold on an A320, or start closer than the take asked.
- The ground shakes about half as much in shots from a camera that stays put, such as Taxi roadside and airport
  spots: the camera is now placed for where the aircraft will be on the next frame.
- Fixed cameras such as Taxi roadside keep a straight horizon when the aircraft is nose up or banked.
- Walk-around stays at eye height around a parked tailwheel aircraft, instead of going under the
  ground behind it.

## [0.1.1] - 2026-12-20

### Added

- Take format v1 (`.sdtake`, `.sdpack`, `SD1.` share codes) with 20 built-in takes (CC0), among them Exterior cams: the
  aircraft's own exterior cameras (CAM 1 to 13) in turn.
- The WASM module plays takes every frame:
  - 6DOF moves and the aircraft's own views;
  - Stop gives the view back.
- The toolbar panel: the library ("Fits now / All", reasons for takes that don't fit), play/stop,
  hold time, share-code import, and module and aircraft status.
- Takes travel as files in the work folder: **Save file** writes a take to `Exports`, and
  **Import Inbox files** reads the `.sdtake` / `.sdpack` files in `Inbox`.
- 12 more built-in takes, made with the Shape templates (40 in all): Gate quarter, Ramp crane,
  Runway edge and Wheels up for the departure; Propeller, Strip side, Low pass and Wingman, made on
  a Cessna 172 for light aircraft; Push in, Full circle, Under pass, and Air showcase, which plays
  the three as one sequence.
- Make a pack: pick your own and imported takes, give a title, author and licence, then copy the
  pack's share code or save it as an `.sdpack` in Exports.
- A Settings page: the work folder's path with Copy, what is in its Inbox and Exports, the LOD ring
  of each aircraft with Reset, and the module's version.
- Client data API for external apps (Remote Cockpit).
- `@shot-director/take-format` builds as an npm package (ES modules with types: the schema,
  migrations, share codes, the evaluator and the presets), ready to publish when needed.
- Takes fit any aircraft: across by wingspan, along by length with the noses lined up. The
  module estimates the flown aircraft's shape from its eyepoint, engines and wingspan. Take format
  v2 adds `fit.noseM`; v1 files are migrated.
- Measure the aircraft (Settings → Measure): move Shot Director's camera until it touches the nose,
  then the tail, and every take fits to that length and nose instead of the estimate. Kept per
  aircraft type in the work folder (`fit-profiles.json`).
- Share measurements: Settings lists the measured aircraft, each with Share (an `SD1.` code, or
  an `.sdfit` file in Exports) and Forget with Undo. Pasting the code or importing the file from
  the Inbox keeps it for that aircraft, so others skip measuring. A new file kind,
  `shot-director/fit` version 1.
- Points of interest (take format v3): a path shot can be `near` an engine (`fit.points`), and
  finds the engine on any aircraft. Shape has an Engine template. Version 2 files read as they
  are.
- Propeller aircraft: the estimated nose now sits 0.7 m ahead of the engine (measured on the
  C172), not 0.3 m. Measure says what to do when a slim spinner or fin passes beside the camera.
- Takes can be bound to aircraft types (`when.aircraft`, the simulator's `ATC MODEL`): Walk-around,
  Engine and Wing view play on the A320 family, Seats & windows and Exterior cams on the A32NX.
  On other aircraft the panel doesn't list them.
- 6DOF cameras are placed from the flown aircraft's eyepoint (they were 15 m off on anything but
  the A32NX).
- Views by role (take format v4): a view shot can say what it shows (`role`: a seat, a passenger
  window, a wing, an engine, the tail or the belly), and plays the flown aircraft's own view of it.
  Maps of the default aircraft's views are built in; **Views** (Settings → Name views) names the
  view on screen or scans them all, and shares the map as an `.sdviews` file or an `SD1.` code. An
  aircraft without the view gets a still camera standing in. Seats & windows and Exterior cams now
  play on any aircraft.
- Walk-around, Engine and Wing view play on any aircraft: drawn for the A320 family, they are
  rebuilt elsewhere from the Shape templates on the flown aircraft's size (Wing view becomes its
  left-window view).
- Built-in view maps are found when the simulator gives the type translated (`ATC MODEL` is
  "Caravan" for the C208, "Skyhawk" for the C172, "キャラバン" in Japanese). A window camera
  standing in sits behind the wing, clear of a high wing's strut.
- **Views** scan: a view counts as shown once the camera holds it for a second (the simulator
  reports a seat it doesn't have for one frame before showing another).
- Sequences (Shape a take → Sequence…): string the aircraft's views and library takes into one
  take, with cuts or glides between camera moves.
- The status gives the camera now and how many views of each type the aircraft has. Aircraft that
  give their type as `ATCCOM.AC_MODEL A310` are recognised.
- Settings → **About**: the version, named as App-Installer names builds
  (`dev-173-b7d18a0 · Dec 19, 2026`), and the Ko-fi and project links with Copy.
- Icons across the panel, drawn as line icons in one style: the library's filter, group headings,
  take rows and bottom buttons, the Shape templates, Sequence, Views, Settings, Measure, Import &
  share and Make a pack. Back is an arrow before each page's title, and the − and + steps are drawn.
  A small two-frame mark shows which takes the Cut time sets. Every button keeps its name, and
  icon-only ones have a tooltip.
