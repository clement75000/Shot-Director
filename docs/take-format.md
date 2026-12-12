# Take format, version 1

This is the public contract for Shot Director files. Other tools can read and write these files:
Remote Cockpit will, and so can anything else that follows this page. The reference
implementation is `packages/take-format/src/schema.ts`. The C++ runtime
(`wasm/src/core/take.cpp`) checks the same limits.

## Files

| Extension | `format`             | Holds                                              |
| --------- | -------------------- | -------------------------------------------------- |
| `.sdtake` | `shot-director/take` | one take                                           |
| `.sdpack` | `shot-director/pack` | 1–200 takes, with a pack title, author and licence |

Files are UTF-8 JSON, at most 2,000,000 characters. Every object is **strict**: an unknown key
makes the file invalid. This keeps typos from being silently ignored, and keeps the room open
for later versions.

### Share codes

A share code is a whole file in one line, for pasting into Discord, a forum or a video
description: `SD1.` followed by base64url (no padding) of the raw-deflate-compressed JSON.

- At most 200,000 characters.
- At most 2 MB once inflated.
- Whitespace inside the code is ignored, so a code wrapped by a chat client still works.

## Coordinates

Positions are **metres in the aircraft frame**, measured from the aircraft's reference point:
**x** right, **y** up, **z** forward. The frame follows the aircraft's position and heading but
stays level: the camera does not roll or pitch with the aircraft (version 1 has only this
anchor).

Angles are in degrees:

- Orbit angles: 0° is ahead of the nose, 90° the right wing, 180° behind.
- Look directions: pitch is positive up, and heading is relative to the aircraft's heading,
  positive to the right.

## Take

```jsonc
{
  "format": "shot-director/take",
  "version": 1,
  "id": "gate-orbit", // [a-z0-9][a-z0-9-]*, ≤ 64
  "title": "Gate orbit", // 1–60, trimmed
  "description": "…", // optional, ≤ 280
  "author": "…", // optional, ≤ 60
  "license": "CC-BY-4.0", // optional SPDX id, ≤ 40
  "tags": ["ground", "parked"], // optional, ≤ 12 tags of ≤ 24
  "when": { "onGround": true, "maxGroundSpeedKt": 2 },
  "fit": { "wingspanM": 35.8, "lengthM": 37.6, "scaleBy": "wingspan" },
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

### `fit`: playing on another aircraft

`wingspanM` and `lengthM` (1–120 m) describe the aircraft the take was made on. On another
aircraft, positions are multiplied by the ratio of wingspans (`scaleBy: "wingspan"`) or lengths
(`"length"`), clamped to 0.25–4. With `"none"`, the take plays as written: use it for view
sequences and for moves that must not change size.

These parts don't scale:

- **heights of `fromGround` paths**: eye height stays eye height;
- **heights of `aboveGround` anchors**;
- **look directions**.

Look targets do scale.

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
so several turns are allowed.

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
aircraft, which is what a walk-around needs.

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

The shot ends early once the aircraft is further away than the player's LOD distance (55 m by
default), because beyond it the simulator shows a coarser model.

### `view`

```json
{ "kind": "view", "durationSec": 4, "view": { "type": "pilot", "index": 1 } }
```

Holds one of the aircraft's own views. Types are `pilot`, `instrument`, `quickview`,
`externalQuickview` and `fixed`; the index is 0–99. Which views exist depends on the aircraft.
When a view doesn't exist, the simulator settles on a nearby one, and Shot Director accepts it.

## Safety rules of the runtime

These are not part of the file, but every player applies them:

- The camera never goes below **1.5 m above the ground**.
- The heading sent to the simulator stays within −180…180, and pitch within ±89.
- A take ends when the player picks another view; that view is kept.
- **Stop** gives back the view from before the take.

## Pack

```jsonc
{
  "format": "shot-director/pack",
  "version": 1,
  "title": "Airline video pack",
  "author": "…",
  "description": "…",
  "license": "CC-BY-4.0",
  "takes": [/* 1–200 takes; ids unique within the pack */],
}
```

## Versions

`version` is a whole number. A reader:

- **migrates** older versions it knows (`packages/take-format/src/document.ts`, `MIGRATIONS`);
- **refuses** newer versions with the message "This file needs a newer Shot Director (format
  version N)."

A change that an older reader would misread needs a new version and a migration. Adding a
**new optional field** counts as such a change, because objects are strict.

## Golden vectors

`wasm/tests/golden/vectors.json` is generated by `pnpm golden` from the TypeScript evaluator. It
holds every preset and some edge cases, each with an aircraft pose stream and the expected camera
frames. Any implementation can check itself against it, with a tolerance of 0.001 m or degrees.
