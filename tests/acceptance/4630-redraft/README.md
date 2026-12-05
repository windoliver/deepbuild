# Acceptance tests for #4630, criteria 1 and 2 (blind redraft)

A blind redraft of two criteria of issue #4630 ("A GPU time counts only when other processes left the GPU alone"):
`#4630.e123e510` (criterion 1, the three ways on a reference Mac) and `#4630.195516f0` (criterion 2, the run's own
tree). Written from the issue, the design sections it links (canvas primitives: Frame budget, Meter and degrade ladder;
technical design: Numbers version 0 has to hold), the first blind draft `tests/acceptance/4630/` at 59bcfd5fd (base
`9ed09eace` plus that draft) and the measured facts below, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## Why the redraft

The owner chose a redraft after the first draft's `beside.test.mjs` and `tree.test.mjs` failed for reasons in their
setup. Measured on Mac17,10 on 2026-12-05 at a load of 175 to 240 on 18 cores, of the machine and of macOS's
per-client GPU accounting (each `IOAccelerator` client's `AppUsage` `accumulatedGPUTime` in ioreg, the reading the
issue names: "as the sampler reads a process's GPU time"), not of any implementation:

1. The first draft's `neighbour.mjs` at duty 1 doesn't keep the GPU busy. It answers about 12.5 `tick` calls a second,
   each 21.5 ms of GPU by its own timestamps, so the GPU is busy about 0.25 of the time; its own ioreg client reads
   0.29, and 0.11 to 0.15 beside a frame-budget run. Most of each round trip (about 80 ms) is CPU-side work per line:
   each `tick` builds its pipeline and sizes itself with up to eight waited trial submissions.
2. ioreg's per-client time under-credits long submissions: 200 ms `tick`s (0.39 of the GPU by their timestamps) were
   credited 0.05. Ten 20 ms ticks a line: 0.31 by timestamps, 0.17 by ioreg. One 20 ms tick a line: 0.25 and 0.29.
3. With the display awake, WindowServer's own ioreg GPU time rises when another process draws hard, a child of the
   run included: by about 0.3 of the run beside a busy child. With the display asleep WindowServer draws nothing and
   a run with nothing started reads 0.
4. The first draft's readings: the top outside command was WindowServer in every `tree.test.mjs` way, and
   `gpu-neighbour` only in the display-asleep `beside.test.mjs` way; beside duty 1 the shares were 0.11 to 0.15 there,
   and 0.27 to 0.55 outside the tree in `tree.test.mjs`; the child way read 0.37 to 0.45 against 0.09 to 0.17 with none
   started.

This job's own probes, display awake, load 235 to 240, with `neighbour.m` below:

5. Alone for ten seconds, the drawer at duty 1 read 0.46 to 0.48 by ioreg, and 0.36 to 0.60 over other buffer sizes
   and depths, with WindowServer at 0.16 to 0.39 beside it; at duty 0.25 it read 0.12 to 0.13.
6. ioreg's per-client times add up to the GPU's time slices, not to work: beside a frame-budget run of the base build
   (the showpiece at 2,048 × 2,048) every client together read 0.97 to 0.99 of each 5 s, the run's own process 0.38 to
   0.50, the drawer 0.19 to 0.41 and WindowServer 0.14 to 0.20, and the run's p95 went from 1.4 ms to 45 ms. With
   nothing started every client together read 0.13 to 0.26. So a process that draws all the time keeps the GPU busy,
   but its own share is what's left after the run and the window server, never the whole.
7. Spreading the drawer over four command queues made ioreg credit it in bursts (0 for 25 s, then 0.51), so the drawer
   keeps one queue.
8. In one run beside the drawer (base build): every client together 0.93 at the lowest 5 s, outside the run 0.62 at the
   lowest 5 s, and over the whole run WindowServer 0.385, the drawer 0.213.

## What changes from the first draft

- **The drawer.** `neighbour.m` replaces `neighbour.mjs`: a Metal compute program, built by `clang` into a temporary
  folder as `gpu-neighbour` (`clang -fobjc-arc -O2 -framework Foundation -framework Metal`). It compiles its kernel
  once and keeps one command queue. At duty 1 it keeps four command buffers in flight, each resized toward 8 ms of GPU
  by the last one's own GPU start and end, so the GPU always has its work queued and no submission is long (fact 2).
  At a duty under 1 it submits one buffer, waits for it and sleeps its GPU time × (1 − duty) ÷ duty. It prints
  `drawing` after its first buffer completes and exits on SIGTERM or after its lifetime. Its GPU client's name is
  `gpu-neighbour`, which no other process has.
