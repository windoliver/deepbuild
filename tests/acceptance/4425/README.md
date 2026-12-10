# Acceptance tests for #4425: batched WAL commits and an idle hub with no polling

Written first and blind at base commit `dc2d56347` (origin/main), by a job that never saw an implementation of #4425.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Read: issue #4425, its epic #4424, sibling #4433 (and #4422 for the TLC convention), `docs/technical-design.md`
sections *One event log* (#data) and *Numbers version 0 has to hold* (#perf), and suites 14, 16 and 2648 for their
surfaces and conventions. The socket helpers, the hub process helpers and the test VFS come from `../16/helpers.ts`,
imported unchanged. Nothing here imports the hub's code.

## How to run

```sh
npm ci && scripts/lease npm run build --workspaces
scripts/lease cargo build -p deep-hook --locked
npx vitest run --root tests/acceptance/4425 --no-file-parallelism --silent=false --reporter=verbose
npx tsc --noEmit -p tests/acceptance/4425
```

- The suite runs alone (`lane.json`): `burst.test.ts` and `idle.test.ts` are timed, since another suite's load moves
  the rate, the wakeups and the CPU. The whole suite takes about a minute and a half.
- Homes live under `/tmp/dh16-*` with their own `HOME`. Every process a test starts is stopped by its PID (#16's `cleanup`).
- With `--root`, Vitest writes `tests/acceptance/4425/node_modules/.vite/`. Delete it before committing.
- The worktree's `node_modules/@deepbuild/*` must resolve to this checkout's `packages/*`. If you symlink the whole
  `node_modules` from another checkout, the hub runs that checkout's `dist`.

## Surfaces

- `deep hub run` on a temp home, its socket (hook requests, `events.read`, `test.load` with the control token), as #16
  defines them.
- The test VFS, `DEEP_HUB_TEST_VFS={"points": <file>}`: one JSON line per durable write point. A `commit` point carries
  `mode` (`full`|`normal`) and the `ids` it wrote. One commit point counts as one SQLite WAL transaction.
- `DEEP_HUB_PLANT` (`packages/hub/src/plant.ts`) for the planted twin.
- `benchmarks/process-reader.mjs`'s `startReading(pid)` (#2698) for the hub's wakeups and CPU time.
- `formal/tla-perf/HubWalAndTimerCost.tla` and `.cfg`, at the path sibling #4433 plans, checked by TLC.

## Names the implementation must provide

1. **The planted hub `commit-each`** (`DEEP_HUB_PLANT=commit-each`), listed in `packages/hub/src/plant.ts`: the hub
   opens its record with `commitEach: true`, as the base does, and is otherwise as shipped. The base has no plant by
   this name, so the twin test fails there with `names no planted program`.
2. **`formal/tla-perf/HubWalAndTimerCost.tla`** defines `BatchedWalCommits == ... <= 2` and
   `ZeroIdlePolling == ... = 0` (each on one line), and **`formal/tla-perf/HubWalAndTimerCost.cfg`** names both as
   invariants.
3. **TLC**: `tla2tools.jar` at `$TLA2TOOLS` or `formal/tla-perf/tla2tools.jar`, plus a Java runtime. Without them the
   model-check test throws `BLOCKED`, never passes (invariant 2).

## Criteria to tests

| Criterion | Test |
|---|---|
| AC1 `#4425.22276cb7` `HubWalAndTimerCost.tla` passes with 0 violations (`BatchedWalCommits <= 2`, `ZeroIdlePolling == 0`) | `spec.test.ts`: (1) the spec and its config exist, define both invariants with those bounds, and the config checks them; (2) TLC finishes with "No error has been found" and exit 0, or the test is BLOCKED when TLC or Java is missing |
| AC2 `#4425.bd84f2d9` a 5,000-event burst commits in `<= 50` WAL transactions | `burst.test.ts` "5000 PreToolUse events commit in at most 50…": every burst event reaches a commit point, and at most 50 commit points hold them |
| AC2 planted: a hub with `commitEach: true` fails the txn-count check | `burst.test.ts` "the planted hub commit-each…": the same burst under `DEEP_HUB_PLANT=commit-each` takes more than 50 commits |
| AC2 `synchronous=FULL` events still flush immediately | `burst.test.ts` "verdicts appended during the burst…": five `verdict.made` events (`test.load`) during the burst are each in exactly one FULL commit of their own by the time `test.load` replies. This is a regression guard and passes at the base. The test VFS reaches only verdicts; decisions, answers and send keys share the record's FULL path (`CORE_ONLY`) and are not driven separately here. |
| AC2 > 10,000 events/s on the TS hub | `burst.test.ts` "the burst's intake exceeds 10000 events/s…": acks for 5,000 requests on 64 connections, divided by the elapsed time, recorded with machine load. Best effort per AGENTS.md: INCONCLUSIVE (skipped) off a reference Mac on mains power with nominal thermals. The 50,000/s Rust target belongs to #4376 and is not tested. |
| AC3 `#4425.51ca2d44` idle hub: < 0.5 wakeups/s and < 0.05% CPU over 30 s on the reference Mac | `idle.test.ts`: a fresh hub with no sessions, 15 s to settle, then 30 s of `startReading`. Wakeups/s must be < 0.5 on any machine. CPU must be < 0.05% on a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1) and is INCONCLUSIVE elsewhere. A missing reading is INCONCLUSIVE, never 0. |
| AC4 `#4425.c2b749dd` #14, #16, #34, #2675 suites pass unchanged | No tests here. Run the suites below. |

### AC4: the suites to run unchanged

```sh
npx vitest run --root tests/acceptance/14 --no-file-parallelism
npx vitest run --root tests/acceptance/16 --no-file-parallelism
npx vitest run --root tests/acceptance/34 --no-file-parallelism
```

#2675 has no `tests/acceptance/2675` folder at the base. Its record, hook and durability coverage must be named by
whoever runs AC4, for example the record package's own tests (`npx vitest run packages/record`) and any suite #2675's
PR added. This job couldn't find them.

## Base run

`BASE-FAILURE.txt`, at `dc2d56347` on Mac17,10: 5 failed and 2 passed.
- AC1 fails on both tests because the spec is missing.
- The AC2 count fails: 5,000 events took 5,000 commits.
- The AC2 twin fails because the base has no `commit-each` plant.
- AC3 fails at about 30 wakeups/s (0.2% CPU).
- The FULL-flush guard and the throughput reading pass at the base (about 12,000–17,000 events/s under load 11–56).
