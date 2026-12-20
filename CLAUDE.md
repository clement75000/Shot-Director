# CLAUDE.md

Shot Director is an MSFS 2020/2024 toolbar add-on to create, play and share camera moves for any
aircraft. It is a pnpm + Turborepo monorepo (TypeScript) plus a C++17 WASM module. Start with
`README.md` and `docs/architecture.md`. Decisions are in `docs/adr/` and phases in
`docs/roadmap.md`.

## Commands

Use the pnpm version pinned in `package.json` (`npx pnpm@<version>` if pnpm isn't installed).
Node ≥ 22.18.

```sh
pnpm install
pnpm lint | typecheck | test | test:coverage | build | format:check | licenses:check
pnpm golden            # regenerate wasm/tests/golden/vectors.json from the TS evaluator
pnpm golden:check      # CI: fails when vectors.json is stale
pnpm --filter @shot-director/panel dev        # panel preview with a fake module (:5190)
pnpm package [--version x.y.z] [--allow-missing-spb] [--allow-missing-wasm]
cmake -S wasm -B wasm/build/native && cmake --build wasm/build/native && ctest --test-dir wasm/build/native --output-on-failure
MSFS_SDK=… bash wasm/build-wasm.sh <version>  # needs clang-17 + the SDK; CI does it
```

The development PC may have no C++ compiler. In that case the C++ is compiled and tested only in
CI (`native` and `Build package` jobs).

## Architecture

- `packages/take-format`: the **reference**. It holds the zod/mini schema (format v1),
  migrations, the evaluator, share codes (`SD1.`), the presets (CC0) and the golden-vector
  generator. It is pure: no UI, no simulator.
- `apps/panel`: the toolbar panel. It uses Preact and is bundled by esbuild to **ES2015** (Coherent
  GT); the build parses the output as ES2015. It talks to the module through
  `src/bridge.ts` over the CommBus, with the protocol in `src/protocol.ts`.
- `wasm/src/core`: the C++ port of the evaluator, plus JSON, take parsing, the `Director` state
  machine (the camera rules from Remote Cockpit ADR-0024) and the `Controller` (protocol v1). It
  has no SDK includes.
- `wasm/src/module/module.cpp`: SimConnect, the CommBus and the client data areas
  `ShotDirector.Command` and `ShotDirector.Status`. This is the only SDK code.
- `package/`: the toolbar `.spb`, built by hand and committed with its source hash, and the icon.
  `scripts/assemble-package.ts` writes `layout.json` and `manifest.json` and the zip.

## Skills

Claude Code skills come from the shared `claude-skills` marketplace
([clement75000/Claude-Skills](https://github.com/clement75000/Claude-Skills)), enabled in
`.claude/settings.json`: `issues:issue` and `issues:issue-reviewer`, `media:studio` (videos,
thumbnails, publish copy), `media:music` (original scores, or Creative Commons tracks fitted to a
cut, samples first) and `ui:design` and `ui:verify`. What they need to know about this repo is
in `.claude/skill-notes/`. Change a skill in that repo, not here.

## Testing

**Run the tests yourself whenever you can**, in the simulator too. Don't hand the user a checklist
for something a tool can check. Ask them only for what you can't do yourself: keys and controller
buttons (synthesized input doesn't reach MSFS), toolbar clicks, loading a flight, and restarting
the simulator. In that case, record what happens while they act, so the result doesn't rest on
their description alone.

- The panel without the simulator: `pwsh scripts/test-local.ps1 -Check` (headless Edge,
  screenshots in `out/test-local`).
- The panel in the simulator: `pwsh scripts/test-local.ps1 -Mode Sim` drives it through the
  Coherent GT debugger (Dev Mode, `http://127.0.0.1:19999`): read state, click, watch the console.
- The module: write commands to the `ShotDirector.Command` client data area from a SimConnect
  client (Python + ctypes on the SDK's `SimConnect.dll`), read SimVars, and check the module's
  `shot-director.log` in its work folder.
- What the camera shows: take desktop screenshots and look at them.
- Install with `pwsh scripts/build-local.ps1 -Install`. A new module loads only after a simulator
  restart, so ask the user to restart. Never close the simulator yourself.

## Rules

- **Changing the evaluator** means changing both TS and C++, then running `pnpm golden`.
- **Changing the format** means changing `schema.ts`, `take.cpp` and `docs/take-format.md`
  together. A new field needs a new version and a migration, because objects are strict.
- **TypeScript**: strict, no `any`, no `as` casts, exhaustive switches.
- **C++**: no exceptions, and warning-free under `-Wall -Wextra -Werror`.
- **The panel**: no `gap` (Coherent), targets of at least 44 px, and accessible names.
- **The MSFS SDK** is never committed. Dependencies must be GPL-3.0-compatible.
- **Commits and branches**: Conventional Commits with a scope. Branch from `origin/dev`; PRs go
  to `dev`; `main` only receives release merges.
