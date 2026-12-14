import { describe, expect, it } from 'vitest';
import { documentTakes, parseDocument, parseDocumentValue, serializeDocument } from './document.ts';
import { fitFile, fitProfileKey, fitProfileName } from './fit-profiles.ts';
import { FIT_FORMAT, FIT_FORMAT_VERSION, type FitProfile } from './schema.ts';
import { decodeShareCode, encodeShareCode } from './share-code.ts';

/** The FlyByWire A32NX as measured in MSFS 2020, 2026-12-14. */
const a32nx: FitProfile = {
  model: 'A20N',
  title: 'FlyByWire A320neo',
  eyepoint: [0, 1.33, 15.83],
  lengthM: 38,
  noseM: 13.6,
};

describe('fit profiles files', () => {
  it('round-trip through a file and a share code', () => {
    const file = fitFile([a32nx]);
    expect(file).toEqual({
      format: FIT_FORMAT,
      version: FIT_FORMAT_VERSION,
      title: 'A20N measurement',
      aircraft: [a32nx],
    });
    const expected = { ok: true, value: { kind: 'fit', fit: file } };
    expect(parseDocument(serializeDocument(file))).toEqual(expected);
    expect(decodeShareCode(encodeShareCode(file))).toEqual(expected);
    expect(documentTakes({ kind: 'fit', fit: file })).toEqual([]);
  });

  it('name several aircraft by their number', () => {
    expect(fitFile([a32nx, { ...a32nx, model: 'C172' }]).title).toBe('2 aircraft measurements');
  });

  it('need the aircraft type or its title', () => {
    const bare = { eyepoint: a32nx.eyepoint, lengthM: a32nx.lengthM, noseM: a32nx.noseM };
    const result = parseDocumentValue({ ...fitFile([a32nx]), aircraft: [bare] });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Give the aircraft type (model) or its title.');
    expect(
      parseDocumentValue({ ...fitFile([a32nx]), aircraft: [{ ...bare, title: 'Cessna 172' }] }).ok,
    ).toBe(true);
  });

  it('keep measurements within the take format’s bounds', () => {
    for (const bad of [{ lengthM: 0.5 }, { lengthM: 121 }, { noseM: -121 }, { extra: 1 }]) {
      expect(parseDocumentValue({ ...fitFile([a32nx]), aircraft: [{ ...a32nx, ...bad }] }).ok).toBe(
        false,
      );
    }
  });

  it('have versions of their own', () => {
    expect(parseDocumentValue({ ...fitFile([a32nx]), version: 2 })).toEqual({
      ok: false,
      error: 'This file needs a newer Shot Director (format version 2).',
    });
  });
});

describe('fitProfileKey', () => {
  it('keys by type, as the module does, or by title without one', () => {
    expect(fitProfileKey({ model: ' a20n ', title: 'FlyByWire A320neo' })).toBe('model:A20N');
    expect(fitProfileKey({ model: 'TT:ATCCOM.AC_MODEL_C172.0.text' })).toBe('model:C172');
    expect(fitProfileKey({ title: ' My glider ' })).toBe('title:My glider');
    expect(fitProfileName({ title: 'Plane: one' })).toBe('Plane: one');
  });
});
