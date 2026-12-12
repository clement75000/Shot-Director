# ADR-0003: Playback in a standalone WASM module, CommBus to the panel

Status: accepted (2026-12-12). Spikes S1, S2 and S11 confirm or replace it.

## Context

The panel is a Coherent GT page. It can be closed, undocked or throttled, and its timers aren't
frame-accurate. Remote Cockpit plays camera moves from an external SimConnect client; a toolbar
add-on cannot require one.

## Decision

- A **standalone WASM module**, built against the MSFS 2020 SDK so one package serves both
  simulators, plays takes on every simulation frame:
  - it reads the frame data while playing and once a second otherwise;
  - it times takes by `SIMULATION TIME`;
  - it places the camera with `SimConnect_CameraSetRelative6DOF`;
  - it writes `CAMERA STATE` / `CAMERA VIEW TYPE AND INDEX` for view shots.
- The panel talks to it over the **CommBus**:
  - `SD_CMD` carries commands;
  - `SD_REPLY` and `SD_STATUS` carry replies and status.
  - Messages are versioned JSON (protocol v1).
- External apps use the same JSON through two SimConnect **client data areas**,
  `ShotDirector.Command` and `ShotDirector.Status`.
- All state lives in the module. The panel only mirrors it.

## Consequences

- A take keeps playing with the panel closed, and any client sees the same status.
- If WASM can't call `SimConnect_CameraSetRelative6DOF` (S1), the module won't load. The fallback
  is an external companion on 2020 and the SU5 Camera API on 2024, in a 2024-only variant,
  because a 2020-built module can't import 2024-only functions.
