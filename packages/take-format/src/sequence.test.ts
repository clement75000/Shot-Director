import { describe, expect, it } from 'vitest';
import { createRun, type Frame } from './evaluator.ts';
import { length3, type Pose, type Vec3 } from './geometry.ts';
import { PRESET_BY_ID } from './presets.ts';
import { takeSchema, type Take } from './schema.ts';
import { blendShot, buildSequence, combinedWhen, refitShots } from './sequence.ts';
import type { ShapeSize } from './templates.ts';

const parked: Pose = {
  latitude: 48.7,
  longitude: 2.36,
  altitude: 100,
  altitudeAboveGround: 3,
  heading: 90,
  groundSpeedKt: 0,
};
const preset = (id: string): Take => {
  const take = PRESET_BY_ID.get(id);
  if (!take) throw new Error(id);
  return take;
};
/** A Cessna 172: it scales differently across (wingspan) and along (length), with its nose elsewhere. */
const C172: ShapeSize = {
  wingspanM: 11,
  lengthM: 8.25,
  noseM: 2.77,
  points: { engine1: [0, 0.1, 2.07] },
};

const position = (f: Frame | null): Vec3 => (f?.kind === 'camera' ? f.position : [0, 0, 0]);
const distance = (a: Vec3, b: Vec3): number => length3([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);

/** The take as copied onto `to`, as a take of its own made on `to`. */
const copied = (take: Take, to: ShapeSize): Take => ({
  ...take,
  holds: false,
  fit: { ...to, scaleBy: 'wingspan' },
  shots: refitShots(take, to, 6),
});

describe('refitShots', () => {
  it('plays a copied take as the original plays on that aircraft', () => {
    for (const id of ['gate-orbit', 'crane-reveal', 'engine', 'high-orbit', 'side-arc']) {
      const original = preset(id);
      const copy = copied(original, C172);
      expect(takeSchema.safeParse(copy).success).toBe(true);
      const a = createRun(original, { aircraft: C172, holdSec: 6 });
      const b = createRun(copy, { aircraft: C172 });
      expect(b.durationSec).toBeCloseTo(a.durationSec, 6);
      for (let t = 0; t < a.durationSec; t += 0.37) {
        const pa = position(a.frame(t, parked));
        const pb = position(b.frame(t, parked));
        // An orbit becomes an ellipse drawn through keys 10° apart: a few centimetres off.
        expect(distance(pa, pb), `${id} at ${t.toFixed(2)} s`).toBeLessThan(0.25);
      }
    }
  });

  it('keeps an orbit an orbit when the aircraft scales the same both ways', () => {
    const orbit = preset('gate-orbit');
    const same: ShapeSize = { wingspanM: 71.6, lengthM: 75.2, noseM: 35 };
    const [shot] = refitShots(orbit, same, 6);
    expect(shot?.kind).toBe('orbit');
    const [ellipse] = refitShots(orbit, C172, 6);
    expect(ellipse?.kind).toBe('path');
  });

  it('gives held shots the hold time', () => {
    const cuts = preset('fixed-cuts');
    expect(refitShots(cuts, C172, 4).every((s) => s.durationSec === 4)).toBe(true);
  });
});

describe('level and world shots', () => {
  const orbit = {
    kind: 'orbit',
    durationSec: 6,
    radius: 30,
    height: 4,
    fromDeg: 0,
    toDeg: 90,
  } as const;
  const world = {
    kind: 'world',
    durationSec: 6,
    at: { latitude: 48.7, longitude: 2.36, altitude: 90 },
    rangeM: 400,
    look: { kind: 'target', point: [0, 0, 10] },
  } satisfies Take['shots'][number];
  const made = (shots: Take['shots']): Take => ({ ...preset('gate-orbit'), shots });

  it('keeps an orbit level when it becomes a path', () => {
    const [level] = refitShots(made([{ ...orbit, level: true }]), C172, 6);
    expect(level).toMatchObject({ kind: 'path', level: true });
    const [rigid] = refitShots(made([orbit]), C172, 6);
    expect(rigid).not.toHaveProperty('level');
  });

  it('keeps a world camera in its place, aimed at the same part of the aircraft', () => {
    const [shot] = refitShots(made([world]), C172, 6);
    expect(shot).toMatchObject({ kind: 'world', at: world.at, rangeM: 400 });
    expect(shot?.kind === 'world' && shot.look).not.toEqual(world.look);
  });

  it('blends level only between level moves, and never to a world camera', () => {
    const level = { ...orbit, level: true } as const;
    expect(blendShot(level, level, 2)).toMatchObject({ level: true });
    expect(blendShot(level, orbit, 2)).not.toHaveProperty('level');
    expect(blendShot(orbit, level, 2)).not.toHaveProperty('level');
    expect(blendShot(orbit, world, 2)).toBeNull();
  });
});

describe('blendShot', () => {
  it('glides from the end of one move to the start of the next', () => {
    const [from] = preset('gate-orbit').shots;
    const [to] = preset('crane-reveal').shots;
    if (!from || !to) throw new Error('shots');
    const blend = blendShot(from, to, 3);
    expect(blend?.kind).toBe('path');
    if (blend?.kind !== 'path' || to.kind !== 'path') throw new Error('paths');
    expect(blend.keys[1]).toEqual(to.keys[0]);
    expect(blend.durationSec).toBe(3);
  });

  it('cuts to and from views and fixed cameras', () => {
    const [view] = preset('seats-and-windows').shots;
    const [orbit] = preset('gate-orbit').shots;
    if (!view || !orbit) throw new Error('shots');
    expect(blendShot(view, orbit, 3)).toBeNull();
    expect(blendShot(orbit, view, 3)).toBeNull();
    expect(blendShot(orbit, orbit, 0)).toBeNull();
  });
});

describe('combinedWhen', () => {
  it('meets every take’s conditions', () => {
    expect(combinedWhen([preset('gate-orbit'), preset('seats-and-windows')])).toEqual({
      when: preset('gate-orbit').when,
    });
    expect(
      combinedWhen([
        { ...preset('gate-orbit'), when: { minGroundSpeedKt: 5, aircraft: ['A20N', 'C172'] } },
        { ...preset('gate-orbit'), when: { maxGroundSpeedKt: 30, aircraft: ['c172'] } },
      ]),
    ).toEqual({ when: { minGroundSpeedKt: 5, maxGroundSpeedKt: 30, aircraft: ['C172'] } });
  });

  it('says why takes never play together', () => {
    expect(combinedWhen([preset('gate-orbit'), preset('high-orbit')])).toHaveProperty('error');
    expect(
      combinedWhen([
        { ...preset('gate-orbit'), when: { aircraft: ['A20N'] } },
        { ...preset('gate-orbit'), when: { aircraft: ['C172'] } },
      ]),
    ).toHaveProperty('error');
  });
});

describe('buildSequence', () => {
  const base = {
    id: 'seq',
    title: 'Arrival',
    aircraft: C172,
    model: 'C172',
    holdSec: 5,
    blendSec: 0,
  };

  it('makes one take of views and takes, fitted to the aircraft flown now', () => {
    const result = buildSequence({
      ...base,
      steps: [
        {
          kind: 'view',
          name: 'Left window',
          view: { type: 'fixed', index: 12, role: 'window-left' },
          durationSec: 4,
        },
        { kind: 'take', take: preset('gate-orbit') },
      ],
    });
    if (!result.ok) throw new Error(result.error);
    const take = result.take;
    expect(takeSchema.safeParse(take).success).toBe(true);
    expect(take.fit).toEqual({ ...C172, scaleBy: 'wingspan' });
    expect(take.when).toEqual(preset('gate-orbit').when);
    expect(take.shots.map((s) => s.kind)).toEqual(['view', 'path']);
    expect(take.shots[0]?.durationSec).toBe(4);
  });

  it('blends between camera moves when asked', () => {
    const result = buildSequence({
      ...base,
      blendSec: 2,
      steps: [
        { kind: 'take', take: preset('gate-orbit') },
        { kind: 'take', take: preset('crane-reveal') },
      ],
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.take.shots.map((s) => s.durationSec)).toContain(2);
    expect(result.take.shots).toHaveLength(
      preset('gate-orbit').shots.length + preset('crane-reveal').shots.length + 1,
    );
  });

  it('keeps a sequence with a view known only by its number to this aircraft', () => {
    const result = buildSequence({
      ...base,
      steps: [{ kind: 'view', name: 'Seat 2', view: { type: 'pilot', index: 2 }, durationSec: 4 }],
    });
    expect(result.ok && result.take.when.aircraft).toEqual(['C172']);
  });

  it('plays each step as the module plays the take, before the nose is known', () => {
    // The module fits with no shift until it knows the nose: so does the copy.
    const noNose = { wingspanM: C172.wingspanM, lengthM: C172.lengthM, points: C172.points };
    const original = preset('crane-reveal');
    const result = buildSequence({
      ...base,
      aircraft: noNose,
      steps: [{ kind: 'take', take: original }],
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.take.fit.noseM).toBeCloseTo(C172.lengthM * 0.465, 2);
    const a = createRun(original, { aircraft: noNose, holdSec: 5 });
    const b = createRun(result.take, { aircraft: noNose });
    for (let t = 0; t < a.durationSec; t += 0.5) {
      expect(distance(position(a.frame(t, parked)), position(b.frame(t, parked)))).toBeLessThan(
        0.05,
      );
    }
  });

  it('keeps the distances of takes that don’t scale', () => {
    const fixed: Take = {
      ...preset('gate-orbit'),
      fit: { ...preset('gate-orbit').fit, scaleBy: 'none' },
    };
    const result = buildSequence({ ...base, steps: [{ kind: 'take', take: fixed }] });
    expect(result.ok && result.take.fit.scaleBy).toBe('none');
    const mixed = buildSequence({
      ...base,
      steps: [
        { kind: 'take', take: fixed },
        { kind: 'take', take: preset('gate-orbit') },
      ],
    });
    expect(!mixed.ok && mixed.error).toMatch(/keeps its distances/);
  });

  it('refuses what can’t be one take', () => {
    expect(buildSequence({ ...base, steps: [] }).ok).toBe(false);
    const many = Array.from({ length: 10 }, () => ({
      kind: 'take' as const,
      take: preset('fixed-cuts'),
    }));
    const tooLong = buildSequence({ ...base, steps: many });
    expect(!tooLong.ok && tooLong.error).toMatch(/64 shots/);
    const apart = buildSequence({
      ...base,
      steps: [
        { kind: 'take', take: preset('gate-orbit') },
        { kind: 'take', take: preset('high-orbit') },
      ],
    });
    expect(apart.ok).toBe(false);
  });
});
