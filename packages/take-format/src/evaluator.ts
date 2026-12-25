import {
  KT,
  RAD,
  bodyToLevel,
  distanceBetween,
  length3,
  levelAttitude,
  lerp,
  lookAt,
  spline,
  levelToBody,
  toAircraft,
  toWorld,
  wrap180,
  type Pose,
  type Vec3,
  type WorldPoint,
} from './geometry.ts';
import {
  LIMITS,
  type CameraShot,
  type Ease,
  type Points,
  type Shot,
  type Take,
  type TakeFit,
} from './schema.ts';

/**
 * The reference camera evaluator: what the camera does `elapsedSec` into a take, given the aircraft
 * pose of that frame. Pure and deterministic. The WASM runtime runs a C++ port of it on every
 * simulator frame; golden vectors generated from this file keep both in step (ADR-0002).
 */

/** The camera never goes lower than this above the ground under the aircraft (6DOF has no collision). */
export const MIN_ABOVE_GROUND_M = 1.5;
/**
 * Default LOD ring: a fixed camera lets the aircraft go there, or farther out when it was laid out
 * farther (`FIXED_START_OF_RANGE`). Found live on the A32NX in MSFS
 * 2020: between 60 and 90 m the simulator draws the coarser model (gear doors open, blurred
 * livery). Players set their own per aircraft.
 */
export const DEFAULT_MAX_DISTANCE_M = 55;
/**
 * A fixed camera starts within this share of its range: one laid out past the LOD ring gets a longer
 * range, so the ring never ends a take that starts outside it. Found live on the A32NX in MSFS 2020:
 * with a 30 m ring, a roadside camera made on a single started 46 m to the side and ended at once.
 */
export const FIXED_START_OF_RANGE = 0.9;
/**
 * How close a fixed camera may come to the aircraft's outline before the take ends. Found live on
 * the A32NX in MSFS 2020: the roadside camera ended up under the engine when the aircraft turned
 * towards it while taxiing.
 */
export const OUTLINE_MARGIN_M = 1;
/** How far above and below the reference point the outline reaches: a share of the length. */
export const OUTLINE_HEIGHT_OF_LENGTH = 0.2;
export const MIN_OUTLINE_HEIGHT_M = 2;
/** The fuselage's half width: a share of the wingspan, at least the minimum. */
export const FUSELAGE_RADIUS_OF_SPAN = 0.06;
export const MIN_FUSELAGE_RADIUS_M = 0.6;
/**
 * Where the wings reach along the aircraft, as shares of the length from the tail and from the
 * nose (engines included: on an A320 the band runs from 14.7 m behind the reference to 3.5 m ahead).
 */
export const WING_FROM_TAIL_OF_LENGTH = 0.25;
export const WING_FROM_NOSE_OF_LENGTH = 0.3;
/** The tailplane: its half span as a share of the wingspan, its depth as a share of the length. */
export const TAILPLANE_OF_SPAN = 0.2;
export const TAILPLANE_OF_LENGTH = 0.2;
/** How far a take adapts to another aircraft's size, on each axis. */
export const FIT_SCALE_MIN = 0.1;
export const FIT_SCALE_MAX = 4;

/** The shape of the aircraft flown now, as far as it is known (the module measures it). */
export interface AircraftSize {
  readonly wingspanM: number;
  readonly lengthM?: number;
  /** How far the nose is ahead of the reference point. */
  readonly noseM?: number;
  /** Its points of interest (the engines and the gear), as the module knows them. */
  readonly points?: Points | undefined;
}

/**
 * How a take's positions map onto the aircraft flown now: `[x·x, y·y, z·z + shiftZ]`. Across
 * follows the wingspans, along follows the lengths with the noses lined up, and up follows the
 * ratio the take's `scaleBy` names.
 */
export interface Fit {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly shiftZ: number;
}

export const IDENTITY_FIT: Fit = { x: 1, y: 1, z: 1, shiftZ: 0 };

export interface RunOptions {
  /** For takes with `holds`: every shot lasts this long (clamped to the format's limits). */
  readonly holdSec?: number;
  /** The aircraft flown now: positions scale by its size against the take's `fit`. */
  readonly aircraft?: AircraftSize | null;
  readonly maxDistanceM?: number;
  readonly minAboveGroundM?: number;
}

