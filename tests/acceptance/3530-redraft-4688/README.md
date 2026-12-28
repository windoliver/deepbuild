# #3530: the timed criteria, redrafted under #4609's rule

A blind redraft of #3530's two timed criteria. The timing rule is #4609's: every budget is judged by `judgeLimit` in
`scripts/benchmark.mjs`, imported and never copied, on five runs after a warm-up. Each run gives its `idle` reading and
its `loads` reading.

## What I read

- The bodies of issues #3530, #4609, #3445 and #531, and the criteria file for this job.
- `docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` (12a), `AGENTS.md` and `GLOSSARY.md`.
- In the export: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `benchmarks/logic.mjs`
  (the metering benchmark and its headless Chrome page), `benchmarks/canvas-world.mjs`, the two benchmark tasks naming
  these criteria (`benchmarks/tasks/0192-logic-writes.json`, `0193-logic-metering.json`), `crates/deep-logic` (`budget.rs`,
  `lib.rs`, `live.rs`, `main.rs`, `metering.json`), `crates/deep-canvas-sandbox/src/rewrite.rs`, the ADR the base holds
  for the inline mark, and other suites' conventions (`953-redraft-3442`, `262-redraft-1830`, `4609`, `1832`'s line form).

## How to run

```
npx vitest run tests/acceptance/3530-redraft-4688/
```

`budgets.test.ts` builds `deep-logic` in release once, using `cargo build --locked --release -p deep-logic --bin deep-logic`
with an empty `RUSTC_WRAPPER`, the same build `benchmarks/logic.mjs` makes. It then drives `target/release/deep-logic`
(or `$CARGO_TARGET_DIR/release/deep-logic`) over its JSON lines. Headless Chrome is `$CHROME_BIN`, or Google Chrome's
macOS path when that is unset. Without Chrome the web test fails as BLOCKED. All three tests are in one file, so the
app runs and the Chrome runs never overlap.

On a reference Mac the folder's wall time is the release build plus about a minute of measurement. A cold build of
`deep-logic` with wasmtime and cranelift takes several minutes, and a warm one takes seconds. The measurement is: six
runs of at least 300 ms each for the writing twin, six for the metering benchmark in the app, Chrome's start, and six
runs in Chrome. The whole folder is well under 18 minutes. The build is bounded at 15 minutes and each test at 4.

## Tests and expected values

