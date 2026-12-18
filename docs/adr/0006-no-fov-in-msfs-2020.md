# ADR-0006: No field of view in takes (MSFS 2020)

Status: accepted (2026-12-14)

## Context

The product spec planned FOV keys in a take's look, if spike S5 allowed them. S5 found, in
MSFS 2020 on 2026-12-14 (A32NX, parked):

- the player's zoom keys do nothing while a 6DOF take plays;
- the `ZOOM_IN`, `ZOOM_OUT` and `ZOOM_1X` events sent through SimConnect are accepted but do
  nothing, even in the cockpit view with no take playing;
- the zoom SimVars `COCKPIT CAMERA ZOOM`, `CHASE CAMERA ZOOM` and `DRONE CAMERA FOV` can be
  written, and the cockpit one zooms the cockpit view, but none of them changes the 6DOF camera,
  whether written during a take or before it;
- `SimConnect_CameraSetRelative6DOF` sets a position and angles only.

A re-run on 2026-12-18 tried the routes the first run left out, and none changed the frame: the
`ZOOM_PLUS`/`ZOOM_MINUS`, `ZOOM_IN_FINE`/`ZOOM_OUT_FINE` and `VIEW1_ZOOM_SET`/`VIEW2_ZOOM_SET`
events from SimConnect, the zoom events fired from inside the simulator (as a gauge or
`trigger_key_event` would), and the zoom SimVars written from inside it.

So neither the module nor the player can change the field of view during a take.

## Decision

- Takes have no field of view. The format gets no FOV field, and the module never touches the
  zoom.
- Framing comes from distance alone: a tighter shot puts the camera closer.
- The spike's results are in [spikes.md](../spikes.md).

## Consequences

Presets and the editor frame shots by placing the camera, as they already do. A take plays with
whatever zoom the 6DOF camera has. FOV can come back with the MSFS 2024 Camera API variant
(roadmap, "Later") if that API offers it; it would need a new format version and a migration.