export type Frame =
  | {
      readonly kind: 'camera';
      readonly shot: number;
      /** Aircraft frame, metres, from the reference point (not the eyepoint). */
      readonly position: Vec3;
      /** In the aircraft's own axes, like the position: heading, then pitch, then bank. */
      readonly pitch: number;
      /** Degrees, right side down: 0 unless the shot keeps its horizon straight. */
      readonly bank: number;
      readonly heading: number;
    }
  | {
      readonly kind: 'view';
      readonly shot: number;
      /** The view to show (its role, if any, was resolved before the take was played). */
      readonly view: Pick<Extract<Shot, { kind: 'view' }>['view'], 'type' | 'index'>;
    }
  /** A fixed or world camera that the aircraft reaches (6DOF has no collision): the take ends here. */
  | { readonly kind: 'tooClose'; readonly shot: number }
  /**
   * A fixed camera the aircraft has gone past, now out at the LOD ring, or a world camera whose range
   * the aircraft has left: the shot is over, so the take ends as if finished. (`null` before its time
   * is up means a fixed camera lost the aircraft otherwise.)
   */
  | { readonly kind: 'passed'; readonly shot: number }
  /** A world camera that starts with the aircraft out of its range: the take ends here. */
  | { readonly kind: 'outOfRange'; readonly shot: number };

export interface Run {
  readonly take: Take;
  readonly durationSec: number;
  /** The wingspan ratio (1 when the take plays as made). */
  readonly scale: number;
  readonly fit: Fit;
  /**
   * The frame `elapsedSec` into the take, or `null` once it is over (or a fixed camera lost the
   * aircraft at the LOD ring). Call in time order.
   */
  frame(elapsedSec: number, pose: Pose): Frame | null;
}

const EASE: Readonly<Record<Ease, (t: number) => number>> = {
  linear: (t) => t,
  inOut: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t),
  in: (t) => 1 - Math.cos((Math.PI * t) / 2),
  out: (t) => Math.sin((Math.PI * t) / 2),
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const ratio = (flown: number, made: number): number =>
  clamp(flown / made, FIT_SCALE_MIN, FIT_SCALE_MAX);

/**
 * How a take adapts to the aircraft flown now (the identity when that is unknown or not wanted).
 * Without the flown aircraft's length, along follows the wingspans too; without its nose, the
 * reference points stay lined up.
 */
export function fitTo(fit: TakeFit, aircraft: AircraftSize | null | undefined): Fit {
  if (!aircraft || fit.scaleBy === 'none' || !(aircraft.wingspanM > 0)) return IDENTITY_FIT;
  const x = ratio(aircraft.wingspanM, fit.wingspanM);
  const z =
    aircraft.lengthM !== undefined && aircraft.lengthM > 0
      ? ratio(aircraft.lengthM, fit.lengthM)
      : x;
  const shiftZ = aircraft.noseM === undefined ? 0 : aircraft.noseM - fit.noseM * z;
  return { x, y: fit.scaleBy === 'length' ? z : x, z, shiftZ };
}

/** A shot's length, with the hold time for takes of held shots. */
export function shotDurationSec(take: Take, shot: Shot, holdSec: number | undefined): number {
  if (take.holds !== true || holdSec === undefined) return shot.durationSec;
  return clamp(holdSec, LIMITS.holdMinSec, LIMITS.holdMaxSec);
}

export function takeDurationSec(take: Take, holdSec?: number): number {
  return take.shots.reduce((total, shot) => total + shotDurationSec(take, shot, holdSec), 0);
}

/**
 * An aircraft type code as takes write it: the simulator's `ATC MODEL`, which is either the code
 * (`A20N`) or, when not translated, a key such as `TT:ATCCOM.AC_MODEL_A20N.0.text` (some aircraft,
 * such as the A310, give it as `ATCCOM.AC_MODEL A310`).
 */
export function aircraftModel(raw: string): string {
  const key = /^(?:TT:)?ATCCOM\.AC_MODEL[_ ]?(.*?)(?:\.0\.text)?$/i.exec(raw.trim());
  return (key?.[1] ?? raw).trim().toUpperCase();
}

/**
 * Whether a take is for this aircraft type (`ATC MODEL`; empty or absent when unknown): it is
 * unbound, or bound to this type. Players list only these.
 */
export function takeForAircraft(take: Take, model: string | undefined): boolean {
  const models = take.when.aircraft;
  if (!models) return true;
  const flown = aircraftModel(model ?? '');
  return models.some((m) => aircraftModel(m) === flown);
}

