import {
  createRun,
  takeDurationSec,
  type AircraftSize,
  type Frame,
  type RunOptions,
} from './evaluator.ts';
import { EARTH_RADIUS_M, KT, RAD, toWorld, type Pose, type Vec3 } from './geometry.ts';
import { PRESETS } from './presets.ts';
import { FORMAT_VERSION, TAKE_FORMAT, type Take } from './schema.ts';

/**
 * Golden vectors: takes played along scripted aircraft motions by this (reference) evaluator. The
 * C++ runtime replays the same poses and must give the same frames (wasm/tests). Regenerate with
 * `pnpm golden` after changing the evaluator or the presets; a test fails while they are stale.
 */
export interface GoldenSample {
  readonly t: number;
  readonly pose: Pose;
  readonly frame: Frame | null;
}

export interface GoldenCase {
  readonly name: string;
  readonly take: Take;
  readonly options: RunOptions;
  readonly samples: readonly GoldenSample[];
}

export interface GoldenFile {
  readonly comment: string;
  /** Largest allowed difference, metres or degrees. */
  readonly tolerance: number;
  readonly cases: readonly GoldenCase[];
}

/** How the aircraft moves during a case. */
interface Motion {
  readonly groundSpeedKt: number;
  readonly turnDegPerSec: number;
  readonly agl: number;
  readonly climbMps: number;
  /** Degrees, nose up and right wing down: level when absent. */
  readonly pitch?: number;
  readonly bank?: number;
}

const START = { latitude: 37.6188, longitude: -122.375, altitude: 4, heading: 284 } as const;

const MOTIONS = {
  parked: { groundSpeedKt: 0, turnDegPerSec: 0, agl: 3.1, climbMps: 0 },
  taxi: { groundSpeedKt: 15, turnDegPerSec: 2, agl: 3.1, climbMps: 0 },
  takeoff: { groundSpeedKt: 120, turnDegPerSec: 0, agl: 3.1, climbMps: 0 },
  tailwheel: { groundSpeedKt: 20, turnDegPerSec: 0, agl: 2.5, climbMps: 0, pitch: 10, bank: -4 },
  climbingTurn: {
    groundSpeedKt: 120,
    turnDegPerSec: 4,
    agl: 600,
    climbMps: 6,
    pitch: 12,
    bank: 25,
  },
  cruise: { groundSpeedKt: 280, turnDegPerSec: 1.5, agl: 3000, climbMps: 5 },
} as const satisfies Readonly<Record<string, Motion>>;

/** The motion a take is tested with: what its `when` allows. */
function motionFor(take: Take): Motion {
  const { onGround, minGroundSpeedKt = 0, maxGroundSpeedKt = Infinity } = take.when;
  if (onGround === false || onGround === undefined) return MOTIONS.cruise;
  if (maxGroundSpeedKt <= 2) return MOTIONS.parked;
  if (minGroundSpeedKt >= 30) return MOTIONS.takeoff;
  return MOTIONS.taxi;
}

const round = (v: number): number => Math.round(v * 1e6) / 1e6;

/** The pose `t` seconds in, integrated in 10 ms steps (deterministic). */
function poseStream(
  motion: Motion,
  times: readonly number[],
): { readonly t: number; readonly pose: Pose }[] {
  const poses: { readonly t: number; readonly pose: Pose }[] = [];
  let lat = START.latitude;
  let lon = START.longitude;
  let heading = START.heading;
  let elapsed = 0;
  const step = 0.01;
  const speed = motion.groundSpeedKt * KT;
  for (const t of times) {
    while (elapsed + step <= t + 1e-9) {
      const h = heading * RAD;
      lat += (speed * Math.cos(h) * step) / EARTH_RADIUS_M / RAD;
      lon += (speed * Math.sin(h) * step) / (EARTH_RADIUS_M * Math.cos(lat * RAD)) / RAD;
      heading = (heading + motion.turnDegPerSec * step + 360) % 360;
      elapsed += step;
    }
    poses.push({
      t,
      pose: {
        latitude: round(lat),
        longitude: round(lon),
        altitude: round(START.altitude + motion.agl + motion.climbMps * t),
        altitudeAboveGround: round(motion.agl + motion.climbMps * t),
        heading: round(heading),
        groundSpeedKt: motion.groundSpeedKt,
        ...(motion.pitch === undefined ? {} : { pitch: motion.pitch }),
        ...(motion.bank === undefined ? {} : { bank: motion.bank }),
      },
    });
  }
  return poses;
}

