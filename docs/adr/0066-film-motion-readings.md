# 0066: The film.motion check kind

Status: accepted (#3266). The issue's Scope gives the check's input, its readings and its code. The suite's README, `tests/acceptance/3266/README.md`, gives the reading's JSON shape and the two planted checks. The decisions below are the ones written nowhere else.

## What a reading reads

- **The values are the motion program's, sampled at every frame of the span and every channel key inside it.** `crates/deep-canvas-motion/src/motion_readings.rs`, `Reader::load`. The program is the one the revision's session compiled, cue lists expanded, so a cue, a channel, a driver, a constraint and a bake reach the reading the same way. The program is evaluated once per time for every item the requirement names, so 64 readings cost one pass over the span.
- **An item is its centre as the shown camera projects it.** `View::seen`. The centre is the middle of the item's own extent, carried by its transform. Each time, the camera the document's shots show then gives the projector, and the result names the shot. A document with no camera reads the page's own axes, where y points down.
- **A turn is the in-plane angle as drawn.** `View::seen`. A flat item under a flat view reads its own `rot` about z; anything else reads the angle of its projected x axis. Either is unwrapped across frames, so a turn past 180° reads whole. With y down, a positive angle is clockwise.
- **A size is the geometric mean of the scale's x and y, or of all three for a solid.** `View::seen`.
- **Toward and away read the projected distance between the two centres** at the span's start and end.

## What a row says

- **A stretch runs from the last flick the value equals its start to the first flick it equals its end.** `Reader::edge`. The frame samples find the two frames around each edge, and a bisection on flicks finds the edge exactly, whatever wrote the value. An item whose value never changes has no stretch, and an order with it never holds. An order holds only when its two readings hold as well, and each one that misses is raised at `expect/k/order/a` or `/b`.
- **The net decides; the peak is reported beside it.** `Reader::read_one`. `actual` holds the net change and its direction, `peak` the farthest the value went from its start among the samples. A move with no net change reads `none` with a `by` of 0.
- **The peak is read at the samples, not bounded between them.** The Scope asks for a bound between frames from the interval forms of what writes the value. The program has such a form only for a core driver, so a bound would make a driver's result differ from a channel's for the same values, which criterion 1 forbids. The samples include each channel's key times, where its linear segments reach their extremes.
- **A move reads its larger axis.** A net move holds a direction only when that direction is its larger component, so a slant 400 right and 1 up reads right and never up. `by` without a range takes any non-zero amount in the stated direction. A reading's `of` names its item, else the check's `of` does.
- **A result names its document only when the claim has several.** `crates/deep-show/src/geometry/motion.rs`. One document's results are the reading alone, so equal values give equal results by hash.
- **An input the check can't read is INVALID.** A reading other than `moves`, `turns`, `grows`, `shrinks` or `order`, a direction or relation outside its list, a `by` that isn't a pair, a span that doesn't end after it starts and a list of none or more than 64 are refused `bad_input` at their path; an item the program lacks is refused `ref_unresolved`.

## Where else the check runs

- **The registry's run compiles its own program.** `motion_readings::issues`. The kit runs a check kind on a fixture's lowered document with no session, so there it compiles the motion program from that document.
