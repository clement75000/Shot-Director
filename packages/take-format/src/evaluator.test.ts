import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_DISTANCE_M,
  MIN_ABOVE_GROUND_M,
  aircraftOutline,
  createRun,
  IDENTITY_FIT,
  insideOutline,
  aircraftModel,
  fitTo,
  takeDurationSec,
  takeMismatch,
  type Frame,
} from './evaluator.ts';
import {
  RAD,
  bodyToLevel,
  distanceBetween,
  length3,
  levelAttitude,
  levelToBody,
  lookAt,
  spline,
  toAircraft,
  toWorld,
  wrap180,
  type Pose,
  type Vec3,
} from './geometry.ts';
import { PRESETS, PRESET_BY_ID } from './presets.ts';
import { FORMAT_VERSION, TAKE_FORMAT, type Take } from './schema.ts';

const parked: Pose = {
  latitude: 48.7,
  longitude: 2.36,
  altitude: 100,
  altitudeAboveGround: 3,
  heading: 90,
  groundSpeedKt: 0,
};

const take = (shots: Take['shots'], extra: Partial<Take> = {}): Take => ({
  format: TAKE_FORMAT,
  version: FORMAT_VERSION,
  id: 'test',
  title: 'Test',
  when: {},
  fit: { wingspanM: 36, lengthM: 38, noseM: 18, scaleBy: 'wingspan' },
  shots,
  ...extra,
});

const camera = (frame: Frame | null) => {
  if (frame?.kind !== 'camera')
    throw new Error(`expected a camera frame, got ${JSON.stringify(frame)}`);
  return frame;
};

/**
 * Where a camera points once the simulator has turned it from the aircraft's axes (heading, pitch,
 * then bank: spike S13): its forward and right axes in the level frame.
 */
const seen = (
  pose: Pose,
  a: { readonly pitch: number; readonly bank: number; readonly heading: number },
): { readonly forward: Vec3; readonly right: Vec3 } => {
  const [p, b, h] = [a.pitch * RAD, a.bank * RAD, a.heading * RAD];
  const forward: Vec3 = [Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p)];
  const right: Vec3 = [Math.cos(h), 0, -Math.sin(h)];
  const up: Vec3 = [-Math.sin(h) * Math.sin(p), Math.cos(p), -Math.cos(h) * Math.sin(p)];
  const lower = (k: 0 | 1 | 2): number => right[k] * Math.cos(b) - up[k] * Math.sin(b);
  return {
    forward: bodyToLevel(pose, forward),
    right: bodyToLevel(pose, [lower(0), lower(1), lower(2)]),
  };
};

/** How far off its aim a frame's camera points, in degrees, towards a level point. */
const offAim = (pose: Pose, frame: ReturnType<typeof camera>, to: Vec3): number => {
  const from = bodyToLevel(pose, frame.position);
  const want: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const { forward } = seen(pose, frame);
  const dot = want[0] * forward[0] + want[1] * forward[1] + want[2] * forward[2];
  return Math.acos(Math.min(1, dot / length3(want))) / RAD;
};

const preset = (id: string): Take => {
  const found = PRESET_BY_ID.get(id);
  if (!found) throw new Error(id);
  return found;
};