/** Sample times: every 0.37 s (off the shot boundaries), plus just past the end. */
function sampleTimes(durationSec: number): number[] {
  const times: number[] = [];
  for (let t = 0; t < durationSec + 0.5; t += 0.37) times.push(round(t));
  return times;
}

const roundFrame = (frame: Frame | null): Frame | null => {
  if (frame?.kind !== 'camera') return frame;
  const [x, y, z] = frame.position;
  return {
    kind: 'camera',
    shot: frame.shot,
    position: [round(x), round(y), round(z)],
    pitch: round(frame.pitch),
    bank: round(frame.bank),
    heading: round(frame.heading),
  };
};

function goldenCase(
  name: string,
  take: Take,
  options: RunOptions,
  motion = motionFor(take),
): GoldenCase {
  const run = createRun(take, options);
  const times = sampleTimes(takeDurationSec(take, options.holdSec));
  const samples = poseStream(motion, times).map(({ t, pose }) => ({
    t,
    pose,
    frame: roundFrame(run.frame(t, pose)),
  }));
  return { name, take, options, samples };
}

const crafted = (id: string, shots: Take['shots'], extra: Partial<Take> = {}): Take => ({
  format: TAKE_FORMAT,
  version: FORMAT_VERSION,
  id,
  title: id,
  when: {},
  fit: { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5, scaleBy: 'wingspan' },
  shots,
  ...extra,
});

/** A place `[right, up, ahead]` metres from where a motion starts, as a world shot gives it. */
function placeFrom(
  motion: Motion,
  at: Vec3,
): { latitude: number; longitude: number; altitude: number } {
  const start = { ...START, altitude: START.altitude + motion.agl };
  const p = toWorld({ ...start, altitudeAboveGround: motion.agl, groundSpeedKt: 0 }, at);
  return {
    latitude: Math.round(p.latitude * 1e8) / 1e8,
    longitude: Math.round(p.longitude * 1e8) / 1e8,
    altitude: round(p.altitude),
  };
}

const CESSNA_FIT = { wingspanM: 11, lengthM: 8.3, noseM: 2.4 } as const;
const CESSNA: AircraftSize = CESSNA_FIT;
/** A light aircraft whose length is not known: it follows the wingspans along too. */
const WINGSPAN_ONLY: AircraftSize = { wingspanM: 8.5 };
const B747: AircraftSize = { wingspanM: 68.4, lengthM: 76.3, noseM: 35 };

