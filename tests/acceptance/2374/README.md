# Acceptance tests for #2374: tile seams and transition edges, with the tile drawn three by three

Drafted blind at base `a7314d9509ac786767d2f4399cb09b469ae228b7` (origin/main). Inputs read: issue #2374; the design
sections it links through `node scripts/design-section.mjs --issue 2374` (`docs/technical-design.md`, "Scenes, physics and
the canvas core"; `docs/canvas-primitives.md`, "Check input: pixel kinds", "Asset job: pixel kinds" and "Mark set: atlas
tiles" with their As built notes); `AGENTS.md`; and the base's code and tests: `packages/jobs/asset-tools/` (`index.ts`,
`deepbuild.json`, `check/pixel.mjs`, `pixel/common.mjs`, `pixel/run-transitions.mjs`, `pixel/run-atlas.mjs`, `pixel/png.mjs`),
`packages/conformance/src` (`CheckResult`, `isCheckResult`), `tests/acceptance/195/jobs/`, `tests/acceptance/2385/`,
`tests/acceptance/2426/`, `tests/acceptance/5486/`, `tests/acceptance/5579/`, `scripts/proof-runs.mjs` and the comment, wait and
size ratchets. No implementation of #2374 was seen.

## Surfaces

- **The check kind `tiles.seams`**, as the asset-tools plug-in registers it, called as the hub runs a registered check:
  `{kind: 'tiles.seams', runner, inputs: [], depth: 'job', oracle: 'code', contract: null, outputs: {}, job: {params, inputs}}`.
  `params` are the issue's fields, `{atlas: <sha256>, index: <sha256>, bases: [name], wrap, pairs, rules}`, plus the atlas's
  layout `cell: [16, 16]` and `padding: 1`; `inputs` holds the two files, `{atlas: <base64 PNG>, index: <base64 JSON>}`. The
  atlas and its index are written by the real `atlas.pack` job from the fixture tiles, each tile named in the index.
- **`tiles.transitions`** run through its tool's own run entry (`deep-transitions@1.0.0`, one Node process, params on stdin),
  then every check its registered kind names in `output_checks`, called with the job's params, inputs and outputs, as
  `tests/acceptance/195/jobs/` calls them.
- **`seamsHold`**, a function `packages/jobs/asset-tools/check/pixel.mjs` exports beside `gridHolds`, `coverageHolds` and
  `framesHold`: `seamsHold(tiles: {name → PNG Buffer}, {bases, wrap, pairs?, rules?})` returns (or resolves to)
  `{failures: string[], notices: string[], readings: {name → number}, evidence: {sha256 → PNG Buffer}}`. The tests read only
  its `evidence`: the image bytes of the 3 × 3 repeat, which the hub stores by hash and which `tiles.seams` cites in its
  result's `evidence`.
- Every check call runs in a child Node process (`check-child.mjs`) that imports `index.ts` and `check/pixel.mjs` with a clean
  environment, so a plant is read whether the code reads it at import or at call time.

What the tests read from a `tiles.seams` result (a well-formed `CheckResult`, by `isCheckResult`):

