# ADR-0004: GPL-3.0-only, ported code, CC0 presets

Status: accepted (2026-12-12)

## Context

The camera model, the camera rules (ADR-0024) and the 19 travel plans come from Remote Cockpit,
which is GPL-3.0-only and by the same author. Sharing is the core of the product, so take files
need clear terms of their own.

## Decision

- The code is **GPL-3.0-only**, like Remote Cockpit. Code is **ported** from Remote Cockpit, not
  imported, and credited in `THIRD-PARTY-NOTICES.md`.
- Other projects (BetterReplay, the bymaximus toolbar template) are used only as examples of
  package layout. No code is copied.
- **Take files are data, not code.** Their authors pick a licence (SPDX) in the file. The built-in
  presets are **CC0-1.0**, so anyone can start from them.
- Dependencies must be GPL-3.0-compatible: `pnpm licenses:check` in CI.
- The MSFS SDK is downloaded at build time and never committed or redistributed.

## Consequences

Remote Cockpit can import `@shot-director/take-format` without licence friction. Shared packs say
how they may be reused.
