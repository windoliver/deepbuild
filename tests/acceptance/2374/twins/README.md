# The twins for the 2374 tests

`transitions-bottom-pixel-into-edge` is written against the base's line of
`packages/jobs/asset-tools/pixel/run-transitions.mjs` that picks a pixel's base in a square tile. On it,
`ac4-transitions.test.ts`'s first test fails at "every edge a mask gives wholly to one class equals that class's base tile
along it", and `tiles.seams` must fail the same tiles with `tiles.edge`.

The others have no folder yet: no implementation existed when these tests were drafted, so their `find` lines can't be known.
Each is the fix with exactly one rule broken, `DEEP_2374_PLANT` no longer read for one plant, so the planted program runs as
the fix does. The implementer writes `twins/<name>/lines.json` (a map from repo path to a list of
`{ "find": [lines], "wrong": [lines] }`), whose `find` lines are the fix's own lines that read the plant:

| Twin | The plant it stops reading | The test that must fail on it, and where |
|---|---|---|
| `seams-corner-plant-unread` | `seams_corner_pixels_only` | `ac1-wrap.test.ts`, planted test: "passes the shaded tile" |
| `seams-fails-suspect-plant-unread` | `seams_fails_suspect` | `ac2-suspect.test.ts`, first planted test: "fails the suspect tile" |
| `seams-no-notice-plant-unread` | `seams_no_notice` | `ac2-suspect.test.ts`, second planted test: "raises no notice for the suspect tile" |
| `seams-x-axis-plant-unread` | `seams_x_axis_only` | `ac3-wall.test.ts`, planted test: "passes the wall with wrap: both" |
| `transitions-ragged-plant-unread` | `transitions_ragged_into_edge` | `ac4-transitions.test.ts`, planted test: "runs a pixel into a whole-class edge" or "stores no output an item can name" |
| `transitions-skip-plant-unread` | `transitions_skip_seams` | `ac5-gated.test.ts`, planted test: "stores the 47 tiles" |
| `seams-linear-plant-unread` | `seams_evidence_linear` | `ac6-evidence.test.ts`, planted test: "leaves a block of two colors or more, named" |
