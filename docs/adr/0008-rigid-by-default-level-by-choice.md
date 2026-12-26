# ADR-0008: Moving cameras ride with the aircraft, level ones are a choice

Status: accepted (2026-12-24)

## Context

The take format said that the camera frame stays level. It doesn't: MSFS reads a 6DOF camera in the
aircraft's own axes. Spike S13 (MSFS 2020, XCub, 10° nose up and 25° banked) confirmed it for the
angles as well as the position, and found that the bank is positive to the left.

So orbits and paths have always pitched and banked with the aircraft. Fixed cameras stayed where
they were put, but their horizon tilted, and a walk-around behind a parked tailwheel aircraft went
under the ground.

Phase 4 also adds cameras at a place in the world, for airport spots. The LOD ring that ends a fixed
camera (55 m by default) is too short for them. Spike S14 found that the camera holds to 2 km, and
that a light aircraft is a dot by 500 m.

## Decision

- **Rigid stays the default** for orbits and paths, so every existing take looks the same. A take asks
  for a straight horizon with `level: true` (format v6).
- Fixed, world and `fromGround` cameras are always level: they stand in the world, not on the
  aircraft.
- Level cameras are worked out in the heading-only frame, with aircraft points turned into it. They are
  converted to the aircraft's axes once, at the end, bank included.
- A `world` shot gives its place in latitude, longitude and metres above sea level, and its own
  `rangeM`, 1000 m at most. Leaving the range finishes the take. Starting outside it is refused, or
  ends the take as `outOfRange` when an earlier shot was playing.

## Consequences

- Fixed cameras and walk-arounds look different on a pitched or banked aircraft: that is the fix.
- Takes saved or shared from this version are v6, and older versions refuse them ("needs a newer Shot
  Director").
- Only the ground under the aircraft is known, so nothing keeps a world camera above the terrain:
  whoever places it has to.
- A walk-around takes the ground as horizontal. On a slope, a camera a few metres away is a little high
  or low.
