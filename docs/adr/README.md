# Architecture decision records

One file per decision that is hard to reverse: `NNNN-title.md`, with the context, the decision
and its consequences. A spike that fails gets an ADR for the fallback it takes.

| ADR                                              | Decision                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [0001](0001-monorepo.md)                         | One pnpm + Turborepo monorepo for the format, the panel, the module and the package     |
| [0002](0002-typescript-reference-cpp-runtime.md) | TypeScript reference, C++ runtime, golden vectors in between                            |
| [0003](0003-wasm-driver-and-commbus.md)          | Playback in a standalone WASM module; the panel talks to it over the CommBus            |
| [0004](0004-licence-and-reuse.md)                | GPL-3.0-only; code ported from Remote Cockpit; presets CC0                              |
| [0005](0005-distribution.md)                     | CI builds, App-Installer mirrors releases, the package uploaded to flightsim.to by hand |
| [0006](0006-no-fov-in-msfs-2020.md)              | No field of view in takes: MSFS 2020 can't set the zoom (spike S5)                      |
| [0007](0007-keyframes-from-our-own-camera.md)    | Keyframes come from Shot Director's own camera, not the drone (spike S6)                |
| [0008](0008-rigid-by-default-level-by-choice.md) | Cameras ride with the aircraft unless a take asks for level; world cameras: own range   |
| [0009](0009-spots-measure-the-ground.md)         | Airport spots measure the ground: the airport data's altitudes are wrong (spike S16)    |
| [0010](0010-predict-the-next-frame.md)           | The camera is placed for where the aircraft will be on the next frame (spike S17)       |
| [0011](0011-cues-in-the-module.md)               | Cues (a trigger and a take) are armed in the module, not written in takes               |
