import { PACK_FORMAT, FORMAT_VERSION, type Pack, type Take, type TakeWhen } from './schema.ts';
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
 * The launch packs: themed takes that come with the add-on, on top of the presets, to show what
 * the Shape templates and Sequences make. Every take is an ordinary one built by a template (or a
 * sequence of them), so it scales to the aircraft flown like the presets, and the packs are what a
 * player could have made and shared themselves. CC0, like the presets.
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

const pack = (title: string, description: string, takes: readonly Take[]): Pack => ({
  format: PACK_FORMAT,
  version: FORMAT_VERSION,
  title,
  description,
  author: AUTHOR,
  license: LICENSE,
  takes: [...takes],
});

const DEPARTURE = pack(
  'Departure day',
  'An airliner from the gate to the climb: a ramp orbit, a crane shot, the runway edge and wheels up.',
  [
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
  ],
);

const GENERAL_AVIATION = pack(
  'Grass strip',
  'Shot on a Cessna 172, for light aircraft: the propeller, the strip and a low pass.',
  [
    shaped({
      id: 'ga-propeller',
      title: 'Propeller',
      description: 'Draws back from the spinner to the whole nose.',
      template: 'engine',
      size: SINGLE,
      sliders: { distance: 2.5, pull: 4, height: 0.5, duration: 10 },
      tags: ['detail'],
    }),
    shaped({
      id: 'ga-strip-side',
      title: 'Strip side',
      description: 'A camera in the grass beside the strip: the aircraft rolls past it.',
      template: 'roadside',
      size: SINGLE,
      sliders: { distance: 7, height: 0.5, ahead: 9, duration: 10 },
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
  ],
);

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

const AIR_TO_AIR = pack(
  'Air to air',
  'Cruise shots for any aircraft, and the three of them as one sequence.',
  [PUSH_IN, FULL_CIRCLE, UNDER_PASS, showcase()],
);

export const LAUNCH_PACKS: readonly Pack[] = [DEPARTURE, GENERAL_AVIATION, AIR_TO_AIR];
