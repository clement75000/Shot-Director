import { describe, expect, it } from 'vitest';
import { parseDocument, serializeDocument } from './document.ts';
import { fitTo } from './evaluator.ts';
import { PRESETS } from './presets.ts';
import { takeGuards, traceTake } from './preview.ts';
import { takeSchema } from './schema.ts';
import { BUILT_IN_TAKES, SHAPED_PRESETS } from './shaped-presets.ts';
import { decodeShareCode, encodeShareCode } from './share-code.ts';

const CESSNA = { wingspanM: 11, lengthM: 8.3, noseM: 2.8 };
const A320 = { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5 };
const B747 = { wingspanM: 68.4, lengthM: 70.6, noseM: 29.7 };

describe('shaped presets', () => {
  it('are valid takes that round-trip through a file and a share code', () => {
    for (const take of SHAPED_PRESETS) {
      expect(takeSchema.safeParse(take).success, take.id).toBe(true);
      expect(parseDocument(serializeDocument(take))).toEqual({
        ok: true,
        value: { kind: 'take', take },
      });
      expect(decodeShareCode(encodeShareCode(take))).toEqual({
        ok: true,
        value: { kind: 'take', take },
      });
    }
  });

  it('come after the presets, every take with its own id', () => {
    expect(BUILT_IN_TAKES).toEqual([...PRESETS, ...SHAPED_PRESETS]);
    const ids = BUILT_IN_TAKES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('are CC0 and credited', () => {
    for (const t of SHAPED_PRESETS) {
      expect(t.license).toBe('CC0-1.0');
      expect(t.author).toBe('Shot Director');
    }
  });

  it.each([
    ['a Cessna', CESSNA],
    ['an A320', A320],
  ])('stay inside the LOD ring and clear of the fuselage on %s', (_, aircraft) => {
    for (const take of SHAPED_PRESETS) {
      const trace = traceTake(take, { aircraft, holdSec: 6 });
      expect(takeGuards(trace, aircraft), take.id).toEqual([]);
    }
  });

  // Moves scale with the aircraft, so on a 747 they go past the default ring like the presets do
  // (the player sets a wider ring for it in Shape); they must still miss the fuselage.
  it('stay clear of the fuselage on a 747', () => {
    for (const take of SHAPED_PRESETS) {
      const guards = takeGuards(traceTake(take, { aircraft: B747, holdSec: 6 }), B747);
      expect(
        guards.map((g) => g.kind),
        take.id,
      ).not.toContain('throughAircraft');
    }
  });

  it('play the light-aircraft takes as made on a Cessna', () => {
    // Strip side is made on the A320: its path behind the tail would land inside a 747 otherwise.
    const light = SHAPED_PRESETS.filter((t) => t.id.startsWith('ga-') && t.id !== 'ga-strip-side');
    expect(light).toHaveLength(3);
    for (const take of light) {
      expect(fitTo(take.fit, CESSNA).x, take.id).toBeCloseTo(1, 1);
    }
  });
});
