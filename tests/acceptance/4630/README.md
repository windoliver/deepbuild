# Acceptance tests for #4630: a GPU time counts only when other processes left the GPU alone

Written first, from issue #4630 (its title, body, scope, six acceptance criteria and proof line), the design sections
it links (canvas primitives: Frame budget, Meter and degrade ladder; technical design: Numbers version 0 has to hold)
and base commit `9ed09eace` ("Merge pull request #4801 …"), by a job that never saw an implementation; none existed.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

What was read at the base: AGENTS.md; `crates/deep-gpu-layer/src/budget.rs` (#1899's `frame_budget` call, its
`stub_meter`, `stub_timer` and `stub_environment` in `test-meter` builds, the reference Macs it knows);
`crates/deep-gpu-layer/src/main.rs` (the `Planted` enum and `--planted`); `crates/deep-gpu-layer/src/timing.rs`
(the `tick` call: one submission sized to take about `gpu_ms` of GPU time); `crates/deep-gpu/src/frame_budget.rs`
(`judge`); `tests/acceptance/1899/` (how a suite drives `frame_budget` by JSON lines, its showpiece document and
look, which this folder copies); `tests/acceptance/386/budgets.test.ts` and its helpers (a real-GPU budget run on a
reference Mac, INCONCLUSIVE off one); `scripts/throttle.mjs` (`gpuClients`: each IOAccelerator client's pid and its
`accumulatedGPUTime`, from one `ioreg` listing; the sampler; its log); `scripts/budget-window.mjs` and
`scripts/benchmark.mjs` (`judgeLimit` and its `loads`).

What the base does and these tests don't credit: `frame_budget` judges five runs' p95s against the class's limit, and
`gpuClients` reads every GPU client's accumulated time in the sampler. Nothing reads what other processes did on the
GPU during a frame-budget run, so no run carries `gpu_others`, and the judgment never reads it.

## Run them

```sh
node --test --test-concurrency=1 tests/acceptance/4630/*.test.mjs
```

