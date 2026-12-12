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
