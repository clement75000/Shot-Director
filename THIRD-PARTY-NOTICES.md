# Third-party notices

Shot Director is free software under the GNU General Public License, version 3 only
(`GPL-3.0-only`, see `LICENSE`).

## Code it is based on

- **Remote Cockpit** (GPL-3.0-only, same author): the camera travel model (`camera-travel.ts`), the
  camera rules of its ADR-0024, and the 19 built-in plans that became the presets were ported from
  it, not imported.
- **BetterReplay** (MIT): the layout of the toolbar panel package and of the panel ↔ WASM CommBus
  bridge followed its example. No code was copied.
- **msfs2020-toolbar-window-template** by bymaximus: the InGamePanel definition and package
  layout followed its example. No code was copied.

## Shipped in the package

The panel script bundles these libraries (their licence comments are kept at its end):

| Package | Licence |
| ------- | ------- |
| preact  | MIT     |
| zod     | MIT     |
| fflate  | MIT     |

`pnpm licenses:report` writes every production dependency's licence text.

## Used to build, not shipped

- **Microsoft Flight Simulator SDK**: headers and libraries for the WASM module. Downloaded at
  build time under the SDK's licence; never committed or redistributed.
- **cargo-msfs** by Navigraph (MIT): downloads the SDK in CI.
- LLVM/Clang (Apache-2.0 with LLVM exception), esbuild (MIT), and the development tools listed in
  `package.json`.

Microsoft Flight Simulator is a trademark of Microsoft Corporation. Shot Director is not affiliated
with or endorsed by Microsoft, Asobo Studio, Navigraph, FlyByWire Simulations or the makers of the
other products named in its documentation.
