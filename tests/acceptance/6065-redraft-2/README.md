# Acceptance tests for #6065: an item's own at.scale grows a text, an axis, a series and a point set

Written blind (a fresh redraft) from issue #6065 and base commit `38361284cf7b87a9c1d7d24496b3cd317ed627ca`, the head of
#6032. The issue links no design section. No implementation, branch, pull request or other `tests/acceptance/6065*`
folder was read. `tests/acceptance/5949/` is the style reference, and its helpers (look, GPU, both draw paths, the reading
of a picture into parts) are imported. The implementing agent doesn't edit these files; a dispute goes to a blind redraft.

| ID | Checked by | Planted twin |
|---|---|---|
| `AC1 #6065.9f0ef49f` | `scale.test.ts`: for `film2d` and the live view, a chart of a `marks@1` point set, an `axis@1`, a `series@1` and a `text@1`, each at its own `at.pos`, drawn with `at.scale: [1, 1, 1]` and with `[2, 2, 1]`. Every part of the second lies at twice its distance from its item's position and has twice its size, within 0.5 px. It fails at the base, which draws the four kinds alike. An untagged test checks the reading: a picture that ignores the scale fails it in every kind, and the `rect@1` box, which grows at the base, passes. | none: the base fails at the assertion |
| `AC2 #6065.c6ffc928` | the same chart with no `at.scale` and with `[1, 1, 1]`, for each path: SHA-256 of the RGBA rows equals the one recorded at the base | `quarter-pixel-off`: the four kinds drawn a quarter of a unit from their place when the item isn't a shape (`twins/quarter-pixel-off/lines.json` after `let pos = on_page(place.offset);` in `scene/placed.rs`) |

## Numbers

- From the issue: scale `[2, 2, 1]`, twice the distance and size, 0.5 px, the base's own bytes.
- This job's choice: a 640 × 400 page in four quadrants, one kind in each, with the item's position near the quadrant's top left
  and its content (axis range 10 to 130, the points over 10 to 130 by 70 to 10, the series box 70 × 50) so that both the
  scale 1 and the scale 2 picture stay in the quadrant and no two kinds' inks touch. The axis line sits at 40.5 above its
  position, so it lies on whole pixel rows at both scales. A `rect@1` box at its own position is the shape that grows at the base.
- Text and axis labels are snapped to whole pixel rows by their baseline, at each size separately, which can put the grown
  one up to 2 px off twice the small one with nothing wrong (up to 1 px of snap at each size, the first counted twice).
  So the y of the text's and the labels' centers, and their heights, are judged within 2 px, and every other number within 0.5 px.
  Ignoring the scale puts every one of them off by far more than that (the text and the labels sit 10 px or more below their
  position, and their width differs by a factor of 2).
- Parts are read as in #5949: each kind in its own pure color, the place the center of its ink, the width and height √12
  times its spread, and the axis line and the series also their thickness.

## The recorded bytes

`BASE_PIXELS.*.chart` is empty until a Mac round records SHA-256 of the decoded RGBA rows of the chart with no scale (the
same bytes with `[1, 1, 1]`) at the base; the AC2 tests read `INCONCLUSIVE` until then. The control page's hashes are
#5949's, recorded on an Apple M-series GPU under macOS: a page of a box and a circle, which no scale change reaches. Where a
machine draws it differently, AC2 reads `INCONCLUSIVE`, never a pass.

## Running it

```sh
DEEP_LEASE_WAIT=60 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-gpu-layer --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6065-redraft-2 --testTimeout=600000 --reporter=verbose --silent=false
```

It needs macOS's Metal device. Not run here: the files were written on Linux.
