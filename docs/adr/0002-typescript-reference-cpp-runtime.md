# ADR-0002: TypeScript reference, C++ runtime, golden vectors

Status: accepted (2026-12-12)

## Context

Takes have to be evaluated in three places:

- in the panel, for previews and validation;
- in the simulator, every frame, by the module;
- in Remote Cockpit later.

Two implementations can drift apart.

## Decision

- `packages/take-format` (TypeScript) is the **reference**: schema, migrations, share codes and
  the evaluator. It was ported from Remote Cockpit's `camera-travel.ts`.
- `wasm/src/core` (C++17, no exceptions, no SDK) is a **port, operation for operation**.
- `pnpm golden` writes `wasm/tests/golden/vectors.json`: every preset plus edge cases, each with a
  pose stream and the expected frames. CI fails when the file is stale, and fails when the C++
  doesn't reproduce it within 0.001 m or degrees, under g++ with sanitizers and under clang 17.

## Consequences

- Every evaluator change is made twice, and CI catches the second one being forgotten.
- The C++ core is tested natively, on any machine, without the simulator or the SDK.
- Third parties get a test suite for their own players.
