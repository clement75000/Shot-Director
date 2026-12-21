import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUILT_IN_TAKES, parseDocument } from '../packages/take-format/src/index.ts';

// The take packs shipped from this repo (packs/<name>/<name>.sdpack), for installers to offer.
const root = fileURLToPath(new URL('../packs', import.meta.url));
const files = readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) =>
    readdirSync(join(root, d.name))
      .filter((f) => f.endsWith('.sdpack'))
      .map((f) => ({ folder: d.name, file: f, path: join(root, d.name, f) })),
  );
const builtIn = new Set(BUILT_IN_TAKES.map((t) => t.id));
const builtInTitles = new Set(BUILT_IN_TAKES.map((t) => t.title));

describe('take packs', () => {
  it('has at least one pack', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const { folder, file, path } of files) {
    describe(`${folder}/${file}`, () => {
      const result = parseDocument(readFileSync(path, 'utf8'));

      it('is named after its folder', () => {
        expect(file).toBe(`${folder}.sdpack`);
      });

      it('parses as a pack, CC0 like the built-in takes', () => {
        expect(result.ok).toBe(true);
        if (!result.ok || result.value.kind !== 'pack') throw new Error('not a pack');
        const { pack } = result.value;
        expect(pack.license).toBe('CC0-1.0');
        for (const take of pack.takes) expect(take.license).toBe('CC0-1.0');
      });

      it('has unique ids, none of them a built-in take', () => {
        if (!result.ok || result.value.kind !== 'pack') throw new Error('not a pack');
        const ids = result.value.pack.takes.map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.filter((id) => builtIn.has(id))).toEqual([]);
      });

      it('has titles no built-in take uses, so the library tells them apart', () => {
        if (!result.ok || result.value.kind !== 'pack') throw new Error('not a pack');
        const titles = result.value.pack.takes.map((t) => t.title);
        expect(new Set(titles).size).toBe(titles.length);
        expect(titles.filter((title) => builtInTitles.has(title))).toEqual([]);
      });
    });
  }
});
