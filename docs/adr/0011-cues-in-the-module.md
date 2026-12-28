# ADR-0011: Cues are armed in the module, not written in takes

**Status:** accepted (2026-12-28)

## Context

Phase 4 wants an armed sequence to film a whole departure on its own. A sequence is one take, with
one `when` and one timeline: a take for the ground and one for the air can't share it, and nothing in
it waits. The panel can't watch the flight either: it may be closed, and its timers are not
frame-accurate (ADR-0003).

## Decision

- A **cue** is a trigger and a take. The player makes a list of cues in the panel's Director page and
  arms it as a whole.
- The module watches for the triggers (`core/triggers`), on every simulator frame while armed, and
  starts the takes. The panel sends the takes ready to play when it arms.
- Cues are not in the take format. The panel keeps the list, by library entry, so a built-in take is
  built for the aircraft flown when the list is armed.
- Each cue fires once. A new cue cuts in on the take that plays. One whose take can't play yet waits
  up to 5 s for it: an in-flight take on Rotation starts at lift-off.
- Between takes, the player's own view comes back.
- Off by default and never remembered as armed. Stop on a cue's take disarms the rest, so the one key
  that gives the view back also keeps it given back.

## Consequences

- The evaluators, the format and the golden vectors don't change.
- A list can't be shared yet: it would need a file of its own, with its takes inside.
- While armed, the aircraft is read on every frame instead of once a second.
- External apps can arm too (`arm`, `disarm`), within the 8 KB of the client data area: about a dozen
  simple takes.
