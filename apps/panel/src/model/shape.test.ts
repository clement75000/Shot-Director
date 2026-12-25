import {
  DEFAULT_MAX_DISTANCE_M,
  DEFAULT_SHAPE_SIZE,
  PRESET_BY_ID,
  TEMPLATE_BY_ID,
  initialValues,
  shapeTake,
  type ShapeValues,
  type Take,
} from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { FAKE_AIRCRAFT } from '../fake-bridge.ts';
import type { Status } from '../protocol.ts';
import { TYPICAL_TAXI_KT, previewSpeedKt, previewTake, sizeFromStatus } from './shape.ts';

const status = (aircraft: Status['aircraft']): Status => ({
  v: 1,
  module: '0.0.0',
  sim: { connected: true },
  aircraft,
  playing: null,
  last: null,
});

const preset = (id: string): Take => {
  const take = PRESET_BY_ID.get(id);
  if (!take) throw new Error(`no preset ${id}`);
  return take;
};

describe('sizeFromStatus', () => {
  it('shapes on the aircraft flown now, or an A320 before it is known', () => {
    expect(sizeFromStatus(null)).toBe(DEFAULT_SHAPE_SIZE);
    expect(sizeFromStatus(status(FAKE_AIRCRAFT.cessna))).toEqual({
      wingspanM: 11,
      lengthM: 8.25,
      noseM: 2.77,
      points: { engine1: [0, 0.1, 2.07] },
    });
    expect(sizeFromStatus(status(FAKE_AIRCRAFT.parked)).wingspanM).toBe(35.8);
    expect(sizeFromStatus(status(FAKE_AIRCRAFT.a32nx)).points).toEqual({
      engine1: [-5.75, -1.5, 3],
      engine2: [5.75, -1.5, 3],
      gearNose: [0, -2.83, 8.26],
      gearLeft: [-4.27, -2.92, -3.96],
      gearRight: [4.27, -2.92, -3.96],
    });
  });
});

describe('previewSpeedKt', () => {
  it('uses the aircraft’s speed when the take plays at it', () => {
    expect(previewSpeedKt(preset('taxi-roadside'), 14)).toBe(14);
    expect(previewSpeedKt(preset('gate-orbit'), 0)).toBe(0);
  });

  it('imagines the aircraft rolling when the take needs it', () => {
    expect(previewSpeedKt(preset('taxi-roadside'), 0)).toBe(TYPICAL_TAXI_KT);
    expect(previewSpeedKt(preset('takeoff-chase'), 0)).toBe(30);
    expect(previewSpeedKt(preset('gate-orbit'), 40)).toBe(2);
  });
});

describe('previewTake', () => {
  it('draws the take and warns about its guards', () => {
    const roadside = TEMPLATE_BY_ID.get('roadside');
    if (!roadside) throw new Error('no roadside');
    const size = DEFAULT_SHAPE_SIZE;
    const take = shapeTake(roadside, initialValues(roadside, size), size, { id: 'r', title: 'R' });
    const parked = previewTake(take, size, status(FAKE_AIRCRAFT.parked), DEFAULT_MAX_DISTANCE_M);
    expect(parked.trace.shots).toHaveLength(1);
    // The aircraft rolls past the camera and out of its range: that is the shot, not a warning.
    expect(parked.guards).toEqual([]);
    const far = shapeTake(roadside, { side: 'left', sliders: { distance: 50, ahead: 50 } }, size, {
      id: 'f',
      title: 'F',
    });
    const farGuards = previewTake(far, size, status(FAKE_AIRCRAFT.parked), DEFAULT_MAX_DISTANCE_M);
    expect(farGuards.guards.map((g) => g.kind)).toEqual(['beyondRing']);
  });

  it('keeps a low camera above the ground only while the aircraft is on it', () => {
    const orbit = TEMPLATE_BY_ID.get('orbit');
    if (!orbit) throw new Error('no orbit');
    const size = DEFAULT_SHAPE_SIZE;
    const values: ShapeValues = { side: 'left', sliders: { height: -20 } };
    const take = shapeTake(orbit, values, size, { id: 'o', title: 'O' });
    const lowest = (s: Status) =>
      Math.min(
        ...previewTake(take, size, s, DEFAULT_MAX_DISTANCE_M).trace.shots.flatMap((t) =>
          t.points.map((p) => p[1]),
        ),
      );
    expect(lowest(status(FAKE_AIRCRAFT.flying))).toBeCloseTo(-20, 5);
    // 3.58 m from the reference point down to the ground, and the camera stays 1.5 m above it.
    expect(lowest(status(FAKE_AIRCRAFT.parked))).toBeCloseTo(-2.08, 2);
  });
});
