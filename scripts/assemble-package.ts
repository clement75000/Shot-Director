// Assembles the Community package from the built parts, and zips it.
//
//   node scripts/assemble-package.ts [--version 1.2.3] [--allow-missing-spb] [--allow-missing-wasm]
//   node scripts/assemble-package.ts --record-spb    after rebuilding the .spb (package/README.md)
//
// Inputs: apps/panel/dist (pnpm build), wasm/build/wasm/shot-director.wasm (wasm/build-wasm.sh),
// package/InGamePanels/*.spb (built once in the simulator, committed) and package/html_ui.
// Output: out/package/shot-director/ (with layout.json and manifest.json) and
//         out/shot-director-<version>.zip, which holds the shot-director folder at its root.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { zipSync, type Zippable } from 'fflate';
import {
  isVersion,
  layoutJson,
  manifestJson,
  missingWasmExports,
  PACKAGE_NAME,
  type PackageFile,
  sourceHash,
  unsupportedWasmFeatures,
  wasmExportNames,
  wasmTargetFeatures,
} from './lib/package-files.ts';
import { publishedTakes } from './lib/published-takes.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts: string[]): string => join(ROOT, ...parts);

const SPB_SOURCE = at('package', 'spb-project', 'PackageSources', 'InGamePanel_ShotDirector.xml');
const SPB = at('package', 'InGamePanels', 'InGamePanel_ShotDirector.spb');
const SPB_HASH = `${SPB}.source-sha256`;
const PANEL_DIST = at('apps', 'panel', 'dist');
const PANEL_FILES = ['ShotDirector.html', 'shot-director.js', 'shot-director.css'];
const WASM = at('wasm', 'build', 'wasm', 'shot-director.wasm');
const OUT = at('out');
const STAGE = join(OUT, 'package', PACKAGE_NAME);

const { values } = parseArgs({
  options: {
    version: { type: 'string', default: process.env.SD_VERSION ?? '0.0.0-dev' },
    'allow-missing-spb': { type: 'boolean', default: false },
    'allow-missing-wasm': { type: 'boolean', default: false },
    'record-spb': { type: 'boolean', default: false },
  },
});

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function warn(message: string): void {
  console.warn(`warning: ${message}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning::${message}`);
}

const xmlHash = sourceHash(readFileSync(SPB_SOURCE, 'utf8'));

if (values['record-spb']) {
  if (!existsSync(SPB))
    fail(`${relative(ROOT, SPB)} not found: build it first (package/README.md).`);
  writeFileSync(SPB_HASH, `${xmlHash}\n`);
  console.log(`Recorded the .spb source hash in ${relative(ROOT, SPB_HASH)}.`);
  process.exit(0);
}

const version = values.version;
if (!isVersion(version)) fail(`--version "${version}" is not x.y.z or x.y.z-pre.`);

/** Every file under `dir`, as package paths. */
function walk(dir: string, base = dir): PackageFile[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walk(full, base);
    return [{ path: relative(base, full).split('\\').join('/'), size: statSync(full).size }];
  });
}

rmSync(join(OUT, 'package'), { recursive: true, force: true });
mkdirSync(STAGE, { recursive: true });

// The toolbar button: the compiled panel definition, checked against its source.
if (existsSync(SPB)) {
  const recorded = existsSync(SPB_HASH) ? readFileSync(SPB_HASH, 'utf8').trim() : '';
  if (recorded !== xmlHash) {
    fail(
      `${relative(ROOT, SPB)} was not built from the current ${relative(ROOT, SPB_SOURCE)}: ` +
        'rebuild it, then run `pnpm package --record-spb` (package/README.md).',
    );
  }
  cpSync(SPB, join(STAGE, 'InGamePanels', 'InGamePanel_ShotDirector.spb'));
} else if (values['allow-missing-spb']) {
  warn('no .spb yet: this package has no toolbar button (package/README.md says how to build it).');
} else {
  fail(`${relative(ROOT, SPB)} is missing (package/README.md), or pass --allow-missing-spb.`);
}

// The panel page.
for (const file of PANEL_FILES) {
  const source = join(PANEL_DIST, file);
  if (!existsSync(source)) fail(`${relative(ROOT, source)} is missing: run pnpm build first.`);
  cpSync(source, join(STAGE, 'html_ui', 'InGamePanels', 'ShotDirector', file));
}
cpSync(at('package', 'html_ui'), join(STAGE, 'html_ui'), { recursive: true });

// The module.
if (existsSync(WASM)) {
  const wasm = readFileSync(WASM);
  const missing = missingWasmExports(wasmExportNames(wasm));
  if (missing.length > 0) {
    fail(
      `${relative(ROOT, WASM)} does not export ${missing.join(', ')}: the simulator would not start it (wasm/build-wasm.sh).`,
    );
  }
  const unsupported = unsupportedWasmFeatures(wasmTargetFeatures(wasm));
  if (unsupported.length > 0) {
    fail(
      `${relative(ROOT, WASM)} uses ${unsupported.join(', ')}, which MSFS does not run: the simulator would skip it (see -mcpu in wasm/build-wasm.sh).`,
    );
  }
  cpSync(WASM, join(STAGE, 'modules', 'shot-director.wasm'));
} else if (values['allow-missing-wasm']) {
  warn('no WASM module: the panel will say the module is not running.');
} else {
  fail(`${relative(ROOT, WASM)} is missing: run wasm/build-wasm.sh, or pass --allow-missing-wasm.`);
}

// The takes as files, for other apps on this computer (docs/take-format.md).
mkdirSync(join(STAGE, 'takes'));
for (const [name, text] of publishedTakes(at('packs')))
  writeFileSync(join(STAGE, 'takes', name), text);

cpSync(at('LICENSE'), join(STAGE, 'LICENSE'));
cpSync(at('THIRD-PARTY-NOTICES.md'), join(STAGE, 'THIRD-PARTY-NOTICES.md'));

const files = walk(STAGE);
const now = new Date();
writeFileSync(join(STAGE, 'layout.json'), layoutJson(files, now));
const total = walk(STAGE).reduce((sum, f) => sum + f.size, 0);
writeFileSync(join(STAGE, 'manifest.json'), manifestJson(version, total));

const zippable: Zippable = {};
for (const file of walk(STAGE)) {
  zippable[`${PACKAGE_NAME}/${file.path}`] = readFileSync(join(STAGE, file.path));
}
const zipPath = join(OUT, `${PACKAGE_NAME}-${version}.zip`);
writeFileSync(zipPath, zipSync(zippable, { level: 9, mtime: now }));

console.log(`Package ${version}: ${String(files.length + 2)} files, ${String(total)} bytes`);
console.log(`  ${relative(ROOT, STAGE)}/`);
console.log(`  ${relative(ROOT, zipPath)} (${String(statSync(zipPath).size)} bytes)`);
