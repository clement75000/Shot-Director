import type { Vec3 } from './geometry.ts';
import {
  FORMAT_VERSION,
  TAKE_FORMAT,
  type CameraViewType,
  type Look,
  type Shot,
  type Take,
  type ViewRole,
} from './schema.ts';

/**
 * The starter library: the 20 camera plans Remote-Cockpit flew live on the FlyByWire A32NX
 * (ADR-0024 there), as takes, and shots modelled on air-to-air showcase videos. They were made on
 * an A320 (wingspan 35.8 m, length 37.6 m) and scale to the aircraft flown now. Not measured live
 * yet, from A320 drawings: nose tip about 17.5 m ahead of the reference point, tail cone 20 m
 * behind, engine intakes 5.7 m out and 3 m ahead, main gear 3.8 m out, wing tips 18 m.
 */
const A320 = { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5 } as const;

type PresetInput = Omit<Take, 'format' | 'version' | 'fit' | 'author' | 'license'> & {
  readonly scaleBy?: Take['fit']['scaleBy'];
};

const preset = ({ scaleBy = 'wingspan', ...rest }: PresetInput): Take => ({
  format: TAKE_FORMAT,
  version: FORMAT_VERSION,
  ...rest,
  author: 'Shot Director',
  license: 'CC0-1.0',
  fit: { ...A320, scaleBy },
});

/** A person's eye above the ground, for the walk-around. */
const EYE_M = 1.7;

/** One leg of the walk-around: through `points` (x, z) at eye height, looking at `look`. */
const walk = (
  durationSec: number,
  points: readonly (readonly [x: number, z: number])[],
  look: Vec3,
): Shot => ({
  kind: 'path',
  durationSec,
  fromGround: true,
  keys: points.map(([x, z]) => [x, EYE_M, z] as [number, number, number]),
  look: { kind: 'target', point: [...look] },
});

/** A still camera held for the take's hold time. */
const still = (at: Vec3, target: Vec3): Shot => ({
  kind: 'path',
  durationSec: 6,
  keys: [[...at], [...at]],
  look: { kind: 'target', point: [...target] },
});

const target = ([x, y, z]: Vec3): Look => ({ kind: 'target', point: [x, y, z] });

/**
 * Shots of what only an airliner like the A320 has (engines under a low wing): elsewhere they would
 * look at empty air. Its other takes fit any aircraft.
 */
const A320_FAMILY = ['A19N', 'A20N', 'A21N', 'A319', 'A320', 'A321'];
/** One of the aircraft's own views, by what it shows (and its index on the A32NX). */
const role = (r: ViewRole, type: CameraViewType, index: number): Shot => ({
  kind: 'view',
  durationSec: 6,
  view: { type, index, role: r },
});

