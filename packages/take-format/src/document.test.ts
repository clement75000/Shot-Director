import { describe, expect, it } from 'vitest';
import { documentTakes, parseDocument, parseDocumentValue, serializeDocument } from './document.ts';
import { PRESETS } from './presets.ts';
import { FORMAT_VERSION, PACK_FORMAT, TAKE_FORMAT, type Pack } from './schema.ts';

const first = PRESETS[0]!;

describe('parseDocument', () => {
  it('reads a take it wrote', () => {
    const result = parseDocument(serializeDocument(first));
    expect(result).toEqual({ ok: true, value: { kind: 'take', take: first } });
  });

  it('reads every preset back unchanged', () => {
    for (const take of PRESETS) {
      expect(parseDocumentValue(JSON.parse(JSON.stringify(take)))).toEqual({
        ok: true,
        value: { kind: 'take', take },
      });
    }
  });

  it('reads a pack and lists its takes', () => {
    const pack: Pack = {
      format: PACK_FORMAT,
      version: FORMAT_VERSION,
      title: 'All',
      takes: [...PRESETS],
    };
    const result = parseDocument(serializeDocument(pack));
    if (!result.ok) throw new Error(result.error);
    expect(documentTakes(result.value)).toHaveLength(PRESETS.length);
    expect(documentTakes({ kind: 'take', take: first })).toEqual([first]);
  });

  it('refuses a pack with two takes of the same id', () => {
    const pack = { format: PACK_FORMAT, version: 1, title: 'Twice', takes: [first, first] };
    expect(parseDocumentValue(pack)).toEqual({
      ok: false,
      error: `Two takes in this pack share the id "${first.id}".`,
    });
  });

  it('migrates version 1: the nose sits where an A320 has it', () => {
    const { wingspanM, lengthM, scaleBy } = first.fit;
    const v1 = { ...first, version: 1, fit: { wingspanM, lengthM, scaleBy } };
    expect(parseDocumentValue(v1)).toEqual({
      ok: true,
      value: { kind: 'take', take: { ...first, fit: { ...first.fit, noseM: 17.48 } } },
    });
    const pack = { format: PACK_FORMAT, version: 1, title: 'Old', takes: [v1] };
    const result = parseDocumentValue(pack);
    if (!result.ok) throw new Error(result.error);
    expect(documentTakes(result.value)[0]?.fit.noseM).toBe(17.48);
  });

  it('migrates version 2 as it is: version 3 only adds points of interest', () => {
    const v2 = { ...first, version: 2 };
    expect(parseDocumentValue(v2)).toEqual({ ok: true, value: { kind: 'take', take: first } });
    const result = parseDocumentValue({
      format: PACK_FORMAT,
      version: 2,
      title: 'Old',
      takes: [v2],
    });
    if (!result.ok) throw new Error(result.error);
    expect(documentTakes(result.value)[0]).toEqual(first);
  });

  it('migrates version 4 as it is, and reads the gear of version 5', () => {
    const v4 = { ...first, version: 4 };
    expect(parseDocumentValue(v4)).toEqual({ ok: true, value: { kind: 'take', take: first } });
    const points = { gearNose: [0, -2.9, 12.3], gearLeft: [-4.25, -3, -0.2] };
    const v5 = { ...first, version: 5, fit: { ...first.fit, points } };
    expect(parseDocumentValue(v5)).toEqual({
      ok: true,
      value: { kind: 'take', take: { ...v5, version: 6 } },
    });
  });

  it('reads the level cameras and world cameras of version 6', () => {
    const world = {
      kind: 'world',
      durationSec: 30,
      at: { latitude: 52.3, longitude: 4.77, altitude: -3 },
      rangeM: 400,
    };
    const v6 = {
      ...first,
      shots: [
        {
          kind: 'orbit',
          durationSec: 9,
          radius: 30,
          height: 4,
          fromDeg: 0,
          toDeg: 90,
          level: true,
        },
        world,
      ],
    };
    expect(parseDocumentValue(v6)).toEqual({ ok: true, value: { kind: 'take', take: v6 } });
    const refused = (shot: object) => parseDocumentValue({ ...first, shots: [shot] }).ok;
    expect(refused({ ...world, rangeM: 1500 })).toBe(false);
    expect(refused({ ...world, rangeM: 5 })).toBe(false);
    expect(refused({ ...world, at: { ...world.at, latitude: 91 } })).toBe(false);
    expect(refused({ ...world, level: true })).toBe(false);
  });

  it('says what is wrong in plain words', () => {
    expect(parseDocument('{nope')).toEqual({ ok: false, error: 'This file is not valid JSON.' });
    expect(parseDocument('{"hello":1}')).toEqual({
      ok: false,
      error: 'This is not a Shot Director take or pack.',
    });
    expect(parseDocument(JSON.stringify({ ...first, version: 9 }))).toEqual({
      ok: false,
      error: 'This file needs a newer Shot Director (format version 9).',
    });
    expect(parseDocument('x'.repeat(2_000_001))).toEqual({
      ok: false,
      error: 'This file is too large.',
    });
  });

  it('points at the invalid field', () => {
    const bad = {
      ...first,
      shots: [{ kind: 'orbit', durationSec: 0.1, radius: 1, height: 1, fromDeg: 0, toDeg: 1 }],
    };
    const result = parseDocumentValue(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('durationSec');
  });

  it('refuses unknown fields, so typos are caught', () => {
    const result = parseDocumentValue({ ...first, titel: 'oops' });
    expect(result.ok).toBe(false);
  });

  it('refuses ids that are not file-name safe', () => {
    expect(parseDocumentValue({ ...first, id: 'Not Safe' }).ok).toBe(false);
    expect(parseDocumentValue({ ...first, id: '-dash' }).ok).toBe(false);
  });

  it('writes stable, readable JSON', () => {
    const text = serializeDocument({ ...first, format: TAKE_FORMAT });
    expect(text.endsWith('\n')).toBe(true);
    expect(text).toContain('\n  "format": "shot-director/take"');
  });
});
