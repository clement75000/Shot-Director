import { FUSELAGE_RADIUS_OF_SPAN, MIN_FUSELAGE_RADIUS_M } from './evaluator.ts';
import type { Vec3 } from './geometry.ts';
import {
  FORMAT_VERSION,
  TAKE_FORMAT,
  type CameraViewType,
  type Look,
  type PointName,
  type Shot,
  type Take,
  type ViewRole,
} from './schema.ts';
import {
  DEFAULT_SHAPE_SIZE,
  engineOn,
  initialValues,
  shapeTake,
  templateById,
  type ShapeSize,
} from './templates.ts';

/**
 * The starter library: the 20 camera plans Remote-Cockpit flew live on the FlyByWire A32NX
 * (ADR-0024 there), as takes, and shots modelled on air-to-air showcase videos.
 *
 * Each is a recipe: it builds the take for the aircraft flown now, from its size and its points of
 * interest, and records that size as the take's fit, so it plays as built (no fit clamp between a
 * Cessna and a 747). The numbers are those first drawn on an A320 (wingspan 35.8 m, length 37.6
 * m, nose 17.5 m ahead of the reference point), and on an A320 a recipe builds exactly that
 * drawing. Elsewhere, a camera framing the whole aircraft keeps its angle round the middle and its
 * distance in proportion to the aircraft's biggest dimension; a point on the airframe keeps its
 * place across the wingspan and along the length, noses lined up; and the engine shots find the
 * aircraft's own engines.
 */
const A320: ShapeSize = DEFAULT_SHAPE_SIZE;
/** The A320's biggest dimension (its length) and its middle, along its length. */
const A320_BIG = Math.max(A320.wingspanM, A320.lengthM);
const A320_MIDDLE = A320.noseM - A320.lengthM / 2;

/** Keeps files and share codes short: centimetres are plenty for a camera. */
const cm = (v: number): number => Math.round(v * 100) / 100;
const fmt = (v: number): string => String(Math.round(v));

/** Where things go on the aircraft a recipe builds for, from where they were on the A320. */
interface On {
  readonly size: ShapeSize;
  /** A point on or near the airframe: across and up by the wingspan, along by the length. */
  readonly body: (p: Vec3) => [number, number, number];
  /** A camera framing the whole aircraft: round its middle, by its biggest dimension. */
  readonly far: (p: Vec3) => [number, number, number];
  /** A framing distance. */
  readonly d: (m: number) => number;
}

function on(size: ShapeSize): On {
  const across = size.wingspanM / A320.wingspanM;
  const along = size.lengthM / A320.lengthM;
  const framing = Math.max(size.wingspanM, size.lengthM) / A320_BIG;
  const middle = size.noseM - size.lengthM / 2;
  return {
    size,
    body: ([x, y, z]) => [
      cm(x * across),
      cm(y * across),
      cm(size.noseM + (z - A320.noseM) * along),
    ],
    far: ([x, y, z]) => [
      cm(x * framing),
      cm(y * framing),
      cm(middle + (z - A320_MIDDLE) * framing),
    ],
    d: (m) => cm(m * framing),
  };
}

/** Where the A320's gear is in the frame the presets were drawn in. */
const A320_GEAR = { gearNose: [0, -2.9, 12.3], gearLeft: [-4.25, -3, -0.2] } as const;

/** A wheel of the aircraft: where a camera drawn about the A320's goes, and the point it is near. */
function about(
  size: ShapeSize,
  name: keyof typeof A320_GEAR,
): { readonly near: { near?: PointName }; readonly at: On['body'] } {
  const { body } = on(size);
  const flown = size.points?.[name];
  if (!flown) return { near: {}, at: body };
  const across = size.wingspanM / A320.wingspanM;
  const along = size.lengthM / A320.lengthM;
  const drawn = A320_GEAR[name];
  return {
    near: { near: name },
    at: ([x, y, z]) => [
      cm(flown[0] + (x - drawn[0]) * across),
      cm(flown[1] + (y - drawn[1]) * across),
      cm(flown[2] + (z - drawn[2]) * along),
    ],
  };
}

