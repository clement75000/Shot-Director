import type { Vec3 } from './geometry.ts';
import { V1_NOSE_FRACTION } from './document.ts';
import type { AircraftSize } from './evaluator.ts';
import { estimatedHeightAboveGroundM } from './preview.ts';
import {
  ENGINE_POINTS,
  FORMAT_VERSION,
  LIMITS,
  POINT_NAMES,
  TAKE_FORMAT,
  type Look,
  type PointName,
  type Points,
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
export const TEMPLATE_IDS = [
  'orbit',
  'flyby',
  'chase',
  'reveal',
  'roadside',
  'walkAround',
  'engine',
  'gear',
  'fixedCuts',
] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export type Side = 'left' | 'right';

/** The aircraft a take is shaped on (the fit it will record). */
export type ShapeSize = Omit<TakeFit, 'scaleBy'>;

export interface Slider {
  readonly id: string;
  readonly label: string;
  /** Empty for a count (cameras). */
  readonly unit: 'm' | 's' | '°' | '%' | '';
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** The starting value, from the size of the aircraft. */
  readonly initial: (size: ShapeSize) => number;
}

/** What the player chose: one value per slider, the side the camera is on, and its horizon. */
export interface ShapeValues {
  readonly side: Side;
  /** Whether the camera keeps its horizon straight, where the template lets it. Absent: it rides along. */
  readonly level?: boolean | undefined;
  readonly sliders: Readonly<Record<string, number>>;
}

export interface Template {
  readonly id: TemplateId;
  readonly title: string;
  readonly description: string;
  readonly sliders: readonly Slider[];
  readonly when: TakeWhen;
  /** The camera can ride with the aircraft or stay level. Not so for one that stands on the ground. */
  readonly canLevel: boolean;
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
  const size = { wingspanM: cm(wingspanM), lengthM: cm(lengthM), noseM: cm(noseM) };
  const points = roundPoints(aircraft.points);
  return points ? { ...size, points } : size;
}

/** The points of interest, to the centimetre; `undefined` when there are none. */
function roundPoints(points: Points | undefined): Points | undefined {
  if (!points) return undefined;
  const entries = POINT_NAMES.flatMap((name) => {
    const p = points[name];
    return p ? [[name, point(p[0], p[1], p[2])] as const] : [];
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** An engine or a wheel of the aircraft a shot is about, and where it is. */
export interface Spot {
  /** Its point of interest, when the module knows where it is. */
  readonly name: PointName | null;
  readonly at: Vec3;
}

/** How far out an engine must be to count as on one side (not on the centre line). */
const CENTRE_LINE_M = 0.5;

/**
 * The engine on `side` (-1 left, 1 right): the one nearest the fuselage on that side, or else the
 * one on the centre line (a single's, in the nose). Without known engines, where an airliner's
 * would be: under the wing, a sixth of the span out.
 */
export function engineOn(size: ShapeSize, side: number): Spot {
  const known = ENGINE_POINTS.flatMap((name) => {
    const at = size.points?.[name];
    return at ? [{ name, at }] : [];
  });
  const sided = known
    .filter((e) => e.at[0] * side > CENTRE_LINE_M)
    .sort((a, b) => Math.abs(a.at[0]) - Math.abs(b.at[0]));
  const centred = known
    .filter((e) => Math.abs(e.at[0]) <= CENTRE_LINE_M)
    .sort((a, b) => b.at[2] - a.at[2]);
  const found = sided[0] ?? centred[0];
  if (found) return found;
  return {
    name: null,
    at: [side * size.wingspanM * 0.16, -size.wingspanM * 0.04, middle(size) + size.lengthM * 0.1],
  };
}

/**
 * The main gear on `side` (-1 left, 1 right), where it touches the ground. Unknown, where an
 * airliner's would be: just behind the reference point.
 */
export function mainGearOn(size: ShapeSize, side: number): Spot {
  const name = side < 0 ? 'gearLeft' : 'gearRight';
  const at = size.points?.[name];
  if (at) return { name, at };
  return {
    name: null,
    at: [
      side * size.wingspanM * 0.115,
      -estimatedHeightAboveGroundM(size.wingspanM),
      -size.lengthM * 0.07,
    ],
  };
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

/** A person's eye above the ground, for the walk-around. */
const EYE_M = 1.7;
/** Roughly how wide the fuselage is, either side of its centre line (1.9 m for an A320). */
const fuselageHalfWidth = (s: ShapeSize): number => clamp(s.lengthM * 0.05, 0.6, 3.5);
/** Roughly how high the fuselage's centre line is above the ground (2.8 m for an A320). */
const fuselageHeight = (s: ShapeSize): number => clamp(s.lengthM * 0.075, 1.2, 6);

type Point2 = readonly [x: number, z: number];

/**
 * The stops of a walk-around, `gap` metres out from the aircraft, starting off the nose on `side`
 * and going round the tail to finish off the nose on the other side. Each leg says what the walker
 * looks at on the way (ground-relative heights).
 */
function walkLegs(gap: number, side: number, s: ShapeSize): { keys: Point2[]; look: Vec3 }[] {
  const L = s.lengthM;
  const half = s.wingspanM / 2;
  const nose = s.noseM;
  const aft = tail(s);
  const mid = middle(s);
  const body = fuselageHalfWidth(s) + gap;
  // Off the nose and behind the tail, stand back far enough to see them whole.
  const standBack = Math.max(gap * 2, L * 0.12);
  const h = fuselageHeight(s);
  const oneSide = (k: number) => {
    const x = k * side;
    return {
      front: [x * body * 0.6, nose + standBack] as const,
      forward: [x * body, nose - L * 0.25] as const,
      tip: [x * (half + gap), mid + L * 0.05] as const,
      behindWing: [x * (half * 0.6 + gap), mid - L * 0.25] as const,
      // Well out past the tip of the tailplane (about a third of the wingspan across), to frame
      // the tail from a distance.
      rear: [x * (half * 0.5 + gap), aft + L * 0.02] as const,
      noseLook: [0, h * 0.8, nose - L * 0.1] as const,
      engineLook: [x * half * 0.32, h * 0.5, mid + L * 0.1] as const,
      gearLook: [x * fuselageHalfWidth(s) * 2, h * 0.35, mid] as const,
    };
  };
  const a = oneSide(1);
  const b = oneSide(-1);
  // Airliner tails sweep up: further back, and looking higher, to see the tail cone and fin.
  const behindTail: Point2 = [0, aft - Math.max(gap * 2, L * 0.2)];
  const tailLook: Vec3 = [0, h * 2, aft + L * 0.1];
  return [
    { keys: [a.front, a.forward], look: a.noseLook },
    { keys: [a.forward, a.tip], look: a.engineLook },
    { keys: [a.tip, a.behindWing, a.rear], look: a.gearLook },
    { keys: [a.rear, behindTail], look: tailLook },
    { keys: [behindTail, b.rear], look: tailLook },
    { keys: [b.rear, b.behindWing, b.tip], look: b.gearLook },
    { keys: [b.tip, b.forward], look: b.engineLook },
    { keys: [b.forward, b.front], look: b.noseLook },
  ];
}

const legLength = (keys: readonly Point2[]): number =>
  keys.slice(1).reduce((sum, [x, z], i) => {
    const [px, pz] = keys[i] ?? [x, z];
    return sum + Math.hypot(x - px, z - pz);
  }, 0);

/** How far from the aircraft a walk-around starts out. */
const walkGap = (s: ShapeSize): number => clamp(Math.round(big(s) * 0.08), 2, 8);

/** How long a walk-around takes at an unhurried, filmable pace. */
const walkSeconds = (s: ShapeSize, gap: number): number =>
  walkLegs(gap, 1, s).reduce((sum, leg) => sum + legLength(leg.keys), 0) / 1.6;

/**
 * Shares `total` seconds out between legs by their lengths, a tenth of a second at a time, so the
 * walker keeps one pace; the last leg takes what is left.
 */
function shareOut(total: number, lengths: readonly number[]): number[] {
  const all = lengths.reduce((a, b) => a + b, 0) || 1;
  const out = lengths.map((l) =>
    Math.max(LIMITS.shotMinSec, Math.round(((total * l) / all) * 10) / 10),
  );
  const rest = out.slice(0, -1).reduce((a, b) => a + b, 0);
  out[out.length - 1] = Math.max(LIMITS.shotMinSec, Math.round((total - rest) * 10) / 10);
  return out;
}

/** Fixed cuts, in turn: each camera's share of the distance, and its rise (share of the size). */
const CUT_DISTANCE = [1, 0.75, 1.15] as const;
const CUT_RISE = [0, 0.4, -0.1] as const;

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
  canLevel: true,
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
    canLevel: true,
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
    description:
      'Behind and above the tail, easing in towards it, or falling back from it with a negative push-in.',
    sliders: [
      { ...DISTANCE, min: 5, max: 200, initial: (s) => Math.round(big(s) * 0.8) },
      { ...HEIGHT, min: -20, max: 80, initial: (s) => Math.round(big(s) * 0.2) },
      // Below 0 the camera falls back: the aircraft pulls away from it (a zoom out, made by distance).
      { id: 'pushIn', label: 'Push in', unit: '%', min: -80, max: 80, step: 5, initial: () => 40 },
      duration(14),
    ],
    when: {},
    canLevel: true,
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
    canLevel: true,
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
    canLevel: false,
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
  {
    id: 'walkAround',
    title: 'Walk-around',
    description:
      'The pre-flight check on foot, at eye height: down one side, round the tail and back up the other. Parked only.',
    sliders: [
      {
        ...DISTANCE,
        min: 1,
        max: 20,
        step: 0.5,
        initial: (s) => walkGap(s),
      },
      {
        id: 'eye',
        label: 'Eye height',
        unit: 'm',
        min: 1.5,
        max: 5,
        step: 0.1,
        initial: () => EYE_M,
      },
      {
        id: 'duration',
        label: 'Duration',
        unit: 's',
        min: 20,
        max: 240,
        step: 5,
        initial: (s) => clamp(Math.round(walkSeconds(s, walkGap(s)) / 5) * 5, 30, 180),
      },
    ],
    when: { onGround: true, maxGroundSpeedKt: 2 },
    canLevel: false,
    shots: (v, side, s) => {
      const eye = v('eye');
      const legs = walkLegs(v('distance'), side, s);
      const seconds = shareOut(
        v('duration'),
        legs.map((leg) => legLength(leg.keys)),
      );
      return legs.map((leg, i) => ({
        kind: 'path',
        durationSec: seconds[i] ?? LIMITS.shotMinSec,
        fromGround: true,
        keys: leg.keys.map(([x, z]) => point(x, eye, z)),
        look: target(leg.look),
      }));
    },
    summary: (v) => `${fmt(v('distance'))} m from the aircraft, eye at ${fmt(v('eye'))} m`,
  },
  {
    id: 'engine',
    title: 'Engine',
    description:
      'Close before an engine, drawing back to show it with the wing: the engine on that side, or the propeller in the nose. It finds the engine on any aircraft.',
    sliders: [
      {
        ...DISTANCE,
        label: 'Start',
        min: 1,
        max: 30,
        step: 0.5,
        initial: (s) => clamp(Math.round(s.wingspanM * 0.24) / 2, 1.5, 8),
      },
      {
        id: 'pull',
        label: 'Draw back',
        unit: 'm',
        min: 0,
        max: 40,
        step: 1,
        initial: (s) => clamp(Math.round(s.wingspanM * 0.3), 2, 15),
      },
      { ...HEIGHT, min: -5, max: 10, step: 0.5, initial: () => 0 },
      duration(10),
    ],
    when: {},
    canLevel: true,
    // Ahead of the engine and a little out to the side, then back along the wing and up a little,
    // looking at the engine all the way.
    shots: (v, side, s) => {
      const engine = engineOn(s, side);
      const [ex, ey, ez] = engine.at;
      const out = clamp(s.wingspanM * 0.03, 0.3, 2);
      const pull = v('pull');
      const h = v('height');
      const start = point(ex + side * out, ey + h, ez + v('distance'));
      const end = point(
        ex + side * (out + pull * 0.6),
        ey + h + pull * 0.15,
        ez + v('distance') + pull,
      );
      return [
        {
          kind: 'path',
          durationSec: v('duration'),
          ...(engine.name ? { near: engine.name } : {}),
          keys: [start, end],
          look: target(engine.at),
        },
      ];
    },
    summary: (v) => `${fmt(v('distance'))} m before the engine, drawing back ${fmt(v('pull'))} m`,
  },
  {
    id: 'gear',
    title: 'Gear',
    description:
      'Low behind the main gear on that side, closing in on the wheels: touchdown, taxi or parked. It finds the gear on any aircraft.',
    sliders: [
      {
        ...DISTANCE,
        label: 'Start',
        min: 2,
        max: 30,
        step: 0.5,
        initial: (s) => clamp(Math.round(s.wingspanM * 0.4) / 2, 3, 14),
      },
      { id: 'pushIn', label: 'Push in', unit: '%', min: 0, max: 70, step: 5, initial: () => 50 },
      // The runtime keeps cameras 1.5 m above the ground: lower only shows in flight.
      { ...HEIGHT, min: 0, max: 10, step: 0.5, initial: () => 1.5 },
      duration(10),
    ],
    when: {},
    canLevel: true,
    // Behind the wheels and out to the side, where the engines and the fuselage don't hide them.
    shots: (v, side, s) => {
      const gear = mainGearOn(s, side);
      const [gx, gy, gz] = gear.at;
      const d = v('distance');
      const at = (k: number) => point(gx + side * k * 0.5, gy + v('height'), gz - k);
      return [
        {
          kind: 'path',
          durationSec: v('duration'),
          ...(gear.name ? { near: gear.name } : {}),
          keys: [at(d), at(d * (1 - v('pushIn') / 100))],
          // The wheel and the leg above it, not the ground under them.
          look: target([gx, gy * 0.75, gz]),
        },
      ];
    },
    summary: (v) =>
      `${fmt(v('distance'))} m behind the main gear, closing in ${fmt(v('pushIn'))} %`,
  },
  {
    id: 'fixedCuts',
    title: 'Fixed cuts',
    description:
      'Still cameras placed round the aircraft, cutting from one to the next. They move with it.',
    sliders: [
      // The furthest camera is 15 % further out: start them all inside the LOD ring.
      { ...DISTANCE, min: 5, max: 150, initial: (s) => Math.min(40, Math.round(big(s) * 0.9)) },
      { ...HEIGHT, min: -30, max: 100, initial: (s) => Math.round(big(s) * 0.15) },
      { id: 'cameras', label: 'Cameras', unit: '', min: 3, max: 8, step: 1, initial: () => 6 },
      { id: 'each', label: 'Each camera', unit: 's', min: 2, max: 20, step: 1, initial: () => 5 },
    ],
    when: {},
    canLevel: false,
    // From the front quarter on the chosen side, round the aircraft. In turns of three, a camera is
    // as set, then high and closer, then low and further out, so the cuts don't all look alike.
    shots: (v, side, s) => {
      const count = v('cameras');
      const mid = middle(s);
      return Array.from({ length: count }, (_, i): Shot => {
        const a = side * (40 + (i * 360) / count) * (Math.PI / 180);
        const r = v('distance') * (CUT_DISTANCE[i % 3] ?? 1);
        const y = v('height') + big(s) * (CUT_RISE[i % 3] ?? 0);
        const at = point(r * Math.sin(a), y, mid + r * Math.cos(a));
        return {
          kind: 'path',
          durationSec: v('each'),
          keys: [at, at],
          look: target([0, 0, mid + Math.cos(a) * s.lengthM * 0.15]),
        };
      });
    },
    summary: (v) =>
      `${fmt(v('cameras'))} cameras ${fmt(v('distance'))} m out, ${fmt(v('each'))} s each`,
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
  const level = template.canLevel && values.level === true;
  const shots = template.shots(v, side, size);
  return {
    format: TAKE_FORMAT,
    version: FORMAT_VERSION,
    id,
    title: title.trim().slice(0, LIMITS.titleLength) || template.title,
    description: `${template.title}: ${template.summary(v)}${level ? ', level' : ''}.`.slice(
      0,
      LIMITS.descriptionLength,
    ),
    tags: ['shaped', template.id],
    when: { ...template.when },
    fit: { ...size, scaleBy: 'wingspan' },
    shots: level
      ? shots.map((s) => (s.kind === 'orbit' || s.kind === 'path' ? { ...s, level: true } : s))
      : shots,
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
