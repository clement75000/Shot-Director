import {
  BUILT_IN_TAKES,
  FORMAT_VERSION,
  TAKE_FORMAT,
  aircraftOutline,
  builtInTakes,
  fitTo,
  insideOutline,
  length3,
  takeSchema,
  traceTake,
  type AircraftSize,
  type Shot,
  type Take,
  type Vec3,
} from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { memoryStore } from '../storage.ts';
import {
  FULL_DISTANCE_KEY,
  closerTake,
  fullDistanceKey,
  loadFullDistance,
  loadKeepDetailed,
  saveFullDistance,
  saveKeepDetailed,
  toggled,
} from './detail.ts';
import { autoRing } from './rings.ts';

const A320 = { wingspanM: 35.8, lengthM: 40.4, noseM: 15.6 };
const C172 = { wingspanM: 11, lengthM: 8.3, noseM: 2.4 };

/** A take made on a single. */
const made = (...shots: Shot[]): Take => ({
  format: TAKE_FORMAT,
  version: FORMAT_VERSION,
  id: 't',
  title: 'T',
  when: {},
  fit: { ...C172, scaleBy: 'wingspan' },
  shots,
});
const path = (...keys: Vec3[]): Shot => ({
  kind: 'path',
  durationSec: 15,
  keys: keys.map(([x, y, z]) => [x, y, z]),
  look: { kind: 'direction', pitch: -5, heading: -7 },
});
/** The cinematic pack's Lead in: 249 m to 102 m on an A320. */
const LEAD_IN = made(path([16, 9, -62], [11, 6.5, -42], [7, 4.6, -26]));

const points = (take: Take, aircraft: AircraftSize): readonly Vec3[] =>
  traceTake(take, { aircraft }).shots.flatMap((s) => s.points);
const closer = (take: Take, aircraft: AircraftSize, ringM: number): Take => {
  const out = closerTake(take, aircraft, ringM);
  if (!out) throw new Error('expected a closer take');
  return out;
};

describe('closerTake', () => {
  it('keeps the push-in of Lead in, inside the ring and at the same angles', () => {
    const before = points(LEAD_IN, A320);
    const out = closer(LEAD_IN, A320, 70);
    expect(takeSchema.safeParse(out).success).toBe(true);
    const after = points(out, A320);
    const distances = after.map(length3);
    expect(distances[0]).toBeCloseTo(70, 1);
    expect(distances.at(-1)).toBeCloseTo(42, 1);
    for (let i = 1; i < distances.length; i++)
      expect(distances[i]).toBeLessThanOrEqual((distances[i - 1] ?? 0) + 1e-3);
    for (const i of [0, before.length - 1]) {
      const b: Vec3 = before[i] ?? [0, 0, 1];
      const a: Vec3 = after[i] ?? [0, 0, 1];
      for (const axis of [0, 1, 2] as const)
        expect(a[axis] / length3(a)).toBeCloseTo(b[axis] / length3(b), 3);
    }
  });

  it('leaves a take inside the ring alone, and points near the aircraft where they are', () => {
    expect(closerTake(made(path([5, 1, 10], [5, 1, -10])), C172, 55)).toBeNull();
    const out = closer(made(path([5, 1, 10], [5, 1, -100])), C172, 55);
    expect(out.shots[0]).toMatchObject({ keys: [[5, 1, 10], expect.anything()] });
  });

  it('does not make more of a small move', () => {
    const still = made(path([80, 0, 0], [76, 0, 0]));
    const distances = points(closer(still, C172, 55), C172).map(length3);
    expect(Math.max(...distances)).toBeCloseTo(55, 1);
    expect(Math.min(...distances)).toBeCloseTo(51, 1);
  });

  it('shrinks an orbit, and leaves fixed cameras, walk-arounds and views alone', () => {
    const orbit: Shot = {
      kind: 'orbit',
      durationSec: 9,
      radius: 160,
      height: 20,
      fromDeg: 0,
      toDeg: 90,
    };
    const rest: Shot[] = [
      {
        kind: 'fixed',
        durationSec: 9,
        anchor: { ahead: 200, side: 40, up: 2, aboveGround: true },
      },
      {
        kind: 'path',
        durationSec: 9,
        fromGround: true,
        keys: [
          [90, 1.7, 0],
          [80, 1.7, 0],
        ],
      },
      { kind: 'view', durationSec: 9, view: { type: 'pilot', index: 1 } },
    ];
    expect(closerTake(made(...rest), A320, 70)).toBeNull();
    const out = closer(made(orbit, ...rest), A320, 70);
    expect(out.shots.slice(1)).toEqual(rest);
    const far = points(made(...out.shots.slice(0, 1)), A320).map(length3);
    expect(Math.max(...far)).toBeLessThanOrEqual(70.01);
  });

  it('never brings a camera into the aircraft, even with a ring smaller than it', () => {
    const o = aircraftOutline(LEAD_IN.fit, fitTo(LEAD_IN.fit, A320), A320);
    const behind = made(path([0, 0, -100], [0, 0, -30]), path([60, 0, 0], [30, 0, 0]));
    for (const p of points(closer(behind, A320, 20), A320)) expect(insideOutline(p, o)).toBe(false);
  });

  it('does nothing until the aircraft is known', () => {
    expect(closerTake(LEAD_IN, null, 55)).toBeNull();
    expect(closerTake(LEAD_IN, { wingspanM: 0 }, 55)).toBeNull();
  });

  it('changes no built-in take on the automatic ring', () => {
    expect(BUILT_IN_TAKES.length).toBeGreaterThan(0);
    for (const aircraft of [A320, C172])
      for (const take of builtInTakes({ ...aircraft, points: {} }))
        expect([take.id, closerTake(take, aircraft, autoRing(aircraft.wingspanM))]).toEqual([
          take.id,
          null,
        ]);
  });
});

describe('takes at their full distance', () => {
  it('are kept per aircraft, and a bad list is empty', () => {
    const store = memoryStore();
    expect(loadFullDistance(store).size).toBe(0);
    const key = fullDistanceKey('model:A20N', 'imported:epic-wide-orbit');
    const on = toggled(new Set(), key);
    saveFullDistance(store, on);
    expect(loadFullDistance(store)).toEqual(new Set([key]));
    expect(
      loadFullDistance(store).has(fullDistanceKey('model:C172', 'imported:epic-wide-orbit')),
    ).toBe(false);
    expect(toggled(on, key).size).toBe(0);
    for (const bad of ['not json', '{"v":1}']) {
      store.set(FULL_DISTANCE_KEY, bad);
      expect(loadFullDistance(store).size).toBe(0);
    }
  });
});

describe('the switch', () => {
  it('is on until turned off, and kept', () => {
    const store = memoryStore();
    expect(loadKeepDetailed(store)).toBe(true);
    saveKeepDetailed(store, false);
    expect(loadKeepDetailed(store)).toBe(false);
    saveKeepDetailed(store, true);
    expect(loadKeepDetailed(store)).toBe(true);
  });
});
