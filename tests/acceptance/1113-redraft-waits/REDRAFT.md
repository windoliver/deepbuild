# #1113, blind redraft: each caller's grant wait

This folder redrafts the three tests of `tests/acceptance/1113/waits.test.mjs` from #1113's criteria, the design and the
base alone: the measured run's in `waits.test.mjs`, the lane command's and the `affected.mjs` job's in
`callers.test.mjs`. The original suite and its helpers are not edited.

## Inputs

- Issue #1113 (`gh issue view 1113 --comments`; it has no comments).
- The design section it links: `docs/parallel-proof.md#6-scheduling-a-per-machine-throttle-table`, through
  `node scripts/design-section.mjs`, and in it the grant-wait table ("A measured run's top-level timed | 60 min").
- `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`.
- The base, main's head `54bc07b37395d86b594d32e5cd3c090a753640f3`: `scripts/throttle.mjs` (`folder`, `grantable`,
  `acquire`, the `granted` log entry), `scripts/preflight.mjs`, `scripts/perf.mjs`, `scripts/lease`,
  `scripts/lanes-lists.mjs`, and `tests/acceptance/1113/` and `tests/acceptance/1113-redraft-3296/` for their helpers.
- For `callers.test.mjs`, drafted by a second blind job from the same issue, section and base: the grant-wait table's
  rows "A lane command, and a cargo test's `-- --list` | 30 min", "An `affected.mjs` run, once for its binaries' build
  grant, where one has to be compiled, and once for its test grant | 30 min each" and "A job of an admitted run, for
  its turn | no limit", the class table ("build ... The default for an unlisted command"; "test ... `node --test`, and
  an `affected.mjs` run's admission") and the paragraph on how an `affected.mjs` run queues; at the base
  `scripts/lanes.mjs` (`checks`, `runLanes`, `throttleClass`, `grantWait`), `scripts/affected.mjs` (`run`, `queued`,
  `prepare`), `scripts/throttle.mjs` (`folder`, `acquire`, `grantable`, the `granted` and `passed` log entries),
  `scripts/lease` and `scripts/proof-runs.mjs` (`childEnv`).

## What it replaces

| Original (path › test) | Criterion | Replaced by |
|---|---|---|
| `tests/acceptance/1113/waits.test.mjs` › #1113.a0183037 a measured run's top-level timed waits up to 60 minutes: preflight, and perf started by hand | #1113.a0183037, "Each caller's grant wait matches the section 6 table" | `waits.test.mjs` › the same title |
| `tests/acceptance/1113/waits.test.mjs` › #1113.a0183037 a lane command waits up to 30 minutes for its grant, as build for an unlisted command | #1113.a0183037, "Each caller's grant wait matches the section 6 table" | `callers.test.mjs` › the same title |
| `tests/acceptance/1113/waits.test.mjs` › #1113.a0183037 an affected.mjs job waits up to 30 minutes for its grant, its node --test block as test | #1113.a0183037, "Each caller's grant wait matches the section 6 table" | `callers.test.mjs` › the same title |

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

## How the criterion is read for a lane command and an `affected.mjs` job (`callers.test.mjs`)

Both read the wait where the measured run's test does: the `wait`, in minutes, of the throttle log's `granted` entry
for a top-level grant. Neither needs the load faked: a build and a test admission are decided without the load
(section 6, Builds on the pool and Admission), so both run under the host's real load.

- **A lane command.** The scene runs the `corpus` lane of `lanes.mjs`'s `checks` through `runLanes`, as `checks.mjs`
  runs lanes, in a scratch repository (`scratchRepo` from `tests/acceptance/1113/helpers.mjs`) whose
  `scripts/corpus.mjs` is a stub that notes the `DEEP_THROTTLE` it runs under. `node scripts/corpus.mjs check` is no
  vitest block and no `node --test`, so it is an unlisted command, which the class table makes `build`. The test
  expects `{ status: 0, topLevel: [{ class: 'build', wait: 30 }], commandRanUnder: 'its top-level grant' }`: the
  lane passes, the log holds exactly one top-level grant, a build one whose wait is 30, and the stub ran under it.
  The lease script's own `build` request passes through on that grant and adds no top-level grant.
