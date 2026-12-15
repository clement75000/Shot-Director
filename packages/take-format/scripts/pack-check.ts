// Checks what `pnpm pack` would publish (CI and the publish workflow run it):
//   - only the built `dist` (no sources, tests or the golden generator), README and LICENSE;
//   - a manifest whose exports point at files in the tarball, with no workspace dependencies;
//   - a consumer importing it by name type-checks and runs: it reads, writes, shares, plays a take.
// Usage: pnpm --filter @shot-director/take-format pack:check
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'fflate';

const root = fileURLToPath(new URL('..', import.meta.url));
const problems: string[] = [];
const check = (ok: boolean, what: string): void => {
  if (!ok) problems.push(what);
};

// pnpm sets npm_execpath to itself when it runs this script.
const pnpm = process.env.npm_execpath;
if (!pnpm)
  throw new Error('Run this through pnpm: pnpm --filter @shot-director/take-format pack:check');
const packDir = mkdtempSync(join(tmpdir(), 'sd-pack-'));
// pnpm is a native binary in recent versions, a script in older ones.
const [command, ...prefix] = /\.[cm]?js$/.test(pnpm) ? [process.execPath, pnpm] : [pnpm];
execFileSync(command, [...prefix, 'pack', '--pack-destination', packDir], {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
});
const tarball = readdirSync(packDir).find((f) => f.endsWith('.tgz'));
if (!tarball) throw new Error('pnpm pack made no tarball.');

/** The regular files of a .tgz, by path (`package/…` stripped). */
function untar(gz: Uint8Array): Map<string, Uint8Array> {
  const tar = gunzipSync(gz);
  const files = new Map<string, Uint8Array>();
  const text = (from: number, len: number): string =>
    new TextDecoder().decode(tar.subarray(from, from + len)).replace(/\0.*$/s, '');
  for (let at = 0; at + 512 <= tar.length;) {
    const name = text(at, 100);
    if (name === '') break;
    const size = Number.parseInt(text(at + 124, 12).trim() || '0', 8);
    const type = text(at + 156, 1);
    const prefix = text(at + 345, 155);
    const path = (prefix ? `${prefix}/${name}` : name).replace(/^package\//, '');
    if (type === '0' || type === '') files.set(path, tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

const files = untar(readFileSync(join(packDir, tarball)));
rmSync(packDir, { recursive: true, force: true });
const names = [...files.keys()].sort();
const allowed = /^(package\.json|README\.md|LICENSE|dist\/[a-z-]+(\.generated)?\.(js|d\.ts))$/;
for (const n of names) check(allowed.test(n), `unexpected file in the package: ${n}`);
for (const n of ['package.json', 'README.md', 'LICENSE', 'dist/index.js', 'dist/index.d.ts']) {
  check(files.has(n), `missing from the package: ${n}`);
}
check(!names.some((n) => /test|golden/.test(n)), 'tests or the golden generator are packed');
for (const [n, bytes] of files) {
  if (!n.startsWith('dist/')) continue;
  const code = new TextDecoder().decode(bytes);
  check(!/from\s+['"]\.{1,2}\/[^'"]+\.ts['"]/.test(code), `${n} imports a .ts file`);
}

const manifestBytes = files.get('package.json');
if (!manifestBytes) throw new Error('The tarball has no package.json.');
const manifest: unknown = JSON.parse(new TextDecoder().decode(manifestBytes));
const text = JSON.stringify(manifest);
check(!text.includes('workspace:'), 'the manifest has a workspace: dependency');
check(!text.includes('./src/'), 'the manifest still points at ./src');
check(text.includes('"types":"./dist/index.d.ts"'), 'the manifest has no types entry for dist');
check(text.includes('"default":"./dist/index.js"'), 'the manifest exports no dist/index.js');
check(text.includes('"license":"GPL-3.0-only"'), 'the manifest licence is not GPL-3.0-only');

// A consumer that imports the package by name: unpacked to `.pack/node_modules`, next to this
// package's node_modules, so zod and fflate resolve as they will for users. It runs under Node
// and type-checks with `module: nodenext`, the strictest resolution.
const CONSUMER = `import {
  PRESETS, createRun, decodeShareCode, documentTakes, encodeShareCode, parseDocument,
  serializeDocument, type Take,
} from '@shot-director/take-format';

const take: Take | undefined = PRESETS[0];
if (!take) throw new Error('no presets');
const read = parseDocument(serializeDocument(take));
if (!read.ok || documentTakes(read.value)[0]?.id !== take.id) throw new Error('round trip');
const shared = decodeShareCode(encodeShareCode(take));
if (!shared.ok || shared.value.kind !== 'take') throw new Error('share code');
const pose = { latitude: 47, longitude: 8, altitude: 400, altitudeAboveGround: 2, heading: 90,
  groundSpeedKt: 0 };
const run = createRun(take);
if (run.durationSec <= 0 || run.frame(0, pose) === null) throw new Error('evaluator');
console.log('consumer OK: ' + String(PRESETS.length) + ' presets');
`;
const pack = join(root, '.pack');
const installed = join(pack, 'node_modules', '@shot-director', 'take-format');
rmSync(pack, { recursive: true, force: true });
try {
  for (const [n, bytes] of files) {
    mkdirSync(dirname(join(installed, n)), { recursive: true });
    writeFileSync(join(installed, n), bytes);
  }
  writeFileSync(join(pack, 'consumer.ts'), CONSUMER);
  writeFileSync(join(pack, 'package.json'), '{ "type": "module", "private": true }\n');
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  const run = (args: readonly string[], what: string): void => {
    try {
      execFileSync(process.execPath, args, { cwd: pack, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      const out = error instanceof Error && 'stdout' in error ? String(error.stdout) : '';
      problems.push(`${what}: ${out || String(error)}`);
    }
  };
  run(
    [
      tsc,
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--module',
      'nodenext',
      '--moduleResolution',
      'nodenext',
      '--target',
      'es2022',
      '--types',
      'node',
      '--skipLibCheck',
      'false',
      'consumer.ts',
    ],
    'the consumer does not type-check',
  );
  run(['--experimental-strip-types', 'consumer.ts'], 'the consumer does not run');
} finally {
  rmSync(pack, { recursive: true, force: true });
}

if (problems.length > 0) {
  for (const p of problems) console.error(`✗ ${p}`);
  process.exit(1);
}
console.log(`Package OK: ${tarball}, ${String(files.size)} files.`);
