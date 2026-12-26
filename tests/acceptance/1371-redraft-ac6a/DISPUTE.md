# Dispute: the first draft's AC6 heights test paints its spikes in a role the session look doesn't have

This file belongs to the work, not the blind jobs. The redraft jobs wrote the other files of their folders and never saw this one.

## The disputed test

`tests/acceptance/1371/ac6-spikes.test.ts`, "heights of 100 and 1,000 people differ by exactly 10 times in world units, the box count equals the valid rows, and a log height scale is refused, naming the item" (`#1371.7912117a`).

Its document, `spikeScene` in `../1371/fixtures.ts`, fills the spikes with the role `c2`. The test shows it through `deep-show run`, which presents every document under the shipped clean look (`crates/deep-canvas-marks/looks/clean.json`). That look has no `c2`.

## Why the work can't pass it

`deep-show`'s `scene3d.lights` operator evaluates a 3D document's whole scene under that look, at the base as on the work, so any 3D item naming a role the look lacks is refused. On the work the test stops at its first expectation, before a height is read:

```
AssertionError: the linear spike map is presented:
  the check raises an error: {"check":"document.validate","code":"role_unresolved","severity":"error","ids":[],"path":"items/spikes/params/paint: c2","actual":null,"what":"scene3d.lights can't evaluate this","fix":"See the issue."}
```

To pass, a program would have to add a role to the shipped look or draw an unknown role, and both are outside #1371. The file's other test, the clamp and its planted `hidden_clamp`, passes on the work.

## The redrafts

Two blind jobs redrafted criterion 6 from the issue, the design and the base, never the work, the diff, the first draft's test or this dispute: this folder and `tests/acceptance/1371-redraft-ac6b/`. Their brief gave the base fact above, which each checked at the base with a probe. It also gave the fixture the suite's README states.

Both fail at the base for the criterion's reason, no spike surface (`BASE-FAILURE.txt` in each). Both pass on the work, 2 tests of 2 each, and both cover the clamp and its twin as well. Two that pass decide against the first draft's test with no ask (design: Dogfooding).

`scripts/lanes-lists.mjs` maps the first draft's file to this folder and keeps it by hand. No test was edited.
