# #2423 acceptance tests: pixel art from flat art

Blind acceptance tests for windoliver/deepbuild#2423 ("Pixel art from flat art: a drawing asked as flat shapes with no
grid is reduced to its cells by majority, never by a blend, with lone pixels and the outline settled by rule"). Written
at base `2a831022ca` from the issue, the design and the base commit alone; no implementation of #2423 was seen.

Two folders: `flat/` (AC1 to AC5 and AC7, real hubs) and `budget/` (AC6, timing).

## What was read

- The issue's body (`gh issue view 2423`) and `node scripts/design-section.mjs --issue 2423`: Scenes, physics and the
  canvas core; Generation job (its "As built (#2373)" paragraph above all); Pack: pixel@1 drawing on a grid; Check input:
  pixel kinds.
- `AGENTS.md` (Proof) and `GLOSSARY.md`.
- For surfaces only, at the base: `packages/jobs/meshgen/` (`gen-hosted@1.0.0` in `tool/hosted.mjs`, the snap in
  `tool/pixel.mjs`, the `pixel` params schema in `index.ts` with `additionalProperties: false`, the output checks
  `drawing.fringe` and `pixel.grid` a drawing with `pixel` runs, `check/colour.mjs`'s pinned `oklab`),
  `packages/jobs/asset-tools/check/pixel.mjs` (`gridHolds`), `packages/hub/src/plant.ts` (the hub refuses a
  `DEEP_HUB_PLANT` it doesn't list), `packages/hub/src/jobs.ts`, `benchmarks/pixel-snap.mjs` and its task
  `benchmarks/tasks/0234-pixel-snap-1024.json`, `scripts/benchmark.mjs` (`judgeLimit`), `scripts/budget-tasks.mjs`,
  and the suites `tests/acceptance/2373/` (imported: `drawingWorld`, `deliver`, `passesPixelGrid`, `evidencePngs`),
  `tests/acceptance/125/jobs/helpers.ts`, `tests/acceptance/195/sprites/helpers.ts` and `tests/acceptance/2430/`.

## Criteria to tests

IDs are `#2423.` plus the first 8 hex of SHA-256 of each checkbox's text.

| AC | ID | Tests (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#2423.7103f1a4` | `flat/ac1-majority.test.ts`: `AC1 #2423.7103f1a4 the recorded 1,024 × 1,024 flat result asked at 64 × 64 with from: flat … reduces to the fixture's expected frame pixel for pixel and passes pixel.grid, printing the frame's file and pixel hashes for the second machine` | `reduce_cell_mean`: `… planted reduce_cell_mean averages each cell's pixels and maps the mean, gives an edge cell a color neither side holds, and its frame differs from the expected frame, naming the first pixel` |
| AC2 | `#2423.09eaf8ee` | `flat/ac2-ties-coverage.test.ts`: `AC2 #2423.09eaf8ee a 640 px flat result for a 64 × 64 ask whose 32 split cells … take the lower index …, and of its two cells 44% and 46% opaque the first is transparent and the second opaque …` | `reduce_cell_center`: `… planted reduce_cell_center takes each cell's center pixel and its frame differs from the expected frame first at a split cell or a coverage cell` |
| AC3 | `#2423.1a4ab4b8` | `flat/ac3-lone.test.ts`: `AC3 #2423.1a4ab4b8 the flat face keeps each eye, one #0b0d14 cell on #f4e3b5 skin, and its #e9b66d speck on the cheek takes the skin's color …` | `lone_changes_every_one`: `… planted lone_changes_every_one changes every lone pixel, loses an eye and fails, naming the eye's pixel` |
| AC4 | `#2423.5eb352c2` | `flat/ac4-outline.test.ts`: `AC4 #2423.5eb352c2 the 992 px flat result asked at 64 × 64 with outline: 0 keeps the asked size, every transparent cell that touched the figure … holds palette index 0, and every other cell is the frame reduced without it …` | `outline_across_corners`: `… planted outline_across_corners also outlines the cells that touch the figure only across a corner and fails, naming the first corner cell` |
| AC5 | `#2423.4702bb84` | `flat/ac5-refusals.test.ts`: `AC5 #2423.4702bb84 the recorded flat result sent as from: grid, and with no from as #2373 asks, measures a support under 0.8 and is refused with pixel.no_grid …`; `AC5 … a 200 px flat result for a 64-cell ask is refused with pixel.source_small naming 200 and 64, and stores nothing` | `grid_refusal_kept_as_flat` and `reduce_without_floor`: `… planted grid_refusal_kept_as_flat reduces the refused grid result as flat afterwards, keeps a frame and fails`; `… planted reduce_without_floor reduces the 200 px result anyway, keeps a frame and fails` |
| AC6 | `#2423.df230c78` | `budget/ac6-budget.test.ts`: `AC6 #2423.df230c78 budget task pixel-reduce-1024 names the criterion and holds reduce_ms to 100 ms …`; `AC6 … budget task pixel-snap-1024, the drawing job's grid snap as the merge base times it, names the criterion too …` | `reduce_slow`: `… planted reduce_slow, a reduce that waits 150 ms before it answers, reads every one of the five runs of pixel-reduce-1024 over 100 ms` |
| AC7 | `#2423.1cadbf17` | `flat/ac7-taste.test.ts`: `AC7 #2423.1cadbf17 the check run takes the recorded flat result and its reduced frame at 8 times its size, without and with outline: 0, from the job's own output, and the recorded call …; with none the run is INCONCLUSIVE, never PASS` | none: a taste call |

`flat/twins.json` and `budget/twins.json` map each ID to its plants.

## The plants the implementer adds

Each reaches `gen-hosted@1.0.0` as `call.plant` through `DEEP_HUB_PLANT`, as #2373's do, so each name joins the hub's
list in `packages/hub/src/plant.ts`; at the base the hub refuses to start with any of them.

- `reduce_cell_mean`: with `from: flat`, each cell takes the palette color nearest the mean of its pixels instead of the
  color most of its opaque pixels mapped to.
- `reduce_cell_center`: each cell takes the color, or the transparency, of its center source pixel.
- `lone_changes_every_one`: the lone pass changes every lone cell to the color most of its neighbors hold, without the
  0.22 lightness step that keeps an eye.
- `outline_across_corners`: the outline also takes every transparent cell that touches the figure only across a corner.
- `grid_refusal_kept_as_flat`: a result asked as `grid` (or with no `from`) that #2373's snap refuses with
  `pixel.no_grid` is reduced as flat afterwards and kept.
- `reduce_without_floor`: the reduce skips the 4 px floor and its `pixel.source_small` refusal.
- `reduce_slow`: the reduce waits 150 ms before it answers. `budget/` runs the budget task's command with
  `DEEP_HUB_PLANT=reduce_slow` in its environment, so the task's benchmark passes `process.env.DEEP_HUB_PLANT` to the
  reduce as the tool's `call.plant` would.

## What each test holds

The fixtures are built in `flat/fixtures.ts` and pinned by pixel hash (`width`x`height`, a newline, then the RGBA with
every transparent pixel zeroed, as #2373's suite hashes). The palette is #2373's 16-color fixture palette; index 0 is
`#0b0d14`. A design is a grid of palette indices (or transparent) at the asked cells. Its recorded flat result paints
each cell as 16 × 16 source pixels shifted 5 px right and 3 px down, so no shape lies on the asked grid; each design
color is painted as a tone a few steps off its palette color with ±2 noise a channel, every pixel still nearest its own
palette color in the pinned OKLab. With that shift each cell owns at least 143 of its 256 source pixels in its design
color, and a transparent design cell is at most 113/256 = 0.441 opaque, so the reduce the issue states gives back the
design exactly, by construction.

- **AC1** (`flat/`): the creature, a 64 × 64 design of 8 colors on a transparent ground with a 1-cell antenna, no lone
  cell and a clear border (expected pixels `c96bd175…`), and its 1,024 × 1,024 recorded flat result (`0e06b1a6…`). The
  loopback provider delivers it as `frame_0` for `{frames: 1, size: [64, 64], pixel: {cell: 16, palette: [16 colors],
  from: flat}}`. The run must be done and its stored `frame.0` equal the design pixel for pixel (alpha everywhere, RGB
  where opaque), and `gridHolds` must pass it. The test prints the frame's file hash and pixel hash with the machine's
  arch and platform; the expected frame is pinned by hash, so the same test on macOS arm64 and Linux x86_64 proves the
  same bytes. Under `reduce_cell_mean` the frame must differ, the failure naming its first pixel, and the planted color
  there must be none that cell or its four neighbors hold in the expected frame (a scratch reading puts it at the eye,
  `(26, 16)`, mapped to `#3e4a6b`).
- **AC2** (`flat/`): 640 px for a 64 × 64 ask, so each cell owns 10 × 10 source pixels, in exact palette colors on an
  opaque `#3e4a6b` ground. 16 pairs of side-by-side split cells (32 cells), each pair of two random palette colors:
  50 px of each in a band across, a band down, or a checkerboard, or 30 px of each with 40 px transparent; the higher
  index always holds the four center pixels. Each must take the lower index. Beside two full `#4f9a4a` cells, a cell
  46 px opaque (`#4f9a4a`, its center transparent) must be `#4f9a4a` and a cell 44 px opaque (its center opaque) must be
  transparent. Pairs and full neighbors keep every expected cell, and every planted one, from being lone. Expected
  `0f44538d…`, result `6dfa8b9a…`. Under `reduce_cell_center` the first pixel off must be a split cell or a coverage cell.
- **AC3** (`flat/`): a 32 × 32 face (skin `#f4e3b5`, gray hair, navy shirt, a 3-cell nose, a 7-cell mouth) whose only
  lone cells are its eyes `(12, 15)` and `(20, 15)` (`#0b0d14`) and a `#e9b66d` speck at `(21, 19)` on the cheek, each
  with four skin neighbors; result 512 px (`75585305…`). The test first checks in the pinned OKLab that the eye is 0.22
  or more in lightness from the skin (0.758) and the speck less (0.111). The frame must equal the face without the speck
  (`6c3d8c73…`). Under `lone_changes_every_one` the first pixel off must be an eye.
- **AC4** (`flat/`): the creature less its transparent border, 62 × 62, painted at 992 px (`50cb3380…`) and asked at
  64 × 64 with `outline: 0`, so the figure reduced into the asked size less one cell on each side has 16 px cells and is
  the creature again (`c96bd175…`). The frame must be 64 × 64, every transparent cell of the creature with an opaque
  cell above, below, left or right must hold `#0b0d14`, and every other cell must equal the creature (outlined frame
  `d4dbe4d8…`). Under `outline_across_corners` the failure must name the first corner cell in row order, `(29, 1)`.
- **AC5** (`flat/`): AC1's recorded result asked as a grid, once with no `from` (#2373's ask, which the base already
  refuses: support 0.545 by the base's snap) and once with `from: grid`: each must end `refused`, its reason naming
  `pixel.no_grid`, the frame and a support under 0.8, with no new PNG in the evidence store, no stored `frame.0` and no
  `made_by.reduce`. A 200 × 200 flat result (the creature sampled nearest, `bb56d22a…`) asked at 64 × 64 with
  `from: flat` must end `refused` naming `pixel.source_small`, `200` and `64`, and store nothing. Under each planted job
  the run isn't refused and keeps a frame.
- **AC6** (`budget/`): two budget tasks naming `#2423.df230c78`: `pixel-reduce-1024` (new), whose `targets.reduce_ms`
  is 100, and #2373's `pixel-snap-1024`, its command `node benchmarks/pixel-snap.mjs` and `snap_ms` 100 as the merge
  base has them. Each command runs once from the checkout and must print on its last line, as `pixel-snap.mjs` does,
  `{fingerprint, targets: {<target>: {runs: [5], idle, loads}}}`; `judgeLimit` judges the runs against 100 ms. FAIL
  fails; the reduce passes only on a PASS (the reference Mac at rest) and is INCONCLUSIVE otherwise; the grid snap is
  always INCONCLUSIVE here, since "gains no work" is the local preflight's comparison of `pixel-snap-1024` with the merge
  base on the reference Mac. Under `reduce_slow` every one of the five reduce runs must read over 100 ms.
- **AC7** (`flat/`): AC1's recorded result reduced twice in one world, without an outline and with `outline: 0`, both
  runs done. The run writes `docs/evidence/2423/flat-beside-reduced-8x.png` and `flat-beside-outlined-8x.png`: the
  recorded 1,024 px result on the left, a 16 px gap, and the stored `frame.0` drawn 8 times its size by nearest sampling
  on the right, and prints their hashes. Without `flat/TASTE.json` it fails INCONCLUSIVE.

## The taste call

The implementer attaches the two pictures to the PR, shows them to the owner and records the answer as
`tests/acceptance/2423/flat/TASTE.json`: `{"issue": 2423, "criterion": "#2423.1cadbf17", "verdict": "looks_right" |
"looks_wrong", "who": "...", "when": "<ISO 8601>", "screenshots": {"flat-beside-reduced-8x.png": "<sha256>",
"flat-beside-outlined-8x.png": "<sha256>"}, "note": "..."}`. A call on other pictures leaves the run INCONCLUSIVE;
`looks_wrong` fails it.

## Run them

```
scripts/lease npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2423/flat --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2423/budget --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`flat/` needs `packages/cli/dist/main.js` and `target/debug/deep-hook`; without them every test there reads BLOCKED,
never PASS. `budget/` needs only `node_modules`.

## Readings where the issue leaves a choice (mine)

- A cell's majority counts its opaque source pixels; its coverage is its opaque pixels over all the source pixels it
  owns, and it is transparent when that share is under 0.45, so 0.44 is transparent and 0.46 opaque. Opaque is alpha 128
  or more, as #2373's first step reads it.
- "Each cell's center pixel" (AC2's plant) is any of the four central source pixels of a 10 × 10 cell; the fixture puts
  the same value in all four.
- A cell's neighbors, for lone pixels and the outline, are the four above, below, left and right; the fixture's lone
  cells have four opaque neighbors of one color, so whether a transparent neighbor counts doesn't arise. "Lightness
  0.22 or more from every one of them" is read in the pinned OKLab of `meshgen/check/colour.mjs`.
- "No other cell differs from the frame reduced without it" (AC4) is read as the same reduce, into the asked size less
  one cell on each side, without the outline step: a job asked without `outline` reduces into the whole asked size, so
  its cells fall elsewhere. The fixture is 992 px so that inner reduce has whole 16 px cells and gives back a known frame.
- The flat results are designs painted 16 times larger, shifted off the asked grid, in off-palette tones with noise,
  not free curves: that makes every expected frame hold by construction rather than by a second reduce written in the
  test. The shift (5 px across, 3 px down) keeps each cell's own color a strict majority and a transparent cell under
  0.45 opaque, and gives the result a support of 0.545 against the asked grid, under #2373's 0.8.
- "No call made as grid is stored as flat" (AC5) is read as: the refused grid run keeps no PNG and no `frame.0`, and no
  output of it records `made_by.reduce`. The ask with no `from` is #2373's default; its refusal also shows on the base
  that a drawing job in this world gets past the runner's first plan-window reading.
- `pixel.source_small` names the two sizes as the whole numbers 200 and 64 somewhere in the refusal's reason.
- The colors of every fixture are chosen so the base's other output checks of a drawing, `drawing.fringe` (magenta key)
  and `pixel.grid` (including #2373's `pixel.upscaled` and `pixel.mixed_size`), pass each expected frame; a probe ran
  them on the base.
- AC6's budget tasks: `pixel-reduce-1024` is a new task this suite names; "a job asked as grid gains no work" is
  #2373's `pixel-snap-1024` naming this criterion too, unchanged, which the local preflight compares with the merge base.
- The taste pictures go to `docs/evidence/2423/` as #2373's did; the call is recorded in `flat/TASTE.json`.
