# Blind redraft of #522's live-seek criterion under #4609

`#522.c32bed6d`: "In the ball-and-goal lab with a 60 s span and no bake, a grab at 2 s and then a seek to 50 s need
5,760 steps: no frame's simulate phase passes the render worker's 4 ms of CPU (its `eval_ns`), the UI thread stays
under 2 ms a frame, the lab shows its last stepped state marked stale until the 50 s frame lands, and that frame equals
a straight run's by step hash. A second seek, to 10 s, made after the steps pass 10 s and before the 50 s frame lands,
lands within one checkpoint spacing of steps. A planted simulate phase that runs all 5,760 steps in one frame passes
4 ms in that frame and fails, naming the frame"

Written blind for redraft 4688: the timed parts are judged as #4609 rules, by the cores each run left idle, never by
the one-minute load.

## What was read

- Issue #522's body and this criterion, and issue #4609's body.
- In the base export: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Dogfooding,
  Wrong programs, Failing on an assertion), `docs/parallel-proof.md` (section 3's table and 12a),
  `tests/acceptance/1832/README.md` (the line-twin form), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`, `references`), `scripts/lanes-lists.mjs` (the `lane.json` shape).
- The surface: `crates/deep-physics-rapier/src/main.rs` (`--planted`), `src/runner.rs` (`answer`: `view`, `frame`,
  `bake`; the planted name `simulate_runs_all_steps`), `src/runner/live.rs` (the live view: render worker, `eval_ns`,
  `ui_ns`, `stale`, `at`, `want`, `steps`, `step_hash`, `stamped`), `src/runner/timeline.rs` (`track`),
  `crates/deep-canvas-physics/src/doc/inputs.rs` (the `grab` kind), `src/track.rs` (an entry's JSON),
  `crates/deep-cpu-time` (thread CPU clock), `packs/examples/labs/ball-and-goal.json` (the lab), `Cargo.toml` (dev
  profile: Rapier and the physics crates build at opt-level 3), and for conventions only
  `tests/acceptance/236-redraft-2956/`, `1406-redraft-4689/`, `1834/` and `524/` helpers, and
  `docs/evidence/522/README.md` with `live-seek-frames.json`.

## Run

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node --test tests/acceptance/522-redraft-4688/live-seek.test.mjs
```

The file builds `deep-physics` once (`cargo build --locked -p deep-physics-rapier --bin deep-physics`, honoring
`CARGO_TARGET_DIR`, Homebrew's rustup put on `PATH` when present), copies it to a temp folder, and deletes it after. A
failed build throws `BLOCKED`. Each test drives one `deep-physics` process over JSON lines and stops it by its own PID.
Nothing else is built or started. On the reference Mac the runs themselves take seconds; the cold build is the long
part.

## The surface

`deep-physics`'s live view: `{call: "view", world, span: 60}` opens a session on its own render worker with no store,
so no bake (`baked: false` is asserted). `{call: "frame", session, seek: k}` moves the playhead to step `k`, and each
frame's simulate phase steps toward it; `{call: "frame", session, input: {input: "grab", kind: "grab", target:
"ball"}}` writes the grab. Each frame reply gives `eval_ns` (the render worker's CPU for that frame), `ui_ns` (the UI
thread's), `at` (the state shown), `want`, `stale`, `steps` and `step_hash`. The straight run is
`{call: "bake", world, steps: 6000, track: [the stamped grab]}`, whose `step_hashes[k]` is the state after `k` steps.

The lab is `packs/examples/labs/ball-and-goal.json`'s world `lab` as written (120 Hz, `checkpoint.every` 60), with one
input added, `grab: {kind: grab, targets: [ball]}`, since the pack declares none.

## The tests and their expected values

Both tests carry `#522.c32bed6d` in their names.

1. **The live seek.** One warm-up run, then five timed runs. Each run is rounds of three sessions in one process (see Timing): two of "seek
   to 2 s (step 240), grab, seek to 50 s (step 6,000) until it lands", and one where, once a stale frame shows a step
   past 10 s (1,200), a seek to 10 s is made and run until it lands. Untimed, on every session of all six runs:
   - the seek to 2 s lands on step 240; the grab is stamped as a grab of the ball at step 240 or 241, in a frame at
     step 240 that isn't stale;
   - the seek to 50 s's frames run 5,760 steps in all (= 6,000 − 240); every frame before the 50 s frame is stale,
     wants 6,000, shows a step below it that never goes back, and its `step_hash` equals the straight run's at that
     step; at least one frame is stale; the landing frame is at 6,000, not stale, and equals the straight run's hash at
     6,000;
   - the second seek: the frame before it is stale and past step 1,200 and below 6,000; the frames from the seek to
     its landing run at most 60 steps in all; frames before the landing are stale and match the straight run; the
     landing frame is at 1,200, not stale, and equals the straight run there.

   Timed: each run's reading is its slowest frame's `eval_ns` (limit 4 ms) and, separately, its slowest frame's
   `ui_ns` (limit 2 ms), over every frame of its three sessions. Expected: PASS on both.
