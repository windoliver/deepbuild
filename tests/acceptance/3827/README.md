# Acceptance tests for #3827: an installed package that sits idle holds no process

Written first, blind, from issue #3827 (its account, Scope, the design line it adds, its six acceptance criteria and
Proof), the design sections it links and the base commit `931f2087f` (origin/main when this job started), by a job
that never saw an implementation; none exists at the base, and no other worktree, branch, pull request or session was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- **The issue**, saved for this job, and the issues it names, for the words it cites: #1788 (the lifecycle tally),
  #2698 (the instruments), #2677 (the rows it sits beside), #2617, #3504 and #6. A criterion's ID is the first 8 hex
  digits of the SHA-256 of its text, trimmed, white space collapsed, `- [ ] ` dropped (`scripts/budget-window.mjs`,
  `criterionId`); every test's name starts with the IDs of the criteria it serves.
- **The design**: Extension API (TypeScript, in-process) and Numbers version 0 has to hold (Every task carries its own
  budgets, The reference Macs), as `node scripts/design-section.mjs --issue 3827` prints them. AGENTS.md and
  CONTRIBUTING.md.
- **The base, for surfaces and conventions only**: `packages/extension-host/src/host.ts` (`start`, `sandboxed`,
  `unload`, `tick`, the load results it keeps), `host-api.ts`, `host-types.ts`, `jobs.ts` and `runtime/deep.mjs`;
  `packages/supervisor/src/types.ts`; `packages/hub/src/core.ts` (how the hub opens its host, `test.clock`),
  `channels.ts` (the hub reads each channel's `receive` once a second), `jobs.ts` (a job's run and its output
  checks) and `paths.ts`; the 14 packages' `deepbuild.json` and `index.ts`; `benchmarks/process-reader.mjs`,
  `hub.mjs`, `extension-host.mjs` and `budgets.json`; `scripts/lanes.mjs`, `lanes-lists.mjs`, `proof-runs.mjs`
  (`twinOverlay`, how a test fails at its assertion) and `wait-ratchet.mjs`; the suites `66`, `348`, `349`, `350`
  (a host driven in process, with real sandboxed packages and a set clock), `65`, `1580`, `3569` (shipped packages
  in a hub), `2698`, `2646`, `2674`, `824` (rows and readings), `3347` (a criterion that waits on an open issue) and
  `3697` (twins). Nothing is imported from another suite.

## Run them

