# Dispute: the first draft binds status in a look whose own status map the build refuses

Criterion 2 of #5686, `#5686.c719700d`. The first draft is `tests/acceptance/5686/still.test.ts`.

## What the first draft asks

One `deep-show run` presents a lamp with a bound verdict in three looks: one whose LUT keeps every role clear, one whose
LUT moves the lamp's role onto the running color, one whose grade does. The clear look has to give a still before the
other two are judged; without one the test reads `BLOCKED:`.

## Why no right program can pass it

The fixture takes #464's `look3d`, and with it #464's status map. There `stale` (`#326c6f`) and `idle` (`#636464`) are
0.060 apart in OKLab, under the look's `min_distance` of 0.1. Since #5294, `status_pairs`
(`crates/deep-canvas-marks/src/look/pairs.rs`) refuses such a map wherever a document binds status, and `resolve_in`
(`crates/deep-canvas-marks/src/look.rs`) calls it for a bound document, whatever LUT or grade the look has. The hub then
checks the scene in its own look (`Hub::take_look`, `crates/deep-show/src/scene3d/look.rs`). That look has no `slate`
role, so the floor's paint is `ref_unresolved` and the document has no still. The clear look can't draw, so the test
ends `BLOCKED:` on any program that keeps #5294's rule, which #5686 doesn't change.

## What changed

Only the look's status map and its ground:

- The status map is the one the build ships, read from `crates/deep-canvas-marks/looks/clean.json`. Its nearest pair,
  `stale` and `idle`, is 0.101 apart.
- The ground is white, the shipped look's light ground. On the first draft's paper ground (`#f2f0ea`) the shipped map
  breaks the look's other rule, a label at 4.5:1 in the ink or the ground: `needs_you` reaches 4.01:1 and `stale`
  4.24:1.

The roles, the scene, the verdict, the two LUTs, the grade, the calls and every assertion are the first draft's. The
check that each LUT does what it should is repeated here, because the first draft's measures against #464's map.
