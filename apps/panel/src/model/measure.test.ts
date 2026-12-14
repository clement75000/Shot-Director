import { createRun, takeSchema } from '@shot-director/take-format';
import { describe, expect, it } from 'vitest';
import { FAKE_AIRCRAFT } from '../fake-bridge.ts';
import {
  MEASURE_ID,
  alongLabel,
  measureTake,
  measuredFit,
  movedIn,
  movedUp,
  startMeasurement,
} from './measure.ts';

const a32nx = { ...FAKE_AIRCRAFT.a32nx, lengthM: 37.6, noseM: 15.8 };

describe('startMeasurement', () => {
  it('starts just outside the nose and the tail the module knows', () => {
    expect(startMeasurement(a32nx)).toEqual({
      nose: { alongM: 16.8, upM: 1 },
      tail: { alongM: -22.8, upM: 2.3 },
    });
  });

  it('waits for the nose, and guesses the height until the eyepoint is read', () => {
    expect(startMeasurement(null)).toBeNull();
    expect(startMeasurement(FAKE_AIRCRAFT.parked)).toBeNull();
    expect(startMeasurement({ ...a32nx, eyeHeightM: undefined })?.nose.upM).toBe(0.7);
  });
});

describe('moving the camera', () => {
  const spot = { alongM: 16.8, upM: 1 };

  it('goes in by going back at the nose and forward at the tail, in tenths', () => {
    expect(movedIn(spot, 'nose', 1)).toEqual({ alongM: 15.8, upM: 1 });
    expect(movedIn(spot, 'nose', -0.1)).toEqual({ alongM: 16.9, upM: 1 });
    expect(movedIn({ alongM: -22.8, upM: 1 }, 'tail', 0.1)).toEqual({ alongM: -22.7, upM: 1 });
    // No floating-point dust after many small steps.
    let s = spot;
    for (let i = 0; i < 7; i += 1) s = movedIn(s, 'nose', 0.1);
    expect(s.alongM).toBe(16.1);
  });

  it('goes up and down', () => {
    expect(movedUp(spot, 0.2)).toEqual({ alongM: 16.8, upM: 1.2 });
    expect(movedUp(spot, -1.2).upM).toBe(-0.2);
  });

  it('stays within what the format can hold', () => {
    expect(movedIn({ alongM: 119.5, upM: 0 }, 'nose', -5).alongM).toBe(120);
    expect(movedIn({ alongM: -239, upM: 0 }, 'tail', -5).alongM).toBe(-240);
  });
});

describe('measuredFit', () => {
  it('is the nose, and the length from nose to tail', () => {
    expect(
      measuredFit({ nose: { alongM: 13.6, upM: 1 }, tail: { alongM: -23.4, upM: 1.3 } }),
    ).toEqual({ lengthM: 37, noseM: 13.6 });
  });

  it('refuses what the format cannot hold', () => {
    const tail = { alongM: -1, upM: 0 };
    expect(measuredFit({ nose: { alongM: -0.5, upM: 0 }, tail })).toBeNull(); // tail ahead
    expect(measuredFit({ nose: { alongM: -0.2, upM: 0 }, tail })).toBeNull(); // 0.8 m long
    expect(measuredFit({ nose: { alongM: 121, upM: 0 }, tail: { alongM: 50, upM: 0 } })).toBeNull();
    expect(measuredFit({ nose: { alongM: 60, upM: 0 }, tail: { alongM: -61, upM: 0 } })).toBeNull();
  });
});

describe('measureTake', () => {
  it('is a valid take that holds the camera on the axis, looking at the nose or the tail', () => {
    const nose = measureTake('nose', { alongM: 16.8, upM: 1 });
    expect(takeSchema.safeParse(nose).success).toBe(true);
    expect(nose.id).toBe(MEASURE_ID);
    expect(nose.when).toEqual({ onGround: true });
    const run = createRun(nose, { aircraft: { wingspanM: 11, lengthM: 8, noseM: 2 } });
    // Plays as written on any aircraft: the camera stays where the player put it.
    expect(run.scale).toBe(1);
    const pose = {
      latitude: 0,
      longitude: 0,
      altitude: 100,
      altitudeAboveGround: 3,
      heading: 0,
      groundSpeedKt: 0,
    };
    const frame = run.frame(5, pose);
    if (frame?.kind !== 'camera') throw new Error('no camera');
    expect(frame.position[0]).toBeCloseTo(0);
    expect(frame.position[1]).toBeCloseTo(1);
    expect(frame.position[2]).toBeCloseTo(16.8);
    expect(Math.abs(frame.heading)).toBeCloseTo(180); // looking back at the nose
    expect(frame.pitch).toBeCloseTo(0);

    const tail = measureTake('tail', { alongM: -22.8, upM: 1.3 });
    const tailFrame = createRun(tail, {}).frame(5, pose);
    if (tailFrame?.kind !== 'camera') throw new Error('no camera');
    expect(tailFrame.heading).toBeCloseTo(0); // looking forward at the tail
  });
});

describe('alongLabel', () => {
  it('says ahead or behind the reference point', () => {
    expect(alongLabel(13.6)).toBe('13.6 m ahead');
    expect(alongLabel(-23.4)).toBe('23.4 m behind');
  });
});
