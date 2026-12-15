import { describe, expect, it } from 'vitest';
import { adaptPreset, isAdaptive } from './adaptive.ts';
import { PRESET_BY_ID } from './presets.ts';
import { takeGuards, traceTake } from './preview.ts';
import { takeSchema, type Take } from './schema.ts';
import type { ShapeSize } from './templates.ts';

const preset = (id: string): Take => {
  const take = PRESET_BY_ID.get(id);
  if (!take) throw new Error(id);
  return take;
};

/** Sizes as measured (2026-12-14/15); engine positions approximate, where each type has them. */
const AIRCRAFT: Readonly<Record<string, ShapeSize>> = {
  B748: {
    wingspanM: 68.45,
    lengthM: 72.7,
    noseM: 30.3,
    points: { engine1: [-21.4, -2.3, 4], engine2: [-12, -2.6, 9.5] },
  },
  A310: {
    wingspanM: 43.9,
    lengthM: 46.1,
    noseM: 19.36,
    points: { engine1: [-7.6, -1.8, 5.5], engine2: [7.6, -1.8, 5.5] },
  },
  C25C: {
    wingspanM: 15.48,
    lengthM: 16,
    noseM: 6.7,
    points: { engine1: [-1.6, 0.6, -5], engine2: [1.6, 0.6, -5] },
  },
  TBM9: { wingspanM: 12.16, lengthM: 10.1, noseM: 4.3, points: { engine1: [0, 0.2, 3.63] } },
  C172: { wingspanM: 11, lengthM: 8.25, noseM: 2.77, points: { engine1: [0, 0.1, 2.07] } },
};

describe('adaptive presets', () => {
  const ids = ['walk-around', 'engine', 'wing-view'];

  it('play as drawn on the A320 family', () => {
    for (const id of ids) {
      expect(isAdaptive(preset(id))).toBe(true);
      expect(adaptPreset(preset(id), AIRCRAFT.A310!, 'A20N')).toBe(preset(id));
    }
    expect(isAdaptive(preset('gate-orbit'))).toBe(false);
    expect(adaptPreset(preset('gate-orbit'), AIRCRAFT.C172!, 'C172')).toBe(preset('gate-orbit'));
  });

  it('are made for any other aircraft, valid and unbound, keeping id, title and conditions', () => {
    for (const [model, size] of Object.entries(AIRCRAFT)) {
      for (const id of ids) {
        const made = adaptPreset(preset(id), size, model);
        expect(takeSchema.safeParse(made).success, `${id} on ${model}`).toBe(true);
        expect(made.id).toBe(id);
        expect(made.title).toBe(preset(id).title);
        expect(made.when.aircraft).toBeUndefined();
        expect(made.when.onGround).toBe(preset(id).when.onGround);
      }
    }
  });

  it('keep the camera out of the aircraft', () => {
    for (const [model, size] of Object.entries(AIRCRAFT)) {
      for (const id of ['walk-around', 'engine']) {
        const made = adaptPreset(preset(id), size, model);
        const trace = traceTake(made, { aircraft: size });
        const guards = takeGuards(trace, {
          wingspanM: size.wingspanM,
          lengthM: size.lengthM,
          noseM: size.noseM,
        });
        expect(
          guards.map((g) => g.kind),
          `${id} on ${model}`,
        ).not.toContain('throughAircraft');
      }
    }
  });

  it('play Wing view as the aircraft’s own left window', () => {
    const made = adaptPreset(preset('wing-view'), AIRCRAFT.A310!, 'A310');
    expect(made.shots).toEqual([
      { kind: 'view', durationSec: 14, view: { type: 'fixed', index: 14, role: 'window-left' } },
    ]);
  });
});
