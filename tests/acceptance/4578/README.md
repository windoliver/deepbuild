# Acceptance tests for #4578: the job pool reclaims a killed build's tokens, caps a `jobs: n` runner, and reads memory pressure without blocking

Written first and blind, by a job that saw only issue #4578, the design and base commit `6616e1fa6` (origin/main) with
#4578's uncommitted design change to `docs/technical-design.md`. No implementation existed or was seen. The implementing
agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4578 as of December 3, 2026, with its evidence-status note: the three findings, Scope, four acceptance criteria
  and Proof.
- The design: `node scripts/design-section.mjs --issue 4578 --all` (Lease: the job pool paragraph, and the decision "Job
  tokens stay in pipes, one a build"). AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/heavy.ts` (`memoryPressure`, `JobPool`,
  `HeavyQueue.wait`, `attempt`, `jobs`, `tick`, `end`, `leaseCommand`), `core.ts` (the pool at `<hub folder>/jobserver`,
  the 500 ms heavy beat), `hub-shared.ts` (`DEEP_HUB_TEST_CORES`), `plant.ts` (plants are a closed list),
  `children.ts`, `admission.ts`, `crates/deep-hook/src/heavy.rs` (done.yaml's `heavy_commands`),
  `scripts/proof-change.mjs` (`criterionId`) and `scripts/lanes-lists.mjs` (`lane.json`).
- Suites for format and helpers, imported unchanged: `tests/acceptance/1016/` (World, `deep lease`, the stand-in
  `holder`, `entriesRepo`, `joined`, `mustFail`), `tests/acceptance/18/mapping/` (`Conn`, `NODE`),
  `tests/acceptance/4430/model.test.ts` (the TLC run), `tests/acceptance/1411/` (the pressure file seam),
  `tests/acceptance/2648/fixtures/fs-calls.mjs` (a counter preloaded in every hub thread).

## Run them

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook                     # the hub needs it; with the pinned toolchain's bin first on PATH
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4578/model.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/4578/<file>.test.ts   # each of the others, one at a time
node node_modules/typescript/bin/tsc -p tests/acceptance/4578/tsconfig.json
```

Run from the checkout's root. The repo asks for Node 24.22; this machine had no Node 24, so the base run used
`/opt/homebrew/bin/node` (Node 26.14.0). Java was JDK 21 and `tla2tools.jar` was the one at `/private/tmp/tla/`.

The folder runs alone (`lane.json`): three files each start a dev hub and leased stand-in builds, and
`reclaim.test.ts` times tokens to 500 ms. Nothing needs the network or a model. Folders are under `/tmp/dh1016-*`
(#1016's World) and are removed after each file. Every hub, `deep lease` and stand-in process group is stopped by its
PID or process group ID, never by name or port.

Memory pressure: this machine's real reading was `warn`, and at warn the pool holds back half its tokens. So the hubs of
`reclaim.test.ts` and `runner-share.test.ts` read `normal` from `DEEP_TEST_MEMORY_PRESSURE_FILE`, and `60000` MB available
from `DEEP_TEST_MEMORY_AVAILABLE_FILE`, both passed through World's `env`, since `cleanEnv` drops `DEEP_*` from the
test's own environment. `pressure-sync.test.ts` sets neither, so its hub reads the machine.

## The surfaces

- **`model.test.ts`** runs TLC on `formal/tla-perf/CpuJobPoolAndPressure.tla` with the `.cfg` of the same name, as
  `4430/model.test.ts` does. Without a Java runtime or `TLA2TOOLS`, it fails with a message starting `BLOCKED:`.
- **`reclaim.test.ts`** is a real dev hub told 12 cores (`DEEP_HUB_TEST_CORES=12`, so 11 tokens) and two
  `deep lease -- holder` builds. done.yaml marks `holder` `jobs: jobserver` (#1016's `entriesRepo`). The stand-in reads
  the named pipe in `CARGO_MAKEFLAGS`, which must match `MAKEFLAGS`' `--jobserver-auth=fifo:<path>`. A reads 4 tokens
  (`DH1016_TAKE=4`) and B reads 2. The test waits 1.5 s for the hub to settle, then counts the free tokens: the bytes in
  the pool's pipe `<hub folder>/jobserver`, plus those in A's and B's pipes. It reads each without waiting and writes
  every byte back. Then it kills A's whole process group with SIGKILL and polls every 20 ms from the moment
  `kill(-pgid, 0)` reads ESRCH, for 10 s, while B keeps running. After the kill it counts the pool's pipe and B's pipe,
  since A's pipe goes with A. "Back" means the free count reached the count before the kill plus 4.

  The design guarantees this count. The hub lends tokens from the pool into each build's pipe, and a killed build's tokens
  "go back to the pool as soon as its process group is proven gone, whatever other builds still run". The hub may then
  lend them on to B, so B's unread pipe counts as well. A token B reads is held by B, and B reads nothing more after
  its first 2.
- **`runner-share.test.ts`** is a real dev hub told 18 cores (17 tokens). done.yaml marks `npm test` `jobs: n` with
  `jobs_flag: --maxWorkers`. `npm` is a stand-in runner (`fixtures/holding-runner.mjs`) that logs its argv and holds until
  its go file appears. Build X (`holder`, reads 1 token) runs. Then `deep lease -- npm test` starts the runner. Then a
  second build Y starts while the runner still runs. These are the two concurrent jobs.
- **`pressure-sync.test.ts`** is a real dev hub (4 cores) started with `NODE_OPTIONS=--import=fixtures/sync-calls.mjs`.
  The counter loads in every hub thread, as 2648's counter does, and wraps `child_process.execFileSync`, `spawnSync` and
  `execSync`. Each call is a JSON line with its time, PID and thread. Over one control connection (`Conn`) the test
  calls `lease.wait` twice for `jobs: none`. The first takes the slow `cpu.slot`, which holds 1 of the 4-core host's 2.
  The second queues. Then it polls the queued ticket 100 times. Each poll runs `attempt`, which reads memory pressure
  first. Only the hub's own lines between the first and last poll count. On macOS the reading is the
  `kern.memorystatus_vm_pressure_level` sysctl. On Linux it is `/proc/pressure/memory`, a file read, so this test proves
  little there.

## Criteria to tests

Each tag is `#4578.` plus the first 8 hex of the SHA-256 of the criterion's checkbox text, trimmed and with white space
collapsed, as `criterionId` computes it.

| ID | Criterion | File | Tests |
|---|---|---|---|
| AC1 `#4578.c115dc36` | `CpuJobPoolAndPressure.tla` passes with 0 violations | `model.test.ts` | TLC checks formal/tla-perf/CpuJobPoolAndPressure.tla with its .cfg and finds 0 violations of ZeroPermanentTokenLeak, NoGreedyAllTokenStarvation, ZeroSyncEventLoopSysctl |
| AC2 `#4578.37d9ed58` | SIGKILLed A's 4 tokens back within 500 ms while B runs; planted pool fails | `reclaim.test.ts` | killing Build A's process group with SIGKILL while it holds 4 tokens and Build B keeps running returns all 4 within 500 ms of A's group exit; (wrong program) `DEEP_HUB_PLANT=reclaims-only-when-idle` fails |
| AC3 `#4578.097e6ad1` | 18 cores, 2 jobs: `jobs: n` takes at most 8, a concurrent build runs at once; planted take-all fails | `runner-share.test.ts` | on an 18-core host (17 tokens), a `jobs: n` runner started beside a build takes at most 8 workers, and a second build started beside it runs at once; (wrong program) `DEEP_HUB_PLANT=runner-takes-every-token` fails |
| AC4 `#4578.3d8b12db` | 100 polls of `memoryPressure()`: zero `execFileSync`; #1015 and #1016 pass unchanged | `pressure-sync.test.ts` | 100 lease.wait polls of a queued waiter, each reading the hub's memory pressure, run 0 execFileSync, spawnSync or execSync calls in the hub; (wrong program) `DEEP_HUB_PLANT=reads-pressure-sync` fails |

AC4's second half, "all #1015 and #1016 suites pass unchanged", is the implementer's to show by running those suites.
It isn't duplicated here.

### What each test asserts

- **AC1:** the `.tla` and `.cfg` exist. Each of the three invariants is defined in the `.tla` (`Name ==`) and named after
  the `.cfg`'s `INVARIANT(S)` keyword. TLC prints no `is violated`, `Error:` or `TLC threw`, prints `Model checking
  completed. No error has been found.`, and exits 0. TLC has a 280 s timeout.
- **AC2:** A read 4 tokens and B read 2 from the pipes they were given. B keeps running through the reads. The free
  count reaches its value before the kill plus 4, at most 500 ms after A's group is gone. If it reaches that later than
  500 ms on a machine loaded past its cores, the test is skipped as `INCONCLUSIVE` and names the reading. If it never
  comes back within 10 s, the test fails whatever the load. Twin: `reclaims-only-when-idle` must fail `backWhileBRuns`,
  naming "while B keeps running" and "never back within 10000 ms".
- **AC3:** the runner was started with `--maxWorkers=<w>`, `1 <= w <= 8`. With the runner still running, build Y was
  granted (its stand-in read its jobserver) within 30 s and printed no `deep lease: waiting` line. Twin:
  `runner-takes-every-token` (the worker count is every free token, `pool.take(pool.tokens)`, so 16 here) must fail
  `fairShare`, naming "it may take at most 8".
- **AC4:** the counter loaded in at least 2 hub threads (main and core). All 100 polls answered `waiting`. The count of
  `execFileSync`, `spawnSync` and `execSync` calls in the hub's process during the polls is 0. Twin: `reads-pressure-sync`
  (reads the level with `execFileSync('/usr/sbin/sysctl', ...)`) must fail `noSyncChild`, naming "there must be 0
  execFileSync calls".

The plants `reclaims-only-when-idle`, `runner-takes-every-token` and `reads-pressure-sync` are new. The base's hub
refuses a `DEEP_HUB_PLANT` it doesn't list, so at the base each twin fails at `startHub`. That failure is the expected
one: the twin doesn't run there.

## Open points

- AC2's "within 500 ms of Build A's process-group exit" is timed from the first moment `kill(-pgid, 0)` reads ESRCH,
  polled every 2 ms after the SIGKILL. The hub proves the group gone on its own beat, so 500 ms covers its detection.
- AC3 reads "2 queued/concurrent jobs" as one build running when the runner starts and a second build started while the
  runner runs. "At most 8" is the issue's number (`floor(17 / 2) = 8`). The design's "no more than half the pool's
  tokens" gives the same bound.
- AC4 counts every synchronous child process in the hub's process during the polls, not only the sysctl. Another
  `execFileSync` the hub makes in that window would fail the test, which is what "zero `execFileSync` calls" says.
