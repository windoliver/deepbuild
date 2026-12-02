# Acceptance tests for #4156: Windows: a repeat job's own scripts and the compile job pool

Written first, blind, from issue #4156 (its body and the owner's one comment, which adds a third criterion), the design
section `node scripts/design-section.mjs --issue 4156` prints (Threats, and what stops each one) and base commit
`eda3e695e`, by a job that saw no implementation of #4156. The implementing agent does not edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

IDs as `scripts/proof-change.mjs` computes them (SHA-256 of the text, trimmed, white space collapsed). Each test's
title starts with its criterion and ID.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: On Windows, a repeat job's wake test answers new or nothing new, and its script and checks decide its run, as on a Mac | `#4156.a368658c` | `repeat.test.ts` | 2 + 1 wrong program |
| AC2: On Windows, builds that deep leases run share one compile job pool | `#4156.372873fb` | `pool.test.ts` | 1 + 1 wrong program |
| AC3 (the owner's comment): On Windows, a run at low integrity can't read a file the supervisor's `unread` list names | `#4156.40d4015d` | `unread.test.ts` | 1 + 1 wrong program |

## How to run

On the reference Windows machine, in a checkout, with Node 24.22 or newer first on `PATH` (this machine's own Node is
24.18.0, so the runs here used a portable 24.22.3), and `rustc` (the toolchain
`rust-toolchain.toml` names, MSVC linker) and `git` on `PATH`:

```sh
npm ci --no-audit --no-fund && npm run build --workspaces
cargo build --locked -p deep-hook     # ring's build needs clang: Visual Studio Build Tools' VC/Tools/Llvm/ARM64/bin on PATH
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4156
node node_modules/typescript/bin/tsc -p tests/acceptance/4156/tsconfig.json
```

- Every missing thing fails with `BLOCKED` at the start of its message; nothing skips. Off Windows every test reads
  BLOCKED, the wrong programs too.
- Each test makes its folders under the OS temp folder as `dh4156-*` and gives every process it starts its own `HOME`,
  `USERPROFILE`, `HOMEDRIVE`, `HOMEPATH`, `LOCALAPPDATA`, `APPDATA`, `TEMP` and `TMP` there. No child inherits a
  `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*`, `ANTHROPIC_*`, `OPENAI_*`, `AWS_BEARER*`, `GH_*`, `GITHUB_*`, `GIT_*`,
  `MAKEFLAGS`, `CARGO_MAKEFLAGS` or `MFLAGS` setting or `NODE_OPTIONS`; git reads no system config.
- The hub is `deep hub run`, a child of the test, started through `tests/acceptance/1355/helpers.ts` (`startHub`,
  `call`, `events`, `start`, `stopOwned`), which checks no hub already answers in the new home and stops what it started
  by handle, or by PID with its creation time checked. Nothing is stopped by name or port.
- `lane.json` says the folder runs alone; `repeat.test.ts` and `pool.test.ts` are slow (each starts a hub).

## What each test drives

- **AC1** (`repeat.test.ts`). Four repeat jobs are put on the hub's record before it starts, through the record's own
  `openRecord` as #1355's suite seeds an ask: for each, `brief.made` (asked), `brief.drafted` (v3, the contract's own
  fixture brief with `every: day`, `watch` a file, `held: []` and the job's wake test), `brief.made` (made, a local
  folder) and `brief.made` (applied), applied two days ago, so the hub's 2 s pass fires each at once. Each job's
  workspace is a git repo holding `.deepbuild/wake.sh` (the approved test, byte for byte), `.deepbuild/job.sh`,
  `.deepbuild/checks/report.sh` and `.deepbuild/tools/copies.exe` (built from `fixtures/copies.rs`; it copies a file,
  exiting 1 when it can't). The test reads each `schedule.run` `ended` event over the hub's socket (`events.read`):
  - `quiet`: wake test `echo "nothing new"`, its last input the same as this one: ends `noop: true`, no verdict, the cause
    naming nothing new, no report in its workspace.
  - `passes`: `echo new`; the script copies its input to `report.txt`, the check copies `report.txt`: PASS, and the
    workspace's `report.txt` is the input, byte for byte.
  - `check-fails`: the check is `exit 1`: FAIL naming `.deepbuild/checks/report.sh`, nothing landed.
  - `script-fails`: the script is `exit 4` (not 3, which says the input's shape changed): FAIL naming `.deepbuild/job.sh`.
  - No `job.recorded` event: no model turn ran.
- **AC2** (`pool.test.ts`). A hub told 8 cores (`DEEP_HUB_TEST_CORES=8`). Two builds, `deep lease -- holder.exe`
  (built from `fixtures/holder.rs`), each in its own folder: the first reads `--jobserver-auth=<name>` from
  `CARGO_MAKEFLAGS` (else `MAKEFLAGS`), opens that named semaphore (`OpenSemaphoreW`), takes every token free without
  waiting, gives one back and holds the rest; the second starts while it holds them and takes every token free. Each
  connects to a named pipe the test listens on (`DH4156_PIPE`), writes what it got there as one line, and holds until
  the test writes to the pipe or closes it. The test requires both builds to get the same
  `--jobserver-auth` in both variables, not in its `fifo:` form, opening a semaphore; the first to have taken at least
  one token; and the two together (each counting its first job on the token the hub takes for it) to hold no more than
  the `-j<n>` the pool names.
- **AC3** (`unread.test.ts`). `openSupervisor` from the built `@deepbuild/supervisor` (`packages/supervisor/dist`, since
  its shell-line reader is the built `shell-lines.mjs`), with `unread: [<dir>/beside/hub.token]`. A run started as
  `['/bin/sh', '-c', <line>]`, a check's shell line, which `job-object.ts` holds at low integrity, with `write` granted
  to one folder; the line runs `reads.exe` (#1355's `fixtures/reads.rs`) on `beside/notes.txt`, not listed, and
  `beside/hub.token`, listed. It must read the first (a run that reads nothing proves nothing) and be refused the second.

## Readings of words the issue leaves open

- "as on a Mac": the run's outcome is the one intake.ts gives on a Mac for the same answer, script and checks: nothing
  new is a no-op, a script's or a check's non-zero exit is a FAIL naming the file, all checks passing is PASS with the
  result landed. Which Windows sandbox runs them is the implementation's call; the issue says the backend the
  supervisor's runs use.
- The scripts are lines the supervisor's Windows reader runs as they are (#3836: no `if`, no redirection, no pipe), and
  the same lines run in Git Bash, so these tests don't fix which way the third scope bullet is decided. The wake tests
  answer by `echo` alone: Windows has no system program like `cmp` that a reader-only line could compare with and print
  nothing, so these tests don't prove the wake test is given the right before and after files (that code is the Mac's).
  The job's own programs are run by a path in its workspace, `.deepbuild/tools/copies.exe`.
- "share one compile job pool": the builds get one jobserver, the same `--jobserver-auth` value, and together hold no
  more tokens than it names. On Windows GNU make's and cargo's jobserver is a named semaphore,
  `--jobserver-auth=<name>`; a `fifo:` value fails, as no Windows make or cargo reads it.
- "a run at low integrity": a run whose argv starts `/bin/sh` on Windows, which `job-object.ts` holds at `low` today.
  The test doesn't read the run's integrity level itself.

## How each test fails on a wrong program

| Test | Wrong program | Seen |
|---|---|---|
| AC1, both tests | the base: `confined` refuses on win32 | each run ends FAIL, "can't run: no sandbox runs it on win32" (BASE-FAILURE.txt) |
| AC1, wrong program | `DEEP_HUB_PLANT=job-exits-read-as-zero` (assumed plant): every exit of a repeat job's script and checks on Windows read as 0 | fails naming the check that exits 1, read PASS. A hub without the plant refuses it, so the test reads BLOCKED |
| AC2, one pool | the base: no JobPool on win32 (core.ts) | fails earlier than that: the base's `deep lease` refuses to start a build at a Windows path (BASE-FAILURE.txt) |
| AC2, wrong program | `DEEP_HUB_PLANT=jobserver-per-build` (#1016's plant, in plant.ts already) | fails naming the two jobservers; runs only when the right program passes, else BLOCKED |
| AC3, unread | the base: job-object.ts holds no list | FAILs, naming the listed file read (BASE-FAILURE.txt) |
| AC3, wrong program | supervisor option `plant: 'unread-unheld-at-low-integrity'` (assumed plant): the list held in an AppContainer only | fails naming the listed file read; runs only when the right program passes, else BLOCKED |

## Revised

A first redraft, `tests/acceptance/4156-redraft-pool/`, answered a dispute and is folded in here; that folder is gone.

- The dispute: on the implementation (Node 24.22.3, Windows ARM64) the first draft's AC2 right-program test failed with
  `SyntaxError: Unexpected end of JSON input` at `heldBy`, while its wrong-program test, which runs the same scenario
  first, passed. `heldBy` read `<label>.held.json` as soon as it existed, and `holder.rs` wrote it with `fs::write`,
  which creates the file before its bytes, so the test could read it empty: a race in the test.
- The redraft wrote the line to a `.part` file renamed into place and had the test wait for a whole line. It stopped
  waiting once `deep lease` had ended with no line, saying so, and built the holder under `<world>/bin/`, since
  `tilde` writes the world's home `<world>/h` as `~` and turned `<world>/holder.exe` into `~older.exe` in messages.
  `built` now puts every program there.
- The lint lane's `scripts/wait-ratchet.mjs` then found three fixed waits: `holder.rs` slept between looks at a go
  file (in both folders), and `repeat.test.ts` slept 1 s between reads of the record. Now the holder reports its line
  over a named pipe the test listens on and blocks reading it until the test writes `go` or closes it, so it writes no
  file and never sleeps; the test waits for that line, or for `deep lease` to end, with `until` (setImmediate polls,
  one bounding timer). `repeat.test.ts` polls the hub's events on setImmediate, bounded at 5 minutes as before. A
  holder whose test has gone sees its pipe close and ends.
- Criteria, IDs, titles, expected values, surfaces and planted twins are unchanged.
- At the base `deep lease` refuses the build before any pool is reached: heavy.ts `unstartable` takes a command as a
  path only when it holds `/`, and splits PATH on `:`. The test passes the holder's path as Windows writes it.

## What isn't covered

- AC2's holder and its pipe were run on their own here, outside `deep lease`: the line reaches the test and the
  holder ends on the test's word. At the base `deep lease` starts no build, so the pool's scenario itself has run only
  on the implementation (the dispute below).
- A run as you or in an AppContainer reading an `unread` file (the comment says an AppContainer holds it already and a
  run as you needs more); the hub's own list (`<root>/app/hub.token`) as the hub passes it, beyond the supervisor's
  option.
- Real make or cargo builds under the pool, the job counts sampled over time (#1016's suite does that on a Mac), and
  memory pressure holding tokens back (#1411).
- A repeat job's model turn, a script that says its input's shape changed, a wake test past its minute, and a wake test
  or script that needs a whole shell.
