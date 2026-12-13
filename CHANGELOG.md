# Changelog

All notable changes. Versions follow [Semantic Versioning](https://semver.org/). The Release
workflow publishes the section whose heading matches the tag.

## [Unreleased]

### Added

- Take format v1 (`.sdtake`, `.sdpack`, `SD1.` share codes) with 20 built-in takes (CC0), among them Exterior cams: the
  aircraft's own exterior cameras (CAM 1 to 13) in turn.
- The WASM module plays takes every frame:
  - 6DOF moves and the aircraft's own views;
  - Stop gives the view back;
  - picking a view ends the take.
- The toolbar panel: the library ("Fits now / All", reasons for takes that don't fit), play/stop,
  hold time, share-code import, and module and aircraft status.
- Client data API for external apps (Remote Cockpit).
- Takes fit any aircraft: across by wingspan, along by length with the noses lined up. The
  module estimates the flown aircraft's shape from its eyepoint, engines and wingspan. Take format
  v2 adds `fit.noseM`; v1 files are migrated.
- Takes can be bound to aircraft types (`when.aircraft`, the simulator's `ATC MODEL`): Walk-around,
  Engine and Wing view play on the A320 family, Seats & windows and Exterior cams on the A32NX.
  Elsewhere they are greyed out with the reason.
- 6DOF cameras are placed from the flown aircraft's eyepoint (they were 15 m off on anything but
  the A32NX).
