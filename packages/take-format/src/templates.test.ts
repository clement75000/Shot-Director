import { describe, expect, it } from 'vitest';
import { createRun, takeDurationSec } from './evaluator.ts';
import { estimatedHeightAboveGroundM, takeGuards, traceTake } from './preview.ts';
import { takeSchema } from './schema.ts';
import {
  DEFAULT_SHAPE_SIZE,
  TEMPLATES,
  TEMPLATE_BY_ID,
  engineOn,
  initialValues,
  isTemplateId,
  shapeSize,
  shapeTake,
  snap,
  takeIdFrom,
  type ShapeValues,
  type Template,
} from './templates.ts';

const CESSNA = { wingspanM: 11, lengthM: 8.25, noseM: 2.37 };
const JUMBO = { wingspanM: 68.4, lengthM: 70.6, noseM: 32 };
const named = { id: 'shaped-1', title: 'My take' };

const template = (id: Parameters<typeof TEMPLATE_BY_ID.get>[0]): Template => {
  const t = TEMPLATE_BY_ID.get(id);
  if (!t) throw new Error(`no template ${id}`);
  return t;
};

const extremes = (t: Template, pick: 'min' | 'max'): ShapeValues => ({
  side: pick === 'min' ? 'left' : 'right',
  sliders: Object.fromEntries(t.sliders.map((s) => [s.id, s[pick]])),
});