- `outcome` and each failure's `message`, which starts with its code (`tiles.seam`, `tiles.edge`), as #195's checks do.
- the notice `tiles.seam_suspect` as a line of `readout` that starts with the code;
- `readings`, keyed `<tile>.<axis>.wrap`, `<tile>.<axis>.inside` and `<tile>.<axis>.ratio` (only finite numbers, so a flat
  tile need not give a ratio), steps in OKLab distance with L from 0 to 1 (Ottosson's matrices, sRGB linearized at 0.04045);
- `evidence`, the SHA-256 of each evidence image, the same hash the notice names.

A number in a message is read as named when it is within 0.005 + 1% of the value, so two decimals are enough.

## The plants the implementation must read

All from `DEEP_2374_PLANT`; the helper clears every `DEEP_<n>_PLANT` (and `GIT_*`) before a run and sets only the one under
test, for the job tool's process and for the check's child process alike. The check plants hold for `tiles.seams` and
`seamsHold` both.

| Value | The wrong program |
|---|---|
| `seams_corner_pixels_only` | `tiles.seams` reads each axis's steps from the four corner pixels alone |
| `seams_fails_suspect` | a tile whose ratio is over 1 and at most 2 fails with `tiles.seam` |
| `seams_no_notice` | a tile whose ratio is over 1 and at most 2 passes with no `tiles.seam_suspect` |
| `seams_x_axis_only` | `tiles.seams` reads the x axis alone, whatever `wrap` says |
| `transitions_ragged_into_edge` | `tiles.transitions`' ragged cut runs one pixel into an edge a mask gives wholly to one class |
| `transitions_skip_seams` | `tiles.transitions` skips `tiles.seams` on its base tiles and its output, so its tiles are stored |
| `seams_evidence_linear` | the evidence image is enlarged by linear sampling, not nearest |

## Fixtures

All 16 px, drawn in `helpers.ts` from `dawn16` colors; `d` is the OKLab distance from `#3d6b34` to `#74a84a`, one palette
step, 0.19807.

| Tile | Drawn | x: wrap / largest inside / ratio | y |
|---|---|---|---|
| grass | `#74a84a` with 17 `#3d6b34` tufts, one across each wrap | 2d / 3d / 0.67 | 2d / 3d / 0.67 |
| flat | `#3d6b34` | 0 / 0 | 0 / 0 |
| shaded | `#3d6b34`, pixel (x, y) one step lighter where y < x | 15d / d / 15 | 15d / d / 15 |
| suspect | `#74a84a`, `#3d6b34` at (0, 4), (0, 5), (0, 6), (1, 5) | 3d / 2d / 1.5 | 0 / d / 0 |
| wall | five greys in bands of rows, darkest at the top, mortar columns 3 and 11 | 0 / 4.74 / 0 | 10.30 / 3.80 / 2.72 |
| floor, water | two colors each, a dot pattern repeating every 16 px with a short stroke inside | 0.4 | 0.67 |
| water with a seam | `#2e4f86`, column x holds x rows of `#4f8ccf` centered on row 8 | 15 | 0.5 |

`tiles.transitions` runs on `{floor, water}` with `pairs: [[floor, water]]`, `rules: corners_and_sides`, `seed: 2374` and
`palette: dawn16`, which keeps the bases' colors.

## Criteria, tests, twins

| Criterion | Test (file › title, abbreviated) | Base reading | Twins |
|---|---|---|---|
| `#2374.8f7ad378` grass, flat and shaded tiles; corner-pixel plant | `ac1-wrap.test.ts` › grass passes both axes with a ratio of at most 1 and no notice | fails: no `tiles.seams` registered | `seams-corner-plant-unread` (implementer, see `twins/README.md`) |
| | › a flat tile passes with no notice | fails: same | |
| | › the shaded tile: steps d and 15d, ratio 15, `tiles.seam` on x naming shaded, x and both steps | fails: same | |
| | › planted `seams_corner_pixels_only` passes the shaded tile | fails: same | |
| `#2374.fa5be44b` ratio 1.5 notice; two plants | `ac2-suspect.test.ts` › passes and raises `tiles.seam_suspect` with 3d, 2d and the hash of its evidence image | fails: same | `seams-fails-suspect-plant-unread`, `seams-no-notice-plant-unread` (implementer) |
| | › planted `seams_fails_suspect` fails the fixture | fails: same | |
| | › planted `seams_no_notice` fails the fixture | fails: same | |
| `#2374.9f66b4df` wall on x and on both; one-axis plant | `ac3-wall.test.ts` › passes with `wrap: x`, fails with `wrap: both` naming y | fails: same | `seams-x-axis-plant-unread` (implementer) |
| | › planted `seams_x_axis_only` passes both | fails: same | |
| `#2374.e47e5dde` 47 transition tiles' edges; ragged plant | `ac4-transitions.test.ts` › the 47 tiles pass: every whole-class edge equals its base along it | fails: the job names no output check `tiles.seams` (its edges already hold) | `transitions-bottom-pixel-into-edge` (written), `transitions-ragged-plant-unread` (implementer) |
| | › planted `transitions_ragged_into_edge` fails with `tiles.edge` naming pair, mask, edge and pixel | fails: the base ignores the plant, no pixel is off an edge | |
| `#2374.35ce7c54` gated job; skipping plant | `ac5-gated.test.ts` › a water base failing `tiles.seam` stores nothing an item can name, its report naming water and x | fails: the base stores its 47 tiles and names nothing | `transitions-skip-plant-unread` (implementer) |
| | › planted `transitions_skip_seams` stores its tiles | fails: no `tiles.seams` registered | |
| `#2374.4426bc1c` 192 × 192 evidence; linear plant | `ac6-evidence.test.ts` › one evidence image by hash, every 4 × 4 block one color, the tile nine times | fails: no `tiles.seams` registered | `seams-linear-plant-unread` (implementer) |
| | › planted `seams_evidence_linear` leaves a block of two colors, named | fails: same | |
| `#2374.9e18ba6e` budgets | `budget/ac7-budget.test.ts` › budget tasks `tiles-seams-200` and `atlas-piece-frame` name the criterion; one reading here, the verdict is the reference Mac's | not run here (timed lane); it fails at the base, which has no such tasks | none: the verdict is the local preflight's |

`transitions-bottom-pixel-into-edge` is laid on the base's line of `pixel/run-transitions.mjs` that decides which base a pixel
takes: it gives the bottom row's middle pixel, (8, 15), to `b` in every tile but mask 0 whose bottom side isn't `b`'s. Laid on a copy
of the base and read with one job run, it puts that pixel off the bottom edge of masks 2, 128, 130 and 131, each an
edge wholly `floor`'s. If the fix rewrites that line, write its `find` again against the fix, keeping its `wrong` program.

## Ambiguities and how they are read

- **The atlas's layout.** The fields name no cell, and `atlas.pack`'s index maps each name to its tile number only, so the
  tests pass `cell: [16, 16]` and `padding: 1` beside the fields; the atlas is `size × size` as `atlas.pack` writes it.
- **How the assets reach the check.** By hash in `params`, with the files in the job's `inputs`, as `tiles.transitions`
  takes its `bases`.
- **Where the notice is.** The result's `readout`, the `CheckResult` field the hub stores as `check.readout`; a notice line
  starts with `tiles.seam_suspect`. "No notice" is no such line.
- **Ratio exactly 1 and exactly 2.** Notice when the ratio is over 1 and at most 2; fail over 2. None of the fixtures sits
  on either edge.
- **The evidence bytes.** The hub's evidence store isn't reachable from a check called this way, so the bytes come from
  `seamsHold`, held to the hash in `tiles.seams`' result. An evidence image is an 8-bit RGB or RGBA PNG without interlace, as
  the package's encoder writes. One image per tile that fails or raises the notice: the shaded tile, failing on both axes,
  gives one.
- **Naming.** A tile and an axis are named as words (`shaded`, `x`); a pair as both class names; an edge as one of above,
  right, below, left (top, bottom, north, south, east, west also read); a pixel as `(x, y)`, which must lie on the named
  edge and, when the planted job wrote its tiles, differ there from the base the edge belongs to; a mask as its number.
- **A whole-class edge.** Under `corners_and_sides`, a side whose bit is set is wholly `b`'s; a side whose bit and both end
  corners' bits are clear is wholly `a`'s; any other side is mixed and not read.
- **"Stores no output an item can name".** Either the job is refused, or it writes its tiles and one of the output checks its
  kind names fails, since a result that fails never reaches an item. "Its report" is the refusal (without its
  `tiles.transitions: ` prefix) or the failing checks' messages.
- **The planted tests** read the fixture's own reading and assert the particular part the plant breaks; each also asks
  that `tiles.seams` is registered, so none passes on a base that lacks it.

## Running

No hub, GPU or cargo: the untimed files spawn Node for the jobs and the checks. `budget/` takes a timed reading, so its
`lane.json` runs it alone in the timed lane; the rest needs no `lane.json`.