type PresetInput = Omit<Take, 'format' | 'version' | 'fit' | 'author' | 'license'>;

const preset = (size: ShapeSize, input: PresetInput): Take => ({
  format: TAKE_FORMAT,
  version: FORMAT_VERSION,
  ...input,
  author: 'Shot Director',
  license: 'CC0-1.0',
  fit: { ...size, scaleBy: 'wingspan' },
});

/** A still camera held for the take's hold time. */
const still = (at: Vec3, target: Vec3): Shot => ({
  kind: 'path',
  durationSec: 6,
  keys: [[...at], [...at]],
  look: { kind: 'target', point: [...target] },
});

const target = ([x, y, z]: Vec3): Look => ({ kind: 'target', point: [x, y, z] });

/** One of the aircraft's own views, by what it shows (and its index on the A32NX). */
const role = (r: ViewRole, type: CameraViewType, index: number): Shot => ({
  kind: 'view',
  durationSec: 6,
  view: { type, index, role: r },
});

/** A take shaped from a template with its starting values for this aircraft. */
function fromTemplate(
  size: ShapeSize,
  template: 'walkAround' | 'engine',
  input: Pick<Take, 'id' | 'title' | 'description' | 'tags' | 'when'>,
  sliders: Readonly<Record<string, number>> = {},
): Take {
  const t = templateById(template);
  const start = initialValues(t, size);
  const shaped = shapeTake(t, { ...start, sliders: { ...start.sliders, ...sliders } }, size, input);
  return {
    ...shaped,
    ...input,
    tags: [...(input.tags ?? [])],
    author: 'Shot Director',
    license: 'CC0-1.0',
  };
}

/** How far from the fuselage side the wing view's camera stays, at least. */
const WINDOW_CLEAR_M = 0.8;
/** How far above an engine's centre it stays, at least, besides the nacelle's own radius. */
const NACELLE_CLEAR_M = 0.5;
const NACELLE_RADIUS_OF_SPAN = 0.08;

/**
 * A window-seat look at the left wing: beside the fuselage over the wing root, drifting aft,
 * looking out to the wing tip. On the A320, measured live on the A32NX; elsewhere it keeps clear
 * of the fuselage side and above the left engine's nacelle.
 */
function wingView(size: ShapeSize): Shot {
  const at = on(size);
  const radius = Math.max(MIN_FUSELAGE_RADIUS_M, size.wingspanM * FUSELAGE_RADIUS_OF_SPAN);
  const engine = engineOn(size, -1);
  const [ex, ey] = engine.at;
  const overEngine = ex < 0 ? ey + size.wingspanM * NACELLE_RADIUS_OF_SPAN + NACELLE_CLEAR_M : 0;
  const key = (p: Vec3): [number, number, number] => {
    const [x, y, z] = at.body(p);
    return [cm(Math.min(x, -(radius + WINDOW_CLEAR_M))), cm(Math.max(y, overEngine)), z];
  };
  return {
    kind: 'path',
    durationSec: 14,
    ease: 'linear',
    // Measured live on the A32NX when the module still guessed its eyepoint, 1.17 m too low:
    // the camera grazed the wing below 3 m then, so these keys clear it by about 1.5 m now.
    keys: [key([-3, 3.4, 2]), key([-3, 3.6, -1]), key([-3, 3.8, -4])],
    look: target(at.body([-17, 0, -6])),
  };
}

