# Shot Director

**Create, play and share camera moves in Microsoft Flight Simulator 2020 and 2024, from the
in-game toolbar, for any aircraft.**

> Phase 0 (foundations). The package plays the 20 built-in takes and imports share codes. See
> [docs/roadmap.md](docs/roadmap.md) for what comes next, and [docs/spikes.md](docs/spikes.md) for
> what is being checked in the simulators right now.

## What it does

- **Play**: pick a take (an orbit at the gate, a roadside taxi shot, a takeoff chase, a flyby…)
  and press ▶. Takes that don't fit what the aircraft is doing are greyed out, with the reason.
- **Any aircraft**: takes record the aircraft they were made on, and scale to the one you fly.
- **Share**: takes and packs travel as `.sdtake` / `.sdpack` files or as one-line `SD1.` share
  codes ([format](docs/take-format.md)), and so do aircraft measurements (`.sdfit`).
- **Safe camera**:
  - Stop always gives back your view.
  - Picking a view yourself ends the take.
  - The camera never goes under the ground.

## Install

Unzip `shot-director-<version>.zip` into your Community folder, so you get
`Community/shot-director/manifest.json`. App-Installer can do this for MSFS 2020 and 2024.

## Repository

| Path                   | What                                                                                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/take-format` | Take format v3: schema, migrations, evaluator (the reference), share codes, presets, golden vectors; published to npm as `@shot-director/take-format`                            |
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

## Licence

GPL-3.0-only. The built-in presets are CC0-1.0. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
Not affiliated with Microsoft or Asobo Studio.
