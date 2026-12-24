import { describe, expect, it } from 'vitest';
import { takeMismatch } from './evaluator.ts';
import { toAircraft, toWorld } from './geometry.ts';
import { takeSchema } from './schema.ts';
import {
  SPOT_RANGE_M,
  airportSpots,
  byLikelyRunway,
  distanceToRunway,
  distanceToSpot,
  spotGround,
  spotTake,
  type Airport,
  type AirportSpot,
  type Runway,
} from './spots.ts';

const runway = (over: Partial<Runway> = {}): Runway => ({
  latitude: 52.316596,
  longitude: 4.738684,
  heading: 183.2,
  lengthM: 3300,
  widthM: 45,
  primary: { name: '18C', thresholdM: 0 },
  secondary: { name: '36C', thresholdM: 450 },
  ...over,
});
const airport = (runways: readonly Runway[], over: Partial<Airport> = {}): Airport => ({
  icao: 'EHAM',
  name: 'Schiphol',
  altitude: -3.7,
  runways,
  ...over,
});

/** Where a spot is from the runway's centre: metres right of, and along, a heading. */
const from = (r: Runway, heading: number, spot: AirportSpot | undefined): readonly number[] => {
  if (!spot) throw new Error('no such spot');
  const pose = { ...r, altitude: 0, altitudeAboveGround: 0, heading, groundSpeedKt: 0 };
  const [right, , ahead] = toAircraft(pose, { ...spot, altitude: 0 });
  return [right, ahead];
};
const near = (actual: readonly number[], expected: readonly number[]): void => {
  expected.forEach((e, i) => {
    expect(Math.abs((actual[i] ?? NaN) - e)).toBeLessThan(1);
  });
};

describe('airportSpots', () => {
  it('puts three spots beside each end of a runway, on the right of the way it is used', () => {
    const r = runway();
    const [only] = airportSpots(airport([r]));
    expect(only?.name).toBe('18C / 36C');
    expect(only?.spots.map((s) => s.title)).toEqual([
      '18C threshold',
      '18C touchdown',
      '18C departure end',
      '36C threshold',
      '36C touchdown',
      '36C departure end',
    ]);
    const spots = only?.spots ?? [];
    near(from(r, r.heading, spots[0]), [37.5, -1710]);
    near(from(r, r.heading, spots[1]), [42.5, -1350]);
    near(from(r, r.heading, spots[2]), [42.5, 1650]);
    // The other way round, and 450 m in: its threshold is displaced.
    near(from(r, r.heading + 180, spots[3]), [37.5, -1260]);
    near(from(r, r.heading + 180, spots[4]), [42.5, -900]);
    near(from(r, r.heading + 180, spots[5]), [42.5, 1650]);
  });

  it('brings the touchdown closer on a short strip', () => {
    const r = runway({ lengthM: 500, secondary: { name: '36', thresholdM: 0 } });
    const [only] = airportSpots(airport([r]));
    near(from(r, r.heading, only?.spots[1]), [42.5, -100]);
  });

  it('stands closer to a narrow runway, but never within 8 m of its edge', () => {
    const sides = (widthM: number): number[] => {
      const r = runway({ widthM });
      const spots = airportSpots(airport([r]))[0]?.spots ?? [];
      return spots.slice(0, 3).map((s) => from(r, r.heading, s)[0] ?? NaN);
    };
    near(sides(60), [45, 50, 50]);
    near(sides(30), [25, 28.3, 28.3]);
    near(sides(20), [18, 18.9, 18.9]);
    near(sides(10), [13, 13, 13]);
  });

  it('keeps the longest runways when an airport has very many', () => {
    const many = Array.from({ length: 30 }, (_, i) => runway({ lengthM: 500 + i * 10 }));
    const spots = airportSpots(airport(many));
    expect(spots).toHaveLength(20);
    expect(spots[0]?.runway.lengthM).toBe(790);
    // What the module measures at once.
    expect(spots.flatMap((r) => r.spots).length).toBeLessThanOrEqual(128);
  });
});

describe('distanceToRunway', () => {
  it('is to the nearest point of the centre line', () => {
    const r = runway({ heading: 0 });
    const at = (north: number, east: number) => ({
      latitude: r.latitude + north / 111_194.9,
      longitude: r.longitude + east / (111_194.9 * Math.cos((r.latitude * Math.PI) / 180)),
      altitude: 900,
    });
    expect(distanceToRunway(at(1000, 200), r)).toBeCloseTo(200, 0);
    expect(distanceToRunway(at(1950, 400), r)).toBeCloseTo(500, 0);
  });
});

