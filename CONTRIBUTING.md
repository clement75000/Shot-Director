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
3. The Release workflow publishes the package zip and the flightsim.to bundle. Upload the bundle
   to flightsim.to by hand, using `page.md` and `changelog.md` from it.
