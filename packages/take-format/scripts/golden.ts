// Writes the golden vectors the C++ runtime is tested against (wasm/tests/golden/vectors.json).
// Usage: node packages/take-format/scripts/golden.ts [--check]
//   --check  fails when the file on disk differs from what the evaluator gives now.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { goldenFile } from '../src/golden.ts';

const target = fileURLToPath(new URL('../../../wasm/tests/golden/vectors.json', import.meta.url));
const text = `${JSON.stringify(goldenFile())}\n`;

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(target, 'utf8');
  } catch {
    // missing: reported below
  }
  if (current !== text) {
    console.error('Golden vectors are stale: run `pnpm golden` and commit the result.');
    process.exit(1);
  }
  console.log('Golden vectors are up to date.');
} else {
  writeFileSync(target, text);
  console.log(`Wrote ${target} (${String(Math.round(text.length / 1024))} KiB).`);
}
