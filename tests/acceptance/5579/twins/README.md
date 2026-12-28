# The twins for the 5579 tests

`item-last-frame-repeats-first`, `item-refuses-past-eight` and `seed-195-legs-swapped` are written against the base's lines
of `packages/jobs/asset-tools/pixel/run-procedural.mjs`.

`plant-draws-fixed-glint` has no folder yet: no implementation existed when these tests were drafted, so its `find` lines
can't be known. It is the fix with exactly one rule broken: `DEEP_5579_PLANT=glint_merge_base` is no longer read, so the
planted job draws the fixed glint. The implementer writes `twins/plant-draws-fixed-glint/lines.json` (a map from repo path to
a list of `{ "find": [lines], "wrong": [lines] }`), whose `find` lines are the fix's own lines that read the plant. On it,
`ac2-seed195-and-plant.test.ts`'s planted test fails at "fails sprite.frames at the wrap for some seed".
