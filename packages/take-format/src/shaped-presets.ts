import { PRESETS } from './presets.ts';
import type { Take, TakeWhen } from './schema.ts';
import { buildSequence } from './sequence.ts';
import {
  DEFAULT_SHAPE_SIZE,
  shapeTake,
  templateById,
  type ShapeSize,
  type Side,
  type TemplateId,
} from './templates.ts';

/**
 * More built-in takes, made with the Shape templates and a sequence rather than drawn key by key:
 * for the departure, for light aircraft and air to air. Each is an ordinary take, so it scales to
 * the aircraft flown like the presets, and is what a player could have shaped themselves. CC0, like
 * the presets. They are kept apart from `PRESETS` only so the golden vectors stay the hand-drawn
 * takes; the panel lists `BUILT_IN_TAKES`.
 */
const AUTHOR = 'Shot Director';
const LICENSE = 'CC0-1.0';

/** The A320 of the presets. */
const AIRLINER: ShapeSize = DEFAULT_SHAPE_SIZE;
/** A Cessna 172, as measured live (spinner tip 2.8 m ahead), its engine in the nose. */
const SINGLE: ShapeSize = {
  wingspanM: 11,
  lengthM: 8.3,
  noseM: 2.8,
  points: { engine1: [0, 0, 1.9] },
};

const PARKED: TakeWhen = { onGround: true, maxGroundSpeedKt: 2 };
const IN_FLIGHT: TakeWhen = { onGround: false };

interface Shaped {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly template: TemplateId;
  readonly size: ShapeSize;
  readonly sliders: Readonly<Record<string, number>>;
  readonly side?: Side;
  /** Narrows where the take plays; the template's own conditions otherwise. */
  readonly when?: TakeWhen;
  readonly tags: readonly string[];
}

function shaped(s: Shaped): Take {
  const template = templateById(s.template);
  const take = shapeTake(template, { side: s.side ?? 'left', sliders: s.sliders }, s.size, s);
  return {
    ...take,
    description: s.description,
    tags: [...s.tags],
    when: { ...take.when, ...s.when },
    author: AUTHOR,
    license: LICENSE,
  };
}

const DEPARTURE: readonly Take[] = [
  shaped({
    id: 'departure-gate-quarter',
    title: 'Gate quarter',
    description: 'A low quarter turn from the nose to the side, at the gate.',
    template: 'orbit',
    size: AIRLINER,
    sliders: { distance: 32, height: 3, sweep: 90, duration: 22 },
    when: PARKED,
    tags: ['ground', 'parked'],
  }),
  shaped({
    id: 'departure-ramp-crane',
    title: 'Ramp crane',
    description: 'Rises from the tarmac behind the tail to high above the nose.',
    template: 'reveal',
    size: AIRLINER,
    sliders: { distance: 30, from: 2, to: 30, duration: 18 },
    when: PARKED,
    tags: ['ground', 'parked'],
  }),
  shaped({
    id: 'departure-runway-edge',
    title: 'Runway edge',
    description: 'A tripod at the edge of the runway, at knee height: the aircraft rolls past.',
    template: 'roadside',
    size: AIRLINER,
    sliders: { distance: 20, height: 0.5, ahead: 40, duration: 12 },
    tags: ['ground', 'takeoff'],
  }),
  shaped({
    id: 'departure-wheels-up',
    title: 'Wheels up',
    description: 'Follows from behind and below as the aircraft climbs away.',
    template: 'chase',
    size: AIRLINER,
    sliders: { distance: 32, height: -4, pushIn: 25, duration: 14 },
    when: IN_FLIGHT,
    tags: ['air', 'climb'],
  }),
];

