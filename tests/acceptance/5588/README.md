# #5588 acceptance tests: the flat reduce holds a flipbook's colors as the grid snap does

Blind acceptance tests for windoliver/deepbuild#5588 ("The flat reduce (pixel.from: flat) holds a flipbook's colors as
the grid snap does"). Written at base `2f4303fcdd` from the issue, the design and the base commit alone; no
implementation of #5588 was seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job.

## What was read

- The issue's body (`gh issue view 5588`). `node scripts/design-section.mjs --issue 5588` finds no linked section, so
  `docs/canvas-primitives.md`'s Generation job and its "Generation job as built" notes were read by hand, above all
  "As built (#2423)" and "As built (#2425)".
- `AGENTS.md` (Proof) and `GLOSSARY.md`.
- For surfaces only, at the base: `packages/jobs/meshgen/tool/hosted.mjs` (`onGrid`, `madeBy`), `tool/pixel.mjs`
  (`reduced`, `snapper`), `tool/hold.mjs`, `packages/jobs/meshgen/index.ts` (the drawing kind's `pixel` schema, which
  already lists `hold`), `packages/jobs/meshgen/check/drawing.mjs` (`fringe`), `packages/jobs/asset-tools/check/pixel.mjs`
  (`gridHolds`), `packages/hub/src/plant.ts`.
- Precedents, imported read-only: `tests/acceptance/125/jobs/helpers.ts` (the world, `job`, `none`, `failsNaming`),
  `tests/acceptance/2373/pixel/helpers.ts` (`drawingWorld`), `tests/acceptance/2425/fixtures.ts` (its palette, its sheen
  color, `noised`, `heldIndices`, `framesOf`, `flipsOf`, `pixelsHash`) and `helpers.ts` (`deliversFrames`,
  `againstExpected`, `holdOf`), `tests/acceptance/2430/helpers.ts` (`frameNames`, `notDone`), and
  `tests/acceptance/2423/flat/`.

## The issue's choice

The issue leaves open whether the flat reduce holds or `pixel.hold` with `from: flat` refuses. Its title settles it for
the hold, so these tests are written for the hold; a job that refuses `hold` with `from: flat` fails them.

## Criterion to tests

The issue has no checkboxes. The ID is `#5588.` plus the first 8 hex of SHA-256 of the "Done when" paragraph's first
sentence as written in the issue's body, trimmed, whitespace collapsed:

```
**Done when:** a multi-frame flat drawing either holds, with `made_by.hold` showing fewer flips held than alone on a noisy recorded result, or refuses `hold` by name.
```

| ID | Test (`held-flat.test.ts`: title start) | Planted twin |
|---|---|---|
| `#5588.09daae8f` | `#5588.09daae8f the recorded 12-frame flat result, seeded noise of 3 codes on every channel, asked with from: flat and hold left out, reduces to the fixture's 12 expected held frames pixel for pixel, and made_by.hold records 264 changes held against 431 alone; …` | `reduce_each_frame_alone` (`DEEP_HUB_PLANT`): `#5588.09daae8f planted reduce_each_frame_alone reduces each frame on its own, differs from the expected held frames and fails, naming frame.1 and the cell (16, 6) where the sheen column first flips` |

`twins.json` maps the ID to its plant. The sentence's second clause, #2423's suite still passing, is proven by running
`tests/acceptance/2423` on the work; this suite adds no test for it.

## What the implementer supplies

- **The hold in the flat reduce**: with `pixel.from: flat` and more than one frame, frames in index order, each source
  pixel's palette index is held before its cell majority, by #2425's rule: a pixel keeps the index it had at the same
  place in the frame before while that color's ΔEOK from it is no more than `hold` above the nearest color's, and
  otherwise takes the nearest; one clear in the frame before stays clear while its alpha is at most 153, and one opaque
  stays opaque while its alpha is at least 102. `pixel.hold` is 0.02 when left out, and 0 turns it off. A frame whose
  delivered size differs from the frame before holds nothing. The majority, the coverage, the two lone passes and the
  outline then run as #2423 built them.
- **`made_by.hold: {flips_alone, flips_held}`** on such a drawing, read here from `frame.0`'s `made_by` in the job's
  reply, as #2425's suite reads it: over each pair of neighbouring stored frames, the stored pixels whose color or
  opacity differs; `flips_held` on the stored frames, `flips_alone` on the same frames each reduced on its own.
