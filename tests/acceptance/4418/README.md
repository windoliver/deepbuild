# Acceptance tests for #4418: SpoolAndPowerCut, the spool's rename race and side effects replayed across a hub crash

Written first, blind, by a job that saw only issue #4418 (body, evidence-status note and its one comment, as of
December 3, 2026), the design (`node scripts/design-section.mjs --issue 4418`: the hook protocol's spool, and Data) and
base commit `74cdf84fb`. No fix was read or looked for. The implementing agent doesn't edit these files (AGENTS.md,
Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

Read at the base for surfaces only: `packages/hub/src/spool.ts`, how `packages/hub/src/core.ts` builds `Spool`
(`spoolAt`, `replayed`, `tryNetwork`), `packages/hub/src/vfs.ts` (`DEEP_HUB_TEST_VFS`: `points`, `cutAt`),
`packages/hub/src/reach.ts` (`apiHost`), `crates/deep-hook/src/spool_file.rs`, and as models
`tests/acceptance/4414/model.test.ts`, `tests/acceptance/2783/`, `tests/acceptance/315/{cut.test.ts,helpers.ts}`,
`packages/hub/test/{replay,reach}.test.ts`.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
NO_COLOR=1 JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4418/model.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4418/stress.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4418/crash.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4418/replay-wait.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4418/tsconfig.json
```

From the checkout's root with the repo's Node. The folder runs alone by its `lane.json`: TLC under Java, real hub
processes and 100 deep-hook processes; `replay-wait.test.ts` is its timed file. A missing build, Java or jar fails
with a message starting `BLOCKED:`, never a pass.

Safety: every hub and deep-hook runs with `HOME` set to its own folder `/tmp/dh4418-*`, with no `DEEP_`, `ANTHROPIC_`
or `CLAUDE_` variable of the caller, and is stopped by its PID; the folders are removed after each test. The one
network use is a TCP listener on 127.0.0.1 that the test owns; the hub's API host is pointed at it through the test
home's `~/.claude/settings.json`.

## Criteria to tests

Tags are `#4418.` plus the first 8 hex of the SHA-256 of the criterion's text, as `criterionId` in
`scripts/proof-change.mjs` computes it.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4418.91634400` | Hardened `SpoolAndPowerCut.tla`, 0 violations of `NoLostSpooledEvent`, `AtMostOnceSideEffects` | `model.test.ts` | TLC checks formal/tla/SpoolAndPowerCut.tla with its .cfg and finds 0 violations |
| `#4418.91634400` | (its planted twin) | `model.test.ts` | TLC finds each of the two invariants violated by some planted formal/tla/SpoolAndPowerCut.\<plant\>.cfg |
| `#4418.893d3ed7` | 100 slow deep-hook writers and a replaying hub lose 0 events | `stress.test.ts` | 100 slow, delayed deep-hook writers spool while a running hub replays the spool |
| `#4418.893d3ed7` | a planted rename + read + rm hub fails while a writer holds the old fd | `stress.test.ts` | a writer holding the old spool file's fd writes its line after the hub has read the moved file |
| `#4418.893d3ed7` | 0 ms fixed sleep | `replay-wait.test.ts` (timed) | a hook that finds one line spooled settles within 50 ms of a hook that finds none |
| `#4418.9858deca` | crash at `spool_removal` and restart run each hook's side effects at most once | `crash.test.ts` | cut right after the FULL commit that precedes the spool's removal, then restarted |
| `#4418.9858deca` | | `crash.test.ts` | cut right after the spool_removal point, then restarted |
| `#4418.10f75dd0` | #21, #315, #1687 spool replay suites pass unchanged | none here | the suites listed below, run as they are |

### Model

`model.test.ts` is 4414's, with the model `SpoolAndPowerCut` and its two invariants: the `.tla` and `.cfg` exist in
`formal/tla/`, the `.cfg` has an `INVARIANT(S)` section naming both, the `.tla` defines both (`Name ==`), and TLC prints
no `is violated`, `Error:` or `TLC threw`, prints `Model checking completed. No error has been found.` and exits 0.
The second test runs TLC on every other `SpoolAndPowerCut.*.cfg` there and needs each invariant reported violated
under one of them: the model's planted twin, standing for the issue's two counterexamples.

### Writers and a replaying hub

The writer is the real deep-hook (`target/debug/deep-hook claude-code PreToolUse`), whatever way the change makes it
spool: the issue's Scope moves the spool to per-hook files, so the test never names a spool file the writers make. Its
`~/.deepbuild/config.json` points its hub address at a socket nobody listens on, so all 100 spool, while a hub runs
on the same root (`deep hub run`, listening on `<root>/hub.sock`). Each writer is stamped with
`DEEP_HOOK_TEST_CLOCK_NS` and is made slow without a timer: it is stopped (SIGSTOP) as it spawns, and a second home's
deep-hook, pointed at the hub's socket, sends live SessionStarts back to back, each of which starts a replay. As each
live hook ends, every running writer is stopped again at random (two stops per writer at most) and four stopped writers,
at random, are continued (SIGCONT), so some are stopped between opening and writing, and live hooks run until every
writer has ended. Asserted: every writer exits 0, and once the record holds every stamp (watched on the state folder,
90 s at most), each of the 100 is in the record (`ledger.db`'s `events`, by `seq`) exactly once.

The old-fd test is the criterion's planted hub, which is the base's: the spool is the design's legacy
`spool/spool.jsonl` (the Scope keeps its drain for upgrades), 300 lines in it, and the test holds an fd open on it
for appending, as a writer that opened it before the hub moved it. The hub starts under the test VFS with a `points`
file; once the hub's `spool_read` point is written (the moved file was read; the points file's folder is watched), the
test writes one more line through the held fd. Each start then runs until the spool folder is empty and the record
holds the lines it should (30 s at most, so a lost line ends in a failure rather than a hang): that hub, then a second
start with no VFS. Asserted: each of the 300 is recorded once, and
the late line is recorded once.

### No fixed sleep (timed)

An in-process core (`createCore` from `packages/hub/dist/hub-runtime.js`, HOME moved to the test's folder) takes a
SessionStart hook seven times with nothing spooled and seven times right after one legacy line was appended to
`spool/spool.jsonl`; a hook waits for a replay it starts. Asserted: the fastest hook with a line spooled is under
50 ms slower than the fastest with none. The reading names each time and the load. 50 ms is this job's margin for
"0 ms fixed sleep": the base's sleep is 100 ms.

### Crash at spool_removal

Three hooks of one session are spooled as legacy lines: SessionStart, UserPromptSubmit and a StopFailure with
`error: server_error` (the stop whose replay runs `tryNetwork`). The home's `~/.claude/settings.json` sets
`ANTHROPIC_BASE_URL` to the test's listener, so each `tryNetwork` try is one counted TCP connection.

An uncut reference pass under the test VFS numbers the durable points, then the home is restarted once with no VFS;
its probes and its count of each event kind naming the session are kept. The first test cuts (`cutAt`) right after
the last FULL `commit` point before the first `spool_removal` point: the issue's "between `sync()` and `rmSync()`" on
the base, where the removal point comes after `rmSync`. The second cuts right after `spool_removal` itself, the
point's name in the criterion, for a change that moves it. A pass whose last point isn't the asked one runs again,
three tries at most. After the cut, a restart with no VFS, which runs until the spool folder is empty and the record holds the three hooks
(watched on the spool and state folders, 30 s at most). Asserted: each spooled hook's ID is recorded once; the
listener saw at most 1 connection across the cut run and the restart; and no event kind naming the session is
recorded more often than in the uncut reference (asks, holds, readings and counters are such events).

## Waits

No test waits for time to pass. Each waits on an event: a process's exit, the hub's ready line, a file change in a
watched folder (`fs.watch`), or a live hook's end. One timer, `deadline` in `hub.ts`, bounds those waits so a missing
event fails the test instead of hanging it, marked `// deadline:` for `scripts/wait-ratchet.mjs`.

## Twins

| Twin | Criterion | Plants |
|---|---|---|
| `stop-probes-host-twice` (`twins/…/lines.json`) | `#4418.9858deca` | `tryNetwork` in `core.ts` tries the API host a second time for each server_error stop |
| planted `.cfg` files | `#4418.91634400` | the model's own, asserted by its second test (a blind job can't know a model's lines) |
| the base | `#4418.893d3ed7` | the old-fd test's planted hub, rename + read + rm, is the base's `Spool.replay`; and the timed test's sleep is the base's 100 ms |

Twins are kept in line form, not as copied whole files: `scripts/twins-lint.mjs` fails a twin folder holding a whole
file. No line twin of `spool.ts` is given: the Scope rewrites it, so no line a blind job can name is sure to survive.

## At the base

- `model.test.ts`: both fail, no `formal/tla/SpoolAndPowerCut.tla` (expected red).
- `crash.test.ts`: the first test is expected red for the criterion's reason: the restart replays the kept
  `replay-<ulid>.jsonl` and runs `tryNetwork` again (2 connections). The second is expected green at the base: its
  removal point comes after `rmSync`, so nothing is replayed twice; it guards a change that moves the point.
- `stress.test.ts`: the old-fd test is expected red (the late line lands in the moved file after it was read and is
  removed with it). The 100-writer test is expected green at the base, as the owner's comment and the evidence note
  say: deep-hook re-checks the spool file's inode after its write and writes again to the new file
  (`spool_file.rs`), so this job could not make it red with the real writer. It is a regression guard.
- `replay-wait.test.ts`: expected red, the base's 100 ms wait.

None of this was run by this job (no build, vitest or TLC was allowed it); the parent session runs them at the base.

## AC4: the existing spool replay suites, run unchanged

- #21: `tests/acceptance/21/replay.test.ts` (and `21/sessions.live.test.ts`, which spools through deep-hook).
- #315: `tests/acceptance/315/spool.test.ts`, `315/spool-ac7-redraft.test.ts`, `315/cut.test.ts`,
  `315/failopen.test.ts`.
- #1687 (the core split into seams, `Spool` its own seam): its README names those same spool suites as its
  behavioural proof (`tests/acceptance/1687/full/README.md`, "Transcript/backfill and spool"), and its structure
  tests `tests/acceptance/1687/full/structure.test.mjs` and `tests/acceptance/1687/ownership-redraft/` keep Spool's
  options and replay wiring.
- The hub's own: `packages/hub/test/replay.test.ts`, `replay-sync.test.ts`, `reach.test.ts`.

A conflict the implementer must report rather than resolve: `315/cut.test.ts` asserts that 1,000 and 200 spooled hooks
land in one spool file (`files.length === 1`) and reads only `*.jsonl` spool files; the Scope's per-hook `.hook`
files would fail it unchanged. That is a dispute between #4418's Scope and AC4, for the owner.
