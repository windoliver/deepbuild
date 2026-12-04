# Acceptance tests for #1520: the hub keeps the Mac from idling while its work runs, and lets it sleep when done

Written first, blind, by a job that never saw an implementation of #1520 (none existed). The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- Issue #1520 as of 2026-12-02: its problem, Scope, the seven acceptance criteria, Proof ("A real hub on a real Mac
  with real `caffeinate`, read through `pmset`. The sleep itself is stepped with the test clock.") and Depends on (none).
- `docs/technical-design.md`: Numbers version 0 has to hold, its **Load** paragraph (the one idle-sleep assertion, the
  `caffeinate -i -w` child, the open ask that holds nothing, `machine.slept`, the run's page, the timing check that
  reruns once), the Proof section (Criteria to tests, Wrong programs, Dogfooding) and `AGENTS.md`.
- The base commit `307789637` (origin/main), read for its surfaces only: `packages/hub/src/server.ts` (the clock,
  `DEEP_HUB_TEST_CLOCK_STEPS` and `test.clock`, the cli role's methods), `core.ts` (`testClock`), `hub-control.ts`
  (`run.start`, `run.output`), `runs.ts` (a run's start and its `run.finished`), `starts.ts` (`deep start approve`),
  `gate-runner.ts` (a timing check's run under load set aside and rerun alone, `run.under_load`), `beat.ts`,
  `packages/reading/src/links.ts` (`deep read run:<id>`), `packages/cli/src/main.ts` (the commands). Sibling suites
  for form and helpers: `tests/acceptance/996` (run.start on a real hub, the cli line protocol), `352` (the timing
  check through a played Claude Code session), `965` (the stepped clock), `1325` (a stand-in `claude` for
  `deep start approve`).

## Run

```sh
npm ci                                      # once, if node_modules is missing or stale
npm run build --workspaces                  # every test starts `deep hub run` from packages/cli/dist
cargo build -p deep-hook                    # the hub refuses to start without target/debug/deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1520
node node_modules/typescript/bin/tsc -p tests/acceptance/1520/tsconfig.json
```

Node 24.22 (`.node-version`), macOS (pmset and caffeinate are macOS's). No network, no model, no `claude` binary, no
root, no prompt. Each file needs a few minutes; `timing.test.ts` needs up to 40 on a loaded machine (its definition
can take minutes to lock).

**Run alone.** `pmset -g assertions` is machine-wide, so `lane.json` puts the suite on the one-at-a-time line. Within
the suite the files may run in parallel: each counts only its own hub's assertions (below).

**What it touches.** Every folder is under `/tmp/dh1520-*`, HOME is a temp folder for the hub and every `deep`
command, and the user's live hub (`~/.deepbuild`) is never read or written. `pmset` runs only as `pmset -g assertions`
and `pmset -g custom`: it reads, never sets, and the Mac is never slept. Processes are stopped by PID only: those the
suite started, those its own hubs started (seen in their process tree, or named by `process.tracked` in their own
record), each while it keeps the start time first seen for it.

**Load.** Written at a 1-minute load of 100 to 270 on this Mac. Timeouts are generous; a read that can't be made in
time stops the test `BLOCKED` or `INCONCLUSIVE` (never a pass). Two allowances are the suite's own: the hub may take 5 s
from a run's start to hold its assertion (AC1), and each "30 s after" read is made at 31 s.

**Waits.** A wait polls the record (`events.read`) or `pmset -g assertions` until what it waits for holds, and gives
up at a deadline as `BLOCKED`, `INCONCLUSIVE` or a failure. Under the owner's rule for this suite, the fixed waits left
are absence windows, each marked `// absence: <tag> <why>` beside it: AC1's read 31 s after the run ends, AC3's read
2 s after the kill, AC4's 40 s of reads with only the ask open, AC6's 10 s into the first run before the step and 5 s
after the verdict, and AC7's 15 s before the baseline and 35 s after the run. AC5 steps the clock once the run is in
the record as started and not finished, and reads the record once the run has finished and a `machine.slept` is in
it (or 5 s after the finish).

## The surface

- **The hub**: `deep hub run` with HOME a temp folder (root `<home>/.deepbuild`), `DEEP_HUB_TEST_CORES=4`, read
  through its socket with the cli role and the control token.
- **A fixture check**: `run.start` (`/bin/sleep <n>` in a temp folder, a check name, a claim handle, a commit), as a
  claim's check is started through the supervisor (#27). Its `run.started` and `run.finished` are read through
  `events.read`; a run's end is when the test sees its `run.finished`.
- **The hub's assertion**: a `PreventUserIdleSystemSleep` row of `pmset -g assertions`, under "Listed by owning
  process", whose owning process is a descendant of the hub's PID, or a `caffeinate` whose arguments wait on the hub's
  PID (`-w <pid>`). Every other row (other sessions' caffeinate, Claude Code's own, powerd's) is never counted.
- **An open ask with nothing running**: `deep start approve --repo … --issues 1 --agents claude-code …`, which raises
  one authority ask and starts nothing until it is answered; a stand-in `claude` on the home's login PATH only prints a
  version the facts cover.
- **The sleep**: the hub started with `DEEP_HUB_TEST_CLOCK_STEPS=1`, and `test.clock` `{ advance_ms: 7200000 }` (#965):
  the hub's clock jumps 2 h while the wall clock doesn't, which is what the hub's 1 s beat sees when a Mac wakes.
- **`machine.slept`** (new): one event in the record per sleep, whose data holds its start and end (the test accepts
  two of its numbers 2 h apart, or a duration of 2 h, each within 5 minutes).
- **The run's page**: `deep read run:<id>`, the run's text as `deep` prints it from the record. SURFACE, guessed: the
  issue says the pause "reads on its page" ("paused, the Mac slept 2 h", inside #1453's run row and page) and names no
  text surface, so the test reads the one the base already prints for a run handle and expects `paused` and
  `slept 2 h` in it.
- **A timing check**: as in #352's suite, a Claude Code session played through deep-hook under a stand-in agent
  process (`fixtures/agent.mjs`), its definition handed to the kernel (`DEEP_HUB_TEST_DRAFTS`) with one requirement
  checked by `.deepbuild/checks/speed.sh` and `timing: true`; the gate runs it on the stop's claim. The load the hub
  reads (`DEEP_HUB_TEST_LOAD`) stays at 0.5 on 4 cores, so no run is ever under load and only the sleep can set one
  aside. The rerun, the first run and the verdict are read from `run.started`, `run.finished` and `verdict.made`.
- **Settings and prompts**: `pmset -g custom` before the hub starts and after it stops; `ask.created` in the record
  and `deep inbox --json`.

## Criteria to tests

Each test's name carries its criterion's tag (`#1520.<first 8 hex of the SHA-256 of the criterion's text>`).

| Criterion | File | What it asserts |
|---|---|---|
| AC1 `#1520.14eb37c8` | `hold.test.ts` | a 60 s fixture check: every pmset read from 5 s after its start to its end shows one `PreventUserIdleSystemSleep` of the hub's, from one child; 31 s after it ends, none. A hub that holds it for its whole life fails at the last read, its message listing the assertion left behind with its process. |
| AC2 `#1520.2f9bf4f3` | `ac2-redraft/overlap.test.ts` and `ac2-redraft-2/overlap.test.ts` | the blind redrafts that replaced this row's first draft. The first draft started two `run.start` checks on the slow lane, where the second waited for the first on every run, on the base and on the work alike (the first redraft found the slow lane had one slot at the cores that suite gives the hub), so the checks it needs never overlapped and it could end only `INCONCLUSIVE`. Two blind redrafts, written from the issue, the design and the base alone, made the checks overlap (one through the gate's journey checks with more slow slots, one with two `run.start` checks it saw overlap in the record on the base), failed on the base at their assertions and passed on the work, which decides against the first draft (design: Dogfooding). See each redraft's README and `BASE-FAILURE.txt`. |
| AC3 `#1520.2a47c7e1` | `crash.test.ts` | a 300 s check runs and the hub holds its assertion (read until it does, up to 60 s); SIGKILL to the hub's PID; 2 s later no assertion of the hub's, nor of the PIDs seen holding it. |
| AC4 `#1520.3723b73b` | `ask.test.ts` | `deep start approve`'s ask open and no run: no read in the 40 s after it is raised shows an assertion of the hub's. Control in the same test: a check then started on the same hub must hold one within 20 s. |
| AC5 `#1520.ff0ab501` | `sleep.test.ts` | a 40 s check with a 10-minute deadline, the clock stepped 2 h once the run is in the record as started and not yet finished: exactly one `machine.slept` spanning the 2 h; the run's `run.finished` outcome is `passed` (a hub that counts the gap against the deadline fails here, the message naming the check); no stop of the run at its deadline; `deep read run:<id>` says `paused` and `slept 2 h`. |
| AC6 `#1520.a3bd04e2` | `timing.test.ts` | the timing check's first run on the claim is stepped over 2 h 10 s in and fails (its time comes 75 s after the stop): two runs of the check on the claim; the first's finish stays in the record; the rerun starts after it ended and runs alone (no other run starts, ends or is going meanwhile); the rerun passes and the verdict is PASS, so the failed first run counted neither way. |
| AC7 `#1520.9d58db06` | `settings.test.ts` | `pmset -g custom` the same before the hub starts and after a 30 s check and the hub's stop; no `ask.created` but the hub doctor's setup asks of a fresh home (`data.proves` starting `doctor `, raised about Claude Code's settings whether or not anything runs; one naming sleep, awake, caffeinate, pmset or a power setting still counts), and `deep inbox` lists no other ask. Control in the same test: the hub held its assertion at some read while the check ran. |

AC4 and AC7 would pass on a hub that never holds anything; their controls make that hub fail them too, after the
criterion's own assertions have been read.

## On the base

All seven fail at an assertion: the base hub holds no idle-sleep assertion, records no `machine.slept` and never
reruns a check for a sleep. `BASE-FAILURE.txt` holds the run on `307789637`.
