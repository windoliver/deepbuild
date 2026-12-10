# Acceptance tests for #4609: a timing run is called loaded by the cores the machine left idle during it

Written blind at the base `5aee25592` from issue #4609, its design sections (`node scripts/design-section.mjs --issue
4609`), AGENTS.md and GLOSSARY.md. The base code was read for surfaces only: `scripts/benchmark.mjs` (`measureOnce`,
`judgeLimit`), `scripts/loads-lint.mjs`, `scripts/throttle.mjs` (the CLI, a test's own table, `DEEP_THROTTLE_TABLE`,
`DEEP_THROTTLE_ASIDE_MIN`, the log's `aside` entry), and `packages/gate/src/index.ts` (`setAsideUnderLoad`,
`runTiming`). No implementation of #4609 existed. The implementer doesn't edit these files; a dispute goes to a blind
redraft.

## Run

```sh
node --test --test-reporter=spec tests/acceptance/4609/counters.test.mjs
node --test --test-reporter=spec tests/acceptance/4609/judge.test.mjs
node --test --test-reporter=spec tests/acceptance/4609/unread.test.mjs
node --test --test-reporter=spec tests/acceptance/4609/spin.test.mjs
node --test --test-reporter=spec tests/acceptance/4609/timed.test.mjs
npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4609/gate.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4609/tsconfig.json
```

macOS or Linux. `spin.test.mjs` (6 s) and `timed.test.mjs` (about 50 s) spin one thread per core at the lowest
priority, for 3 s and 16 s, so `lane.json` runs the folder alone and marks both files timed, `timed.test.mjs` slow too.
The spinner is stopped by its own PID at the test's end. The throttle runs on a table in a temporary folder of the
test's own (`DEEP_THROTTLE_TABLE`, `HOME` and `TMPDIR` there); `~/.deepbuild/throttle/` is never read or written.
Every request is its own process group, stopped by that group's PID.

## SURFACE

Where the issue leaves a shape open, these are the choices. Each is the smallest one the issue's wording gives.

- **`measureOnce(command, cwd, stream, timeoutMs, follow)`** returns `idle` beside `loadStart` and `loadEnd`: the cores'
  worth of CPU time the machine left idle from the run's start to its end, in thousandths of a core, from `os.cpus()`
  ticks read at the start and at the end as `ticks()` reads them. When the counters can't be read (`os.cpus()` gives no
  core) or the run is under 100 ms, `idle` is `null` or missing, never a number.
- **`judgeLimit({ limit, runs, fingerprint, loads, idle })`**: `idle` is an array of five numbers, one per run, in the
  same order as `runs`, each thousandths of a core. A run whose `idle` is under 1000 makes the result `INCONCLUSIVE`,
  whatever `loads` reads, and `reason` names the run as `run <n>` (1-based) and its `idle` (as `800` or `0.8`). `loads`
  no longer decides (a load of 200 on any machine still PASSes or FAILs). No `idle`, or one entry that isn't a finite
  number of at least 0, reads `INCONCLUSIVE` with `reason` holding `cores weren't read` (or `cores were not read`).
- **`node scripts/loads-lint.mjs --root <dir>`** fails a `judgeLimit` call whose object gives `loads` and no `idle`, with
  a line starting `FAIL loads: <path>:<line>:` that names `idle`, exit 1; a call giving both prints `PASS loads`.
- **`setAsideUnderLoad(idle, setAsideBefore, plant?)`** from `@deepbuild/gate`'s entry: true when `idle` is a number under
  1000 and no run was set aside before; false for `null`, for 1000 or more, after one set aside, and under the plant
  `counts-run-under-load`. The load and the cores leave its arguments.
- **`runTiming(check, machine)`**: `machine` gains `idle(): number | null`, read once after each failed run, over that
  run; `machine.load()` and `machine.cores` stay. Each record in `runs` keeps `idle` and `load` beside `under_load`,
  `outcome` and `output`, for every failed run, the set-aside one included.
- **`node scripts/throttle.mjs timed --wait <min> -- <command>`**: a drained top-level timed request reads the cores idle
  over five seconds from `os.cpus()` ticks and starts when half the cores or more were idle, whatever `os.loadavg()`
  reads; otherwise it waits and stands aside after `DEEP_THROTTLE_ASIDE_MIN` (its `aside` log entry with its `pid`) as
  today, and ends `INCONCLUSIVE no grant` with exit 3 at its wait.

## Planted counters

