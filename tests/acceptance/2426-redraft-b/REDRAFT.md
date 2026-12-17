# Blind redraft b of #2426 AC1

## What I read

- Issue #2426's body as filed.
- The design sections the issue links, as they read now: Scenes, physics and the canvas core; Check input: pixel kinds (with its As built notes for #195, #2373, #2426 and #2425); Asset job: pixel kinds.
- At the base commit `da9e63f5cd`, for surfaces only: `framesHold(sprite, palette, options)` in `packages/jobs/asset-tools/check/pixel.mjs`, `standingOf` in `packages/jobs/asset-tools/pixel/common.mjs` (what `ground` takes) and `decodePng` in `packages/jobs/asset-tools/pixel/png.mjs` (that it reads an RGBA PNG). For helper patterns, read only: `tests/acceptance/195/sprites/helpers.ts` and `walks.ts`.

## The criterion

`#2426.a84376e7` (AC1):

> A fixture run of eight frames, drawn for this test, whose frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px and whose box moves up to 6 px, passes with `ground: [1, 2, 5, 6]`. The same run with no `ground` fails with `sprite.drift`, naming frame 3. A planted check that reads the box fails the marked run and fails its fixture

## The run drawn

`run.ts` draws a runner facing right in eight 32 × 32 frames, one strip of 256 × 32 px. It has a 6 × 15 px head and torso, and legs and arms drawn as 2 px lines from hip and shoulder, with a 3 px foot. Each lifted pose is drawn whole and moved up by its lift. Poses: 1 contact, 2 passing, 3 push-off in the air, 4 reaching for the ground, 5 contact with the arms swapped, 6 passing, 7 the high stride in the air, 8 reaching. The palette is `#2b2d42` and `#edf2f4`, and the figure is drawn in `#2b2d42` alone. The ground row is row 31.

What a probe measured on the drawn strip (`<tmp>/redraft-2426-b/probe.mjs`), frame by frame:

| frame | lowest opaque row | off the ground | box (left, top, right, bottom) | body column |
|---|---|---|---|---|
| 1 | 31 | 0 | 9, 7, 23, 31 | 16 |
| 2 | 31 | 0 | 10, 7, 21, 31 | 16 |
| 3 | 27 | 4 | 10, 3, 23, 27 | 16 |
| 4 | 28 | 3 | 10, 4, 24, 28 | 16 |
| 5 | 31 | 0 | 9, 7, 23, 31 | 16 |
| 6 | 31 | 0 | 10, 7, 21, 31 | 16 |
| 7 | 25 | 6 | 9, 1, 25, 25 | 16 |
| 8 | 28 | 3 | 10, 4, 24, 28 | 16 |

The box moves 2, 4, 1, 3, 2, 6 and 3 px from each frame to the next, and 3 px across the wrap, so it moves up to 6 px. Frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px.

## How each reading of `sprite.frames` in the design applies

- Palette and cell: every opaque pixel is `#2b2d42`, alpha 255, and the strip is eight square 32 px frames.
- Ground row, `drift` = 1: with `ground: [1, 2, 5, 6]` the standing frames' ground rows are 31, 31, 31 and 31, so standing frame to standing frame (1→2, 2→5, 5→6) moves 0 px. With no `ground` every frame stands, and frame 2→3 moves from row 31 to row 27, 4 px, so the first failure in frame order is `sprite.drift` at frame 3. Frame 1→2 moves 0 px, so nothing fails before it.
- Sunk: the clip's ground row is 31. Frames 3, 4, 7 and 8 have lowest rows 27, 28, 25 and 28, all at or above it.
- Body, `sway` = 2: the median column, the ⌈n ÷ 2⌉-th opaque pixel counted column by column from the left, is column 16 on every frame, so it moves 0 px between neighbours and across the wrap. No sway failure can come before or with frame 3's drift.
- Blink, `blink_max` = 0.002 (#2425): the figure is drawn in one color, so no pixel's color in a middle frame can differ from the frames before and after. The probe counts 0 blinking pixels of 432 opaque in three frames running, and 0 of 576 with the wrap's triples. I drew it in one color for this reason: a two-color figure that lifts 4 px and then 3 px puts a color edge back where it was two frames before, and at 0.002 a handful of such pixels fails the run.
- Wrap and half cycle, with `loop`: the changes between neighbours are 58, 106, 70, 106, 58, 142 and 114 pixels, median 106. The wrap from frame 8 to 1 changes 104, inside 53 to 212. Frames 5 to 8 differ from frames 1 to 4 by 8, 0, 106 and 0 pixels against a floor of 26, so frame 7, which leaves the ground by 6 where frame 3 leaves it by 4, keeps the second half from repeating the first.

## How the test reads "passes"

"Passes" means `framesHold` returns no failures. The criterion names `ground: [1, 2, 5, 6]`, so the first test calls `framesHold(run, palette, { ground: [1, 2, 5, 6] })`. A run is a loop, so the same test also calls it with `loop: true` added, and both must return `[]`. The run is drawn to pass every reading the design gives `sprite.frames`. No reading's default makes this run fail by design, so the test asks nothing the design doesn't.

"Fails with `sprite.drift`, naming frame 3" means the first failure `framesHold(run, palette)` returns starts with `sprite.drift` and names frame 3, and names no frame from 4 to 8.

The planted twin runs `framesHold(run, palette, { ground: [1, 2, 5, 6] })` in a child Node process. That process has `DEEP_2426_PLANT=ground_reads_box` and no other `DEEP_<digits>_PLANT`. It must return a `sprite.drift` failure. Under that plant, the first test's `[]` fails, so the plant fails the fixture too. The box moves 2 px from standing frame 1 to standing frame 2, while their ground rows hold still. Any box reading over the standing frames therefore fails this run.

## Files

- `run.test.ts`: the two criterion tests and the planted twin.
- `run.ts`: draws the run and writes it as a PNG.
- `twins.json`: `#2426.a84376e7` → `ground_reads_box`.
- `tsconfig.json`.

## Base run

All 3 tests passed on the base `da9e63f5cd`, run once under the throttle: `Test Files 1 passed (1)`, `Tests 3 passed (3)`. `BASE-RUN.txt` holds the output and what `framesHold` returned for each call.
