# ADR-0005: Distribution

Status: accepted (2026-12-12)

## Context

The repository is private. The add-on must reach players through:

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
- **Releases carry two zips:** the Community package, and a flightsim.to bundle (the package, the
  page copy from `docs/flightsim-to.md` and the version's changelog). A person uploads the
  bundle to flightsim.to by hand.
- **App-Installer** gets a `prebuilt-release` packaging kind, which downloads the release asset
  with a read token and republishes it, and an `msfs-community` install kind, which installs into
  the Community folder of each detected simulator. Shot Director notifies it through the opt-in
  `notify-installer.yml`, sending the release tag.
- **The toolbar `.spb`** needs the simulator to build. It is built once by hand, committed with
  the hash of its source, and checked in CI. Releases refuse to build without it.

## Consequences

The repository can stay private. App-Installer never needs the SDK. Changing the panel definition
needs a local rebuild of the `.spb`.
