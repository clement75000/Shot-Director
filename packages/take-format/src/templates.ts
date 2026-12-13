import type { Vec3 } from './geometry.ts';
import { V1_NOSE_FRACTION } from './document.ts';
import type { AircraftSize } from './evaluator.ts';
import {
  FORMAT_VERSION,
  LIMITS,
  TAKE_FORMAT,
  type Look,
  type Shot,
  type Take,
  type TakeFit,
  type TakeWhen,
} from './schema.ts';

/**
 * Shape templates (docs/ux-flows.md, "Shape"): a kind of camera move with three or four sliders. A
 * template builds an ordinary take, so it plays, saves and shares like any other: nothing about
 * templates is in the file format.
 *
 * Sliders are in metres for the aircraft flown now (what the player sees in the simulator), and
 * their starting values come from its size. The take records that size as its `fit`, so it plays
 * as shaped on this aircraft and adapts to others like the presets do.
 */
export const TEMPLATE_IDS = ['orbit', 'flyby', 'chase', 'reveal', 'roadside'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export type Side = 'left' | 'right';

/** The aircraft a take is shaped on (the fit it will record). */
export type ShapeSize = Omit<TakeFit, 'scaleBy'>;

export interface Slider {
  readonly id: string;
  readonly label: string;
  readonly unit: 'm' | 's' | '°' | '%';
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** The starting value, from the size of the aircraft. */
  readonly initial: (size: ShapeSize) => number;
}

/** What the player chose: one value per slider, and the side the camera is on. */
export interface ShapeValues {
  readonly side: Side;
  readonly sliders: Readonly<Record<string, number>>;
}

export interface Template {
  readonly id: TemplateId;
  readonly title: string;
  readonly description: string;
  readonly sliders: readonly Slider[];
  readonly when: TakeWhen;
  /** The shots, from slider values already clamped to their ranges. */
  readonly shots: (v: (id: string) => number, side: number, size: ShapeSize) => Shot[];
  /** A one-line summary of the values, for the take's description. */
  readonly summary: (v: (id: string) => number) => string;
}

/** What a take is shaped on when the aircraft is not known yet: the A320 of the presets. */
export const DEFAULT_SHAPE_SIZE: ShapeSize = { wingspanM: 35.8, lengthM: 37.6, noseM: 17.5 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Keeps files and share codes short: centimetres are plenty for a camera. */
const cm = (v: number): number => Math.round(v * 100) / 100;
const point = (x: number, y: number, z: number): [number, number, number] => [cm(x), cm(y), cm(z)];
const target = ([x, y, z]: Vec3): Look => ({ kind: 'target', point: point(x, y, z) });

/** The size a take is shaped on, from what the module knows of the aircraft flown now. */
export function shapeSize(aircraft: AircraftSize | null | undefined): ShapeSize {
  if (!aircraft || !(aircraft.wingspanM > 0)) return DEFAULT_SHAPE_SIZE;
  const wingspanM = clamp(aircraft.wingspanM, 1, 120);
  const lengthM = clamp(
    aircraft.lengthM !== undefined && aircraft.lengthM > 0 ? aircraft.lengthM : wingspanM,
    1,
    120,
  );
  const noseM = clamp(aircraft.noseM ?? lengthM * V1_NOSE_FRACTION, -120, 120);
  return { wingspanM: cm(wingspanM), lengthM: cm(lengthM), noseM: cm(noseM) };
}

/** The aircraft's biggest dimension: how far out a camera must be to frame all of it. */
const big = (s: ShapeSize): number => Math.max(s.wingspanM, s.lengthM);
/** Where the middle of the aircraft is, along its length. */
const middle = (s: ShapeSize): number => s.noseM - s.lengthM / 2;
const tail = (s: ShapeSize): number => s.noseM - s.lengthM;

const DISTANCE = { id: 'distance', label: 'Distance', unit: 'm', step: 1 } as const;
const HEIGHT = { id: 'height', label: 'Height', unit: 'm', step: 1 } as const;
const duration = (initial: number, max = 60): Slider => ({
  id: 'duration',
  label: 'Duration',
  unit: 's',
  min: 4,
  max,
  step: 1,
  initial: () => initial,
});

const fmt = (v: number): string => String(Math.round(v * 10) / 10);

/** The first template, and the one Shape opens with. */
export const ORBIT: Template = {
  id: 'orbit',
  title: 'Orbit',
  description: 'Circles the aircraft on one side, from behind round to the nose.',
  sliders: [
    { ...DISTANCE, min: 5, max: 300, initial: (s) => Math.round(big(s) * 1.1) },
    { ...HEIGHT, min: -30, max: 150, initial: (s) => Math.max(1, Math.round(big(s) * 0.15)) },
    { id: 'sweep', label: 'Sweep', unit: '°', min: 30, max: 720, step: 10, initial: () => 180 },
    duration(20, 120),
  ],
  when: {},
  // 0° is ahead of the nose and 90° the right wing: the sweep is centred on the chosen side and
  // runs from behind to ahead.
  shots: (v, side, s) => [
    {
      kind: 'orbit',
      durationSec: v('duration'),
      radius: v('distance'),
      height: v('height'),
      fromDeg: side * (90 + v('sweep') / 2),
      toDeg: side * (90 - v('sweep') / 2),
      look: target([0, 0, middle(s)]),
    },
  ],
  summary: (v) => `${fmt(v('distance'))} m out, ${fmt(v('height'))} m up, ${fmt(v('sweep'))}°`,
};

export const TEMPLATES: readonly Template[] = [
  ORBIT,
  {
    id: 'flyby',
    title: 'Flyby',
    description:
      'A camera beside the aircraft drifts from ahead to behind: the aircraft overtakes it.',
    sliders: [
      { ...DISTANCE, min: 5, max: 150, initial: (s) => Math.round(big(s) * 0.9) },
      { ...HEIGHT, min: -50, max: 50, initial: (s) => Math.round(big(s) * 0.15) },
      {
        id: 'reach',
        label: 'Travel',
        unit: 'm',
        min: 10,
        max: 300,
        step: 5,
        initial: (s) => Math.round((big(s) * 1.1) / 5) * 5,
      },
      duration(12),
    ],
    when: {},
    shots: (v, side, s) => {
      const d = v('distance');
      const h = v('height');
      const r = v('reach');
      const z = middle(s);
      return [
        {
          kind: 'path',
          durationSec: v('duration'),
          ease: 'linear',
          keys: [
            point(side * d, h + r * 0.05, z + r),
            point(side * d * 0.86, h, z),
            point(side * d, h - r * 0.05, z - r),
          ],
          look: target([0, 0, z]),
        },
      ];
    },
    summary: (v) => `${fmt(v('distance'))} m to the side, ${fmt(v('height'))} m up`,
  },
  {
    id: 'chase',
    title: 'Chase',
    description: 'Behind and above the tail, easing in towards it.',
    sliders: [
      { ...DISTANCE, min: 5, max: 200, initial: (s) => Math.round(big(s) * 0.8) },
      { ...HEIGHT, min: -20, max: 80, initial: (s) => Math.round(big(s) * 0.2) },
      { id: 'pushIn', label: 'Push in', unit: '%', min: 0, max: 80, step: 5, initial: () => 40 },
      duration(14),
    ],
    when: {},
    shots: (v, side, s) => {
      const d = v('distance');
      const h = v('height');
      const p = v('pushIn') / 100;
      const t = tail(s);
      return [
        {
          kind: 'path',
          durationSec: v('duration'),
          keys: [
            point(side * d * 0.15, h + d * 0.1, t - d),
            point(side * d * 0.12, h + d * 0.05, t - d * (1 - p / 2)),
            point(side * d * 0.1, h, t - d * (1 - p)),
          ],
          look: target([0, 0, middle(s) + s.lengthM * 0.2]),
        },
      ];
    },
    summary: (v) => `${fmt(v('distance'))} m behind, ${fmt(v('height'))} m up`,
  },
  {
    id: 'reveal',
    title: 'Reveal',
    description: 'A crane shot: rises from low behind the aircraft to high above its nose.',
    sliders: [
      { ...DISTANCE, min: 5, max: 200, initial: (s) => Math.round(big(s) * 1.2) },
      {
        id: 'from',
        label: 'Start height',
        unit: 'm',
        min: -10,
        max: 60,
        step: 1,
        initial: (s) => Math.max(1, Math.round(big(s) * 0.08)),
      },
      {
        id: 'to',
        label: 'End height',
        unit: 'm',
        min: 5,
        max: 200,
        step: 1,
        initial: (s) => Math.max(5, Math.round(big(s) * 1.3)),
      },
      duration(16),
    ],
    when: {},
    shots: (v, side, s) => {
      const d = v('distance');
      const z = middle(s);
      return [
        {
          kind: 'path',
          durationSec: v('duration'),
          keys: [
            point(side * d * 0.13, v('from'), z - d),
            point(side * d * 0.22, (v('from') + v('to')) * 0.42, z - d * 0.55),
            point(side * d * 0.13, v('to'), z + d * 0.22),
          ],
          look: target([0, 0, z + s.lengthM * 0.05]),
        },
      ];
    },
    summary: (v) => `${fmt(v('from'))} m to ${fmt(v('to'))} m up, ${fmt(v('distance'))} m back`,
  },
  {
    id: 'roadside',
    title: 'Roadside',
    description:
      'A camera on a tripod beside the taxiway or runway: the aircraft rolls past it. Needs the aircraft moving.',
    sliders: [
      { ...DISTANCE, min: 5, max: 50, initial: (s) => clamp(Math.round(big(s) * 0.55), 5, 40) },
      { ...HEIGHT, min: 0.5, max: 20, step: 0.5, initial: () => 1.5 },
      {
        id: 'ahead',
        label: 'Ahead',
        unit: 'm',
        min: 5,
        max: 50,
        step: 1,
        initial: (s) => clamp(Math.round(big(s) * 1.1), 5, 45),
      },
      duration(14),
    ],
    when: { onGround: true, minGroundSpeedKt: 3 },
    shots: (v, side, s) => [
      {
        kind: 'fixed',
        durationSec: v('duration'),
        anchor: {
          ahead: v('ahead'),
          side: side * v('distance'),
          up: v('height'),
          aboveGround: true,
        },
        look: target([0, big(s) * 0.05, middle(s)]),
      },
    ],
    summary: (v) => `${fmt(v('distance'))} m from the aircraft's track, ${fmt(v('ahead'))} m ahead`,
  },
];

export const TEMPLATE_BY_ID: ReadonlyMap<TemplateId, Template> = new Map(
  TEMPLATES.map((t) => [t.id, t]),
);

/** A template by id (the Orbit if there were ever none by that id). */
export const templateById = (id: TemplateId): Template => TEMPLATE_BY_ID.get(id) ?? ORBIT;

export function isTemplateId(id: string): id is TemplateId {
  return TEMPLATE_IDS.some((t) => t === id);
}

/** A slider's value snapped to its step and kept in its range. */
export function snap(slider: Slider, value: number): number {
  const stepped = Math.round((value - slider.min) / slider.step) * slider.step + slider.min;
  return cm(clamp(stepped, slider.min, slider.max));
}

/** Starting values for a template on this aircraft (the camera on the left). */
export function initialValues(template: Template, size: ShapeSize): ShapeValues {
  return {
    side: 'left',
    sliders: Object.fromEntries(template.sliders.map((s) => [s.id, snap(s, s.initial(size))])),
  };
}

/** The value of each slider: the player's, snapped, or the starting one when it is missing. */
function reader(template: Template, values: ShapeValues, size: ShapeSize): (id: string) => number {
  return (id) => {
    const slider = template.sliders.find((s) => s.id === id);
    if (!slider) return 0;
    const value = values.sliders[id];
    return snap(slider, value ?? slider.initial(size));
  };
}

export interface ShapedTake {
  readonly id: string;
  readonly title: string;
}

/** Builds the take a template makes with these values, shaped on this aircraft. */
export function shapeTake(
  template: Template,
  values: ShapeValues,
  size: ShapeSize,
  { id, title }: ShapedTake,
): Take {
  const v = reader(template, values, size);
  const side = values.side === 'left' ? -1 : 1;
  return {
    format: TAKE_FORMAT,
    version: FORMAT_VERSION,
    id,
    title: title.trim().slice(0, LIMITS.titleLength) || template.title,
    description: `${template.title}: ${template.summary(v)}.`.slice(0, LIMITS.descriptionLength),
    tags: ['shaped', template.id],
    when: { ...template.when },
    fit: { ...size, scaleBy: 'wingspan' },
    shots: template.shots(v, side, size),
  };
}

/**
 * A take id from a title: lowercase words joined by dashes, then a stamp (the time, in base 36)
 * so two takes with the same title stay apart.
 */
export function takeIdFrom(title: string, stamp: number): string {
  const words = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  const suffix = Math.max(0, Math.floor(stamp)).toString(36);
  return `${words || 'take'}-${suffix}`.slice(0, LIMITS.idLength);
}
