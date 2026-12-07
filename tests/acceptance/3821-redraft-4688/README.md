# #3821's criterion 3, redrafted blind for #4688: the four-world step time judged on each run's idle cores

Drafted blind at base `8bb1ff2e8` (an export of `main`, no git). This folder holds one timed test for one criterion.

## What was read

- Issue #3821's body (scope, design line, the six criteria, Proof) and issue #4609's body (the timing rule).
- The criterion text this job tests (below).
- `AGENTS.md`; `docs/technical-design.md`, Canvas modules (the line #3821 adds) and the proof rules; `docs/parallel-proof.md` 12a.
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, imported, never copied) and `scripts/loads-lint.mjs`.
- `benchmarks/canvas.mjs` (release build of `deep-show`, run from `target/release`).
- `crates/deep-show/src/steps.rs`, `workers.rs`, `main.rs` and `hub/call.rs`: the `steps` call (`{call: "steps", doc, steps}`), the scenario's `threads` (the pool size, 1 to 64) and the reply's `ok`, `threads`, `steps` and `full_state`.
- Other suites' conventions: `tests/acceptance/1500/helpers.ts` (the world and scene document shape, `deep-show run`), `4291-redraft-4609/`, `1830-redraft-4609/`, `4609/` (load pinning), `1832/README.md` (the line form of a twin).

No folder of #3821's own tests was read.

## Criterion

| ID | Text |
|---|---|
| `#3821.a9e4dabc` | 3. On a reference Mac the fixture's step wall time at 4 threads is at most 0.4 of its time at 1 thread. Under load this is a reading. |

Expected value: the ratio of step wall time at 4 threads to step wall time at 1 thread is at most 0.4 in all five runs, on a reference Mac, as `judgeLimit` reads it (`PASS`).

## The test

`budget.test.ts`, one test named `#3821.a9e4dabc on a reference Mac the four-world fixture's step wall time at 4 threads is at most 0.4 of its time at 1 thread, ...`.

- **Build.** `cargo build --locked --release -p deep-show --bin deep-show` in the checkout, with an empty `RUSTC_WRAPPER`, then `target/release/deep-show` (or `$CARGO_TARGET_DIR/release`). No debug build is timed.
- **Fixture.** A `scene` document with four worlds `w1` to `w4`, each 200 bodies: a static floor and 199 dynamic 0.5 m cubes in 50 stacks of up to four, `sleep: false`, 60 Hz with 4 substeps. No world follows another's output, so no read joins them.
- **One process.** `deep-show run` with the scenario's `threads` at 1 or 4: a `deep_show` call presents the document, then a `steps` call steps it. The test checks that the run exits 0, the piece is presented, the steps reply is `ok` with the `threads` and `steps` it was given, and `full_state` has one hash per step plus one.
- **Step wall time.** Each process is timed from outside. The step wall time is the time of a process stepping `100 + N` steps minus that of one stepping 100 steps, so start-up, presenting and building the worlds fall out. Both runs end in the same last full-state hash at 1 and at 4 threads, so the two counts did the same work.
- **N.** Calibrated once before the warm-up: 1 thread stepping 1,000 steps is timed, and N is the count that takes about 2 s at 1 thread, from 1,000 to 3,000 steps.
- **A run.** One run is four processes: 1 thread short and long, 4 threads short and long. The thread counts swap order every run. Its number is (4-thread long − short) / (1-thread long − short). One warm-up run is taken and not recorded, then five runs.

## How each run lasts over 100 ms

`idleMark()` is taken just before a run's four processes and `idleSince(mark)` just after them. A run is four `deep-show` processes: two of them build four 200-body worlds and step them 100 steps, and two step them at least 1,100 times. N is sized so that the 1-thread long process alone takes about 2 s. So each run lasts seconds, well over the 100 ms under which `idleSince` reads null.

## Judging (#4609)

- **Load pinned.** Before `scripts/benchmark.mjs` is imported, the test process replaces `os.loadavg` with a function that returns this machine's core count plus 100, then calls `module.syncBuiltinESMExports()`. The import is dynamic, after the patch. `os.cpus()` is left real, so `idleSince` reads the real per-core ticks. Each run's `loads` entry is `{ start, end }` read from that pinned load at the run's start and end. A judge that decides by the load reads every run as loaded. One that decides by `idle` does not. The `deep-show` children are separate processes and are not touched.
- **Verdict.** `judgeLimit({ limit: 0.4, runs, fingerprint: fingerprint(), loads, idle })`:
  - `PASS` passes.
  - `FAIL` or `BLOCKED` fails the test at its assertion.
  - `INCONCLUSIVE` is checked by a second call, `judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: five { start: 0, end: 0 }, idle })`, which asks the judge's own fingerprint checks whether this is a fit reference Mac. If it reads `PASS` and every run's `idle` is at least 1000, the test fails: the judge read the load. Otherwise it is a skip whose message starts `INCONCLUSIVE`.
- **Mixed runs.** On a fit Mac with cores to spare, an `INCONCLUSIVE` that comes from mixed runs (neither all within 0.4 nor all over it by the margin) also fails the test. That follows the brief's rule, and it never passes.
- The reading (five ratios, each run's idle cores, the loads, the verdict) is printed on one line.

## Wrong program

`twins/decides-by-load/lines.json`, mapped in `twins.json` (`"#3821.a9e4dabc": ["decides-by-load"]`), replaces three lines of `judgeLimit` in `scripts/benchmark.mjs`. Those lines are the `idle` check and its "under one core: loaded" push. The replacement reads each run's `loads` and pushes "loaded" when a run's start or end load is at or above `cpus().length`. It ignores `idle`. The `find` matches one place in the base's file, and the edited file passes `node --check`.

Under the twin, the main verdict reads `INCONCLUSIVE` because of the pinned load. The fitness call gives loads of 0, so on a fit reference Mac it reads `PASS`. With every run's `idle` at 1000 or more, the test then fails at `expect(verdict.status).toBe('PASS')`. It does not crash or skip.

## How to run

```
npx vitest run tests/acceptance/3821-redraft-4688/
```

Run it alone, as `lane.json` says.

## Time

- **Build.** A warm release `deep-show` takes seconds. A cold one is the largest cost and is not known here. The build is bounded at 10 minutes and reads `BLOCKED` past it.
- **Test.**
  - The calibration takes 2 processes, the warm-up 4 and the runs 20.
  - At about 2 s of 1-thread stepping per long process, the whole test takes about 30 to 60 s.
  - It is bounded at 5 minutes, which holds even if a 1-thread step took 10 ms.
- **Total.** Under 15 minutes in the worst bounded case, and about a minute with a warm build.

## Readings where the issue leaves a choice

- **"Four worlds of 200 bodies each".** 200 bodies counting the static floor: 1 floor and 199 cubes.
- **"Step wall time".** The wall time of the steps alone, measured from outside the program as the difference of two step counts. The host's own `wall_ns` is not used: the time is read by the test, not reported by the program under test.
- **"At 4 threads" / "at 1 thread".** The scenario's `threads` (the pool's size) is 4 and 1. The test does not require `threads_used` to be 4, since the criterion is about time.
- **Comparing full states.** The same last full-state hash at 1 and 4 threads is a sanity check that both runs did the same work. It is criterion 1's subject and is not otherwise tested here.

## Not tested

- The fixture's document was written blind. If the base's validation refuses some field of it (for example the capacity or the `sleep` flag), the test fails at "the four-world piece is presented" rather than passing.
- No cold-build time on a reference Mac was measured.
