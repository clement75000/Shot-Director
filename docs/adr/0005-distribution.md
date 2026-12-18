# ADR-0005: Distribution

Status: accepted (2026-12-12); amended 2026-12-14: the repository is now public; amended
2026-12-18: flightsim.to offers App-Installer

## Context

The repository was private when this was decided; it is public since. The add-on must reach players
through:

- **flightsim.to**, which has no upload API;
- **App-Installer**, the author's catalogue installer, which so far only builds Node apps from
  source.

## Decision

- **CI builds everything.** The panel, and the module via cargo-msfs + clang 17, with the SDK kept
  in the Actions cache. The output is a zip with the `shot-director` folder at its root.
- **Channels:**
  - every push to `dev` refreshes the rolling `dev-build` prerelease;
  - a tag `vX.Y.Z` on `main` makes a release;
  - `vX.Y.Z-beta.N` makes a prerelease.
- **Releases carry two zips:** the Community package, and a flightsim.to bundle (the page copy
  from `docs/flightsim-to.md` and the version's changelog).
- **flightsim.to offers App-Installer** (amended 2026-12-18): its download is App-Installer's own
  zip, which installs Shot Director into the Community folder and updates it. A person uploads
  that zip and the page copy by hand. The Community package stays on the GitHub release for
  manual installs.
- **App-Installer** gets a `prebuilt-release` packaging kind, which downloads the release asset
  and republishes it (with a read token while the repository was private; with its own workflow
  token since it is public), and an `msfs-community` install kind, which installs into
  the Community folder of each detected simulator. Shot Director notifies it through the opt-in
  `notify-installer.yml`, sending the release tag.
- **The toolbar `.spb`** needs the simulator to build. It is built once by hand, committed with
  the hash of its source, and checked in CI. Releases refuse to build without it.

## Consequences

The repository could stay private, and going public needed no change here except dropping
App-Installer's read token. App-Installer never needs the SDK. Since flightsim.to offers
App-Installer, players there get Shot Director's updates without waiting for a new upload, and the
flightsim.to download only changes when App-Installer itself does. Changing the panel definition
needs a local rebuild of the `.spb`.
