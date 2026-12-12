# ADR-0001: One monorepo

Status: accepted (2026-12-12)

## Context

Shot Director has four parts that change together:

- the take format;
- the toolbar panel;
- the WASM module;
- the package.

A change to the format touches all of them. Remote Cockpit, by the same author, already uses
pnpm + Turborepo with strict TypeScript, ESLint and Vitest.

## Decision

One repository with the same tooling as Remote Cockpit:

- `packages/take-format`
- `apps/panel`
- `wasm/` (CMake for the native tests, `build-wasm.sh` for the module)
- `package/`
- `scripts/`

Conventional Commits with a scope. Feature branches go into `dev`, and `dev` goes into `main` for
releases.

## Consequences

- One pull request can change the format, its C++ port and the panel together, and CI checks
  them together.
- The C++ code isn't part of the pnpm graph: CI runs it in its own jobs.
