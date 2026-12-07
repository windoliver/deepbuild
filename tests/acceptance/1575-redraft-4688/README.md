# #1575 blind redraft under #4609: one reader never holds another

A blind redraft of #1575's timing criterion under #4609's rule for timing judges. Written from the issue (#1575), #4609's
body, the criterion text and the export of `main` at 8bb1ff2e8; no test folder of #1575 was read.

## What was read

- The issue #1575 and #4609, and the criterion in `criteria.md`.
- `docs/technical-design.md` (How we know version 0 works: Wrong programs, Failing on an assertion, Fail before, pass
  after), `docs/parallel-proof.md` 12a, `AGENTS.md`, `GLOSSARY.md`.
- Source: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/wait-ratchet.mjs`,
  `packages/hub/src/log-reads.ts` and `server.ts` (the stream, its frames and its cut-off), `packages/record/src/index.ts`
  (seeding the record), `benchmarks/hub.mjs` (how the perf lane starts the hub), and other suites' conventions
  (`tests/acceptance/16`, `34`, `1015-redraft-4644a`, `4291-redraft2-merge-base`, `4609`, `1832`'s line form).

## How to run

```
npm ci && npm run build --workspaces
npx vitest run tests/acceptance/1575-redraft-4688/
```

The hub runs from `packages/cli/dist/main.js` as `deep hub run`, the program the perf lane's `benchmarks/hub.mjs` times.
It is Node built by `npm run build --workspaces`; the test does not build it and reads BLOCKED when it isn't built. No
cargo binary is timed or built: hook requests are written straight to the hub's socket, as #34's own budget sends them.

## The criterion and its expected values

**#1575.1adcfe64** (`live-beside-cold.test.ts`): with a reader replaying from 0 on a record of 100,000 events and a live
reader beside it, the live reader's frames stay within the 50 ms budget; the merge base fails, naming the cold reader.

- The record: exactly 100,000 events (1,000 sessions of 100: a start, nine turns of a prompt, nine tool events and a
  stop), written through `@deepbuild/record` into the hub's ledger before the hub starts. The hub may add its own.
- The live reader: an app connection subscribed with `stream.subscribe` at the log's end, unscoped, as the app subscribes.
- The cold reader: a second app connection that subscribes with `after: 0` and reads its frames as they come.
- One run: the cold reader subscribes from 0; once its first replay frame is in, PreToolUse hooks are written one after
  another, each on its own connection, and each waits for its frame on the live reader, for as long as the cold reader
  is still replaying (it has not yet received the log_pos that ended the log when it subscribed). A sample is a hook's
  frame read time on the live reader less the time its request was written. The run's reading is the p95 of its samples.
- Five runs after one warm-up run, judged by `judgeLimit` with limit 50 (ms), each run's `{ start, end }` one-minute load
  and each run's `idle` from `idleMark()` before it and `idleSince(mark)` after it.
- Naming the cold reader: the test's message gives, per run, the p95, the slowest frame, and how many of its frames the
  cold reader replaying from 0 had when that slowest hook was written. On the merge base, whose flush finishes one
  subscriber's backlog before the next, the first hook's frame waits for the whole replay, so each run's p95 is that wait,
  far over 50 ms, and the verdict is FAIL.

## Readings where the issue leaves a choice

- "The 50 ms budget" is #34's: a hook's event reaches the app within 50 ms at p95, from the request written to the frame
  read. So each run is judged at p95, and only hooks written while the cold reader was still replaying count.
- Verdicts: PASS passes. FAIL fails at the `expect` on the verdict. INCONCLUSIVE fails at that same `expect` when the judge
  itself says this is a fit reference Mac (a probe call with five runs of 0 against a limit of 1, five quiet loads of 0
  and five readings of one core idle reads PASS) and every run left a core or more idle; otherwise it is a skip whose
  message starts `INCONCLUSIVE`. The probe passes quiet loads because it asks only about the machine: with the planted
  load a judge that reads the load would call every machine unfit and skip.

## Each run lasts well over 100 ms

A run spans the cold reader's whole replay of at least 100,000 events (tens of megabytes of frames over the socket) plus
the hooks written beside it, so its `idle` reading covers far more than the counters' 100 ms floor. A run that came in
under it would read `idle` null, and the test skips it as INCONCLUSIVE, never passes it.

## The load is pinned

At the top of the test file, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced with one that answers
4 × cores + 1, and `module.syncBuiltinESMExports()` carries it to every ES import of `node:os`. `os.cpus()` stays real, so
`idleMark`/`idleSince` read the kernel's per-core ticks. The `loads` handed to the judge are those planted readings, so a
judge that decides by the load reads every run loaded, and one that decides by `idle` does not. The hub, a child process,
is untouched.

## Wrong programs

- `twins/decides-by-load/lines.json`: in `scripts/benchmark.mjs`, `judgeLimit`'s three lines that read `idle` are replaced
  by three that read `loads`, calling a run loaded when its load at start or end is at or above `cpus().length`, and
  ignoring `idle`. Under it, on a fit reference Mac, the verdict reads INCONCLUSIVE beside the planted load, the probe
  (quiet loads) reads PASS, and the test fails at its `expect` on the verdict.
- The merge base of #1575 is the criterion's own wrong program, run by the proof lane's base run: FAIL, at the same
  `expect`, naming the cold reader.

## What this suite does not prove

- Off a reference Mac, or on one that isn't fit (battery, Low Power Mode, thermal state) or left under a core idle, the
  test skips as INCONCLUSIVE, on this branch, on the merge base and under the twin alike.
- The test measures from the request written to the hub's socket to the frame read, not through `deep-hook`.
- The other criteria of #1575 (scope, the replay cap, caught up, the byte cap, the app's stream) are not in this suite.
