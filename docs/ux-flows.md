# UX flows

The mock-ups are about 360 px wide, the default panel width. ✓ marks what the Phase 0 panel
already does.

## Play ✓

```
┌ Shot Director ─────────────── 0.1.0 ┐
│ A32NX · on ground · 0 kt            │  ← aircraft and module state (or why nothing works)
├─────────────────────────────────────┤
│ [Fits now] [All]       Hold  − 6 s +│
│ ON THE GROUND                       │
│ ▶ Gate orbit        20 s            │
│ ▶ Walk-around       85 s            │
│ ▷ Taxi roadside     Above 3 kt only │  ← greyed, with the reason
│ IN FLIGHT                           │
│ …                                   │
├─────────────────────────────────────┤
│ ■ Gate orbit   ███████░░░  14/20 s  │  ← now playing, with a big Stop
└─────────────────────────────────────┘
```

1. Opening the panel shows takes that fit now ("Fits now"). "All" shows every take.
2. ▶ plays the take. The row becomes the now-playing bar, and ■ stops it.
3. When the take ends, a one-line notice says why: finished, stopped, "you picked another view",
   or "the simulator did not show the camera (menu or replay?)".

## Import a share code ✓

1. Paste `SD1.…` into the Import field. While the field has focus, the simulator stops reading
   keys.
2. Import validates the code. The take, or every take of a pack, joins the library with an
   "Imported" chip.
3. Errors are said in plain words, e.g. "This file needs a newer Shot Director".

## Shape (Phase 1)

```
┌ Orbit ──────────────────────────────┐
│  [top-view path preview]            │
│ Distance   ──●────── 40 m           │
│ Height     ───●───── 6 m            │
│ Sweep      ────●──── 140°           │
│ Duration   ──●────── 20 s           │
│ [▶ Preview]  [Save as take…]        │
└─────────────────────────────────────┘
```

Moving a slider updates the preview. ▶ Preview plays the take in the simulator at once. Save
asks only for a title.

## Compose (Phase 3)

```
┌ My take ─────────────── ↶ ↷  [Save] ┐
│ ◆───◆──────◆────◆   timeline (scrub)│
│ Key 3 of 4   at 7.5 s   ease: in-out│
│ [⊕ Add key here] [Update key] [✕]   │
│ Look: [target ▾] nose               │
└─────────────────────────────────────┘
```

1. Fly the drone or our camera to a spot, then ⊕ to add a key there (needs spike S6, or uses our
   own camera's pose).
2. Dragging the playhead moves the simulator's camera to that moment.
3. Live record samples the camera while you fly it, then simplifies the samples to keys.

## Share (Phase 2)

- On a take: **Copy code** (to the clipboard, or shown selected for Ctrl+C) and **Export file**
  (written to the work folder's Exports).
- On the library: **Make a pack** of the selected takes, with title, author and licence.

## Direct (Phase 4)

A sequence's page has an **Arm** switch with the trigger list. While armed, the header shows a
red "Armed" pill and the kill key. Firing shows a toast naming the trigger.