describe('byLikelyRunway', () => {
  // Schiphol as the simulator gives it (MSFS 2020, 2026-12-24): centre, heading, length, ends.
  const schiphol = airport(
    (
      [
        [52.317521, 4.771579, 86.797, 3460, '09', '27'],
        [52.316596, 4.738684, 183.217, 3298, '18C', '36C'],
        [52.306084, 4.778768, 183.249, 3401, '18L', '36R'],
        [52.345639, 4.710394, 183.195, 3799, '18R', '36L'],
        [52.307208, 4.793258, 221.196, 2021, '22', '04'],
        [52.296167, 4.755569, 237.912, 3445, '24', '06'],
      ] as const
    ).map(([latitude, longitude, heading, lengthM, primary, secondary]) =>
      runway({
        latitude,
        longitude,
        heading,
        lengthM,
        primary: { name: primary, thresholdM: 0 },
        secondary: { name: secondary, thresholdM: 0 },
      }),
    ),
  );
  const spots = airportSpots(schiphol);
  const approaches = spots.flatMap((r) =>
    [0, 180].flatMap((turn) =>
      [500, 1500, 3000, 6000].map((out) => ({
        name: `${turn === 0 ? r.runway.primary.name : r.runway.secondary.name}, ${String(out)} m out`,
        expected: r.name,
        heading: r.runway.heading + turn,
        at: toWorld(
          {
            ...r.runway,
            altitude: 100,
            altitudeAboveGround: 100,
            heading: r.runway.heading + turn,
            groundSpeedKt: 0,
          },
          [0, 0, -r.runway.lengthM / 2 - out],
        ),
      })),
    ),
  );

  it.each(approaches)(
    'puts the runway ahead first on final for $name',
    ({ at, expected, heading }) => {
      // Straight in, and pointing 6° into a crosswind either way.
      for (const crab of [0, 6, -6])
        expect(byLikelyRunway(at, spots, heading + crab)[0]?.name).toBe(expected);
    },
  );

  it('goes by position alone on the ground, where the aircraft points anywhere', () => {
    for (const r of spots) {
      const beside = toWorld(
        { ...r.runway, altitude: 0, altitudeAboveGround: 0, groundSpeedKt: 0 },
        [60, 0, -r.runway.lengthM / 2 + 50],
      );
      expect(byLikelyRunway(beside, spots)[0]?.name).toBe(r.name);
    }
  });
});

describe('spotGround', () => {
  it('drops a height that can’t be right', () => {
    const high = airport([], { altitude: 481 });
    expect(spotGround(high, 484.2)).toBe(484.2);
    expect(spotGround(high, 0)).toBeNull();
    expect(spotGround(airport([], { altitude: 1700 }), 12)).toBeNull();
    // By the sea, 0 is a height like another.
    expect(spotGround(airport([], { altitude: 2 }), 0)).toBe(0);
    expect(spotGround(high, null)).toBeNull();
    expect(spotGround(high, undefined)).toBeNull();
  });
});

describe('spotTake', () => {
  const field = airport([runway()]);
  const spot = airportSpots(field)[0]?.spots[0];
  if (!spot) throw new Error('no spot');
  const take = spotTake(field, spot, -3.7);

  it('is a valid take with one world camera, 3 m above the ground', () => {
    expect(takeSchema.safeParse(take).success).toBe(true);
    expect(take.id).toBe('spot-eham-18c-threshold');
    expect(take.title).toBe('EHAM 18C threshold');
    const [shot] = take.shots;
    expect(shot?.kind === 'world' && shot.at.altitude).toBeCloseTo(-0.7);
    expect(shot?.kind === 'world' && shot.rangeM).toBe(SPOT_RANGE_M);
  });

  it('plays near the spot only', () => {
    const at = { ...spot, altitude: 50 };
    const flying = { onGround: false, groundSpeedKt: 140 };
    expect(takeMismatch(take, { ...flying, position: at })).toBeNull();
    const far = { ...at, latitude: at.latitude + 0.01 };
    expect(takeMismatch(take, { ...flying, position: far })).toBe(
      'Too far: 1.1 km from the camera.',
    );
    expect(distanceToSpot(at, spot, -3.7)).toBeCloseTo(50.7, 1);
  });
});
