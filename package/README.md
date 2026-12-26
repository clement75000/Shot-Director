# package/

What goes into the Community package next to the built panel and module. `pnpm package`
(`scripts/assemble-package.ts`) puts it all together:

```
shot-director/
├── InGamePanels/InGamePanel_ShotDirector.spb         toolbar button + window (from spb-project/)
├── html_ui/InGamePanels/ShotDirector/                the panel (apps/panel/dist)
├── html_ui/icons/toolbar/ICON_TOOLBAR_SHOT_DIRECTOR.svg     toolbar icon (named by `icon=` in the .spb)
├── modules/shot-director.wasm                        the module (wasm/build-wasm.sh)
├── layout.json, manifest.json                        written by the script
├── takes/*.sdpack                                    the takes as files, for other apps
└── LICENSE, THIRD-PARTY-NOTICES.md
```

## The `.spb`: a one-time local step

The simulator reads the toolbar panel definition
(`spb-project/PackageSources/InGamePanel_ShotDirector.xml`) only in compiled form, and only the
SDK's package tool can compile it. That tool starts the simulator, so CI cannot run it. The `.spb`
is therefore built by hand, committed, and CI checks that it still matches its source.

Rebuild it only after changing `InGamePanel_ShotDirector.xml` (its name, icon, URL or size):

1. Install the **MSFS 2020 SDK** (Developer Mode → Help → SDK Installer). The 2020-built `.spb`
   also loads in MSFS 2024 (spike S11).
2. From the repository root, in PowerShell:

   ```powershell
   # The SDK's package tool takes only the project path (no -nomirroring in recent SDKs).
   & "$env:MSFS_SDK\Tools\bin\fspackagetool.exe" "package\spb-project\ShotDirectorPanel.xml"
   Copy-Item package\spb-project\Packages\shot-director-panel\InGamePanels\InGamePanel_ShotDirector.spb package\InGamePanels\
   pnpm package --record-spb
   ```

   Alternatively: Developer Mode → Project Editor → open `ShotDirectorPanel.xml` → Build All, then
   copy the `.spb` and record it the same way.

3. Commit `package/InGamePanels/InGamePanel_ShotDirector.spb` and its `.source-sha256` together.

Until the first `.spb` is committed, CI builds with `--allow-missing-spb`: the package works, but
the toolbar has no Shot Director button. Releases refuse to build without it.
