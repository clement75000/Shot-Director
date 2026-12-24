# ADR-0009: Airport spots measure the ground themselves

Status: accepted (2026-12-24)

## Context

Airport spots are cameras beside the runways, placed from the simulator's own airport data. A `world`
camera needs a height above sea level, and nothing keeps it above the terrain (ADR-0008).

The airport data gives each runway one altitude and a slope. Spike S16 (MSFS 2020) compared them with
the ground: the altitude is one end's at Aspen and the middle's at Courchevel, and elsewhere it is
simply wrong, by up to 17 m at Madrid and 52 m at one of Seattle's runways. A camera 3 m up would be
under the ground or far above it. SimConnect gives the ground's height only under an object.

## Decision

- The module puts an object on the ground at each spot, reads `GROUND ALTITUDE` from it and removes it.
  The object is the simulator's own `VfxSpawner`, whose model has no shape to see.
- The runways' altitudes and slopes are not passed on at all.
- A spot whose ground could not be measured can't be played. It is not guessed.
- The panel measures every spot of an airport once, when the page opens, so Play has nothing to wait
  for.

## Consequences

- Up to 120 objects exist for about a tenth of a second when the page finds an airport.
- The heights are right to a few centimetres, beside the runway too, from 15 km away.
- Spots need that object. Where a simulator doesn't have it, they are listed but can't be played.
