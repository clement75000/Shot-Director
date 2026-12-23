/**
 * Geometry shared by the evaluator. Aircraft frame, metres: x right, y up, z forward, origin at the
 * aircraft's reference point (`PLANE LATITUDE/LONGITUDE`). Angles in degrees: heading right of the
 * nose, -180…180; pitch positive looking up.
 *
 * Ported from Remote-Cockpit `packages/domain/src/cockpit/camera-travel.ts` (same author, GPL-3.0),
 * where these formulas were checked live in MSFS 2020. The C++ runtime (`wasm/src/core`) mirrors
 * them operation for operation, so both give the same numbers (golden vectors).
 */
export type Vec3 = readonly [x: number, y: number, z: number];

export const EARTH_RADIUS_M = 6_371_000;
export const RAD = Math.PI / 180;
/** Metres per second in one knot. */
export const KT = 0.514444;

export interface WorldPoint {
  readonly latitude: number;
  readonly longitude: number;
  /** Metres above mean sea level. */
  readonly altitude: number;
}

/** What the evaluator needs from the aircraft, every simulator frame. */
export interface Pose extends WorldPoint {
  /** Metres from the reference point down to the ground. */
  readonly altitudeAboveGround: number;
  /** Degrees true. */
  readonly heading: number;
  /** Knots. */
  readonly groundSpeedKt: number;
  /** Degrees, nose up. Level when absent. */
  readonly pitch?: number;
  /** Degrees, right wing down. Level when absent. */
  readonly bank?: number;
}

export const wrap180 = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A point in the aircraft frame (heading only, level) → a fixed world point. */
export function toWorld(pose: Pose, [x, y, z]: Vec3): WorldPoint {
  const h = pose.heading * RAD;
  const north = z * Math.cos(h) - x * Math.sin(h);
  const east = z * Math.sin(h) + x * Math.cos(h);
  return {
    latitude: pose.latitude + north / EARTH_RADIUS_M / RAD,
    longitude: pose.longitude + east / (EARTH_RADIUS_M * Math.cos(pose.latitude * RAD)) / RAD,
    altitude: pose.altitude + y,
  };
}

/** A fixed world point → the aircraft frame, level (heading only): see `levelToBody`. */
export function toAircraft(pose: Pose, p: WorldPoint): Vec3 {
  const north = (p.latitude - pose.latitude) * RAD * EARTH_RADIUS_M;
  const east =
    (p.longitude - pose.longitude) * RAD * EARTH_RADIUS_M * Math.cos(pose.latitude * RAD);
  const h = pose.heading * RAD;
  return [
    east * Math.cos(h) - north * Math.sin(h),
    p.altitude - pose.altitude,
    east * Math.sin(h) + north * Math.cos(h),
  ];
}

/**
 * A point in the level aircraft frame (heading only) → the aircraft's own axes, pitch and bank
 * included, which is how the simulator reads a 6DOF camera. Nose up 10°, a camera the aircraft has
 * rolled 30 m past would otherwise sit 5 m too low: under the ground, for a tailwheel aircraft.
 */
export function levelToBody(pose: Pose, [x, y, z]: Vec3): Vec3 {
  const t = (pose.pitch ?? 0) * RAD;
  const b = (pose.bank ?? 0) * RAD;
  const up = y * Math.cos(t) - z * Math.sin(t); // undo the pitch
  const forward = y * Math.sin(t) + z * Math.cos(t);
  return [x * Math.cos(b) - up * Math.sin(b), x * Math.sin(b) + up * Math.cos(b), forward]; // the bank
}

/** Look angles from `from` towards `to`. */
export function lookAt(from: Vec3, to: Vec3): { readonly pitch: number; readonly heading: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  return {
    pitch: Math.atan2(dy, Math.hypot(dx, dz)) / RAD,
    heading: wrap180(Math.atan2(dx, dz) / RAD),
  };
}

/** Catmull-Rom through `keys` (at least two), `u` in 0…1, keys evenly spaced in time. */
export function spline(keys: readonly Vec3[], u: number): Vec3 {
  const n = keys.length - 1;
  const f = Math.min(Math.max(u, 0) * n, n - 1e-9);
  const i = Math.floor(f);
  const t = f - i;
  const at = (k: number): Vec3 => keys[Math.min(n, Math.max(0, k))] ?? [0, 0, 0];
  const p0 = at(i - 1);
  const p1 = at(i);
  const p2 = at(i + 1);
  const p3 = at(i + 2);
  const axis = (k: 0 | 1 | 2): number =>
    0.5 *
    (2 * p1[k] +
      (-p0[k] + p2[k]) * t +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
      (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t * t * t);
  return [axis(0), axis(1), axis(2)];
}

export const length3 = ([x, y, z]: Vec3): number => Math.hypot(x, y, z);
