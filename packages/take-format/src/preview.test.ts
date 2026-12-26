import { describe, expect, it } from 'vitest';
import { length3 } from './geometry.ts';
import { PRESET_BY_ID } from './presets.ts';
import { guardMessage, takeGuards, traceTake, type TakeTrace } from './preview.ts';
import { BUILT_IN_TAKES } from './shaped-presets.ts';
import type { Take } from './schema.ts';
import { DEFAULT_SHAPE_SIZE, TEMPLATE_BY_ID, initialValues, shapeTake } from './templates.ts';

const preset = (id: string): Take => {
  const take = PRESET_BY_ID.get(id);
  if (!take) throw new Error(`no preset ${id}`);
  return take;
};

const A320 = DEFAULT_SHAPE_SIZE;

const orbit = (radius: number, height = 5): Take => ({
  ...preset('gate-orbit'),
  shots: [{ kind: 'orbit', durationSec: 10, radius, height, fromDeg: 0, toDeg: 180 }],
});

describe('traceTake', () => {
  it('follows an orbit around the aircraft', () => {
    const trace = traceTake(orbit(30), { aircraft: A320 });
    const [shot] = trace.shots;
    expect(trace.endsAtSec).toBeNull();
    expect(shot?.points.length).toBeGreaterThan(50);
    for (const [x, y, z] of shot?.points ?? []) {
      expect(Math.hypot(x, z)).toBeCloseTo(30, 5);
      expect(y).toBeCloseTo(5, 5);
    }
    expect(shot?.target).toEqual([0, 0, 0]);
  });

  it('lets the aircraft roll past a fixed camera, then ends out of its range', () => {
    const trace = traceTake(preset('taxi-roadside'), { aircraft: A320, groundSpeedKt: 20 });
    const points = trace.shots[0]?.points ?? [];
    expect(points[0]?.[2]).toBeCloseTo(40, 0);
    expect(points.at(-1)?.[2]).toBeLessThan(0);
    expect(trace.endsAtSec).not.toBeNull();
  });

  it('keeps a fixed camera still in front of a parked aircraft', () => {
    const trace = traceTake(preset('taxi-roadside'), { aircraft: A320, groundSpeedKt: 0 });
    const points = trace.shots[0]?.points ?? [];
    expect(points[0]).toEqual(points.at(-1));
    expect(trace.endsAtSec).toBeNull();
  });

  it('draws nothing for the aircraft’s own views', () => {
    const trace = traceTake(preset('exterior-cams'), { aircraft: A320, holdSec: 2 });
    expect(trace.shots).toEqual([]);
    expect(trace.durationSec).toBe(12);
  });

  it('leaves world cameras out, and goes on with the shots after them', () => {
    const world = {
      kind: 'world',
      durationSec: 5,
      at: { latitude: 52.3, longitude: 4.77, altitude: 0 },
      rangeM: 400,
    } as const;
    const trace = traceTake({ ...orbit(30), shots: [world, ...orbit(30).shots] });
    expect(trace.shots.map((s) => s.shot)).toEqual([1]);
    expect(trace.endsAtSec).toBeNull();
  });

  it('has no target for a fixed look direction', () => {
    const take: Take = {
      ...orbit(20),
      shots: [
        {
          kind: 'orbit',
          durationSec: 4,
          radius: 20,
          height: 2,
          fromDeg: 0,
          toDeg: 10,
          look: { kind: 'direction', pitch: 0, heading: 0 },
        },
      ],
    };
    expect(traceTake(take).shots[0]?.target).toBeNull();
  });

  it('keeps long takes to a few hundred samples', () => {
    const take: Take = {
      ...orbit(20),
      shots: [{ kind: 'orbit', durationSec: 600, radius: 20, height: 2, fromDeg: 0, toDeg: 360 }],
    };
    expect(traceTake(take).shots[0]?.points.length).toBeLessThanOrEqual(601);
  });
});