export const PRESETS: readonly Take[] = [
  preset({
    id: 'walk-around',
    title: 'Walk-around',
    description:
      'The pre-flight check on foot: nose, left engine, wing and gear, tail, then the right side back to the nose.',
    tags: ['ground', 'parked'],
    when: { onGround: true, maxGroundSpeedKt: 2, aircraft: [...A320_FAMILY] },
    shots: [
      walk(
        6,
        [
          [-4, 27],
          [-2.5, 21],
        ],
        [0, 2.8, 17],
      ),
      walk(
        6,
        [
          [-2.5, 21],
          [-3, 14],
        ],
        [0, 0.8, 11],
      ),
      walk(
        7,
        [
          [-3, 14],
          [-6, 9],
        ],
        [-5.7, 1.6, 3],
      ),
      walk(
        8,
        [
          [-6, 9],
          [-12, 5],
          [-19, 0],
        ],
        [-17, 4, -6],
      ),
      walk(
        8,
        [
          [-19, 0],
          [-20, -9],
          [-10, -8],
        ],
        [-6, 3.5, -5],
      ),
      walk(
        5,
        [
          [-10, -8],
          [-6, -3],
        ],
        [-3.8, 1, -1.5],
      ),
      walk(
        8,
        [
          [-6, -3],
          [-6, -14],
          [-3, -24],
        ],
        [0, 5, -19],
      ),
      walk(
        6,
        [
          [-3, -24],
          [0, -26],
          [3, -24],
        ],
        [0, 3, -20],
      ),
      walk(
        8,
        [
          [3, -24],
          [6, -14],
          [6, -3],
        ],
        [3.8, 1, -1.5],
      ),
      walk(
        8,
        [
          [6, -3],
          [10, -8],
          [20, -9],
          [19, 0],
        ],
        [17, 4, -6],
      ),
      walk(
        8,
        [
          [19, 0],
          [12, 5],
          [6, 9],
        ],
        [5.7, 1.6, 3],
      ),
      walk(
        7,
        [
          [6, 9],
          [3, 14],
          [3, 24],
        ],
        [0, 2.8, 17],
      ),
    ],
  }),
  preset({
    id: 'gate-orbit',
    title: 'Gate orbit',
    description: 'A slow full turn around the parked aircraft, 38 m out, 5 m up.',
    tags: ['ground', 'parked'],
    when: { onGround: true, maxGroundSpeedKt: 2 },
    shots: [
      {
        kind: 'orbit',
        durationSec: 24,
        radius: 38,
        height: 5,
        fromDeg: 150,
        toDeg: 510,
        look: target([0, 1, 0]),
      },
    ],
  }),
  preset({
    id: 'crane-reveal',
    title: 'Crane reveal',
    description: 'Rises from behind the tail to high above the nose, revealing the apron.',
    tags: ['ground', 'parked'],
    when: { onGround: true, maxGroundSpeedKt: 2 },
    shots: [
      {
        kind: 'path',
        durationSec: 16,
        keys: [
          [6, 3, -45],
          [10, 20, -25],
          [6, 48, 10],
        ],
        look: target([0, 0, 2]),
      },
    ],
  }),
  preset({
    id: 'taxi-roadside',
    title: 'Taxiway roadside',
    description: 'A low camera beside the taxiway: the aircraft rolls past it, 24 m away.',
    tags: ['ground', 'taxi'],
    when: { onGround: true, minGroundSpeedKt: 6, maxGroundSpeedKt: 30 },
    shots: [
      {
        kind: 'fixed',
        durationSec: 14,
        // 6 m past an A320's wingtip: at 20 m a gentle turn towards it brought the wing over it.
        anchor: { ahead: 40, side: 24, up: 1.6, aboveGround: true },
        look: target([0, 2, 0]),
      },
    ],
  }),
  preset({
    id: 'taxi-follow',
    title: 'Taxi follow',
    description: 'Follows low behind the left wing, sliding round to the tail.',
    tags: ['ground', 'taxi'],
    when: { onGround: true, minGroundSpeedKt: 4 },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        keys: [
          [-24, 3, -6],
          [-18, 4, -32],
          [0, 5, -48],
        ],
        look: target([0, 1, 6]),
      },
    ],
  }),
  preset({
    id: 'taxi-profile',
    title: 'Taxi profile',
    description: 'Low beside the left side, keeping pace: the whole aircraft in profile.',
    tags: ['ground', 'taxi'],
    when: { onGround: true, minGroundSpeedKt: 4 },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        fromGround: true,
        keys: [
          [-32, 1.5, 8],
          [-30, 1.5, -6],
        ],
        look: target([0, 2.5, 0]),
      },
    ],
  }),
  preset({
    id: 'nose-gear',
    title: 'Nose gear',
    description: 'Low beside the nose wheel, sliding from ahead of the nose back along it.',
    tags: ['ground', 'detail'],
    when: { onGround: true, maxGroundSpeedKt: 30 },
    shots: [
      {
        kind: 'path',
        durationSec: 12,
        keys: [
          [-7, -1, 20],
          [-6, -1.5, 15],
          [-7, -1, 9],
        ],
        look: target([0, -2, 11]),
      },
    ],
  }),
  preset({
    id: 'engine',
    title: 'Engine',
    description: 'In front of the left engine, slowly drawing back to show it with the wing.',
    tags: ['ground', 'detail', 'parked'],
    when: { onGround: true, maxGroundSpeedKt: 2, aircraft: [...A320_FAMILY] },
    shots: [
      {
        kind: 'path',
        durationSec: 12,
        keys: [
          [-4, -0.5, 13],
          [-7, 0, 14],
          [-11, 1, 12],
        ],
        look: target([-5.7, -1.2, 3]),
      },
    ],
  }),
  preset({
    id: 'high-arc',
    title: 'High arc',
    description: 'High over the apron, 38 m out and 30 m up, arcing round the nose.',
    tags: ['ground', 'parked'],
    when: { onGround: true, maxGroundSpeedKt: 2 },
    shots: [
      {
        kind: 'orbit',
        durationSec: 18,
        radius: 38,
        height: 30,
        fromDeg: -70,
        toDeg: 70,
        look: target([0, 0, 0]),
      },
    ],
  }),
  preset({
    id: 'takeoff-chase',
    title: 'Take-off',
    description: 'Low behind the left wing on the take-off roll, closing in to the engine.',
    tags: ['ground', 'takeoff'],
    when: { onGround: true, minGroundSpeedKt: 30 },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        ease: 'linear',
        keys: [
          [-26, 1, -30],
          [-20, 1, -18],
          [-16, 1.5, -6],
        ],
        look: target([0, 1, 10]),
      },
    ],
  }),
  preset({
    id: 'high-orbit',
    title: 'High orbit',
    description: 'A slow 150° arc from behind the right wing round the nose, 50 m out.',
    tags: ['air'],
    when: { onGround: false },
    shots: [{ kind: 'orbit', durationSec: 20, radius: 50, height: 10, fromDeg: 140, toDeg: -10 }],
  }),
  preset({
    id: 'wing-view',
    title: 'Wing view',
    description: 'A window-seat look at the left wing and engine, slowly drifting aft.',
    tags: ['air', 'detail'],
    when: { onGround: false, aircraft: [...A320_FAMILY] },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        ease: 'linear',
        // Measured live on the A32NX when the module still guessed its eyepoint, 1.17 m too low:
        // the camera grazed the wing below 3 m then, so these keys clear it by about 1.5 m now.
        keys: [
          [-3, 3.4, 2],
          [-3, 3.6, -1],
          [-3, 3.8, -4],
        ],
        look: target([-17, 0, -6]),
      },
    ],
  }),
  preset({
    id: 'head-on-pass',
    title: 'Head-on pass',
    description: 'Starts ahead and below the nose: the aircraft overtakes the camera.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        ease: 'linear',
        keys: [
          [-20, -6, 48],
          [-24, -3, 5],
          [-20, 2, -48],
        ],
      },
    ],
  }),
  preset({
    id: 'air-flyby',
    title: 'Air flyby',
    description: 'A camera ahead and to the left, drifting back: the aircraft overtakes it.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 12,
        ease: 'linear',
        keys: [
          [-35, 8, 40],
          [-30, 6, 0],
          [-35, 4, -40],
        ],
      },
    ],
  }),
  preset({
    id: 'tail-chase',
    title: 'Tail chase',
    description: 'Behind and above the tail, easing closer.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        keys: [
          [6, 12, -52],
          [4, 8, -38],
          [3, 5, -26],
        ],
        look: target([0, 0, 8]),
      },
    ],
  }),
  preset({
    id: 'side-arc',
    title: 'Side arc',
    description: 'A wide arc from abeam the left wing round towards the nose.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'orbit',
        durationSec: 14,
        radius: 50,
        height: -4,
        fromDeg: -100,
        toDeg: -35,
        look: target([0, -1, 2]),
      },
    ],
  }),
  preset({
    id: 'gear-belly',
    title: 'Gear and belly',
    description: 'Below the main gear, sliding back under the belly to the tail.',
    tags: ['air', 'detail'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 12,
        keys: [
          [-9, -19, 24],
          [-7, -17, 0],
          [-5, -13, -32],
        ],
        look: target([0, -2, -2]),
      },
    ],
  }),
  preset({
    id: 'low-hang',
    title: 'Low hang',
    description: 'A camera below the flight path ahead and to the right: the aircraft passes over.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 12,
        ease: 'linear',
        keys: [
          [30, -25, 35],
          [25, -22, 0],
          [30, -20, -35],
        ],
      },
    ],
  }),
  // Air-to-air shots from a showcase video: the camera locked to the aircraft and drifting slowly.
  // The video holds them from 150–300 m on a long lens; within the LOD distance they are framed
  // closer instead.
  preset({
    id: 'front-quarter',
    title: 'Front quarter',
    description: 'Above the left side of the nose, slowly drifting closer and higher.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        keys: [
          [-20, 6, 30],
          [-18, 8, 27],
        ],
        look: target([0, 0, 2]),
      },
    ],
  }),
  preset({
    id: 'rear-quarter',
    title: 'Rear quarter',
    description: 'Held behind the left wing, a little low, as the aircraft flies on.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        keys: [
          [-26, -2, -30],
          [-24, 0, -27],
        ],
        look: target([0, 2, -4]),
      },
    ],
  }),
  preset({
    id: 'slow-overtake',
    title: 'Slow overtake',
    description: 'Ahead of the right wing: the aircraft slowly overtakes, ending wing-first.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 16,
        keys: [
          [30, 2, 35],
          [36, 3, 4],
          [22, 5, -24],
        ],
        look: target([4, 0, 0]),
      },
    ],
  }),
  preset({
    id: 'head-on',
    title: 'Head-on',
    description: 'Straight ahead of the aircraft, then a cut to its nose close up.',
    tags: ['air', 'cuts'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 8,
        keys: [
          [2, 1, 50],
          [2, 0, 46],
        ],
        look: target([0, 0, 0]),
      },
      {
        kind: 'path',
        durationSec: 8,
        keys: [
          [5, -1, 31],
          [-4, -2, 29],
        ],
        look: target([0, 0, 13]),
      },
    ],
  }),
  preset({
    id: 'main-gear',
    title: 'Main gear',
    description: 'Under the left wing behind the main gear, looking forward: best gear down.',
    tags: ['air', 'detail'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 10,
        keys: [
          [-7, -4.5, -9],
          [-6.5, -4.8, -5],
        ],
        look: target([-2, -2.5, 8]),
      },
    ],
  }),
  preset({
    id: 'low-chase',
    title: 'Low chase',
    description: 'Low behind and below the tail, looking forward along the belly.',
    tags: ['air'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 12,
        keys: [
          [-6, -10, -42],
          [-9, -7, -30],
        ],
        look: target([0, -1, 6]),
      },
    ],
  }),
  preset({
    id: 'fuselage-dolly',
    title: 'Fuselage dolly',
    description: 'Along the right side from over the wing to behind the cockpit, looking ahead.',
    tags: ['air', 'approach'],
    when: { onGround: false },
    shots: [
      {
        kind: 'path',
        durationSec: 14,
        keys: [
          [7, 3.5, -8],
          [5, 4.5, 2],
          [2.5, 5.5, 8],
        ],
        // Ahead and a little down: the nose low in the frame, on final the runway beyond it.
        look: target([0, -2, 45]),
      },
    ],
  }),
  preset({
    id: 'fixed-cuts',
    title: 'Fixed cuts',
    description: 'Seven still cameras around the aircraft, cutting from one to the next.',
    tags: ['air', 'cuts'],
    holds: true,
    when: { onGround: false },
    shots: [
      still([-14, -3, 32], [0, 0, 2]), // low front quarter
      still([-9, 6, 6], [0, 3, -16]), // over the wing, towards the tail
      still([16, 14, -40], [0, 0, 0]), // high rear quarter
      still([0, -9, -22], [0, -2, 6]), // under the tail, looking forward along the belly
      still([45, 0, 0], [0, 0, 0]), // side profile
      still([0, 40, -4], [0, 0, -2]), // straight down from above
      still([0, -2, 34], [0, 0, 0]), // head-on, just below the nose
    ],
  }),
  preset({
    id: 'seats-and-windows',
    title: 'Seats & windows',
    description: 'The cockpit seats, then a passenger window on each side.',
    tags: ['interior', 'cuts'],
    holds: true,
    when: {},
    // Each view says what it shows: an aircraft plays its own view of it (its view map), or a still
    // camera standing in. The indices are the A32NX's, found live: pilot seats 1 (captain) and 4
    // (first officer), passenger windows 13 (right, over the engine) and 14 (left).
    shots: [
      role('captain', 'pilot', 1),
      role('first-officer', 'pilot', 4),
      role('window-right', 'fixed', 13),
      role('window-left', 'fixed', 14),
      role('captain', 'pilot', 1),
    ],
  }),
  preset({
    id: 'exterior-cams',
    title: 'Exterior cams',
    description:
      'The aircraft’s own outside cameras, tail, wings, engines and belly, cutting from one to the next.',
    tags: ['exterior', 'cuts'],
    holds: true,
    when: {},
    // The A32NX's fixed cameras, found live: 0 on the tail, 1 and 2 on the wings, 3 under the
    // belly, 9 and 12 at the engines.
    shots: [
      role('tail', 'fixed', 0),
      role('wing-left', 'fixed', 1),
      role('engine-left', 'fixed', 12),
      role('belly', 'fixed', 3),
      role('engine-right', 'fixed', 9),
      role('wing-right', 'fixed', 2),
    ],
  }),
];

export const PRESET_BY_ID: ReadonlyMap<string, Take> = new Map(PRESETS.map((t) => [t.id, t]));
