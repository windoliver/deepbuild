# Acceptance tests for #1554: a budget can count one region, a thread's instructions around named code

Drafted blind from issue #1554 (its body; its dependency #1405 is closed and on the base), `AGENTS.md` ("Proof"), `docs/technical-design.md` ("Every task carries its own budgets", "Numbers version 0 has to hold", "How we know version 0 works", "Dogfooding") and the base commit `4989395ea`, which has no implementation. I also read that commit's `scripts/benchmark.mjs`, `scripts/perf.mjs`, `scripts/budget-tasks.mjs`, `benchmarks/budgets.json`, `benchmarks/tasks/`, `benchmarks/process-reader.{c,mjs}`, `crates/deep-cpu-time/`, and `tests/acceptance/1405/`, `1404/` and `2700/` as models. Per AGENTS.md the implementing agent doesn't edit these files; a dispute goes to this job's blind redraft.

## How to run

```
node --test 'tests/acceptance/1554/*.test.mjs'
```

Don't pass the folder: Node treats it as one test file. Or one file at a time, `node --test tests/acceptance/1554/<file>`.

| File | Criteria | Takes (Mac18,1, load 12 to 38) |
| --- | --- | --- |
| `judge.test.mjs` | `#1554.4fdf7c73`, `#1554.4afd93db`, `#1554.a7178304` | under 1 s |
| `stable.test.mjs` | `#1554.ca0647f1` | 3 to 10 s (builds the Rust probe with `rustc`) |
| `limit.test.mjs` | `#1554.a7178304` | about 12 s |
| `bench.test.mjs` | `#1554.4fdf7c73`, `#1554.4afd93db`, `#1554.a7178304` | about 30 s (one perf run of four tasks) |
| `helpers.mjs` | shared: the perf fixture repository, the region runs, the seeded random source | |
| `fixtures/region.mjs`, `fixtures/region.rs` | the fixed region, in Node and in Rust, run 200 times a process | |
| `fixtures/bench.mjs` | the Node bench perf and `judgeTask` measure | |
| `BASE-FAILURE.txt` | the base run, trimmed | |

They need macOS (off it every test fails as `BLOCKED`), `cc` and Node's own headers (for the addon, as the change builds it), and `rustc` on `PATH`, run from the checkout so `rust-toolchain.toml` picks 1.99.1 for `aarch64-apple-darwin`. Nothing here runs cargo or builds the workspace: `stable.test.mjs` compiles `crates/deep-cpu-time/src/lib.rs` alone with `rustc` into a temp folder. No lane.json: no file needs the machine to itself, and the load the first criterion is stated at is the shared Mac's own.

## Surfaces

The issue names `scripts/perf.mjs` and `judgeInstructions` in `scripts/benchmark.mjs`, a Rust reader and a small Node-API addon, and a budget that declares a region. It leaves open where the readers live, what they're called, how a budget declares its region, how a bench reports it, and what the verdict calls its parts. I picked the smallest surface next to today's.

### The Rust reader: `deep_cpu_time::thread_instructions() -> Option<u64>`

In `crates/deep-cpu-time/src/lib.rs`, beside `thread_ns()` and `process_ns()`: the calling thread's instructions retired so far, from macOS's `thread_selfcounts`. `None` when the call isn't there, fails, or reads 0, and on every other platform. A region's count is the difference of two reads around it. The crate stays std only, as its README says: the test builds `src/lib.rs` with plain `rustc --edition 2021 --crate-type rlib`, so no dependency or build script can be added to it.

### The Node reader: `threadInstructions()` from `benchmarks/thread-reader.mjs`

Beside `benchmarks/process-reader.mjs`, the benchmarks' reader of a whole process. It exports `threadInstructions()`: the calling thread's instructions retired so far, a number, read in-process by a small Node-API addon over `thread_selfcounts`; `null` (never 0, never a throw) when the addon can't be built or loaded, the call fails, or it reads 0. How the addon is built and where it is kept is the change's choice; the tests only import the module by its file URL and call the function, on the main thread.

### A budget's region: `"region": "<name>"`