describe('geometry', () => {
  it('wraps headings into -180…180', () => {
    expect(wrap180(190)).toBe(-170);
    expect(wrap180(-190)).toBe(170);
    expect(wrap180(540)).toBe(-180);
  });

  it('round-trips a point through the world', () => {
    const p = toAircraft(parked, toWorld(parked, [12, 5, -30]));
    expect(p[0]).toBeCloseTo(12, 6);
    expect(p[1]).toBeCloseTo(5, 6);
    expect(p[2]).toBeCloseTo(-30, 6);
  });

  it('turns a level point into the axes of a pitched and banked aircraft', () => {
    expect(levelToBody(parked, [3, -2, -30])).toEqual([3, -2, -30]);
    // Nose up, what is behind and level is above the aircraft's own axis.
    const behind = levelToBody({ ...parked, pitch: 10 }, [0, 0, -30]);
    expect(behind[1]).toBeCloseTo(30 * Math.sin((10 * Math.PI) / 180), 6);
    expect(behind[2]).toBeCloseTo(-30 * Math.cos((10 * Math.PI) / 180), 6);
    // Right wing down, what is to the right and level is above the wing.
    const right = levelToBody({ ...parked, bank: 90 }, [10, 0, 0]);
    expect(right[0]).toBeCloseTo(0, 6);
    expect(right[1]).toBeCloseTo(10, 6);
  });

  it('turns a point back out of the aircraft’s axes', () => {
    const pose = { ...parked, pitch: 14, bank: -32 };
    const back = bodyToLevel(pose, levelToBody(pose, [12, -5, -30]));
    expect(back[0]).toBeCloseTo(12, 9);
    expect(back[1]).toBeCloseTo(-5, 9);
    expect(back[2]).toBeCloseTo(-30, 9);
  });

  it('gives a camera a straight horizon beside a pitched and banked aircraft', () => {
    const banked = { ...parked, bank: 25 };
    const behind = levelAttitude(banked, 0, 0);
    expect(behind.pitch).toBeCloseTo(0, 9);
    expect(behind.heading).toBeCloseTo(0, 9);
    expect(behind.bank).toBeCloseTo(-25, 9); // rolled back against the aircraft's bank
    for (const pitch of [-60, -10, 0, 35])
      for (const heading of [-170, -90, 0, 45, 135]) {
        const pose = { ...parked, pitch: 12, bank: 40 };
        const { forward, right } = seen(pose, levelAttitude(pose, pitch, heading));
        expect(right[1]).toBeCloseTo(0, 9);
        expect(forward[0]).toBeCloseTo(Math.sin(heading * RAD) * Math.cos(pitch * RAD), 9);
        expect(forward[1]).toBeCloseTo(Math.sin(pitch * RAD), 9);
        expect(forward[2]).toBeCloseTo(Math.cos(heading * RAD) * Math.cos(pitch * RAD), 9);
      }
  });

  it('measures between two places, across the date line too', () => {
    const at = { latitude: 0, longitude: 179.9995, altitude: 0 };
    expect(distanceBetween(at, { ...at, longitude: -179.9995 })).toBeCloseTo(111.19, 1);
    expect(distanceBetween(at, { ...at, altitude: 30 })).toBeCloseTo(30, 6);
  });

  it('looks up at a point above and to the right', () => {
    const { pitch, heading } = lookAt([0, 0, 0], [10, 10, 0]);
    expect(heading).toBeCloseTo(90);
    expect(pitch).toBeCloseTo(Math.atan2(10, 10) * (180 / Math.PI));
  });

  it('passes the spline through its keys', () => {
    const keys = [
      [0, 0, 0],
      [10, 0, 0],
      [10, 10, 0],
    ] as const;
    expect(spline(keys, 0)).toEqual([0, 0, 0]);
    expect(spline(keys, 0.5)[0]).toBeCloseTo(10);
    expect(spline(keys, 1)[1]).toBeCloseTo(10, 6);
    expect(spline(keys, -1)).toEqual([0, 0, 0]);
  });
});

describe('fitTo', () => {
  const fit = { wingspanM: 36, lengthM: 38, noseM: 18, scaleBy: 'wingspan' } as const;

  it('is the identity when the aircraft is unknown or fitting is off', () => {
    expect(fitTo(fit, null)).toEqual(IDENTITY_FIT);
    expect(fitTo(fit, { wingspanM: 0 })).toEqual(IDENTITY_FIT);
    expect(fitTo({ ...fit, scaleBy: 'none' }, { wingspanM: 11 })).toEqual(IDENTITY_FIT);
  });

  it('is the identity on the aircraft the take was made on', () => {
    expect(fitTo(fit, { wingspanM: 36, lengthM: 38, noseM: 18 })).toEqual(IDENTITY_FIT);
  });

  it('fits across by wingspan and along by length, noses lined up', () => {
    const f = fitTo(fit, { wingspanM: 9, lengthM: 7.6, noseM: 2 });
    expect(f.x).toBeCloseTo(0.25);
    expect(f.z).toBeCloseTo(0.2);
    expect(f.y).toBeCloseTo(0.25);
    // The take's nose (z = 18) lands on the flown aircraft's nose (z = 2).
    expect(18 * f.z + f.shiftZ).toBeCloseTo(2);
    expect(fitTo({ ...fit, scaleBy: 'length' }, { wingspanM: 9, lengthM: 7.6 }).y).toBeCloseTo(0.2);
  });

  it('follows the wingspans along when the length is unknown, without moving the reference', () => {
    const f = fitTo(fit, { wingspanM: 18 });
    expect(f).toEqual({ x: 0.5, y: 0.5, z: 0.5, shiftZ: 0 });
  });

  it('is clamped to 0.1…4 on each axis', () => {
    expect(fitTo(fit, { wingspanM: 1, lengthM: 500 })).toMatchObject({ x: 0.1, z: 4 });
  });
});

