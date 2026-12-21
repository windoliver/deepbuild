# #1371 AC9, a fresh draft: the thematic grid, the draped plate and the spike map, and the one taste call on them

This folder is a fresh draft of AC9's test under Dogfooding (`docs/technical-design.md`, Dogfooding; `AGENTS.md`,
Proof). A blind job wrote it at `9e5abaf5f3`, which is base `a98f272d5d` on main plus the suite `tests/acceptance/1371/`
and no implementation. It judges one criterion, a taste criterion, so it has no planted twin.

AC9 `#1371.5b3f5aee` (the ID `scripts/proof-change.mjs` gives it): "Shown to you: a thematic grid with a hole, draped on
a plate, and a spike map with its key, taken by the check run from the fixture document, are attached to the PR and
shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays
INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it".

## What was read

- The issue's body, `gh issue view 1371 --repo windoliver/deepbuild`, and nothing else on GitHub.
- The design: `node scripts/design-section.mjs --issue 1371` (Asset: tables; Scale and encode; Inset: projected; Honest
  numbers) and, in `docs/canvas-primitives.md`, Builder plate: terrain.
- The base tree: `crates/deep-marks-render` (a `raster` line's `view.zoom` and `store`, and the glyph rows its answer
  reports under `texts`), `crates/deep-canvas-marks/src/data/classes.rs` (the classes key's row, swatch and label
  sizes, which set this draft's page width), `crates/deep-canvas-scene3d/src/spec.rs` and
  `crates/deep-scene3d-render/src/tint.rs` (a terrain plate takes `paint`), `scripts/proof-change.mjs`,
  `scripts/lanes-lists.mjs` and `scripts/alone-lint.mjs`.
- Earlier suites: `506/` (`view3d`, frames, `toScreen`, `doc3`, the day sky and the sun; its taste test), `898/` (the
  sphere and plate test, the taste test), `1369/` (the taste test), `899/` (a flat plate), `1370/` (the taste test, the
  column builders and `TASTE.json`).
- From `tests/acceptance/1371/`: `README.md`, `helpers.ts`, `grid.ts`, and in `fixtures.ts` only the cover and drape
  builders (its lines 1–203). Not its spike-map parts, `ac9-taste.test.ts`, `twins.json`, `BASE-FAILURE.txt` or any
  other test file.

## The pictures

`taste.test.ts` imports the suite's 3 × 4 cover GeoTIFF through `importCover()` (the suite README's import request),
puts the `geo.grid@1` it answers in a store named by its SHA-256, and draws three pictures from the canvas's own frames:

| File | Drawn by | Document | View | Look |
| --- | --- | --- | --- | --- |
| `thematic-grid.png` | `deep-canvas-render raster`, zoom 4, `store` holding the grid | the suite's `coverFigure` on a page widened to 260 × 120 u | the page at zoom 4, 1,040 × 480 px | the suite's `LOOK2D` |
| `draped-plate.png` | `deep-gpu run`, one `view3d` frame, the grid by its hash in `assets` | the suite's `drapedScene` with the sun at 45°, seen through `VIEW` | `VIEW` | the suite's `look3d()` |
| `spike-map.png` | `deep-gpu run`, one `view3d` frame | this folder's `peopleSpikesDoc` | `VIEW` | the suite's `look3d()` |

`VIEW` is a perspective camera at (0, 1,100, 1,500) m looking at (0, 40, 80) m, 42° across the wider side, 1,280 × 800
px: about 37° above the ground, far enough back that a whole 1,000 m plate fits.

The suite's page is 160 × 120 u with the key at (100, 20). The key's labels start at x 118 u (a 12 u swatch and a 6 u
gap) in 11 u type, and at the base the rows `1.5 ≤ x < 2.5 class` and `2.5 ≤ x < 3.5 class` end at 211 and 213 u,
past a 160 u page. This draft widens the page to 260 u and changes nothing else in the figure.

### The spike map, built here

- A flat terrain plate `ground`, 1,000 m a side, painted `card`, under #506's day sky and a sun 50° up. The map is
  equirectangular at (0°, 0°), 100 m a km, placed on the plate with `exaggerate: 1`, so it is the drape's scale.
- Seven places within 0.03° of the center: six counts, 120, 450, 900, 1,500, 2,400 and 3,000 people, and one with no
  count (NaN), which draws no box. `heights` is a linear `scale@1` from zero, 0–3,000 people to 0–240 m. The key stands
  at (0.026°, −0.026°) with reference spikes at 500, 1,000 and 2,000 people. AC9 names no clamp, so the map has none.
- The surface is the suite README's (its section 4, marked †): a `marks@1` set with `mark: 'box'`, `encode.x` and
  `encode.y` `{lon, lat, scale: 'geo'}`, `height: {column, scale, key: {at, values}}` as a param beside `mark`, and
  the `people` column's unit `people`; the boxes are painted `beacon`.

### The whole subject in frame

A picture that leaves part of its subject out of frame can't be judged, so before drawing the test projects each
subject through `VIEW` with #506's `toScreen` (`outOfFrame` in `fixtures.ts`):

- The draped plate: the plate's four corners, the cone's peak, and the grid's four corners on the cone, each at least 32 px
  inside the frame.
- The spike map: the plate's four corners, and each counted place's spike base and its top at its true height, each at
  least 32 px inside; the key's reference spikes at least 160 px inside, which leaves room for their labels.
- The thematic grid: the grid spans x 20–80 u and y 20–100 u by the suite's layout, and after drawing every glyph the
  raster answer reports, the key's labels among them, must lie inside the 260 × 120 page.

## Run

```sh
CARGO_TARGET_DIR=<a target folder only the 1371 redraft trees use> node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1371-redraft-ac9a --testTimeout=3600000
```

The test builds `deep-canvas-render` and `deep-gpu` under `scripts/lease` with `CARGO_INCREMENTAL=0` through the
suite's helpers, draws on the Mac's GPU (INCONCLUSIVE on any other platform), and runs alone (`lane.json`). Typecheck:
`node node_modules/typescript/bin/tsc -p tests/acceptance/1371-redraft-ac9a/tsconfig.json`.

## Criterion and test

| Criterion | Test file | What it checks |
| --- | --- | --- |
| AC9 `#1371.5b3f5aee` | `taste.test.ts` | the three pictures drawn from the fixture documents through the canvas's own frames, each subject in frame, written to `target/acceptance/1371-redraft-ac9a/` with their SHA-256s printed, and the recorded taste call on exactly those |

## The taste call

The test reads `tests/acceptance/1371-redraft-ac9a/TASTE.json`, written by whoever the owner delegates the call to,
never by this job:

```json
{"issue": 1371, "criterion": "#1371.5b3f5aee", "verdict": "looks_right", "who": "…", "when": "2026-12-20T12:00:00Z",
 "screenshots": {"thematic-grid.png": "<sha256>", "draped-plate.png": "<sha256>", "spike-map.png": "<sha256>"}, "note": "…"}
```

`verdict` is `looks_right` or `looks_wrong`, `when` an ISO 8601 time, and `screenshots` names exactly the three
pictures. No record, or one made on other pictures, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this
run's pictures passes.

## At the base

Not run: the one base run got no test grant in 60 minutes. `BASE-FAILURE.txt` holds the throttle's answer and what the
base says to the test's first request, read by a probe outside any test: the import tool refuses the u8 cover as a
height import (`geo.tiff_type`), so the test would fail at `importCover` for the expected reason, before any picture
is drawn. It also records probes of the fixture parts the base can draw, which check the framing only.
