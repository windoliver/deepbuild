# #103's timing criterion, redrafted blind under #4609's rule

One criterion: `#103.84a93fb7`, "Budgets, on the reference Mac in the local preflight, compared with the merge base:
wiring a composition at install takes under 100 ms, and a reading crossing an edge adds under 1 ms".

## What I read

The issue (#103), #4609's body, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` "How we know version 0 works"
(Dogfooding, Wrong programs, Criteria to tests), `docs/parallel-proof.md` sections 7 and 12a, `scripts/benchmark.mjs`
(`judgeLimit`, `fingerprint`, `references`, `idleMark` / `idleSince`, `measureOnce`), `scripts/budget-tasks.mjs`,
`tests/acceptance/1832/README.md` (the line form), `benchmarks/composition.mjs` with its tasks
`benchmarks/tasks/0121-composition-wire.json` and `0122-composition-edge-read.json`,
`packages/extension-host/src/compose.ts` and the install, `wireCheck` and `readUse` paths of `host.ts`, and for
conventions `tests/acceptance/139/`, `365/`, `1636/`, `1406-redraft-4689/` and `1830-redraft-4609/`.

## Run

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/103-redraft-4688/
```

The folder runs alone and `budgets.test.ts` is timed (`lane.json`).

## Tests

Both in `budgets.test.ts`, each named with `#103.84a93fb7`:

1. **Wiring at install, under 100 ms.** A fresh hub (record, asks, supervisor, trust, extension host in a temp folder)
   gets the two providers of `benchmarks/composition.mjs` (`ext.prices.prices@1`, `ext.ci.status@1`), installed,
   checked and loaded. One run then installs users, each with a typed use of both providers, as the bench's `wire`
   mode does. A run installs at least 20 users and goes on until it has lasted 400 ms (at most the 200 made). The
   reading is the run's time over its installs: ms per install, each install type-checking and wiring two edges.
2. **A reading crossing an edge, under 1 ms.** A hub with both providers and one user loaded. The user's own action
   reads `ext.prices.prices@1` through its edge in a loop. One run calls it with 1,000 reads at a time until the run
   has lasted 400 ms. The reading is the run's time over its reads: ms per read.

Each test: one warm-up run, then five runs, judged by `judgeLimit` imported from `scripts/benchmark.mjs` with
`{ limit, runs, fingerprint, loads, idle }`. `idle` is `idleSince(idleMark())` over each run; `loads` is the
one-minute load read at each run's start and end. Each run's reading, idle and loads are printed.

## Readings where the issue leaves a choice

- **"Adds".** I time the whole read through the edge from inside the user (the user's call, the host's `readUse`, the
  provider's answer). What the edge adds is at most that, so this is the stricter reading.
- **"Wiring a composition at install".** The whole `install` of a piece with two typed uses: the type check, the
  wiring and the rest of the install. The wiring is part of it, so this is the stricter reading. I take the mean over
  the run's installs. The hub grows by one piece with each install, which makes later installs no cheaper.
- **Run length.** A single install or read takes well under the 100 ms the idle counters need, so each run is
  enlarged: installs repeat to at least 20 and 400 ms, reads go in batches of 1,000 until 400 ms. A run of 200
  installs that ends before 100 ms gets null idle and reads INCONCLUSIVE.
- **"Compared with the merge base".** By `docs/parallel-proof.md` 12a, the merge-base comparison is the perf lane's
  and the budget window's, through the tasks of `benchmarks/budgets.json`. Each test first checks its task is there:
  `composition-wire` runs `node benchmarks/composition.mjs wire`, `composition-edge-read` runs `... edge-read`, each
  with a margin. These tests judge the issue's own limits. They do not require the task to list this criterion in
  `criteria`: at the base it doesn't, and the window then leaves the criterion unmeasured, which is the window's rule,
  not this test's.

## The load pinned

Each test replaces `os.loadavg` in its own process with one that reads the machine's core count plus 7.25, and calls
`module.syncBuiltinESMExports()`. `os.cpus()` stays real, so `idleSince` reads the cores' real ticks. The loads given
to the judge are always above the core count. A judge that decides by the load can't pass.

## Outcomes

- PASS from the judge passes.
- FAIL fails at an assertion whose message starts `FAIL`.
- BLOCKED from the judge, a provider that won't load, or a load reading other than the planted one throws.
- Off a fit reference Mac (not one of `references`, not on mains, Low Power Mode on, thermal state not nominal, no
  macOS build), checked before any work and again at judging, the test skips with a reason starting `INCONCLUSIVE`.
  It does the same when any run's idle is null or under 1000.
- On a fit reference Mac with every run's idle at 1000 or more, anything but PASS fails at an assertion starting
  `FAIL`. INCONCLUSIVE there means the judge read something other than idle.

Expected on a fit reference Mac: both PASS, readings well under 100 ms per install and 1 ms per read.

## The twin

`twins/decides-by-load/lines.json` (named for `#103.84a93fb7` in `twins.json`) replaces the three lines in
`judgeLimit` that read `idle` (from `if (!Array.isArray(idle) ...` to `else off.push(...idle.flatMap(...))`) with
lines that read `loads`: a run whose load at its start or end is at or above `cpus().length` is loaded, and `idle`
is ignored. Its `find` matches once in the base's file, and the twinned file passes `node --check`. Under it both
tests read INCONCLUSIVE beside the planted load. On a fit reference Mac with a core or more idle, each fails at its
assertion. Off one, they skip as INCONCLUSIVE, as they do on the right program.

## Not shown here

- I ran no test. I couldn't tell how fast an install or a read is on the reference Mac, which is why each run lasts
  at least 400 ms.
- The record check reads the task files and nothing else; whether the perf lane or a window ran them isn't read.