/** Why a take does not fit this aircraft or what it is doing now, or `null` when it does. */
export function takeMismatch(
  take: Take,
  aircraft: {
    readonly onGround: boolean;
    readonly groundSpeedKt: number;
    /** `ATC MODEL`; empty or absent when unknown. */
    readonly model?: string | undefined;
    /** Where it is; absent when unknown. */
    readonly position?: WorldPoint | undefined;
  },
): string | null {
  const { onGround, minGroundSpeedKt, maxGroundSpeedKt, aircraft: models } = take.when;
  if (models && !takeForAircraft(take, aircraft.model))
    return `Only for the ${models.map(aircraftModel).join(', ')}.`;
  if (onGround === true && !aircraft.onGround) return 'Only on the ground.';
  if (onGround === false && aircraft.onGround) return 'Only in flight.';
  if (minGroundSpeedKt !== undefined && aircraft.groundSpeedKt < minGroundSpeedKt)
    return `Above ${String(minGroundSpeedKt)} kt only.`;
  if (maxGroundSpeedKt !== undefined && aircraft.groundSpeedKt > maxGroundSpeedKt)
    return onGround === true && maxGroundSpeedKt <= 2 ? 'Stopped only.' : 'Taxi speed only.';
  const first = take.shots[0];
  if (first?.kind === 'world' && aircraft.position) {
    const metres = distanceBetween(aircraft.position, first.at);
    if (metres > first.rangeM) return `Too far: ${distanceText(metres)} from the camera.`;
  }
  return null;
}

/** A distance for the player: `850 m`, `2.4 km`. */
export const distanceText = (metres: number): string =>
  metres < 999.5 ? `${metres.toFixed(0)} m` : `${(metres / 1000).toFixed(1)} km`;

const fitted = ([x, y, z]: Vec3, f: Fit, keepY = false): Vec3 => [
  x * f.x,
  keepY ? y : y * f.y,
  z * f.z + f.shiftZ,
];

/** Maps a take's point (a key or a look target) onto the aircraft flown now. */
type Mapping = (p: Vec3, keepY?: boolean) => Vec3;

/** The point of interest a path is `near`, on both aircraft; `null` when it fits like any other shot. */
function nearPoint(
  take: Take,
  shot: Shot,
  aircraft: AircraftSize | null | undefined,
): { readonly made: Vec3; readonly flown: Vec3 } | null {
  if (shot.kind !== 'path' || shot.near === undefined || take.fit.scaleBy === 'none') return null;
  const made = take.fit.points?.[shot.near];
  const flown = aircraft?.points?.[shot.near];
  return made && flown && aircraft.wingspanM > 0 ? { made, flown } : null;
}

/**
 * How a shot's points map onto the aircraft flown now. A path `near` a point of interest that
 * both aircraft have keeps its offset from that point, scaled like the rest of the take: a
 * camera before the left engine of an A320 is before the left engine of any twin. Otherwise the
 * take's fit.
 */
export function shotMapping(
  take: Take,
  shot: Shot,
  f: Fit,
  aircraft: AircraftSize | null | undefined,
): Mapping {
  const plain: Mapping = (p, keepY = false) => fitted(p, f, keepY);
  const near = nearPoint(take, shot, aircraft);
  if (!near) return plain;
  const { made, flown } = near;
  return ([x, y, z], keepY = false) => [
    flown[0] + (x - made[0]) * f.x,
    keepY ? y : flown[1] + (y - made[1]) * f.y,
    flown[2] + (z - made[2]) * f.z,
  ];
}

/** Camera position (aircraft frame) of one shot at `u` (eased progress 0…1). */
function shotPosition(
  shot: CameraShot,
  u: number,
  f: Fit,
  map: Mapping,
  pose: Pose,
  anchor: WorldPoint | null,
): Vec3 {
  switch (shot.kind) {
    case 'orbit': {
      const a = lerp(shot.fromDeg, shot.toDeg, u) * RAD;
      const r = shot.radius;
      return fitted([r * Math.sin(a), shot.height, r * Math.cos(a)], f);
    }
    case 'path':
      // Walk-around heights are a person's eye above the ground: they do not scale.
      return map(spline(shot.keys, u), shot.fromGround === true);
    case 'fixed':
      return anchor ? toAircraft(pose, anchor) : [0, 0, 0];
    case 'world':
      return toAircraft(pose, shot.at);
  }
}

