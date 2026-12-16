// Pure helpers for the Community package: the simulator's layout.json and manifest.json, and the
// version rules. Used by scripts/assemble-package.ts; tested in package-files.test.ts.
import { createHash } from 'node:crypto';

/** The Community folder name: what players see in their Community folder. */
export const PACKAGE_NAME = 'shot-director';

export interface PackageFile {
  /** Path inside the package, with forward slashes. */
  readonly path: string;
  readonly size: number;
}

/** Windows FILETIME (100 ns ticks since 1601-01-01 UTC), as layout.json stores dates. */
export function fileTime(date: Date): bigint {
  const EPOCH_DIFFERENCE_MS = 11_644_473_600_000n;
  return (BigInt(date.getTime()) + EPOCH_DIFFERENCE_MS) * 10_000n;
}

/** layout.json: every file of the package except layout.json and manifest.json, sorted. */
export function layoutJson(files: readonly PackageFile[], date: Date): string {
  const time = fileTime(date).toString();
  const content = files
    .filter((f) => f.path !== 'layout.json' && f.path !== 'manifest.json')
    .slice()
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map(
      (f) =>
        `    {\n      "path": ${JSON.stringify(f.path)},\n      "size": ${String(f.size)},\n      "date": ${time}\n    }`,
    );
  // `date` is a 64-bit integer: written by hand, JSON.stringify would round it.
  return `{\n  "content": [\n${content.join(',\n')}\n  ]\n}\n`;
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/** Whether `version` is a release version (x.y.z, or x.y.z-pre). */
export function isVersion(version: string): boolean {
  return SEMVER.test(version);
}

/** The simulator wants a plain x.y.z package version: the pre-release part is dropped. */
export function simVersion(version: string): string {
  const match = SEMVER.exec(version);
  if (!match) throw new Error(`Not a version: "${version}" (expected x.y.z or x.y.z-pre)`);
  return `${match[1] ?? '0'}.${match[2] ?? '0'}.${match[3] ?? '0'}`;
}

/** CommBus between WASM and the toolbar needs MSFS 2020 SU10 or later. */
export const MINIMUM_GAME_VERSION = '1.27.21';

export function manifestJson(version: string, totalSize: number): string {
  const manifest = {
    dependencies: [],
    content_type: 'MISC',
    title: 'Shot Director',
    manufacturer: '',
    creator: 'Shot Director',
    package_version: simVersion(version),
    minimum_game_version: MINIMUM_GAME_VERSION,
    release_notes: { neutral: { LastUpdate: version, OlderHistory: '' } },
    total_package_size: String(totalSize).padStart(20, '0'),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** Hash of the InGamePanel XML that a committed .spb was built from (line endings ignored). */
export function sourceHash(xml: string): string {
  return createHash('sha256').update(xml.replace(/\r\n/g, '\n')).digest('hex');
}

/**
 * What the simulator's WASM loader needs the module to export. The sim copies data into the module
 * with malloc/free and runs its static constructors through __wasm_call_ctors; without these the
 * module is found but never starts, and nothing is logged.
 */
export const REQUIRED_WASM_EXPORTS = [
  'module_init',
  'module_deinit',
  'malloc',
  'free',
  '__wasm_call_ctors',
  '__indirect_function_table',
  'memory',
];

/** Reads a WASM binary's sections in order: `visit` gets each section's id and a reader at its start. */
function walkWasm(
  bytes: Uint8Array,
  visit: (id: number, read: WasmReader, end: number) => void,
): void {
  const read = wasmReader(bytes);
  const MAGIC = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  if (!MAGIC.every((b) => read.byte() === b)) throw new Error('not a WASM 1.0 module');
  while (read.at() < bytes.length) {
    const id = read.byte();
    const end = read.u32() + read.at();
    visit(id, read, end);
    read.seek(end);
  }
}

interface WasmReader {
  at(): number;
  seek(to: number): void;
  byte(): number;
  u32(): number;
  name(): string;
}

function wasmReader(bytes: Uint8Array): WasmReader {
  let at = 0;
  const decoder = new TextDecoder();
  const byte = (): number => {
    const b = bytes[at++];
    if (b === undefined) throw new Error('WASM file ends early');
    return b;
  };
  const u32 = (): number => {
    let result = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = byte();
      result += (b & 0x7f) * 2 ** shift;
      if ((b & 0x80) === 0) return result;
    }
    throw new Error('WASM LEB128 number too long');
  };
  return {
    at: () => at,
    seek: (to) => {
      at = to;
    },
    byte,
    u32,
    name: () => {
      const length = u32();
      const text = decoder.decode(bytes.subarray(at, at + length));
      at += length;
      return text;
    },
  };
}

/** The names in a WASM binary's export section (section 7), in order. Throws on a malformed file. */
export function wasmExportNames(bytes: Uint8Array): string[] {
  const names: string[] = [];
  walkWasm(bytes, (id, read) => {
    if (id !== 7) return;
    for (let count = read.u32(); count > 0; count--) {
      names.push(read.name());
      read.byte(); // kind: function, table, memory or global
      read.u32(); // index
    }
  });
  return names;
}

/**
 * The features a WASM binary declares in its `target_features` custom section, as wasm-ld writes
 * them: `+name` (used), `-name` (disallowed) or `=name` (required). Empty without the section.
 */
export function wasmTargetFeatures(bytes: Uint8Array): string[] {
  const features: string[] = [];
  walkWasm(bytes, (id, read) => {
    if (id !== 0 || read.name() !== 'target_features') return;
    for (let count = read.u32(); count > 0; count--) {
      const prefix = String.fromCharCode(read.byte());
      features.push(prefix + read.name());
    }
  });
  return features;
}

/**
 * The WASM features MSFS 2020 runs, past the MVP. The SDK's own clang (LLVM 15) uses only these. A
 * module built by clang 16 or later uses sign-ext and mutable-globals unless told not to, and the
 * simulator then skips it without a word: it is never compiled, never started, and logs nothing.
 */
export const SUPPORTED_WASM_FEATURES = ['bulk-memory'];

/** The features in `features` (from wasmTargetFeatures) that the module uses but MSFS can't run. */
export function unsupportedWasmFeatures(features: readonly string[]): string[] {
  return features
    .filter((f) => f.startsWith('+') || f.startsWith('='))
    .map((f) => f.slice(1))
    .filter((f) => !SUPPORTED_WASM_FEATURES.includes(f));
}

/** The required exports `exportNames` lacks, in REQUIRED_WASM_EXPORTS order. */
export function missingWasmExports(exportNames: readonly string[]): string[] {
  const have = new Set(exportNames);
  return REQUIRED_WASM_EXPORTS.filter((name) => !have.has(name));
}
