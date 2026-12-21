import {
  ENGINE_POINTS,
  type AircraftSize,
  estimatedHeightAboveGroundM,
  shapeSize,
  takeGuards,
  traceTake,
  type Guard,
  type Points,
  type ShapeSize,
  type Take,
  type TakeTrace,
} from '@shot-director/take-format';
import type { Status } from '../protocol.ts';

/** The id of the take Shape plays while the player tunes it (never saved). */
export const PREVIEW_ID = 'shape-preview';

/** The speed a preview assumes for a take that needs the aircraft rolling while it is parked. */
export const TYPICAL_TAXI_KT = 15;

/**
 * The aircraft flown now exactly as the module plays takes on it: no nose until it is measured or
 * read, so takes fit it with no shift, as they play. `null` while no aircraft is known.
 */
export function aircraftFromStatus(status: Status | null): AircraftSize | null {
  const aircraft = status?.aircraft;
  if (!aircraft) return null;
  const { wingspanM, lengthM, noseM } = aircraft;
  const points = aircraftPoints(aircraft);
  return {
    wingspanM,
    ...(lengthM === undefined ? {} : { lengthM }),
    ...(noseM === undefined ? {} : { noseM }),
    ...(points === undefined ? {} : { points }),
  };
}

/**
 * The size a take is shaped on: the aircraft flown now, as the module measures it, with its nose
 * estimated when it is not known (a frame to draw in; fit takes with `aircraftFromStatus`).
 */
export function sizeFromStatus(status: Status | null): ShapeSize {
  return shapeSize(aircraftFromStatus(status));
}

/** The engines (`engine1` first) and the gear the module reports, as points of interest. */
export function aircraftPoints({
  engines,
  gear,
}: Pick<NonNullable<Status['aircraft']>, 'engines' | 'gear'>): Points | undefined {
  const entries = ENGINE_POINTS.flatMap((name, i) => {
    const e = engines?.[i];
    return e ? [[name, e] as const] : [];
  });
  if (entries.length === 0 && !gear) return undefined;
  return {
    ...Object.fromEntries(entries),
    ...(gear?.nose ? { gearNose: gear.nose } : {}),
    ...(gear ? { gearLeft: gear.left, gearRight: gear.right } : {}),
  };
}

/**
 * The ground speed to draw a take at: the aircraft's own when the take can play at it, otherwise
 * a speed it can play at (a roadside camera needs the aircraft rolling).
 */
export function previewSpeedKt(take: Take, groundSpeedKt: number): number {
  const { minGroundSpeedKt: min, maxGroundSpeedKt: max } = take.when;
  if (min !== undefined && groundSpeedKt < min) return Math.max(min, TYPICAL_TAXI_KT);
  if (max !== undefined && groundSpeedKt > max) return max;
  return groundSpeedKt;
}

export interface ShapePreview {
  readonly trace: TakeTrace;
  readonly guards: readonly Guard[];
}

/**
 * What the camera will do with this take on this aircraft now, and what to warn about, with the
 * aircraft's LOD ring.
 */
export function previewTake(
  take: Take,
  size: ShapeSize,
  status: Status | null,
  ringM: number,
): ShapePreview {
  const aircraft = status?.aircraft;
  // Until the module says otherwise, assume the aircraft sits on the ground (where flights start).
  const onGround = aircraft?.onGround ?? true;
  const trace = traceTake(take, {
    aircraft: size,
    groundSpeedKt: previewSpeedKt(take, aircraft?.groundSpeedKt ?? 0),
    maxDistanceM: ringM,
    ...(onGround ? { aboveGroundM: estimatedHeightAboveGroundM(size.wingspanM) } : {}),
  });
  return { trace, guards: takeGuards(trace, size, ringM) };
}