/** Where a fixed shot's camera stands, and how far away the aircraft may be from it. */
interface FixedAnchor {
  readonly at: WorldPoint;
  readonly rangeM: number;
}

/**
 * Lays out a fixed shot's world point from the aircraft as it is when the shot starts. Its range is
 * the LOD ring, or more when the take puts the camera farther out.
 */
function fixedAnchor(
  shot: CameraShot,
  f: Fit,
  pose: Pose,
  maxDistanceM: number,
): FixedAnchor | null {
  if (shot.kind !== 'fixed') return null;
  const { ahead, aheadSec, side, up, aboveGround } = shot.anchor;
  const distance =
    ahead !== undefined ? ahead * f.z + f.shiftZ : pose.groundSpeedKt * KT * (aheadSec ?? 0);
  // A camera on a tripod keeps its height; one placed from the aircraft scales with it.
  const height = aboveGround ? up - pose.altitudeAboveGround : up * f.y;
  const x = side * f.x;
  return {
    at: toWorld(pose, [x, height, distance]),
    rangeM: Math.max(maxDistanceM, Math.hypot(x, height, distance) / FIXED_START_OF_RANGE),
  };
}

/**
 * The aircraft flown now, in its own frame: a fuselage from tail to nose, the wings across a band
 * of its length, and the tailplane. Boxes, a little larger than the aircraft.
 */
export interface Outline {
  readonly spanM: number;
  readonly lengthM: number;
  readonly noseM: number;
  readonly halfHeightM: number;
}

/** The flown aircraft's outline: what the module measured, else the take's own aircraft fitted. */
export function aircraftOutline(
  fit: TakeFit,
  f: Fit,
  aircraft: AircraftSize | null | undefined,
): Outline {
  const known = aircraft && aircraft.wingspanM > 0 ? aircraft : null;
  const span = known ? known.wingspanM : fit.wingspanM * f.x;
  const length =
    known?.lengthM !== undefined && known.lengthM > 0 ? known.lengthM : fit.lengthM * f.z;
  const nose = known?.noseM ?? fit.noseM * f.z + f.shiftZ;
  return {
    spanM: span,
    lengthM: length,
    noseM: nose,
    halfHeightM: Math.max(MIN_OUTLINE_HEIGHT_M, length * OUTLINE_HEIGHT_OF_LENGTH),
  };
}

/** Whether `p` (the aircraft's own axes) is within the margin of the outline. */
export function insideOutline([x, y, z]: Vec3, o: Outline): boolean {
  const m = OUTLINE_MARGIN_M;
  if (Math.abs(y) >= o.halfHeightM + m) return false;
  const tail = o.noseM - o.lengthM;
  const box = (halfWidth: number, from: number, to: number): boolean =>
    Math.abs(x) < halfWidth + m && z > from - m && z < to + m;
  return (
    box(Math.max(MIN_FUSELAGE_RADIUS_M, o.spanM * FUSELAGE_RADIUS_OF_SPAN), tail, o.noseM) ||
    box(
      o.spanM / 2,
      tail + o.lengthM * WING_FROM_TAIL_OF_LENGTH,
      o.noseM - o.lengthM * WING_FROM_NOSE_OF_LENGTH,
    ) ||
    box(o.spanM * TAILPLANE_OF_SPAN, tail, tail + o.lengthM * TAILPLANE_OF_LENGTH)
  );
}

/**
 * Whether a shot is worked out level (the aircraft's heading only) and keeps a straight horizon:
 * cameras that stay put, the ones placed from the ground, and those that ask for it. The others ride
 * with the aircraft, in its own axes.
 */
const isLevel = (shot: CameraShot): boolean => {
  switch (shot.kind) {
    case 'fixed':
    case 'world':
      return true;
    case 'orbit':
      return shot.level === true;
    case 'path':
      return shot.level === true || shot.fromGround === true;
  }
};

/**
 * Plays a take: call `frame` on every simulator frame with the time since the start. Each fixed
 * shot's world anchor is laid out from the pose of the first frame that shot sees.
 */
