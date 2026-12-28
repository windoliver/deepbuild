# Acceptance tests for #4483: the supervisor's process reads with no ps, lsof or sysctl spawns, helper.c and helper-linux.c retired

Written blind from issue #4483 (its opening paragraph, Scope, two acceptance criteria, Proof and Depends on, as the
brief quoted them), the design sections it links (#arch, #privacy, #perf, printed by
`node scripts/design-section.mjs --issue 4483`), the design's Dogfooding section and its rule on reference Macs, and
base commit `6616e1fa6` (origin/main), by a job that never saw an implementation. No other worktree, branch, pull
request, stash or later commit was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

What was read at the base: `packages/supervisor/src/procs.ts`, `index.ts`, `supervisor.ts` (its calls of `table`,
`tokenOf`, `scan`, `startNow`, `alive`), `package.json`, `README.md`, `build-helper.mjs` and `src/*.test.ts`;
`packages/hub/src/heavy.ts` (`memoryPressure`, `HeavyQueue`), `packages/hub/src/admission.ts` (`availableMb`),
`packages/leases/src/index.ts` (`startOf`), `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`, `references`),
`scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`),
`scripts/twins-lint.mjs`, `scripts/lanes-lists.mjs` (`lane.json`), and the suites `2584/`, `4389/`, `1030/` and
`1881-redraft-2047/` for the house form.

## Criteria to tests

Each ID is `#4483.<first 8 hex digits of the SHA-256 of its "- [ ]" text, trimmed, white space collapsed>`, as
`criterionId` works it out from the text the brief gave; the live issue body wasn't read. Each test's title starts
with its ID.

| Criterion | File, tests | Surface | Checks |
|---|---|---|---|
| 1 `#4483.2b9b19aa`, zero spawns | `spawns.test.ts`, the six "spawning no ps, lsof or sysctl" tests | `table()`, `table([pid])`, `groupMembers`, `groupCpu`, `openUnder`, `tokenOf`, and `HeavyQueue.wait` for memory pressure | Each read runs while every `node:child_process` spawn of the test process is recorded; none may name `ps`, `lsof` or `sysctl`, and each read still answers right: a started Node (`process.execPath -e 'setTimeout(…)'`, env `PATH` and, for the token holder, `DEEP_RUN_TOKEN`) is in the table with its parent and group and a start time, the same start for `table([pid])`; it is its group's one member; its group has a CPU time; `openUnder` of its working folder names it; `tokenOf` is the SHA-256 of its `DEEP_RUN_TOKEN`, and `null` for a process with none; the queue's wait answers `waiting` |
| 1, zero spawns in any process | `spawns.test.ts`, "under a macOS sandbox that refuses to exec ps, lsof and sysctl" | the same six tests | Reruns those six tests in a vitest under `sandbox-exec` whose profile refuses to exec `/bin/ps`, `/usr/sbin/lsof`, `/usr/bin/lsof` and `/usr/sbin/sysctl` to the whole process tree, so a helper process that runs them fails too. All six must run and pass |
| 1, < 1 ms p95 | `latency.test.ts`, six tests | the same six reads | Three warm-up calls, then five runs of up to 40 calls each (a run stops after 2 s), the p95 of each run judged by `judgeLimit` at 1 ms with the one-minute load at each run's start and end. `FAIL` fails, `BLOCKED` fails, `PASS` passes, and `INCONCLUSIVE` is skipped with its readings, never a pass. Memory pressure is called 1.05 s apart (10 calls a run), past the hub's one-second keep, so each call reads afresh |
| 1, helpers retired | `spawns.test.ts`, "helper.c and helper-linux.c are gone" | the checkout | `packages/supervisor/native/helper.c` and `helper-linux.c` don't exist |
| 1, unknown never empty | `spawns.test.ts`, "pid 1's run token … is unknown" | `tokenOf(1)` | launchd's (or init's) environment, which this user can't read, is `undefined`, never `null` |
| 1, ESRCH only | `spawns.test.ts`, "pid 1 is alive by EPERM" | `processAlive`, `alive` | pid 1 is `true` for both; a reaped child's pid is `false` for both; no spawn |
| 2 `#4483.71e64d8e` | `suites.test.ts`, one test | `node node_modules/vitest/vitest.mjs run packages/supervisor` | No file errors and no failed test; on macOS each of the 19 tests that passed at the base (listed in the file, by file and full name) still passes |

## Readings where the issue leaves a choice (mine)

- **The six reads' surfaces.** `groupMembers`, `groupCpu`, `openUnder`, `alive` and `processAlive` come from the
  supervisor's public entry (`packages/supervisor/src/index.ts`). The process table and the run-token read are
  module-internal at the base, so they're imported from `packages/supervisor/src/procs.ts` as `table(pids?)` and
  `tokenOf(pid)`, with the base's signatures and answers (`Map<number, Proc>`; a hash, `null` or `undefined`). A change
  that keeps them there, under those names, is judged; one that moves them changes no test, and this is the reading
  most likely to need a redraft. Memory pressure is reached only through `HeavyQueue.wait` from the hub's `./lease`
  entry, its public behavior, with a lease table that refuses every ask (the read runs before the ask); no name of the
  private `memoryPressure` is assumed. `availableMb` and `startOf`, which also run `sysctl` and `ps`, aren't among the
  six reads the criterion names and aren't tested.
