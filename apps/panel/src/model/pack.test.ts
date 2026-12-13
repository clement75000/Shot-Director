import { PRESET_BY_ID, type Take } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { exportFileName } from './files.ts';
import { makePack } from './pack.ts';

const a: Take = { ...PRESET_BY_ID.get('gate-orbit')!, id: 'a', title: 'A' };
const b: Take = { ...PRESET_BY_ID.get('high-orbit')!, id: 'b', title: 'B' };

describe('makePack', () => {
  it('makes a pack with its details, checked by the format', () => {
    const made = makePack([a, b], { title: ' My  launch pack ', author: 'Me', license: 'CC0-1.0' });
    expect(made.ok && made.pack).toMatchObject({
      format: 'shot-director/pack',
      title: 'My  launch pack',
      author: 'Me',
      license: 'CC0-1.0',
      takes: [{ id: 'a' }, { id: 'b' }],
    });
    expect(made.ok && exportFileName(made.pack)).toBe('my-launch-pack.sdpack');
  });

  it('leaves out an empty author and no licence', () => {
    const made = makePack([a], { title: 'P', author: '  ', license: null });
    expect(made.ok && Object.keys(made.pack)).toEqual(['format', 'version', 'title', 'takes']);
  });

  it('says what is missing', () => {
    expect(makePack([], { title: 'P', author: '', license: null })).toEqual({
      ok: false,
      reason: 'Pick at least one take.',
    });
    expect(makePack([a], { title: ' ', author: '', license: null })).toEqual({
      ok: false,
      reason: 'Give the pack a title.',
    });
    const long = makePack([a], { title: 'x'.repeat(61), author: '', license: null });
    expect(long.ok).toBe(false);
  });

  it('names a pack file after its title, or "pack"', () => {
    const made = makePack([a], { title: '***', author: '', license: null });
    expect(made.ok && exportFileName(made.pack)).toBe('pack.sdpack');
  });
});
