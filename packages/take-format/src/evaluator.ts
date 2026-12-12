import {
  KT,
  RAD,
  length3,
  lerp,
  lookAt,
  spline,
  toAircraft,
  toWorld,
  type Pose,
  type Vec3,
  type WorldPoint,
} from './geometry.ts';
import {
  LIMITS,
  type CameraShot,
  type Ease,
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
 * Default distance at which a fixed camera lets the aircraft go. Found live on the A32NX in MSFS
 * 2020: between 60 and 90 m the simulator draws the coarser model (gear doors open, blurred
 * livery). Players set their own per aircraft.
 */
export const DEFAULT_MAX_DISTANCE_M = 55;
/** How far a take adapts to another aircraft's size. */
export const FIT_SCALE_MIN = 0.25;
export const FIT_SCALE_MAX = 4;

/** The size of the aircraft flown now, when known. */
export interface AircraftSize {
  readonly wingspanM: number;
  readonly lengthM?: number;
}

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
      readonly pitch: number;
      readonly heading: number;
    }
  | {
      readonly kind: 'view';
      readonly shot: number;
      readonly view: Extract<Shot, { kind: 'view' }>['view'];
    };

export interface Run {
  readonly take: Take;
  readonly durationSec: number;
  readonly scale: number;
  /** The frame `elapsedSec` into the take, or `null` once it is over. Call in time order. */
  frame(elapsedSec: number, pose: Pose): Frame | null;
}

const EASE: Readonly<Record<Ease, (t: number) => number>> = {
  linear: (t) => t,
  inOut: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t),
  in: (t) => 1 - Math.cos((Math.PI * t) / 2),
  out: (t) => Math.sin((Math.PI * t) / 2),
};

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** How much a take is scaled for the aircraft flown now (1 when unknown or not wanted). */
export function fitScale(fit: TakeFit, aircraft: AircraftSize | null | undefined): number {
  if (!aircraft || fit.scaleBy === 'none' || !(aircraft.wingspanM > 0)) return 1;
  const ratio =
    fit.scaleBy === 'length' && aircraft.lengthM !== undefined && aircraft.lengthM > 0
      ? aircraft.lengthM / fit.lengthM
      : aircraft.wingspanM / fit.wingspanM;
  return clamp(ratio, FIT_SCALE_MIN, FIT_SCALE_MAX);
}

/** A shot's length, with the hold time for takes of held shots. */
export function shotDurationSec(take: Take, shot: Shot, holdSec: number | undefined): number {
  if (take.holds !== true || holdSec === undefined) return shot.durationSec;
  return clamp(holdSec, LIMITS.holdMinSec, LIMITS.holdMaxSec);
}

export function takeDurationSec(take: Take, holdSec?: number): number {
  return take.shots.reduce((total, shot) => total + shotDurationSec(take, shot, holdSec), 0);
}

/** Why a take does not fit what the aircraft is doing now, or `null` when it does. */
export function takeMismatch(
  take: Take,
  aircraft: { readonly onGround: boolean; readonly groundSpeedKt: number },
): string | null {
  const { onGround, minGroundSpeedKt, maxGroundSpeedKt } = take.when;
  if (onGround === true && !aircraft.onGround) return 'Only on the ground.';
  if (onGround === false && aircraft.onGround) return 'Only in flight.';
  if (minGroundSpeedKt !== undefined && aircraft.groundSpeedKt < minGroundSpeedKt)
    return `Above ${String(minGroundSpeedKt)} kt only.`;
  if (maxGroundSpeedKt !== undefined && aircraft.groundSpeedKt > maxGroundSpeedKt)
    return onGround === true && maxGroundSpeedKt <= 2 ? 'Stopped only.' : 'Taxi speed only.';
  return null;
}

const scaled = ([x, y, z]: Vec3, s: number, keepY = false): Vec3 => [
  x * s,
  keepY ? y : y * s,
  z * s,
];

/** Camera position (aircraft frame) of one shot at `u` (eased progress 0…1). */
function shotPosition(
  shot: CameraShot,
  u: number,
  s: number,
  pose: Pose,
  anchor: WorldPoint | null,
): Vec3 {
  switch (shot.kind) {
    case 'orbit': {
      const a = lerp(shot.fromDeg, shot.toDeg, u) * RAD;
      const r = shot.radius * s;
      return [r * Math.sin(a), shot.height * s, r * Math.cos(a)];
    }
    case 'path':
      // Walk-around heights are a person's eye above the ground: they do not scale.
      return scaled(spline(shot.keys, u), s, shot.fromGround === true);
    case 'fixed':
      return anchor ? toAircraft(pose, anchor) : [0, 0, 0];
  }
}

/** Lays out a fixed shot's world point from the aircraft as it is when the shot starts. */
function fixedAnchor(shot: CameraShot, s: number, pose: Pose): WorldPoint | null {
  if (shot.kind !== 'fixed') return null;
  const { ahead, aheadSec, side, up, aboveGround } = shot.anchor;
  const distance = ahead !== undefined ? ahead * s : pose.groundSpeedKt * KT * (aheadSec ?? 0);
  // A camera on a tripod keeps its height; one placed from the aircraft scales with it.
  const height = aboveGround ? up - pose.altitudeAboveGround : up * s;
  return toWorld(pose, [side * s, height, distance]);
}

/**
 * Plays a take: call `frame` on every simulator frame with the time since the start. Each fixed
 * shot's world anchor is laid out from the pose of the first frame that shot sees.
 */
export function createRun(take: Take, options: RunOptions = {}): Run {
  const s = fitScale(take.fit, options.aircraft);
  const durations = take.shots.map((shot) => shotDurationSec(take, shot, options.holdSec));
  const durationSec = durations.reduce((a, b) => a + b, 0);
  const maxDistance = options.maxDistanceM ?? DEFAULT_MAX_DISTANCE_M;
  const minAbove = options.minAboveGroundM ?? MIN_ABOVE_GROUND_M;
  const anchors = new Map<number, WorldPoint | null>();
  return {
    take,
    durationSec,
    scale: s,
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
      if (shot.kind === 'view') return { kind: 'view', shot: index, view: shot.view };
      if (!anchors.has(index)) anchors.set(index, fixedAnchor(shot, s, pose));
      const u = EASE[shot.ease ?? 'inOut'](Math.min(1, (elapsedSec - startSec) / shotSec));
      const raw = shotPosition(shot, u, s, pose, anchors.get(index) ?? null);
      if (shot.kind === 'fixed' && length3(raw) > maxDistance) return null;
      const ground =
        shot.kind === 'path' && shot.fromGround === true ? -pose.altitudeAboveGround : 0;
      const floor = -pose.altitudeAboveGround + minAbove;
      const position: Vec3 = [raw[0], Math.max(raw[1] + ground, floor), raw[2]];
      const look = shot.look ?? { kind: 'target', point: [0, 0, 0] };
      if (look.kind === 'direction') {
        return { kind: 'camera', shot: index, position, pitch: look.pitch, heading: look.heading };
      }
      const t = scaled(look.point, s);
      const lead = (look.leadSec ?? 0) * pose.groundSpeedKt * KT;
      return {
        kind: 'camera',
        shot: index,
        position,
        ...lookAt(position, [t[0], t[1] + ground, t[2] + lead]),
      };
    },
  };
}
