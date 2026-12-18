# @shot-director/take-format

The file format of [Shot Director](https://github.com/clement75000/Shot-Director), the
Microsoft Flight Simulator add-on that plays camera moves ("takes") around any aircraft. This
package is the reference implementation: what the add-on itself uses to read, write and play
takes.

- **Schema** (format version 3) for `.sdtake` (one take) and `.sdpack` (1–200 takes), with
  migrations from older versions. Objects are strict: an unknown key makes a file invalid.
- **Share codes**: a take or pack as one line starting with `SD1.`.
- **The evaluator**: where the camera is at any moment of a take, for a given aircraft pose and
  size.
- **The built-in takes** and **launch packs** (CC0-1.0), and the Shape templates.

The format is specified in
[docs/take-format.md](https://github.com/clement75000/Shot-Director/blob/main/docs/take-format.md).

## Install

```sh
npm install @shot-director/take-format
```

ES modules only, with TypeScript types. Node 20 or later, or any bundler. It depends on
[zod](https://zod.dev) and [fflate](https://github.com/101arrowz/fflate).

## Use

```ts
import {
  createRun,
  decodeShareCode,
  documentTakes,
  encodeShareCode,
  parseDocument,
  serializeDocument,
} from '@shot-director/take-format';

// Read a file: older versions are migrated, and errors say what is wrong.
const doc = parseDocument(fileText);
if (!doc.ok) throw new Error(doc.error);
const [take] = documentTakes(doc.value);

// Write it back, or share it as one line.
const text = serializeDocument(take); // 2-space JSON with a final newline
const code = encodeShareCode(take); // "SD1.…"
const shared = decodeShareCode(code); // { ok: true, value: { kind: 'take', take } }

// Play it: one call per frame, with the time since the start and the aircraft's pose.
const run = createRun(take, { aircraft: { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5 } });
const frame = run.frame(elapsedSec, pose); // null once the take is over
```

A `frame` is either a camera position in the aircraft's frame (metres right, up and ahead of the
reference point, with pitch and heading), or one of the simulator's own views.

## Licence

GPL-3.0-only, like Shot Director. Take files are data: each says its own licence (`license`,
an SPDX id), and the built-in takes are CC0-1.0.