- **"Zero spawns".** The in-process detector records `ChildProcess.prototype.spawn` (every async `spawn`, `execFile`
  and `exec`) and `spawnSync`, `execFileSync` and `execSync`, and fails on any argv word whose base name is `ps`,
  `lsof` or `sysctl`, also inside a shell command. It doesn't see a long-lived helper's own children; the sandboxed
  rerun does, on macOS. A helper process the Scope's bridge starts is allowed; only those three programs are refused.
- **< 1 ms p95.** The issue gives no sample count; five runs are what `judgeLimit` judges, each run's value its p95.
  The budget counts only on a reference Mac on mains power, Low Power Mode off, thermal state nominal, with each
  run's load under the core count. Anywhere else it is a reading, skipped `INCONCLUSIVE`. The first call may start the
  helper; the warm-up takes it.
- **The started processes are Node** (redraft, on a dispute from the implementation side): macOS hides a platform
  binary's environment, `/bin/sleep`'s included, from `ps -E` and `KERN_PROCARGS2` for every other process of the same
  user, as `packages/supervisor/src/supervisor.ts` says of perl and sh. So a `/bin/sleep` token holder could never show
  its `DEEP_RUN_TOKEN`. Every started process is now `process.execPath` waiting on a timer, its environment `PATH` and,
  for the holder only, `DEEP_RUN_TOKEN`; the process without one is the same Node, so its `null` is a real "none".
- **"Unknown, never empty".** `tokenOf` of pid 1 stands for an unreadable OS error: the base's macOS `ps -E` shows
  launchd's command line without its environment, and `tokenOf` reads that as `null` (no token), the empty-on-EPERM
  fault. On Linux `/proc/1/environ` refuses this user, and the base already answers `undefined` there.
- **"`ESRCH`-only absence proof"** is read on `processAlive` and `alive`, which the base already gets right, so its
  proof is the twins below.
- **Criterion 2** is proven by running the package's own suites, not a README note. On Linux the list of base passes
  isn't checked (it was taken on macOS); every test that runs must still pass.
- `pty.c` and `helper-windows.rs` aren't named by the criterion and aren't checked; nor are `mkfifo`, `security` and
  `secret-tool`, which the Scope names but no criterion does.

## The wrong programs

| Criterion | Wrong program | Which program it is | Fails |
|---|---|---|---|
| 1 | `ps`, `lsof` and `sysctl` spawned for the reads; launchd's token read as none; the C helpers present | **the merge base** | 9 tests of `spawns.test.ts` (`BASE-FAILURE.txt`) |
| 1 | `processAlive` reads EPERM as absent | twin `eperm-reads-absent` | "pid 1 is alive by EPERM" |
| 1 | `processAlive` asks `ps -p` | twin `liveness-asks-ps` | "pid 1 is alive by EPERM" (its spawn detector) |
| 2 | `table()` answers an empty map | twin `table-reads-empty` | `suites.test.ts` (7 supervisor tests fail) |

Each twin is its wrong lines in `twins/<twin>/lines.json` over `packages/supervisor/src/procs.ts`. Each `find` is the
one line that opens the function: `export function processAlive(pid: number): boolean | undefined {` for the first
two and `export async function table(pids?: readonly number[]): Promise<Map<number, Proc>> {` for the third. The wrong
line goes first in the body. **When a find no longer matches** the change's `procs.ts` once, the wrong program stays
what the table says: lay the same first line into the change's `processAlive` or `table`, wherever they then live, in
the same form. The tests stay as they are. Each twin was laid over the base in this job's worktree, its test run, and
`procs.ts` restored (`BASE-FAILURE.txt`).

## Run them

On macOS or Linux, with Node 24.22.0, after `npm ci` and `npm run build --workspaces` (vitest's config loads the
workspace packages' built entries) and `node packages/supervisor/build-helper.mjs` while the base's helper still
exists:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/4483/spawns.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/4483/suites.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/4483/latency.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4483/tsconfig.json
```

`lane.json` runs the folder alone: `latency.test.ts` is timed and `suites.test.ts` slow (about 20 s here, the
supervisor's sandboxed runs). `spawns.test.ts` takes about 5 s. Nothing needs the network, a sign-in or a model.

## The base run

`BASE-FAILURE.txt` holds the redraft's run at `6616e1fa6` on 2026-12-03 on a Mac17,10 (M5 Max) on mains power, Low
Power Mode off, thermal state fair, at a one-minute load of 19 to 27 on 18 cores. 9 failed, 2 passed, 6 skipped:

- `spawns.test.ts`: 9 of 10 fail at their assertions for the issue's reason: `/bin/ps -A`, `/usr/sbin/lsof` and
  `/usr/sbin/sysctl -n kern.memorystatus_vm_pressure_level` are spawned, `tokenOf(1)` is `null`, the two C files are
  there, and the sandboxed rerun fails with `spawn EPERM`. The EPERM/ESRCH liveness test passes; its twins fail it.
- `suites.test.ts` passes at the base (19 passed, 17 skipped on macOS); its twin fails it.
- `latency.test.ts`: all six skip `INCONCLUSIVE` (thermal state fair, load above the cores). As readings, the base's
  p95s were 32 to 44 ms for the table, group members and group CPU, 780 to 910 ms for `openUnder`, 2.2 to 3.1 ms for
  the run-token read (of a Node holding a token), and 2.6 to 10.6 ms for memory pressure: all over 1 ms. The budget
  is unproven until a run on a reference Mac in a fit state.

After the run come the three twin runs.
