# #4816 evidence: the guard on each fixture and scene, and one pass over a flat frame

All readings on a Mac17,10 (Apple M5 Max, 64 GB), a reference Mac, on Dec 5, 2026, from `deep-gpu run`'s
`frame_budget` built with `test-meter` at this branch. The machine was shared: one-minute load 40 to 90 on 18 cores.

## Each budget class's fixture and each bench scene, before and after

`colors` and `off_modal` are counted as the golden guard counts them (floor: 32 colors, 0.05 off the most common);
`written` is the share of the frame that differs from the same frame with nothing drawn (floor: 0.9). Before is the
document as it stood at the merge base; after adds the sky item with fog toward it (`fog: background`,
`fog_density` 0.03), with no camera or geometry change.

| Fixture or scene | Size | Before: colors / off modal / written | Fails | After: colors / off modal / written | Fails |
|---|---|---|---|---|---|
| `core_view` | 480 × 270 | 23 / 0.373 / 0.373 | colors, written | 47 / 0.373 / 1.000 | none |
| `data_view` | 640 × 360 | 23 / 0.372 / 0.372 | colors, written | 46 / 0.372 / 1.000 | none |
| `figure` | 640 × 400 | 23 / 0.335 / 0.335 | colors, written | 46 / 0.335 / 1.000 | none |
| `work_product` | 800 × 600 | 25 / 0.279 / 0.279 | colors, written | 67 / 0.289 / 1.000 | none |
| `showpiece` | 1280 × 800 | 22 / 0.333 / 0.333 | colors, written | 49 / 0.333 / 1.000 | none |
| `export` | 1280 × 720 | 22 / 0.370 / 0.370 | colors, written | 48 / 0.370 / 1.000 | none |
| bench Small (8 boxes) | 256 × 256 | 27 / 0.065 / 0.065 | colors, written | 68 / 0.065 / 1.000 | none |
| bench Large (8 boxes) | 1024 × 1024 | 24 / 0.063 / 0.063 | colors, written | 73 / 0.063 / 1.000 | none |
| bench Many (64 boxes) | 256 × 256 | 30 / 0.607 / 0.607 | colors, written | 194 / 0.607 / 1.000 | none |
| bench Effects | 256 × 256 | 29 / 0.326 / 0.743 | colors, written | 91 / 0.743 / 1.000 | none |
| bench Effects | 1024 × 1024 | 28 / 0.323 / 0.742 | colors, written | 100 / 0.742 / 1.000 | none |

The effects scene is read under the look that times it (bloom and the ground grid) with its layer fields left out.

## One pass of ours over a flat frame and over a frame that passes the guard

`showpiece` at 1280 × 800, against the same document reduced to its camera, orbiting, over a sky of one color
(guard: 1 color, 0 off modal, 1.0 written; fails colors and off_modal). The shipped `showpiece` reads 49 colors,
0.333 off modal, 1.0 written. Each run is a `live` view of 60 frames reporting its passes; a run's reading is the
median of frames 11 to 60, in ms.

| Pass | Frame | Run 1 | Run 2 | Run 3 | Run 4 | Run 5 |
|---|---|---|---|---|---|---|
| `scene3d.output` | flat | 0.1140 | 0.1142 | 0.1145 | 0.1150 | 0.1143 |
| `scene3d.output` | passes the guard | 0.4914 | 0.4944 | 0.4948 | 0.4911 | 0.4946 |
| `scene3d.geometry` | flat | 0.0588 | 0.0590 | 0.0590 | 0.0592 | 0.0592 |
| `scene3d.geometry` | passes the guard | 0.3580 | 0.3673 | 0.3675 | 0.3627 | 0.3658 |

The same full-screen output pass reads 4.3 times longer over the frame that holds something; geometry differs in
what it draws as well, so only the output pass compares like for like.

## Overdraw on the class fixtures

`tests/acceptance/3507-redraft-ac2` passes on the fixtures with the sky: each class 300 of 300 frames, the counts
1.3184 (`core_view`), 1.3187, 1.3194, 1.3195, 1.3191 and 1.3184 a covered pixel, the numbers this folder's
`docs/evidence/3507/README.md` already gives, so the sky adds no overdraw.