describe('aircraftModel', () => {
  it('reads the type code, translated or not', () => {
    expect(aircraftModel('A20N')).toBe('A20N');
    expect(aircraftModel(' fdct ')).toBe('FDCT');
    expect(aircraftModel('TT:ATCCOM.AC_MODEL_A20N.0.text')).toBe('A20N');
    expect(aircraftModel('TT:ATCCOM.AC_MODEL C172.0.text')).toBe('C172');
    expect(aircraftModel('ATCCOM.AC_MODEL A310')).toBe('A310');
    expect(aircraftModel('')).toBe('');
  });
});

describe('takeMismatch', () => {
  it('keeps a bound take to its aircraft types', () => {
    const bound: Take = { ...preset('seats-and-windows'), when: { aircraft: ['A20N'] } };
    const parkedOn = (model?: string) => ({ onGround: true, groundSpeedKt: 0, model });
    expect(takeMismatch(bound, parkedOn('A20N'))).toBeNull();
    expect(takeMismatch(bound, parkedOn('TT:ATCCOM.AC_MODEL_A20N.0.text'))).toBeNull();
    expect(takeMismatch(bound, parkedOn('FDCT'))).toBe('Only for the A20N.');
    expect(takeMismatch(bound, parkedOn())).toBe('Only for the A20N.');
    // Unbound takes fit any aircraft.
    expect(takeMismatch(preset('gate-orbit'), parkedOn('FDCT'))).toBeNull();
  });

  it('explains why a take does not fit now', () => {
    expect(takeMismatch(preset('gate-orbit'), { onGround: false, groundSpeedKt: 250 })).toBe(
      'Only on the ground.',
    );
    expect(takeMismatch(preset('high-orbit'), { onGround: true, groundSpeedKt: 0 })).toBe(
      'Only in flight.',
    );
    expect(takeMismatch(preset('taxi-roadside'), { onGround: true, groundSpeedKt: 2 })).toBe(
      'Above 6 kt only.',
    );
    expect(takeMismatch(preset('gate-orbit'), { onGround: true, groundSpeedKt: 10 })).toBe(
      'Stopped only.',
    );
    expect(takeMismatch(preset('taxi-roadside'), { onGround: true, groundSpeedKt: 40 })).toBe(
      'Taxi speed only.',
    );
    expect(takeMismatch(preset('gate-orbit'), { onGround: true, groundSpeedKt: 0 })).toBeNull();
  });
});

