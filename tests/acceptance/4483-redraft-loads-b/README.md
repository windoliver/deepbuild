# Blind redraft of #4483's AC1: supervisor reads with no ps, lsof or sysctl spawns, timed with loads and idle cores

Written blind, as a fresh draft under the design's Dogfooding rule, from issue #4483, the design sections it links and
the base commit `3e4f8684f`, by a job that read no other test of #4483, no git history and no pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof). The earlier timing test for this criterion called
`judgeLimit` without `loads`, so `scripts/loads-lint.mjs` failed on main; every `judgeLimit` call here gives `loads`
(`os.loadavg()[0]` at each run's start and end) and `idle` (`idleMark` / `idleSince` over each run).

## What was read

- Issue #4483, its body and comments (`gh issue view 4483 --comments`).
- `docs/technical-design.md`: the Trusted ring row of "One hub per user, a tiny hook client, and extensions in-process"
  (`#arch`), Privacy, and "Numbers version 0 has to hold" (`#perf`, the reference Macs). `node scripts/design-section.mjs
  --issue 4483` refused, the issue being closed, so the sections were read from the file.
- At the base, for surfaces only: `packages/supervisor/src/procs.ts` and `index.ts` (the public entry: `HELPER`,
  `groupMembers`, `groupCpu`, `openUnder`, `memoryPressure`, `processAlive`), `packages/supervisor/build-helper.mjs`
  and `package.json` (`dist/helper` is the release `deep-supervisor` binary), `crates/deep-supervisor/src/lib.rs`
  (`serve_loop`: `table`, `members`, `cpu`, `open`, `token`, `pressure`), `macos.rs`, `linux.rs`, `cli.rs`, its
  `README.md`, `Cargo.toml` and `build.rs`.
- For the judge and readings: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `scripts/throttle.mjs`'s header and `scripts/loads-lint.mjs`. For conventions: `tests/acceptance/1832/README.md`,
  `tests/acceptance/4378-redraft-ac4-timing/` and `tests/acceptance/4291-redraft-4609/ac6-budgets.test.ts`.

## The criterion, verbatim

- **AC1** `#4483.0b77cdca`: Process table, group members, group CPU, open-files-under-dir (`#1017`), run-token read and
  memory pressure run with **zero `ps`, `lsof` or `sysctl` subprocess spawns** and < 1 ms p95 latency on macOS and
  Linux, but < 20 ms p95 for open-files-under-dir on macOS while this user's processes hold at most 15,000 open files
  (more, such as a VM's file cache, is machine state like load: the reading is INCONCLUSIVE);
  `packages/supervisor/native/helper.c` and `helper-linux.c` are retired; unreadable OS errors still report unknown,
  never empty (`ESRCH`-only absence proof)

## Surfaces

- The supervisor's long-lived helper, `packages/supervisor/dist/helper serve` (its path is the public entry's
  `HELPER`), driven by its line protocol: the six reads are `table`, `members <pgid>`, `cpu <pgid>`,
  `open <exclude pid> <hex dir>`, `token <pid>` and `pressure`. The process table and the run-token read are not on
  the package's public entry, so this is where they are read.
- The public entry `packages/supervisor/src/index.ts`: `groupMembers`, `groupCpu`, `openUnder`, `memoryPressure`
  and `processAlive`.
- The files `packages/supervisor/native/helper.c` and `helper-linux.c`.

The target of each read is a Node process the test starts in its own process group with `DEEP_RUN_TOKEN` set, holding
a file open under a fresh temporary folder.

## Tests

`ac1-spawns.test.ts`, one test, **AC1 #4483.0b77cdca: the process table, group members, group CPU, open files under a
folder, run token and memory pressure read right with no ps, lsof or sysctl spawned, helper.c and helper-linux.c are
retired, and an unreadable read is unknown, never empty**:

- A spawn shows itself two ways. The helper runs under `bash -c 'ulimit -u 1 && exec helper serve'`, where this user may
  start no process, so a read that spawns `ps`, `lsof` or `sysctl` fails instead of answering (the test first proves
  with `perl`'s `fork` that the limit denies a start). And the public reads run with every `node:child_process` starter
  recorded: the only start allowed is the one long-lived `helper serve`.
- Each read must also be right: the holder's table row (pid, parent, group), its group's one member, its CPU in
  nanoseconds, it among the processes holding a file under the folder, `P <sha256 of its token>`, and one of `normal`,
  `warn`, `critical`.
- Unknown, never empty: `token 1` answers `U` (process 1's environment can't be read), `processAlive(1)` is true (EPERM)
  and a reaped child's pid is false (ESRCH).
- `helper.c` and `helper-linux.c` are not in `packages/supervisor/native`.

`ac1-latency.test.ts`, one timed test, **AC1 #4483.0b77cdca: the process table, group members, group CPU, run-token
read and memory pressure take under 1 ms at p95, and open files under a folder under 1 ms on Linux and under 20 ms on
macOS while this user holds at most 15,000 open files**: each read through `helper serve`, a warm-up run, then five runs
of at least 100 calls (40 for open files) and 200 ms; a run's reading is the p95 of its calls in ms. Each read is
judged by `judgeLimit` with `loads` and `idle` per run and the machine's `fingerprint`. On macOS this user's open files
are counted once with `lsof -u <uid> -F f` (numbered descriptors); over 15,000, or unread, the open-files reading is
INCONCLUSIVE whatever the judge said. Any FAIL or BLOCKED fails the test; all six PASS passes it; anything else, and every
machine off the reference Macs, skips it naming each reading as INCONCLUSIVE, never PASS.

## How to run

Build the supervisor first so `packages/supervisor/dist/helper` exists (`npm run build -w @deepbuild/supervisor`, which
runs cargo, under `scripts/lease`). Then:

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --no-file-parallelism tests/acceptance/4483-redraft-loads-b/ac1-spawns.test.ts
node scripts/throttle.mjs timed --wait 60 -- npx vitest run --no-file-parallelism tests/acceptance/4483-redraft-loads-b/ac1-latency.test.ts
```

`lane.json` runs the folder alone: `ac1-latency.test.ts` is timed.

## Twins

All four are line twins named under `#4483.0b77cdca` in `twins.json`; the Rust ones need `dist/helper` rebuilt.

| Twin | Wrong program | Test it must fail |
|---|---|---|
| `pressure-spawns-ps` | `crates/deep-supervisor/src/lib.rs`'s `memory_pressure` runs `ps -p 1` first | `ac1-spawns.test.ts`: under `ulimit -u 1` the spawn fails and `pressure` answers `ERR` |
| `public-pressure-spawns-sysctl` | `packages/supervisor/src/procs.ts`'s `memoryPressure` runs `/usr/sbin/sysctl -n vm.loadavg` before asking the helper | `ac1-spawns.test.ts`: the recorded starts hold the `sysctl` start (on Linux the read also fails) |
| `unreadable-token-reads-none` | the helper's `serve` answers an unreadable run token `N` (none) instead of `U` | `ac1-spawns.test.ts`: `token 1` answers `N` |
| `table-spins-3ms` | `lib.rs`'s `table` spins 3 ms before reading | `ac1-latency.test.ts` on a fit reference Mac: the process table's five p95 readings are all over 1 ms by more than the margin, FAIL |
