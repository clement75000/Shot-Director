// Writes the module's gear table (wasm/src/core/gear_table.generated.h) from the flight_model.cfg
// and engines.cfg of the aircraft installed in a simulator's Packages folder.
// Usage: node packages/take-format/scripts/gear-table.ts <Packages/Official folder>
//
// MSFS 2020 returns zeros for `CONTACT POINT POSITION`, but gives the wingspan and the engines,
// which come from the same files as the wheels: an aircraft is recognised by those two, whatever
// its type is called. Positions in the files are feet from the datum, as z, x, y; the simulator's
// are from the reference point, so the datum's own position is added (checked against live
// readings of the C172, Flight Design CT and TBM 930 engines).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FEET = 0.3048;
/** The module's tolerance (kGearMatchM in aircraft.cpp): closer aircraft can't be told apart. */
const MATCH_M = 0.05;
/** A wheel is a side one from this far out, up to this share of the span (then it is a wing tip). */
const CENTRE_M = 0.3;
const TIP_OF_SPAN = 0.3;
/** Not flown by players, or not on wheels. */
const SKIPPED = /generic|hughes_h4/i;

type Point = readonly [x: number, y: number, z: number];
interface Row {
  readonly folder: string;
  readonly spanM: number;
  readonly engine: Point;
  readonly nose: Point | null;
  readonly main: Point;
}

const root = process.argv[2];
if (!root || !existsSync(root)) {
  console.error(
    'Usage: node packages/take-format/scripts/gear-table.ts <Packages/Official folder>',
  );
  process.exit(1);
}

function* flightModels(dir: string, depth = 0): Generator<string> {
  if (depth > 6) return;
  let names: string[];
  try {
    names = readdirSync(dir).sort();
  } catch {
    return;
  }
  for (const name of names) {
    const path = join(dir, name);
    if (name.toLowerCase() === 'flight_model.cfg') yield path;
    else if (!name.includes('.') && statSync(path, { throwIfNoEntry: false })?.isDirectory())
      yield* flightModels(path, depth + 1);
  }
}

/** The values of a cfg file by `section/key`, in lower case, without comments. */
function readCfg(path: string): Map<string, number[]> {
  const values = new Map<string, number[]>();
  let section = '';
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.replace(/(?:;|\/\/).*$/, '').trim();
    const header = /^\[(.+)\]$/.exec(line)?.[1];
    if (header !== undefined) section = header.toLowerCase();
    const at = line.indexOf('=');
    if (header !== undefined || at < 0) continue;
    const numbers = line
      .slice(at + 1)
      .split(',')
      .map((n) => Number.parseFloat(n) || 0);
    values.set(`${section}/${line.slice(0, at).trim().toLowerCase()}`, numbers);
  }
  return values;
}

function readRow(file: string): Row | null {
  const folder = dirname(file);
  const engines = join(folder, 'engines.cfg');
  if (SKIPPED.test(basename(folder)) || !existsSync(engines)) return null;
  const model = readCfg(file);
  const datum = model.get('weight_and_balance/reference_datum_position') ?? [];
  const point = ([z = 0, x = 0, y = 0]: readonly number[]): Point => [
    x * FEET,
    (y + (datum[2] ?? 0)) * FEET,
    (z + (datum[0] ?? 0)) * FEET,
  ];
  const spanM = (model.get('airplane_geometry/wing_span')?.[0] ?? 0) * FEET;
  const engine = readCfg(engines).get('generalenginedata/engine.0');
  if (!engine || !(spanM > 0)) return null;
  // Contact points of class 1 are wheels: class, z, x, y…
  const wheels = [...model]
    .filter(([key, v]) => /^contact_points\/point\.\d+$/.test(key) && v[0] === 1)
    .map(([, v]) => point(v.slice(1, 4)));
  const sides = wheels.filter(([x]) => x > CENTRE_M && x < spanM * TIP_OF_SPAN);
  const centre = wheels.filter(([x]) => Math.abs(x) <= CENTRE_M);
  const main = sides[0];
  // One main leg a side, and a nose or tail wheel: floats and gliders are neither.
  if (!main || sides.length !== 1 || centre.length === 0) return null;
  const nose = centre.filter(([, , z]) => z > main[2]).sort((a, b) => b[2] - a[2])[0] ?? null;
  return { folder: basename(folder), spanM, engine: point(engine), nose, main };
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < MATCH_M * 2;
const rows: Row[] = [];
for (const file of flightModels(root)) {
  const row = readRow(file);
  if (!row) continue;
  const twin = rows.find(
    (r) =>
      near(r.spanM, row.spanM) &&
      r.engine.every((v, i) => near(v, row.engine[i] ?? 0)) &&
      (r.nose === null) === (row.nose === null),
  );
  if (!twin) rows.push(row);
  else if (Math.hypot(twin.main[0] - row.main[0], twin.main[2] - row.main[2]) > 0.2)
    console.warn(`${row.folder} reads like ${twin.folder}, with other wheels; kept the latter.`);
}

const cm = (v: number): string => String(Math.round(v * 100) / 100 || 0);
const vec = (p: Point): string => `{${p.map(cm).join(', ')}}`;
const body = rows
  .sort((a, b) => (a.folder < b.folder ? -1 : 1))
  .map(
    (r) =>
      `    // ${r.folder}\n    {${cm(r.spanM)}, ${vec(r.engine)}, ${String(r.nose !== null)}, ${vec(r.nose ?? [0, 0, 0])}, ${vec(r.main)}},`,
  )
  .join('\n');
const target = fileURLToPath(
  new URL('../../../wasm/src/core/gear_table.generated.h', import.meta.url),
);
writeFileSync(
  target,
  `// Generated by packages/take-format/scripts/gear-table.ts from the aircraft's flight_model.cfg and
// engines.cfg: do not edit. Metres from the reference point, gear down.
#pragma once

#include "take.h"

namespace sd {

struct KnownGear {
    double wingspanM;
    Vec3 engine1;  // with the wingspan, what tells the aircraft
    bool hasNose;  // false: a tail wheel
    Vec3 nose;
    Vec3 right;  // the left one mirrors it
};

constexpr KnownGear kKnownGear[] = {
${body}
};

}  // namespace sd
`,
);
console.log(`Wrote ${target}: ${String(rows.length)} aircraft.`);
