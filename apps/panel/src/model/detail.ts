import {
  aircraftOutline,
  fitTo,
  length3,
  shotMapping,
  spline,
  type AircraftSize,
  type Shot,
  type Take,
  type Vec3,
} from '@shot-director/take-format';
import * as z from 'zod/mini';
import type { KeyValueStore } from '../storage.ts';

/**
 * Keeps the aircraft detailed (docs/ux-flows.md, "Settings"): a take whose camera moves with the
 * aircraft and goes past its LOD ring is played closer in. Found live on the A32NX in MSFS 2020:
 * from 90 m the simulator's simpler model shows a gear door hanging open, and the takes made on a
 * single go hundreds of metres out once scaled to it.
 *
 * Each shot's distances are pressed together rather than cut off at the ring, so a push-in stays a
 * push-in; the angle the aircraft is seen from does not change.
 */

/** Distances up to this share of the limit stay as they are; the ones past it share the rest. */
const KEEP_OF_LIMIT = 0.6;
/** Room around the farthest point of the aircraft (nose, tail or wingtip) that is never pressed. */
const CLEAR_OF_AIRCRAFT = 1.25;
/** How finely a shot is looked at for its nearest and farthest points. */
const SAMPLES = 60;

const at = (p: Vec3, distance: number): Vec3 => {
  const k = distance / length3(p);
  return [p[0] * k, p[1] * k, p[2] * k];
};
/** To the millimetre: enough for a camera, and short in the command. */
const mm = (v: number): number => Math.round(v * 1000) / 1000;

function closerShot(take: Take, shot: Shot, aircraft: AircraftSize, limitM: number): Shot | null {
  const fit = fitTo(take.fit, aircraft);
  if (shot.kind === 'path' && shot.fromGround !== true) {
    const map = shotMapping(take, shot, fit, aircraft);
    const keys = shot.keys.map((k) => map(k));
    const distances = Array.from({ length: SAMPLES + 1 }, (_, i) =>
      length3(spline(keys, i / SAMPLES)),
    );
    const farthest = Math.max(...distances);
    if (farthest <= limitM) return null;
    const keep = limitM * KEEP_OF_LIMIT;
    const from = Math.max(keep, Math.min(...distances));
    // Never more than 1: a camera that hardly moves out there hardly moves closer in.
    const press = Math.min(1, (limitM - keep) / Math.max(farthest - from, 1));
    // The mapping is a scale and an offset on each axis: its inverse gives the take's own numbers.
    const origin = map([0, 0, 0]);
    const one = map([1, 1, 1]);
    const back = (v: number, axis: 0 | 1 | 2): number =>
      mm((v - origin[axis]) / (one[axis] - origin[axis]));
    return {
      ...shot,
      keys: keys.map((p) => {
        const d = length3(p);
        const pressed = limitM - (farthest - d) * press;
        const [x, y, z] = d <= keep ? p : at(p, Math.min(limitM, Math.max(keep, pressed)));
        return [back(x, 0), back(y, 1), back(z, 2)];
      }),
    };
  }
  if (shot.kind === 'orbit') {
    // A circle stays a circle: its radius and height shrink together.
    const reach = Math.hypot(shot.radius * Math.max(fit.x, fit.z), shot.height * fit.y);
    const room = limitM - Math.abs(fit.shiftZ);
    if (reach <= room || room <= 0) return null;
    const k = room / reach;
    return { ...shot, radius: mm(shot.radius * k), height: mm(shot.height * k) };
  }
  // Fixed and world cameras stand where the aircraft goes by, walk-arounds are at eye height beside
  // it, and the aircraft's own views are where they are.
  return null;
}

/**
 * The take with its moving cameras kept within the ring on this aircraft, or `null` when it already
 * is. A ring set tighter than the aircraft's own size is widened, so no camera is brought into it.
 */
export function closerTake(take: Take, aircraft: AircraftSize | null, ringM: number): Take | null {
  if (!aircraft || !(aircraft.wingspanM > 0)) return null;
  const o = aircraftOutline(take.fit, fitTo(take.fit, aircraft), aircraft);
  const extent = Math.max(o.spanM / 2, Math.abs(o.noseM), Math.abs(o.lengthM - o.noseM));
  const limit = Math.max(ringM, (extent * CLEAR_OF_AIRCRAFT) / KEEP_OF_LIMIT);
  const closer = take.shots.map((shot) => closerShot(take, shot, aircraft, limit));
  if (closer.every((shot) => shot === null)) return null;
  return { ...take, shots: take.shots.map((shot, i) => closer[i] ?? shot) };
}

export const KEEP_DETAILED_KEY = 'SHOT_DIRECTOR_KEEP_DETAILED';

/** The player's switch, kept between sessions: on until they turn it off. */
export const loadKeepDetailed = (store: KeyValueStore): boolean =>
  store.get(KEEP_DETAILED_KEY) !== 'off';
export const saveKeepDetailed = (store: KeyValueStore, on: boolean): void => {
  store.set(KEEP_DETAILED_KEY, on ? 'on' : 'off');
};

export const FULL_DISTANCE_KEY = 'SHOT_DIRECTOR_FULL_DISTANCE';
const STORED_VERSION = 1;
const fullDistanceSchema = z.object({ v: z.number(), takes: z.array(z.string()) });

/**
 * The takes the player lets go as far out as they were made, each for one aircraft type: too far on
 * an airliner can be fine on a single.
 */
export type FullDistance = ReadonlySet<string>;

/** How a take is listed there: the aircraft's ring key (rings.ts) and the take's library key. */
export const fullDistanceKey = (aircraft: string | null, entryKey: string): string =>
  `${aircraft ?? ''}|${entryKey}`;

export function loadFullDistance(store: KeyValueStore): FullDistance {
  try {
    const value: unknown = JSON.parse(store.get(FULL_DISTANCE_KEY) ?? 'null');
    const parsed = fullDistanceSchema.safeParse(value);
    return new Set(parsed.success ? parsed.data.takes : []);
  } catch {
    return new Set();
  }
}
export const saveFullDistance = (store: KeyValueStore, takes: FullDistance): void => {
  store.set(FULL_DISTANCE_KEY, JSON.stringify({ v: STORED_VERSION, takes: [...takes] }));
};

/** The list with this take on it, or off it when it was. */
export function toggled(takes: FullDistance, key: string): FullDistance {
  const next = new Set(takes);
  if (!next.delete(key)) next.add(key);
  return next;
}
