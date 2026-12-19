# Shot Director

**Create, play and share camera moves in Microsoft Flight Simulator 2020, from the in-game
toolbar, for any aircraft.** MSFS 2024 is the aim too, but it is not tested yet
([spikes](docs/spikes.md)).

> Phase 1 (Play + Shape), before the private beta. The package plays the 42 built-in takes, shapes
> your own and shares them. See [docs/roadmap.md](docs/roadmap.md) for what comes next, and
> [docs/spikes.md](docs/spikes.md) for what is being checked in the simulators right now.

## What it does

- **Play**: pick a take (an orbit at the gate, a roadside taxi shot, a takeoff chase, a flyby…)
  and press ▶. Takes that don't fit what the aircraft is doing are greyed out, with the reason.
- **Shape**: make your own take from a template (Orbit, Flyby, Chase, Reveal, Roadside,
  Walk-around, Engine, Fixed cuts) with a few sliders, see its path from above and the side,
  preview it live in the simulator, and save it. Guards flag a path that leaves the LOD ring,
  goes through the fuselage or loses the aircraft.
- **Any aircraft**: the built-in takes are built for the aircraft you fly, from its size and
  engines; your own takes record the aircraft they were made on, and scale to the one you fly.
  **Measure** (Settings) finds an aircraft's nose and tail with the camera when the estimate is
  off, and measurements can be shared too.
- **Views**: takes can use an aircraft's own views (seats, windows, wings, engines, tail, belly)
  by what they show, so the same take finds the right window on an A310 and on an A320. Maps of the
  default aircraft are built in; name your own views (or scan them) and share the map.
- **Sequence**: string views and takes into one take, with cuts or glides.
- **Share**: takes and packs travel as `.sdtake` / `.sdpack` files or as one-line `SD1.` share
  codes ([format](docs/take-format.md)), and so do aircraft measurements (`.sdfit`).
- **Safe camera**:
  - Stop always gives back your view.
  - Picking a view yourself ends the take, where the simulator lets you: in MSFS 2020 view keys
    don't reach a take that moves the camera, so use Stop.
  - The camera never goes under the ground.

## Install

Unzip `shot-director-<version>.zip` into your Community folder, so you get
`Community/shot-director/manifest.json`. Or install it with
[App Installer](https://github.com/clement75000/App-Installer), which copies it into the Community
folder and keeps it up to date.

## Repository

| Path                   | What                                                                                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/take-format` | Take format v4: schema, migrations, evaluator (the reference), share codes, presets, golden vectors; ready to publish to npm as `@shot-director/take-format`                     |
| `apps/panel`           | The toolbar panel (Preact, bundled to ES2015 for the simulator's browser)                                                                                                        |
| `wasm/`                | The module (C++17): plays takes every frame, CommBus + client data API                                                                                                           |
| `package/`             | Package sources: the toolbar `.spb`, icon                                                                                                                                        |
| `scripts/`             | Package assembly, licence check                                                                                                                                                  |
| `docs/`                | [Product spec](docs/product-spec.md), [UX flows](docs/ux-flows.md), [architecture](docs/architecture.md), [market analysis](docs/market-analysis.md), [ADRs](docs/adr/README.md) |

## Develop

```sh
pnpm install
pnpm --filter @shot-director/panel dev   # panel preview with a fake module: http://localhost:5190
pnpm test                                # Vitest
pnpm lint && pnpm typecheck
pnpm build                               # panel → apps/panel/dist
pnpm golden                              # regenerate wasm/tests/golden/vectors.json
cmake -S wasm -B wasm/build/native && cmake --build wasm/build/native && ctest --test-dir wasm/build/native
pnpm package --allow-missing-wasm --allow-missing-spb   # out/shot-director-<version>.zip
```

On Windows with the MSFS SDK installed, `pwsh scripts/build-local.ps1 [-Install]` builds
everything with the SDK's own clang and can install the package in your Community folder.

The WASM build needs the MSFS SDK and clang 17 (`wasm/build-wasm.sh`); CI does it. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## Support

Shot Director is free. If it helps your videos, you can buy me a coffee on
[Ko-fi](https://ko-fi.com/clement76774). The panel gives the same link under Settings → About.

## Licence

GPL-3.0-only. The built-in presets are CC0-1.0. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
Not affiliated with Microsoft or Asobo Studio.
