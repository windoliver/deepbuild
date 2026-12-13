# #2426 acceptance tests: sprite.frames tells a jump from a swim

Blind acceptance tests for windoliver/deepbuild#2426 ("sprite.frames tells a jump from a swim: the ground row is read
on the frames a clip stands on, the body by its weight, and a limb's reach is no longer drift"). Written at base
`2a831022ca` from the issue, its design sections (`node scripts/design-section.mjs --issue 2426`: Scenes, physics and
the canvas core; Check input: pixel kinds; Asset job: pixel kinds, with their as-built notes), `AGENTS.md`, the
owner's surface brief and the base commit alone: `packages/jobs/asset-tools/check/pixel.mjs` (`framesHold`),
`packages/jobs/asset-tools/index.ts`, `tests/acceptance/195/sprites/`, `tests/acceptance/195/jobs/`,
`tests/acceptance/2373/budget/` and `tests/acceptance/2376/`. No implementation of #2426 was seen. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

IDs are `#2426.` plus the first 8 hex of the SHA-256 of each checkbox's text.

| AC | ID | Test (file: title) | Planted twin |
|---|---|---|---|
| AC1 | `#2426.a84376e7` | `ac1-run.test.ts`: `the eight-frame run whose frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px passes with ground [1, 2, 5, 6], and with no ground fails with sprite.drift naming frame 3` | `ground_reads_box`: `planted ground_reads_box reads the box on the standing frames and fails the marked run with sprite.drift` |
| AC2 | `#2426.6e8861d0` | `ac2-dropped-and-sunk.test.ts`: `#195's walk whose third frame drops 3 px still fails with sprite.drift naming frame 3, and the run with its third frame 3 px below the ground row fails with sprite.sunk naming frame 3` | none named by the issue; the test fails on the merge base at its assertion |
| AC3 | `#2426.c8e76cbe` | `ac3-attack.test.ts`: `the attack whose blade reaches 14 px past the body in frame 3 passes, and the same attack with frame 2 shifted 3 px sideways fails with sprite.sway naming frame 2` | `body_reads_mean_column`: `planted body_reads_mean_column is pulled by the blade and fails the attack with sprite.sway` |
| AC4 | `#2426.adae9d42` | `ac4-hover.test.ts`: `the hover clip marked ground none whose body bobs 3 px passes, and fails with sprite.sway naming frame 3 once frame 3 is shifted 3 px sideways` | none named by the issue; the test fails on the merge base at its assertion |
| AC5 | `#2426.102842b2` | `budget/ac5-budget.test.ts`: `budget tasks sprite-frames-sheet (sprite.frames on one sheet, under #195's 50 ms) and sprite-frames-readings (the ground row and body readings, under 2 ms a sheet over the merge base) name the criterion; one reading of each here with the load, and the verdict is the reference Mac's in the local preflight` | none: the verdict is the local preflight's |

Each title starts with `AC<n> #2426.<id>`. `twins.json` maps each criterion with a plant to it.

## The surface

`framesHold(sprite, palette, options)` exported by `packages/jobs/asset-tools/check/pixel.mjs`, called in-process.
`sprite` is PNG bytes of a strip of square frames, numbered from 1; `palette` is #195's walk palette as a list. The
tests pass `options` as `{}` or `{ground}`: `ground` is `'none'` or a list of frame numbers counted from 1, and absent
means `'all'`; `drift` (1) and `sway` (2) are left at their defaults. A failure is a line that starts with its code and
names its frame as `frame <k>`; a test matches the code and the frame, not the rest of the line.

## The plants

Each plant is `framesHold`'s own, chosen by `DEEP_2426_PLANT=<name>` in the environment of the process that loads
`pixel.mjs`. The tests run a planted check in a child process with that variable set and every other
`DEEP_<n>_PLANT` (and `GIT_*`) taken out.

| Plant | Read by | What it must do |
|---|---|---|
| `ground_reads_box` | `packages/jobs/asset-tools/check/pixel.mjs` | Where the check reads each standing frame's ground row (its lowest opaque row), it reads the frame's whole opaque bounding box (left, top, right, bottom) instead: over the clip's standing frames, a side that moves more than `drift` from one standing frame to the next fails with `sprite.drift`, naming the later frame. The `sprite.sunk` and `sprite.sway` readings, the palette reading and the loop readings are unchanged. |
| `body_reads_mean_column` | `packages/jobs/asset-tools/check/pixel.mjs` | The body is the mean column of each frame's opaque pixels (the sum of their x over their count, unrounded) in place of the median column; it moving more than `sway` from one frame to the next fails with `sprite.sway`, naming the later frame. Everything else is unchanged. |

## What each test holds

