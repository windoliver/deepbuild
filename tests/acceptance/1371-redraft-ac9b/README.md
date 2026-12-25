# #1371 AC9, a fresh draft: the three pictures and the one taste call on them

A fresh draft of AC9's test under Dogfooding (docs/technical-design.md; AGENTS.md: Proof), written blind at
`9e5abaf5f3` (base `a98f272d5d` plus the suite `tests/acceptance/1371/`, no implementation). It judges one criterion,
a taste criterion:

> Shown to you: a thematic grid with a hole, draped on a plate, and a spike map with its key, taken by the check run
> from the fixture document, are attached to the PR and shown to you in the session. Whether they look right is one
> taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to
> judge it

Its ID, from `scripts/proof-change.mjs` (`readIssue`, `criterionId`), is `#1371.5b3f5aee`. The test draws the three
pictures through the canvas's own frames and checks the recorded call against their hashes; it reads no pixel to
judge them. A taste criterion has no planted twin.

## What was read

- The issue's body: `gh issue view 1371 --repo windoliver/deepbuild`.
- The design: `node scripts/design-section.mjs --issue 1371` (Asset: tables; Scale and encode; Inset: projected;
  Honest numbers), and the plate sections of `docs/canvas-primitives.md` (Builder plate: terrain).
- From the suite `tests/acceptance/1371/`: its `README.md` (the surfaces it marks †), `helpers.ts` and `grid.ts`, and
  from `fixtures.ts` only the cover and drape builders: the 3 × 4 cover GeoTIFF and its import, the 2D cover figure and
  its look, the 3D look, the cone plate and the draped scene. Its `lane.json` and `tsconfig.json` were read too. None
  of its test files, `twins.json` or `BASE-FAILURE.txt` was read.
- One slip: a listing of the declarations in `fixtures.ts`, made to find those builders, also printed the first 140
  characters of each spike-map declaration: its names, its clamp (800, 2 clipped), its key's place and values (100 and
  1,000) and its height scale's domain (0 to 1,000). Their bodies and the suite's places were not read. The spike map
  here is this folder's own; it shares the 0 to 1,000 domain and the 100 and 1,000 key values, the issue's own two
  numbers, and has no clamp.
- The base tree: `tests/acceptance/506/helpers.ts` (`view3d`, cameras, the day sky and sun), `424/helpers.ts` (the
  plain look), `898/` (places on a plate, number and text columns), `898/ac11-taste.test.ts` and
  `899/ac10-taste.test.ts` with the `TASTE.json` records of 899, 1369 and 1370 (the taste-call pattern),
  `538-redraft-ac8/` (a flat plate with a material), `crates/deep-marks-render/src/lib.rs` (the `raster` request),
  `crates/deep-canvas-marks/src/data/classes.rs` (how a classes key lays out its rows), and
  `crates/deep-gpu-layer/src/view3d_args.rs` and `view3d.rs` (`overlays` only reports overlays, it doesn't turn them
  on).

## The surfaces

Every surface the implementation builds is one the suite's README marks †: the data import
`{from: 'geotiff', role: 'data'}` answering a `geo.grid@1` output, the `grid {asset, scale}` mark, its projected inset
on a plate, and a `marks@1` set with `mark: 'box'`, `encode.x`/`encode.y` `{lon, lat, scale: 'geo'}` and
`height: {column, scale, key: {at: [lon, lat], values}}`. This folder adds no surface. A box's footprint is the
implementation's: neither the issue nor the suite names one.

## The three pictures

All three are written to `target/acceptance/1371-redraft-ac9b/` and their SHA-256s printed.

| Picture | Drawn by | Document | Camera and frame | Look |
| --- | --- | --- | --- | --- |
| `thematic-grid.png` | `deep-canvas-render raster`, zoom 4, t 0 | the suite's `coverFigure` on the imported cover, its page widened from 160 × 120 u to 240 × 120 u | the page, 960 × 480 px | the suite's `LOOK2D` |
| `draped-plate.png` | `deep-gpu run`, one `view3d` frame | the suite's `drapedScene` with the sun 45° up | perspective at (300, 1200, 1500) m looking at (0, 40, 180) m, fov 40°, 960 × 640 px | the suite's `look3d()` |
| `spike-map.png` | the same `deep-gpu run`, one `view3d` frame | this folder's `spikeMap()` | perspective at (700, 950, 1500) m looking at (0, 120, 160) m, fov 40°, 960 × 640 px | the suite's `look3d()` |

