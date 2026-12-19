# ADR-0005: Distribution

Status: accepted (2026-12-12); amended 2026-12-14: the repository is now public; amended
2026-12-18: flightsim.to offers App-Installer; amended 2026-12-19: flightsim.to hosts the Community
package and links App-Installer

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
- **Releases carry the Community package**, with the version's changelog as the notes. (Until
  2026-12-19 they also carried a flightsim.to bundle with the page copy; the page copy now lives
  with the launch media, outside the repo.)
- **flightsim.to hosts the Community package** (amended 2026-12-19). Its download is
  `shot-director-X.Y.Z.zip`, the add-on itself, which players unzip into their Community folder,
  as flightsim.to expects. The page links App-Installer for players who want installs and updates
  done for them. A person uploads the zip and pastes the changelog by hand on each release. (From
  2026-12-18 to 2026-12-19, the download was App-Installer's own zip. flightsim.to needs the
  add-on folder itself.)
- **App-Installer** gets a `prebuilt-release` packaging kind, which downloads the release asset
  and republishes it (with a read token while the repository was private; with its own workflow
  token since it is public), and an `msfs-community` install kind, which installs into
  the Community folder in use (found, or chosen in App-Installer). Shot Director notifies it through the opt-in
  `notify-installer.yml`, sending the release tag.
- **The toolbar `.spb`** needs the simulator to build. It is built once by hand, committed with
  the hash of its source, and checked in CI. Releases refuse to build without it.

## Consequences

The repository could stay private, and going public needed no change here except dropping
App-Installer's read token. App-Installer never needs the SDK. flightsim.to's download must be
re-uploaded on every release. Players who install through App-Installer get updates without
waiting for that upload. Changing the panel definition needs a local rebuild of the `.spb`.
