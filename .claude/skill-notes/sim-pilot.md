# sim-pilot in Shot Director

What the `media:sim-pilot` skill (clement75000/Claude-Skills) needs to know about this repo.

## Take pack

Every take the skill makes in a session (never a built-in one) goes into a pack in `packs/`:

- One folder per pack, `packs/<name>/<name>.sdpack`; add new takes to an existing pack when they
  fit its theme (`cinematic-flight` for flying footage), else start a new one and list it in
  `packs/README.md`.
- Licence `CC0-1.0`, the pack and each take, like the built-in takes.
- Write it at the **oldest released format version** that holds its takes (0.1.1 reads version 4, 0.2.0 reads version 6),
  and check it with that release's own code: `git archive v<x.y.z> packages/take-format`.
- Ids unique and never a built-in take's id.
- `pnpm test` runs `scripts/packs.test.ts` over every pack. Then a branch from `origin/dev`, a
  Conventional Commit (`feat(packs): …`), and a PR to `dev`.

## Videos

A video that names Shot Director only shows takes viewers can import: built-in ones or a pack's.
Its description carries the pack's `SD1.` share code and how to import it.
