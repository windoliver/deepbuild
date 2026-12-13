# #2425 acceptance tests: a flipbook's colors hold still, and sprite.frames counts the pixels that blink

Blind acceptance tests for windoliver/deepbuild#2425, criteria AC1 to AC7. Written at base `2a831022ca` from the
issue, the design and the base commit alone; no implementation of #2425 was seen. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- The issue's body (`gh issue view 2425`) and `node scripts/design-section.mjs --issue 2425 --all`: Scenes, physics and
  the canvas core; Generation job (with its as-built notes for #125, #2373, #2427, #2429 and #2430); Check input: pixel
  kinds; Asset job: pixel kinds.
- `AGENTS.md` (Proof) and `GLOSSARY.md`.
- For surfaces only, at the base: `packages/jobs/meshgen/tool/hosted.mjs`, `tool/pixel.mjs` (#2373's snap: nearest in
  OKLab, ties to the lower index, alpha under 128 clear, block [1, 1] for a frame at the asked size), `tool/flipbook.mjs`
  (`placementOf`, `readBack`'s per-cell vote over inner pixels), `tool/png.mjs` (`pinnedRgba`, the encoder that writes
  the same bytes everywhere), `check/colour.mjs` (the pinned `oklab`, `mulberry32`), `packages/jobs/meshgen/index.ts`
  (the drawing kind's `pixel` object, `additionalProperties: false`), `packages/jobs/asset-tools/check/pixel.mjs`
  (`framesHold`) and `index.ts`, `crates/deep-canvas-marks/src/atlas.rs` (an animated row shows frame
  ⌊t × frame_rate⌋ mod frames, resolved before the frame is built).
- Precedents, imported read-only: `tests/acceptance/125/jobs/helpers.ts` (worlds, the loopback provider, `job`),
  `tests/acceptance/2373/pixel/helpers.ts` (`drawingWorld`) and `../2373/budget/`, `tests/acceptance/2430/helpers.ts`
  (`encodeClip` through `deep-show encode-tool`, `deliversClips`, `motionArgs`), `tests/acceptance/516/helpers.ts`
  (`raster` through `deep-canvas-render raster`), `tests/acceptance/195/sprites/`, `tests/acceptance/161/helpers.ts`
  (`encodeApng`).

## Criteria to tests

IDs are `#2425.` plus the first 8 hex of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#2425.ea6e4b2e` | `ac1-held.test.ts`: `AC1 … the recorded 24-frame walk, seeded noise of 3 codes on every channel, snaps to the fixture's 24 expected frames pixel for pixel, and made_by.hold records 740 changes held against 1,034 alone; each stored frame's hash is printed for the second machine` | `snap_each_frame_alone` (`DEEP_HUB_PLANT`): `AC1 … differs from the expected frames and fails, naming frame.1 and the pixel (14, 13) where the sheen first flips` |
| AC2 | `#2425.8a5e2941` | `ac2-late.test.ts`: `AC2 … with hold 0.02, the buckle whose source moves from #a03c48 to #b8402e between frame.6 and frame.7 … is #a03c48 up to frame.6 and #b8402e from frame.7 on` | `hold_while_second_nearest` (`DEEP_HUB_PLANT`): `AC2 … keeps #a03c48 at frame.7, where it is still the second nearest, changes a frame late and fails naming frame.7` |
| AC3 | `#2425.afaa53e9` | `ac3-wrap.test.ts`: `AC3 … the looping 12-frame clip … changes from frame.11 to frame.0 within the range of the other pairs, and made_by.hold counts the wrap among fewer changes held than alone` | `hold_starts_cold` (`DEEP_HUB_PLANT`): `AC3 … shows more changes at the wrap than at any other pair and fails naming the wrap` |
| AC4 | `#2425.1c5d3e58` | `ac4-blink.test.ts`: `AC4 … the fixture walk snapped frame by frame, 2.03% of its pixels blinking, fails sprite.frames with sprite.blink naming frame 14 and its count 10; the same walk held passes; the torch passes with blink_max 0.2 and fails with sprite.blink at the default` | `frames_box_baseline_only` (`DEEP_2425_PLANT`): `AC4 … passes the blinking walk and fails its fixture` |
| AC5 | `#2425.a9ab5021` | `ac5-drawn.test.ts`: `AC5 … the walk's 24 stored frames, played by a marks@1 atlas set at 12 frames a second, draw at 50 sampled times over three loops equal to the stored frame each time shows by hash, each time drawn alone and all drawn in order in one run` | none: it may pass on the base (BASE-FAILURE.txt) |
| AC6 | `#2425.8f451d71` | `ac6-budget.test.ts`: `AC6 … budget tasks pixel-hold-24 … and sprite-blink-reading … name the criterion; one reading of each here with the load, and the verdict is the reference Mac's in the local preflight` | none: the verdict is the local preflight's |
| AC7 | `#2425.2895c1da` | `ac7-taste.test.ts`: `AC7 … the check run records the fixture walk snapped frame by frame (hold 0) beside the same walk held, at 8 times its size, … with none the run is INCONCLUSIVE, never PASS` | none: a taste call |

`twins.json` maps each ID to its plant.

## What the implementer supplies

- **`pixel.hold`** in the drawing kind's `pixel` object: a number ≥ 0, ΔEOK (the Euclidean distance between `oklab()`
  values of `packages/jobs/meshgen/check/colour.mjs`), 0.02 when left out; 0 turns the hold off. AC2, AC3's plants
  and AC7 name it; at the base the kind's `pixel` schema refuses it.
- **The hold**, on each source pixel's mapping to the palette before any block vote, frames in index order: a source
  pixel keeps the palette index it had at the same position in the frame before while that color's ΔEOK from it is
  no more than `hold` above the nearest color's, and otherwise takes the nearest (ties to the lower index). Alpha under
  128 is clear; a pixel clear in the frame before stays clear while its alpha is at most 153, and one opaque stays
  opaque while its alpha is at least 102. A frame whose delivered size differs from the frame before, and a single
  frame, hold nothing. On the clip path (#2430, a drawing with `motion`) it acts on each canvas pixel inside a still
  cell's voting area before the cell's vote; with `motion.loop: true` the job runs the frames once to warm up and keeps
  the second run, so frame 0 is held from the last frame.
- **`made_by.hold: {flips_alone, flips_held}`** on a drawing with `pixel` storing more than one frame, read here from
  `frame.0`'s `made_by` in the job's reply (where the hub joins the tool's `record`): over each pair of neighbouring
  stored frames, and on a looping flipbook the last and the first, the stored pixels whose color or opacity differs;
  `flips_held` on the stored frames, `flips_alone` on the same frames each snapped on its own.
- **`sprite.blink`** in `framesHold(sprite, palette, {drift, loop, palettes, blink_max})`, `blink_max` 0.002 when left
  out: over each three frames running, a pixel blinks in the middle one when it is opaque in all three and its RGBA
  there differs from the frames before and after, which are equal; with `loop` and three frames or more, the triples
  around the wrap count too. The share is all blinking pixels over all pixels opaque in three frames running, pooled.
  Past `blink_max` a failure starting `sprite.blink:` names the worst middle frame as `frame <k>` (1-based, the first
  on a tie) and its count of blinking pixels (and the share). It runs once the drift readings pass, beside the loop
  readings.
- **Plants**, each doing exactly what its name says and nothing else differently. The three `DEEP_HUB_PLANT` names join the hub's planted programs (`packages/hub/src/plant.ts`, beside #2373's `snap_block_top_left`), which refuse any other name:
  - `snap_each_frame_alone`, through `DEEP_HUB_PLANT` (the tool's `call.plant`): the snap holds nothing and snaps each
    frame on its own, whatever `hold` says.
  - `hold_while_second_nearest`, through `DEEP_HUB_PLANT`: a source pixel keeps its color from the frame before while
    that color is the second nearest palette color, however far.
  - `hold_starts_cold`, through `DEEP_HUB_PLANT`: a looping flipbook's frame 0 is snapped on its own, with no warm-up
    run.
  - `frames_box_baseline_only`, through `DEEP_2425_PLANT`, read by `framesHold` from `process.env` at the call:
    `sprite.frames` reads the box, the baseline and the loop as at the base, and never `sprite.blink`.
- **Two budget tasks** in `benchmarks/tasks/`, each naming `#2425.8f451d71` in `criteria` and printing its reading on
  its last line: `pixel-hold-24` times the drawing tool's snap of a 24-frame result with the hold, compared with the
  merge base's snap and held to 20% over it; `sprite-blink-reading` times `sprite.frames` on one sheet, compared with
  the merge base and held to 5 ms a sheet over it.
- **`TASTE.json`** in this folder once the call is made (The taste call, below).

## The fixtures (`fixtures.ts`)

`fixtures.ts` imports nothing but Node built-ins, `check/colour.mjs` and `tool/png.mjs`, so it runs outside Vitest:
`node tests/acceptance/2425/fixtures.ts <folder>` writes the recorded walk's `frame_0.png` … `frame_23.png` and prints
each one's SHA-256, the same bytes on every machine.

- **Palette** (8): `#1b1f2a` outline, `#e2bc96` skin, `#3d6fb5` shirt, `#5a5ec4` deep shirt (ΔEOK 0.061 from the shirt),
  `#4a4e5e` legs, `#a03c48`, `#b8402e`, `#d06a2c` (the buckle's).
- **The walk** (AC1, AC2, AC4, AC5, AC7): 24 frames of 32 × 32 delivered at the asked size (block [1, 1]), cell 8. A
  head and a shirt ringed by the outline, two legs that swing 0, 1, 2, 1, 0, −1, −2, −1 px over clear ground. A 5 × 5
  sheen at (13, 13) whose source is `#1870ea`, ΔEOK 0.08 from both shirt colors and equally far to within 0.0001: snapped
  alone each pixel takes either at random from frame to frame; with the noise, the two distances never differ by more
  than 0.006, inside the hold. A 2 × 2 buckle at (15, 19) whose source is `#a03c48` in frames 0 to 6, `#b8402e` in frame
  7 (where `#a03c48` is its second nearest, 0.061 farther, past the hold) and `#c44a1d` from frame 8 (nearest `#b8402e`,
  its second nearest now `#d06a2c`). Noise: `mulberry32(2426)`, one draw a channel in frame, pixel and channel order,
  ⌊draw × 7⌋ − 3 added to each of R, G, B and A and clamped. PNGs by `pinnedRgba`.
- **Expected frames** (AC1): `heldIndices` applies the hold as stated above to the recorded frames. Every source pixel
  is at least 1e-5 from a tie between its two nearest colors and at least 0.014 from the hold's edge, so any arithmetic
  close to the pinned OKLab gives the same frames. Pinned by pixel hash: recorded `f5798519…`, held `05f73115…`, alone
  `d3c933a0…`. Changes between neighbouring frames: 740 held (the legs, and the buckle once), 1,034 alone. The first
  difference of the alone frames from the held ones is frame.1, (14, 13).
- **Blinks** (AC4): the walk snapped frame by frame blinks 135 of the 6,652 pixels opaque in three frames running
  (2.03%), most in frame 14 (10, no tie); the held walk none. The torch, 5 frames of 16 px read as a loop, a handle and
  a 4 × 6 flame of three colors drawn by `mulberry32(24250)`, blinks 32 of 190 (16.8%) and passes the base's loop
  readings.
- **The looping clip** (AC3): a 48 × 64 still drawn at 8 times at [168, 40] (#2430's placement) on `#ff00ff`, 12 frames
  at 24 fps, `motion: {loop: true}`. Its shirt (24 × 22 cells) has a one-cell hem of the plain shirt color, so no
  flashing cell is within 2 px of clear but at the four corners (`drawing.fringe` reads those as edges), and inside it 12
  bands of two columns, the outer two one column: in frame f band f's source is `#6554cb` (nearest the deep shirt, 0.061
  nearer than the shirt) and every other band `#7690e1` (nearest the shirt by 0.011, inside the hold of the deep shirt); a
  skin glint sits on leg column 14 … 21, 26 … 29 in frame f. Held with the warm-up, every band stays the deep shirt and
  every pair and the wrap change the glint's 32 cells. Started cold, frame 0's bands take the shirt, each band turns deep
  in its own frame and stays, so the pairs change 72 cells (52 the last) and the wrap 452. Snapped alone, the pairs change
  92 to 112 and the wrap 72. A probe of this checkout's encode tool and decode worker on the clip read the decoded bands'
  difference of distances in [−0.0181, −0.0014] for the sheen and 0.0375 or more for the flash, those counts from a vote
  over the decoded pixels, and `drawing.fringe` passing all three, 0.5% of edge pixels at most.

## What each test holds

- **AC1** (real hub): the walk delivered as `frame_0` … `frame_23` for `{frames: 24, size: [32, 32], pixel: {cell: 8,
  palette: [8 colors]}}`, `hold` left out. Each stored `frame.<i>` must equal the expected frame (alpha everywhere, RGB
  where opaque); `made_by.hold` must be `{flips_alone: 1034, flips_held: 740}`. Each stored frame's SHA-256 and
  `made_by.hold` are printed. Under `snap_each_frame_alone` the first difference must be frame.1 at (14, 13).
- **AC2** (real hub): the walk with `hold: 0.02`; the four buckle pixels must be `#a03c48` in frame.0 to frame.6 and
  `#b8402e` in frame.7 to frame.23. Under `hold_while_second_nearest` a buckle pixel of frame.7 is `#a03c48`.
- **AC3** (real hub, `deep-show` encode and decode): the clip with `pixel: {cell: 8, palette}`; 12 stored frames; the
  wrap's changes must lie from the least to the most of the 11 other pairs, and `made_by.hold.flips_held` must equal the
  stored frames' changes with the wrap and be under `flips_alone` (so a job that never holds, and has no wrap to hold,
  doesn't pass). Under `hold_starts_cold` the wrap changes more than any other pair, and the test names it.
- **AC4** (functions): `framesHold` from `packages/jobs/asset-tools/check/pixel.mjs`. The walk snapped alone, as a strip,
  `{drift: 1}`: a failure starting `sprite.blink` naming `frame 14` and `10`. The held walk: no failure. The torch
  `{drift: 1, loop: true, blink_max: 0.2}`: none; at the default, `sprite.blink`.
- **AC5** (real hub, `deep-canvas-render raster`): AC1's stored frames packed in an atlas row, one `marks@1` image row
  with `frames: 24`, `frame_rate: "12"`, at the centre of a 40 × 40 figure, drawn with `look: "clean"` at 50 times
  (slots (31k + 7) mod 72, 50 distinct, each at its middle, t in flicks) once each in its own run and once all in order in one run.
  Each drawn 32 × 32 square must hash equal to the frame ⌊t × 12⌋ mod 24 over the ground read at the corner.
- **AC6**: as `../2373/budget/`.
- **AC7** (real hub): the walk with `hold: 0` and with `hold: 0.02` in one world; the recording
  `target/evidence/2425/walk-alone-and-held-8x.apng` shows the frame-by-frame walk left and the held walk right, each
  at 8 times, 16 px apart, on `#f2f2ee`, 24 frames at 12 fps. Without `TASTE.json` it fails INCONCLUSIVE.

## The taste call

Attach the recording to the PR (`node scripts/evidence-media.mjs push 2425 target/evidence/2425/walk-alone-and-held-8x.apng`),
show it to the owner and record the answer as `tests/acceptance/2425/TASTE.json`: `{"issue": 2425, "criterion":
"#2425.2895c1da", "verdict": "looks_right" | "looks_wrong", "who": "...", "when": "<ISO 8601>", "recordings":
{"walk-alone-and-held-8x.apng": "<sha256 the run printed>"}, "note": "..."}`. A call on another file leaves the run
INCONCLUSIVE; `looks_wrong` fails it.

## Run them

```
DEEP_LEASE_WAIT=60 sh scripts/lease npm ci
sh scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-evidence -p deep-show -p deep-marks-render --bin deep-hook --bin deep-evidence --bin deep-show --bin deep-canvas-render
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2425 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`ac4` needs only `packages/jobs/asset-tools/check/pixel.mjs`. The hub files need `packages/cli/dist/main.js` and the
debug `deep-hook` and `deep-evidence`; `ac3` the debug `deep-show`; `ac5` the debug `deep-canvas-render`.

### AC1's second machine

On Linux x86_64 (the headless image under `linux/amd64`), build as above and run
`npx vitest run --root tests/acceptance/2425 ac1-held -t "snaps to the fixture's 24 expected frames"`. It prints each
stored `frame.<i>`'s SHA-256 and `made_by.hold`; they must equal the Mac's. `node tests/acceptance/2425/fixtures.ts
<folder>` shows the recorded frames are the same bytes on both.

## Readings where the issue leaves a choice (mine)

- "frames 6 and 7" are the job's `frame.6` and `frame.7`, the outputs' own 0-based names; `sprite.frames` names frames
  from 1, as at the base.
- "within the range of the other pairs": from the least to the most of the 11 neighbouring pairs' changes, counted on
  the stored frames as `made_by.hold` counts them. AC3 also reads `made_by.hold` so that a job with no hold, whose wrap
  is like any pair because nothing holds, fails it.
- AC2 names `hold: 0.02`; AC1 and AC5 leave it out, so its default is what they read.
- The walk is read by `sprite.frames` without `loop` (a 24-frame walk with no wrap reading); the torch with `loop`.
- AC5: the canvas draws one device pixel a document unit at `look: "clean"`, as the base's `raster` does.
