import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { PRESETS } from './presets.ts';
import { FORMAT_VERSION, PACK_FORMAT, type Pack } from './schema.ts';
import {
  SHARE_CODE_PREFIX,
  decodeShareCode,
  encodeShareCode,
  fromBase64Url,
  toBase64Url,
} from './share-code.ts';

const first = PRESETS[0]!;

describe('base64url', () => {
  it('round-trips every length', () => {
    for (let n = 0; n < 20; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    }
  });

  it('matches the standard encoding without padding', () => {
    const bytes = strToU8('Shot Director ✈');
    const standard = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(toBase64Url(bytes)).toBe(standard);
  });

  it('rejects impossible text', () => {
    expect(fromBase64Url('a')).toBeNull();
    expect(fromBase64Url('ab!d')).toBeNull();
  });
});

describe('share codes', () => {
  it('round-trips a take and a pack', () => {
    const code = encodeShareCode(first);
    expect(code.startsWith(SHARE_CODE_PREFIX)).toBe(true);
    expect(decodeShareCode(code)).toEqual({ ok: true, value: { kind: 'take', take: first } });
    const pack: Pack = {
      format: PACK_FORMAT,
      version: FORMAT_VERSION,
      title: 'Presets',
      takes: [...PRESETS],
    };
    expect(decodeShareCode(encodeShareCode(pack))).toEqual({
      ok: true,
      value: { kind: 'pack', pack },
    });
  });

  it('is short enough to paste in a chat message', () => {
    for (const take of PRESETS) expect(encodeShareCode(take).length).toBeLessThan(1500);
  });

  it('ignores line breaks and spaces added while pasting', () => {
    const code = encodeShareCode(first);
    const wrapped = `  ${code.slice(0, 20)}\n${code.slice(20, 40)} \r\n${code.slice(40)}  `;
    expect(decodeShareCode(wrapped).ok).toBe(true);
  });

  it('says what is wrong', () => {
    expect(decodeShareCode('hello')).toEqual({ ok: false, error: 'A share code starts with SD1.' });
    expect(decodeShareCode('SD1.!!!!')).toEqual({
      ok: false,
      error: 'This share code is damaged (unexpected characters).',
    });
    expect(decodeShareCode(encodeShareCode(first).slice(0, 40))).toEqual({
      ok: false,
      error: 'This share code is damaged or incomplete.',
    });
    expect(decodeShareCode(SHARE_CODE_PREFIX + 'A'.repeat(200_001))).toEqual({
      ok: false,
      error: 'This share code is too long.',
    });
    const notJson = SHARE_CODE_PREFIX + toBase64Url(deflateSync(strToU8('not json')));
    expect(decodeShareCode(notJson)).toEqual({
      ok: false,
      error: 'This share code is damaged or incomplete.',
    });
    const notTake = SHARE_CODE_PREFIX + toBase64Url(deflateSync(strToU8('{"a":1}')));
    expect(decodeShareCode(notTake)).toEqual({
      ok: false,
      error: 'This is not a Shot Director take or pack.',
    });
  });

  it('refuses a code that inflates to a huge document', () => {
    const bomb = SHARE_CODE_PREFIX + toBase64Url(deflateSync(new Uint8Array(3_000_000)));
    expect(decodeShareCode(bomb).ok).toBe(false);
  });
});
