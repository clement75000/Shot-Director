import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_TAKES,
  documentTakes,
  parseDocument,
} from '../../packages/take-format/src/index.ts';
import { BUILT_IN_FILE, publishedTakes } from './published-takes.ts';

describe('publishedTakes', () => {
  const files = publishedTakes(fileURLToPath(new URL('../../packs', import.meta.url)));

  it('holds every built-in take, sequences included, as the panel plays them', () => {
    const read = parseDocument(files.get(BUILT_IN_FILE) ?? '');
    if (!read.ok) throw new Error(read.error);
    expect(documentTakes(read.value)).toEqual(BUILT_IN_TAKES);
  });

  it('holds the packs of this repo, each one readable', () => {
    expect([...files.keys()]).toContain('cinematic-flight.sdpack');
    for (const text of files.values()) expect(parseDocument(text).ok).toBe(true);
  });
});