macOS; Node 24 first on `PATH`; `npm ci` and `npm run build --workspaces` once (the supervisor's native helper is
`packages/supervisor/dist/helper`; the tests import the packages' sources).

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3827 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3827/tsconfig.json
```

One file at a time is the same command with the file's name last. A `--root` run leaves Vitest's cache in
`tests/acceptance/3827/node_modules/.vite`; delete it.

- **How long.** On the base, at a 1-minute load of 78 to 215 on 18 cores: `idle.test.ts` 79 to 100 s, `wake.test.ts`
  51 to 53 s, `registered.test.ts` 36 to 40 s, `wake-budget.test.ts` 18 to 20 s, about 3.5 minutes in all. A base run
  waits 15 s, nine times, for processes that never end; a program that passes doesn't, and took 40 s, 9 s, 15 s and
  3 s at a load near 290.
- **One at a time.** `lane.json` puts the folder in `alone`: every file opens the supervisor, which reads the
  system's one sandbox log stream. `wake-budget.test.ts` is its timed file and `idle.test.ts` its slow one. The
  tests need a shell that may start the supervisor's sandbox.
- **Safety.** Every folder is under `/tmp/dh3827-*` (a Unix socket's path must fit in 104 bytes), removed after its
  file. `HOME` and `XDG_CACHE_HOME` are in that folder for the test's process and every child, and the caller's
  `DEEP_*`, `CLAUDE*`, `CODEX*` and `AI_AGENT` are dropped. No secret store is read and no call leaves 127.0.0.1.
  Every process is stopped by closing the host that started it, and one that is left is stopped by its PID.
- **The run's record.** Each reading is printed (`#3827 reading at a 1-minute load of …`) and written to
  `<tmp>/deep-3827-proof/` (the system's temporary folder): `loaded.json`, `five-idle-minutes.json`,
  `ten-idle-minutes.json` and `wake.json`.

Nothing missing passes (invariant 2): a setup that can't install a package throws `BLOCKED:`, a footprint the reader
can't take throws `INCONCLUSIVE:`, naming it, and neither reads as a pass or a skip.

## The world

**The hub is its extension host, opened in the test's process**, on a real record, asks core, supervisor and project
trust, with `release: []`, as `packages/hub/src/core.ts` opens it and as `benchmarks/extension-host.mjs` and the
suites of #66, #348, #349 and #350 do. Packages are installed as `deep install` installs them (`install`, `check`,
`load`, `builtBy: null`), so each runs sandboxed, in a process of its own that the supervisor started.

A real `deep hub run` was not used, though the base does give one a clock (`DEEP_HUB_TEST_CLOCK_STEPS=1` and the
socket's `test.clock {advance_ms}`, which the host's `now` follows): a hub refuses to start in a checkout with no
`deep-hook` built, and this job may not run cargo. A redraft on a machine with `deep-hook`, `deep-show` and the two
model hosts could drive `deep install` and `test.clock` and assume no more than this suite does.

**Three stand-ins, each at a boundary the criteria don't reach:**

| What | Stand-in | Why |
|---|---|---|
| The model hosts of `jobs/bakes` and `jobs/speech` (`host/host.py`, on 127.0.0.1:8719 and :8720) | An HTTP server on a free port of 127.0.0.1 that answers every call `{"outputs":{}}`. The two packages are installed from a copy whose manifest names that address for each tool's `host`, its `digest` set again; nothing else in them changes | Their tools qualify at install by one call to their host, whose answer no fixture reads (`expect: {}`); the fixed ports are another session's on a shared machine |
| The hub's canvas core, which qualifies `jobs/encode`'s tools at install | `canvas: async () => ({ outcome: 'qualified' })` | It is `deep-show`, a cargo build |
| The OS secret store and the network | A store in memory, and an HTTP client that refuses every call | No test makes a source call |

The other 12 packages are installed from `packages/` as they are. The two sources are granted their own host
(`gmail.googleapis.com`, `api.linear.app`), as you approve it at an install.

**Time.** One clock, moved only by the test, is the `now` of the record, the asks core, the supervisor and the host.
`idle(hub, minutes)` moves it a minute at a time to `minutes` and one second past the last call, delivery or job
(a package's load is its first), and calls the host's `tick()` at each step, as the tests beside the host do. No test
sleeps: the five minutes, ten minutes and the hour take milliseconds. After the clock is at the idle time the tests
look every 100 ms, calling `tick()`, until the processes that should end have ended, for at most 15 s.

**A package's process** is a process the host started through its supervisor whose working folder holds that
package's `deepbuild.json`, as `sandboxed` starts it (`cwd` its run folder). The suite hands the host its
supervisor behind a pass-through that notes each start's run, PID and that manifest's ID, and changes nothing. A
process runs while `ps` lists its PID with the start time it had, not as a zombie. A job tool's own run and a
conformance run are told apart by their folder and by having ended.

**The reading** is this suite's own, taken with #2698's reader (`readSinceStart` of
`benchmarks/process-reader.mjs`, the footprint by the kernel's counter, its helper built into the test's own
cache folder): for each package installed, its process's footprint, or `asleep` when the host lists it as loaded
and it has no process. The sum is over the processes that run.

**The fixture `fixtures/quiet`** (`acceptance/quiet`) is a sandboxed package that holds nothing open: one action
`ext.quiet.echo` (`{say}` in, `{said, letters}` out), one `deep.on('session.start')` handler that keeps what it
heard in memory, and one check kind `ext.quiet.report` whose one failure message is `{pid, heard}`, the probe of
#348's suite. It is in the small worlds only: the idle hub holds the 14 shipped packages and nothing else.

## How the issue is read where it leaves a choice

1. **Which of the 14 hold something open.** The two sources: each manifest names a stream source (`sources[].variant:
   "stream"`). The four channels: each registers a channel with `receive`, the read through which the hub hears your
   answers (`packages/hub/src/channels.ts` calls it at least once a second for a channel you turned on), which is the
   issue's "channel that listens". The eight job packages hold nothing open: their manifests name job kinds, tools
   and check kinds, which do work only when called. So 6 keep a process and 8 sleep, the issue's "most have nothing
   to wait for". The base's channel manifests say nothing of a channel; how a manifest says one listens is the
   implementer's, and the tests read only what the process table shows.
2. **"The reading"** (criterion 1) and **"recorded on the merge base and on the change"** (criterion 5) are read
   with the issue's Proof: "On the merge base every one of the 14 packages keeps its process … The footprints are
   read with the instruments of #2698." The reading is the proof run's, taken by these tests with that reader and
   kept in the run's record. On the merge base it is the run in `BASE-FAILURE.txt`, and the before lane takes it
   again in every proof, since each tagged test fails there with the reading in its message; on the change it is
   the passing run's.
3. **"Falls by at least the footprint of every package that holds nothing open."** Both readings are taken on the
   same hub in one run: as loaded, when all 14 run, which is what the merge base keeps through the idle time, and at
   ten idle minutes. The fall is asked to be at least what the 8 held as loaded, less 5% of what the other 6 held:
   #2698 holds its reader's footprint to 5%, and a process's footprint moved by up to 400,000 bytes between two
   readings here. The smallest package holds 14.5 MB, so one left running fails by three times the allowance.
4. **"A row beside #2677's."** #2677 makes each of its criteria a target of a task in `benchmarks/budgets.json`;
   none of its tasks is in the base. The row is a task there whose `criteria` list holds `#3827.7ed4f5d1` and whose
   `command` runs a file of the checkout. The suite doesn't run that task: the perf lane and the budget windows run
   every task on both sides and keep its record, and what its report holds is the implementer's.
5. **"Five idle minutes"** counts from a package's last call, delivery or job, and its load is its first. At four
   idle minutes every package still has its process.
6. **"A call, a delivery or a job."** A call is an action call (`callAction`). A delivery is an event handed to a
   `deep.on` handler (`deliver(events)`, the method the host's wire names `deliver`); none of the 8 shipped packages
   that sleep takes one, so the fixture does. A job is a job kind's run as `packages/hub/src/jobs.ts` makes one
   through the host: `jobParams`, `runJobTool`, then the kind's output check through `runCheck`. The tool's own run
   is outside the issue; the output check is what reaches the package.
7. **"The bytes a package that never slept gives"** are the answers the same package gave to the same call, delivery
   and job right after its load, before the clock had moved, as JSON text: the action's result; what the handler
   heard of the one event delivered; the job's outputs by SHA-256 and its output check's result. A package's memory
   doesn't outlive a sleep, so each answer is one that rests on nothing kept between calls.
8. **"Within 1 s on a reference Mac. Under load this is a reading."** Five sleeps, each ended by one action call,
   timed from the call to its answer. On a reference Mac (`crates/deep-show/reference-macs.json`) on mains power,
   Low Power Mode off, thermal state nominal and a 1-minute load at most half the cores, the design's rule judges
   them: all five within 1 s passes, all five past it by more than the margin (the larger of 5% and their spread)
   fails, anything else is `INCONCLUSIVE:`. Anywhere else the five readings and the load are printed and the test
   throws `INCONCLUSIVE:`, never a pass and never a fail. A delivery's and a job's time are not judged: a job's is
   mostly its tool's own run.
9. **"Stays listed"** is the host's own lists: `loaded()`, `checks()`, `actions()`, `hooks()` and `jobs()`.
   **"Nothing is registered twice"**: after ten sleeps and starts each list holds each row as often as before the
   first sleep, ten processes were started for each package and one runs.
10. **"Over an hour with no call"**: sixty one-minute steps with `tick()` at each and nothing else asked of the host.
    A holder was never ended when the process it had at its load still runs, the record holds no `process.ended`
    for that process's run, and no other process was started for it.

## Surfaces assumed (each is yours to meet, or to dispute)

The issue names no call for any of this. Everything the tests reach is in the base but the tally; what is assumed is
how the base's surfaces behave once a package can sleep.

| # | Surface | What the tests take it to do |
|---|---|---|
| 1 | `ExtensionHostOptions.now` and `ExtensionHost.tick()` | A package's idle time is counted on `now`, and its process is ended by a `tick()` (the hub's timer) once `now` is five minutes past its last call, delivery or job, within 15 s of real time |
| 2 | `supervisor.start(spec)` | A sleeping package's process is started again through the supervisor the host was opened with, with `spec.cwd` a folder that holds the package's `deepbuild.json`, one process a start |
| 3 | `ExtensionHost.loaded()` | Still lists a sleeping package, `status: 'loaded'`. Any field that says it sleeps is yours; the tests read none |
| 4 | `checks()`, `actions()`, `hooks()`, `jobs()` | List what a sleeping package registered exactly as while it ran, without starting it |
| 5 | `callAction(call)`, `deliver(events)`, `runCheck(kind, spec, ctx)` | Each, for a sleeping package, starts it and resolves with what the package answers, as for one that runs. `runJobTool` is not asked to start anything |
| 6 | `benchmarks/budgets.json` | One task or more whose `criteria` hold `#3827.7ed4f5d1`, with a `command` of strings of which one names a file of the checkout by its path from the root |
| 7 | #1788's tally | See below |

**#1788's tally** (criterion 3's second clause) is not in the base: no file under `packages/` keeps one. That clause
has a test of its own, which throws `BLOCKED:` naming it until the extension host has a function `tally`, and reads
it from then on. From #1788's words alone ("a tally the host keeps", "by package and version", "one count for each
slot", "and beside them … the processes under its run token", read "before a move and after it"): the test calls
`host.tally()` with no argument, awaits it, and reads what it gives as JSON. Every number in it is a count, named by
the keys above it and by the text values beside it. The counts whose names hold the package's ID are that package's;
of those, the ones whose names hold `process` are its processes. While the package runs, some count of what it
registered is above 0. While it sleeps, every count of what it registered is what it was, and every count of its
processes is 0. A tally in another shape needs a redraft of this one test.

## Criteria to tests

| Criterion | File, test | What it holds |
|---|---|---|
| 1 `#3827.a40dfadf`, first sentence | `idle.test.ts`: after five idle minutes with no call a process is left for each of the 6 … | The 14 installed, each listed with one process. At 4 idle minutes all 14 still run. At 5, no process for any of the 8 job packages and one for each of the 4 channels and 2 sources |
| 1, second sentence | `idle.test.ts`: the reading at five idle minutes lists every one of the 14 … | Every package is still listed as loaded; none has two processes; the 8 are asleep and no other; each of the 6 has a footprint in bytes above 0 by #2698's reader |
| 2 `#3827.94b368ff`, a call | `wake.test.ts`: a call for a sleeping package … | `ext.quiet.echo` answered right after load; the package asleep 5 idle minutes later; the same call answered with the same JSON text; exactly one process started for it, and it runs |
| 2, a delivery | `wake.test.ts`: a delivery for a sleeping package … | One `session.start` delivered right after load and heard once; asleep; the same event delivered starts one process, that process answers afterwards, and it heard the same bytes, once |
| 2, a job | `wake.test.ts`: a job for a sleeping package … | `score.render` on its qualification fixture right after load, its output check passed; `deepbuild/score` asleep; the same job gives the same outputs by SHA-256 and the same check result, and one process of the package was started |
| 2, within 1 s | `wake-budget.test.ts` | Reading 8 above |
| 3 `#3827.78d2044d`, stays listed | `registered.test.ts`: what a sleeping package registered stays listed … (also tagged `#3827.71ed2410`) | With `acceptance/quiet` and `deepbuild/score` asleep, the five lists hold the rows they held as loaded (two check kinds, an action offered, a handler's event kind, a job kind and its tool, two packages loaded), and reading them started neither |
| 3, the tally | `registered.test.ts`: the lifecycle tally of #1788 … | `BLOCKED:` until a tally is in the checkout; then as above |
| 3, ten sleeps and starts | `registered.test.ts`: nothing is registered twice … | Ten rounds: both asleep, then an action call and a check run answered by the packages' own code. Afterwards the five lists are as loaded, 10 processes were started for each package and 1 runs |
| 4 `#3827.00fa5c84` | `idle.test.ts`: a package that holds a stream source or a listening channel open keeps its process over an hour … (also tagged `#3827.71ed2410`) | Reading 10 above, for the 2 sources and the 4 channels |
| 5 `#3827.7ed4f5d1`, the footprint | `idle.test.ts`: the summed footprint … at ten idle minutes has fallen … | Reading 3 above |
| 5, the row | `idle.test.ts`: the summed footprint … is a row … | Reading 4 above |
| 6 `#3827.71ed2410` | The two tests tagged with it | Below |

## Wrong programs

Each is the work with one fault. The merge base is a wrong program for every test of criteria 1, 2, 3 and 5: it ends
no idle package. Criterion 4 holds on the base by its nature, so its test passes there and proves itself only on its
planted host. The five below were each run here on a throwaway guess at the change, kept outside the checkout and
deleted.

| Criterion | The wrong program | The test that fails, and what its message names |
|---|---|---|
| 1 | A host that ends an idle package by unloading it, as a package you disable is: its process ends and `loaded()` no longer lists it | `the reading at five idle minutes …`: "the host no longer lists" and the 8 packages. The first test of criterion 1 passes on it |
| 2 | A host where only a check run starts a sleeping package: an action call and a delivery treat it as not loaded | `a call for a sleeping package …`: the refusal it answered beside the answer the package gave before it slept. `a delivery for a sleeping package …`: "started 0 processes" |
| 3 (the issue's) | A host that drops a sleeping package's registrations: `checks()`, `actions()` and `hooks()` leave out what it registered while it sleeps | `what a sleeping package registered stays listed …`: each row no longer listed, by list and name |
| 4 (the issue's) | A host that ends a package holding a feed: one whose manifest names a stream source sleeps as the others do | `a package that holds a stream source or a listening channel open keeps its process …`: `deepbuild/gmail` and `deepbuild/linear`, the PID that is gone and the `process.ended` of its run |
| 5 | A host whose tick starts every sleeping package again once it has slept five minutes | `the summed footprint … has fallen …`: both sums, the fall and what the 8 held. Both tests of criterion 1 pass on it |

**Twins.** Once the work exists, the implementer adds `twins/<name>/lines.json` for the two hosts the issue plants,
and `twins.json`. Criterion 6 has no test of its own: its ID is in the names of criterion 4's test and of criterion
3's first test, so `twins.json` lists both twins under `#3827.71ed2410`, the feed twin under `#3827.00fa5c84` and the
registrations twin under `#3827.78d2044d`, and each of the two tests is proven where it fails at its assertion on its
twin. Criterion 4's test fails on nothing else, so its twin must apply.

## On the base

`BASE-FAILURE.txt` is this job's run at the base. Of 12 tests, 10 fail at an assertion of this suite, 1 throws
`BLOCKED:` (the tally) and 1 passes (criterion 4). Every test of criterion 2 and the two others of criterion 3 fail
at one assertion, `sleeps` in `helpers.ts`: the package still has its process five idle minutes after its last call.

## Not covered, and not run

- **Not run against the work.** No implementation was read. That the tests can pass was seen only on a throwaway
  wrapper around the base's host, in which a sleep was `disable` and a start `load`.
- **The row's task is not run**, and its report's shape is not asked (reading 4).
- **The design line** the issue adds to `docs/technical-design.md` has no test: it is a docs edit, for diff review.
- **A real hub process**, `deep install` and `test.clock`: see The world. So nothing here reads the hub's socket,
  `deep doctor` or the app.
- **A channel turned on in `channels.json`**, which the hub reads once a second, and a work source switched on over
  a scope: both keep being called, so neither is idle. The hour with no call is on packages nothing calls.
- **What ends holding**: a channel or a source that stops holding what it held (criterion 4 says only "while it
  holds it").
- **A delivery's and a job's time** against the 1 s (reading 8).
- **Linux**: the reader gives no footprint off macOS, so the two readings throw `INCONCLUSIVE:` there.
- The timing test's reading on this machine, a reference Mac under load, was `INCONCLUSIVE:` on the guess, as it
  should be; its pass and fail branches were not reached.

## Files

| File | What it holds |
|---|---|
| `helpers.ts` | The world, the clock, the process table, the reading, the lists, the calls, the timing gate, the tally's reader, the row |
| `idle.test.ts` | Criteria 1, 4, 5 and 6 on the 14 shipped packages |
| `wake.test.ts` | Criterion 2's call, delivery and job |
| `wake-budget.test.ts` | Criterion 2's 1 s |
| `registered.test.ts` | Criteria 3 and 6 |
| `fixtures/quiet/` | The fixture package; `index.ts.fixture` is renamed in its copy |
| `lane.json`, `tsconfig.json` | The folder runs alone; the type check |
| `BASE-FAILURE.txt` | The run at the base |
