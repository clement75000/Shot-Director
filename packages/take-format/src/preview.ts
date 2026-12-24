import { EARTH_RADIUS_M, KT, RAD, length3, type Pose, type Vec3 } from './geometry.ts';
import {
  DEFAULT_MAX_DISTANCE_M,
  FUSELAGE_RADIUS_OF_SPAN,
  MIN_FUSELAGE_RADIUS_M,
  createRun,
  fitTo,
  type AircraftSize,
} from './evaluator.ts';
import type { Take } from './schema.ts';

/**
 * Where a take puts the camera, worked out ahead of time for the panel's vector previews and its
 * guards. It runs the reference evaluator against an aircraft flying straight and level, so what
 * the preview draws is what the module will do (fixed cameras included: the aircraft moves past
 * them at the preview's ground speed). World shots are left out: where the aircraft will be from
 * them isn't known ahead of time.
 */
export interface PreviewOptions {
  /** The aircraft flown now (the take adapts to it). */
  readonly aircraft?: AircraftSize | null;
  /** Ground speed of the imaginary aircraft, knots. */
  readonly groundSpeedKt?: number;
  readonly holdSec?: number;
  readonly maxDistanceM?: number;
  /**
   * How high the aircraft's reference point is above the ground, metres. Default: an estimate from
   * its size for takes that work from the ground, otherwise high enough to never meet it.
   */
  readonly aboveGroundM?: number;
}

export interface ShotTrace {
  readonly shot: number;
  /** Camera positions in the aircraft frame (x right, y up, z ahead), in time order. */
  readonly points: readonly Vec3[];
  /** Where the camera looks, when it looks at a point of the aircraft. */
  readonly target: Vec3 | null;
}

export interface TakeTrace {
  readonly shots: readonly ShotTrace[];
  readonly durationSec: number;
  /** When the take ends early (a fixed camera lost the aircraft); `null` when it plays out. */
  readonly endsAtSec: number | null;
  /**
   * Why it ends early: the aircraft left the LOD ring, it reached a fixed camera, or it went past
   * one out to the ring (the shot is over: no guard).
   */
  readonly endsBecause: 'ring' | 'tooClose' | 'passed' | null;
}

/** At most this many samples, whatever the take's length. */
const MAX_SAMPLES = 600;
const MIN_STEP_SEC = 0.1;
/** High enough that the ground floor never moves the camera in the preview. */
const IN_FLIGHT_M = 1000;

/**
 * Roughly how high an aircraft of this wingspan holds its reference point above the ground when it
 * sits on its wheels (about 3.6 m for an A320, 1.1 m for a C172).
 */
export const estimatedHeightAboveGroundM = (wingspanM: number): number =>
  Math.max(1, wingspanM * 0.1);

/** Whether a take places cameras from the ground (so the preview needs the ground's height). */
const fromGround = (take: Take): boolean =>
  take.when.onGround === true ||
  take.shots.some(
    (s) =>
      (s.kind === 'path' && s.fromGround === true) || (s.kind === 'fixed' && s.anchor.aboveGround),
  );

/** The pose of an aircraft rolling or flying north at `speedKt`, `t` seconds after it starts. */
function straightPose(t: number, speedKt: number, aboveGroundM: number): Pose {
  const metres = speedKt * KT * t;
  return {
    latitude: metres / EARTH_RADIUS_M / RAD,
    longitude: 0,
    altitude: aboveGroundM,
    altitudeAboveGround: aboveGroundM,
    heading: 0,
    groundSpeedKt: speedKt,
  };
}