export function createRun(take: Take, options: RunOptions = {}): Run {
  const f = fitTo(take.fit, options.aircraft);
  const durations = take.shots.map((shot) => shotDurationSec(take, shot, options.holdSec));
  const durationSec = durations.reduce((a, b) => a + b, 0);
  const maxDistance = options.maxDistanceM ?? DEFAULT_MAX_DISTANCE_M;
  const minAbove = options.minAboveGroundM ?? MIN_ABOVE_GROUND_M;
  const anchors = new Map<number, FixedAnchor | null>();
  const maps = take.shots.map((shot) => shotMapping(take, shot, f, options.aircraft));
  const outline = aircraftOutline(take.fit, f, options.aircraft);
  const nears = take.shots.map((shot) => nearPoint(take, shot, options.aircraft));
  /**
   * The fixed shots that had the camera behind the aircraft, in their range (it went by), and the
   * world shots that had the aircraft in their range.
   */
  const passed = new Set<number>();
  return {
    take,
    durationSec,
    scale: f.x,
    fit: f,
    frame(elapsedSec, pose) {
      if (elapsedSec >= durationSec || elapsedSec < 0) return null;
      let startSec = 0;
      let index = 0;
      for (; index < take.shots.length - 1; index++) {
        const length = durations[index] ?? 0;
        if (elapsedSec < startSec + length) break;
        startSec += length;
      }
      const shot = take.shots[index];
      const shotSec = durations[index] ?? 0;
      if (!shot) return null;
      if (shot.kind === 'view') {
        return {
          kind: 'view',
          shot: index,
          view: { type: shot.view.type, index: shot.view.index },
        };
      }
      if (!anchors.has(index)) anchors.set(index, fixedAnchor(shot, f, pose, maxDistance));
      const u = EASE[shot.ease ?? 'inOut'](Math.min(1, (elapsedSec - startSec) / shotSec));
      const map = maps[index] ?? ((p: Vec3) => fitted(p, f));
      const anchor = anchors.get(index) ?? null;
      const raw = shotPosition(shot, u, f, map, pose, anchor?.at ?? null);
      if (shot.kind === 'fixed') {
        if (length3(raw) > (anchor?.rangeM ?? maxDistance)) {
          // It rolled or flew past the camera, as the shot meant.
          return passed.has(index) ? { kind: 'passed', shot: index } : null;
        }
        if (raw[2] < 0) passed.add(index);
      }
      if (shot.kind === 'world') {
        if (length3(raw) > shot.rangeM) {
          return { kind: passed.has(index) ? 'passed' : 'outOfRange', shot: index };
        }
        passed.add(index);
      }
      if (
        (shot.kind === 'fixed' || shot.kind === 'world') &&
        insideOutline(levelToBody(pose, raw), outline)
      ) {
        return { kind: 'tooClose', shot: index };
      }
      const fromGround = shot.kind === 'path' && shot.fromGround === true;
      const ground = fromGround ? -pose.altitudeAboveGround : 0;
      // The ground is only known under the aircraft: a world camera is where its take says.
      const floor = shot.kind === 'world' ? -Infinity : -pose.altitudeAboveGround + minAbove;
      const level = isLevel(shot);
      // A level path near an engine keeps its offset from where the bank and pitch put that engine.
      const near = level && !fromGround ? nears[index] : null;
      let camera = raw;
      if (near) {
        const from = near.flown;
        const moved = bodyToLevel(pose, from);
        camera = [
          raw[0] + moved[0] - from[0],
          raw[1] + moved[1] - from[1],
          raw[2] + moved[2] - from[2],
        ];
      }
      const position: Vec3 = [camera[0], Math.max(camera[1] + ground, floor), camera[2]];
      const look = shot.look ?? { kind: 'target', point: [0, 0, 0] };
      let aim: { readonly pitch: number; readonly heading: number };
      if (look.kind === 'direction') {
        const { pitch, heading } = look;
        aim = { pitch, heading: shot.kind === 'world' ? wrap180(heading - pose.heading) : heading };
      } else {
        const fit = map(look.point);
        // A point of the aircraft pitches and banks with it; a height from the ground does not.
        const t = level && !fromGround ? bodyToLevel(pose, fit) : fit;
        const lead = (look.leadSec ?? 0) * pose.groundSpeedKt * KT;
        aim = lookAt(position, [t[0], t[1] + ground, t[2] + lead]);
      }
      // The simulator reads the camera in the aircraft's own axes, so a level one is turned into them.
      return level
        ? {
            kind: 'camera',
            shot: index,
            position: levelToBody(pose, position),
            ...levelAttitude(pose, aim.pitch, aim.heading),
          }
        : { kind: 'camera', shot: index, position, ...aim, bank: 0 };
    },
  };
}
