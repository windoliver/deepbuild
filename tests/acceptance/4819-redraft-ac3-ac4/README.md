# Blind redraft of #4819's AC3 and AC4: moved targets keep their pictures, and the device holds fewer bytes

Written blind from issue #4819 (its body, four acceptance criteria and comments, including criterion 1's list of the
targets, their bytes and what turns each on), the design sections it links (`node scripts/design-section.mjs --issue
4819`), the first draft's folder `tests/acceptance/4819/` as committed in `ea45c14e4`, a reference Mac's run of that
draft, and base commit `e81c9ae9e`, by a job that never saw an implementation of #4819, any other worktree, branch,
stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof).

It replaces three of the first draft's tests: both tests in `pictures.test.mjs` (lines 17 and 29, criterion 3) and the
test in `device.test.mjs` (line 22, criterion 4). The first draft's `check.test.mjs` (criterion 2) and its helpers stand;
this folder imports `../4819/helpers.mjs`.

## Why a redraft

- **Criterion 3.** The first draft judged each moved file by its row in `crates/deep-gpu-layer/fixtures/passes.json`.
  The four targets the issue's list moves are in `water.rs`, `shafts.rs` and `print.rs` of `deep-scene3d-render`. None
  of them holds a WGSL pass that `scripts/pass-fixtures.mjs` finds, so none has a row, and none can have one: that
  script fails a row naming a file with no WGSL pass it finds. These passes' pictures are proven by their own
  acceptance suites. The draft also counted `motion.rs`, whose velocity target #4815 holds, and the issue puts it out of
  scope.
- **Criterion 4.** The first draft's `live` document turned on passes but none of the read-outs. By criterion 1's list,
  the water's reflection and normal and the print's linear output are made only when their read-out is asked for. The
  shafts target is made only with sky shafts through fog and a shadowed light, which that document lacked. `live`
  never asks for a read-out (`liveview.rs`'s `want_targets`). So no moved target was allocated, and the Mac read
  129,777,664 B on both builds. The draft also counted `water.rs` twice (by file, not by target) and counted
  `motion.rs`.

## Run them

On a reference Mac (Mac15,7, Mac15,12, Mac17,10 or Mac18,1), from the tree's root:

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node --test --test-concurrency=1 tests/acceptance/4819-redraft-ac3-ac4/*.test.mjs
```

`pictures.test.mjs` runs each moved target's oracle suite files with vitest (`--root tests/acceptance/<n>
--no-file-parallelism --testTimeout=600000`). Each of those builds `deep-gpu` through `scripts/lease` as its own README
says. `device.test.mjs` builds `deep-gpu` with `--features test-meter` through `scripts/lease` twice, on the change and
in a temporary git worktree at `git merge-base HEAD origin/main`. Off macOS, both tests fail with a message starting
`INCONCLUSIVE:` before anything builds or runs. `device.test.mjs` also needs a reference Mac. The lane is in
`lane.json`. Node 22.18 or later is needed, since `helpers.mjs` imports `../447/helpers.ts` for the hall.

## Criterion by criterion

The moved targets are read by name at the merge base and on the change. Each is the format of its constant:
`water.rs`'s `REFLECTION` and `NORMAL`, `shafts.rs`'s `SHAFTS`, and `print.rs`'s `LINEAR`. A target moved when it
reads `Rgba32Float` on the merge base and `Rgba16Float` on the change. Any other format, or a constant no longer
found, fails. `motion.rs` isn't read. #478's `volumes.rs` isn't either: it isn't at the base.

3. **Each moved target keeps its pass's pictures** (`pictures.test.mjs`). At least one of the four must have moved,
   since with none moved there is nothing to judge. For each target that moved, every suite file below must pass in
   full: exit 0, success, at least one test passed, and none failed, skipped or todo. No output may say INCONCLUSIVE.
   | Target | Suite files |
   |---|---|
   | `REFLECTION` (water.rs) | `166/mirror.test.ts`, `2691/half-size.test.ts`, `3034/ac3-mirror.test.ts` |
   | `NORMAL` (water.rs) | `968/channel.test.ts` |
   | `SHAFTS` (shafts.rs) | `447/ac8-hall-shafts.test.ts`, `447/ac9-no-history.test.ts` |
   | `LINEAR` (print.rs) | `464/grain.test.ts`, `464/wear.test.ts` |

   Each of those suites reads the moved target through its read-out (`targets: ["reflection"]`, `["normal"]`,
   `["shafts"]`, `film2d`'s `["linear"]`) and judges it within that suite's tolerance. The exceptions are
   `3034/ac3-mirror` and `447/ac9-no-history`, which judge the frame the target sits beside. The read-back decodes the
   target to f32 files, so their readers are unchanged. **The planted twin** is each suite file's own: for example
   `447/ac8`'s `shafts_ignore_shadow` and `shafts_offset_from_frames_drawn`, `2691/half-size`'s planted mirror, and
   `464/wear`'s planted flicker. They run with their files and must fail as those files say. This redraft adds no
   new plant for a target's width, since none exists at the base, and adding one would be implementation.

   The criterion's other half, "one that doesn't keeps its width, with the error it showed as its reason", is a target
   left at `Rgba32Float` with its reason. Its reason is judged by criterion 2's check (`../4819/check.test.mjs`), not
   here.
4. **Fewer device bytes** (`device.test.mjs`). One `view3d` call draws 1 frame at 1,920 × 1,080 with
   `surface: {internal_scale: 1}`, `timings: true` and `targets: ["reflection", "normal", "shafts"]`. Its document is
   #447's hall (`hallDoc()`: sky shafts through height fog from a shadowed sun, `HALL_LOOK`) with a still water plate
   on the floor. That turns on every 3D target the issue moves, by criterion 1's list. The frame's `gpu_bytes` (Metal's
   allocated size; the same reading #2691's `mirror-size` uses) is read on the change's build and the merge base's.
   The frame must carry each read-out, so the target was made, and a number for `gpu_bytes`. The change must be lower,
   by the 3D targets that moved × 1,920 × 1,080 × 8 B = 16,588,800 B each, within 2 MiB. It prints both readings as
   one JSON line for the issue.

## What criterion 4 can't count, as the issue words it

**`print.rs`'s `LINEAR` can't be counted on the device against the merge base by any implementation.** At the base,
only `film2d` with a print finish and `targets: ["linear"]` makes that target (`print2d.rs`'s stage). `film2d`'s reply
carries no device bytes, and the calls that do (`view3d`'s `gpu_bytes`, `live`'s `memory` report) never make it. The
merge base's build is fixed, so no change can add that reading to the base's side of the comparison. So the device
test counts the three 3D targets only. Print's move is proven by its pictures (criterion 3) and its width by the check
(criterion 2), and its 16,588,800 B saving stays a figure computed from the format. That part of criterion 4 needs the
owner's call: accept the three counted targets, or reword the criterion.

"With every shipped pass on" is read as: every pass that makes a moved target is on. The passes that don't make one
allocate the same on both builds, so they add nothing to the difference.

## Run at the base (Linux, 2026-12-07)

Both tests fail as `INCONCLUSIVE` at their Metal gate before reading anything; see `BASE-FAILURE.txt`. No cargo build
and no suite ran. Off that gate, at the base the four constants read as not moved
(`REFLECTION:false NORMAL:false SHAFTS:false LINEAR:false`), so each test would fail its "at least one moved" line.
The hall-with-water document builds at 1,920 × 1,080 with the sky's shafts on.