Each file first builds `sh scripts/lease cargo build --locked --bin deep-gpu --features test-meter` once (cargo on
`PATH`, `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, `target/` or `CARGO_TARGET_DIR`), copies the binary into a
temporary folder twice, as `deep-gpu` and as `gpu-neighbour`, and fails each test if the build failed. The files run
one at a time (`--test-concurrency=1`): each rebuilds into the same `target/`. `lane.json` runs the folder alone,
because two files draw on the GPU and read every other process's GPU time.

- `judged.test.mjs` (#4630.fe82f4f1, #4630.c9396ebc) and `unread.test.mjs` (#4630.786ffdd7) run
  `deep-gpu run --backend noop` on #1899's stub meter, a stubbed reference Mac's environment and this suite's
  `stub_others`: they read no device timing and no process of this machine, and pass or fail the same on any Mac.
- `beside.test.mjs` (#4630.e123e510) and `tree.test.mjs` (#4630.195516f0) run `deep-gpu run` on this Mac's Metal GPU,
  no stubs, and need a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1, as `budget.rs` and the design list them):
  anywhere else each fails with `INCONCLUSIVE: not a reference Mac …; this is not a pass`, never a pass. They print one
  line per frame-budget run, `{way, verdict, p95_ms: [5], gpu_others: [5], shared, unread}`: the readings criterion 1
  asks to be posted on the issue.

## The surface under test

The issue names `gpu_others`, the line, INCONCLUSIVE naming the run, its share and the command that used the most,
an unread reading, the run's own tree, and three wrong programs, but no call or field. So these tests add the smallest
surface on #1899's `frame_budget` call. Every name below that the issue or design doesn't give is this job's choice;
the implementer builds exactly these, or a dispute goes to a blind redraft.

### The Result (every build)

`limits.gpu` gains, beside #1899's fields:

```json
{"runs": [{"p95_ms": ms | null, "invalid": [...], "gpu_others": share | null}],
 "others": {"line": share,
            "shared": [{"run": 1..5, "gpu_others": share, "command": string}],
            "unread": [{"run": 1..5, "why": sentence}]}}
```

- `runs[i].gpu_others`: timed run i + 1's share, the GPU seconds every process outside the run's own tree used from
  that run's start to its end, over the run's length; read as `gpuClients` reads a process's GPU time, once before the
  run and once after. `null` when it couldn't be read, never 0.
- `others.line`: the line a share is judged against: drafted at 0.05, set by the owner from criterion 6's table. The
  tests require only 0.01 < line < 0.30, so the owner's value moves no test.
- `others.shared`: each run whose `gpu_others` is over the line (>), in run order, with its share and the command of
  the outside process that used the most GPU in that run (its executable name, as `ps` lists `ucomm`, or a longer
  command line holding it).
- `others.unread`: each run whose `gpu_others` couldn't be read, in run order, with a sentence saying the GPU's other
  users weren't read and why.
- The judgment: when `shared` or `unread` holds any run, a GPU limit that #1899's rule makes PASS or FAIL reads
  INCONCLUSIVE instead ("whichever way it went"); the Result's `verdict` combines the limits as #1899's does, so with
  the CPU limit passing it reads INCONCLUSIVE too. With every run read and under the line, the verdict is #1899's.

### Keys (`test-meter` builds only; the shipped build answers each with `bad_input`, as #1899's stubs)

- **`stub_others`**: exactly five entries, one per timed run in order, standing in for the reader's two listings of
  the GPU's clients around that run: `{"gpu_others": share, "command": string}` is a run whose outside processes used
  that share, the named one most; `{"unread": why}` is a run whose listing couldn't be made (as `gpuClients` throws).
  With it the call reads no process of this machine for the shares; everything the reader and the judge do from these
  readings is the real reader's and judge's (with `--planted`, the planted one's). Any other count is `bad_input`.
- **`child`**: `[program, ...args]`. The run starts this command as its own child before its warm-up, waits for the
  child's first line on its stdout, and after its fifth timed run stops it (SIGTERM to that child's PID) and waits for
  it, before answering. The child and every process it starts are the run's own tree.

### Planted programs (`deep-gpu run --planted <name>`, added to the `Planted` enum and `Planted::parse`)

| Name | The wrong program | Criterion |
|---|---|---|
| `reader_counts_every_process` | The reader counts every process but the one taking the reading as another's: the run's children and their children count toward `gpu_others` | #4630.195516f0 (issue-named) |
| `judge_ignores_gpu_others` | The judge never reads `gpu_others`: each GPU limit's verdict is #1899's five-run rule alone, whatever `others` holds; the Result still reports the shares | #4630.fe82f4f1, #4630.c9396ebc (issue-named) |
| `reader_zero_when_unread` | A reading that can't be made answers `gpu_others` 0, as a quiet run, and names no run in `unread` | #4630.786ffdd7 (issue-named) |

`twins.json` maps each criterion to these names. Criterion 1 names no wrong program; its twin is the base, which
reads no `gpu_others` (BASE-FAILURE.txt). Criterion 6 is not a test.

## Fixtures

- `fixtures/look.json`: #1899's acceptance look (#379's), copied.
- `helpers.mjs`'s `showpiece`: #1899's showpiece (a camera and four boxes by scene3d, `budget.class` showpiece, a
  channel sliding a box over 60 s) at 320 × 240 on the stubs and 2,048 × 2,048, the issue probe's target size, on
  the GPU. Real runs are 5 s, 300 frames each, with the call's default 60 warm-up frames.
- `REFERENCE_FINGERPRINT`: Mac17,10 (Apple M5 Max, 64 GiB) on mains power, Low Power Mode off, thermal state nominal.
- `neighbour.mjs <gpu-neighbour> <duty> <lifetime s>`: the drawing process. It runs the copied binary as
  `gpu-neighbour run` on Metal and sends it #377-protocol scenarios of one `tick` of 20 ms each; after each answer it
  waits (took × (1 − duty) ÷ duty), so the GPU is busy about that fraction of the time, 1 meaning back to back. It
  prints `drawing` after its first tick, and on SIGTERM stops `gpu-neighbour` by its PID and exits. Its GPU client is
  `gpu-neighbour`, a name no other process of the run has, so "naming that process's command" is checkable.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's trimmed, space-collapsed text. Each test's name starts
with its criterion's ID.

| ID | Tests, what each asserts, and the wrong programs |
|---|---|
| `#4630.e123e510` | `beside.test.mjs`: on a reference Mac, the showpiece's real run with nothing started, beside `neighbour.mjs` at duty 0.25, and at duty 1, in that order; each run's `gpu_others` read (not null) and printed with the p95s. Beside duty 1: every run's `gpu_others` ≥ 0.5, the GPU limit and the check INCONCLUSIVE, `others.shared` names runs 1–5, each `command` holding `gpu-neighbour` |
| `#4630.195516f0` | `tree.test.mjs`: duty 1 started by the test outside the run's tree: every run ≥ 0.5. Duty 1 started by the run as `child`: no run's `gpu_others` above the highest of a run with none started by more than 0.2. `reader_counts_every_process` fails that comparison |
| `#4630.fe82f4f1` | `judged.test.mjs`: 14 ms frames against the showpiece's 10 ms (over by more than the 5% margin), `stub_others` 0.30 for all five: the GPU limit and the check INCONCLUSIVE, `others.shared` exactly runs 1–5 at 0.30. The same at 0.01: FAIL, shares 0.01, `shared` empty. `judge_ignores_gpu_others` answers FAIL at 0.30 and fails |
| `#4630.c9396ebc` | `judged.test.mjs`: 3 ms frames, run 3 at 0.30 and the rest at 0.01: never PASS, the GPU limit INCONCLUSIVE, `others.shared` exactly run 3 at 0.30; all five at 0.01 PASS. `judge_ignores_gpu_others` answers PASS and fails |
| `#4630.786ffdd7` | `unread.test.mjs`: 3 ms frames, run 2's reading made to fail (`{"unread": …}`), the rest at 0.01: never PASS, the GPU limit INCONCLUSIVE, run 2's `gpu_others` null, `others.unread` exactly run 2 with its sentence. `reader_zero_when_unread` passes it and fails |
| `#4630.d9c63f7c` | Not a test. The day's table from the sampler's log (`~/.deepbuild/throttle/load.log`), the share of minutes under the line inside budget windows and outside, is a reading the implementer posts on the issue with the owner's line. The issue names no script or function whose arithmetic a small test could hold |

## Readings where the issue leaves a choice

- **Where a run's share lives.** On each attached GPU run (`runs[i].gpu_others`) and, for the runs that make the
  check INCONCLUSIVE, in `limits.gpu.others`: "naming the run, its share and the command" is `shared[]`'s `run`,
  `gpu_others` and `command`; "says the GPU's other users weren't read" is `unread[]` with its `why`.
- **"Made to fail"** is `stub_others`'s `{"unread": why}`: the stub stands in for the listing the reader makes, as
  #1899's stub meter stands in for timestamps, so the reader's handling of a failed listing is what is tested and
  the planted reader acts on the same input. One run of five is unread, so the test sees which run is named.
- **"A shared run"** for the planted zero reader is that run: the planted reader reads 0 and the check passes it.
- **"A child of the run"** is the `child` key's process and every process it starts (`neighbour.mjs` under node, and
  its `gpu-neighbour`). "Reads what the machine read with none started": the machine is never quiet (the issue reads
  36% and 41% GPU use with nothing started), so the child's runs are held within 0.2 of the highest none-started run;
  a child drawing all the time counted as another's adds at least 0.5 (the outside reading's floor).
- **"Counts every process"** is read as every process but the reading one's own: counting the run's own process too
  would also move the none-started reading, so the test compares each program with its own none-started run.
- **"A quarter of the time"** is duty 0.25 as `neighbour.mjs` paces it; criterion 1 asks for its readings, not a value.
- **The line.** The draft 0.05 is the owner's to move; 0.30 is over any line the tests allow and 0.01 under it.

Not tested: the perf lane's judge taking the same reading for a GPU-time task (no criterion names a value for it), a
budget window's record of GPU seconds used under no grant, the design sentences, a GPU other than Apple's, and the
shipped build's refusal of `stub_others` and `child`.