describe('createRun', () => {
  it('orbits at the given radius and height, looking at the aircraft', () => {
    const run = createRun(
      take([
        {
          kind: 'orbit',
          durationSec: 10,
          ease: 'linear',
          radius: 20,
          height: 5,
          fromDeg: 90,
          toDeg: 180,
        },
      ]),
      { aircraft: { wingspanM: 36 } },
    );
    const f = camera(run.frame(0, parked));
    expect(f.position[0]).toBeCloseTo(20);
    expect(f.position[1]).toBeCloseTo(5);
    expect(f.position[2]).toBeCloseTo(0);
    expect(f.heading).toBeCloseTo(-90);
    expect(f.pitch).toBeLessThan(0);
    const mid = camera(run.frame(5, parked));
    expect(Math.hypot(mid.position[0], mid.position[2])).toBeCloseTo(20);
  });

  it('ends after its length', () => {
    const run = createRun(
      take([{ kind: 'orbit', durationSec: 4, radius: 10, height: 2, fromDeg: 0, toDeg: 90 }]),
    );
    expect(run.durationSec).toBe(4);
    expect(run.frame(4, parked)).toBeNull();
    expect(run.frame(-1, parked)).toBeNull();
  });

  it('applies every ease', () => {
    // The orbit's angle is linear in progress, so it shows the ease alone (degrees at 2.5 / 10 s).
    const at = (ease: 'linear' | 'inOut' | 'in' | 'out') => {
      const [x, , z] = camera(
        createRun(
          take([
            { kind: 'orbit', durationSec: 10, ease, radius: 10, height: 0, fromDeg: 0, toDeg: 100 },
          ]),
        ).frame(2.5, parked),
      ).position;
      return (Math.atan2(x, z) * 180) / Math.PI;
    };
    expect(at('linear')).toBeCloseTo(25);
    expect(at('in')).toBeLessThan(25);
    expect(at('out')).toBeGreaterThan(25);
    expect(at('inOut')).toBeLessThan(25);
  });

  it('never goes below the ground floor', () => {
    const run = createRun(
      take([
        {
          kind: 'path',
          durationSec: 5,
          keys: [
            [0, -50, 10],
            [0, -50, 20],
          ],
        },
      ]),
    );
    const f = camera(run.frame(1, parked));
    expect(f.position[1]).toBeCloseTo(-parked.altitudeAboveGround + MIN_ABOVE_GROUND_M);
  });

  it('takes walk-around heights from the ground, unscaled', () => {
    const run = createRun(preset('walk-around'), { aircraft: { wingspanM: 11 } });
    const f = camera(run.frame(0, parked));
    // Eye height 1.7 m above the ground under the aircraft, whatever its size.
    expect(f.position[1]).toBeCloseTo(1.7 - parked.altitudeAboveGround);
    expect(Math.abs(f.position[0])).toBeLessThan(4 * (11 / 35.8) + 1e-9);
  });

  it('scales positions to the aircraft flown', () => {
    const t = take([
      { kind: 'orbit', durationSec: 10, radius: 36, height: 6, fromDeg: 90, toDeg: 90 },
    ]);
    const small = camera(createRun(t, { aircraft: { wingspanM: 18 } }).frame(1, parked));
    expect(small.position[0]).toBeCloseTo(18);
    expect(small.position[1]).toBeCloseTo(3);
  });

  it('lays out a fixed camera once and lets the aircraft go past it', () => {
    const run = createRun(preset('taxi-roadside'), {});
    const rolling = { ...parked, groundSpeedKt: 15 };
    const first = camera(run.frame(0, rolling));
    expect(first.position[0]).toBeCloseTo(24);
    expect(first.position[2]).toBeCloseTo(40);
    expect(first.position[1]).toBeCloseTo(1.6 - parked.altitudeAboveGround);
    // 30 m further north (heading 90 = east, so the camera is now 30 m further behind… sideways).
    const moved = toWorld(rolling, [0, 0, 30]);
    const later = camera(
      run.frame(5, { ...rolling, latitude: moved.latitude, longitude: moved.longitude }),
    );
    expect(later.position[2]).toBeCloseTo(10, 3);
    // 20 m past it, then far past it: the shot is over, as meant.
    const by = toWorld(rolling, [0, 0, 60]);
    expect(
      camera(run.frame(5.5, { ...rolling, latitude: by.latitude, longitude: by.longitude }))
        .position[2],
    ).toBeCloseTo(-20, 3);
    const far = toWorld(rolling, [0, 0, 200]);
    expect(run.frame(6, { ...rolling, latitude: far.latitude, longitude: far.longitude })).toEqual({
      kind: 'passed',
      shot: 0,
    });
  });

  it('keeps a fixed camera above the ground behind a nose-up aircraft (XCub take-off roll)', () => {
    const run = createRun(preset('taxi-roadside'), {});
    const rolling = { ...parked, groundSpeedKt: 15, pitch: 10 };
    run.frame(0, rolling);
    const by = toWorld(rolling, [0, 0, 60]); // the camera is now 20 m behind
    const { position } = camera(
      run.frame(5.5, { ...rolling, latitude: by.latitude, longitude: by.longitude }),
    );
    // Where the simulator puts it: up in the world, from the aircraft's own up and forward axes.
    const t = (10 * Math.PI) / 180;
    const height = position[1] * Math.cos(t) + position[2] * Math.sin(t);
    expect(height + parked.altitudeAboveGround).toBeCloseTo(1.6, 3);
  });

  it('keeps a level orbit level in a climbing turn, on the same point of the aircraft', () => {
    const turning = { ...parked, altitudeAboveGround: 800, pitch: 12, bank: 30 };
    const orbit = {
      kind: 'orbit',
      durationSec: 10,
      radius: 40,
      height: 6,
      fromDeg: 90,
      toDeg: 270,
      look: { kind: 'target', point: [0, 2, 12] },
    } satisfies Take['shots'][number];
    const nose = bodyToLevel(turning, [0, 2, 12]);
    const level = createRun(take([{ ...orbit, level: true }]));
    const rigid = createRun(take([orbit]));
    for (const t of [0, 3, 6, 9]) {
      const frame = camera(level.frame(t, turning));
      // 6 m above the aircraft in the world, not along its tilted up axis.
      expect(bodyToLevel(turning, frame.position)[1]).toBeCloseTo(6, 9);
      expect(seen(turning, frame).right[1]).toBeCloseTo(0, 9);
      expect(offAim(turning, frame, nose)).toBeLessThan(1e-4);
      // The rigid one is what it is on a level aircraft: it rides along.
      const ridden = camera(rigid.frame(t, turning));
      expect(ridden).toEqual(camera(rigid.frame(t, { ...turning, pitch: 0, bank: 0 })));
      expect(ridden.bank).toBe(0);
    }
  });

  it('keeps a level camera at the same offset from an engine that the bank has moved', () => {
    const engine1 = [-20, -2, 5] as const;
    const made: Take = {
      ...take([
        {
          kind: 'path',
          durationSec: 4,
          near: 'engine1',
          level: true,
          keys: [
            [-21, -1, 12],
            [-21, -1, 12],
          ],
          look: { kind: 'target', point: [...engine1] },
        },
      ]),
      fit: { ...take([]).fit, points: { engine1: [...engine1] } },
    };
    const aircraft = { wingspanM: 36, lengthM: 38, noseM: 18, points: { engine1: [...engine1] } };
    const run = createRun(made, {
      aircraft: { ...aircraft, points: { engine1: [-20, -2, 5] } },
    });
    const turning = { ...parked, altitudeAboveGround: 800, pitch: 8, bank: 25 };
    const frame = camera(run.frame(1, turning));
    const engine = bodyToLevel(turning, engine1); // 8 m higher than on a level aircraft
    const at = bodyToLevel(turning, frame.position);
    expect(at[0] - engine[0]).toBeCloseTo(-1, 9);
    expect(at[1] - engine[1]).toBeCloseTo(1, 9);
    expect(at[2] - engine[2]).toBeCloseTo(7, 9);
    expect(offAim(turning, frame, engine)).toBeLessThan(1e-4);
  });

  it('keeps a walk-around at eye height behind a parked tailwheel aircraft', () => {
    const tail = { ...parked, altitudeAboveGround: 1.8, pitch: 11 };
    const run = createRun(
      take([
        {
          kind: 'path',
          durationSec: 4,
          fromGround: true,
          keys: [
            [0, 1.7, -12],
            [4, 1.7, -12],
          ],
        },
      ]),
    );
    const frame = camera(run.frame(1, tail));
    expect(bodyToLevel(tail, frame.position)[1] + tail.altitudeAboveGround).toBeCloseTo(1.7, 9);
    expect(seen(tail, frame).right[1]).toBeCloseTo(0, 9);
  });

  describe('a world camera', () => {
    const at = toWorld(parked, [20, 0, 50]);
    const world = (rangeM: number, look?: Extract<Take['shots'][0], { kind: 'world' }>['look']) =>
      take([
        { kind: 'world', durationSec: 60, at, rangeM, ...(look === undefined ? {} : { look }) },
      ]);
    /** The aircraft `z` metres on, turned and tilted. */
    const on = (z: number, extra: Partial<Pose> = {}): Pose => {
      const { latitude, longitude } = toWorld(parked, [0, 0, z]);
      return { ...parked, latitude, longitude, ...extra };
    };

    it('stays where it is while the aircraft moves, and keeps it in sight', () => {
      const run = createRun(world(400));
      for (const pose of [on(0), on(120, { heading: 130, pitch: 8, bank: 20 })]) {
        const frame = camera(run.frame(1, pose));
        const place = toWorld(pose, bodyToLevel(pose, frame.position));
        expect(distanceBetween(place, at)).toBeLessThan(1e-3);
        expect(seen(pose, frame).right[1]).toBeCloseTo(0, 9);
        expect(offAim(pose, frame, [0, 0, 0])).toBeLessThan(1e-4);
      }
    });

    it('has a range of its own, not the LOD ring, and ends when the aircraft leaves it', () => {
      const run = createRun(world(150), { maxDistanceM: 55 });
      expect(run.frame(0, on(-60))?.kind).toBe('camera');
      expect(run.frame(10, on(190))?.kind).toBe('camera');
      expect(run.frame(20, on(210))).toEqual({ kind: 'passed', shot: 0 });
    });

    it('says so when it starts with the aircraft out of range', () => {
      expect(createRun(world(100)).frame(0, on(-200))).toEqual({ kind: 'outOfRange', shot: 0 });
      const parkedAt = (z: number) => ({ onGround: true, groundSpeedKt: 0, position: on(z) });
      expect(takeMismatch(world(100), parkedAt(0))).toBeNull();
      expect(takeMismatch(world(100), parkedAt(-300))).toBe('Too far: 351 m from the camera.');
      expect(takeMismatch(world(100), parkedAt(-2400))).toBe('Too far: 2.5 km from the camera.');
      // Unknown position: the module decides.
      expect(takeMismatch(world(100), { onGround: true, groundSpeedKt: 0 })).toBeNull();
    });

    it('takes a direction as a true heading', () => {
      const run = createRun(world(400, { kind: 'direction', pitch: 5, heading: 120 }));
      expect(camera(run.frame(0, on(0))).heading).toBeCloseTo(30, 9); // the aircraft points 90
      expect(camera(run.frame(1, on(5, { heading: 300 }))).heading).toBeCloseTo(180 - 360, 9);
    });

    it('ends when the aircraft reaches it, by the aircraft’s own shape', () => {
      const run = createRun(world(400));
      const { latitude, longitude } = toWorld(parked, [20, 0, 45]);
      expect(run.frame(0, { ...parked, latitude, longitude })).toEqual({
        kind: 'tooClose',
        shot: 0,
      });
    });
  });

  it('loses the aircraft, rather than seeing it pass, when it never came by', () => {
    const run = createRun(preset('taxi-roadside'), {});
    const rolling = { ...parked, groundSpeedKt: 15 };
    expect(camera(run.frame(0, rolling)).position[2]).toBeCloseTo(40);
    // Turned back and rolled away: the camera is still ahead of the aircraft, out past the ring.
    const away = toWorld(rolling, [0, 0, -100]);
    expect(
      run.frame(6, { ...rolling, latitude: away.latitude, longitude: away.longitude }),
    ).toBeNull();
  });

  it('ends a fixed camera that the aircraft reaches, as on the A32NX turning while taxiing', () => {
    const a320 = { wingspanM: 35.8, lengthM: 37.6, noseM: 18 };
    const run = createRun(preset('taxi-roadside'), { aircraft: a320 });
    const rolling = { ...parked, groundSpeedKt: 10 };
    expect(camera(run.frame(0, rolling)).position[0]).toBeCloseTo(24);
    // Later the aircraft has turned 30° towards the camera, which is now under its right engine.
    const cam = toWorld(rolling, [24, 0, 40]);
    const atCam = { ...rolling, latitude: cam.latitude, longitude: cam.longitude, heading: 120 };
    const at = toWorld(atCam, [-6, 0, -2]);
    const turned = { ...atCam, latitude: at.latitude, longitude: at.longitude };
    const raw = toAircraft(turned, cam);
    expect(raw[0]).toBeCloseTo(6, 3);
    expect(raw[2]).toBeCloseTo(2, 3);
    expect(run.frame(4, turned)).toEqual({ kind: 'tooClose', shot: 0 });
  });

  it('keeps the outline to the fuselage, the wings and the tailplane', () => {
    const o = aircraftOutline(take([]).fit, IDENTITY_FIT, {
      wingspanM: 35.8,
      lengthM: 37.6,
      noseM: 18,
    });
    expect(insideOutline([6, -2, 2], o)).toBe(true); // under the engine
    expect(insideOutline([0, 0, 18.5], o)).toBe(true); // at the nose
    expect(insideOutline([5, 1, -17], o)).toBe(true); // over the tailplane
    expect(insideOutline([16, -1.5, 14], o)).toBe(false); // beside the nose, well out
    expect(insideOutline([20, -1.5, -4], o)).toBe(false); // 2 m past the wingtip
    expect(insideOutline([6, 20, 2], o)).toBe(false); // high above the wing
  });

  it('places a fixed camera by time ahead at the current speed', () => {
    const run = createRun(
      take([
        {
          kind: 'fixed',
          durationSec: 5,
          anchor: { aheadSec: 2, side: 10, up: 4, aboveGround: false },
        },
      ]),
      { maxDistanceM: 500 },
    );
    const f = camera(run.frame(0, { ...parked, groundSpeedKt: 100 }));
    expect(f.position[2]).toBeCloseTo(100 * 0.514444 * 2, 3);
    expect(f.position[1]).toBeCloseTo(4);
  });

  describe('a fixed camera laid out past the LOD ring', () => {
    // Found live on the A32NX in MSFS 2020: the pack's Threshold, made on a single, stands 46 m to
    // the side there, and with a 30 m ring it ended on its first frame.
    const run = () =>
      createRun(
        take(
          [
            {
              kind: 'fixed',
              durationSec: 13,
              anchor: { aheadSec: 6, side: -14, up: 2.2, aboveGround: true },
            },
          ],
          { fit: { wingspanM: 11, lengthM: 8.3, noseM: 2.4, scaleBy: 'wingspan' } },
        ),
        { aircraft: { wingspanM: 35.8, lengthM: 40.4, noseM: 15.6 }, maxDistanceM: 30 },
      );
    /** Rolling north from `parked` at `speedKt`, `t` seconds on. */
    const rolling = (speedKt: number, t: number) => ({
      ...parked,
      ...toWorld(parked, [0, 0, speedKt * 0.514444 * t]),
      groundSpeedKt: speedKt,
    });

    it.each([0, 20, 140])('plays to its end at %i kt', (speedKt) => {
      const r = run();
      const first = camera(r.frame(0, rolling(speedKt, 0)));
      expect(first.position[0]).toBeCloseTo((-14 * 35.8) / 11, 3);
      expect(first.position[2]).toBeCloseTo(speedKt * 0.514444 * 6, 1);
      for (let t = 0.5; t < 13; t += 0.5) camera(r.frame(t, rolling(speedKt, t)));
    });

    it('still ends when the aircraft goes away without passing it', () => {
      const r = run();
      camera(r.frame(0, rolling(20, 0)));
      expect(r.frame(5, rolling(20, -5))).toBeNull();
    });
  });

  it('aims ahead with lead, or in a fixed direction', () => {
    const lead = createRun(
      take([
        {
          kind: 'path',
          durationSec: 5,
          keys: [
            [0, 0, -20],
            [0, 0, -20],
          ],
          look: { kind: 'target', point: [0, 0, 0], leadSec: 2 },
        },
      ]),
    );
    const f = camera(lead.frame(1, { ...parked, altitudeAboveGround: 100, groundSpeedKt: 100 }));
    expect(f.heading).toBeCloseTo(0);
    const dir = createRun(
      take([
        {
          kind: 'path',
          durationSec: 5,
          keys: [
            [5, 5, 5],
            [5, 5, 5],
          ],
          look: { kind: 'direction', pitch: -12, heading: 135 },
        },
      ]),
    );
    const d = camera(dir.frame(1, parked));
    expect(d.pitch).toBe(-12);
    expect(d.heading).toBe(135);
  });

  it('holds each shot of a held take for the hold time, clamped', () => {
    const cuts = preset('fixed-cuts');
    expect(takeDurationSec(cuts)).toBe(42);
    expect(takeDurationSec(cuts, 3)).toBe(21);
    expect(takeDurationSec(cuts, 100)).toBe(7 * 30);
    expect(takeDurationSec(preset('gate-orbit'), 3)).toBe(24);
    const run = createRun(cuts, { holdSec: 3 });
    expect(camera(run.frame(3.5, { ...parked, altitudeAboveGround: 500 })).shot).toBe(1);
  });

  it('plays the aircraft views of a view shot', () => {
    const run = createRun(preset('seats-and-windows'), { holdSec: 2 });
    expect(run.frame(0, parked)).toEqual({
      kind: 'view',
      shot: 0,
      view: { type: 'pilot', index: 1 },
    });
    expect(run.frame(2.1, parked)).toEqual({
      kind: 'view',
      shot: 1,
      view: { type: 'pilot', index: 4 },
    });
  });

  it('cuts through the aircraft’s own outside cameras, by what they show', () => {
    const cams = preset('exterior-cams');
    expect(takeDurationSec(cams)).toBe(6 * 6);
    expect(cams.when).toEqual({});
    expect(cams.shots.map((s) => (s.kind === 'view' ? s.view.role : s.kind))).toEqual([
      'tail',
      'wing-left',
      'engine-left',
      'belly',
      'engine-right',
      'wing-right',
    ]);
    const run = createRun(cams, { holdSec: 2 });
    expect(run.frame(0, parked)).toEqual({
      kind: 'view',
      shot: 0,
      view: { type: 'fixed', index: 0 },
    });
    expect(run.frame(10.5, parked)).toEqual({
      kind: 'view',
      shot: 5,
      view: { type: 'fixed', index: 2 },
    });
    expect(run.frame(12.1, parked)).toBeNull();
  });
});