- The thematic grid: 3 × 4 u8 cells of 0.01° from 0.015° W, 0.02° N, classes by row `1 3 2`, `4 – 1`, `2 4 3`,
  `3 1 4`, the hole at column 1, row 1. On the page the grid spans x 20–80 u, y 20–100 u, on a white ground; the
  classes key stands at (100, 20) u. Laid out as #1370's classes key is (rows 18 u apart, 12 u swatches, labels at
  11 u starting 18 u right of the anchor), its four classes and the missing row end near y 104 u, and its labels have
  122 u before the page's right edge, room for one as long as `2.5 ≤ x < 3.5 class` (about 90 u); on the suite's
  160 u page they would have 42 u and run past the edge. The hole is ringed by cells on all four sides, so it reads as
  a hole and not as the edge of the data.
- The draped plate: the cone plate, 1,000 m across and 200 m high, 100 m a km, `exaggerate: 1`, the cover cast down
  onto it through the suite's projected inset; the sun at 3 lx, 45° up, azimuth 30°, under #506's day sky. Seen from
  41° above the horizon, the whole plate is in the frame with at least 35 px to spare on every side, and the grid,
  on the cone's top, spans about x 350–645 px, y 120–330 px, so each cell is some 50–100 px on a side.
- The spike map: a flat plate 800 m across (`height: '0'`, a matte ground of linear base color (0.28, 0.34, 0.24)),
  the same projection on it (equirectangular at (0°, 0°), 100 m a km), the sun at 3 lx, 45° up, azimuth 30°, and
  six towns, one a row, filled with the role `tint` (`#f59a3c`):

  | Town | At | People | Spike |
  | --- | --- | --- | --- |
  | harbour | 0.03° W, 0.025° N | 1,000 | 240 m |
  | mill | 0.01° W, 0.03° N | 100 | 24 m |
  | ford | 0.015° E, 0.012° N | 640 | 153.6 m |
  | market | 0.022° W, 0.005° S | 380 | 91.2 m |
  | chapel | 0.005° E, 0.015° S | 250 | 60 m |
  | quarry | 0.03° E, 0.03° N | none (NaN) | no box |

  The height scale is a linear `scale@1` from zero, 0–1,000 people to 0–240 m, and the key stands at 0.025° W,
  0.027° S, in the plate's south-west, with reference spikes for 100, 500 and 1,000 people. The camera, 29° above the
  horizon from the south-east, frames the whole 800 m plate and everything standing on it up to 300 m (the tallest
  spike, 240 m, and 60 m above it for labels) with at least 33 px to spare on every side, so every town's spike and the
  key's reference spikes with their labels are inside the frame wherever on the plate the key lays them out. Across
  the line of sight the nearest town to the key's anchor, market, stands 140 m away, so no spike hides the key.

## Run

```sh
CARGO_TARGET_DIR=<a target folder only the 1371 redraft trees use> node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1371-redraft-ac9b --testTimeout=3600000
```

The test builds `deep-canvas-render` and `deep-gpu` under `scripts/lease` with `CARGO_INCREMENTAL=0` (the suite's
`helpers.ts`), draws the 3D pictures on macOS's Metal device (INCONCLUSIVE elsewhere), and runs alone (`lane.json`).
Typecheck: `node node_modules/typescript/bin/tsc -p tests/acceptance/1371-redraft-ac9b/tsconfig.json`.

## Criterion and test

| Criterion | Test file | What it checks |
| --- | --- | --- |
| AC9 `#1371.5b3f5aee` | `ac9-taste.test.ts` | the check run draws the three pictures from the fixture documents through `deep-canvas-render raster` and `deep-gpu` `view3d`, prints their hashes, and reads the taste call: none, or one on other pictures, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly these hashes passes |

## The taste call

The call goes in `tests/acceptance/1371-redraft-ac9b/TASTE.json`, made by whoever the owner delegates it to, never by
the job that wrote this test:

```json
{"issue": 1371, "criterion": "#1371.5b3f5aee", "verdict": "looks_right", "who": "…", "when": "2026-12-20T12:00:00Z",
 "screenshots": {"thematic-grid.png": "<sha256>", "draped-plate.png": "<sha256>", "spike-map.png": "<sha256>"},
 "note": "…"}
```

`verdict` is `looks_right` or `looks_wrong`; `who` is not empty; `when` is an ISO 8601 time; `screenshots` names the
three pictures, each with the SHA-256 this run printed. No record is INCONCLUSIVE; a record whose `screenshots` name
other pictures or other hashes is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this run's pictures
passes.

## At the base

Not run: the one run at `9e5abaf5f3` got no test grant in 60 minutes. `BASE-FAILURE.txt` holds the throttle's answer and
what the base's import tool says to the test's first request, read by a probe outside any test: it refuses the cover's
8-bit samples as a height import, so the test would fail at that import, before it builds or draws anything. No picture
has been drawn from these documents yet, so the framing above is computed from the cameras, not seen.