A task in `benchmarks/tasks/*.json` (or `budgets.json`'s `tasks`) may hold `"region": "<name>"`. Its count in a run is the number named `<name>` in the run's report, its last stdout line that is a JSON object, as `report.<name>` reads one today. The bench reads `threadInstructions()` before and after the named code and prints the difference, or `null` when either read is missing. `validateBudgets` accepts such a task (perf runs it on one).

### `judgeRegion(pairs, process)` in `scripts/benchmark.mjs`

Next to `judgeInstructions`. `pairs` is one `{ current, base }` per measured round, in round order: the region's thread counts. `process` is the same rounds' `{ current, base }` whole-process counts (the instructions retired of each round's whole run, as `measure` counts them). It returns at least:

```js
{ status,   // 'PASS' | 'FAIL' | 'INCONCLUSIVE'
  pairs,    // the thread counts as given
  process } // the process counts as given, beside them
```

and may add `change` and `reason`. It judges the paired median of the thread counts against the merge base, never an absolute limit and never a p95. The tests hold:

- **FAIL** when the paired median of `current / base - 1` is 1% or more (tested from 1% to 1.25%), wherever the other pairs fall.
- **PASS** when the paired median sits within ±0.1% and the process's counts moved by exactly the thread's, with up to 4 of 20 pairs anywhere within ±20%.
- **Never PASS** when every thread count fell 30% to 99.9% and the process's counts didn't fall (rose 0 to 60 M): the work left the thread, not the process.
- **INCONCLUSIVE** when every count is missing (`null`). Never PASS when every count is 0, or when 1 to 5 counts are `null`, `undefined`, 0, negative, `NaN`, fractional or a string among pairs that would PASS.

Where the threshold sits between 0.1% and 1% is the change's choice; one near 1% will miss the bench's planted 1%, which single runs read as 0.996% to 1.187% (Readings, 6).

### `judgeTask(...)` and perf's line: `region`

`judgeTask(budget, established, cwd, baseCwd, machineOf)` keeps its signature. For a budget with a region (the merge base's definition, as for its limits) and a merge base, its result adds `region`, the `judgeRegion` verdict on the same 20 rounds `measure` ran for `instructions`. perf prints it in the task's JSON line as `region`, beside `instructions`, and a `region` that isn't PASS adds a verdict line, `FAIL perf: <id>: …` or `INCONCLUSIVE perf: <id>: …`, naming the task. The tests read:

- `line.region.status`, `line.region.pairs` (20 thread pairs) and `line.region.process` (20 pairs, round `r`'s being `{ current: line.current.instructions[r], base: line.base.instructions[r] }`);
- `line.instructions.status`, the whole-process judge, as today;
- perf's verdict lines whose message names the task id.

No option, flag or environment variable is added for tests.

## Criteria, tests and expected values

| Criterion | Test (file: name, after the ID) | Expected | On the base |
| --- | --- | --- | --- |
| `#1554.ca0647f1` A fixed region run 200 times in each of 5 fresh processes, at load above the cores, gives medians within 0.5%, in Rust and in Node. A planted reader backed by CPU time fails | stable: *… gives medians within 0.5% in Node, and a planted reader backed by CPU time fails* | 5 fresh `node --jitless` processes, 200 runs each of a 2.0 M region: every run counted, max/min of the 5 medians - 1 ≤ 0.5%; the same with a CPU-time reader: > 0.5% | fails: `benchmarks/thread-reader.mjs` doesn't exist |
| | stable: *… in Rust, and a planted reader backed by CPU time fails* | the same with a Rust probe on `deep_cpu_time::thread_instructions` and, planted, `thread_ns` | fails: `thread_instructions` not found in `deep_cpu_time` |
| `#1554.4fdf7c73` 1% more work in a 10M region inside a Node bench reads FAIL against the merge base, where the whole-process judge on the same runs reads PASS | bench: *1% more work in a 10M region …* | perf on a fixture repo: the merge base's region counts about 10 M, `region.status` FAIL, a FAIL verdict line, `instructions.status` PASS | fails: the bench can't import the reader, perf prints no line |
| | judge: *a region whose paired median rose 1% to 1.25% reads FAIL …* | FAIL, 400 seeded cases | fails: no `judgeRegion` |
| | judge: *a region whose paired median sits within 0.1% reads PASS …* | PASS, 400 seeded cases (guard against a judge that FAILs everything, by a mean or a p95) | fails: no `judgeRegion` |
| `#1554.4afd93db` A planted change that moves the region's work to a worker never reads PASS, and the report gives thread and process counts side by side | bench: *a planted change that moves the region's work to a worker …* | `region.status` FAIL or INCONCLUSIVE and a verdict line saying so; 20 thread pairs and 20 process pairs, the process pairs the rounds' whole-run counts, each thread count under its process count | fails: perf prints no line |
| | judge: *a region whose work left the thread while the process's count did not fall …* | FAIL or INCONCLUSIVE, `pairs` and `process` as given, 400 seeded cases | fails: no `judgeRegion` |
| `#1554.a7178304` With the reader missing, the budget reads INCONCLUSIVE. A reader that returns 0 fails. An absolute ms limit stays INCONCLUSIVE whatever the count reads | bench: *with the reader missing, the budget reads INCONCLUSIVE* | `region.status` INCONCLUSIVE, an INCONCLUSIVE verdict line, no `PASS perf` | fails: no `region` in perf's line |
| | bench: *a reader that returns 0 fails: the budget never reads PASS* | `region.status` INCONCLUSIVE or FAIL, and a verdict line saying so | fails: no `region` in perf's line |
| | judge: *with the reader missing the region reads INCONCLUSIVE, a reader that returns 0 never reads PASS, …* | as in Surfaces, 400 seeded cases | fails: no `judgeRegion` |
| | limit: *an absolute ms limit stays INCONCLUSIVE whatever the count reads* | `judgeTask` with `limits: { p50Ms: 600000 }` on a machine off the reference list: `region` reads PASS (A/A), FAIL (+1%) and INCONCLUSIVE (no reader) in turn, and `limits.p50Ms.status` is INCONCLUSIVE each time | fails: the bench can't import the reader, so `judgeTask` throws |

`BASE-FAILURE.txt` has the base run: 11 tests, 11 failures, each for the reason above. Each test name starts with its criterion ID.

## Readings where the issue leaves a choice

1. **"Medians within 0.5%"** is the five processes' medians against each other: the largest over the smallest, less 1, at most 0.005. Each process's median is over its 200 runs, and a run whose read is missing fails the test.
2. **The fixed region is about 2 M instructions**, not 10 M, in both languages. The count includes the kernel's work on the thread (the issue says so), and on this Mac at load 12 to 38 a region much longer than about 2 M often saw a process whose median was raised by it: a 4 M Rust region gave medians 3.6% apart, a 10 M Node region once 0.36%. At 2 M, twelve runs of five processes gave medians 0.000% to 0.124% apart; one Rust run at load 12 gave 2.8% (one process at +2.8%), and was not seen again in eight more.
3. **Node runs `--jitless`.** With the JIT, the same function's count moved 7% between processes, as each optimized it at a different run (14 against 15 instructions an iteration), so a median measured the compiler, not the reader. The interpreter runs the same instructions every time. `--no-expose-wasm` only quiets the warning `--jitless` prints.
4. **"A planted reader backed by CPU time fails"**: the same five-process check, run with a reader of CPU time (Node: `process.cpuUsage()` in ns; Rust: `deep_cpu_time::thread_ns()`), must find its medians more than 0.5% apart. It found them 1.3% to 104% apart. A run below the cores' load whose CPU-time medians came within 0.5% is skipped as INCONCLUSIVE, not failed: the criterion holds at load.
5. **"At load above the cores"** is the 1-minute load average above `os.availableParallelism()`, read before and after, as in #1405. The tests don't make load. The stable tests assert first, then are skipped as INCONCLUSIVE when the load wasn't above the cores. The other criteria don't name a load: the bench tests print it and judge at any load (the Proof's "at load" run is this Mac's usual load), and the judge tests are arithmetic.
6. **"1% more work"** is 1% more iterations of the region's loop, rounded up (21,614 against 21,400, 9.98 M instructions); two sample runs read a paired median rise of 0.996% and 1.187%, since each round is one run of the region. The judge's threshold is the change's choice above 0.1% and under 1%, with room below 1% for that noise; the property test holds medians from 1% to 1.25%.
7. **"The whole-process judge on the same runs reads PASS"** is perf's `instructions.status` on the same task line: today's `judgeInstructions` on the 20 rounds' whole-run counts. Node's start under `--jitless` was about 365 to 430 M, so the 100 k planted is about 0.03% of it.
8. **"Moves the region's work to a worker"**: the change's bench starts a `worker_thread` before the region, and inside the region posts the iteration count to it and awaits its answer, so the main thread only waits. The thread count fell from 9.97 M to about 0.16 M, while the process count rose (the worker's start). "Never reads PASS" is FAIL or INCONCLUSIVE.
9. **"The report gives thread and process counts side by side"** is perf's task line: `region.pairs` beside `region.process`, round by round. The process counts are the whole runs' counts `measure` already takes, not a second read of the process around the region: the smallest surface, and it needs no second reader.
10. **"With the reader missing"** is planted in the bench: its reader returns `null`, so the bench reports `null`, as a bench on a host without the addon does. **"A reader that returns 0 fails"** is a reader returning 0 on both reads, so the bench reports 0: the budget never reads PASS on it (INCONCLUSIVE or FAIL; the scope's "handled as missing" makes INCONCLUSIVE the likelier). The judge test holds the same for counts given straight to `judgeRegion`.
11. **"An absolute ms limit stays INCONCLUSIVE whatever the count reads"**: a p50Ms limit judged by `judgeLimit` on a machine that can't count it (here `machineOf` answers a machine off the reference list, so the reading is deterministic) stays INCONCLUSIVE while the region's count reads PASS, FAIL or missing: the count never stands in for time. A limit on the region's count itself isn't asked for and isn't tested.

## How the tests plant

- **CPU-time readers** (stable): in the fixtures, chosen by the first argument (`cpu`), beside the real reader (`thread`).
- **The bench** (bench, limit): `fixtures/bench.mjs`, the same bytes on both sides, reading `bench.json` beside it: `reader` (`thread`, `missing` returning `null`, `zero` returning 0), `url` (the checkout's `benchmarks/thread-reader.mjs`), `iterations` (21,400, about 10 M under `--jitless`) and `worker`. Its command is `node --jitless --no-expose-wasm <dir>/bench.mjs`. The two sides differ only in `bench.json`.
- **The perf run** (bench): a scratch git repository holding a copy of this checkout's `scripts/` without `throttle.mjs` and `bays.mjs` (perf runs without either; `bays.mjs` imports the throttle), a trivial check workload, and the four tasks at the merge base (`origin/main`), with the change's `bench.json` in the working tree, as `tests/acceptance/1404/` does. Its cache is the run's own `XDG_CACHE_HOME`.
- **The judge's pairs** (judge): a seeded random source (mulberry32, seeds 1554 to 1557), 400 cases a test, merge-base region counts 10.0 to 10.2 M and process counts 250 to 255 M above them.

## Wrong programs each test fails on

The tests were run against a throwaway sample implementation in a scratch copy of the base (not kept): `thread_instructions` and an addon over `thread_selfcounts(1, …)`, `measure` reading the region's number from each run's report, `judgeRegion` FAILing above a 0.5% paired median and reading INCONCLUSIVE when the thread fell more than 0.5% while the process's median difference didn't fall by half as much, and perf printing `region`. All 11 passed, files in parallel, at load 26 to 38. Mutants of the sample's `judgeRegion`:

| Mutant | Tests that failed |
| --- | --- |
| The mean of the differences, not the median | judge: within 0.1% reads PASS |
| The 95th percentile of the differences | judge: within 0.1% reads PASS |
| FAIL only above 2% (the whole-process rule's floor) | judge: rose 1% to 1.25%; and bench's 1% test |
| FAIL only above 1.25% | judge: rose 1% to 1.25% |
| No check of the process's counts | judge: work left the thread; bench's worker test |
| A count of 0 taken as a count | judge: reader missing or 0 |

The stable tests' plant is the CPU-time reader itself (Readings, 4). A reader of the whole process instead of the thread would count the worker's work and read PASS on the worker test. The limit test catches a judge that lets a PASSing region stand in for the ms limit.

## Not covered here

- #1482 and #1477's median column (scope, third item): those issues' own tests.
- The real addon missing on a host: the missing reader is planted in the bench (Readings, 10); what `threadInstructions()` returns when its addon can't load is in Surfaces but not tested.
- Linux and Windows: the readers return `None`/`null` there, and nothing here runs off macOS.
