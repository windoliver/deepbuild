# Acceptance tests for #4483: a blind redraft whose timing judge gets loads and idle cores

I drafted these tests blind, at base `3e4f8684fe6eaac0179409a954d3f193777e1356`, from:

- issue #4483, its body and comments (`gh issue view 4483 --comments`)
- `docs/technical-design.md`: the sections the issue links, "Trusted ring: supervisor" (`#arch`), Privacy and "Numbers
  version 0 has to hold" (`#perf`), and the Load rule under "How we know version 0 works" (`node scripts/design-section.mjs
  --issue 4483` refused the closed issue, so I read them there)
- the code at the base: `packages/supervisor/src/procs.ts` and `index.ts`, `packages/supervisor/build-helper.mjs`,
  `crates/deep-supervisor/src/{lib.rs,cli.rs,macos.rs}`
- for the judge and readings only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `scripts/throttle.mjs` (timed grants), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs` and `scripts/lease`
- for conventions only: `tests/acceptance/1832/README.md` (the line form of a twin) and the `lane.json`, `tsconfig.json`
  and timing helpers of `tests/acceptance/4291-redraft-4609/` and `4378-redraft-ac4-timing/`

I read no test under `tests/acceptance/4483*`, no git history and no pull request. Per AGENTS.md the implementing agent
doesn't edit these tests; a dispute goes to a blind redraft.

## The criterion, verbatim

- **AC1** `#4483.0b77cdca`: Process table, group members, group CPU, open-files-under-dir (`#1017`), run-token read and memory pressure run with **zero `ps`, `lsof` or `sysctl` subprocess spawns** and < 1 ms p95 latency on macOS and Linux, but < 20 ms p95 for open-files-under-dir on macOS while this user's processes hold at most 15,000 open files (more, such as a VM's file cache, is machine state like load: the reading is INCONCLUSIVE); `packages/supervisor/native/helper.c` and `helper-linux.c` are retired; unreadable OS errors still report unknown, never empty (`ESRCH`-only absence proof)

## The surface

The six reads are the supervisor's long-lived Rust helper (`deep-supervisor serve`, which `packages/supervisor` starts
as `dist/helper`), asked one line each: `table`, `members <pgid>`, `cpu <pgid>`, `open <exclude-pid> <hex dir>`,
`token <pid>` and `pressure`. The tests build it from the checkout with `scripts/lease cargo build --release --locked -p
deep-supervisor` and run `target/release/deep-supervisor` (or `$CARGO_TARGET_DIR/release/`), so a planted twin is the
binary under test.

- `spawns.test.ts`
  - `AC1 #4483.0b77cdca: process table, group members, group CPU, open files under a folder, run token and memory pressure answer truly while ps, lsof and sysctl can't start`:
    the helper runs where any `ps`, `lsof` or `sysctl` exec is refused (macOS: `sandbox-exec` denying `process-exec` of
    any path ending `/ps`, `/lsof` or `/sysctl`; Linux: `bwrap` binding `/dev/null` over each of them), and every read
    must still give the true answer for two processes the test starts in their own group, each holding a file open in a
    new folder, one with `DEEP_RUN_TOKEN`.
  - `AC1 #4483.0b77cdca: helper.c and helper-linux.c are retired, and a process whose environment the OS won't show reads unknown, never no token`:
    the two files are gone, and `token 1` (the init process, another user's) reads `U`, never `N`. Run as root it is
    skipped, naming why.
- `latency.test.ts`
  - `AC1 #4483.0b77cdca: process table, group members, group CPU, run token and memory pressure take under 1 ms p95, and open files under a folder under 20 ms p95 on macOS while this user's processes hold at most 15,000 open files`:
    under one timed grant (`scripts/throttle.mjs timed --wait 60`), `measure.mjs` warms each read with 100 asks, then
    takes five runs of at least 200 asks and 150 ms each; a run's reading is the p95 of its asks' round trips. Each read
    is judged by `judgeLimit` with `loads` (`os.loadavg()[0]` at each run's start and end) and `idle` (`idleSince` over
    each run). On macOS this user's open file descriptors are counted with `lsof -u <uid> -F f` before and after the
    runs; over 15,000 (or unread), open-files-under-dir is INCONCLUSIVE. Any FAIL fails the test; otherwise anything
    short of six PASSes skips it as INCONCLUSIVE, naming the readings.

## How to run

```sh
npm ci
npx vitest run --no-file-parallelism tests/acceptance/4483-redraft-loads
```

The folder runs alone (`lane.json`): `latency.test.ts` is timed, and both files build the release helper.

## Twins

`twins.json` lists three line-form twins under `#4483.0b77cdca`, each editing `crates/deep-supervisor/src/macos.rs`
(the suite runs on a Mac slot):

| Twin | Wrong program | Test it must fail |
| --- | --- | --- |
| `table-spawns-ps` | the process table first runs `/bin/ps -A -o pid=` and returns its error | `spawns.test.ts`: `... answer truly while ps, lsof and sysctl can't start` (the table answers `ERR`) |
| `unreadable-token-reads-none` | a process whose arguments and environment can't be read reads as having no token | `spawns.test.ts`: `... reads unknown, never no token` (`token 1` reads `N`) |
| `table-spins` | the process table spins 5 ms before reading | `latency.test.ts` (the table's p95 is over 1 ms by far more than the margin: FAIL on a fit reference Mac) |

The retirement of `helper.c` and `helper-linux.c` has no twin: restoring a file is not a line edit, and the line form
allows no whole-file twin.

## Unclear

- The open-file condition says "this user's processes hold at most 15,000 open files" without naming how to count. I
  count open file descriptors (lsof's numeric `f` lines) of the user's processes, which matches the issue's "~9,700 open
  files of the reference Mac" and "99,519 open files" as file counts.
- "zero `ps`, `lsof` or `sysctl` subprocess spawns" is checked on the helper, where the reads are made. The TypeScript
  side (`packages/supervisor/src/procs.ts`) reaches them through that helper; its public entry doesn't export `table` or
  `tokenOf`, so I didn't test the reads through it.
