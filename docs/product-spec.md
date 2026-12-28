# Product specification

Shot Director lets MSFS 2020 and 2024 players **create, play and share camera moves** from the
in-game toolbar, for any aircraft. Why this positioning: [market-analysis.md](market-analysis.md).

Ease of use comes first. A first take should play within two clicks of opening the panel, and
nothing should need a manual.

## Three tiers, one library

| Tier        | Who          | What they do                                                                                                                                     |
| ----------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Play**    | everyone     | Pick a preset or a shared take and press ▶. Takes that don't fit right now are greyed out, with the reason.                                      |
| **Shape**   | most players | A template (Orbit, Flyby, Chase, Reveal, Roadside, Walk-around, Fixed cuts) with 3–4 sliders and a live preview in the simulator.                |
| **Compose** | creators     | Keyframe editor: fly the camera, add a key, edit on a timeline with easing, and scrub (the simulator's camera follows). Also a live-record mode. |

## Concepts

- **Take**: one camera move, made of shots (see [take-format.md](take-format.md)). Version 1 has
  orbit, path, fixed-in-the-world and the aircraft's own views. Later versions add more anchors:
  - _aircraft-rigid_, where the camera rolls with the aircraft (wing cam, cockpit shake);
  - _world_, at a lat/lon/alt.
- **Airport spot**: a camera beside a runway, worked out from the simulator's airport data for whatever
  airport is around: over the threshold, at the touchdown and past the departure end, for each way a
  runway is used. Nothing to place or share.
- **Look**: at a point of the aircraft (optionally leading it along the track), or in a fixed
  direction. Later: follow the path tangent and roll. No FOV keys: MSFS 2020 can't
  set the zoom (spike S5, ADR-0006).
- **Sequence** (Phase 4): takes and views in order, joined by cuts or blends, each with a hold
  time.
- **Director** (Phase 4): a list of cues, each a take or sequence started by a flight event: rolling,
  rotation, lift-off, gear up or down, a height above the ground, touchdown, vacating the runway or the
  parking brake set. Off by default, and Stop always gives the view back and disarms. Unlike Remote
  Cockpit, which is used while flying, here the player is filming, so armed cues are an opt-in feature
  (ADR-0011).
- **Aircraft fit**: each take records the size of the aircraft it was made on and where its nose
  is. On another aircraft it fits axis by axis: across by wingspan, along by length with the
  noses lined up (0.1–4×). The module estimates the flown aircraft's shape from SimVars. The player can measure the nose and tail
  with Shot Director's camera instead (Measure), kept per aircraft type. Named points of interest come
  from SimVars: the engines (format v3), so a shot near an engine finds it on any aircraft. The
  landing gear is one too (since format v5), from the aircraft's files or estimated, as MSFS 2020 returns
  zeros for its contact points. Fit profiles can be shared.
- **Guards**, shown live in the editor:
  - the LOD ring (twice the wingspan, at least 45 m; set per aircraft). Built-in and imported takes
    whose moving camera goes past it play closer in, unless the player turns that off;
  - the ground floor (1.5 m);
  - keys inside the aircraft's box, since the 6DOF camera has no collision;
  - a fixed camera the aircraft reaches. While a take plays, the module ends it when the aircraft
    comes within 1 m of a fixed camera: its outline is the fuselage, the wings and the tailplane,
    as boxes. A turn while taxiing can bring the wing over a roadside camera, which the preview,
    on a straight path, can't foresee.

## Sharing

- **`.sdtake` and `.sdpack` files.** The format is versioned and records the author, the licence
  (SPDX) and tags. Old files keep playing through migrations.
- **Share codes** (`SD1.…`): a whole take or pack on one line, for chat and comments, imported by
  pasting.
- **The work folder.** Files go in the module's work folder (Inbox, Exports). App-Installer
  offers "Open takes folder" and "Import file…".
- **Remote Cockpit** imports the same files and asks the module to play them (Phase 5).
- Later: a community gallery.

## UX principles

- **Compact and dockable** panel, which can be undocked to a second screen.
- **Big primary actions** (▶ ■ ⊕), with targets of at least 44 px.
- **Every action bindable** to a key or controller button, including a kill switch (spike S7).
- **Nothing is lost**:
  - undo and redo;
  - drafts saved automatically;
  - duplicate, mirror left/right, reverse, and stretch to N seconds.
- **Vector previews** of each path (top and side views), because the panel can't take screenshots.
- **Honest**: when the simulator refuses (a menu, the replay), the panel says why. It recommends
  FXAA over TAA, because TAA makes textures shimmer while the camera moves.
- **Safe**:
  - Stop always gives back the view from before.
  - Choosing a view yourself ends the take and keeps your view.
- **English only**: the panel is not translated.
- **Accessible**: keyboard navigation, readable contrast, and no meaning carried by colour alone.

## Out of scope for v1.0

Replay recording and editing (the simulators and other add-ons do it), video capture, console,
and a hosted gallery.
