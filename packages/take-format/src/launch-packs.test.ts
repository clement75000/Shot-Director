import { describe, expect, it } from 'vitest';
import { parseDocument, serializeDocument } from './document.ts';
import { fitTo } from './evaluator.ts';
import { LAUNCH_PACKS } from './launch-packs.ts';
import { PRESETS } from './presets.ts';
import { takeGuards, traceTake } from './preview.ts';
import { packSchema } from './schema.ts';
import { decodeShareCode, encodeShareCode } from './share-code.ts';

const CESSNA = { wingspanM: 11, lengthM: 8.3, noseM: 2.8 };
const A320 = { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5 };
const B747 = { wingspanM: 68.4, lengthM: 70.6, noseM: 29.7 };

const takes = LAUNCH_PACKS.flatMap((p) => p.takes);

describe('launch packs', () => {
  it('are valid packs that round-trip through a file and a share code', () => {
    for (const pack of LAUNCH_PACKS) {
      expect(packSchema.safeParse(pack).success, pack.title).toBe(true);
      expect(parseDocument(serializeDocument(pack))).toEqual({
        ok: true,
        value: { kind: 'pack', pack },
      });
      const code = encodeShareCode(pack);
      expect(decodeShareCode(code)).toEqual({ ok: true, value: { kind: 'pack', pack } });
    }
  });

  it('give every take its own id, apart from the presets', () => {
    const ids = [...PRESETS, ...takes].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('are CC0 and credited', () => {
    for (const t of [...LAUNCH_PACKS, ...takes]) {
      expect(t.license).toBe('CC0-1.0');
      expect(t.author).toBe('Shot Director');
    }
  });

  it.each([
    ['a Cessna', CESSNA],
    ['an A320', A320],
  ])('stay inside the LOD ring and clear of the fuselage on %s', (_, aircraft) => {
    for (const take of takes) {
      const trace = traceTake(take, { aircraft, holdSec: 6 });
      expect(takeGuards(trace, aircraft), take.id).toEqual([]);
    }
  });

  // Moves scale with the aircraft, so on a 747 they go past the default ring like the presets do
  // (the player sets a wider ring for it in Shape); they must still miss the fuselage.
  it('stay clear of the fuselage on a 747', () => {
    for (const take of takes) {
      const guards = takeGuards(traceTake(take, { aircraft: B747, holdSec: 6 }), B747);
      expect(
        guards.map((g) => g.kind),
        take.id,
      ).not.toContain('throughAircraft');
    }
  });

  it('keep the light-aircraft pack close on a Cessna', () => {
    const grass = LAUNCH_PACKS[1];
    expect(grass?.title).toBe('Grass strip');
    for (const take of grass?.takes ?? []) {
      expect(fitTo(take.fit, CESSNA).x, take.id).toBeCloseTo(1, 1);
    }
  });
});