describe('shape templates', () => {
  it('build valid takes at their starting values, smallest and largest, on any aircraft', () => {
    for (const t of TEMPLATES) {
      for (const size of [DEFAULT_SHAPE_SIZE, shapeSize(CESSNA), shapeSize({ wingspanM: 80 })]) {
        for (const values of [initialValues(t, size), extremes(t, 'min'), extremes(t, 'max')]) {
          const take = shapeTake(t, values, size, named);
          const parsed = takeSchema.safeParse(take);
          expect(parsed.success, `${t.id}: ${JSON.stringify(parsed.error?.issues)}`).toBe(true);
          expect(take.fit).toEqual({ ...size, scaleBy: 'wingspan' });
        }
      }
    }
  });

  it('stay level when asked, except the cameras on the ground and the fixed cuts', () => {
    const levels = TEMPLATES.filter((t) => t.canLevel).map((t) => t.id);
    expect(levels).toEqual(['orbit', 'flyby', 'chase', 'reveal', 'engine', 'gear']);
    for (const t of TEMPLATES) {
      const values = initialValues(t, DEFAULT_SHAPE_SIZE);
      const rides = shapeTake(t, values, DEFAULT_SHAPE_SIZE, named);
      const asked = shapeTake(t, { ...values, level: true }, DEFAULT_SHAPE_SIZE, named);
      expect(takeSchema.safeParse(asked).success).toBe(true);
      expect(rides.shots.some((s) => 'level' in s)).toBe(false);
      if (!t.canLevel) expect(asked).toEqual(rides);
      else {
        expect(asked.shots.every((s) => 'level' in s && s.level === true)).toBe(true);
        expect(asked.description).toMatch(/, level\.$/);
      }
    }
  });

  it('start from values sized to the aircraft', () => {
    const orbit = template('orbit');
    expect(initialValues(orbit, DEFAULT_SHAPE_SIZE).sliders).toEqual({
      distance: 41,
      height: 6,
      sweep: 180,
      duration: 20,
    });
    expect(initialValues(orbit, shapeSize(CESSNA)).sliders.distance).toBe(12);
  });

  it('orbit from behind round to the nose on the chosen side', () => {
    const orbit = template('orbit');
    const values = initialValues(orbit, DEFAULT_SHAPE_SIZE);
    const left = shapeTake(orbit, values, DEFAULT_SHAPE_SIZE, named).shots[0];
    const right = shapeTake(orbit, { ...values, side: 'right' }, DEFAULT_SHAPE_SIZE, named)
      .shots[0];
    expect(left).toMatchObject({ kind: 'orbit', fromDeg: -180, toDeg: -0, radius: 41 });
    expect(right).toMatchObject({ kind: 'orbit', fromDeg: 180, toDeg: 0 });
  });

  it('put the flyby camera on the chosen side', () => {
    const flyby = template('flyby');
    const values = initialValues(flyby, DEFAULT_SHAPE_SIZE);
    const xs = (side: 'left' | 'right') => {
      const shot = shapeTake(flyby, { ...values, side }, DEFAULT_SHAPE_SIZE, named).shots[0];
      return shot?.kind === 'path' ? shot.keys.map((k) => k[0]) : [];
    };
    expect(xs('left').every((x) => x < 0)).toBe(true);
    expect(xs('right').every((x) => x > 0)).toBe(true);
  });

  it('plays as shaped on the aircraft it was shaped on', () => {
    const size = shapeSize(CESSNA);
    const take = shapeTake(template('chase'), initialValues(template('chase'), size), size, named);
    expect(createRun(take, { aircraft: size }).fit).toEqual({ x: 1, y: 1, z: 1, shiftZ: 0 });
  });

  it('only lets the roadside camera work with the aircraft rolling', () => {
    const take = shapeTake(
      template('roadside'),
      initialValues(template('roadside'), DEFAULT_SHAPE_SIZE),
      DEFAULT_SHAPE_SIZE,
      named,
    );
    expect(take.when).toEqual({ onGround: true, minGroundSpeedKt: 3 });
  });

  it('walk round the parked aircraft at eye height, one side first, at one pace', () => {
    const walk = template('walkAround');
    const values = initialValues(walk, DEFAULT_SHAPE_SIZE);
    // About 1.6 m/s round an A320, in steps of 5 s.
    expect(values.sliders).toEqual({ distance: 3, eye: 1.7, duration: 85 });
    const take = shapeTake(walk, values, DEFAULT_SHAPE_SIZE, named);
    expect(take.when).toEqual({ onGround: true, maxGroundSpeedKt: 2 });
    expect(takeDurationSec(take)).toBeCloseTo(85, 5);
    const paths = take.shots.flatMap((s) => (s.kind === 'path' ? [s] : []));
    expect(paths).toHaveLength(8);
    expect(paths.every((s) => s.fromGround === true && s.keys.every((k) => k[1] === 1.7))).toBe(
      true,
    );
    // Legs join up, and the first half is on the left.
    for (let i = 1; i < paths.length; i++) {
      expect(paths[i]?.keys[0]).toEqual(paths[i - 1]?.keys.at(-1));
    }
    expect(paths.slice(0, 4).every((s) => s.keys.every((k) => k[0] <= 0))).toBe(true);
    const right = shapeTake(walk, { ...values, side: 'right' }, DEFAULT_SHAPE_SIZE, named);
    expect(right.shots[0]?.kind === 'path' && right.shots[0].keys[0]?.[0]).toBeGreaterThan(0);
  });

  it('place fixed cuts round the aircraft, one shot per camera', () => {
    const cuts = template('fixedCuts');
    const values = { ...initialValues(cuts, DEFAULT_SHAPE_SIZE), side: 'left' as const };
    const take = shapeTake(
      cuts,
      { ...values, sliders: { ...values.sliders, cameras: 4 } },
      DEFAULT_SHAPE_SIZE,
      named,
    );
    expect(take.shots).toHaveLength(4);
    expect(takeDurationSec(take)).toBe(20);
    const at = take.shots.map((s) => (s.kind === 'path' ? s.keys : []));
    expect(
      at.every(([a, b]) => a !== undefined && b !== undefined && a.every((v, i) => v === b[i])),
    ).toBe(true);
    // The first camera is ahead on the left.
    expect(at[0]?.[0]?.[0]).toBeLessThan(0);
  });

  it('start the walk-around and fixed cuts clear of the aircraft and inside the ring', () => {
    for (const id of ['walkAround', 'fixedCuts'] as const) {
      for (const size of [DEFAULT_SHAPE_SIZE, shapeSize(CESSNA), shapeSize(JUMBO)]) {
        for (const side of ['left', 'right'] as const) {
          const t = template(id);
          const take = shapeTake(t, { ...initialValues(t, size), side }, size, named);
          const trace = traceTake(take, {
            aircraft: size,
            aboveGroundM: estimatedHeightAboveGroundM(size.wingspanM),
          });
          expect(takeGuards(trace, size), `${id} ${String(size.wingspanM)}`).toEqual([]);
        }
      }
    }
  });

  it('snap values to their step and range, and fill in missing ones', () => {
    const orbit = template('orbit');
    const [distance, , sweep] = orbit.sliders;
    expect(snap(distance!, 40.6)).toBe(41);
    expect(snap(distance!, -10)).toBe(5);
    expect(snap(sweep!, 184)).toBe(180);
    const take = shapeTake(orbit, { side: 'left', sliders: {} }, DEFAULT_SHAPE_SIZE, named);
    expect(take.shots[0]).toMatchObject({ radius: 41, durationSec: 20 });
  });

  it('describe the take and fall back to the template title', () => {
    const orbit = template('orbit');
    const take = shapeTake(orbit, initialValues(orbit, DEFAULT_SHAPE_SIZE), DEFAULT_SHAPE_SIZE, {
      id: 'x',
      title: '   ',
    });
    expect(take.title).toBe('Orbit');
    expect(take.description).toBe('Orbit: 41 m out, 6 m up, 180°.');
    expect(take.tags).toEqual(['shaped', 'orbit']);
  });

  it('know their ids', () => {
    expect(isTemplateId('orbit')).toBe(true);
    expect(isTemplateId('walk')).toBe(false);
  });
});