describe('takeGuards', () => {
  const guards = (take: Take, groundSpeedKt = 0) =>
    takeGuards(traceTake(take, { aircraft: A320, groundSpeedKt }), A320);

  it('says nothing about a take that stays clear and close', () => {
    expect(guards(orbit(30))).toEqual([]);
  });

  it('warns past the LOD ring', () => {
    const [guard] = guards(orbit(80));
    expect(guard).toMatchObject({ kind: 'beyondRing', ringM: 55 });
    expect(guard?.kind === 'beyondRing' && guard.distanceM).toBeCloseTo(Math.hypot(80, 5), 1);
  });

  it('warns when the camera passes through the fuselage', () => {
    const take: Take = {
      ...orbit(30),
      shots: [
        {
          kind: 'path',
          durationSec: 6,
          keys: [
            [0, 0, 30],
            [0, 0, -30],
          ],
        },
      ],
    };
    expect(guards(take).map((g) => g.kind)).toEqual(['throughAircraft']);
  });

  it('does not count a pass under the wing as through the aircraft', () => {
    const take: Take = {
      ...orbit(30),
      shots: [
        {
          kind: 'path',
          durationSec: 6,
          keys: [
            [-12, -3, 20],
            [-12, -3, -20],
          ],
        },
      ],
    };
    expect(guards(take)).toEqual([]);
  });

  it('leaves a fixed camera laid out past the ring where it is, and warns', () => {
    // Found live on the A32NX in MSFS 2020: with a 30 m ring, a roadside camera made on a single
    // started past it and ended at once. Runway edge starts at 45 m on this A320.
    const edge = BUILT_IN_TAKES.find((t) => t.id === 'departure-runway-edge');
    if (!edge) throw new Error('no departure-runway-edge');
    const trace = traceTake(edge, {
      aircraft: A320,
      groundSpeedKt: 10,
      maxDistanceM: 30,
    });
    const first = trace.shots[0]?.points[0];
    expect(first && length3(first)).toBeCloseTo(44.8, 1);
    expect(trace.endsBecause).not.toBe('range');
    expect(takeGuards(trace, A320, 30).map((g) => g.kind)).toEqual(['beyondRing']);
  });

  it('says nothing when the aircraft rolls past a fixed camera out to the ring', () => {
    // Found live on the A32NX in MSFS 2020: Strip side at taxi speed said "Ended early", although
    // the aircraft had gone by, which is the whole shot.
    const roadside = TEMPLATE_BY_ID.get('roadside');
    if (!roadside) throw new Error('no roadside');
    const take = shapeTake(roadside, initialValues(roadside, A320), A320, { id: 'r', title: 'R' });
    const trace = traceTake(take, { aircraft: A320, groundSpeedKt: 20 });
    expect(trace.endsBecause).toBe('passed');
    expect(trace.endsAtSec).toBeLessThan(trace.durationSec);
    expect(takeGuards(trace, A320)).toEqual([]);
  });

  it('warns when a fixed camera starts outside the ring, which plays all the same', () => {
    const take: Take = {
      ...preset('taxi-roadside'),
      shots: [
        {
          kind: 'fixed',
          durationSec: 10,
          anchor: { ahead: 10, side: 80, up: 2, aboveGround: true },
        },
      ],
    };
    const trace: TakeTrace = traceTake(take, { aircraft: A320, groundSpeedKt: 10 });
    expect(trace.shots).toHaveLength(1);
    expect(trace.endsBecause).toBe('passed'); // it went by, just before the end
    expect(takeGuards(trace, A320)).toMatchObject([{ kind: 'beyondRing', ringM: 55 }]);
  });

  it('warns when the aircraft would reach a fixed camera', () => {
    const take: Take = {
      ...preset('taxi-roadside'),
      shots: [
        {
          kind: 'fixed',
          durationSec: 14,
          anchor: { ahead: 40, side: 8, up: 1.6, aboveGround: true },
        },
      ],
    };
    const trace = traceTake(take, { aircraft: A320, groundSpeedKt: 15 });
    expect(trace.endsBecause).toBe('tooClose');
    const [guard] = takeGuards(trace, A320);
    expect(guard?.kind).toBe('reachesCamera');
    expect(guard && guardMessage(guard)).toMatch(/reaches the camera after \d+ s/);
  });

  it('puts every guard in words', () => {
    expect(guardMessage({ kind: 'beyondRing', distanceM: 80.4, ringM: 55 })).toBe(
      'Goes 80 m out: past 55 m the simulator draws a simpler aircraft.',
    );
    expect(guardMessage({ kind: 'throughAircraft' })).toMatch(/no collision/);
  });

  it('agrees with the preset walk-around: around the aircraft, never through it', () => {
    const trace = traceTake(preset('walk-around'), { aircraft: A320 });
    expect(trace.shots.length).toBe(8);
    expect(takeGuards(trace, A320).map((g) => g.kind)).not.toContain('throughAircraft');
    expect(Math.max(...trace.shots.flatMap((s) => s.points.map(length3)))).toBeLessThan(55);
  });
});
