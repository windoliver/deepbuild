# Blind redraft a of #2426 AC1

Written blind at base `da9e63f5cd` from issue #2426's body and the design sections it links (Scenes, physics and the canvas core; Check input: pixel kinds; Asset job: pixel kinds), as the design reads now. The base was read for surfaces only: `framesHold(sprite, palette, options)` in `packages/jobs/asset-tools/check/pixel.mjs` and the plant names it reads from `DEEP_2426_PLANT`. The earlier draft in `tests/acceptance/2426/` was not read.

## The criterion

`#2426.a84376e7`, AC1:

> A fixture run of eight frames, drawn for this test, whose frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px and whose box moves up to 6 px, passes with `ground: [1, 2, 5, 6]`. The same run with no `ground` fails with `sprite.drift`, naming frame 3. A planted check that reads the box fails the marked run and fails its fixture

## The run

`run.ts` draws it: a running figure seen from the side, eight square 40 px frames in one 320 × 40 strip, all in one palette color (`#29366f`, one of four in `RUN_PALETTE`), alpha 0 or 255. A head and torso stay put; two legs 2 px thick and two arms 1 px thick change pose.

| Frame | Pose | Lift (px) | Lowest opaque row | Box (left, top, right, bottom) | Body (median column) |
|---|---|---|---|---|---|
| 1 | contact, long stride | 0 | 37 | 13, 10, 28, 37 | 21 |
| 2 | down, foot under the body | 0 | 37 | 14, 10, 23, 37 | 21 |
| 3 | push-off | 4 | 33 | 15, 6, 25, 33 | 20 |
| 4 | float | 3 | 34 | 14, 7, 27, 34 | 20 |
| 5 | contact, arms swapped | 0 | 37 | 13, 10, 28, 37 | 21 |
| 6 | down, arms swapped | 0 | 37 | 14, 10, 23, 37 | 21 |
| 7 | push-off, arms swapped | 6 | 31 | 15, 4, 25, 31 | 20 |
| 8 | float, arms swapped | 3 | 34 | 14, 7, 27, 34 | 20 |

The box moves 5, 4, 2, 3, 5, 6 and 3 px from each frame to the next, and 3 px across the wrap from frame 8 to frame 1: up to 6 px. It moves 5 px between standing frames 1 and 2 and between 5 and 6, since a contact stride is wider than the down pose. The first test measures the lifts and the largest box move from the drawn pixels before it calls the check.

## Each reading of `sprite.frames` on the marked run

- Palette and cell: every opaque pixel is a palette color at alpha 255, and the frames share the 40 px cell.
- Ground (`drift` = 1): the standing frames 1, 2, 5 and 6 all have their lowest opaque row at 37, so the ground row moves 0 px.
- Sunk: the clip's ground row is 37. Frames 3, 4, 7 and 8 have theirs at 33, 34, 31 and 34, all above it.
- Sway (`sway` = 2): the body sits at column 21 or 20, so it moves 0 or 1 px from frame to frame, and 1 px across the wrap.
- Blink (`blink_max` = 0.002, #2425): the run is one color, so no pixel can change color while it stays opaque. A probe counted 0 blinking pixels among 376 opaque in three frames running, and 0 among 497 with the wrap's triples. By my reading, not measured, a figure of two or more colors stacked one above the other blinks under these lifts: at lifts 0, 4 and 3, frames 2 and 4 show one color at a pixel near where two colors meet while frame 3, 1 px higher than frame 4, shows the other. The design itself puts a moving walk's blink share at 6% to 20%, so the default 0.002 would fail such a run by design. I drew the run in one color so that the criterion's "passes" holds with every default and the test names no option the criterion doesn't.
- Wrap and half cycle (#195, read with `loop`, which the criterion doesn't name): the changes between neighbours are 61, 81, 56, 104, 61, 101 and 70 pixels, median 70; the wrap changes 104, inside 35 to 140. Frames 5, 6 and 8 repeat frames 1, 2 and 4 exactly, as a one-color figure's two strides look alike, but frame 7 differs from frame 3 by 62 pixels against a floor of 17, so it isn't a half cycle. The run passes these readings whether or not they run.

## How the tests read the criterion

- Passes: `framesHold(run, RUN_PALETTE, { ground: [1, 2, 5, 6] })` returns no failure. `ground` is the only option set, as the criterion names it.
- No `ground`: `framesHold(run, RUN_PALETTE)` returns a first failure that starts with `sprite.drift` and names `frame 3`. The ground reading stops at its first failure in frame order, and frame 3 is where the ground row first moves, by 4 px.
- The planted check: a child process with `DEEP_2426_PLANT=ground_reads_box` and no other `DEEP_<digits>_PLANT` runs `framesHold` on the marked run, and its failures include one that starts with `sprite.drift`. `framesHold` reads the plant at the call, so set in the test process it would fail the first test, the fixture it fails: a probe under the plant got that failure from the marked run in-process, but the suite was not run under it. `twins.json` names it for `#2426.a84376e7`; it is an environment plant, so there is no `twins/ground_reads_box/` folder.

## Files

- `ac1-run.test.ts`: the passing run, the run with no `ground`, and the planted twin.
- `run.ts`: draws the run, writes it as a PNG, and measures each frame's lowest row and box.
- `twins.json`, `tsconfig.json`.

## The base run

See `BASE-RUN.txt`.
