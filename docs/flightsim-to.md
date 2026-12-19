# Shot Director: camera moves you can make and share

**Free · MSFS 2020 · in-game toolbar · any aircraft**

Shot Director puts a film crew in your toolbar. Pick a move and press ▶: an orbit at the gate, a
roadside taxi shot, a takeoff chase, a flyby, a slow walk-around. The camera plays it smoothly,
in live flight, scaled to the aircraft you fly. Then make your own moves and share them.

## Features

- **42 ready-made takes** for the gate, the taxi, the takeoff and the cruise. Takes that don't fit
  what the aircraft is doing right now are greyed out, with the reason.
- **Shape your own** from a template (orbit, flyby, chase, reveal, roadside, walk-around, engine,
  fixed cuts) with a few sliders. See the path from above and from the side, preview it live,
  and save it. The preview warns you when a path goes through the fuselage, too far from the
  aircraft, or loses it from view.
- **Any aircraft**: moves scale from a Cessna to a 747. If an aircraft's nose or tail comes out
  wrong, **Measure** finds them with the camera and remembers them.
- **The aircraft's own views**: takes can use the seat, window, wing, engine, tail and belly
  views by what they show, so one take finds the right window on any aircraft. The default
  aircraft are mapped already; name or scan the views of your add-on aircraft.
- **Sequences**: string views and takes together, with cuts or glides, into one take. Open a
  saved one again to change it step by step.
- **Share**: every take, pack, aircraft measurement and set of view names travels as a one-line
  `SD1.` code to paste in a chat, or as a file. Bundle your takes into a pack with a title and
  your name.
- **Stop always gives your view back**, and the camera stays above the ground under the
  aircraft.
- Plays inside the simulator, and costs almost nothing while idle. Nothing else runs outside it.

## Install

1. Unzip the download into your MSFS Community folder, so you get
   `Community/shot-director/manifest.json`.
2. Start the simulator, open the toolbar and click the camera icon.

To update, delete the `shot-director` folder and unzip the new version in its place. Your own
takes, packs and aircraft measurements are kept: they live in the simulator's data and in the
add-on's work folder, not in the `shot-director` folder.

**Or let App Installer do it.**
[App Installer](https://github.com/clement75000/App-Installer) is a free installer by the same
author. It finds your Community folder, installs Shot Director, and offers each update as
**Update**, with a way back to the previous version. Download
`app-installer-<version>-win-x64.zip` from its releases, unzip it anywhere, run
`App Installer.exe`, then pick **Shot Director** and **Install**.

To import take files (`.sdtake`, `.sdpack`), copy them into the `Inbox` folder shown under
Settings in the panel, then press **Import Inbox files**. With App Installer, **Import takes…**
on Shot Director's page copies them there for you.

## Video tutorial

The full tutorial (12:45) shows every feature step by step, filmed at Innsbruck on the CJ4, the
C172 and the A320neo: [watch it on YouTube](TUTORIAL_LINK).

- 0:00 Intro
- 0:54 Getting started
- 1:35 Playing takes
- 3:32 Shape your own move
- 6:11 Sequences
- 7:32 Views
- 8:29 Measure
- 10:05 Share
- 11:38 Final montage

## Tips

- Set anti-aliasing to **FXAA** for filming. TAA makes textures shimmer while the camera moves.
- Moves stay within the distance where the aircraft keeps its detailed model. You can change that
  distance per aircraft in Shape.

## Known limits

- The zoom can't change while a take plays: shots are framed by distance.
- In MSFS 2020, view keys and bindable keys don't reach a playing take. Use **Stop** in the panel;
  if you closed the panel, the toolbar button opens it again.
- It may conflict with other camera add-ons while a take plays.

## Compatibility

Tested on MSFS 2020 on PC. It needs Sim Update 10 or later.

**MSFS 2024 is not tested yet.** It loads MSFS 2020 add-ons, so Shot Director may well run there
as it is, but that is still to be proved: don't count on it until this page says it was tested.
If it does, MSFS 2024 could also let a key stop a take and let takes set the zoom, which MSFS
2020 doesn't allow.

Open source (GPL-3.0). The built-in takes are CC0. Not affiliated with Microsoft or Asobo Studio.