| Test | ID | Expected |
|---|---|---|
| The writing twin as a logic item's program, in the app | `#3530.9355f915` | `judgeLimit` reads PASS against 2 × the record's app ns per fuel unit (2 × 0.25 = 0.5 with today's record) |
| The metering benchmark, in the app | `#3530.80a29246` | `judgeLimit` reads PASS against the record's app reading × 1.5 (0.375) |
| The metering benchmark, in headless Chrome | `#3530.80a29246` | `judgeLimit` reads PASS against the record's web reading × 1.5 (0.5865) |

### Verdicts

- **PASS** passes the test.
- **FAIL** fails it.
- **BLOCKED** fails it.
- **INCONCLUSIVE** fails the test on a fit reference Mac where every run left one core or more idle. In that case the
  judge read something other than the runs' idle cores. A spread that straddles the limit also counts here, as the
  brief says. Any other INCONCLUSIVE skips, with a message that starts `INCONCLUSIVE`. Examples are a machine that
  isn't a reference Mac and a run with under one core idle.

To ask whether the machine is a fit reference Mac, the test makes a second `judgeLimit` call. It passes five empty runs,
a load of 0 at each run's start and end, and every core idle: counters the test writes. That call reads PASS only when
the judge's own fingerprint checks pass. The call gives both `loads` and `idle`. Its loads are written as 0, so a
load-reading judge can't take a fit Mac for an unfit one.

### How each run lasts over 100 ms

- **The writing twin.** A run opens a fresh live view of the twin and one of its one-iteration twin. It then plays one
  60 Hz frame of each in turn. It stops once it has played at least 120 frames of each and at least 300 ms of wall time
  have passed. The reading is the least `eval_ns` per step of the twin, less the least of the one-iteration twin, over
  the fuel between them. This is how the record is taken (`budget::metered`: the least step of the benchmark less the
  least of its twin), with more steps than the record's ten.
- **The metering benchmark in the app.** A run sends deep-logic's `metering` call, the reading `benchmarks/logic.mjs`
  takes, again and again. It stops after at least three calls and at least 300 ms. The run's reading is the median of
  its calls' `app.ns_per_fuel`.
- **The metering benchmark in Chrome.** The page bakes the benchmark and its twin through the web runner, as
  `benchmarks/logic.mjs`'s page does, two warm-up pairs first. For each run the page asks the test's server for
  `/next`. The server takes `idleMark()` before it answers. The page then bakes pairs for at least three pairs and at
  least 300 ms, and posts them. The server reads `idleSince` when the post arrives. The run's reading is the median of
  its pairs' `(bench − twin) × 10⁶ / (steps × (fuel_bench − fuel_twin))`, which is `benchmarks/logic.mjs`'s formula.

Each run's `idle` comes from `idleMark()` before the run and `idleSince(mark)` after it.

### How the load is pinned

`helpers.ts` takes Node's `os` module through `createRequire` and sets `os.loadavg` to return twice the core count plus
2. It then calls `module.syncBuiltinESMExports()`. This happens before `scripts/benchmark.mjs` is imported, and only in
the vitest worker whose `judgeLimit` decides. `os.cpus()` is left alone, so the cores' ticks behind `idle` stay real.
Each run's `loads` entry is that planted load, read at the run's start and at its end. A judge that decides by the load
reads every run as loaded. The judge on main decides by `idle`, so it doesn't.

### The twin

`twins/decides-by-load/lines.json` replaces the three lines of `judgeLimit` that judge `idle`. In their place, a run is
loaded when its load at start or end is at least `cpus().length`, and `idle` is ignored. On a fit reference Mac at rest,
each tagged test then gets INCONCLUSIVE and fails at its assertion on the verdict (`FAIL a fit reference Mac whose every
run left a core or more idle reads INCONCLUSIVE …`). The patched file passes `node --check`.

## My readings where the issue leaves a choice

- **#3445's twin.** The spike's `tracker.rs` and readings (`docs/spikes/3445/`) aren't in the export. I rebuilt the twin
  from the issue's numbers: 64 stores in the 203 fuel-charged instructions of an iteration, and 23,600 iterations a step.
  It is a hand-encoded WebAssembly module shaped like the metering program: a 32-page memory, so the bitmap is one word,
  `reads_at` 0, `writes_at` 1024, and `init` and `step`. Each iteration does 64 `i32.store`s of the loop counter, 8 bytes
  apart in a 512-byte block. The block moves on 512 bytes an iteration and wraps inside the 2 MiB. The loop's own
  bookkeeping is 11 instructions. The test asserts that the twin's step is charged exactly 203 × 23,599 fuel units more
  than its one-iteration twin. The total is about 4.79 M, the issue's 4,790,807 give or take the entry's few
  instructions.
- **"In the app"** is a release deep-logic's live view (`view` with an open span, then `frame` with `play: true`), the
  path the app's frames take. `eval_ns` is the logic thread's CPU time for the frame's steps.
- **"The record"** is `about`'s `ns_per_fuel.app`, the number a step ceiling divides by: the slowest reading of
  `crates/deep-logic/metering.json`. The limit is twice that.
- **"Compared with the merge base … within its margin"** has two readings. The comparison is with the record, because
  the record is the merge base's reading of the same programs. The test asserts that the benchmark and its twin are
  charged the fuel the record holds, both in the app and in the web runner. The record used is this Mac model's own
  reading if `metering.json` holds one, otherwise `about`'s slowest. The margin is 50%: the margin of the metering task
  in `benchmarks/tasks/0193-logic-metering.json` and of the preflight's merge-base comparison. So the limit is the
  record × 1.5, in ns per fuel unit, for each host.

## What this suite does not prove

- **"The merge base costs 2.5 times and fails."** No merge-base build is made here. That half is shown by running this
  suite on the merge base in the before lane, where #3445 read 0.622 ns per fuel unit, 2.49 × the record.
- **A fresh merge-base run of the metering benchmark.** The second criterion compares with the record instead of
  timing a merge-base build beside the change. The budget window's task for this criterion does the side-by-side
  merge-base comparison of the whole command.
- **The twin's FAIL on machines other than a fit reference Mac at rest.** Under `decides-by-load` the tests fail only
  there. Elsewhere both judges read INCONCLUSIVE and the tests skip.