- **An `affected.mjs` job.** The table gives the run's test grant 30 minutes and a job of an admitted run no limit for
  its turn; the job's own request passes through on the run's grant. So the scene runs `node scripts/affected.mjs
  tests/grant-probe.test.mjs` in a scratch repository (`filledRepo` from `tests/acceptance/1113-redraft-3296/helpers.mjs`,
  with stub `npm` and `cargo` and `node_modules` linked, plus a probe added to its one commit). The probe notes its
  `DEEP_THROTTLE` and the PIDs of its ancestors, so the job's own throttle request is told from the run's lint jobs'
  (which the change also selects) as the outermost request on the probe's chain that passed through the run's grant.
  The test expects `{ topLevel: [{ class: 'test', wait: 30 }], jobAskedAs: 'test', probeRanUnder: "the run's grant" }`:
  the run made exactly one top-level grant, a test one whose wait is 30; the `node --test` job asked as `test`; and the
  probe ran under the run's grant. The run's own verdict is not read: in the scratch repository its lint jobs fail
  for want of the repository's other files, which says nothing about the waits.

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

Runs of `callers.test.mjs`, same shape and host. The mutants ran in a throwaway `git archive HEAD` extract under the
session's scratch folder, with `node_modules` linked from the worktree, the built `packages/*/dist` folders copied from
it and the two new files copied in; one mutant at a time, each reverted before the next, and the extract was deleted
afterwards.

| # | Program | UTC start | UTC end | Load start | Load end | Result |
|---|---|---|---|---|---|---|
| 5 | the base `54bc07b37`, a first draft of the file | 2026-11-30T00:35:15Z | 2026-11-30T00:35:22Z | 47.19 | 47.82 | lane: pass; affected: fail, the draft's own fault: it read the first request passed through the run's grant, which was a lint job's (`build`), not the probe's job |
| 6 | the base `54bc07b37`, the file as it stands | 2026-11-30T00:35:49Z | 2026-11-30T00:36:05Z | 46.79 | 55.06 | both pass, 1.3 s and 14.3 s |
| 7 | mutant: `lanes.mjs` `grantWait` `['--wait', '20']` | 2026-11-30T00:36:27Z | 2026-11-30T00:36:44Z | 61.40 | 71.33 | lane fails at its assertion: `wait: 20` for 30; affected passes |
| 8 | mutant: `lanes.mjs` `throttleClass` returns `test` for an unlisted command | 2026-11-30T00:36:49Z | 2026-11-30T00:37:01Z | 70.02 | 67.05 | lane fails at its assertion: `class: 'test'` for `'build'`; affected passes |
| 9 | mutant: `affected.mjs` `queued` asks with `DEEP_TEST_GRANT_WAIT ?? '20'` | 2026-11-30T00:37:08Z | 2026-11-30T00:37:15Z | 68.49 | 61.31 | affected fails at its assertion: `wait: 20` for 30; lane passes |
| 10 | mutant: `affected.mjs` `run` asks `build` for a `node` job (`/^vitest/` in place of `/^(?:vitest\|node)/`) | 2026-11-30T00:37:21Z | 2026-11-30T00:37:30Z | 57.68 | 54.19 | affected fails at its assertion: `jobAskedAs: 'build'` for `'test'`; lane passes |
| 11 | mutant: `affected.mjs` `run` gives each job `--wait 20` | 2026-11-30T00:37:37Z | 2026-11-30T00:37:47Z | 54.26 | 49.70 | both pass: not caught (see gaps) |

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
- `callers.test.mjs`: a job's own `--wait` is not read (run 11). Inside an admitted run the job's request passes through
  on the run's grant and then waits for a turn with no limit (section 6's table), so its own wait never bounds
  anything and the log carries none; the 30 minutes the test reads for an `affected.mjs` job is the run's test grant,
  the one grant its job waits on. The binaries' build grant (the table's other 30 minutes) is not reached: the probe
  needs no binary, so the run asks for none.
- `callers.test.mjs`: the probe lists its ancestors with `ps -o ppid=`, which it assumes on the PATH (as `throttle.mjs`
  does). It assumes the job's throttle request is logged before the lease script's, as at the base, where the lease
  runs under the job's throttle.
- `callers.test.mjs` reads the lane wait through the `corpus` lane only; other lanes' commands go through the same
  `runLanes` call. A cargo test's `-- --list` (the same table row) is not read.
- `callers.test.mjs` was not run on a Mac. Run 5 failed on the test's own draft, not on load or the program; it was
  fixed before run 6, not rerun to green on an unchanged file.
