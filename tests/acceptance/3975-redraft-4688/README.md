# #3975 blind redraft (#4688): the worker_buffers budget, judged on idle cores

Blind redraft of #3975's timing criterion under #4609's rule. The draft saw only the issue (#3975), #4609, #212, the
criterion text, and the base export of `main` at 8bb1ff2e8: `docs/technical-design.md`, `docs/parallel-proof.md` (12a),
`AGENTS.md`, `GLOSSARY.md`, `scripts/benchmark.mjs`, `benchmarks/step-blocks.mjs`, `crates/deep-logic` (the `--verdict`
flag, the bake reply's `host` and each step's `wall_ns`, `sync_ns`, `synced_pages`), and other suites' conventions
(`tests/acceptance/212*`, `4291-redraft2-merge-base`, `262-redraft-1830`, `1832`'s line form). Nothing of #3975's own
test folders.

## Run

```
npx vitest run tests/acceptance/3975-redraft-4688/
```

It runs alone (`lane.json`): it builds the release `deep-logic` and times it.

## The criterion

| ID | Test | Expected |
|---|---|---|
| `#3975.8bce6a80` | `budgets.test.ts` | On #212's 8,000-agent fixture with 8 blocks, on a fit reference Mac: worker_buffers on 4 threads over one_instance wall time at most 0.5 (judgeLimit PASS on limit 0.5), and dirty-page sync under 0.2 ms per step (judgeLimit PASS on limit 0.2, each run under 0.2) |

## What it does

1. Pins the one-minute load: `os.loadavg` answers `2 x cores + 1` and `syncBuiltinESMExports()` runs before
   `scripts/benchmark.mjs` is imported; `os.cpus()` stays real, so `idleMark`/`idleSince` read the kernel's counters.
2. Asks the judge whether this machine can judge now: `judgeLimit` on five runs of 0 against 1, with loads of 0 and
   every core idle, both given. Anything but PASS (not a reference Mac, on battery, Low Power Mode, thermal state)
   skips with `INCONCLUSIVE: ...` before any build.
3. Builds `cargo build --locked --release -p deep-logic --bin deep-logic` and runs `target/release/deep-logic
   --verdict <form>` with one `bake` line: #212's fixture piece as `benchmarks/step-blocks.mjs` builds it (the `steer`
   program from `tests/acceptance/212/programs.json`, checked against `fixtures/steer.wat`, read as data), 660 steps,
   `threads` 1 for one_instance and 4 for worker_buffers.
4. One run is both bakes. Each checks that the bake ran the form and thread count asked for (`host`), 600 timed steps
   after 60 warm-up, a wall time on every step, a sync time and one synced count per worker on every worker_buffers
   step, and the same step hashes in both forms (so both timed the same work). A run's readings: the sum of
   worker_buffers' `wall_ns` over the sum of one_instance's (the ratio), and worker_buffers' summed `sync_ns` / 600 in
   ms (sync per step).
5. One warm-up run, then five runs, each between `idleMark()` and `idleSince(mark)`, with the (pinned) load read at its
   start and end. Each judgeLimit call gives `limit`, `runs`, `fingerprint`, `loads` and `idle`.
6. FAIL fails. On the fit machine with every run's idle at 1000 or more, a verdict that calls the runs off the
   reference Macs (`a reading, not a budget result: ...`) fails: the judge read the load. Any other verdict but PASS
   (a run with idle under 1000 or unread, or five runs that straddle the limit within the judge's margin) skips with
   `INCONCLUSIVE by the judge's own word, not a pass: ...`. PASS passes, and each run's sync must also be under 0.2,
   not at it.

## Run length

Each run is two bakes of 660 steps of the 8,000-agent fixture, each in its own process; at the base's recorded
0.7-0.8 ms per step that is about a second of stepping plus two wasm compiles, ten times the 100 ms the counters
resolve.

## Time

Release build of deep-logic (warm: seconds; cold: bounded at 12 minutes), then six runs of two bakes, about half a
minute, and one fingerprint. The test is bounded at 17 minutes.

## Twin

`twins/decides-by-load/lines.json` replaces `judgeLimit`'s three `idle` lines in `scripts/benchmark.mjs` with a check of
`loads`: INCONCLUSIVE when a run's load at its start or end is at or above `cpus().length`, `idle` ignored. Under it,
on a fit reference Mac with a core idle over every run, the pinned load reads every run loaded, both verdicts read
INCONCLUSIVE off the reference Macs, and the test fails at its assertion that the judge decides there. The fitness probe gives loads of 0, so
it still passes under the twin.

## Readings where the issue leaves a choice

- "Wall time" is the summed per-step wall time (`wall_ns`, step to join) over the 600 timed steps, not the process's
  time, which holds start-up and the wasm compile; "0.5x" is that sum's ratio, judged at limit 0.5.
- "Under 0.2 ms/step" is the mean sync per step over the 600 steps, judged at limit 0.2 and each run strictly under.
- The form is chosen by `--verdict`, so the budget is timed whatever verdict `benchmarks/step-blocks.json` stores.
- "Under load recorded as a reading": a run that left under one core idle is not a result; it skips as INCONCLUSIVE
  with its readings, and the one-minute load is kept beside them, deciding nothing.

## Not covered

- Off a fit reference Mac the test only skips; the twin can be shown failing only on one.
- "Publish thread counts once the benchmark clears the bar" and the stored record are scope, not this criterion.
