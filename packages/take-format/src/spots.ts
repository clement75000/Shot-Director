import {
  distanceBetween,
  toAircraft,
  toWorld,
  wrap180,
  type Pose,
  type WorldPoint,
} from './geometry.ts';
import { FORMAT_VERSION, LIMITS, TAKE_FORMAT, type Take } from './schema.ts';

/**
 * Airport spots: cameras beside the runways around the aircraft, worked out from the simulator's
 * airport data. Each is played as an ordinary take with one `world` shot.
 *
 * The simulator's own runway altitudes and slopes are tens of metres off at many airports (spike
 * S16), so a spot has no height until the ground there has been measured.
 */

/** How far from a spot the aircraft may be: beyond, even an airliner is a dot. */
export const SPOT_RANGE_M = 400;
/** A spot ends when the aircraft leaves its range; this only ends one the aircraft waits beside. */
const SPOT_SEC = 120;
/** Every spot's camera, above the ground. */
const SPOT_HEIGHT_M = 3;
/**
 * How far from the runway's edge a camera stands beside a runway this wide or wider. Beside a narrower
 * one it is closer in proportion: a small airport's wall, trees and houses begin sooner.
 */
const FULL_WIDTH_M = 45;
const THRESHOLD_SIDE_M = 15;
const SIDE_M = 20;
/** Never closer: an aircraft's wing reaches past the edge of a narrow strip. */
const MIN_SIDE_M = 8;
/** An airport with more runways than this shows its longest ones (the module measures 128 places). */
const MAX_RUNWAYS = 20;

export interface RunwayEnd {
  /** As painted: `09`, `18R`. */
  readonly name: string;
  /** How far past the end of the runway its landing threshold is (a displaced threshold). */
  readonly thresholdM: number;
}

/** A runway, by its centre. */
export interface Runway {
  readonly latitude: number;
  readonly longitude: number;
  /** Degrees true, from the primary end to the secondary one. */
  readonly heading: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly primary: RunwayEnd;
  readonly secondary: RunwayEnd;
}

export interface Airport {
  readonly icao: string;
  readonly name: string;
  /** Metres above mean sea level. */
  readonly altitude: number;
  readonly runways: readonly Runway[];
}

export type SpotKind = 'threshold' | 'touchdown' | 'departure';

export interface AirportSpot {
  /** Its take's id. */
  readonly id: string;
  readonly kind: SpotKind;
  /** `18R threshold`. */
  readonly title: string;
  readonly description: string;
  readonly latitude: number;
  readonly longitude: number;
}

export interface RunwaySpots {
  /** `18R / 36L`. */
  readonly name: string;
  readonly runway: Runway;
  readonly spots: readonly AirportSpot[];
}

const WORDS: Readonly<Record<SpotKind, { readonly title: string; readonly description: string }>> =
  {
    threshold: { title: 'threshold', description: 'Landings come over the start of the runway.' },
    touchdown: { title: 'touchdown', description: 'Landings, where the wheels touch.' },
    departure: { title: 'departure end', description: 'Take-offs climb past the far end.' },
  };

const place = (at: { readonly latitude: number; readonly longitude: number }): WorldPoint => ({
  latitude: at.latitude,
  longitude: at.longitude,
  altitude: 0,
});

const poseAt = (runway: Runway, heading: number): Pose => ({
  ...place(runway),
  altitudeAboveGround: 0,
  heading,
  groundSpeedKt: 0,
});

