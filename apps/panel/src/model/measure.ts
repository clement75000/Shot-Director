import { FORMAT_VERSION, LIMITS, TAKE_FORMAT, type Take } from '@shot-director/take-format';
import type { Status } from '../protocol.ts';

/**
 * Measuring the aircraft (docs/ux-flows.md, "Measure the aircraft"). Takes fit an aircraft by its
 * nose and length, which the module only estimates. Here the player finds both with Shot
 * Director's own camera: it looks along the fuselage at the nose (or the tail), and the player
 * moves it in until it just goes inside the skin, which is plain to see, then just out again.
 * The camera's place is then the nose (or the tail), in the frame takes play in.
 */

/** The id of the take that holds the measuring camera (never saved). */
export const MEASURE_ID = 'measure-aircraft';

export type MeasureEnd = 'nose' | 'tail';
export const MEASURE_ENDS: readonly MeasureEnd[] = ['nose', 'tail'];

/** Where the measuring camera is: metres ahead of the reference point, and up from it. */
export interface CameraSpot {
  readonly alongM: number;
  readonly upM: number;
}

export interface Measurement {
  readonly nose: CameraSpot;
  readonly tail: CameraSpot;
}

/** The camera's steps along the aircraft (coarse, fine) and up, metres. */
export const ALONG_STEPS_M = [1, 0.1] as const;
export const UP_STEP_M = 0.2;
/** The camera starts this far outside the estimated nose and tail. */
const START_OUTSIDE_M = 1;
/**
 * The nose is usually a little below the eyepoint, and an airliner's tail cone sweeps up above it
 * (the A32NX's ends 1.2 m above its eyepoint).
 */
const NOSE_BELOW_EYE_M = 0.3;
const TAIL_ABOVE_EYE_M = 1;
/** Until the module has read the eyepoint. */
const DEFAULT_EYE_HEIGHT_M = 1;
/** The format's bounds for the nose (`fit.noseM`) and the length (`fit.lengthM`). */
const MAX_NOSE_M = 120;
const MIN_LENGTH_M = 1;
const MAX_LENGTH_M = 120;
/** How far ahead of the camera it looks (any distance along the axis would do). */
const LOOK_M = 30;

const tenth = (m: number): number => Math.round(m * 10) / 10;
const clamp = (m: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, m));

/**
 * Where the camera starts: just outside the nose and the tail the module knows now (its estimate,
 * or an earlier measurement). `null` while the aircraft's nose is not known yet.
 */
export function startMeasurement(aircraft: Status['aircraft']): Measurement | null {
  if (aircraft?.noseM === undefined || !aircraft.lengthM) return null;
  const eye = aircraft.eyeHeightM ?? DEFAULT_EYE_HEIGHT_M;
  return {
    nose: { alongM: tenth(aircraft.noseM + START_OUTSIDE_M), upM: tenth(eye - NOSE_BELOW_EYE_M) },
    tail: {
      alongM: tenth(aircraft.noseM - aircraft.lengthM - START_OUTSIDE_M),
      upM: tenth(eye + TAIL_ABOVE_EYE_M),
    },
  };
}

/**
 * The camera moved `m` metres in (towards the middle of the aircraft) or out (`m` < 0). The nose
 * camera goes in by going back, the tail camera by going forward.
 */
export function movedIn(spot: CameraSpot, end: MeasureEnd, m: number): CameraSpot {
  const along = spot.alongM + (end === 'nose' ? -m : m);
  return { ...spot, alongM: tenth(clamp(along, -MAX_NOSE_M - MAX_LENGTH_M, MAX_NOSE_M)) };
}

/** The camera moved `m` metres up (down when `m` < 0). */
export function movedUp(spot: CameraSpot, m: number): CameraSpot {
  const up = spot.upM + m;
  return { ...spot, upM: tenth(clamp(up, -LIMITS.maxCoordinateM, LIMITS.maxCoordinateM)) };
}

/** The measurement as the module keeps it, or `null` when the format can't hold it. */
export function measuredFit(m: Measurement): { lengthM: number; noseM: number } | null {
  const noseM = m.nose.alongM;
  const lengthM = tenth(noseM - m.tail.alongM);
  if (Math.abs(noseM) > MAX_NOSE_M || lengthM < MIN_LENGTH_M || lengthM > MAX_LENGTH_M) return null;
  return { lengthM, noseM };
}

/**
 * The take that holds the camera at `spot`, looking along the aircraft's axis at its nose (from
 * ahead) or its tail (from behind). It plays as written (`scaleBy: none`), and only parked, where
 * the module lets it down to 0.2 m above the ground (the `measure` option).
 */
export function measureTake(end: MeasureEnd, spot: CameraSpot): Take {
  const { alongM, upM } = spot;
  const look = alongM + (end === 'nose' ? -LOOK_M : LOOK_M);
  return {
    format: TAKE_FORMAT,
    version: FORMAT_VERSION,
    id: MEASURE_ID,
    title: end === 'nose' ? 'Measuring the nose' : 'Measuring the tail',
    when: { onGround: true },
    fit: { wingspanM: 10, lengthM: 10, noseM: 0, scaleBy: 'none' },
    shots: [
      {
        kind: 'path',
        durationSec: LIMITS.shotMaxSec,
        ease: 'linear',
        keys: [
          [0, upM, alongM],
          [0, upM, alongM],
        ],
        look: { kind: 'target', point: [0, upM, look] },
      },
    ],
  };
}

/** How a camera spot reads: "13.6 m ahead", "23.4 m behind". */
export function alongLabel(alongM: number): string {
  return alongM >= 0 ? `${alongM.toFixed(1)} m ahead` : `${(-alongM).toFixed(1)} m behind`;
}
