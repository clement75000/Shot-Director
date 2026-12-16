# Design notes: Shot Director

For the `ui:design` skill (clement75000/Claude-Skills).

- **Renderer**: the toolbar panel runs in MSFS's Coherent GT. No CSS `gap` (use margins), the
  bundle is ES2015 (esbuild parses the output as ES2015), and the viewport is a small, resizable
  toolbar panel over the sim. Recommend nothing the engine cannot render.
- **Rules** (CLAUDE.md): targets of at least 44 px, accessible names on every control.
- **Design source**: `docs/ux-flows.md` and `docs/product-spec.md`; the palette is in
  `apps/panel/src/styles.css`.
- **Serve the page**: `pnpm --filter @shot-director/panel dev` (fake module on :5190; check the port
  is free first, stop it after). Audit with `--base http://localhost:5190`. Screenshots without
  the sim: `pwsh scripts/test-local.ps1 -Check` (headless Edge, `out/test-local`). In the sim:
  `pwsh scripts/test-local.ps1 -Mode Sim` (Coherent GT debugger, Dev Mode, `http://127.0.0.1:19999`).
- **Size classes that matter**: the panel's own sizes in the toolbar (narrow, ~360–600 px wide).
  Desktop-wide classes are out of scope.
- **Verify**: `pnpm lint`, `pnpm typecheck`, `pnpm vitest run apps/panel`, `pnpm build` (the ES2015
  parse), and the screenshots again.