`plants/counters.mjs`, loaded with `NODE_OPTIONS=--import`, replaces `node:os` in the child it runs in, for every
module that child imports: `os.loadavg()` answers `PLANT_4609_LOAD`; `os.cpus()` answers `PLANT_4609_CORES` cores whose
idle share of the ticks is `PLANT_4609_IDLE` cores, ticking with the clock; `availableParallelism()` the same cores.
`PLANT_4609_COUNTERS=unreadable` makes `os.cpus()` answer no core; `real` leaves the counters the machine's and pins only
the load. It is the boundary the tests stand in for: the kernel. No shipped program reads these variables.

## Criteria, tests and planted programs

| ID | Criterion (short) | Tests | Planted program that fails it |
|---|---|---|---|
| `#4609.61c4fb8c` | 0.5 cores idle reads loaded beside load 0.5; 1.5 idle reads not loaded beside load 200 | `counters.test.mjs`: a real `measureOnce` of `sleep 0.3` under planted counters on 4 cores; its `idle` is 500 / 1500 within 20; `judgeLimit` on five such runs reads INCONCLUSIVE / PASS | `plants/judges.mjs` `judgeReadingTheLoad`: hands `judgeLimit` an `idle` made from the load (cores minus load); the twin test shows it fails, naming the run by its idle and load |
| `#4609.24741421` | Threads spinning on every core for 3 s: the run's `idle` is under one core, reads loaded | `spin.test.mjs`: `measureOnce` of `sleep 1` on the real counters inside the spin | `readingTakenOnceAfterTheRun`: the `idle` taken once after the run from the one-minute load (pinned at 1); the twin test shows it reads not loaded and fails |
| `#4609.604af528` | `judgeLimit`: PASS / FAIL with two cores idle whatever the load; INCONCLUSIVE naming run and `idle`; no `idle` INCONCLUSIVE; the loads lint fails it | `judge.test.mjs`: four tests, the lint on a scratch checkout holding `fixtures/no-idle.mjs.txt` and `fixtures/with-idle.mjs.txt` as a suite | The base (every test fails at an assertion) |
| `#4609.f14909bb` | The gate sets aside on `idle`, reruns alone once, that run decides; one core idle counts as failed beside load 200; both runs keep `idle` and load; `counts-run-under-load` still fails | `gate.test.ts`: three tests on `runTiming` and `setAsideUnderLoad` | The hub's plant `counts-run-under-load`, passed to `setAsideUnderLoad`: its test shows the set-aside test fails under it |
| `#4609.52979fc8` | Half the cores idle over 5 s: a drained top-level timed request starts at load above the cores; spinning threads: it waits, stands aside after its bound | `timed.test.mjs`: planted 8 cores, 4 idle, load 16; then real counters with every core spinning and a pinned load of twice the cores | `plants/waits-on-load.mjs`: a throttle that waits on `os.loadavg()` against `os.cpus()`; the twin test shows it holds the request and fails, naming it by its throttle pid |
| `#4609.cbe83654` | Counters unreadable, and a 20 ms run: INCONCLUSIVE saying the cores weren't read; the gate counts the failed run as with no load reading | `unread.test.mjs` (unreadable counters; `sleep 0.02`, held under 100 ms) and the last test of `gate.test.ts` (`idle()` answers `null`: three counted failures, none set aside) | `readerAnsweringEveryCoreIdle`: answers every core idle when the reading isn't a number; the twin test shows it passes the run and fails |

The planted programs are test code in `plants/`, run by a twin test beside each criterion's test, as #4611 first did.
There is no `twins.json`: a twin is kept as `lines.json` edits of the change's files, and this job can't see the
change's lines; every criterion test already fails on the merge base at its assertion, which proves it there.

## Readings where the issue leaves a choice

1. "Two cores idle" is `idle` 2000 per run. "Under one core" is under 1000; 1000 is not loaded.
2. "Naming the run" is `run <n>`, 1-based, as the runs are given.
3. "As it counts one with no load reading today": `runTiming` today counts a failed run with no reading as failed. The
   gate test reads `idle()` `null` as that: three counted failures, none set aside, `idle` kept as `null`.
4. The 20 ms run is `sleep 0.02` through `measureOnce`; its time is asserted under 100 ms, so a slow spawn fails loudly.
5. "Half the cores idle over five seconds" is planted as half of each core's ticks idle for the whole wait.

## Not covered here

- The design edits (Scope's seventh bullet) and the redrafts of #1555's and #1830's suites (eighth): those are review
  and proposal work, not behavior a test here can see.
- `scripts/affected.mjs` and `scripts/main-watch.mjs`, which the issue names as readers but no criterion names.
- The Proof's day-long table on the reference Mac.
- Linux: every file was run on macOS only.