describe('presets', () => {
  it('have unique ids', () => {
    expect(new Set(PRESETS.map((t) => t.id)).size).toBe(PRESETS.length);
  });

  it.each(PRESETS.filter((t) => t.shots.every((s) => s.kind !== 'view')).map((t) => [t.id, t]))(
    '%s stays within the LOD distance and above the ground',
    (_id, t) => {
      const air = t.when.onGround === false || t.when.onGround === undefined;
      const pose: Pose = air
        ? { ...parked, altitudeAboveGround: 2000, groundSpeedKt: 250 }
        : { ...parked, groundSpeedKt: t.when.minGroundSpeedKt ?? 0 };
      for (const holdSec of [2, 30]) {
        const run = createRun(t, { holdSec });
        for (let s = 0; s < run.durationSec; s += 0.25) {
          const f = run.frame(s, pose);
          if (!f) continue;
          const c = camera(f);
          expect(length3(c.position)).toBeLessThanOrEqual(DEFAULT_MAX_DISTANCE_M + 1e-6);
          expect(c.position[1]).toBeGreaterThanOrEqual(
            -pose.altitudeAboveGround + MIN_ABOVE_GROUND_M - 1e-9,
          );
          expect(c.heading).toBeGreaterThanOrEqual(-180);
          expect(c.heading).toBeLessThanOrEqual(180);
        }
      }
    },
  );
});

