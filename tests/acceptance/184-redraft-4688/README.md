# #184, blind redraft under #4609: the playtest budgets

A blind redraft of two of #184's budget criteria, written to the timing rule #4609 sets: a run counts by the cores it
left idle, and the one-minute load decides nothing.

## What I read

- The issue body of #184, the issue body of #4609 and the two criteria's text with their IDs.
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md`, `AGENTS.md`, `GLOSSARY.md`.
- Source: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
  `benchmarks/canvas-judge.mjs` (`judgeFloor`, `FLOORS`), `benchmarks/canvas.mjs` and `benchmarks/playtest.mjs` (the
  `playtest-maze` and `playtest-throughput` tasks), `benchmarks/tasks/0159-playtest-maze.json` and
  `0160-playtest-throughput.json`, `scripts/budget-tasks.mjs`, `packages/checks/playtest/run.ts` and its fixtures,
  `crates/deep-replica/src/deep_drive.rs` and `src/drive/play.rs` (the `test-renders-unkept-frames` feature),
  `scripts/lanes-lists.mjs`, `scripts/comment-ratchet.mjs`, and other suites' conventions (`tests/acceptance/1832/README.md`
  for the line form, `3503-redraft2-5f4bd902`, `556`, `4609`, `1830-redraft-4609`).

## How to run

On a Mac with the Rust toolchain, from the repository root:

```
npx vitest run tests/acceptance/184-redraft-4688
```

The file builds, with cargo and `--locked`, the release `deep-drive` with the feature `test-renders-unkept-frames` (the
planted replica; its binary is copied to a temp folder), then the clean release `deep-drive` again, so
`target/release/deep-drive` is the clean one when the file ends, and the release `deep-logic`. A planted binary equal
byte for byte to the clean one is BLOCKED.

## The tests

Both are in `budgets.test.ts`, run one after the other in one file so no two timings overlap.

| Test | Expected values |
| --- | --- |
| `#184.0bdc1a84` | `benchmarks/budgets.json` holds the task `playtest-maze` naming `#184.0bdc1a84`, with `maze_40_runs_s: 300` and `idle_work: 0`. The maze played on a release replica with no bot spends, at every step, the fuel `deep-logic`'s own bake of it spends: 0 steps differ, over the same number of steps. Five readings after a warm-up, each a playtest of the clean maze through the playtest's own runner (`runPlaytest`) on two release replicas, 5 route-bot runs and 5 policy runs of 120 s, each run replayed without its bot, that passes with `testsRun` 10: `judgeLimit` with limit 75 s reads PASS. |
| `#184.694b8a04` | `benchmarks/budgets.json` holds `playtest-throughput` naming `#184.694b8a04` with `fixture_realtime_x: 50`, and the budget judge holds that target as a floor. Five readings after a warm-up, each 4 seeded runs (seed `hash(184, i)`) of the 120 s maze by the policy on four release replicas, each run then played again from its track with no bot to the same final full-state hash and the same checkpoint hashes; the reading is 4 × 120 s over the batch's seconds. `judgeFloor` (which judges through `judgeLimit`) at 50 reads PASS. The same on the planted replica, which renders every frame it doesn't keep: every reading under 50, the floor reads FAIL, and its reason names the runs that fell under it (`run <n>` or `all five runs`). |

## Timing, as #4609 sets it

- Every reading is a batch of whole 120 s plays, seconds long, so each run's `idle` (from `idleMark()` before it and
  `idleSince(mark)` after it) is read; none is near 100 ms.
- The load is pinned: `helpers.ts` replaces `os.loadavg` with a one-minute load of twice the cores plus 8 and calls
  `syncBuiltinESMExports()` before it imports `scripts/benchmark.mjs`, in the vitest process where `judgeLimit`
  decides. Each reading's `loads` come from that pinned reading; `os.cpus()` is left real, so `idle` is the kernel's.
- Every `judgeLimit` call gives `loads` and `idle`. The one call made only to ask whether this machine can judge
  (limit 1, five readings of 0, the run's fingerprint) gives loads of 0 and idle of one core, so it asks about the
  machine alone; whether each run left a core idle is read from the readings themselves.
- PASS passes, FAIL fails. INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more fails the test
  (the judge read the load). INCONCLUSIVE otherwise (off the reference Macs, on battery, Low Power Mode, a run with
  under one core idle) skips with a message starting `INCONCLUSIVE`. Off macOS both tests skip as INCONCLUSIVE before
  any build: the replica's play mode runs on macOS only.

## The wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs` so `judgeLimit` calls a run loaded when its load at
start or end is at or above `cpus().length`, and ignores `idle`. With the load pinned above the cores, both clean
budgets read INCONCLUSIVE on a fit reference Mac with idle cores, and each test fails at its `expect` on the verdict.

## My readings where the issue leaves a choice, and what is not tested

- **Scaled readings (a deviation, stated plainly).** A warm-up and five readings of the full workloads (40 maze runs
  and replays, up to 300 s each; 20 rate runs and replays, up to 48 s each, clean and planted) cannot fit the lane's
  18 minutes. So each maze reading is a quarter of the playtest (5 runs a bot, 10 runs and their replays) held to a
  quarter of the limit, 75 s, the same rate on the same two replicas; and each rate reading is 4 runs, one a replica,
  held to the same 50× floor, a rate that doesn't depend on the batch's size beyond the pool's tail. The full
  workloads stay the perf lane's `playtest-maze` and `playtest-throughput` tasks, whose records these tests check.
- **"Naming the run"** for the planted replica: the failing floor verdict names the runs that fell under it, by number
  or as all five.
- **Not tested here:** the merge-base comparison and "measured in the scheduled budget window" (the perf lane and the
  budget window run those; the merge base has no play mode), and "the PR says `Part of #184` until that window closes
  the issue", a rule for the PR, not a behavior of the program.
- **Wall time.** On a reference Mac with a warm release target: the planted build recompiles `deep-replica` only (a
  feature of its own), then the clean build re-links; at the speeds the limits allow the readings take at most about
  7.5 min (maze) plus 1 min (clean rate) plus the planted rate, which is slower by design. At the limits themselves the
  folder can run past 18 minutes; the readings at the speeds the budgets expect leave it well under.
