# Acceptance tests for #2125: series windows, served readings, schedules, work deliveries, project enters, close, canvas keys and ready() in the extension host

Written first, blind, from issue #2125, the design and base commit `91f756592ce521baf526015ce5dd0047ba37b5bd`, by a
job that never saw an implementation: no pull request, branch, worktree, transcript or note that might hold a fix was
read, and PR #2113, which the issue names, was not opened. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | File (tests) | What it requires |
|---|---|---|---|
| AC1 | `#2125.a28a46d1` | `ac1-series.test.ts` (1) | two values of minute 10:00 before a restart and one with as_of 10:00:59 landed after a tick at 10:01:01 make one 10:00 rollup: count 3, min 1, max 6, mean 3, last 6, closed once |
| AC2 | `#2125.9a27e74d` | `ac2-served.test.ts` (3) | `servedAt({ status: 'paused' }, schema)` is `{ status: 'unknown' }` when status is a `$ref` to an extensible enum of ok and unknown; a new field beside it is left out; inside a map's values a new field is left out and a new member reads unknown |
| AC3 | `#2125.6d971d6d` | `ac3-schedule.test.ts` (2) | a schedule registered at every 60 s, dropped and registered again at every 10 s: its next run is 10 s on; after a save and a restart it still runs every 10 s |
| AC4 | `#2125.e1638415` | `ac4-delivery.test.ts` (1) | 2,400 ticks 250 ms apart against a tracker answering 503: under 100 `work.delivery` events for the delivery, at least 3 tries, no gap shorter than the one before, the last longer than the first, still queued |
| AC5 | `#2125.0aceef43` | `ac5-project.test.ts` (2) | `enterProject` rejects naming the failing pack, `projectViews()` is empty and `loaded()` holds neither pack; after it, one enter that succeeds and one leave leave nobody in |
| AC6 | `#2125.ec950c98` | `ac6-close.test.ts` (1) | `close()` rejects, `loaded()` is empty and the second package's hosted terminal no longer runs |
| AC7 | `#2125.591e3955` | `ac7-canvas-keys.test.ts` (1) | the reader's result is `failed`, its failure naming a key its read returned |
| AC8 | `#2125.86c67cb2` | `ac8-ready.test.ts` (1) | `ready()` resolves, `load(p)` is loaded, `loaded()` holds p, and one process started for it |

The IDs are `scripts/proof-change.mjs`'s `criterionId` of each criterion's text in the live issue body. Each test's
name starts with `AC<n>` and its ID.

## What was read

- Issue #2125's body; `AGENTS.md`; `GLOSSARY.md`; the design's Blocks for plug-ins that do real work, Socket roles and
  contract versions, Building blocks, Dogfooding and Repo guards.
- At the base: `packages/extension-host/src` (`index.ts`, `host.ts`, `host-api.ts`, `host-types.ts`, `series.ts`,
  `compose.ts`, `schedules.ts`, `schedule-types.ts`, `work.ts`, `sources.ts`'s work fetch, `package-process.ts`,
  `terminals.ts`), `packages/extension-host/runtime/deep.mjs`, `packages/extension-host/test/{series,schedules,
  environment-handles,package}.ts`, the supervisor's `process.tracked` and `process.starting` events,
  `scripts/lanes-lists.mjs`, `scripts/lanes.mjs`, `scripts/alone-lint.mjs`, `scripts/wait-ratchet.mjs`, and suites
  `348/`, `989/`, `2062/`, `66/`, `67/`, `411/`, `3405/` for how they reach the host. No code is imported from another
  suite.

## The surface under test

`@deepbuild/extension-host`'s public entry (`packages/extension-host/src/index.ts`) for AC3 to AC8:
`openExtensionHost` with its `release`, `http`, `canvas`, `firstParty` and `record` options, and on the host `install`,
`check`, `load`, `loaded`, `ready`, `close`, `tick`, `idle`, `schedules`, `runs`, `resumeSchedule`, `addWorkSource`,
`setWorkRule`, `fix`, `deliverResult`, `deliveries`, `enterProject`, `leaveProject`, `projectViews`, `approve`,
`environment`, `runCheck`. The record is read through `@deepbuild/record`'s entry (`work.delivery`, `reading.rollup`
and `process.starting` events).

AC1 and AC2 name surfaces the entry doesn't export, and the tests reach them where the issue names them:
`SeriesStore` in `packages/extension-host/src/series.ts` ("a store opened with a timeoutOf") on the real record and
evidence store, and `servedAt` in `packages/extension-host/src/compose.ts`, as suite `3405/` does. No private field of
any class is read.

