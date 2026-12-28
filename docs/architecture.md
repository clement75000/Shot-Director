# Architecture

```
MSFS process
 ├─ Toolbar panel   apps/panel → html_ui/InGamePanels/ShotDirector
 │    Preact + TypeScript, bundled to ES2015 for Coherent GT. Library, Shape, import, status.
 │    Uses @shot-director/take-format (schema, share codes, fit checks, templates, previews).
 │    Keeps the player's takes in the sim's DataStorage.
 │        ⇅ CommBus: SD_CMD →, ← SD_REPLY, ← SD_STATUS (JSON, protocol v1)
 └─ WASM module     wasm/ → modules/shot-director.wasm (standalone, always loaded)
      module.cpp    SimConnect, CommBus, client data, log         (needs the SDK)
      core/         JSON, take parsing, evaluator, director, controller (plain C++17, tested natively)
External apps (Remote Cockpit) ──SimConnect client data──► "ShotDirector.Command" / ".Status"
```

## Why playback lives in the module

The toolbar panel is a web page. It can be closed, undocked or throttled, and its timers are not
frame-accurate. The module, by contrast, is loaded with the simulator, runs on every simulation
frame, and costs nothing while idle: once a second it reads a few variables. A take therefore
plays entirely in the module, timed by `SIMULATION TIME`. The panel only sends commands and
shows the status it receives. (ADR-0003)

## Shape and the player's takes

Shape templates (`packages/take-format/src/templates.ts`) turn a few slider values into an
ordinary take, sized to the aircraft flown now: nothing about templates is in the file format, so
the module plays a shaped take like any other. The previews and guards
(`packages/take-format/src/preview.ts`) run the reference evaluator against an aircraft moving in
a straight line, so the drawing shows what the module will do, fixed cameras included.

The built-in takes are recipes too (`presets.ts`, `shaped-presets.ts`): `builtInTakes(size)`
builds each one for the aircraft flown now, and the panel rebuilds its built-in list whenever the
size the module reports changes. A built take records that size as its fit, so the module plays
it as built. `PRESETS` and `BUILT_IN_TAKES` are the builds on the A320 the presets were drawn on,
which the golden vectors and tests use.

The panel keeps the player's own takes and the imported ones in the simulator's DataStorage
(`SetStoredData`/`GetStoredData` from `/JS/dataStorage.js`), one key per take
(`SHOT_DIRECTOR_TAKE:<source>:<id>`) and an index (`SHOT_DIRECTOR_LIBRARY`). Takes are read back
through the format's parser, so older ones are migrated. A shaped take also keeps its template and
slider values, so it can be opened in Shape again. Files in the work folder (`Inbox`, `Exports`)
are for sharing; DataStorage stays the library. The module only moves file text (`files.cpp`,
behind a `Folder` interface the native tests fake); the panel checks it with the format's parser.

## The two evaluators

|           | TypeScript `packages/take-format`                                        | C++ `wasm/src/core`                               |
| --------- | ------------------------------------------------------------------------ | ------------------------------------------------- |
| Role      | **Reference**: schema, migrations, share codes, previews, Remote Cockpit | Runtime in the simulator                          |
| Tested by | Vitest                                                                   | `wasm/tests/tests.cpp` against the golden vectors |

`pnpm golden` writes `wasm/tests/golden/vectors.json` from the TypeScript evaluator. CI then:

- checks the committed file is up to date (`pnpm golden:check`);
- runs the C++ tests against it with g++ (with sanitizers) and with clang 17.

Any change to the evaluator therefore has to land in both places, or CI fails. (ADR-0002)

## The module

`wasm/src/module/module.cpp` is the only file that uses the SDK. It does four things:

- **Reading the simulator.** A frame data definition holds position, altitude, AGL, true heading,
  ground speed, simulation time, on-ground, camera state, view type and index, and wingspan. It
  is requested once a second while idle and on every simulation frame while a take plays.
  `TITLE` is read separately, when it changes, and so is the aircraft's shape (below).
