# ADR-0007: Keyframes come from Shot Director's own camera

Status: accepted (2026-12-14)

## Context

Phase 3's editor would be quickest to use with a "capture this view" button: the player flies the
drone to a spot and adds it as a keyframe. Spike S6 found, in MSFS 2020 on 2026-12-14 (A32NX,
parked):

- no SimVar gives the camera's position, and the SDK has no call that reads the camera;
- while the drone was flown and turned, every camera SimVar stayed the same, so its orientation
  can't be read either;
- in the cockpit view, `CAMERA GAMEPLAY PITCH YAW:0/1` follows the player's head look.

## Decision

- Keyframes are placed with Shot Director's own camera: the editor moves it (from the panel, and
  by scrubbing), and the module always knows its pose, since it sets it.
- No "capture the drone's view" in MSFS 2020.
- A cockpit look may be captured later: the eyepoint (S4) plus `CAMERA GAMEPLAY PITCH YAW` give a
  direction from a known place.
- The spike's results are in [spikes.md](../spikes.md).

## Consequences

The editor needs its own camera controls in the panel (move, turn, nudge) rather than relying on
the drone. Placing a key by hand is slower than flying the drone to it. MSFS 2024's Camera API
may read the camera's pose: if it does, the 2024 variant (roadmap, "Later") can add drone capture
without changing the format.
