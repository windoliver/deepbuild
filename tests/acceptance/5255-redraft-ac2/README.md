# Blind redraft of #5255 AC2: the 8-bit sky video draws as on the merge base

Written blind by the job that wrote `tests/acceptance/5255/`, from issue #5255, its design sections, AGENTS.md, the base
commit `b46c5d447e` and that suite's base run (`../5255/BASE-FAILURE.txt`, logs `base-*.log` of round mac5255a). No
implementation, implementation branch or run of one was read. The implementer doesn't edit these files (AGENTS.md,
Proof). `ac2-sdr-sky-base.test.ts` here replaces `../5255/ac2-sdr-sky-base.test.ts`.

The criterion, AC2 `#5255.506ce4d4`:

> The same scene with an 8-bit BT.709 sky video draws byte for byte as on the merge base.

## Why the redraft

The implementing session disputed the first draft: no head can pass it. At the merge base the first draft's scene, a
camera under the video sky and nothing else, exports as one flat frame (one luma window from 253 holds 98% of the
pixels: the base draws no video there), and the base's own film check fails it, `export.frames` / `film.blank`, so the
byte comparison never runs.

## What changed

- The scene (`glowRowScene`) is the first draft's sky scene with two rows of eight glowing boxes below the horizon:
  0.5 m boxes 0.6 m apart at z −5 m, x from −2.1 to 2.1 m, y −0.4 and −1.0 m, a black material with emission 1 and
  `emission_strength` 0.1 to 1.6, about 24% of the 512 × 256 frame at sixteen levels, so a frame is neither black nor
  flat whatever the sky draws. The sky, its video and the export call are the first draft's. (The camera's `fov` is
  across the frame's wider side, so at 5 m the frame spans ±2.89 m by ±1.44 m; this redraft's first commit, 7504168a82,
  put its boxes at y −2 m, outside the frame, and the merge base's export read black, `film.blank`, in round mac5255b.)
- The merge base's export runs first, so a refusal there is named as the base's.
- The control's sky strips are in the frame's upper half (rows 32 to 95), above the boxes. It is printed, not judged:
  if the merge base draws no video, its strips read equal on both sides, and the criterion still asks for the same
  bytes.

Unchanged: the 8-bit BT.709 video (`../5255/helpers.ts`, `sdrHalvesVideo`), the comparison (equal `receipt.frame_hashes`
and equal ffmpeg `framemd5` of all six frames) and `DEEP_BASE_BIN_DIR`. At the merge base, with both folders the same
build, the test passes by construction; it guards against a change to the 8-bit sky.

## How to run

On the Mac, from the checkout's root, alone, under the throttle:

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/5255-redraft-ac2/tsconfig.json
DEEP_BIN_DIR=<this tree's target/debug> DEEP_BASE_BIN_DIR=<the merge base's target/debug> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5255-redraft-ac2 --no-file-parallelism --testTimeout=3600000 ac2-sdr-sky-base.test.ts
```
