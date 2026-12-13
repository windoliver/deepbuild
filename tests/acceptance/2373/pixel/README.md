# #2373 acceptance tests, part P: the drawing job's snap and pixel.grid's two readings

Blind acceptance tests for windoliver/deepbuild#2373 ("Generated drawings become true pixel art or are refused"),
criteria AC1 to AC5 and AC7. AC6 (budgets) is in `../budget/`. Written at base `850a2d2bf1` from the issue, the design
and the base commit alone; no implementation of #2373 was seen.

## What was read

- The issue's body (`gh issue view 2373`) and `node scripts/design-section.mjs --issue 2373`: Scenes, physics and the
  canvas core; Generation job; Check input: pixel kinds; Pack: pixel@1 drawing on a grid.
- `AGENTS.md` (Proof) and `GLOSSARY.md`.
- For surfaces only, at the base: `packages/jobs/meshgen/` (`gen-hosted@1.0.0`, `tool/hosted.mjs`, `tool/pixel.mjs`,
  the provider's `frame_<i>` files, the job's `frame.<i>` and `record` outputs, `pixel.grid` as an output check when
  `pixel` is set), `packages/jobs/meshgen/check/colour.mjs` (the repository's pinned OKLab),
  `packages/jobs/asset-tools/check/pixel.mjs` (`gridHolds(assets, palette, cell)`, failures that start with their code)
  and its registration in `packages/jobs/asset-tools/index.ts`, `packages/hub/src/jobs.ts` (a tool's `refused` answer
  ends the job `refused`; a failed output check keeps nothing; `made_by` from the tool's `record` joins the hub's),
  `tests/acceptance/195/sprites/` and `tests/acceptance/125/jobs/helpers.ts` (worlds, imported),
  `tests/acceptance/195/text/ac10-taste.test.ts` (the taste pattern).

## Criteria to tests

IDs are `#2373.` plus the first 8 hex of SHA-256 of each checkbox's text.

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#2373.39126de0` | `ac1-snap.test.ts`: `AC1 #2373.39126de0 the recorded 1,024 × 1,024 result … snaps to a 64 × 64 frame equal to the fixture's expected frame pixel for pixel, passes pixel.grid, and made_by records snap.block [16, 16] with its support` | `snap_block_top_left` (`DEEP_HUB_PLANT`): `AC1 … planted snap_block_top_left takes each block's top left pixel, picks an edge color, and its stored frame differs …, the failure naming the first pixel` |
| AC2 | `#2373.45ab31bf` | `ac2-no-grid.test.ts`: `AC2 #2373.45ab31bf the recorded 1,024 px result whose left half holds 16 px blocks and right half 12 px blocks measures a support under 0.8 and is refused with pixel.no_grid …` | `snap_without_support` (`DEEP_HUB_PLANT`): `AC2 … planted snap_without_support snaps the same result anyway, stores a frame and fails the fixture` |
| AC3 | `#2373.7317cb37` | `ac3-ties.test.ts`: `AC3 … a 16 px result at the asked size whose pixels #140d6a are equally far in OKLab from #4de9b7 and #c3d9eb maps each of them to palette index 0, in either palette order`; `AC3 … a 256 px result whose 16 blocks split evenly between two palette colors, in every visit order, snaps each of them to the lower index …` | `snap_ties_by_visit_order` (`DEEP_HUB_PLANT`): `AC3 … planted snap_ties_by_visit_order breaks ties by the order pixels are visited and gives another frame, naming a split block as its first pixel off` |
| AC4 | `#2373.04316a7c` | `ac4-upscaled.test.ts`: `AC4 #2373.04316a7c the 4-frame walk enlarged 4 times by nearest sampling fails pixel.grid with pixel.upscaled naming the asset and k = 4, while the same walk at its own size and a set holding one flat frame and one frame of 2 px checks among detailed walk frames pass` | `grid_colors_alpha_size_only` (`DEEP_2373_PLANT`): `AC4 … planted grid_colors_alpha_size_only reads only colors, alpha and size, passes the enlarged walk and fails its fixture` |
| AC5 | `#2373.0290944e` | `ac5-mixed-size.test.ts`: `AC5 #2373.0290944e the 4-frame walk enlarged 3.5 times by nearest sampling, its blocks 3 and 4 px, fails pixel.grid with pixel.mixed_size naming the first frame, a run and the length 3` | `grid_whole_blocks_only` (`DEEP_2373_PLANT`): `AC5 … planted grid_whole_blocks_only holds only whole-block art to account, passes the walk enlarged 3.5 times and fails its fixture` |
| AC7 | `#2373.84e56e89` | `ac7-taste.test.ts`: `AC7 #2373.84e56e89 the check run takes the recorded result, its snapped frame at 8 times its size and the refused result under the asked grid from the job's own output, and the recorded call …; with none the run is INCONCLUSIVE, never PASS` | none: a taste call |

`twins.json` maps each ID to its plant. The implementer adds each plant:

- `snap_block_top_left`, through `DEEP_HUB_PLANT` (the tool's `call.plant`): the snap gives each block the color its
  top left source pixel maps to, instead of the color most of its pixels map to.
- `snap_without_support`, through `DEEP_HUB_PLANT`: the snap skips the support measure and its `pixel.no_grid`
  refusal, and snaps every result.
- `snap_ties_by_visit_order`, through `DEEP_HUB_PLANT`: a tie, of two palette colors equally far from a pixel or of
  two colors with equal counts in a block, goes to whichever the snap's loop reaches first, never to the lower index.
- `grid_colors_alpha_size_only`, through `DEEP_2373_PLANT` in the process that calls `gridHolds`: `pixel.grid` reads
  only colors, alpha and the frame's size, as at the base, and never reports `pixel.upscaled` or `pixel.mixed_size`.
- `grid_whole_blocks_only`, through `DEEP_2373_PLANT`: `pixel.grid` keeps `pixel.upscaled` and never reports
  `pixel.mixed_size`.

## What each test holds

- **AC1** (real hub, `helpers.ts`): `openWorld` from 125 starts a hub with meshgen and a standing rule, and `deep
  install packages/jobs/asset-tools` puts `pixel.grid` beside it. The expected frame is a seeded 64 × 64 sprite in the
  16-color fixture palette (24 rectangles and 20 single pixels on `#3e4a6b`, pixels pinned by hash
  `877cb2c4…`). The recorded result is that sprite enlarged 16 times, softened by a 3-tap box blur across and then down
  (each edge a 2 px ramp, corners mixed from up to four colors), then noised by up to ±2 per channel on pixels at
  least 2 px inside their block until it holds exactly 300 distinct colors (pixels pinned by hash `06b71207…`). The
  loopback provider delivers it as `frame_0` for `{frames: 1, size: [64, 64], pixel: {cell: 16, palette: [16
  colors]}}`. The run must be done; the stored `frame.0` must equal the expected frame pixel for pixel (alpha equal
  everywhere, RGB where alpha is 255); `gridHolds` must pass it; `frame.0`'s `made_by.snap` must hold `block: [16,
  16]`, `support` from 0.94 to 1 and `disagree` above 0 and under 0.5. The frame's file hash and pixel hash are printed
  for the two machines' proof. Under `snap_block_top_left` the stored frame must differ, the judge naming its first
  pixel off `(x, y)`, and the source pixel at `(16x, 16y)` must be a soft edge color, no palette color.
- **AC2** (real hub): a 1,024 px result whose left half is random 16 px blocks of the palette and whose right half is
  random 12 px blocks whose lines fall 2 or 6 px from the asked 16 px grid lines (pixels pinned `a790f2e5…`). The run
  must end `refused`, its reason naming `pixel.no_grid`, the frame (`frame.0`, `frame_0`, `frame 0` or `frame 1`) and
  a support under 0.8; no new PNG may enter the evidence store. Under `snap_without_support` the run isn't refused
  and keeps a frame.
- **AC3** (real hub): pixel ties: `#140d6a` is exactly as far from `#4de9b7` as from `#c3d9eb` by squared OKLab
  distance under `packages/jobs/meshgen/check/colour.mjs`'s `oklab` (the test checks that first); a 16 × 16 result at
  the asked size (16 × 16, cell 8) of those three colors in diagonals is drawn once with the palette `[#4de9b7,
  #c3d9eb]` and once with `[#c3d9eb, #4de9b7]`, and each `#140d6a` pixel must take that run's palette index 0. Block
  ties: a 256 px result for a 16 × 16 ask (block 16) of random palette blocks, 16 of them split 128 to 128 between two
  palette colors, the higher index on the left, the right, the top and the bottom in turn; each split block must take
  the lower index (expected pixels `237d68a0…`, result `b2d2bdc7…`). Under `snap_ties_by_visit_order` the frame
  differs first at a split block.
- **AC4** (functions): a 4-frame 16 px walk in an 8-color palette with 1 px features (eye, belt, buckle, arm). The
  walk enlarged 4 times by nearest sampling (`walk-big`, cell 16) must fail `gridHolds` with a `pixel.upscaled` line
  naming `walk-big` and `k = 4` (or `4 × 4`); the walk at its own size must pass; a 6-frame strip of four walk frames,
  one flat frame and one frame of 2 px checks must pass. Under `grid_colors_alpha_size_only` no `pixel.upscaled` line.
- **AC5** (functions): the walk enlarged 3.5 times by nearest sampling (`walk-uneven`, 224 × 56, cell 8, columns and
  rows 4, 3, 4, 3 … px) must fail with a `pixel.mixed_size` line naming `frame 1`, a pixel `(x, y)` lying in a 3 px
  run of frame 1 along its row or column, and the number 3. Under `grid_whole_blocks_only` no such line.
- **AC7** (real hub): AC1's and AC2's results in one world; the snapped run must be done and the other refused. The
  run writes `docs/evidence/2373/recorded-result.png` (the delivered result), `snapped-8x.png` (the stored `frame.0`
  drawn 8 times its size, nearest) and `refused-with-grid.png` (the refused result with the asked 16 px grid drawn in
  `#ff00ff`), and prints their hashes. Without `TASTE.json` it fails INCONCLUSIVE.

## The taste call

The implementer attaches the three pictures to the PR, shows them to the owner and records the answer as
`tests/acceptance/2373/pixel/TASTE.json`: `{"issue": 2373, "criterion": "#2373.84e56e89", "verdict": "looks_right" |
"looks_wrong", "who": "...", "when": "<ISO 8601>", "screenshots": {"recorded-result.png": "<sha256>", "snapped-8x.png":
"<sha256>", "refused-with-grid.png": "<sha256>"}, "note": "..."}`. A call on other pictures leaves the run
INCONCLUSIVE; `looks_wrong` fails it.

## Run them

```
npm ci
npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2373/pixel --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`ac4` and `ac5` need only `packages/jobs/asset-tools/check/pixel.mjs`. The other files need
`packages/cli/dist/main.js` and start real hubs; without the CLI they read BLOCKED, never PASS.

## Readings where the issue leaves a choice (mine)

- "equally far in OKLab" (AC3): no two distinct sRGB8 palette colors are equally far from an sRGB8 pixel in real
  arithmetic, so a tie exists only in some float arithmetic. The test takes the repository's pinned OKLab
  (`meshgen/check/colour.mjs`'s `oklab`) and the squared distance summed (ΔL² + Δa²) + Δb², found by search; the tie
  holds summed in either order but not through `Math.hypot`. An implementation measuring another way may dispute it.
- `made_by.snap` is read from `frame.0`'s `made_by` in the job's reply, where the hub joins the tool's `record`.
- The support of a result holding the asked grid with 2 px soft edges reads 0.94 to 1, the issue's simulated range;
  `disagree` is above 0 because the soft edges disagree with their blocks.
- "is refused": the job's status `refused`, as a tool's `refused` answer ends it; the support is the first number
  after the word `support` in the reason.
- The block of the result is its size over the asked size, on both axes; a frame is compared at its alpha, and at its
  color where opaque.
- `pixel.upscaled` names k as `k = 4` or `4 × 4`; `pixel.mixed_size` names its run by a pixel `(x, y)` of frame 1.
- A "set" (AC4) is one asset, a strip of square frames, since the readings run over an asset's frames.
- The taste pictures go to `docs/evidence/2373/` as #195's did; the call is recorded in this folder's `TASTE.json`.
