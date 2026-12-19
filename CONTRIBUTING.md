# Contributing

## Branches and commits

- Branch from `origin/dev`, and open pull requests against **`dev`**. Only release merges of
  `dev` go into `main`.
- Conventional Commits with a scope: `feat(panel): …`, `fix(wasm): …`, `docs(spikes): …`.
- The pre-commit hook runs ESLint and Prettier on the staged files.

## Checks (all run in CI)

```sh
pnpm format:check && pnpm licenses:check && pnpm lint && pnpm typecheck
pnpm test:coverage && pnpm golden:check && pnpm build
cmake -S wasm -B wasm/build/native -DSD_SANITIZE=ON && cmake --build wasm/build/native && ctest --test-dir wasm/build/native
```

## Trying it locally

```sh
pwsh scripts/test-local.ps1                  # the panel in your browser, with a fake module
pwsh scripts/test-local.ps1 -Check           # the same, clicked through in headless Edge
pwsh scripts/test-local.ps1 -Mode Sim -Build # build, install, start MSFS 2020, check the panel
```

The browser preview has buttons to change what the "simulator" does and to drop files in the
fake Inbox. Checks write screenshots to `out/test-local`. In the simulator they need Dev Mode
(its Coherent GT debugger), a flight and the panel opened once; they import nothing.

## Rules

- **The take format is a public contract** ([docs/take-format.md](docs/take-format.md)).
  - A change an older reader would misread needs a new `version` and a migration.
  - Objects are strict, so even a new optional field counts.
  - Update the spec, `schema.ts` and `wasm/src/core/take.cpp` together.
- **Evaluator changes go in both languages.**
  - Change `packages/take-format/src/evaluator.ts` and `wasm/src/core/evaluator.cpp` together.
  - Then run `pnpm golden` and commit `vectors.json` (ADR-0002).
- **Boundaries**:
  - `take-format` is pure: no UI, no simulator (ESLint).
  - `wasm/src/core` has no SDK includes. Only `wasm/src/module` talks to the simulator.
- **The panel runs in Coherent GT**:
  - ES2015 output only (the build checks it);
  - flexbox without `gap`;
  - targets of at least 44 px;
  - keyboard accessible, with screen-reader names.
- **TypeScript**:
  - `strict`, no `any`, no `as` casts to escape types;
  - zod (`zod/mini`) at boundaries;
  - exhaustive `switch`.
- **C++**: C++17, no exceptions, no RTTI-dependent code. It must build warning-free with
  `-Wall -Wextra -Werror`.
- **Licences**:
  - Dependencies must be GPL-3.0-compatible (`pnpm licenses:check`).
  - Never commit the MSFS SDK or anything from it.
- **Toolbar panel definition**: after changing
  `package/spb-project/PackageSources/InGamePanel_ShotDirector.xml`, rebuild the `.spb`
  ([package/README.md](package/README.md)).

## Releasing

1. On `dev`, set `version` in `package.json` and add a `## [X.Y.Z]` section to `CHANGELOG.md`.
2. Merge `dev` into `main`, tag `vX.Y.Z` on `main`, and push the tag. For a beta, tag
   `vX.Y.Z-beta.N` on `dev` and add a `## [X.Y.Z-beta.N]` section.
3. The Release workflow publishes the package zip with the changelog as its notes, and notifies
   App-Installer, which mirrors the package on its Stable channel (or Dev, for a beta).
4. Update flightsim.to by hand: upload the release's `shot-director-X.Y.Z.zip` as the download
   (it's the Community folder add-on itself) and paste the release notes as the changelog. The
   page text is kept with the launch media, outside the repo; it links App Installer for players
   who want automatic updates.

### The npm package `@shot-director/take-format`

Not published yet: it will be when a tool outside this repository needs it. It is versioned on
its own (`packages/take-format/package.json`), because the file format and the add-on move at
different speeds. `pnpm --filter @shot-director/take-format pack:check` (in CI)
shows what npm would get.

1. Set `version` in `packages/take-format/package.json`.
2. Tag `take-format-vX.Y.Z` on `main` and push it. A `take-format-vX.Y.Z-beta.N` tag may be on
   `dev` and goes to the `next` dist-tag.
3. The Publish take-format workflow publishes it with provenance through npm's trusted
   publishing: no npm token is stored in the repository.

The first version is published by hand, because npm sets up trusted publishing only for a
package that exists:

1. Create the `shot-director` organization on npmjs.com, if it does not exist.
2. `cd packages/take-format && pnpm pack`, check the tarball, then
   `npm publish shot-director-take-format-0.1.0.tgz --access public` (publish the tarball:
   `pnpm pack` points `exports` at `dist`, and `npm publish` on the folder would not).
3. On the package's settings on npmjs.com, add a trusted publisher: GitHub Actions, this
   repository, workflow `publish-take-format.yml`. Then disallow token publishing.