/** The built-in presets, built for this aircraft. */
export function presetsFor(size: ShapeSize): Take[] {
  const { body, far, d } = on(size);
  const noseGear = about(size, 'gearNose');
  const mainGear = about(size, 'gearLeft');
  return [
    fromTemplate(size, 'walkAround', {
      id: 'walk-around',
      title: 'Walk-around',
      description:
        'The pre-flight check on foot: nose, left engine, wing and gear, tail, then the right side back to the nose.',
      tags: ['ground', 'parked'],
      when: { onGround: true, maxGroundSpeedKt: 2 },
    }),
    preset(size, {
      id: 'gate-orbit',
      title: 'Gate orbit',
      description: `A slow full turn around the parked aircraft, ${fmt(d(38))} m out, ${fmt(d(5))} m up.`,
      tags: ['ground', 'parked'],
      when: { onGround: true, maxGroundSpeedKt: 2 },
      shots: [
        {
          kind: 'orbit',
          durationSec: 24,
          radius: d(38),
          height: d(5),
          fromDeg: 150,
          toDeg: 510,
          look: target(body([0, 1, 0])),
        },
      ],
    }),
    preset(size, {
      id: 'crane-reveal',
      title: 'Crane reveal',
      description: 'Rises from behind the tail to high above the nose, revealing the apron.',
      tags: ['ground', 'parked'],
      when: { onGround: true, maxGroundSpeedKt: 2 },
      shots: [
        {
          kind: 'path',
          durationSec: 16,
          keys: [far([6, 3, -45]), far([10, 20, -25]), far([6, 48, 10])],
          look: target(body([0, 0, 2])),
        },
      ],
    }),
    preset(size, {
      id: 'taxi-roadside',
      title: 'Taxiway roadside',
      description: `A low camera beside the taxiway: the aircraft rolls past it, ${fmt(size.wingspanM / 2 + d(6.1))} m away.`,
      tags: ['ground', 'taxi'],
      when: { onGround: true, minGroundSpeedKt: 6, maxGroundSpeedKt: 30 },
      shots: [
        {
          kind: 'fixed',
          durationSec: 14,
          // Past the wingtip (6 m on an A320): 2 m past, a gentle turn brought the wing over it.
          anchor: {
            ahead: d(40),
            side: cm(size.wingspanM / 2 + d(6.1)),
            up: 1.6,
            aboveGround: true,
          },
          look: target(body([0, 2, 0])),
        },
      ],
    }),
    preset(size, {
      id: 'taxi-follow',
      title: 'Taxi follow',
      description: 'Follows low behind the left wing, sliding round to the tail.',
      tags: ['ground', 'taxi'],
      when: { onGround: true, minGroundSpeedKt: 4 },
      shots: [
        {
          kind: 'path',
          durationSec: 14,
          keys: [far([-24, 3, -6]), far([-18, 4, -32]), far([0, 5, -48])],
          look: target(body([0, 1, 6])),
        },
      ],
    }),
    preset(size, {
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
          // At a person's height above the ground, whatever the aircraft.
          keys: [
            [far([-32, 0, 8])[0], 1.5, far([-32, 0, 8])[2]],
            [far([-30, 0, -6])[0], 1.5, far([-30, 0, -6])[2]],
          ],
          look: target(body([0, 2.5, 0])),
        },
      ],
    }),
    preset(size, {
      id: 'nose-gear',
      title: 'Nose gear',
      description: 'Low beside the nose wheel, sliding from ahead of the nose back along it.',
      tags: ['ground', 'detail'],
      when: { onGround: true, maxGroundSpeedKt: 30 },
      shots: [
        {
          kind: 'path',
          durationSec: 12,
          ...noseGear.near,
          keys: [noseGear.at([-7, -1, 20]), noseGear.at([-6, -1.5, 15]), noseGear.at([-7, -1, 9])],
          look: target(noseGear.at([0, -2, 11])),
        },
      ],
    }),
    fromTemplate(
      size,
      'engine',
      {
        id: 'engine',
        title: 'Engine',
        description: 'In front of the left engine, slowly drawing back to show it with the wing.',
        tags: ['ground', 'detail', 'parked'],
        when: { onGround: true, maxGroundSpeedKt: 2 },
      },
      { duration: 12 },
    ),
    preset(size, {
      id: 'high-arc',
      title: 'High arc',
      description: `High over the apron, ${fmt(d(38))} m out and ${fmt(d(30))} m up, arcing round the nose.`,
      tags: ['ground', 'parked'],
      when: { onGround: true, maxGroundSpeedKt: 2 },
      shots: [
        {
          kind: 'orbit',
          durationSec: 18,
          radius: d(38),
          height: d(30),
          fromDeg: -70,
          toDeg: 70,
          look: target(body([0, 0, 0])),
        },
      ],
    }),
    preset(size, {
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
          keys: [far([-26, 1, -30]), far([-20, 1, -18]), far([-16, 1.5, -6])],
          look: target(body([0, 1, 10])),
        },
      ],
    }),
    preset(size, {
      id: 'high-orbit',
      title: 'High orbit',
      description: `A slow 150° arc from behind the right wing round the nose, ${fmt(d(50))} m out.`,
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'orbit',
          durationSec: 20,
          radius: d(50),
          height: d(10),
          fromDeg: 140,
          toDeg: -10,
        },
      ],
    }),
    preset(size, {
      id: 'wing-view',
      title: 'Wing view',
      description: 'A window-seat look at the left wing and engine, slowly drifting aft.',
      tags: ['air', 'detail'],
      when: { onGround: false },
      shots: [wingView(size)],
    }),
    preset(size, {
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
          keys: [far([-20, -6, 48]), far([-24, -3, 5]), far([-20, 2, -48])],
        },
      ],
    }),
    preset(size, {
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
          keys: [far([-35, 8, 40]), far([-30, 6, 0]), far([-35, 4, -40])],
        },
      ],
    }),
    preset(size, {
      id: 'tail-chase',
      title: 'Tail chase',
      description: 'Behind and above the tail, easing closer.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 14,
          keys: [far([6, 12, -52]), far([4, 8, -38]), far([3, 5, -26])],
          look: target(body([0, 0, 8])),
        },
      ],
    }),
    preset(size, {
      id: 'side-arc',
      title: 'Side arc',
      description: 'A wide arc from abeam the left wing round towards the nose.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'orbit',
          durationSec: 14,
          radius: d(50),
          height: d(-4),
          fromDeg: -100,
          toDeg: -35,
          look: target(body([0, -1, 2])),
        },
      ],
    }),
    preset(size, {
      id: 'gear-belly',
      title: 'Gear and belly',
      description: 'Below the main gear, sliding back under the belly to the tail.',
      tags: ['air', 'detail'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 12,
          keys: [far([-9, -19, 24]), far([-7, -17, 0]), far([-5, -13, -32])],
          look: target(body([0, -2, -2])),
        },
      ],
    }),
    preset(size, {
      id: 'low-hang',
      title: 'Low hang',
      description:
        'A camera below the flight path ahead and to the right: the aircraft passes over.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 12,
          ease: 'linear',
          keys: [far([30, -25, 35]), far([25, -22, 0]), far([30, -20, -35])],
        },
      ],
    }),
    // Air-to-air shots from a showcase video: the camera locked to the aircraft and drifting
    // slowly. The video holds them from 150–300 m on a long lens; within the LOD distance they are
    // framed closer instead.
    preset(size, {
      id: 'front-quarter',
      title: 'Front quarter',
      description: 'Above the left side of the nose, slowly drifting closer and higher.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 14,
          keys: [far([-20, 6, 30]), far([-18, 8, 27])],
          look: target(body([0, 0, 2])),
        },
      ],
    }),
    preset(size, {
      id: 'rear-quarter',
      title: 'Rear quarter',
      description: 'Held behind the left wing, a little low, as the aircraft flies on.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 14,
          keys: [far([-26, -2, -30]), far([-24, 0, -27])],
          look: target(body([0, 2, -4])),
        },
      ],
    }),
    preset(size, {
      id: 'slow-overtake',
      title: 'Slow overtake',
      description: 'Ahead of the right wing: the aircraft slowly overtakes, ending wing-first.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 16,
          keys: [far([30, 2, 35]), far([36, 3, 4]), far([22, 5, -24])],
          look: target(body([4, 0, 0])),
        },
      ],
    }),
    preset(size, {
      id: 'head-on',
      title: 'Head-on',
      description: 'Straight ahead of the aircraft, then a cut to its nose close up.',
      tags: ['air', 'cuts'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 8,
          keys: [far([2, 1, 50]), far([2, 0, 46])],
          look: target(body([0, 0, 0])),
        },
        {
          kind: 'path',
          durationSec: 8,
          keys: [body([5, -1, 31]), body([-4, -2, 29])],
          look: target(body([0, 0, 13])),
        },
      ],
    }),
    preset(size, {
      id: 'main-gear',
      title: 'Main gear',
      description: 'Under the left wing behind the main gear, looking forward: best gear down.',
      tags: ['air', 'detail'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 10,
          ...mainGear.near,
          keys: [mainGear.at([-7, -4.5, -9]), mainGear.at([-6.5, -4.8, -5])],
          look: target(mainGear.at([-2, -2.5, 8])),
        },
      ],
    }),
    preset(size, {
      id: 'low-chase',
      title: 'Low chase',
      description: 'Low behind and below the tail, looking forward along the belly.',
      tags: ['air'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 12,
          keys: [far([-6, -10, -42]), far([-9, -7, -30])],
          look: target(body([0, -1, 6])),
        },
      ],
    }),
    preset(size, {
      id: 'fuselage-dolly',
      title: 'Fuselage dolly',
      description: 'Along the right side from over the wing to behind the cockpit, looking ahead.',
      tags: ['air', 'approach'],
      when: { onGround: false },
      shots: [
        {
          kind: 'path',
          durationSec: 14,
          keys: [body([7, 3.5, -8]), body([5, 4.5, 2]), body([2.5, 5.5, 8])],
          // Ahead and a little down: the nose low in the frame, on final the runway beyond it.
          look: target(body([0, -2, 45])),
        },
      ],
    }),
    preset(size, {
      id: 'fixed-cuts',
      title: 'Fixed cuts',
      description: 'Seven still cameras around the aircraft, cutting from one to the next.',
      tags: ['air', 'cuts'],
      holds: true,
      when: { onGround: false },
      shots: [
        still(far([-14, -3, 32]), body([0, 0, 2])), // low front quarter
        still(body([-9, 6, 6]), body([0, 3, -16])), // over the wing, towards the tail
        still(far([16, 14, -40]), body([0, 0, 0])), // high rear quarter
        still(far([0, -9, -22]), body([0, -2, 6])), // under the tail, looking forward along the belly
        still(far([45, 0, 0]), body([0, 0, 0])), // side profile
        still(far([0, 40, -4]), body([0, 0, -2])), // straight down from above
        still(far([0, -2, 34]), body([0, 0, 0])), // head-on, just below the nose
      ],
    }),
    preset(size, {
      id: 'seats-and-windows',
      title: 'Seats & windows',
      description: 'The cockpit seats, then a passenger window on each side.',
      tags: ['interior', 'cuts'],
      holds: true,
      when: {},
      // Each view says what it shows: an aircraft plays its own view of it (its view map), or a
      // still camera standing in. The indices are the A32NX's, found live: pilot seats 1 (captain)
      // and 4 (first officer), passenger windows 13 (right, over the engine) and 14 (left).
      shots: [
        role('captain', 'pilot', 1),
        role('first-officer', 'pilot', 4),
        role('window-right', 'fixed', 13),
        role('window-left', 'fixed', 14),
        role('captain', 'pilot', 1),
      ],
    }),
    preset(size, {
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
}

/** The presets as built on the A320 they were drawn on (the golden vectors play these). */
export const PRESETS: readonly Take[] = presetsFor(A320);

export const PRESET_BY_ID: ReadonlyMap<string, Take> = new Map(PRESETS.map((t) => [t.id, t]));