- **The drawer is shown drawing all the time, by ioreg.** Each real run is `deep-gpu run` spawned without blocking,
  while the test lists every GPU client from ioreg as `gpuClients` in `scripts/throttle.mjs` does (each
  `IOAccelerator` client's `accumulatedGPUTime`, by its creator's pid and name), once before the run, about every
  second through it and once after. From the listings it takes every 5 s window (a timed run's length) while both the
  run's own process and the drawer hold a client. As fact 6 shows, ioreg credits time slices, so "draws all the time"
  is read as the GPU it keeps busy: every client together at least 0.9 (`GPU_BUSY`) in every window, against 0.13 to
  0.26 with nothing started. Below that the test ends `INCONCLUSIVE: … this is not a pass` with the readings.
- **The issue's 0.5 is held only where the outside used it.** Since the run's own work takes slices (fact 6), the tests
  that hold every run's `gpu_others` to at least 0.5 first need the processes outside the run's tree to have used at
  least 0.55 (`OUTSIDE_FLOOR`) of every window, as ioreg counts them; 0.55, not 0.5, so a run whose 5 s doesn't line
  up with the test's windows still reads 0.5. Below that: INCONCLUSIVE, naming the outside commands. Criterion 1 also
  needs the drawer to be the outside command that used the most over the run (else INCONCLUSIVE, naming the one that
  did), so "naming that process's command" is the drawer's.
- **Fact 3.** The issue says a child "reads what the machine read with none started". The test reads what the
  machine read: the share of every process outside the run's tree (every client but the run's own process and the
  child drawer) over the none-started run and over the child run. When the machine read more than 0.15 more beside
  the child, as WindowServer does with the display awake, what it read with none started can't be had and the test
  ends INCONCLUSIVE naming both readings. Only when it read the same is the child run's `gpu_others` compared with the
  none-started run's. The child must also have used at least 0.3 of every window (`CHILD_SEEN`), so a reader that
  counts it would read above the 0.15 allowed. With the display awake WindowServer also outdraws the drawer (fact 8),
  so criterion 1 reads INCONCLUSIVE there too. Run with the display asleep (below) for a verdict.
- Every reading line also carries `ioreg`: the drawer's lowest 5 s share, every client's (`busy`), the outside's
  lowest 5 s share and over the whole run (`outside_call`), and the four outside commands that used the most, so the
  readings criterion 1 asks to be posted on the issue come with what ioreg saw.

## The surface under test

Unchanged from the first draft's README: `frame_budget`'s `limits.gpu.runs[i].gpu_others`, `limits.gpu.others
{line, shared, unread}` with `shared[].{run, gpu_others, command}`, the Result's `verdict`, the test-meter key `child`
(`[program, ...args]`: the run starts it as its own child before its warm-up, waits for its first stdout line, and
after the fifth timed run sends it SIGTERM and waits) and the planted `reader_counts_every_process`. `stub_others` is
not used here. No surface is added. The child is now `[<tmp>/gpu-neighbour, "1", "900"]`, a program the run starts
directly. `helpers.mjs` imports the first draft's `useBuild`, `useOut`, `showpiece`, `frameBudgetCall`, `gpuLimitOf`,
`sharesOf` and `requireReferenceMac` from `../4630/helpers.mjs`, unchanged.

## Criteria to tests

| ID | Tests, what each asserts, and the wrong programs | Replaces |
|---|---|---|
| `#4630.e123e510` | `beside.test.mjs`: on a reference Mac, the showpiece's real run (2,048 × 2,048, five 5 s runs) with nothing started, beside the drawer at duty 0.25, and at duty 1, in that order; every run's `gpu_others` read (not null), each way printed. Beside duty 1, once the drawer is shown drawing all the time, the outside used 0.55 and the drawer is the top outside command: every run's `gpu_others` ≥ 0.5, the GPU limit and the check INCONCLUSIVE, `others.shared` runs 1–5, each `command` holding `gpu-neighbour`. No wrong program is named; the base, which reads no `gpu_others`, is its twin | the first draft's `beside.test.mjs` |
| `#4630.195516f0` | `tree.test.mjs`: the drawer at duty 1 started by the test outside the run's tree, shown drawing all the time, the outside having used 0.55: every run ≥ 0.5. The drawer started by the run as `child`, shown drawing all the time, the machine reading the same: no child run's `gpu_others` above the highest none-started run's by more than 0.15. `--planted reader_counts_every_process` under the same conditions fails that comparison | the first draft's `tree.test.mjs` |

`twins.json` maps each ID to its planted names. The first draft's `judged.test.mjs` and `unread.test.mjs` stand.

## Run them

```sh
pmset displaysleepnow; PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node --test --test-concurrency=1 tests/acceptance/4630-redraft/*.test.mjs
```

Each file builds `sh scripts/lease cargo build --locked --bin deep-gpu --features test-meter` once (the first draft's
`useBuild`, into `target/` or `CARGO_TARGET_DIR`) and `neighbour.m` with `clang`, and fails if either fails. Off a
reference Mac each test is INCONCLUSIVE. The display has to stay asleep for the whole run: nothing may touch the
keyboard or the mouse. With it awake the drawer's share or the machine's reading moves, and the tests read
INCONCLUSIVE with the reason, not PASS. `lane.json` runs the folder alone: both files draw on the GPU and read every
other process's GPU time.

BASE-FAILURE.txt is this folder's run at 59bcfd5fd.