- **Fixtures** (`clips.ts`, drawn in code with #195's `blank`, `rect`, `strip` and `png`, in #195's walk palette):
  - The run: eight 48 px frames of a runner 31 rows tall, symmetric about its middle column, whose legs open (frames
    1, 5), pass (2, 4, 6, 8) and stretch (3, 7). Frames 1, 2, 5 and 6 stand on row 42; frames 3, 4, 7 and 8 are lifted
    4, 3, 6 and 3 px, so their lowest opaque rows are 38, 39, 36 and 39. The figure moves 0, 0, 1, 2, 1, 0, 1, 2 px
    right, so its median column is 23, 23, 24, 25, 24, 23, 24, 25. Its bounding box moves 3, 4, 3, 4, 4, 6 and 3 px
    from frame to frame (6 px at most), and 3 px between standing frames 1 and 2.
  - The sunk run: the run with frame 3 lowered to 3 px below the ground row (lowest opaque row 45).
  - The attack: four 48 px frames of a narrow fighter (117 opaque pixels, median and mean column 18, lowest row 42 in
    every frame); frame 3 adds a blade 4 rows thick from 1 px to 14 px past the body's right edge (56 pixels), which
    moves the median column to 19 and the mean column to 21.075, and the box's right edge by 14 px.
  - The shifted attack: the attack with frame 2 moved 3 px right (median column 21).
  - The hover clip: four 32 px frames of a winged body, symmetric about column 15, wings up and down in turn, the body
    0, 2, 3 and 1 px below its first place, so its lowest opaque row, wings included, reads 17, 20, 20 and 19 and its
    median column stays 15.
  - The shifted hover clip: the hover clip with frame 3 moved 3 px right (median column 18).
  - #195's `walkThirdFrameDropped3px`, imported from `tests/acceptance/195/sprites/walks.ts`, not redrawn.
- **AC1**: the run with `{ground: [1, 2, 5, 6]}` gives `[]`; with `{}` a line starts `sprite.drift` and names
  `frame 3`. Under `ground_reads_box` the run with `{ground: [1, 2, 5, 6]}` gives a line starting `sprite.drift`.
- **AC2**: the dropped walk with `{}` gives a line starting `sprite.drift` naming `frame 3`; the sunk run with
  `{ground: [1, 2, 5, 6]}` gives a line starting `sprite.sunk` naming `frame 3`.
- **AC3**: the attack with `{}` gives `[]`; the shifted attack with `{}` gives a line starting `sprite.sway` naming
  `frame 2`. Under `body_reads_mean_column` the attack gives a line starting `sprite.sway`.
- **AC4**: the hover clip with `{ground: 'none'}` gives `[]`; the shifted hover clip with `{ground: 'none'}` gives a
  line starting `sprite.sway` naming `frame 3`.
- **AC5**: the implementer supplies two budget tasks in `benchmarks/tasks/`, each naming `#2426.102842b2` in
  `criteria`:
  - `sprite-frames-sheet`: a command that times `sprite.frames` on one sheet and prints its reading on its last line;
    held to #195's 50 ms a sheet.
  - `sprite-frames-readings`: a command that times what the ground row and body readings add to `sprite.frames` on
    one sheet and prints its reading on its last line; compared with the merge base, held to 2 ms a sheet over it.

  The test finds both, runs each command once from the checkout, prints the readings with the load average, and fails
  INCONCLUSIVE: the verdict is the reference Mac's in the local preflight against the merge base, never this reading.

## Run them

```
DEEP_LEASE_WAIT=60 scripts/lease npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2426 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2426/tsconfig.json
```

No hub, no built CLI, no Rust, no GPU, no network. The checks are imported in-process, except under a plant, where
they run in a child process. `budget/` takes a timed reading, so its `lane.json` runs it alone; the rest of the folder
is untimed and runs in the shared lane, with no `lane.json`.

## Choices this suite made beyond the brief

- The fixtures use #195's walk palette and its drawing helpers, so #195's dropped walk and the new clips are read
  against one palette *(chosen)*.
- The run's frames are square, 48 × 48, where the issue's probe ran at 48 × 64: an asset is a strip of square frames
  *(chosen)*. Its standing frames share one ground row exactly, so it passes whichever pairs of standing frames the
  check compares (neighbours in the clip or neighbours among the standing frames) and whichever of them it takes as
  the clip's ground row *(chosen)*.
- Each body is symmetric about one column of odd width wherever it isn't reaching, so its median column is the same
  with ties to the lower or the upper column; only the attack's frame 3 relies on the median (19) against the mean
  (21.075) *(chosen)*.
- "Box moving up to 6 px" is read as the largest move of any side of the opaque bounding box between neighbouring
  frames *(chosen)*. "Bobs 3 px" is read as the body's rise and fall over the clip, 3 px from its highest to its
  lowest, with neighbouring frames 1 or 2 px apart *(chosen)*.
- Which frame is shifted 3 px is this suite's pick: frame 2 of the attack, frame 3 of the hover clip; a failure that
  also names the frame after it is allowed *(chosen)*.
- AC2's two parts are one test, so the test fails on the merge base at its assertion (the sunk run gives no
  `sprite.sunk`) although its first part, the dropped walk, already holds there *(chosen)*.
- AC2 and AC4 name no plant, since the issue names none for them and each test fails on the merge base at its
  assertion *(chosen)*.
- The budget task IDs `sprite-frames-sheet` and `sprite-frames-readings` are this suite's names *(chosen)*.