describe('the Engine template', () => {
  const A320 = {
    ...DEFAULT_SHAPE_SIZE,
    points: {
      engine1: [-5.75, -1.5, 3] as [number, number, number],
      engine2: [5.75, -1.5, 3] as [number, number, number],
    },
  };
  const SKYHAWK = { ...CESSNA, points: { engine1: [0, 0.1, 2.07] as [number, number, number] } };
  const QUAD = {
    ...JUMBO,
    points: {
      engine1: [-21, -2, 5] as [number, number, number],
      engine2: [-12, -3, 10] as [number, number, number],
      engine3: [12, -3, 10] as [number, number, number],
      engine4: [21, -2, 5] as [number, number, number],
    },
  };
  const pt = (n: number) => (p: { at: readonly number[] }) => p.at[n];

  it('picks the engine nearest the fuselage on the side, or the one in the nose', () => {
    expect(engineOn(A320, -1).name).toBe('engine1');
    expect(engineOn(A320, 1).name).toBe('engine2');
    expect(engineOn(QUAD, -1).name).toBe('engine2');
    expect(engineOn(QUAD, 1).name).toBe('engine3');
    expect(engineOn(SKYHAWK, -1).name).toBe('engine1');
    expect(engineOn(SKYHAWK, 1).name).toBe('engine1');
    // Without known engines: where an airliner's would be, and no point of interest.
    const guess = engineOn(DEFAULT_SHAPE_SIZE, -1);
    expect(guess.name).toBeNull();
    expect(pt(0)(guess)).toBeCloseTo(-5.73);
  });

  it('places the shot near the engine and records the engines, so it finds them elsewhere', () => {
    const engine = template('engine');
    const take = shapeTake(engine, initialValues(engine, A320), A320, named);
    expect(takeSchema.safeParse(take).success).toBe(true);
    expect(take.fit.points).toEqual(A320.points);
    const [shot] = take.shots;
    if (shot?.kind !== 'path') throw new Error('not a path');
    expect(shot.near).toBe('engine1');
    // Starts before the left engine, a little out to the left.
    const [x, , z] = shot.keys[0] ?? [0, 0, 0];
    expect(x).toBeLessThan(-5.75);
    expect(z).toBeGreaterThan(3);

    // Played on the Skyhawk, the camera starts before its propeller, looking at it.
    const high = {
      latitude: 0,
      longitude: 0,
      altitude: 100,
      altitudeAboveGround: 30,
      heading: 0,
      groundSpeedKt: 0,
    };
    const frame = createRun(take, { aircraft: SKYHAWK }).frame(0, high);
    if (frame?.kind !== 'camera') throw new Error('no camera');
    expect(Math.abs(frame.position[0])).toBeLessThan(1.5);
    expect(frame.position[2]).toBeGreaterThan(2.07);
    expect(frame.position[2]).toBeLessThan(2.07 + 3);
  });

  it('plays as a plain take where the engines are not known', () => {
    const engine = template('engine');
    const take = shapeTake(engine, initialValues(engine, CESSNA), CESSNA, named);
    expect(take.fit.points).toBeUndefined();
    const [shot] = take.shots;
    if (shot?.kind !== 'path') throw new Error('not a path');
    expect(shot.near).toBeUndefined();
  });
});