2. **The planted simulate phase.** `deep-physics --planted simulate_runs_all_steps`, a warm-up and five runs of rounds of three
   sessions "seek to 2 s, grab, seek to 50 s". Untimed: the seek to 50 s is one frame running all 5,760 steps and
   landing on 6,000. Timed: each run's reading is the slowest of its seek-to-50 s frames' `eval_ns`, limit 4 ms.
   Expected: FAIL, and the failure names each run's seek-to-50 s frames by run, session and frame number.

## Timing (requirements 3 to 6)

- **Judge.** `judgeLimit` from `scripts/benchmark.mjs`: five runs after a warm-up, `runs` in ms, `fingerprint()`,
  `loads` and `idle` beside them. `idle` is `idleSince(idleMark())` over each whole run. `idleSince` reads
  null under 100 ms, and three sessions take about 95 ms on the reference Mac (a seek is about 30 ms of the worker's
  CPU), so a run repeats its three sessions: at least 8 rounds, then on until `idleSince` reads, 80 rounds at most.
  Every session of every round is checked and timed.
- **Load pinned.** At the top of the test file, `os.loadavg` is replaced with one returning the core count plus 8 and
  `syncBuiltinESMExports()` is called, so `loadavg()` in the helpers and in `benchmark.mjs` reads above the cores.
  `os.cpus()` stays real. The `loads` passed are these planted readings, read at each run's start and end; the test
  asserts they are above the cores. So the verdict can only come from `idle`.
- **Verdicts.** BLOCKED throws. FAIL fails. INCONCLUSIVE on a fit reference Mac (model, chip and memory one of
  `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every run's `idle` at 1,000
  or more fails the test: the judge read the load. Any other INCONCLUSIVE skips with a reason starting `INCONCLUSIVE`.
  The untimed assertions run first, so they fail or pass on any machine.
- **Twin.** `twins/judge-reads-load/lines.json` replaces `judgeLimit`'s three `idle` lines with a load rule: a run
  whose load `start` or `end` is at or above `cpus().length` is loaded (INCONCLUSIVE), and `idle` is ignored.
  `twins.json` maps `#522.c32bed6d` to it. Its `find` matches one place in `scripts/benchmark.mjs`, and the twinned
  file parses (`node --check`). Under it, both tests reach their verdict assertions with the planted load above the
  cores and read INCONCLUSIVE, which on a fit reference Mac with idle cores fails each test at its
  `assert.fail`. Off a reference Mac the judge reads INCONCLUSIVE with or without the twin, so there both tests skip;
  the twin's failure shows only on the reference Mac.
- `lane.json` runs the folder alone with `live-seek.test.mjs` timed.

## Readings where the issue leaves a choice

- **"Seek" is in steps.** The view's `seek` takes a step: 2 s, 10 s and 50 s are 240, 1,200 and 6,000 at the lab's
  120 Hz.
- **The grab's stamp.** A grab written with the playhead at step 240 is stamped at 240 or 241 (the input track's one-step
  lead); either gives 6,000 − 240 = 5,760 steps from the state shown at 2 s. The straight run uses the stamped entry as
  the session reports it.
- **The grab's data.** The kind's defaults (it holds the ball where it is). The criterion names no grab data.
- **"Within one checkpoint spacing of steps"** reads as the steps run from the second seek's frame to its landing,
  at most the lab's `checkpoint.every`, 60; the ring stays far under its default 16 MiB here, so its spacing never
  doubles.
- **"That frame equals a straight run's"** also holds every stale frame to the straight run at the step it shows: "its
  last stepped state" is a state the straight run has.
- **Timed parts judged.** "No frame passes 4 ms" and "under 2 ms a frame" are judged on each run's slowest frame, five
  runs, by `judgeLimit`. "Passes 4 ms in that frame" for the plant is judged the same way and must read FAIL.
- **"Naming the frame"** is this test's report: `over()` lists each frame over 4 ms by run, session and frame number,
  and the planted test asserts it names each seek-to-50 s frame.
- **Build.** The dev build the acceptance suites run, whose physics crates `Cargo.toml` builds at opt-level 3.
- **Node test runner**, as `1406-redraft-4689` uses, so no `tsconfig.json`.

## Not run here

Per the job's rules nothing was built or run: no cargo build, no test run, no base run. Checked: `node --check` on both
`.mjs` files and on `scripts/benchmark.mjs` with the twin laid, and that the twin's `find` matches once.