- **The plant `reduce_each_frame_alone`**, through `DEEP_HUB_PLANT` (the tool's `call.plant`), added to the `Plant`
  union and to `PLANTS` in `packages/hub/src/plant.ts`: with `from: flat`, the reduce holds nothing and reduces each
  frame on its own, whatever `hold` says, and does nothing else differently. At the base the hub refuses to start with it.

## The fixture (`fixtures.ts`)

`fixtures.ts` builds everything from #2425's fixture module, which imports only Node built-ins,
`packages/jobs/meshgen/check/colour.mjs` and `tool/png.mjs`.

- **Palette**: #2425's 8 colors; the figure uses `#1b1f2a` (outline), `#3d6fb5` (shirt), `#5a5ec4` (deep shirt) and
  `#4a4e5e` (legs).
- **The recorded result**: 12 frames of 256 × 256 px for an ask of `size: [32, 32]`, `pixel: {cell: 8, palette, from:
  flat}`, each cell 8 × 8 source pixels. A two-cell outline ring (cells x 6 to 25, y 4 to 23) around a body whose left
  half (x 8 to 15) is the shirt and right half (x 17 to 23) the deep shirt; between them a one-cell column (x 16, y 6 to
  21) of #2425's sheen `#1870ea`, ΔEOK 0.08 from both shirt colors and equally far to within 0.0001, so each of its source
  pixels alone takes either at random from frame to frame and the column's cells sit near a tie; left of the ring a
  one-cell column (x 5, y 6 to 21) of the outline color at alpha 127, so each source pixel alone is opaque 3 times in 7
  and its cells' opaque share sits near the 0.45 coverage; two legs of 2 × 6 cells below that swing 0, 1, 0, −1 cells.
  Noise: `mulberry32(5588)`, ⌊draw × 7⌋ − 3 on each of R, G, B and A, clamped, as #2425's `noised` adds it.
- **Expected frames**: `heldIndices` (#2425's rule above) on the source pixels, then each cell's majority as #2423 built
  it (its opaque share under 0.45 clear, else the color most of its opaque pixels hold, ties to the lower index). The
  frames each reduced on its own are the same majority over each frame's nearest colors alone. Neither set has a lone cell,
  so the lone passes change nothing. Every source pixel is at least 1.4e-5 from a tie between its two nearest colors and
  0.0144 from the hold's edge. Pinned by pixel hash: recorded `90255849…`, held `3cace548…`, alone `4294d9ff…`. Changes
  between neighbouring frames: 264 held (the legs, 24 each pair), 431 alone. The first difference of the alone frames
  from the held ones is frame.1, cell (16, 6). A probe at the base ran `pixel.grid`'s `gridHolds` and `drawing.fringe`'s
  `fringe` on both sets: both pass, so a job that stores either is done and its frames are what is read.

## What the test holds

- **The criterion** (real hub): the 12 frames delivered as `frame_0` … `frame_11` for `{frames: 12, size: [32, 32],
  pixel: {cell: 8, palette, from: flat}}`, `hold` left out. The run must be done; each stored `frame.<i>` must equal the
  expected held frame (alpha everywhere, RGB where opaque), and `made_by.hold` must be `{flips_alone: 431, flips_held:
  264}`. Each stored frame's SHA-256, the pixel hash of all of them and `made_by.hold` are printed with the machine's
  arch and platform.
- **The twin**: the same run under `reduce_each_frame_alone` must differ from the expected held frames first at frame.1,
  cell (16, 6).

## Run it

```
DEEP_LEASE_WAIT=60 sh scripts/lease npm ci
sh scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -p deep-hook -p deep-evidence --bin deep-hook --bin deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 600 -- npx vitest run --root tests/acceptance/5588 --testTimeout=600000 --hookTimeout=600000 --no-file-parallelism
```

The test needs `packages/cli/dist/main.js` and the debug `deep-hook` and `deep-evidence`.

## Readings where the issue leaves a choice (mine)

- The hold is the one the title names, not a refusal of `hold` with `from: flat`.
- "A noisy recorded result" is read as #2425's: frames recorded with seeded noise of 3 codes on every channel, whose
  near-tie pixels flip alone and hold within 0.02; here at 8 source pixels a cell so the reduce, not the color step
  alone, decides each stored cell.
- `hold` is left out of the ask, so its default, 0.02, is what the test reads.
- `made_by.hold` counts stored pixels, one a cell; a drawing with no `motion` has no wrap, so no last-to-first pair.
- The flips are pinned exactly, not only `flips_held < flips_alone`: the issue asks the hold "as the grid snap does",
  whose counts #2425 defines, and a count that isn't the stored frames' would still read fewer.
