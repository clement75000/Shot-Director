import { describe, expect, it } from 'vitest';
import { entries, flatMap, fromEntries, includes, padStart, values } from './polyfills.ts';

// Node has every native, so each polyfill is checked against it.
describe('polyfills for Coherent GT', () => {
  const o = { a: 1, b: 'two', c: null };

  it('Object.entries / values / fromEntries', () => {
    expect(entries(o)).toEqual(Object.entries(o));
    expect(values(o)).toEqual(Object.values(o));
    expect(
      fromEntries([
        ['x', 1],
        ['y', 2],
      ]),
    ).toEqual({ x: 1, y: 2 });
    expect(fromEntries(new Map([['k', true]]))).toEqual({ k: true });
  });

  it('Array.prototype.includes uses SameValueZero', () => {
    const a: (number | string)[] = [1, NaN, -0, 'x'];
    const cases: [number | string, number][] = [
      [1, 0],
      [NaN, 0],
      [0, 0],
      ['x', -1],
      [1, 1],
      [2, 0],
      [1, -10],
    ];
    for (const [search, from] of cases) {
      expect(includes.call(a, search, from)).toBe(a.includes(search, from));
    }
  });

  it('Array.prototype.flatMap flattens one level and skips holes', () => {
    const fn = (v: unknown): unknown => (typeof v === 'number' ? [v, [v * 10]] : v);
    const a: unknown[] = [1, 'a', 2];
    expect(flatMap.call(a, fn)).toEqual(a.flatMap(fn));
    // eslint-disable-next-line no-sparse-arrays
    const sparse: unknown[] = [1, , 3];
    expect(flatMap.call(sparse, (v) => v)).toEqual(sparse.flatMap((v) => v));
  });

  it('String.prototype.padStart', () => {
    const cases: [string, number, string][] = [
      ['7', 2, '0'],
      ['42', 2, '0'],
      ['abc', 10, '123'],
      ['x', 4, ''],
      ['x', 3, ' '],
    ];
    for (const [s, n, pad] of cases) {
      expect(padStart.call(s, n, pad)).toBe(s.padStart(n, pad));
    }
  });
});