const GENERAL_AVIATION: readonly Take[] = [
  shaped({
    id: 'ga-propeller',
    title: 'Propeller',
    description: 'Draws back from the engine, or the propeller on a single, to show it whole.',
    template: 'engine',
    size: SINGLE,
    sliders: { distance: 2.5, pull: 4, height: 0.5, duration: 10 },
    tags: ['detail'],
  }),
  shaped({
    id: 'ga-strip-side',
    title: 'Strip side',
    // It was a roadside camera, the same shot as Runway edge once fitted to any aircraft.
    description: 'Low behind the tail, falling back as the aircraft rolls away down the strip.',
    template: 'chase',
    // Made on the A320: a path behind a Cessna's tail lands inside a 747, 9 times longer (fits
    // stop at 4 times).
    size: AIRLINER,
    sliders: { distance: 10, height: 0, pushIn: -80, duration: 10 },
    when: { onGround: true, minGroundSpeedKt: 3 },
    tags: ['ground', 'taxi'],
  }),
  shaped({
    id: 'ga-low-pass',
    title: 'Low pass',
    description: 'From below the wing, the aircraft passes over the camera.',
    template: 'flyby',
    size: SINGLE,
    sliders: { distance: 10, height: -3, reach: 10, duration: 8 },
    when: IN_FLIGHT,
    tags: ['air'],
  }),
  shaped({
    id: 'ga-wingman',
    title: 'Wingman',
    description: 'Holds off the wing like a second aircraft, drifting slowly aft.',
    template: 'orbit',
    size: SINGLE,
    sliders: { distance: 14, height: 1, sweep: 40, duration: 20 },
    side: 'right',
    when: IN_FLIGHT,
    tags: ['air'],
  }),
];

const FULL_CIRCLE = shaped({
  id: 'air-full-circle',
  title: 'Full circle',
  description: 'One slow turn all the way round, a little above the wing.',
  template: 'orbit',
  size: AIRLINER,
  sliders: { distance: 45, height: 6, sweep: 360, duration: 50 },
  when: IN_FLIGHT,
  tags: ['air'],
});
const UNDER_PASS = shaped({
  id: 'air-under-pass',
  title: 'Under pass',
  description: 'The aircraft overtakes a camera below and beside it.',
  template: 'flyby',
  size: AIRLINER,
  sliders: { distance: 25, height: -8, reach: 40, duration: 10 },
  when: IN_FLIGHT,
  tags: ['air'],
});
const PUSH_IN = shaped({
  id: 'air-push-in',
  title: 'Push in',
  description: 'Closes in from far behind and above, until the tail fills the frame.',
  template: 'chase',
  size: AIRLINER,
  sliders: { distance: 34, height: 6, pushIn: 60, duration: 14 },
  when: IN_FLIGHT,
  tags: ['air'],
});

/** Zoom-outs, made by distance: the simulator keeps the zoom of a 6DOF camera (ADR-0006). */
const PULL_AWAY = shaped({
  id: 'air-pull-away',
  title: 'Pull away',
  description: 'Close behind the tail, falling back as the aircraft draws away.',
  template: 'chase',
  size: AIRLINER,
  sliders: { distance: 16, height: 2, pushIn: -70, duration: 16 },
  when: IN_FLIGHT,
  tags: ['air'],
});
const WIDE_PULL_BACK = shaped({
  id: 'air-wide-pull-back',
  title: 'Wide pull-back',
  description:
    'From just before the right engine, drawing back and out until the whole aircraft is in frame.',
  template: 'engine',
  size: AIRLINER,
  side: 'right',
  sliders: { distance: 3, pull: 30, height: 1, duration: 14 },
  when: IN_FLIGHT,
  tags: ['air', 'detail'],
});

/** The three above as one film, with a glide between them. */
function showcase(): Take {
  const result = buildSequence({
    id: 'air-showcase',
    title: 'Air showcase',
    steps: [PUSH_IN, FULL_CIRCLE, UNDER_PASS].map((take) => ({ kind: 'take' as const, take })),
    aircraft: AIRLINER,
    holdSec: 6,
    blendSec: 2,
  });
  if (!result.ok) throw new Error(`The air showcase does not build: ${result.error}`);
  return {
    ...result.take,
    description: 'Push in, a full circle and an under pass, glided together.',
    tags: ['air', 'sequence'],
    author: AUTHOR,
    license: LICENSE,
  };
}

const AIR_TO_AIR: readonly Take[] = [
  PUSH_IN,
  FULL_CIRCLE,
  UNDER_PASS,
  showcase(),
  PULL_AWAY,
  WIDE_PULL_BACK,
];

export const SHAPED_PRESETS: readonly Take[] = [...DEPARTURE, ...GENERAL_AVIATION, ...AIR_TO_AIR];

/** Every take that comes with the add-on: the presets, then the shaped ones. */
export const BUILT_IN_TAKES: readonly Take[] = [...PRESETS, ...SHAPED_PRESETS];