- **Fitting any aircraft.** The module reads `EYEPOINT POSITION`, `ENGINE TYPE`,
  `NUMBER OF ENGINES` and `STRUCT ENGINE POSITION:1…4` (feet, from the reference point; engine
  indexes start at 1). `core/aircraft` estimates the shape from them: the length is the wingspan
  times what is usual for the engine type (jet 1.05, turboprop 0.82, piston 0.75, glider 0.4,
  measured on the simulator's aircraft), and the nose is just ahead of a propeller on the
  centreline ahead of the cockpit, otherwise 0.42 of the length ahead of the reference point
  (measured: A320neo 0.41, 747-8i and CJ4 0.42, TBM 930 0.43, 787-8 0.50). Each take then fits axis by axis
  (`docs/take-format.md`, `fit`). MSFS 2020 returns zeros for `CONTACT POINT POSITION`, and has no
  SimVar for the length.

  The nose isn't placed from the eyepoint, because an aircraft's `eyepoint` need not be where its
  pilot sits: the 747-8i's is 10.5 m behind the nose, the CJ4's and the 787-8's are in the cabin, and the A32NX puts
  its own 0.3 m behind the nose tip and moves its pilot camera 2.3 m aft with `InitialXyz`. The
  estimate can still be a metre or two off (the A32NX's nose is at 0.36 of its length).
  So the player can **measure** the aircraft (Settings → Measure): Shot Director's camera looks
  along the fuselage, and the player moves it until it just touches the nose, then the tail. The
  module keeps the result per aircraft type in `fit-profiles.json` (`core/fit_profiles`), tied to
  the eyepoint it was measured with, since two aircraft of one type can differ there. A
  measurement is made in the frame takes play in, so it is right whatever the eyepoint is.

  The engines are also points of interest (`engine1`…`engine4`): a path shot `near` one fits
  around the flown aircraft's engine (`docs/take-format.md`, "Points of interest"). The status
  reports them, so Shape draws and shapes the Engine template on them.

  So is the landing gear, down (`gearNose`, `gearLeft`, `gearRight`). The simulator doesn't give it,
  but its aircraft's files do: `gear_table.generated.h`, written by
  `packages/take-format/scripts/gear-table.ts` from their `flight_model.cfg` and `engines.cfg`. An
  aircraft is matched by its wingspan and first engine (within 5 cm), which come from the same files,
  not by its type: names are translated, and another developer's aircraft of the same type can
  have another datum. For any other aircraft, `findGear` estimates the wheels from the shape takes
  fit, `IS TAIL DRAGGER` and `STATIC CG TO GROUND`: across and along within about 5 % of the size for
  the main gear, and up to a tenth of the length off for the nose wheel. An aircraft with a tail
  wheel has no `gearNose`; gliders and helicopters have no gear points.

- **Wall clock.** The `Frame` system event keeps coming while the simulator is paused. It drives
  rewrites and stop timeouts.
- **Camera writes.** `SimConnect_CameraSetRelative6DOF` places the camera relative to the pilot's
  eyepoint, the one `EYEPOINT POSITION` gives (until it is read, the A32NX's). `CAMERA STATE` and `CAMERA VIEW TYPE AND INDEX:0/1` select views.
- **The next frame.** A camera sent now is drawn one frame later, on an aircraft that has moved on. So
  `core/motion` works out where the aircraft will be then, and the director places the camera for that
  (ADR-0010).
- **View counts.** `CAMERA VIEW TYPE AND INDEX MAX:1…5`, read every second in a definition of
  their own (a simulator without them leaves the shape whole), say how many views of each type the
  aircraft has; the status gives them, and the camera now, for Views' Scan and "Name the view on
  screen". The panel resolves a view's role (`packages/take-format/src/views.ts`) before `play`:
  the module plays the type and index it is given.
- **Airport spots.** For the panel's Airport spots, the module asks SimConnect for the airports around,
  then for the runways of the nearest few (`RequestFacilityData`), and keeps the airport whose runway is
  the nearest: a helipad has none, and a big airport's reference point can be 5 km from its runway. The
  runways' own altitudes can't be trusted, so it measures the ground at each spot with an object that
  can't be seen, for a tenth of a second (ADR-0009). `core/airport` keeps track of both, as the
  answers come later, over several messages. `packages/take-format/src/spots.ts` works out where the
  spots are and makes their takes.
- **Cues.** While cues are armed, the frame is read on every simulator frame, with the gear handle and the
  parking brake in a definition of their own. FlyByWire's A32NX has its own variables for these two, which
  are read instead once they have moved. Whether the aircraft is on a runway comes from its place on the
  nearest airport's runways (`core/airport`), looked up only for a Runway vacated cue (spike S18).
  `core/triggers` turns the readings into events, and the controller starts the cue's take (ADR-0011).
  With no take playing, the status then goes out every 250 ms at most.
- **Commands.** Commands come in on the CommBus (`SD_CMD`) or through the client data area
  `ShotDirector.Command`. Replies go out on `SD_REPLY`. Status goes out on `SD_STATUS` and in
  `ShotDirector.Status`: every 250 ms while playing, every second otherwise, and at once on a
  change.

`core/director` is the state machine. It carries over the camera rules Remote Cockpit found
live (its ADR-0024):

- Our 6DOF camera reads as a camera state outside 2–6 and 9.
- When it doesn't show within 1.5 s (a menu, the replay), the take is dropped (`notShown`).
- When the player picks a view, the take ends and that view is kept (`viewPicked`). In MSFS 2020
  the view keys do nothing while a take plays (spike S7), so this guards against anything else
  that changes the camera; Stop is the player's way back.
- A fixed camera stays where its take puts it. Its range is the LOD ring, or more when it starts
  farther out (it starts within 90% of its range): the ring says how detailed the aircraft looks, and
  does not stop a take. With a 30 m ring, a roadside camera made on a single started 46 m to the side
  of the A32NX and used to end at once.
- The simulator reads the camera's position and angles in the aircraft's own axes, pitch and bank
  included (spike S13). Orbits and paths ride with the aircraft unless the take asks for `level`.
  Level, fixed, world and walk-around cameras are worked out level, then turned into those axes every
  frame, so they keep a straight horizon and stay where they were put behind a nose-up aircraft
  (ADR-0008). The simulator's bank is positive to the left, so the module sends the evaluator's
  negated.
- A world camera plays while the aircraft is within its own range. When the aircraft leaves it, the
  take ends as `finished`; when it starts outside, `outOfRange`. A take whose first shot is out of
  range is refused before the camera moves.
- When the aircraft has gone past a fixed camera and out of its range, the shot is over: the
  take ends as `finished` and the view comes back. A roadside pass at taxi speed often ends this
  way before its time.
- When the aircraft leaves a fixed camera's range otherwise (it turns away before reaching it), the
  take ends and the view comes back (`outOfRing`).
- When the aircraft comes up to a fixed or world camera (within 1 m of its fuselage, wings or tailplane,
  as boxes), the take ends and the view comes back (`tooClose`). Found live on the A32NX in MSFS
  2020: turning while taxiing brought the roadside camera under the engine.
- After a camera mode change, the view is written again 300 ms and 900 ms later. It is also
  watched for 1.5 s: written again on the first frame of the new mode, then at once on any frame
  that reads another view of that mode (at most 3 times). Measured on screen (A32NX, MSFS 2020):
  entering a mode always renders that mode's last view for 1–2 frames (fixed 0 above the tail
  after a restart); with the watch that is all that shows, instead of about 270 ms. The view
  given back at the end of a take is watched too, and a view the player picks is never fought. A
  new view shot drops the last shot's pending rewrites. The module logs each view written and
  each change of the view read (`CAMERA` lines in `shot-director.log`).
- Stop takes effect on the next frame, or after 0.5 s when paused, and gives back the view from
  before the take. If that wasn't one of the simulator's views, the cockpit view comes back.

## Protocol (version 1)

The schemas are in `apps/panel/src/protocol.ts`; `wasm/src/core/controller.cpp` is the module's
side. The messages are JSON text with a trailing NUL.

Commands (`SD_CMD`, or written to `ShotDirector.Command`):

```jsonc
{ "v": 1, "id": 7, "op": "status" }
{ "v": 1, "id": 8, "op": "play", "take": { /* a take */ }, "holdSec": 6, "maxDistanceM": 55 }
{ "v": 1, "id": 9, "op": "stop" }
{ "v": 1, "id": 10, "op": "export", "file": "my-orbit.sdtake", "text": "{…}\n" }
{ "v": 1, "id": 11, "op": "inbox" }
{ "v": 1, "id": 12, "op": "folder" }
{ "v": 1, "id": 13, "op": "fit", "lengthM": 38, "noseM": 13.6 }
{ "v": 1, "id": 14, "op": "fit", "forget": true }
{ "v": 1, "id": 15, "op": "fit", "profiles": [{ "model": "A20N", "eyepoint": [0, 1.33, 15.83], "lengthM": 38, "noseM": 13.6 }] }
{ "v": 1, "id": 16, "op": "fit", "forget": true, "model": "C172", "eyepoint": [0, 0.9, -0.3] }
{ "v": 1, "id": 17, "op": "profiles" }
{ "v": 1, "id": 18, "op": "airport" }
{ "v": 1, "id": 19, "op": "ground", "points": [[52.31811, 4.79673], [52.31834, 4.7915]] }
{ "v": 1, "id": 20, "op": "arm", "holdSec": 6, "maxDistanceM": 70,
  "cues": [{ "on": "gearUp", "take": { /* a take */ } },
           { "on": "climb", "heightFt": 1000, "take": { /* a take */ } }] }
{ "v": 1, "id": 21, "op": "disarm" }
```

Reply (`SD_REPLY`; CommBus only):

```jsonc
{ "id": 8, "ok": false, "error": "Only in flight." }
{ "id": 10, "ok": true, "file": "Exports/my-orbit.sdtake" }
{ "id": 11, "ok": true, "files": [{ "name": "a.sdtake", "text": "{…}" }],
  "skipped": [{ "name": "big.sdpack", "error": "Too large or unreadable." }] }
{ "id": 12, "ok": true, "inbox": ["a.sdtake"], "exports": ["my-orbit.sdtake"] }
{ "id": 15, "ok": true, "fitsNow": true }
{ "id": 17, "ok": true, "profiles": [{ "model": "A20N", "title": "FlyByWire A320neo",
                                       "eyepoint": [0, 1.33, 15.83], "lengthM": 38, "noseM": 13.6 }] }
{ "id": 18, "ok": true, "pending": true }
{ "id": 18, "ok": true, "airport": { "icao": "EHAM", "name": "Schiphol", "altitude": -3.708,
    "runways": [{ "latitude": 52.317521, "longitude": 4.771579, "heading": 86.797,
                  "lengthM": 3460.11, "widthM": 45,
                  "primary": { "name": "09", "thresholdM": 98.07 },
                  "secondary": { "name": "27", "thresholdM": 0 } }] } }   // null: none within 10 km
{ "id": 19, "ok": true, "ground": [-3.71, null] }   // null: the simulator gave none
```

`export` takes a lowercase file name (`[a-z0-9][a-z0-9-]*`, at most 64, then `.sdtake`,
`.sdpack`, `.sdfit` or `.sdviews`) and replaces a file of that name. `inbox` returns each `.sdtake` / `.sdpack` / `.sdfit` / `.sdviews` up to
2 MB, by name, up to 4 MB in all. `folder` lists the take files in both folders, by name, without
reading them (for Settings).

`fit` keeps the flown aircraft's measured length and nose (Measure in Settings) in the work
folder's `fit-profiles.json`, and `forget` drops it; takes then fit to the measurement instead of
the estimate. `fit` with `profiles` keeps shared measurements (the entries of a fit profiles file,
`docs/take-format.md`), for any aircraft, flown now or not; one invalid entry keeps none.
`fitsNow` says whether one of them is for the aircraft flown now with its eyepoint, so takes fit
it. `forget` with a `model` or `title` and an `eyepoint` drops another aircraft's measurement.
`profiles` lists what is kept, in the same shape, oldest first. `play` with `"measure": true` lets the camera down to 0.2 m above the ground while
parked (instead of 1.5 m), so the measuring camera reaches a propeller's spinner.

`airport` gives the airport whose runway is the nearest, within 10 km: each runway by its centre, its true
heading from the primary end to the secondary one, and how far in each landing threshold is. `ground`
gives the ground's height, in metres above sea level, at 1 to 128 places (latitude, longitude). The
simulator answers both later: until then the reply is `pending`, and the panel sends the same command
again.

`arm` takes 1 to 16 cues and replaces those armed. Each starts its take once, cutting in on the one that
plays. A first reading only says where things stand: a gear already up is not an event.

| `on`                 | Fires when                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `taxi`               | on the ground, the speed rises through 5 kt                                                  |
| `takeoffRoll`        | on the ground, the speed rises through 40 kt                                                 |
| `rotation`           | above 40 kt on the ground, the pitch is 3° over its lowest in the roll; or at lift-off       |
| `liftoff`            | airborne for 0.3 s                                                                           |
| `gearUp`, `gearDown` | the gear handle moves, in flight                                                             |
| `climb`, `descend`   | the height above the ground goes through `heightFt` (100 to 10000), up or down               |
| `touchdown`          | on the ground after 2 s or more in the air                                                   |
| `runwayVacated`      | off the runway for 2 s, on the ground, after landing on it or rolling at 40 kt or more there |
| `parkingBrake`       | the parking brake is set, on the ground                                                      |

A cue whose take can't play yet is `due`, for up to 5 s, then `skipped`. When two fire on one frame, the
first listed plays and the other is skipped. The cues are disarmed by `disarm`, by `stop` (unless the take
playing was started with `play`), at the end of the flight, and once none is left.

Status (`SD_STATUS`, and `ShotDirector.Status`):

```jsonc
{
  "v": 1, "module": "0.1.0",
  "sim": { "connected": true },
  "aircraft": { "title": "…", "onGround": true, "groundSpeedKt": 0,
                "position": { "latitude": 52.3184, "longitude": 4.796, "altitude": -0.6 },
                "headingDeg": 266.8,   // true
                "wingspanM": 35.8,
                "lengthM": 37.59, "noseM": 15.83, "fit": "measured|estimated",
                "eyeHeightM": 1.33, "engines": [[-5.75, -1.5, 3], [5.75, -1.5, 3]],
                "gear": { "nose": [0, -2.83, 8.26], "left": [-4.27, -2.92, -3.96],
                          "right": [4.27, -2.92, -3.96] },   // no nose with a tail wheel
                "views": { "pilot": 6, "instrument": 42, "quickview": 8, "externalQuickview": 8,
                           "fixed": 13 } } | null,   // views: once the simulator gives them
  "camera": { "state": 2, "view": "pilot|instrument|quickview|externalQuickview|fixed" | null,
              "index": 1 },   // view: null for our camera or the drone
  "playing": { "takeId": "…", "title": "…", "elapsedSec": 3.2, "durationSec": 20, "scale": 1 } | null,
  "last": { "seq": 3, "takeId": "…", "reason": "finished|stopped|viewPicked|notShown|replaced|error|outOfRing|tooClose|outOfRange" } | null,
  "director": { "armed": true, "ended": "done|stopped|flightEnded",   // ended: once disarmed
                "cues": [{ "on": "climb", "heightFt": 1000, "title": "…",
                           "state": "waiting|due|fired|skipped" }],   // empty unless armed
                "last": { "seq": 2, "on": "gearUp", "title": "…", "ok": false, "error": "…" } | null }
}
```

The panel shows "module not running" when no status arrives for 4 s.

### Client data API (external apps)

Two areas of 8192 bytes, created by the module:

- `ShotDirector.Command`: the app writes one command, a NUL-terminated JSON string.
- `ShotDirector.Status`: the module writes the status, NUL-terminated.

Replies go only to the CommBus; an app reads the effect of its command in the status.

## The package

`scripts/assemble-package.ts` writes `out/package/shot-director/`, with `layout.json` and
`manifest.json`, and the zip. See `package/README.md` for the layout and the `.spb` step.

## Boundaries

- `packages/take-format` is pure: no UI and no simulator. ESLint enforces this.
- `apps/panel` may use `take-format`.
- `wasm/src/core` has no SDK includes; only `wasm/src/module` has them.
