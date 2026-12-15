// Writes the built-in view maps (src/view-maps.generated.ts) from the cameras.cfg of the aircraft
// installed in a simulator's Packages folder.
// Usage: node packages/take-format/scripts/view-maps.ts <Packages folder>
//
// An aircraft's type comes from its aircraft.cfg (`atc_model`), or from MODEL_OF for those whose
// aircraft.cfg is not readable on disk. Aircraft of one type with the same cameras are kept once;
// two of one type with different cameras are told apart by their number of fixed views.
//
// The simulator gives `ATC MODEL` translated when the type has a translation (the C208 is
// "Caravan", "キャラバン" in Japanese): each map also lists those names, read from the packages'
// language files (`*.locPak`).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aircraftModel } from '../src/evaluator.ts';
import { viewsFromCamerasCfg } from '../src/views.ts';
import type { NamedView } from '../src/schema.ts';

/** Types read live (`ATC MODEL`) for aircraft whose aircraft.cfg is packed. */
const MODEL_OF: Readonly<Record<string, string>> = { microsoft_a310_300: 'A310' };

const root = process.argv[2];
if (!root || !existsSync(root)) {
  console.error('Usage: node packages/take-format/scripts/view-maps.ts <Packages folder>');
  process.exit(1);
}

function* camerasFiles(dir: string, depth = 0): Generator<string> {
  if (depth > 6) return;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const path = join(dir, name);
    if (name.toLowerCase() === 'cameras.cfg') yield path;
    else if (!name.includes('.') && statSync(path, { throwIfNoEntry: false })?.isDirectory())
      yield* camerasFiles(path, depth + 1);
  }
}

function* languageFiles(dir: string, depth = 0): Generator<string> {
  if (depth > 3) return;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const path = join(dir, name);
    if (name.toLowerCase().endsWith('.locpak')) yield path;
    else if (!name.includes('.') && statSync(path, { throwIfNoEntry: false })?.isDirectory())
      yield* languageFiles(path, depth + 1);
  }
}

function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  const found: unknown = Object.entries(value).find(([k]) => k === key)?.[1];
  return found;
}

/** The translations of every `ATCCOM.AC_MODEL…` and `ATCCOM.ATC_NAME…` key, by key in lower case. */
function modelNames(): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  for (const file of languageFiles(root ?? '')) {
    const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    if (!text.includes('ATCCOM.A')) continue;
    let pack: unknown;
    try {
      pack = JSON.parse(text);
    } catch {
      continue;
    }
    const strings = field(field(pack, 'LocalisationPackage'), 'Strings');
    if (typeof strings !== 'object' || strings === null) continue;
    for (const [key, value] of Object.entries(strings)) {
      if (typeof value !== 'string' || !/^ATCCOM\.(?:AC_MODEL|ATC_NAME).*\.text$/i.test(key))
        continue;
      const k = key.toLowerCase();
      const set = names.get(k) ?? new Set<string>();
      set.add(value.trim().toUpperCase());
      names.set(k, set);
    }
  }
  return names;
}
const translations = modelNames();

/** The aircraft's type, and the other names the simulator may give it. */
function modelOf(folder: string): { model: string; names: string[] } {
  const known = MODEL_OF[basename(folder).toLowerCase()];
  if (known) return { model: known, names: [] };
  const cfg = join(folder, 'aircraft.cfg');
  if (!existsSync(cfg)) return { model: '', names: [] };
  const m = /^\s*atc_model\s*=\s*"?([^"\r\n;]*)"?/im.exec(readFileSync(cfg, 'utf8'));
  const raw = (m?.[1] ?? '').trim();
  if (raw === '' || raw.startsWith('$$')) return { model: '', names: [] };
  const model = aircraftModel(raw);
  const translated = translations.get(raw.replace(/^TT:/i, '').toLowerCase()) ?? new Set();
  return {
    model,
    names: [...translated].filter((n) => n !== '' && n !== model && n.length <= 32).sort(),
  };
}

type Code = 'p' | 'f';
const code = (v: NamedView): Code => (v.type === 'pilot' ? 'p' : 'f');
const entries = new Map<
  string,
  { folder: string; model: string; names: string[]; fixed: number; views: NamedView[] }
>();
for (const file of camerasFiles(root)) {
  const folder = dirname(file);
  const { model, names } = modelOf(folder);
  if (model === '' || model.length > 32) continue;
  const views = viewsFromCamerasCfg(readFileSync(file, 'utf8'));
  if (views.length === 0) continue;
  const fixed = views.filter((v) => v.type === 'fixed').length;
  const key = `${model}/${String(fixed)}`;
  const seen = entries.get(key);
  if (seen) {
    if (JSON.stringify(seen.views) !== JSON.stringify(views))
      console.warn(
        `${basename(folder)}: ${model} with ${String(fixed)} fixed views differs from ${seen.folder}; kept ${seen.folder}.`,
      );
    continue;
  }
  entries.set(key, { folder: basename(folder), model, names, fixed, views });
}

const sorted = [...entries.values()].sort((a, b) =>
  a.model === b.model ? a.fixed - b.fixed : a.model < b.model ? -1 : 1,
);
const tuple = (v: NamedView): string =>
  `[${JSON.stringify(v.name)}, '${code(v)}', ${String(v.index)}${v.role ? `, '${v.role}'` : ''}]`;
const body = sorted
  .map(
    (e) =>
      `  // ${e.folder}\n  [${JSON.stringify(e.model)}, ${String(e.fixed)}, [\n${e.views.map((v) => `    ${tuple(v)},`).join('\n')}\n  ]${e.names.length > 0 ? `, ${JSON.stringify(e.names)}` : ''}],`,
  )
  .join('\n');
const text = `// Generated by packages/take-format/scripts/view-maps.ts from the aircraft's cameras.cfg: do not
// edit. Each map: the type (\`ATC MODEL\`), its number of fixed views, its views as
// [name, 'p' pilot | 'f' fixed, index, role?], and the type's translated names, if any.
import type { ViewRole } from './schema.ts';

export type BuiltInViewTuple = readonly [
  name: string,
  type: 'p' | 'f',
  index: number,
  role?: ViewRole,
];

export const BUILT_IN_VIEWS: readonly (readonly [
  model: string,
  fixedViews: number,
  views: readonly BuiltInViewTuple[],
  names?: readonly string[],
])[] = [
${body}
];
`;
const target = fileURLToPath(new URL('../src/view-maps.generated.ts', import.meta.url));
writeFileSync(target, text);
console.log(`Wrote ${target}: ${String(sorted.length)} aircraft.`);
