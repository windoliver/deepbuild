# Blind redraft of #124's budget criterion under #4609's rule

This folder holds one criterion of issue #124, `#124.b8efd107`: "Budgets, on the reference Mac in the local preflight,
compared with the merge base: a replica launches in under 2 s, an action's round trip takes under 50 ms plus its wait,
a 2,000-node snapshot under 20 ms, and a replica stays under 500 MB, with at most two per machine under a lease". It is
written blind as #4609 leaves the rule: a timing run is loaded when the cores the machine left idle over it (`idle`,
thousandths of a core) are under one core, whatever the one-minute load reads, and `judgeLimit` decides by `idle`.

## What I read

- issue #124's body, #4609's body and the criterion text with its ID;
- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`, "How we know version 0 works" (Dogfooding, Wrong programs,
  Failing on an assertion, Criteria to tests); `docs/parallel-proof.md` section 12a;
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `parsePeakRss`,
  `measureOnce`;
- `tests/acceptance/1832/README.md` (the line form of a twin), and for form only `../1830-redraft-4609/`,
  `../1555-redraft-4609/README.md`, `../1406-redraft-4689/README.md`, `../1427-redraft-1830/ac8-budget.live.test.ts`,
  `../556/ac05-budgets.test.ts`, `../1460/helpers.ts`, `../184/helpers.ts` (how a suite builds `deep-drive`), and a few
  fixture panels (`../1461/fixtures/panel`, `../3233/fixtures/*`, `../1491/fixtures/grid443`) for the panel API;
- the surfaces: `packages/hub/src/drive.ts` (the hub's `deep_drive`: one `deep-drive --out <dir>` process per launch,
  the checkout's debug build, at most two under the `replica` lease), `crates/deep-replica/src/deep_drive.rs` (the
  process's line protocol), `crates/deep-replica/src/drive/mod.rs` (launch's fields, `act`'s reply with `waited_ms`,
  `see`), `crates/deep-replica/src/snapshot.rs` and `crates/deep-replica/src/drive/memory.rs`, and
  `benchmarks/replica.mjs` (the perf lane's replica workloads, whose shape these runs follow).

Nothing is imported from another suite; the helpers are in `helpers.ts`. `judgeLimit`, `fingerprint`, `idleMark`,
`idleSince`, `references` and `parsePeakRss` are imported from `scripts/benchmark.mjs`, never copied.

## Run

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/124-redraft-4688 --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/124-redraft-4688/tsconfig.json
```

macOS, with Rust: the first test that runs builds `cargo build --locked -q -p deep-replica --bin deep-drive` (the
debug build the hub's `deep_drive` starts) and copies it to a temporary folder. Each replica runs with `HOME` in a
temporary folder, `DEEP_*` and `NODE_OPTIONS` unset. Processes are stopped only by their own PID. `lane.json` runs the
folder alone and lists `budgets.test.ts` as timed.

## Tests

All four are in `budgets.test.ts`, each tagged `#124.b8efd107`, each judged by `judgeLimit` on five runs after a
warm-up run, with `loads` (the one-minute load at each run's start and end) and `idle` (`idleMark()` before the run,
`idleSince(mark)` after).

| Test | One run | Reading | Limit |
|---|---|---|---|
| a replica launches in under 2 s | spawn `deep-drive`, wait for `{"ready": true}`, `launch` on `fixtures/panels/save-form`, its answer; then the process is ended (not timed) | ms from spawn to launch's answer | 2,000 ms |
| an action's round trip takes under 50 ms plus its wait | 50 clicks on `{role: button, name: Save}` in one launched replica | the mean over the 50 of (wall ms from writing the call to reading its reply) less the reply's `waited_ms` | 50 ms |
| a 2,000-node snapshot under 20 ms | 50 `see` calls over the window of `fixtures/panels/many-nodes` | the mean wall ms of a `see` | 20 ms |
| a replica stays under 500 MB, two at once | two replicas started together, each under `/usr/bin/time -l`: launch on `many-nodes`, 10 clicks and 10 `see`, one screenshot, end | the larger of the two peak resident sizes, `parsePeakRss` | 500,000,000 bytes |

Each test also asserts what makes its reading mean something: every click's reply says `delivered` and gives
`waited_ms`, the panel draws `Saved <n>` for every click made, and the snapshot's tree holds at least 2,000 nodes
(fewer is BLOCKED: no 2,000-node snapshot was timed). Every run's reading, its idle and its loads, and the judge's
verdict, are printed to the console.

### Outcomes

- Off a fit reference Mac (not one of `references` by model, chip and memory, not on mains power, Low Power Mode on,
  thermal state not nominal, or no macOS build), the test is skipped with a reason starting `INCONCLUSIVE`, before
  anything is built. Off macOS too.
- Any run whose `idle` is under 1000 or null: skipped, `INCONCLUSIVE: ...`, with the runs.
- `judgeLimit` PASS: passes. FAIL: fails at `expect(verdict.status, 'FAIL ...').toBe('PASS')`. BLOCKED: throws
  `BLOCKED: ...`. INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more: fails at the same
  assertion, its message starting `FAIL ... judgeLimit read INCONCLUSIVE`.
- A build that fails, a replica that refuses a call or never answers, a launch with no handle: `BLOCKED`, thrown.

### The planted load

`helpers.ts`, on load, sets `os.loadavg` to answer the cores plus 7.25 and calls `module.syncBuiltinESMExports()`, in
the test's own process, where `scripts/benchmark.mjs` and the loads given to the judge read it. `os.cpus()` stays real,
so `idleSince` reads the kernel's real ticks. Every load given to `judgeLimit` is above the core count, so a judge that
decides by the load can never pass. A test whose process still reads a load at or below the cores is BLOCKED.

## Wrong program

`twins/judge-decides-by-load/lines.json`, named for `#124.b8efd107` in `twins.json`. It replaces, in
`scripts/benchmark.mjs`'s `judgeLimit`, the three lines that read `idle` (the "cores weren't read" check and the
under-1000 check) with three that read `loads`: a call with no readable loads is INCONCLUSIVE, and a run whose start or
end load is at or above `cpus().length` is loaded and makes the budget INCONCLUSIVE; `idle` is ignored. Its `find`
lines match once in the base's file, and the twinned file parses (`node --check`). Under it, on a fit reference Mac with
every run's `idle` at 1000 or more, every one of the four tests reads INCONCLUSIVE beside the planted load and fails at
its assertion. The issue is implemented at the base, so the merge base is no wrong program here.

## Readings where the issue leaves a choice

1. **What one run is.** A launch is one run: it lasts far over 100 ms (a process start and a GPUI window). An action
   or a snapshot is far under 100 ms, so its run is a block of 50 calls, and the reading is their mean; `idle` is read
   over the block. I enlarged those two runs to 50 calls for that reason.
2. **"Plus its wait".** The wait is the reply's own `waited_ms`, the time the replica reports it waited for the target
   to be visible, enabled and still; the round trip is the wall time at the caller, so the reading is the round trip
   less `waited_ms`.
3. **The build.** The checkout's debug `deep-drive`, which the hub's `deep_drive` starts and `benchmarks/replica.mjs`
   times; a release build would be a looser reading.
4. **"500 MB"** is 500,000,000 bytes of peak resident memory, the stricter of MB and MiB, read by `/usr/bin/time -l` as
   `measureOnce` reads it. It is judged by `judgeLimit` too, five runs with their `idle`, so a fit Mac is needed.
5. **"With at most two per machine".** The memory runs hold two replicas at once, the most the lease allows, and judge
   the larger peak.
6. **"Compared with the merge base".** The issue is implemented at the base, so base and change are the same code
   here. The limits are judged on this checkout; the merge-base side of the comparison is the budget window's
   (`docs/parallel-proof.md` 12a), not run by this suite.
7. **Fit** is decided from `fingerprint()` and `references` in the test, not by asking `judgeLimit`, so a judge that
   reads the load can't make a test skip.

## Not covered here

- **The lease.** That a third replica is refused under the `replica` lease (`pool(2)`) is not proven here: it needs a
  hub, a bound session and its `deep_drive` tool over MCP, and this suite drives the `deep-drive` process the hub
  starts, not the hub. That part of the criterion stays open.
- The merge base's own timings, beside these (reading 6).
- Linux: `deep-drive` renders on macOS only.
- Nothing here was run: no build, no test. `tsc` over the folder passes, and `node --check` passes on the panels and
  on the twinned `scripts/benchmark.mjs`.
