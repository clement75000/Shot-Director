# Take format, version 6

This is the public contract for Shot Director files. Other tools can read and write these files:
Remote Cockpit will, and so can anything else that follows this page. The reference
implementation is `packages/take-format/src/schema.ts`. The C++ runtime
(`wasm/src/core/take.cpp`) checks the same limits.

## Files

| Extension  | `format`              | Holds                                                            |
| ---------- | --------------------- | ---------------------------------------------------------------- |
| `.sdtake`  | `shot-director/take`  | one take                                                         |
| `.sdpack`  | `shot-director/pack`  | 1–200 takes, with a pack title, author and licence               |
| `.sdfit`   | `shot-director/fit`   | 1–200 aircraft as players measured them ([below](#fit-profiles)) |
| `.sdviews` | `shot-director/views` | what 1–200 aircraft's own views show ([below](#view-maps))       |

Files are UTF-8 JSON, at most 2,000,000 characters. Every object is **strict**: an unknown key
makes the file invalid. This keeps typos from being silently ignored, and keeps the room open
for later versions.

### The work folder

The simulator gives the add-on a work folder of its own, with two folders in it:

| Folder    | Use                                                                                                                                       |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `Inbox`   | Put `.sdtake` / `.sdpack` / `.sdfit` / `.sdviews` files here, then **Import Inbox files** in the panel.                                   |
| `Exports` | **Save file** writes a take here as `<take id>.sdtake`, 2-space JSON with a final LF. Packs and measurements are named after their title. |

The work folder is `%APPDATA%\Microsoft Flight Simulator\Packages\shot-director\work` (Steam) or
`%LOCALAPPDATA%\Packages\Microsoft.FlightSimulator_8wekyb3d8bbwe\LocalState\packages\shot-director\work`
(Microsoft Store). Importing a file again replaces the earlier copy; files are left in the Inbox.
At most 4,000,000 bytes are read at a time: import again for the rest. A file that starts with a
UTF-8 byte-order mark is read too.

### The takes in the package

The installed package (`Community/shot-director`) has a `takes` folder, for other apps that want to
list or play Shot Director's takes: `built-in.sdpack` holds every built-in take, drawn on an A320,
and the packs of this repository are beside it. The panel doesn't read them: changing them changes
nothing there.

### Share codes

A share code is a whole file in one line, for pasting into Discord, a forum or a video
description: `SD1.` followed by base64url (no padding) of the raw-deflate-compressed JSON.

- At most 200,000 characters.
- At most 2 MB once inflated.
- Whitespace inside the code is ignored, so a code wrapped by a chat client still works.

#### Decoding a share code outside the panel

The codec is not encrypted, so any zlib can read a code. Remove whitespace from the code first.
What comes out is the raw JSON: it is not checked against the schema or migrated. To do that,
call `decodeShareCode` from `@shot-director/take-format`.

In the browser, [CyberChef](https://gchq.github.io/CyberChef/) runs locally:

1. Paste the code into **Input** and delete the `SD1.` prefix.
2. Add **From Base64** with the alphabet **URL safe (A-Za-z0-9-\_)** and **Strict mode** off
   (codes have no `=` padding).
3. Add **Raw Inflate** (not Zlib Inflate: there is no zlib header).
4. Optionally add **JSON Beautify**.

From a terminal:

```sh
# Python
python -c "import sys,base64,zlib;c=sys.argv[1].split('.',1)[1];print(zlib.decompress(base64.urlsafe_b64decode(c+'='*(-len(c)%4)),-15).decode())" "SD1.…"
# Node
node -e "console.log(require('zlib').inflateRawSync(Buffer.from(process.argv[1].slice(4),'base64url')).toString())" "SD1.…"
```

To encode, do the reverse: raw-deflate the minified JSON, encode it as base64url without padding,
and put `SD1.` in front.

## Coordinates

Positions are **metres in the aircraft frame**, measured from the aircraft's reference point:
**x** right, **y** up, **z** forward. How the camera is attached to the aircraft depends on the
shot:

| Shot                                 | Camera                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------- |
| `orbit`, `path`                      | **Rigid**: in the aircraft's own axes. It pitches and banks along, so the |
|                                      | aircraft stays still in the picture and the horizon tilts.                |
| `orbit`, `path` with `"level": true` | **Level** (version 6): follows the position and heading only. x and z are |
|                                      | horizontal, y is vertical, and the horizon stays straight.                |
| `path` with `fromGround`             | Level, with heights from the ground.                                      |
| `fixed`, `world`                     | Stays put in the world, with a straight horizon.                          |

Look targets are points of the aircraft in every case: a level camera follows its nose as it
pitches up. (With `fromGround`, a target's height is measured from the ground, so it is a level
point.) On an aircraft that is level itself, rigid and level are the same.

Angles are in degrees:

- Orbit angles: 0° is ahead of the nose, 90° the right wing, 180° behind.
- Look directions: pitch is positive up, and heading is relative to the aircraft's heading,
  positive to the right. For a `world` shot, heading is in degrees **true**. Like positions, they
  are in the aircraft's own axes for a rigid shot, and from the horizon otherwise.

## Take

```jsonc
{
  "format": "shot-director/take",
  "version": 6,
  "id": "gate-orbit", // [a-z0-9][a-z0-9-]*, ≤ 64
  "title": "Gate orbit", // 1–60, trimmed
  "description": "…", // optional, ≤ 280
  "author": "…", // optional, ≤ 60
  "license": "CC-BY-4.0", // optional SPDX id, ≤ 40
  "tags": ["ground", "parked"], // optional, ≤ 12 tags of ≤ 24
  "when": { "onGround": true, "maxGroundSpeedKt": 2 },
  "fit": { "wingspanM": 35.8, "lengthM": 37.6, "noseM": 17.5, "scaleBy": "wingspan" },
  "holds": false, // optional: every shot lasts the player's hold time
  "shots": [/* 1–64 shots, played in order */],
}
```

### `when`: when the take makes sense

All the fields are optional. A take that doesn't fit right now is greyed out in the panel with
the reason, and the module refuses to play it.

| Field                                   | Meaning                                                                |
| --------------------------------------- | ---------------------------------------------------------------------- |
| `onGround`                              | `true`: only on the ground. `false`: only in flight. Absent: anywhere. |
| `minGroundSpeedKt` / `maxGroundSpeedKt` | Ground speed bounds, 0–1000 kt.                                        |
| `aircraft`                              | Only on these aircraft types (1–16 codes of ≤ 32). Absent: any.        |

`aircraft` binds a take to aircraft types, for shots of what only they have (engines under a low
wing, an aircraft's own views). A code is the simulator's `ATC MODEL` (`A20N`, `C172`, `FDCT`),
the same for every livery; an untranslated `TT:ATCCOM.AC_MODEL_A20N.0.text` reads as `A20N`.
Codes compare case-insensitively. Shot Director's panel doesn't list takes bound to other
aircraft (the module refuses to play them). Unbound takes fit any aircraft (`fit`, below).

### `fit`: playing on another aircraft

`wingspanM` and `lengthM` (1–120 m) describe the aircraft the take was made on, and `noseM`
(−120…120 m) how far its nose is ahead of its reference point. On another aircraft, each axis
fits on its own, so that the nose, the tail and the wingtips of one land on those of the other:

- **x** (across) is multiplied by the ratio of wingspans;
- **z** (along) is multiplied by the ratio of lengths, then shifted so the noses line up:
  `z' = z · (L' / L) + (nose' − nose · L' / L)`;
- **y** (up) is multiplied by the ratio `scaleBy` names: `"wingspan"` or `"length"`.

Each ratio is clamped to 0.1–4. When the player doesn't know the flown aircraft's length, z
follows the wingspans too; when it doesn't know its nose, the reference points stay lined up.
With `"none"`, the take plays as written: use it for view sequences and for moves that must not
change size.

The player measures the flown aircraft as it can. Shot Director's module estimates its length
from its wingspan and engine type, and its nose from a propeller on the centreline or, without
one, as 0.42 of the length (see `docs/architecture.md`).

These parts don't scale:

- **heights of `fromGround` paths**: eye height stays eye height;
- **heights of `aboveGround` anchors**;
- **look directions**;
- **the place of a `world` shot**.

Look targets do scale.

### Points of interest

A take can say where its aircraft's engines (version 3) and landing gear (version 5) are, in
`fit.points`:

```json
"fit": { "wingspanM": 35.8, "lengthM": 37.6, "noseM": 17.5, "scaleBy": "wingspan",
         "points": { "engine1": [-5.75, -1.5, 3], "engine2": [5.75, -1.5, 3] } }
```

The names are `engine1` to `engine4`, numbered as the simulator numbers engines (on a twin, 1 is
the left one), and `gearNose`, `gearLeft` and `gearRight`: where the nose wheel and each main leg touch
the ground, gear down, left and right being the pilot's. An aircraft with a tail wheel has no
`gearNose`. A `path` shot can then be `near` one of them: its keys and its look target keep
their offset from that point, multiplied by the fit's ratios, so a camera before an A320's left
engine is before the left engine of any twin, and before the propeller of a single. Without the
point on either aircraft, or with `"scaleBy": "none"`, the shot fits like any other. The scaling
above still lines up the nose, the tail and the wingtips; engines and wheels are what it can't place.

Shot Director's module reads the flown aircraft's engines from the simulator
(`STRUCT ENGINE POSITION`). The gear comes from the files of MSFS 2020's own aircraft, and is
estimated for others (see `docs/architecture.md`).

## Shots

Every shot has `durationSec` (0.5–600). Camera shots also take:

- `ease`: one of `linear`, `inOut` (the default), `in`, `out`;
- `look`, where the camera points:
  - `{ "kind": "target", "point": [x, y, z], "leadSec"?: 0–30 }` aims at a point of the aircraft,
    optionally that many seconds ahead along the track;
  - `{ "kind": "direction", "pitch": -89…89, "heading": -180…180 }` keeps a fixed direction.
  - Without `look`, the camera aims at the reference point.

### `orbit`

```json
{ "kind": "orbit", "durationSec": 20, "radius": 40, "height": 6, "fromDeg": 200, "toDeg": 340 }
```

A circular arc around the aircraft. `radius` is 0–2000 m. `fromDeg` and `toDeg` are −1080…1080,
so several turns are allowed. `"level": true` keeps the horizon straight (see "Coordinates"); leave
it out otherwise, as `false` is refused.

### `path`

```json
{
  "kind": "path",
  "durationSec": 8,
  "keys": [
    [-4, 1.7, 27],
    [-2.5, 1.7, 21]
  ],
  "fromGround": true
}
```

A smooth Catmull-Rom spline through 2–64 keys that move with the aircraft, timed evenly. With
`fromGround`, the y of the keys and of the look target is measured from the ground under the
aircraft, which is what a walk-around needs. With `"near": "engine1"` (version 3), the keys and
the look target fit around that engine (see "Points of interest"). A path takes `"level": true` like
an orbit; with `near` too, its keys keep their offset, level, from where the aircraft's pitch and bank
put that point.

### `fixed`

```json
{
  "kind": "fixed",
  "durationSec": 10,
  "anchor": { "aheadSec": 6, "side": -25, "up": 2, "aboveGround": true }
}
```

A camera that stays put in the world while the aircraft rolls or flies past it. It is laid out
when the shot starts:

- along the track: `ahead` metres, or `aheadSec` seconds at the current ground speed;
- `side` metres to the right;
- `up` metres above the ground (when `aboveGround`), otherwise above the aircraft.

The shot ends early once the aircraft is out of the camera's range: the player's LOD distance (by
default twice the wingspan, at least 55 m), or the distance the camera starts at plus a ninth when that is more. Beyond the LOD
distance the simulator shows a coarser model.

### `world`

```json
{
  "kind": "world",
  "durationSec": 60,
  "at": { "latitude": 52.31665, "longitude": 4.79638, "altitude": -0.5 },
  "rangeM": 400,
  "look": { "kind": "target", "point": [0, 0, 0] }
}
```

A camera at a place in the world (version 6), such as the side of a runway. `at` is in degrees and
metres above mean sea level (−500…30 000). `rangeM` (20–1000 m) is how far the aircraft may be:

- the shot plays while the aircraft is within it, whatever the player's LOD distance. Beyond that
  distance the simulator shows a coarser model;
- once the aircraft has been in range and leaves it, the shot is over and the take ends;
- a take that starts with a world shot is refused while the aircraft is out of range.

Only the ground under the aircraft is known while a take plays, so nothing keeps this camera above it.
The panel's Airport spots measure it beforehand (ADR-0009).

### `view`

```json
{
  "kind": "view",
  "durationSec": 4,
  "view": { "type": "fixed", "index": 12, "role": "window-left" }
}
```

Holds one of the aircraft's own views. Types are `pilot`, `instrument`, `quickview`,
`externalQuickview` and `fixed`; the index is 0–99. Which views exist depends on the aircraft.
When a view doesn't exist, the simulator settles on a nearby one, and Shot Director accepts it.

The simulator numbers them from the aircraft's `cameras.cfg`: `pilot` views from 1, in the order
of the cameras of the `Pilot` sub-category; `fixed` views from 0, in the order of the
`FixedOnPlane` cameras (found live on the A310 and the A32NX). So the same index shows different
things on different aircraft.

`role` (version 4, optional) says what the view shows, the same on every aircraft:

| `role`                        | Shows                                  |
| ----------------------------- | -------------------------------------- |
| `captain`, `first-officer`    | a cockpit seat                         |
| `window-left`, `window-right` | a passenger window                     |
| `wing-left`, `wing-right`     | a wing                                 |
| `engine-left`, `engine-right` | an engine                              |
| `tail`, `belly`               | the camera on the fin, under the belly |

Left and right are the pilot's. A player plays a view with a role as the flown aircraft's own view
of that role, from the player's [view map](#view-maps) of the aircraft, or else from the one built
in for its type. Without either, it plays the `type` and `index` as written when the take is
bound to this type (`when.aircraft`), the first pilot view for a seat, and otherwise a still
camera standing in, placed from the aircraft's size. A view without a role is played as written.

## Safety rules of the runtime

These are not part of the file, but every player applies them:

- The camera never goes below **1.5 m above the ground** under the aircraft (a `world` camera stays
  where its take puts it).
- The heading sent to the simulator stays within −180…180, and pitch within ±89.
- A take ends when the player picks another view; that view is kept.
- **Stop** gives back the view from before the take.

## Pack

```jsonc
{
  "format": "shot-director/pack",
  "version": 6,
  "title": "Airline video pack",
  "author": "…",
  "description": "…",
  "license": "CC-BY-4.0",
  "takes": [/* 1–200 takes; ids unique within the pack */],
}
```

## Fit profiles

A fit profiles file shares how players measured aircraft (Measure in the panel), so others flying
the same aircraft get takes that fit it without measuring. It has versions of its own, starting
at 1, and reads the same in a file (`.sdfit`) or a share code.

```jsonc
{
  "format": "shot-director/fit",
  "version": 1,
  "title": "A20N measurement",
  "author": "…", // optional, as are description and license
  "aircraft": [
    {
      "model": "A20N", // the simulator's ATC MODEL; or leave it out and give the title
      "title": "FlyByWire A320neo", // the aircraft's title (optional with a model)
      "eyepoint": [0, 1.33, 15.83], // EYEPOINT POSITION when it was measured, metres
      "lengthM": 38, // 1–120
      "noseM": 13.6, // −120…120, ahead of the reference point
    },
  ],
}
```

- Each entry needs `model` or `title` (trimmed: `model` at most 32 characters, `title` at most 256).
  With a `model`, the measurement is for every aircraft of that type; without one, for aircraft of
  that title only.
- The `eyepoint` ties the measurement to the aircraft it was made on, because camera positions
  are relative to it: it applies only to an aircraft whose eyepoint is within 0.1 m on each axis.
  Two aircraft of one type (FlyByWire's and Asobo's A320neo) can differ there.
- 1–200 entries. Importing keeps each one, replacing an earlier measurement of the same aircraft
  and eyepoint.

## View maps

A view maps file shares what each of an aircraft's own views shows, as players named them
(**Views** in the panel), so takes made on another aircraft find the same view. It has versions of
its own, starting at 1, and reads the same in a file (`.sdviews`) or a share code.

```jsonc
{
  "format": "shot-director/views",
  "version": 1,
  "title": "A310 views",
  "author": "…", // optional, as are description and license
  "aircraft": [
    {
      "model": "A310", // the simulator's ATC MODEL; or leave it out and give the title
      "views": [
        { "name": "Porthole 01", "type": "fixed", "index": 11, "role": "window-right" },
        { "name": "Close pilot", "type": "pilot", "index": 2 },
      ],
    },
  ],
}
```

- Each map needs `model` or `title` (as in fit profiles). With a `model`, it is for every aircraft
  of that type; without one, for aircraft of that title only.
- 1–100 views a map, each with a `name` (1–40 characters), a `type`, an `index` (0–99) and an
  optional `role`. A role is the first view that has it.
- Importing keeps each map, replacing the player's earlier map of the same aircraft.
- Shot Director has maps built in for the aircraft that come with MSFS 2020
  (`packages/take-format/scripts/view-maps.ts` writes them from their `cameras.cfg`). Two aircraft
  of one type with different cameras (Asobo's and FlyByWire's A320neo) are told apart by their
  number of fixed views.

## Versions

`version` is a whole number. A reader:

- **migrates** older versions it knows (`packages/take-format/src/document.ts`, `MIGRATIONS`);
- **refuses** newer versions with the message "This file needs a newer Shot Director (format
  version N)."

A change that an older reader would misread needs a new version and a migration. Adding a
**new optional field** counts as such a change, because objects are strict.

| Version | Change                                                                                     |
| ------- | ------------------------------------------------------------------------------------------ |
| 2       | `fit.noseM`, and each axis fits on its own. Version 1 takes get `noseM = 0.465 · lengthM`. |
|         | `when.aircraft`, to bind a take to aircraft types.                                         |
| 3       | `fit.points` (the engines) and a path's `near`. Version 2 files read as they are.          |
| 4       | A view's `role`. Version 3 files read as they are.                                         |
| 5       | The gear in `fit.points` and `near`. Version 4 files read as they are.                     |
| 6       | `level` on orbits and paths, and the `world` shot. Version 5 files read as they are.       |

Fit profiles files (`shot-director/fit`) and view maps files (`shot-director/views`) are numbered
on their own: version 1 is the first.

## Golden vectors

`wasm/tests/golden/vectors.json` is generated by `pnpm golden` from the TypeScript evaluator. It
holds every preset and some edge cases, each with an aircraft pose stream and the expected camera
frames. A frame's position, `pitch`, `heading` and `bank` are in the aircraft's own axes, turned by
heading, then pitch, then bank (right side down). Any implementation can check itself against it,
with a tolerance of 0.001 m or degrees.