/** The spots of one end: `ahead` runs from the runway's centre the way aircraft land and take off. */
function endSpots(icao: string, runway: Runway, end: RunwayEnd, heading: number): AirportSpot[] {
  const pose = poseAt(runway, heading);
  const half = runway.lengthM / 2;
  const threshold = -half + end.thresholdM;
  const beside = (fullM: number): number =>
    runway.widthM / 2 + Math.max(MIN_SIDE_M, fullM * Math.min(1, runway.widthM / FULL_WIDTH_M));
  const spot = (kind: SpotKind, right: number, ahead: number): AirportSpot => {
    const { latitude, longitude } = toWorld(pose, [right, 0, ahead]);
    const id = `spot-${icao}-${end.name}-${kind}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    return {
      id: id.slice(0, LIMITS.idLength),
      kind,
      title: `${end.name} ${WORDS[kind].title}`,
      description: WORDS[kind].description,
      latitude,
      longitude,
    };
  };
  // Wheels touch some 300 m in, sooner on a short strip.
  const touchdown = Math.min(300, (half - threshold) * 0.3);
  return [
    spot('threshold', beside(THRESHOLD_SIDE_M), threshold - 60),
    spot('touchdown', beside(SIDE_M), threshold + touchdown),
    spot('departure', beside(SIDE_M), half),
  ];
}

/** Every runway of an airport with its spots, six each: three for each way it is used. */
export function airportSpots(airport: Airport): RunwaySpots[] {
  return [...airport.runways]
    .sort((a, b) => b.lengthM - a.lengthM)
    .slice(0, MAX_RUNWAYS)
    .map((runway) => ({
      name: [runway.primary.name, runway.secondary.name].join(' / '),
      runway,
      spots: [
        ...endSpots(airport.icao, runway, runway.primary, runway.heading),
        ...endSpots(airport.icao, runway, runway.secondary, runway.heading + 180),
      ],
    }));
}

/** How far a place is to the side of a runway's centre line, and past its end (0 beside it). */
function offRunway(
  from: WorldPoint,
  runway: Runway,
): { readonly across: number; readonly beyond: number } {
  const [across, , along] = toAircraft(poseAt(runway, runway.heading), place(from));
  return {
    across: Math.abs(across),
    beyond: Math.max(0, Math.abs(along) - runway.lengthM / 2),
  };
}

/** Metres from a place to the nearest point of a runway's centre line, along the ground. */
export function distanceToRunway(from: WorldPoint, runway: Runway): number {
  const { across, beyond } = offRunway(from, runway);
  return Math.hypot(across, beyond);
}

/**
 * The runways in the order an aircraft at `from` is likely to use them. Not simply the nearest first:
 * on final, another runway's end can be closer than the one ahead. So distance along the centre line
 * counts for less than distance from it and, in flight, so does a runway the aircraft doesn't point
 * along (`flyingDeg`: its true heading, absent on the ground).
 */
export function byLikelyRunway(
  from: WorldPoint,
  runways: readonly RunwaySpots[],
  flyingDeg?: number,
): readonly RunwaySpots[] {
  const off = (r: RunwaySpots): number => {
    const { across, beyond } = offRunway(from, r.runway);
    const turned = flyingDeg === undefined ? 0 : Math.abs(wrap180(flyingDeg - r.runway.heading));
    // A runway is used both ways: 170° off is 10° off. Each degree counts like 50 m.
    return across + beyond * 0.2 + Math.min(turned, 180 - turned) * 50;
  };
  return [...runways].sort((a, b) => off(a) - off(b));
}

/** Metres from the aircraft to a spot; `groundM` is the ground's height there. */
export const distanceToSpot = (from: WorldPoint, spot: AirportSpot, groundM: number): number =>
  distanceBetween(from, { ...place(spot), altitude: groundM + SPOT_HEIGHT_M });

/**
 * The ground's height at a spot, or `null` when what the simulator gave can't be right: where it has
 * not loaded the terrain, it answers 0.
 */
export function spotGround(airport: Airport, measured: number | null | undefined): number | null {
  if (measured === null || measured === undefined) return null;
  if (Math.abs(measured - airport.altitude) > 500) return null;
  if (measured === 0 && Math.abs(airport.altitude) > 20) return null;
  return measured;
}

/** The take a spot plays, looking at the aircraft from 3 m above the ground measured there. */
export function spotTake(airport: Airport, spot: AirportSpot, groundM: number): Take {
  return {
    format: TAKE_FORMAT,
    version: FORMAT_VERSION,
    id: spot.id,
    title: `${airport.icao} ${spot.title}`,
    description: spot.description,
    when: {},
    // Beside a runway, not beside an aircraft: nothing in it scales.
    fit: { wingspanM: 36, lengthM: 38, noseM: 16, scaleBy: 'none' },
    shots: [
      {
        kind: 'world',
        durationSec: SPOT_SEC,
        at: {
          latitude: spot.latitude,
          longitude: spot.longitude,
          altitude: groundM + SPOT_HEIGHT_M,
        },
        rangeM: SPOT_RANGE_M,
      },
    ],
  };
}
