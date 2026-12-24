# ADR-0010: The camera is placed for the next frame

Status: accepted (2026-12-24)

## Context

MSFS 2020 takes a 6DOF camera only relative to the aircraft. A camera that stays at a place in the
world (`world` and `fixed` shots) is therefore moved against the aircraft's motion on every frame. The
simulator draws it one frame later, when the aircraft has moved on, so the ground near the camera shook
in passes and take-offs.

Spike S17 took the shaking apart:

- The attitude is one frame old. Far from the aircraft, a small turn moves the camera a lot. One frame
  of prediction removes this.
- The frames are uneven, 25 to 40 ms each, and at 40 m/s a miss of 3 ms is 12 cm. Assuming the usual step
  leaves this shaking as it was.
- The length of the next step can be known: the simulator's time follows real time, two frames late.

## Decision

- The module places the camera for where the aircraft will be on the next frame (`core/motion`). It
  carries on the aircraft's motion over its last two steps, attitude included.
- How far to carry it on comes from the real time the last frames were read at, not from the usual
  step.
- Without enough history (the start of a take, a jump, a pause) it uses the usual step, or the aircraft
  as it is.
- The evaluator doesn't change: it gets a predicted aircraft instead of the last one. The format and the
  golden vectors don't change either.

## Consequences

- The ground shakes about half as much. Some shaking stays while the aircraft moves: the next step is known
  to about 1.5 ms, not exactly.
- Nothing guesses what the pilot will do. A sudden move is off for a frame or two, by what it changed in
  about 0.03 s.
- Untested in MSFS 2024, which may time its frames differently.
