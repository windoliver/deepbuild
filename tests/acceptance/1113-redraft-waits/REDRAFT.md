# #1113, blind redraft: a measured run's top-level timed wait

This folder redrafts one test of `tests/acceptance/1113/waits.test.mjs` from #1113's criteria, the design and the base
alone. The original suite and its helpers are not edited.

## Inputs

- Issue #1113 (`gh issue view 1113 --comments`; it has no comments).
- The design section it links: `docs/parallel-proof.md#6-scheduling-a-per-machine-throttle-table`, through
  `node scripts/design-section.mjs`, and in it the grant-wait table ("A measured run's top-level timed | 60 min").
- `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`.
- The base, main's head `54bc07b37395d86b594d32e5cd3c090a753640f3`: `scripts/throttle.mjs` (`folder`, `grantable`,
  `acquire`, the `granted` log entry), `scripts/preflight.mjs`, `scripts/perf.mjs`, `scripts/lease`,
  `scripts/lanes-lists.mjs`, and `tests/acceptance/1113/` and `tests/acceptance/1113-redraft-3296/` for their helpers.

## What it replaces

| Original (path › test) | Criterion | Replaced by |
|---|---|---|
| `tests/acceptance/1113/waits.test.mjs` › #1113.a0183037 a measured run's top-level timed waits up to 60 minutes: preflight, and perf started by hand | #1113.a0183037, "Each caller's grant wait matches the section 6 table" | `waits.test.mjs` › the same title |

The other two tests of the original file (the lane command's 30 minutes, an `affected.mjs` job's 30 minutes) are not
redrafted here.

## How the criterion is read

Section 6's table gives "A measured run's top-level timed" a 60-minute grant wait, and the issue names `preflight.mjs`
and `perf.mjs` as the measured runs that claim `timed`. A request's wait is read where the base writes it: the
throttle log's `granted` entry for a top-level grant carries `wait` in minutes. So the test runs a preflight, then a
perf started by hand (`node scripts/perf.mjs '<passing observation>'`, as the original), each as a top-level process,
and expects each to have made exactly one top-level `timed` grant whose `wait` is 60:
`{ preflight: [60], perf: [60] }`. Preflight's own perf child passes through on preflight's grant and makes none.
None, or more than one, or another number, fails; a run that never gets its grant has `[]` and fails.

### The scene

- `sandbox` and `launch` from `tests/acceptance/1113/helpers.mjs`, unchanged: a HOME of the test's own, so inside
  `node --test` the table and its log are that HOME's `.deepbuild/throttle/`, never the machine's.
- `filledRepo` from `tests/acceptance/1113-redraft-3296/helpers.mjs`, unchanged: a scratch git repository with the
  base's `scripts/`, a stub `scripts/checks.mjs`, stub `npm` and `cargo`, and one stand-in test per unit-lane command,
  so the preflight's fill keeps a result for every file and the preflight goes on to ask for `timed`. With the
  original's `measuredRepo` the base's preflight never asks for `timed` (that folder's REDRAFT.md says why).
- `underQuietLoad` (`helpers.mjs` here): on Linux each measured run starts as
  `bwrap --dev-bind / / --ro-bind <sandbox>/loadavg /proc/loadavg <argv>`, the file reading `0.00 0.00 0.00 1/1 1`.
  The base grants a top-level `timed` only at a 1-minute load under the cores (`grantable`,
  `request.nested || loadavg()[0] < cpus().length`), and that reading is the kernel's, which a test's table can't
  name (`DEEP_THROTTLE_READINGS` feeds test and build admissions only). On a host loaded past its cores, as this one
  was through every run (83 to 105 on 20 cores), the original's preflight waits its whole 60 minutes and then has no
  grant to read a wait from. The load is a boundary the program doesn't own, so it is the one thing replaced; uid,
  pids, HOME and every file stay the machine's. Making the request nested instead, as other redrafts do, would no
  longer be the top-level request the criterion names. Elsewhere (macOS) the argv runs as it is, under the machine's
  real load.

## Runs

Each run: `systemd-run --user --scope -q -p TasksMax=4096 -p MemoryMax=8G -p MemoryHigh=7G /usr/bin/taskset -c 8-11
node --test --test-reporter=spec <file>`, one at a time, on the shared Linux host (20 cores, node v24.22.0). The
mutants ran in a throwaway `git archive HEAD` extract with `node_modules` linked from the worktree and this folder
copied in; the extract was deleted afterwards.

| # | Program | UTC start | UTC end | Load start | Load end | Result |
|---|---|---|---|---|---|---|
| 1 | the base `54bc07b37` | 2026-11-30T00:24:37Z | 2026-11-30T00:24:55Z | 83.52 | 93.43 | pass, 17.8 s |
| 2 | mutant: `preflight.mjs` `acquire('timed', { wait: 45 })` and `perf.mjs` `throttle?.acquire('timed', { wait: 45 })` | 2026-11-30T00:25:15Z | 2026-11-30T00:25:32Z | 99.31 | 101.26 | fails at the assertion: actual `{ preflight: [45], perf: [45] }` |
| 3 | mutant: preflight's wait 45 only | 2026-11-30T00:25:46Z | 2026-11-30T00:26:03Z | 105.24 | 102.51 | fails at the assertion: actual `{ preflight: [45], perf: [60] }` |
| 4 | mutant: perf's wait 45 only | 2026-11-30T00:26:03Z | 2026-11-30T00:26:22Z | 102.51 | 102.18 | fails at the assertion: actual `{ preflight: [60], perf: [45] }` |

In run 2's dump the preflight's grant reads `"grant":"top-level", "load":0, "cores":20, "wait":45`, its perf child
logs `passed` through it, and perf by hand gets a top-level grant of its own.

## Gaps and assumptions

- The load is faked for the measured runs on Linux, so this test says nothing about the load gate itself (that is
  #1113.a4cc0a86's). It assumes `bwrap` is on the PATH and may bind over `/proc/loadavg` in a mount namespace without
  privilege, as it could on this host under the scope above, and that node reads `os.loadavg()` from
  `/proc/loadavg` (libuv does on Linux).
- On macOS it runs under the machine's real load, so there it passes only once the 1-minute load is under the cores
  within 60 minutes; it was not run on a Mac.
- The wait is read from the `granted` log entry only; a `timeout` entry also carries `wait`, but reaching it takes
  the full 60 minutes, so it is not read.
- The fill's unit lane ends `INCONCLUSIVE unit (platform)` on this host (no Mac reference list); the base's preflight
  goes on to ask for `timed` all the same, which is all this test reads.
- The original test was not run here; its failure on a loaded host is read from `throttle.mjs`'s load gate and
  `1113-redraft-3296/REDRAFT.md`, not shown.
