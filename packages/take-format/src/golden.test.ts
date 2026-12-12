import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { goldenFile } from './golden.ts';

describe('golden vectors', () => {
  const file = goldenFile();

  it('cover every preset and the crafted cases, with frames and ends', () => {
    expect(file.cases.length).toBeGreaterThanOrEqual(24);
    for (const c of file.cases) {
      expect(c.samples.length, c.name).toBeGreaterThan(3);
      expect(
        c.samples.some((s) => s.frame !== null),
        c.name,
      ).toBe(true);
      expect(c.samples.at(-1)?.frame, c.name).toBeNull();
    }
  });

  it('are committed as generated (run `pnpm golden` after changing the evaluator)', () => {
    const path = fileURLToPath(new URL('../../../wasm/tests/golden/vectors.json', import.meta.url));
    expect(readFileSync(path, 'utf8')).toBe(`${JSON.stringify(file)}\n`);
  });
});
