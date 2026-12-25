import { DEFAULT_MAX_DISTANCE_M, aircraftModel } from '@shot-director/take-format';
import * as z from 'zod/mini';
import type { Status } from '../protocol.ts';
import type { KeyValueStore } from '../storage.ts';

/**
 * The LOD ring per aircraft (docs/product-spec.md, "Guards"): how far out the simulator still
 * draws the aircraft's full model. Past it a fixed camera lets the aircraft go, takes are played
 * closer in (detail.ts), and Shape warns. It is worked out from the wingspan until the player sets
 * one for the aircraft type.
 */
export const RINGS_KEY = 'SHOT_DIRECTOR_RINGS';
export const RING_MIN_M = 20;
export const RING_MAX_M = 200;
export const RING_STEP_M = 5;
const STORED_VERSION = 1;

export type Rings = Readonly<Record<string, number>>;

const storedSchema = z.object({ v: z.number(), rings: z.record(z.string(), z.number()) });

/**
 * The key an aircraft's ring is kept under: its type (`ATC MODEL`, the same for every livery), or
 * its title when the simulator gives no type. `null` while no aircraft is known.
 */
export function aircraftKey(status: Status | null): string | null {
  const aircraft = status?.aircraft;
  if (!aircraft) return null;
  const model = aircraftModel(aircraft.model ?? '');
  if (model !== '') return `model:${model}`;
  const title = aircraft.title.trim();
  return title === '' ? null : `title:${title}`;
}

/**
 * The simulator picks the model by the aircraft's size on screen, so a larger aircraft stays detailed
 * farther out. Measured on the A32NX only (36 m span, MSFS 2020): right at 80 m, wrong at 90 m.
 */
const RING_OF_SPAN = 2;

/** The ring an aircraft of this wingspan gets until the player sets one: 55 m, more for airliners. */
export const autoRing = (wingspanM: number | undefined): number =>
  Math.max(DEFAULT_MAX_DISTANCE_M, clampRing((wingspanM ?? 0) * RING_OF_SPAN));

/** How a ring key reads: `model:A20N` → `A20N`. */
export const ringLabel = (key: string): string => key.slice(key.indexOf(':') + 1);

/** A ring in its range and on its step. */
export function clampRing(m: number): number {
  const stepped = Math.round(m / RING_STEP_M) * RING_STEP_M;
  return Math.min(RING_MAX_M, Math.max(RING_MIN_M, stepped));
}

/** The ring for this aircraft: the player's, or the automatic one. */
export const ringFor = (rings: Rings, key: string | null, wingspanM: number | undefined): number =>
  (key === null ? undefined : rings[key]) ?? autoRing(wingspanM);

/** Sets an aircraft's ring; `null` forgets it, so it is automatic again. */
export function withRing(rings: Rings, key: string, m: number | null): Rings {
  const rest = Object.fromEntries(Object.entries(rings).filter(([k]) => k !== key));
  return m === null ? rest : { ...rest, [key]: clampRing(m) };
}

export interface SavedRings {
  load(): Rings;
  save(rings: Rings): void;
}

export function savedRings(store: KeyValueStore): SavedRings {
  const encode = (rings: Rings): string => JSON.stringify({ v: STORED_VERSION, rings });
  /** What the store holds, as this would write it: an unchanged ring list is not written again. */
  let written = encode({});
  return {
    load() {
      const text = store.get(RINGS_KEY);
      let value: unknown = null;
      try {
        value = text === null ? null : JSON.parse(text);
      } catch {
        value = null;
      }
      const parsed = storedSchema.safeParse(value);
      const rings: Rings = parsed.success
        ? Object.fromEntries(
            Object.entries(parsed.data.rings)
              .filter(([, m]) => Number.isFinite(m))
              .map(([k, m]) => [k, clampRing(m)]),
          )
        : {};
      written = encode(rings);
      return rings;
    },
    save(rings) {
      const text = encode(rings);
      if (text === written) return;
      store.set(RINGS_KEY, text);
      written = text;
    },
  };
}