describe('shapeSize', () => {
  it('uses the A320 until the aircraft is known', () => {
    expect(shapeSize(null)).toBe(DEFAULT_SHAPE_SIZE);
    expect(shapeSize({ wingspanM: 0 })).toBe(DEFAULT_SHAPE_SIZE);
  });

  it('estimates what the module does not say', () => {
    expect(shapeSize({ wingspanM: 20 })).toEqual({ wingspanM: 20, lengthM: 20, noseM: 9.3 });
    expect(shapeSize({ wingspanM: 500, lengthM: 0.2 })).toMatchObject({
      wingspanM: 120,
      lengthM: 1,
    });
  });
});

describe('takeIdFrom', () => {
  it('makes a valid id from any title', () => {
    expect(takeIdFrom('My Orbit #2', 36)).toBe('my-orbit-2-10');
    expect(takeIdFrom('!!!', 0)).toBe('take-0');
    expect(takeIdFrom('é'.repeat(80), 1)).toBe('take-1');
    const long = takeIdFrom('a'.repeat(100), Date.UTC(2026, 11, 13));
    expect(long.length).toBeLessThanOrEqual(64);
    expect(takeSchema.shape.id.safeParse(long).success).toBe(true);
  });
});

describe('the Gear template', () => {
  const gear = template('gear');
  const CARAVAN = {
    wingspanM: 15.88,
    lengthM: 13,
    noseM: 4.75,
    points: {
      gearLeft: [-1.83, -2.48, -0.85] as [number, number, number],
      gearRight: [1.83, -2.48, -0.85] as [number, number, number],
    },
  };

  it('closes in on the main gear of the chosen side from behind it', () => {
    for (const [side, name, sign] of [
      ['left', 'gearLeft', -1],
      ['right', 'gearRight', 1],
    ] as const) {
      const values = { ...initialValues(gear, CARAVAN), side };
      const shot = shapeTake(gear, values, CARAVAN, { id: 'g', title: 'G' }).shots[0];
      if (shot?.kind !== 'path') throw new Error('no path');
      expect(shot.near).toBe(name);
      expect(shot.look).toEqual({ kind: 'target', point: [sign * 1.83, -1.86, -0.85] });
      const [from, to] = shot.keys;
      if (!from || !to) throw new Error('no keys');
      expect(from[2]).toBeLessThan(to[2]);
      expect(to[2]).toBeLessThan(-0.85);
      expect(from[0] * sign).toBeGreaterThan(to[0] * sign);
      expect(to[0] * sign).toBeGreaterThan(1.83);
    }
  });

  it('looks where the gear usually is when it is not known', () => {
    const values = initialValues(gear, DEFAULT_SHAPE_SIZE);
    const take = shapeTake(gear, values, DEFAULT_SHAPE_SIZE, { id: 'g', title: 'G' });
    const shot = take.shots[0];
    expect(shot?.kind === 'path' && shot.near).toBe(undefined);
    expect(
      takeGuards(traceTake(take, { aircraft: DEFAULT_SHAPE_SIZE }), DEFAULT_SHAPE_SIZE),
    ).toEqual([]);
  });
});
