# #37 AC16, blind redraft for #4373: the video's 720p and 15 fps read from a run of any length

Written on December 2, 2026 (the runs below crossed midnight into December 3), at the base commit `b5dae8039`
(origin/main's merge base, the merge of #4497), by a blind drafting job that never saw an implementation of #4373 or
any checkout, branch or worktree but this detached one. It is for this criterion (ID `#37.2f7f3193`, the first 8 hex
of the SHA-256 of its text, checked with `shasum -a 256`):

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a journey run's evidence stays
> under 20 MB (video at 720p and 15 fps); the runner adds under 10% to Playwright's own time

It doesn't edit or replace any file. It sits beside `redraft-ac16/`, the redraft it is for.

## What it read

- `AGENTS.md`.
- Issue #37 (`gh issue view 37`, read-only): AC16, the Scope's video bullets, Added Oct 9's fixed defaults (1280×720).
- Issue #4373 (`gh issue view 4373`, read-only): the Scope (`Page.startScreencast` feeding `deep-codecs`, no WebM
  transcode), AC2 ("every existing `checks-journey` acceptance test (`#37`, …) passes identically against the Rust CDP
  runner").
- `node scripts/design-section.mjs --issue 37`, which is past 25,000 tokens and prints outlines only. In its place I
  grepped `docs/technical-design.md` for the evidence row (`step_times`), Evidence (the `ab/cdef…` layout, intake
  checks) and the evidence player's "opens a journey's video at the step a check looked at".
- `tests/acceptance/37/`: `README.md` (the surface, Readings, Approved changes after the draft), `helpers.ts`,
  `tsconfig.json`, `redraft-ac16/budgets.test.ts` and `REDRAFT.md`, `redraft-ac7/REDRAFT.md` and `receipt.test.ts`,
  `fixtures/app/server.mjs`, `.deepbuild/done.yaml` and `.deepbuild/journeys/` (`checkout.yaml`, `motion.yaml`).
- To see what a 15 fps recording looks like at the base: `packages/checks-journey/runtime/driver.mjs` (it records
  with `page.screencast.start({ size: 1280×720, fps: 15 })`, and `own()` books Playwright's time),
  `packages/checks-journey/src/index.ts` (`timing`, `playwrightTime`), Playwright 1.64.1's `FfmpegVideoRecorder`, and
  `benchmarks/budgets.json`'s `journey-run` task and `benchmarks/journeys.mjs`.
- `tests/acceptance/3424/lane.json`, `1812-redraft-1814/lane.json` and `scripts/lanes-lists.mjs` (`laneLists`) for the
  lane file.

## The dispute

`redraft-ac16`'s `measuredRun` asserts `track.framesMs.length > 15` ("the video has more than a second of frames")
before it reads the frame rate. That holds only while the `checkout` journey takes more than a second from the video's
start to its end. #4373 replaces Playwright with a Rust CDP engine, and its AC2 needs every #37 test to pass unchanged.
A faster runner takes about half a second end to end for `checkout`. A video that honestly covers that run at 15 fps
then holds about 8 frames, and the precondition fails before any budget is measured. The criterion says "video at
720p and 15 fps" and names no minimum length, so the one-second floor isn't the criterion's.

## Reading, and why

- **What "video at 720p and 15 fps" asks.** It is the condition the 20 MB holds under: the run's own video, at the
  fixed 1280×720 frame, with frames 1000/15 ms apart over the whole run. A runner can't meet 20 MB with a smaller,
  sparser or shorter video. That is a property of the frames the run produced, not of how long the run took.
- **Why I don't hold the page (redraft-ac7's way).** A hold step would change the journey whose evidence and runner
  share are measured. Two seconds of a still page add frames to the evidence, and they add Playwright time to the
  10% split's denominator, which makes the runner's share smaller. So the budget would be read on a journey padded in
  the runner's favour. AC7 needed holds because its criterion is about distances in time between steps. AC16 is a
  budget on "a journey run", and the run should stay the plain `checkout` journey the earlier drafts measured.
- **Why fewer frames are enough.** The frame rate is a gap between frames. Three frames give two gaps, and the median
  of the gaps reads 15 fps as well from 8 frames as from 30. What the one-second floor really guarded is that the
  video isn't cut short or sparse. This redraft checks that directly against the run's own step times, which hold
  however fast the run is:
  - at least 3 frames, two gaps to read a rate from;
  - the first frame comes no later than one frame after the end of the run's first step;
  - the last frame comes no earlier than two frames before the end of the run's last step (the video covers the run);
  - the median gap reads 15 fps within 0.5 fps (unchanged from `redraft-ac16`);
  - the frame count matches 15 fps over the video's whole span, within one frame. A video whose median gap is 66.7 ms
    but which drops frames while the page is still isn't at 15 fps, so it fails here.
  - 1280×720 (unchanged).
- **Everything else is `redraft-ac16`'s, unchanged:** the evidence is every file in a fresh store, by hash, summed
  under 20,000,000 bytes on every run, the warm-up included; every hash the run names is in the store, at the size the
  store records; 0 < `playwrightTime(run)` ≤ `run.timing.total` ≤ the call's wall clock; the runner adds
  `(total − playwright) / playwright` under 10%, judged by the timing rule on five runs after a warm-up (PASS, FAIL
  past the margin, otherwise INCONCLUSIVE, never a skip); the reference-Mac gate fails BLOCKED first; and the perf
  lane has a #37 task, valid against the merge base, whose command runs and exits 0. The WebM and MP4 readers are
  copied from `redraft-ac16` as they are.
- **What the new engine must do for this to pass.** It must write a constant 15 fps stream from the run's start to
  its end, as Playwright's recorder does (it repeats the last frame on a still page). `Page.startScreencast` sends a
  frame only when the page paints, so an engine that writes those frames as they come fails the frame-count check, by
  design: that video isn't "at 15 fps". `redraft-ac7` makes the same assumption ("Constant frame rate").

## The wrong programs

The third test runs the video check, the same function the measuring test calls, on a half-second run's frames. The
right one passes first: 9 frames, 66.7 ms apart, over three steps ending at 470 ms. Then each wrong one must fail with
its own message:

| Wrong video | Fails on |
|---|---|
| 25 fps (Playwright's default) | the median gap reads 25 fps |
| scaled to 800×450 (Playwright's default for this viewport) | not 720p |
| stopped after its first three frames | doesn't reach the end of the last step |
| starting at 200 ms, after the first step | doesn't start by the end of the first step |
| frames only where the page changed (16 ms apart in bursts) | the median gap reads about 60 fps |
| on the 15 fps grid with its still frames dropped | too few frames for 15 fps over its span |
| two frames | fewer than 3 frames |

These are synthetic frame lists. To check the check against real files, I ran a temporary file (deleted after) that
recorded with the base's Playwright 1.64.1 screencast for about half a second, read each WebM with this file's reader,
and called the same function on it:

```
15fps 720p: 15 frames [0,67,133,200,267,333,400,467,533,600,667,733,800,867,933] step [{"startMs":12,"endMs":464}]
15fps 720p: passes
25fps: real 25 fps: the video runs at 15 fps (25 frames over 960 ms, median frame gap 40.0 ms, 25.00 fps by the median gap, 25.00 fps over the span): expected 10 to be less than or equal to 0.5
800x450: real 800x450: the video is 720p, the fixed viewport: expected { width: 800, height: 450 } to deeply equal { width: 1280, height: 720 }
```

A real 15 fps, 720p video of a half-second run passes. A real one at 25 fps or 800×450 fails. `redraft-ac16`'s
`> 15` frames floor fails that same real 15-frame video too.

## Results at the base

On this machine (Mac17,10 / Apple M5 Max / 64 GiB, so not a reference Mac). `scripts/lease` found no hub and ran each
command under the throttle's grant with no lease.

1. As written, once:
   `scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/37 redraft-ac16-4373/budgets.test.ts`

   ```
   × AC16 on the reference Mac, every checkout journey run's evidence is under 20 MB with its video at 720p and 15 fps from the run's first step to its last, and the runner adds under 10% to Playwright's own time (five runs after a warm-up, by the timing rule) 46ms
   Error: BLOCKED: #37 AC16's budgets count only on a reference Mac in a fit state, in the local preflight; this machine can't give them: not a reference Mac: Mac17,10 / Apple M5 Max / 64 GiB
    Test Files  1 failed (1)
         Tests  1 failed | 2 passed (3)
      Duration  39.12s (tests 99%)
   ```

   The perf-lane test and the wrong-program test pass. The measuring test is BLOCKED before it runs anything.

2. A temporary copy, `zz-check.test.ts`, deleted after. Its only change is that the gate's
   `const problem = environmentProblem();` became `const problem: string | null = null;` (checked with `diff`). Run once
   with `--silent=false` at load averages around 50 to 67 on this shared machine (`uptime` after: 56.88 67.40 51.39):

   ```
   warm-up: evidence 103977 bytes in 7 files; video 1280×720, 25 frames at 14.93 fps; Playwright 1156 ms, run 1353 ms, call 7384 ms; the runner adds 17.04%
   run 1: evidence 104420 bytes in 7 files; video 1280×720, 23 frames at 14.93 fps; Playwright 996 ms, run 1191 ms, call 7266 ms; the runner adds 19.58%
   run 2: evidence 102939 bytes in 7 files; video 1280×720, 24 frames at 14.93 fps; Playwright 1084 ms, run 1276 ms, call 7339 ms; the runner adds 17.71%
   run 3: evidence 103157 bytes in 7 files; video 1280×720, 24 frames at 14.93 fps; Playwright 1122 ms, run 1303 ms, call 7395 ms; the runner adds 16.13%
   run 4: evidence 103315 bytes in 7 files; video 1280×720, 29 frames at 14.93 fps; Playwright 1364 ms, run 1616 ms, call 7620 ms; the runner adds 18.48%
   run 5: evidence 112211 bytes in 7 files; video 1280×720, 43 frames at 14.93 fps; Playwright 2184 ms, run 2442 ms, call 8168 ms; the runner adds 11.81%
   AC16 the runner's addition (% of Playwright's own time): 19.58, 17.71, 16.13, 18.48, 11.81 against 10 (margin 77.7% of the limit)
   × AC16 on the reference Mac, every checkout journey run's evidence is under 20 MB … 45692ms
   Error: INCONCLUSIVE AC16 the runner's addition (% of Playwright's own time): 19.58, 17.71, 16.13, 18.48, 11.81 against 10 (margin 77.7% of the limit)
    Test Files  1 failed (1)
         Tests  1 failed | 2 passed (3)
      Duration  90.22s (tests 100%)
   ```

   Every check up to the timing rule passes on all six base runs, the video checks included: each run passes, its
   evidence (about 0.1 MB) is under 20 MB, every named hash is in the store at its size, the video is 1280×720 at
   14.93 fps with its frame count matching its span, and 0 < playwright ≤ total ≤ wall. The 10% then reads
   INCONCLUSIVE, so the test fails with that word, as the rule says it must. That is a reading off the reference
   Mac under heavy load, and it decides nothing about the budget. An earlier ungated run of a draft that differed only
   in the video's start and frame-count checks read FAIL at load 28 to 51 (17.70, 20.17, 18.67, 18.31, 15.72 against
   10, margin 44.5%). So on this machine the base's runner adds about 12 to 20%, and the 10% is not met here.

3. `node node_modules/typescript/bin/tsc -p tests/acceptance/37/tsconfig.json`: one error, the existing
   `redraft-ac16/budgets.test.ts(44,35): error TS6133: 'readFileSync' is declared but its value is never read`, which
   is main's. None from this folder.

4. `scripts/lanes-lists.mjs` reads `lane.json`: the folder is in `fromLaneFiles.alone`, and `budgets.test.ts` is in its
   timed and slow lists. `node scripts/repo-rules.mjs` names nothing in this folder. Its FAIL and BLOCKED lines
   (`physics-build`, `deps` and `licenses` for want of cargo; `player-shaders`) are main's.

## How to run

On a reference Mac (Mac15,7 or Mac15,12), on mains power, with Low Power Mode off and the thermal state nominal, with
the repo's Node and Playwright's Chromium installed (or the new engine's Chromium), and nothing else running:

```sh
npm ci && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/37 redraft-ac16-4373/budgets.test.ts
rm -rf tests/acceptance/37/node_modules
```

Anywhere else the measuring test fails `BLOCKED`, naming why. `lane.json` runs the folder alone, with
`budgets.test.ts` timed and slow: six browser journeys on real stacks, plus the perf-lane task's own six.

## Unrun, and risks

- Nothing here has run against an implementation of #4373, and nothing has run on a reference Mac.
- The 10% split still comes from the runner's own `timing`, as in `redraft-ac16`: the outside bounds catch a runner
  that reports more time than it took, but not one that books its own work as Playwright's. That point isn't disputed,
  so it is unchanged.
- The video's start and end are read against the run's own `steps[].startMs/endMs`, which the README says are "in the
  video". A runner whose step times are in another clock than its video can fail the start or end check. That is a
  real defect, since a receipt couldn't open the video at a step then (AC7).

## Edit on December 3, 2026: the wait ratchet

Made blind, at the same base `b5dae8039`, by the same kind of job, before the folder landed. `node
scripts/wait-ratchet.mjs` (the lint lane) flagged `budgets.test.ts:206`: `wallMs`, bound to `performance.now() -
started`, sat inside an `expect(…)`, and a new suite's ceiling is zero. `measuredRun` now keeps the call's end as its
own timestamp, `ended`, and asserts `started + totalMs ≤ ended`, which is `totalMs ≤ ended − started`: the same bound,
with no clock difference inside the assertion. `wallMs` is still read, for the message and the log line. Nothing else
changed: criterion ID, titles and every other check are as they were. After the edit the ratchet names nothing in this
folder, and `tsc -p tests/acceptance/37/tsconfig.json` shows only main's TS6133 in `redraft-ac16/budgets.test.ts`.