describe('points of interest', () => {
  // Made on an A320: a camera 4 m out and 6 m ahead of its left engine, looking at it.
  const engine1: [number, number, number] = [-5.75, -1.5, 3];
  const nearEngine = take(
    [
      {
        kind: 'path',
        durationSec: 4,
        ease: 'linear',
        near: 'engine1',
        keys: [
          [-9.75, -1.5, 9],
          [-9.75, -1.5, 9],
        ],
        look: { kind: 'target', point: engine1 },
      },
    ],
    {
      fit: {
        wingspanM: 36,
        lengthM: 38,
        noseM: 18,
        scaleBy: 'wingspan',
        points: { engine1, engine2: [5.75, -1.5, 3] },
      },
    },
  );
  const high: Pose = { ...parked, altitudeAboveGround: 30 };

  it('keeps a shot near the engine on another aircraft, offset scaled', () => {
    // A single with its engine in the nose, half the size.
    const aircraft = {
      wingspanM: 18,
      lengthM: 19,
      noseM: 9,
      points: { engine1: [0, 0.5, 8] as [number, number, number] },
    };
    const f = camera(createRun(nearEngine, { aircraft }).frame(1, high));
    expect(f.position[0]).toBeCloseTo(0 - 4 * 0.5);
    expect(f.position[1]).toBeCloseTo(0.5);
    expect(f.position[2]).toBeCloseTo(8 + 6 * 0.5);
    // Still looking at the engine.
    const at = lookAt(f.position, [0, 0.5, 8]);
    expect(f.heading).toBeCloseTo(at.heading);
    expect(f.pitch).toBeCloseTo(at.pitch);
  });

  it('falls back to the fit when either aircraft lacks the point, or the take plays as made', () => {
    const aircraft = { wingspanM: 18, lengthM: 19, noseM: 9 };
    const plain = camera(createRun(nearEngine, { aircraft }).frame(1, high));
    // Across by the wingspans: -9.75 × 0.5.
    expect(plain.position[0]).toBeCloseTo(-4.875);
    const asMade = take(nearEngine.shots, { fit: { ...nearEngine.fit, scaleBy: 'none' } });
    const withEngine = {
      ...aircraft,
      points: { engine1: [0, 0.5, 8] as [number, number, number] },
    };
    expect(
      camera(createRun(asMade, { aircraft: withEngine }).frame(1, high)).position[0],
    ).toBeCloseTo(-9.75);
    const unmarked = take(nearEngine.shots, {
      fit: { wingspanM: 36, lengthM: 38, noseM: 18, scaleBy: 'wingspan' },
    });
    expect(
      camera(createRun(unmarked, { aircraft: withEngine }).frame(1, high)).position[0],
    ).toBeCloseTo(-4.875);
  });
});