/** Every case: each preset as made, plus crafted ones for what presets don't exercise. */
export function goldenCases(): GoldenCase[] {
  const cases = PRESETS.map((take) => goldenCase(take.id, take, {}));
  const walk = PRESETS.find((t) => t.id === 'walk-around');
  const roadside = PRESETS.find((t) => t.id === 'taxi-roadside');
  const cuts = PRESETS.find((t) => t.id === 'fixed-cuts');
  if (walk) cases.push(goldenCase('walk-around on a Cessna', walk, { aircraft: CESSNA }));
  if (roadside)
    cases.push(goldenCase('roadside on a 747', roadside, { aircraft: B747, maxDistanceM: 90 }));
  if (cuts) cases.push(goldenCase('fixed cuts held 3 s', cuts, { holdSec: 3 }));
  const orbit = PRESETS.find((t) => t.id === 'gate-orbit');
  if (orbit)
    cases.push(goldenCase('gate orbit, wingspan only', orbit, { aircraft: WINGSPAN_ONLY }));
  cases.push(
    goldenCase(
      'eases, lead and direction',
      crafted('eases', [
        { kind: 'orbit', durationSec: 4, ease: 'in', radius: 30, height: 4, fromDeg: 0, toDeg: 90 },
        {
          kind: 'orbit',
          durationSec: 4,
          ease: 'out',
          radius: 30,
          height: 4,
          fromDeg: 90,
          toDeg: 180,
          look: { kind: 'target', point: [0, 1, 10], leadSec: 2 },
        },
        {
          kind: 'path',
          durationSec: 3,
          ease: 'linear',
          keys: [
            [5, 2, 5],
            [6, 3, 0],
          ],
          look: { kind: 'direction', pitch: -10, heading: 170 },
        },
      ]),
      {},
      MOTIONS.taxi,
    ),
    goldenCase(
      'scaled by length, under the ground floor',
      crafted(
        'length',
        [
          {
            kind: 'path',
            durationSec: 5,
            keys: [
              [10, -8, 10],
              [12, -6, -10],
              [10, 2, -20],
            ],
          },
          {
            kind: 'fixed',
            durationSec: 5,
            anchor: { aheadSec: 4, side: -15, up: 3, aboveGround: false },
          },
        ],
        { fit: { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5, scaleBy: 'length' } },
      ),
      { aircraft: B747, minAboveGroundM: 2 },
      MOTIONS.taxi,
    ),
    goldenCase(
      'a fixed camera laid out past the ring',
      crafted(
        'past-ring',
        [
          {
            kind: 'fixed',
            durationSec: 13,
            anchor: { aheadSec: 6, side: -14, up: 2.2, aboveGround: true },
          },
        ],
        { fit: { ...CESSNA_FIT, scaleBy: 'wingspan' } },
      ),
      { aircraft: { wingspanM: 35.8, lengthM: 40.4, noseM: 15.6 }, maxDistanceM: 30 },
      MOTIONS.taxi,
    ),
    goldenCase(
      'nose up and banked: fixed cameras stay put, the rest rides along',
      crafted('attitude', [
        {
          kind: 'fixed',
          durationSec: 6,
          anchor: { aheadSec: 2, side: 14, up: 2.2, aboveGround: true },
        },
        { kind: 'orbit', durationSec: 2, radius: 30, height: 4, fromDeg: 150, toDeg: 180 },
      ]),
      { aircraft: CESSNA },
      MOTIONS.tailwheel,
    ),
    goldenCase(
      'level: a straight horizon in a climbing turn, then riding along',
      crafted('level', [
        {
          kind: 'orbit',
          durationSec: 5,
          radius: 40,
          height: 6,
          fromDeg: 200,
          toDeg: 400,
          level: true,
          look: { kind: 'target', point: [0, 1, 12] },
        },
        {
          kind: 'path',
          durationSec: 4,
          level: true,
          keys: [
            [-25, 4, -30],
            [-20, 8, 10],
            [10, 6, 35],
          ],
          look: { kind: 'target', point: [2, 0, 4], leadSec: 0.2 },
        },
        {
          kind: 'path',
          durationSec: 3,
          level: true,
          keys: [
            [0, 5, -40],
            [5, 7, -45],
          ],
          look: { kind: 'direction', pitch: -8, heading: 20 },
        },
        { kind: 'orbit', durationSec: 3, radius: 40, height: 6, fromDeg: 180, toDeg: 260 },
      ]),
      { aircraft: B747 },
      MOTIONS.climbingTurn,
    ),
    goldenCase(
      'level near an engine that the bank has moved',
      crafted(
        'level-engine',
        [
          {
            kind: 'path',
            durationSec: 4,
            near: 'engine2',
            level: true,
            keys: [
              [8, -1, 10],
              [12, 1, 16],
            ],
            look: { kind: 'target', point: [5.75, -1.5, 3] },
          },
        ],
        {
          fit: {
            wingspanM: 35.8,
            lengthM: 37.6,
            noseM: 17.5,
            scaleBy: 'wingspan',
            points: { engine2: [5.75, -1.5, 3] },
          },
        },
      ),
      { aircraft: { ...B747, points: { engine2: [11.7, -2.4, 6] } } },
      MOTIONS.climbingTurn,
    ),
    goldenCase(
      'walk-around on a tailwheel aircraft: from the ground, not from its axis',
      crafted('tailwheel-walk', [
        {
          kind: 'path',
          durationSec: 6,
          fromGround: true,
          keys: [
            [-6, 1.7, -14],
            [0, 1.7, -18],
            [6, 1.7, -14],
          ],
          look: { kind: 'target', point: [0, 2, 0] },
        },
      ]),
      { aircraft: CESSNA },
      { ...MOTIONS.tailwheel, groundSpeedKt: 0 },
    ),
    goldenCase(
      'world: the aircraft goes by and leaves the range',
      crafted('world', [
        {
          kind: 'world',
          durationSec: 10,
          at: placeFrom(MOTIONS.tailwheel, [22, 0.5, 25]),
          rangeM: 60,
          look: { kind: 'target', point: [0, 0.5, 4] },
        },
      ]),
      { aircraft: CESSNA },
      MOTIONS.tailwheel,
    ),
    goldenCase(
      'world: a true heading, whatever the aircraft does',
      crafted('world-direction', [
        {
          kind: 'world',
          durationSec: 5,
          at: placeFrom(MOTIONS.climbingTurn, [-60, 20, 300]),
          rangeM: 1000,
          look: { kind: 'direction', pitch: 5, heading: 120 },
        },
      ]),
      {},
      MOTIONS.climbingTurn,
    ),
    goldenCase(
      'world: out of range after another shot, and reached by the aircraft',
      crafted('world-far', [
        { kind: 'orbit', durationSec: 2, radius: 40, height: 6, fromDeg: 0, toDeg: 30 },
        {
          kind: 'world',
          durationSec: 4,
          at: placeFrom(MOTIONS.taxi, [2, 0, 50]),
          rangeM: 100,
        },
        {
          kind: 'world',
          durationSec: 3,
          at: placeFrom(MOTIONS.taxi, [0, 2, 900]),
          rangeM: 200,
        },
      ]),
      {},
      MOTIONS.taxi,
    ),
    goldenCase(
      'near the engines, on a single',
      crafted(
        'engines',
        [
          {
            kind: 'path',
            durationSec: 4,
            near: 'engine1',
            keys: [
              [-9, -1, 10],
              [-12, 1, 16],
            ],
            look: { kind: 'target', point: [-5.75, -1.5, 3] },
          },
          {
            kind: 'path',
            durationSec: 3,
            near: 'engine2',
            keys: [
              [9, -1, 10],
              [12, 1, 16],
            ],
            look: { kind: 'target', point: [5.75, -1.5, 3] },
          },
          {
            kind: 'path',
            durationSec: 3,
            near: 'engine1',
            fromGround: true,
            keys: [
              [-7, 1.7, 6],
              [-5, 1.7, 8],
            ],
            look: { kind: 'target', point: [-5.75, -1.5, 3] },
          },
        ],
        {
          fit: {
            wingspanM: 35.8,
            lengthM: 37.6,
            noseM: 17.5,
            scaleBy: 'wingspan',
            points: { engine1: [-5.75, -1.5, 3], engine2: [5.75, -1.5, 3] },
          },
        },
      ),
      { aircraft: { ...CESSNA, points: { engine1: [0, 0.1, 2.07] } } },
    ),
    goldenCase(
      'near the gear, on a single',
      crafted(
        'gear',
        [
          {
            kind: 'path',
            durationSec: 4,
            near: 'gearNose',
            keys: [
              [-7, -1, 20],
              [-7, -1, 9],
            ],
            look: { kind: 'target', point: [0, -2, 12] },
          },
          {
            kind: 'path',
            durationSec: 3,
            near: 'gearRight',
            keys: [
              [8, -1.5, -8],
              [6, -1.5, -4],
            ],
            look: { kind: 'target', point: [4.25, -2.2, -0.2] },
          },
          {
            // The single's left wheel is not known: this one fits like any other shot.
            kind: 'path',
            durationSec: 3,
            near: 'gearLeft',
            keys: [
              [-8, -1.5, -8],
              [-6, -1.5, -4],
            ],
          },
        ],
        {
          fit: {
            wingspanM: 35.8,
            lengthM: 37.6,
            noseM: 17.5,
            scaleBy: 'wingspan',
            points: {
              gearNose: [0, -2.9, 12.3],
              gearLeft: [-4.25, -3, -0.2],
              gearRight: [4.25, -3, -0.2],
            },
          },
        },
      ),
      {
        aircraft: {
          ...CESSNA,
          points: { gearNose: [0, -1.31, 1.34], gearRight: [1.28, -1.2, -0.46] },
        },
      },
      MOTIONS.cruise,
    ),
    goldenCase(
      'views and moves mixed',
      crafted('mixed', [
        { kind: 'view', durationSec: 2, view: { type: 'pilot', index: 1 } },
        { kind: 'orbit', durationSec: 3, radius: 40, height: 6, fromDeg: -30, toDeg: 30 },
        { kind: 'view', durationSec: 2, view: { type: 'externalQuickview', index: 3 } },
      ]),
      {},
      MOTIONS.cruise,
    ),
  );
  return cases;
}

export function goldenFile(): GoldenFile {
  return {
    comment:
      'Generated by packages/take-format/scripts/golden.ts (pnpm golden). Do not edit by hand.',
    tolerance: 1e-3,
    cases: goldenCases(),
  };
}
