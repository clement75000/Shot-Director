import { describe, expect, it } from 'vitest';
import { parseDocument, serializeDocument } from './document.ts';
import { fitTo } from './evaluator.ts';
import { PRESETS, presetsFor } from './presets.ts';
import { takeGuards, traceTake } from './preview.ts';
import { takeSchema } from './schema.ts';
import { BUILT_IN_TAKES, SHAPED_PRESETS, builtInTakes } from './shaped-presets.ts';
import { decodeShareCode, encodeShareCode } from './share-code.ts';
import type { ShapeSize } from './templates.ts';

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

  it('build the light-aircraft takes on a Cessna as they were made', () => {
    const light = builtInTakes(CESSNA).filter((t) => ['ga-low-pass', 'ga-wingman'].includes(t.id));
    expect(light.map((t) => t.description)).toHaveLength(2);
    const wingman = light.find((t) => t.id === 'ga-wingman');
    expect(wingman?.shots[0]).toMatchObject({ kind: 'orbit', radius: 14, height: 1 });
  });
});

const DA62: ShapeSize = {
  wingspanM: 14.55,
  lengthM: 9.19,
  noseM: 3.6,
  points: {
    engine1: [-2.3, 0.2, 1.4],
    engine2: [2.3, 0.2, 1.4],
    gearNose: [0, -1.09, 1.71],
    gearLeft: [-1.49, -1.09, -0.34],
    gearRight: [1.49, -1.09, -0.34],
  },
};
/** The 747-8i, measured live, with its gear from its files. */
const B747_GEAR: ShapeSize = {
  wingspanM: 68.45,
  lengthM: 72.7,
  noseM: 30.3,
  points: {
    gearNose: [0, -4.75, 23.93],
    gearLeft: [-5.18, -5.15, -5.79],
    gearRight: [5.18, -5.15, -5.79],
  },
};
const SIZES: readonly (readonly [string, ShapeSize])[] = [
  ['a Cessna', CESSNA],
  ['a DA62', DA62],
  ['an A320', A320],
  ['a 747', B747],
  ['a 747 with its gear', B747_GEAR],
];

describe('built-in takes for the aircraft flown', () => {
  it.each(SIZES)('are built for %s: the same ids, valid, playing as built', (_, size) => {
    const takes = builtInTakes(size);
    expect(takes.map((t) => t.id)).toEqual(BUILT_IN_TAKES.map((t) => t.id));
    for (const take of takes) {
      expect(takeSchema.safeParse(take).success, take.id).toBe(true);
      expect(take.when.aircraft, take.id).toBeUndefined();
      // Built for this aircraft, so they play without a fit (no clamp between very different sizes).
      expect(fitTo(take.fit, size), take.id).toMatchObject({ x: 1, z: 1, shiftZ: 0 });
    }
  });

  it.each(SIZES)('never go through %s', (_, size) => {
    for (const take of builtInTakes(size)) {
      if (take.shots.some((s) => s.kind === 'view')) continue;
      const guards = takeGuards(traceTake(take, { aircraft: size, holdSec: 6 }), size);
      expect(
        guards.map((g) => g.kind),
        take.id,
      ).not.toContain('throughAircraft');
    }
  });

  it('are the drawings on the A320 they were drawn on', () => {
    expect(presetsFor(A320)).toEqual(PRESETS);
    const wing = PRESETS.find((t) => t.id === 'wing-view')?.shots[0];
    expect(wing).toMatchObject({
      keys: [
        [-3, 3.4, 2],
        [-3, 3.6, -1],
        [-3, 3.8, -4],
      ],
      look: { kind: 'target', point: [-17, 0, -6] },
    });
  });

  it('frame a small aircraft without the 4× fit limit', () => {
    const orbit = presetsFor(CESSNA).find((t) => t.id === 'gate-orbit')?.shots[0];
    // 38 m round an A320 (37.6 m long): about its size round an 11 m Cessna.
    expect(orbit).toMatchObject({ kind: 'orbit', radius: 11.12 });
    const huge = { wingspanM: 80, lengthM: 73, noseM: 30 };
    const chase = presetsFor(huge).find((t) => t.id === 'tail-chase')?.shots[0];
    const cessnaChase = presetsFor(CESSNA).find((t) => t.id === 'tail-chase')?.shots[0];
    // 7 times bigger, so 7 times further back from the middle: a fit stops at 4 times.
    const back = (s: typeof chase, size: typeof huge) =>
      s?.kind === 'path' ? size.noseM - size.lengthM / 2 - (s.keys[0]?.[2] ?? 0) : 0;
    expect(back(chase, huge) / back(cessnaChase, CESSNA)).toBeCloseTo(80 / 11, 1);
  });

  it('keep the wing view outside the fuselage and over the nacelle of a twin', () => {
    const wing = presetsFor(DA62).find((t) => t.id === 'wing-view')?.shots[0];
    if (wing?.kind !== 'path') throw new Error('no wing view');
    for (const [x, y] of wing.keys) {
      expect(x).toBeLessThanOrEqual(-(0.873 + 0.8) + 0.01);
      expect(y).toBeGreaterThanOrEqual(0.2 + 14.55 * 0.08 + 0.5 - 0.01);
    }
  });

  it('find the gear of each aircraft, and play as drawn without it', () => {
    const shot = (size: ShapeSize, id: string) => {
      const s = presetsFor(size).find((t) => t.id === id)?.shots[0];
      if (s?.kind !== 'path' || s.look?.kind !== 'target') throw new Error(`no ${id}`);
      return { near: s.near, look: s.look.point };
    };
    // Looking just above and behind the nose wheel, by as much as on the A320 for the size.
    const nose = shot(B747_GEAR, 'nose-gear');
    expect(nose.near).toBe('gearNose');
    expect(nose.look[1]).toBeCloseTo(-4.75 + 0.9 * (68.45 / 35.8), 1);
    expect(nose.look[2]).toBeCloseTo(23.93 - 1.3 * (72.7 / 37.6), 1);
    expect(shot(B747_GEAR, 'main-gear').near).toBe('gearLeft');
    expect(shot(A320, 'nose-gear')).toEqual({ near: undefined, look: [0, -2, 11] });
  });

  it('find the engine of each aircraft', () => {
    const engine = presetsFor(DA62).find((t) => t.id === 'engine')?.shots[0];
    expect(engine).toMatchObject({
      kind: 'path',
      near: 'engine1',
      look: { point: [-2.3, 0.2, 1.4] },
    });
  });
});