`world.ts` opens the real record, evidence store, asks core, supervisor, project trust and host on one controlled
clock, with the host's own 250 ms timer held so every tick is the test's; `packages.ts` writes the test packages to
temp folders under `/tmp/dh2125-*`. Sandboxed packages run in the platform sandbox through the supervisor; release
packages run in the hub.

## What the base already does

Everything each scenario needs runs at the base: packages install, pass their checks and load, schedules run, a work
source takes a task and queues a delivery, a project's packs load, an environment comes up, a hosted terminal starts,
a check run reads the canvas through the host's `canvas` option. Each test fails at its criterion's own assertion
(`BASE-FAILURE.txt`), never in its set-up; a set-up that doesn't hold throws an error starting `set-up:`.

## How each criterion is tested

- **AC1.** A first store whose `timeoutOf` answers undefined lands 1 and 2 in minute 10:00 with a 5 s timeout. A second
  store on the same record ticks at 10:00:30, which reopens the window; its `timeoutOf` answers undefined at that tick,
  as the host's does before the source's package is live, and 5 s from then on. It ticks at 10:01:01, lands 6 with
  as_of 10:00:59 and a 5 s timeout, and ticks at 10:01:06. The 10:00 rollup must hold count 3 and the minute must have
  closed once. A second store whose `timeoutOf` never answers can't know the timeout at the 10:01:01 tick, since a
  batch's event doesn't keep it, so that reading of the criterion can't pass on any program the Scope describes; the
  test follows What goes wrong today instead.
- **AC2.** `servedAt` on the issue's own schema and value; on the provider's later answer `{ status: 'paused', extra:
  1 }`; and on a map (`additionalProperties`) whose values hold a field added since and a `$ref` to the same enum.
- **AC3.** Package `test/timer` 1.0.0 registers `ext.timer.beat` every 60 s with a declared no-op and runs once at
  10:00:00; version 2.0.0, registering it every 10 s, is installed and loaded in the same host, which drops and
  registers it again. The clock moves on in 10 s steps to its next run, wherever a correct program puts it; the list's
  `next` must then be 10 s on, and the run after it 10 s later. "A later save" is `resumeSchedule`; the saved settings
  are read the way a user meets them, by a restart on the same home: six ticks 10 s apart must start at least five
  runs. The settings file's name and shape are the implementation's and aren't read.
- **AC4.** Package `test/tracker` registers a work source read through the hub's HTTP client, which the test answers:
  200 for the item, 503 for every comment. `fix` opens the task, a standing rule covers the delivery, `deliverResult`
  queues it, and the host ticks 2,400 times, 250 ms of the test clock apart. The owner's wait numbers aren't asserted:
  only tens, not thousands, and gaps that grow.
- **AC5.** A trusted project names `packs/board`, which registers a view, and `packs/stray`, which registers a check
  kind its manifest doesn't declare. The second test takes the failing pack out of `packs.json` after the failed
  enter, enters once and leaves once: a count the failed enter left behind keeps the view shown.
- **AC6.** Release packages `test/stage`, whose environment passes `environment@1`'s kit at install and whose `down`
  stops the real environment and then throws once a flag file exists, and `test/shell`, approved for run-as-you, whose
  check kind opens a hosted terminal. With the environment up and the flag written, `close()` runs. "The terminals
  closed" is read as the terminal's process no longer running. The first package's leases and run folder, which the
  Scope also names, aren't asserted: no public surface shows them.
- **AC7.** Release package `test/reader` holds two check kinds. The reader reads `door@1` and waits; the other kind's
  run starts and ends; the reader then reports passed with no evidence. The host's `canvas` option is a function the
  test gives, answering two content keys: the real canvas core needs a cargo build, and the criterion is about what
  the host keeps of a reply, not the core.
- **AC8.** A first host installs, checks and loads `test/late`, a sandboxed package, and records `env-local` 1.0.0 as
  the first-party version it saw. The restarted host is given `env-local` 1.1.0, so `ready()` reads the record before
  its loop, and a record store that holds that one read until the test lets go. `load(p)` and `ready()` are called in
  that order in one turn, the read is let go once `loaded()` lists p, and both finish.

## Running

    npx vitest run --root tests/acceptance/2125 --no-file-parallelism

`lane.json` runs the folder alone: it opens the supervisor and runs packages in the platform sandbox. Nothing is
timed against the wall clock, and no file waits a fixed time. The suite needs no built `dist` but
`packages/conformance/dist` (AC6's package loads the reference environment from it, as
`packages/extension-host/test/environment-handles.test.ts` does) and `packages/supervisor/dist/helper`.