export function traceTake(take: Take, options: PreviewOptions = {}): TakeTrace {
  const run = createRun(take, {
    ...(options.holdSec === undefined ? {} : { holdSec: options.holdSec }),
    aircraft: options.aircraft ?? null,
    maxDistanceM: options.maxDistanceM ?? DEFAULT_MAX_DISTANCE_M,
  });
  const speed = options.groundSpeedKt ?? 0;
  const aboveGround =
    options.aboveGroundM ??
    (fromGround(take)
      ? estimatedHeightAboveGroundM(options.aircraft?.wingspanM ?? take.fit.wingspanM)
      : IN_FLIGHT_M);
  const durationSec = run.durationSec;
  const step = Math.max(MIN_STEP_SEC, durationSec / MAX_SAMPLES);
  const byShot = new Map<number, Vec3[]>();
  let endsAtSec: number | null = null;
  let endsBecause: TakeTrace['endsBecause'] = null;
  for (let i = 0; ; i++) {
    // The last sample sits just before the end: at the end itself the take is over.
    const t = Math.min(i * step, durationSec - 1e-6);
    const frame = run.frame(t, straightPose(t, speed, aboveGround));
    const world = frame !== null && take.shots[frame.shot]?.kind === 'world';
    if (!world && (!frame || frame.kind === 'tooClose' || frame.kind === 'passed')) {
      endsAtSec = t;
      endsBecause = frame ? frame.kind : 'ring';
      break;
    }
    if (frame.kind === 'camera' && !world) {
      const points = byShot.get(frame.shot) ?? [];
      points.push(frame.position);
      byShot.set(frame.shot, points);
    }
    if (t >= durationSec - 1e-6) break;
  }
  const f = fitTo(take.fit, options.aircraft);
  const shots = take.shots.flatMap((shot, index): ShotTrace[] => {
    const points = byShot.get(index);
    if (!points || shot.kind === 'view') return [];
    const look = shot.look ?? { kind: 'target', point: [0, 0, 0] };
    const target: Vec3 | null =
      look.kind === 'target'
        ? [look.point[0] * f.x, look.point[1] * f.y, look.point[2] * f.z + f.shiftZ]
        : null;
    return [{ shot: index, points, target }];
  });
  return { shots, durationSec, endsAtSec, endsBecause };
}

/**
 * What the editor warns about while the player shapes a take (docs/product-spec.md, "Guards"). The
 * module keeps the camera above the ground on its own, so that one is not a warning.
 */
export type Guard =
  /** The camera goes past the LOD ring, where the simulator draws a coarser aircraft. */
  | { readonly kind: 'beyondRing'; readonly distanceM: number; readonly ringM: number }
  /** A fixed camera loses the aircraft at the ring, so the take ends before its time. */
  | { readonly kind: 'endsEarly'; readonly atSec: number; readonly ringM: number }
  /** The aircraft reaches a fixed camera, so the take ends before its time. */
  | { readonly kind: 'reachesCamera'; readonly atSec: number }
  /** The camera passes through the fuselage (6DOF cameras have no collision). */
  | { readonly kind: 'throughAircraft' };

/** Distance from `p` to the fuselage's centre line, from the tail to the nose. */
function fromFuselage([x, y, z]: Vec3, noseM: number, lengthM: number): number {
  const along = Math.min(noseM, Math.max(noseM - lengthM, z));
  return Math.hypot(x, y, z - along);
}

/** The guards for a traced take, on an aircraft of this size. */
export function takeGuards(
  trace: TakeTrace,
  aircraft: Required<Omit<AircraftSize, 'points'>>,
  maxDistanceM: number = DEFAULT_MAX_DISTANCE_M,
): Guard[] {
  const guards: Guard[] = [];
  if (
    trace.endsAtSec !== null &&
    trace.endsAtSec < trace.durationSec - 0.5 &&
    trace.endsBecause !== 'passed'
  ) {
    guards.push(
      trace.endsBecause === 'tooClose'
        ? { kind: 'reachesCamera', atSec: trace.endsAtSec }
        : { kind: 'endsEarly', atSec: trace.endsAtSec, ringM: maxDistanceM },
    );
  }
  const points = trace.shots.flatMap((s) => s.points);
  const farthest = points.reduce((max, p) => Math.max(max, length3(p)), 0);
  if (farthest > maxDistanceM + 0.5) {
    guards.push({ kind: 'beyondRing', distanceM: farthest, ringM: maxDistanceM });
  }
  const radius = Math.max(MIN_FUSELAGE_RADIUS_M, aircraft.wingspanM * FUSELAGE_RADIUS_OF_SPAN);
  if (points.some((p) => fromFuselage(p, aircraft.noseM, aircraft.lengthM) < radius)) {
    guards.push({ kind: 'throughAircraft' });
  }
  return guards;
}

/** What the panel says for a guard. */
export function guardMessage(guard: Guard): string {
  switch (guard.kind) {
    case 'beyondRing':
      return `Goes ${String(Math.round(guard.distanceM))} m out: past ${String(guard.ringM)} m the simulator draws a simpler aircraft.`;
    case 'endsEarly':
      return guard.atSec < 0.5
        ? `Starts more than ${String(guard.ringM)} m from the aircraft, so it would end at once.`
        : `The aircraft leaves the ${String(guard.ringM)} m ring after ${String(Math.round(guard.atSec))} s, and the take ends there.`;
    case 'reachesCamera':
      return guard.atSec < 0.5
        ? 'Starts inside the aircraft, so it would end at once.'
        : `The aircraft reaches the camera after ${String(Math.round(guard.atSec))} s, and the take ends there.`;
    case 'throughAircraft':
      return 'Passes through the aircraft: the camera has no collision.';
  }
}
