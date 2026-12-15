# Acceptance tests for #1650: a crash in what you're building is evidence

Written first and blind, at base `80408a1fe0` (main), from the issue, the design and the base, before any
implementation. The drafting job saw no fix, diff, other branch, other worktree or pull request. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Sources

- **The issue**, #1650, as read on 2026-12-15: the problem, Scope, the ten criteria (AC1 to AC10 in the body's order),
  Proof, and the owner's comment on what `sample` shows of a node process (context: the criteria's fixtures are C).
- **The design**: Evidence and Verdict (`node scripts/design-section.mjs --issue 1650`), and in
  `docs/technical-design.md` How runs become one of five verdicts ("a crash of what the check runs is failed", "every
  non-PASS check result also becomes an open item", "a run the supervisor stops at a limit its start set ... is
  stopped too", a loaded run is uncounted), Reading by reference (`ev:<sha256>`), Privacy, Dogfooding.
- **The base, for surfaces only**: `packages/checks-command/src/index.ts` (`runCommandCheck`, `CommandRun`, `outside`,
  `halt`, `reading`, `plant`), `standing.ts`, `shell.ts` (`untraced`); `packages/supervisor/src/types.ts`, `supervisor.ts`
  (`read`, the scan, `own_sandbox`), `stacks.ts`; `packages/evidence/src/scrubbing.ts`; `packages/gate/src/claim.ts`;
  `packages/verdicts/src/engine.ts` and `types.ts`; `packages/hub/src/open-items.ts`, `runs.ts`, `stop-reply.ts`; the
  suites 1409, 30, 3220 and 1431 for their form.

## Run

On macOS (Apple silicon) with Node 24.22, `cc`, `strip`, `nm` and `/usr/bin/sample`, from the repository root:

```sh
npm ci
npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1650 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1650/tsconfig.json
```

- The builds give the supervisor its native helper, and the command check's scrub its `deep-evidence` helper
  (`target/debug/deep-evidence`), without which every run throws before its result. `fixtures/crash.c` is built
  with `cc` once per test process, into folders under `/tmp/dh1650-*` removed after each file.
- `HOME` is a temp folder and the agent's own `CLAUDE_*` and `DEEP_*` variables are removed first, so a reader that
  looks for reports by `$HOME` finds none: the OS writes them by the process's user ID.
- The crashes write real reports into `~/Library/Logs/DiagnosticReports`. Each file removes the reports named `crash`
  whose PID its own runs printed or whose parent is its own test process, and no other.
- About three minutes. `lane.json` runs the folder alone (timing).

## What the tests drive

Every run is a real command check: `runCommandCheck` (packages/checks-command) with the supervisor (`openSupervisor`
on a real record and asks core, as #1409's suite opens it) as its `host`, its checkout the folder the fixture was
built in, and `outside: true`. A native binary is a program the command check's tracers can't see into, so a
sandboxed check of `./crash` reads `uncounted` (`untraced program ./crash`) at the base; `outside` is the base's one
way a check runs a native test binary and keeps its exit, as the issue's "a check keeps its exit status and output"
says it does today, though at the base that run reads `uncounted` too (`reads: no trailer`). Verdicts come from
`claimVerdict` (packages/gate), the runs passed as its `RecordedRun`s.

| Surface | Fields | What it answers |
|---|---|---|
| `CommandRun.cause` (new) | absent, or one of the three below, by `cause` | why the run ended, when it wasn't on its own; a run that ends on a failed assertion has none |
| `{ cause: 'signal' }` | `signal` (`'SIGSEGV'`), `pid` (the process that ended on it), `report: { text, sha256 } \| null`, `frames`, `key: string \| null` | the OS's crash report matched to that PID, kept scrubbed, `sha256` of `text`; null when none came within 10 s |
| a frame of `frames` | `image` (the binary's file name, `crash`, `dyld`), `offset` (bytes from that image's load address), `symbol` (the function, or exactly `'unsymbolized'`), `file`, `line` (from the build's debug symbols, else null) | the crashed thread's frames, innermost first |
| `{ cause: 'memory' }` | `pid`, `peak_mb`, `limit_mb`, `pressure: string \| null` | a process the OS ended for memory: its peak resident size, the limit that applied, the pressure when it was killed under its limit |
| `{ cause: 'deadline' }` | `sample: { text, sha256 }`, `busy: { thread, frames: string[] }` | the stack sample taken before the stop at the deadline; the thread that held the processor longest, its frames innermost first |
| `CommandRun.evidence` (base) | one entry naming `report.sha256` or `sample.sha256`; `crash report not found` when none came | the run's evidence list |
| `CommandCheck.memory_mb` (new) | MiB | the check's own declared memory limit (below) |
| `Verdict.open_items[].count` (new) | number | how many runs share the item: a crash's item is keyed by its crash key |
| `Verdict.send_backs` (base) | the send-back naming the check, as `JSON.stringify` gives it | what the agent is sent back with |
| `DEEP_TEST_DIAGNOSTIC_REPORTS` (new, tests only) | a folder | where the reader looks for crash and memory-event reports in place of the real user's `~/Library/Logs/DiagnosticReports` and `/Library/Logs/DiagnosticReports`; read from the hub's environment when a run ends |
| `CommandCheck.plant` (base, new values) | the plant names below | the planted wrong programs |

## How the issue was read

- **Matched by PID.** The fixture prints `pid <n>` first. The test finds the OS's own report for that PID itself and
  asserts the run's report is that one: same `pid`, `procLaunch` and `incident_id`. The reader is free in how it
  matches beyond PID and start time, but `$HOME` is a temp folder, so it must look by user ID.
- **"Symbolized from its dSYM"** (AC1): `cc -g -O0` writes `crash.dSYM` beside the binary; the top frame reads
  `crash_here` in image `crash`, at `crash.c` and the line of `*target = 1650;`, a line only the debug symbols give.
- **"Unsymbolized"** (AC2): the same source built with `cc -O0` and `strip`, no dSYM. Every frame in image `crash` reads
  `symbol: 'unsymbolized'` with no file or line, and the top one's offset lies inside `crash_here`'s bytes as `nm` read
  them before the strip. The stripped binary keeps only `__mh_execute_header`, so a symbolizer that names the nearest
  exported symbol gives that name.
- **Two crashes within a second** (AC3): two checks of one binary started together; the test asserts the OS's two
  reports' `procLaunch` lie within a second, else it is BLOCKED.
- **AC4's report** is the OS's real report for the run's PID, copied by the test into the `DEEP_TEST_DIAGNOSTIC_REPORTS`
  folder with `procPath` under `/Users/<made-up name>/` and an `asi` line `DEPLOY_TOKEN=<token>`; the run is given
  `DEPLOY_TOKEN` in `CommandCheck.env`. Both are built at run time. The kept `report.text` holds neither, and still
  holds the PID and `SIGSEGV`.
- **The send-back** (AC5) is the `Verdict.send_backs` entry naming the check: it holds `SIGSEGV`, `crash_here` and
  `ev:<report.sha256>`, the handle of the kept report, and its `JSON.stringify` is under 1,500 characters. With
  `DEEP_TEST_DIAGNOSTIC_REPORTS` an empty folder, the run's evidence and its send-back read `crash report not found` and
  the verdict is FAIL. The 10 s wait is not shortened: that test takes 10 s a run.
- **The crash key and its open item** (AC6, AC7): `cause.key`, compared for equality only. Two FAILs are two checks of
  one claim, each with one run of the fixture; `Verdict.checks` holds both as FAIL and `Verdict.open_items` holds one
  item, `count: 2`. "Rebuilt at a different load address": `-image_base` is ignored for a PIE here, so the rebuild
  (`-DPADDED`) puts a function before `crash_here`, moving its offset in the image, and ASLR loads each run at another
  base; the test asserts both moved. AC7's two checks (`crash_here`, `crash_there`) give two items, each `count: 1`.
- **"Its own declared limit"** (AC8, AC9) is `CommandCheck.memory_mb`, the check's own, as `deadline` is. It differs from
  #1409's `StartSpec.limits.memory_mb`: that is the host's limit, which the supervisor's scan enforces by stopping the
  run, and a run stopped so reads `stopped`, INCONCLUSIVE (#1409's AC3, which still stands). `memory_mb` is what the
  run may take; the OS ends the process, and passing it is the product's failure. The hub never stops the run at it:
  this suite's runs are `outside`, which the supervisor's scan can't read.
- **The planted OS** (AC8, AC9): macOS sets no per-process memory limit without privileges, and writes a memory-event
  report only when it kills. So the test plays the OS: the fixture (`crash alloc <MiB> <beat file>`) writes
  `<pid> <MiB written>` after each 1 MiB block; at the mark the test sends SIGKILL to that PID and then writes a
  memory-event report into the `DEEP_TEST_DIAGNOSTIC_REPORTS` folder, `JetsamEvent-<date>.ips`: a header line
  `{"bug_type":"298","timestamp","os_version","incident_id"}`, then a body
  `{"incident","date","memoryStatus":{"pageSize":16384},"largestProcess","processes":[{"pid","name","reason","rpages","lifetimeMax"}]}`,
  where `rpages` and `lifetimeMax` are the MiB written in 16 KiB pages. The run limit's kill is at 1,024 MiB with
  `reason` `per-process-limit`; planted machine pressure kills at 200 MiB with `reason` `vm-pageshortage`. FAIL then
  means `cause.memory`, `peak_mb` >= 1024, `limit_mb` 1024; the pressure means INCONCLUSIVE with `pressure` set and a
  verdict reason matching `pressure`. AC9's 20 MiB run is killed by the test with no report written, and carries no
  `memory` cause.
- **The deadline's sample** (AC10): `crash stuck` spins in `stuck_here` past `deadline: 5000`. `cause.sample.text` holds
  `stuck_here`, `sha256` is its digest and the evidence names it; `stuck_here` is among `cause.busy.frames`' first
  three. Taken after the stop, the sample is empty and fails.
- **Not tested**: Linux's control-group kill count, the 2 s sample length, the deadline's send-back, reading the
  handle through `deep read`, and a lock held longest. Each test is one run per case, no retries.

## Planted programs

Each is selected by `CommandCheck.plant` and run by its criterion's own test beside the right program, through the
same judge, which must fail it naming what the criterion names. `twins.json` maps the criterion IDs to them. None is a
folder laid over the checkout.

| Plant | Criterion | Its wrong behaviour | The test fails naming |
|---|---|---|---|
| the merge base | AC1 `#1650.5af90088`, AC10 `#1650.b77894d0` | evidence holds the exit status alone | the missing report, the missing sample |
| `nearest-exported-symbol` | AC2 `#1650.2a4ffd7c` | a stripped frame is named by the nearest exported symbol | the frame, `crash +0x<offset>` |
| `crash-report-by-name` | AC3 `#1650.b4cbff17` | the report is found by binary name alone | each run whose report is another PID's |
| `missing-report-passes` | AC5 `#1650.4915cae2` | a crash with no report reads PASS | the verdict |
| `missing-report-unsaid` | AC5 `#1650.4915cae2` | a crash with no report says nothing of it | the missing words |
| `crash-key-by-address` | AC6 `#1650.03aa1028` | the key hashes frame addresses | both keys |
| `crash-key-by-signal` | AC7 `#1650.52ceb4ad` | the key is over the signal alone | the two crashes' top frames |
| `memory-read-as-exit` | AC8 `#1650.aa6838f9` | both memory ends read as an exit 137 or a SIGKILL, no `memory` cause | the run |
| `every-sigkill-is-memory` | AC9 `#1650.6926afa1` | every SIGKILL is a memory kill | the run |
| `stops-before-reading` (base) | AC10 `#1650.b77894d0` | samples after it stops the process | the empty sample |

AC4 names no wrong program.

## Base run

`BASE-FAILURE.txt` is the record of one run at the base after both builds: all 11 tests fail at a named assertion,
naming the missing report, key, cause or sample. AC9's criterion half is a guard there (nothing carries a cause at the
base) and the test fails only at its planted half. At the base an outside run of the native fixture reads `uncounted`
(evidence `reads: no trailer`), so its claim reads `pending`, not FAIL; AC5's first test stops there. The OS writes no
more crash reports for a program name once it keeps 25; the suite removes the ones its own runs made.

## Files

- `report.test.ts` AC1 to AC4, `sendback.test.ts` AC5, `key.test.ts` AC6 and AC7, `memory.test.ts` AC8 and AC9,
  `deadline.test.ts` AC10.
- `helpers.ts`: the IDs, temp folders, the fixture's builds, the world, a run of the fixture, the OS's reports by PID,
  the planted OS, the claim, and the judges.
- `fixtures/crash.c`: `here` (`crash_here` dereferences null), `there` (`crash_there`), `alloc`, `stuck`.
