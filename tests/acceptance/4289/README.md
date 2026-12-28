# Acceptance tests for #4289: a run still going at its deadline is read before it is stopped

Written first and blind, at base commit `ebd6c3edf7369aa18b9ef4215ec4387420135ec3` (origin/main on 2026-12-02), from the
issue, the design and the base, before any implementation. The drafting job saw no fix, diff, other branch, other
worktree or pull request. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). There is no taste criterion, so there is no `TASTE.json`.

## Sources

- **The issue**, #4289, its body as of 2026-12-02: the account of the hangs, Scope, the six criteria and Proof.
- **The design**, `docs/technical-design.md`, How runs become one of five verdicts (`node scripts/design-section.mjs
  --issue 4289`): an overrun counts as a failed run (three overruns FAIL naming the deadline, an overrun and a pass are
  INCONCLUSIVE), Evidence states, and Where, not just what.
- **The base**, read only to learn its surfaces: `packages/checks-command/src/index.ts` (`runCommandCheck`,
  `CommandCheck`, `CommandRun`, `SETTLE_MS`, the `stdout`/`stderr` evidence and the unended failures),
  `packages/supervisor/src` (`openSupervisor`, `checkHost`, host@1's `Host`), `packages/gate/src/claim.ts`
  (`claimVerdict`) and `packages/verdicts/src/engine.ts` (the overrun rows and the send-backs' `smallest`).

## Files

| File | Criterion | What it proves |
|---|---|---|
| `ac1-timer.test.ts` | AC1 `#4289.0c3aced1` | a Vitest test that awaits a 50 ms timer forever, at a 5 s deadline, ends `overran` within 5 s + 1.5 s with a reading by hash that names `loop.test.ts` or a timer; the planted host that stops before it reads fails, naming the run |
| `ac2-spin.test.ts` | AC2 `#4289.9a9fc9b2` | a Rust `#[test] fn spins() { loop {} }`, built with cargo, gets a reading on macOS whose stack names `spins`; on Linux with no `eu-stack` or `gdb`, `no_reading` names both and the run is still `overran` |
| `ac3-stub.test.ts` | AC3 `#4289.5dac4e8c` | with a stub reader that never returns, all four processes of the run are gone by the deadline + 1.5 s, and `no_reading` names the bound; the planted host that waits for its reader fails, naming the process left alive |
| `ac4-unchanged.test.ts` | AC4 `#4289.b1d5e633` | a run with a reading and one with `no_reading` have the same outcome, cause, count and failures; three of either FAIL naming `overran its deadline 5 s`, and either with a pass is INCONCLUSIVE; a run that passes early reads nothing and its evidence is exactly the base's two digests |
| `ac5-sendback.test.ts` | AC5 `#4289.012f5745` | the send-back for criterion 1's claim, three overruns of it, quotes the frame or the timer, names the reading's hash and holds no home folder, only `~` |
| `ac6-budgets.test.ts` | AC6 `#4289.4e5f85fb` | timed: one reading of a four-process run takes at most 1.5 s, and deadline to stop grows at most 1 s over the base's 500 ms; INCONCLUSIVE off the reference Mac or above the core count |
| `helpers.ts` | | the world (record, asks, supervisor, `checkHost`), the fixture projects, the stub reader, a timing host, and the reading and stop judges |
| `lane.json`, `tsconfig.json` | | the lane and the type check |
| `BASE-FAILURE.txt` | | the base run |

## How to run

```
npm ci
npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/4289 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4289/tsconfig.json
```

`ac2-spin` looks for cargo on PATH, then in `/opt/homebrew/opt/rustup/bin` and `~/.cargo/bin`, and is BLOCKED when it
finds none. Every folder is under `/tmp/dh4289-*`, HOME included; every process a test learns of is stopped by its PID.

## Surfaces this suite chose

The issue leaves these open. Each is the narrowest the issue's words allow, read off the run's row (`CommandRun`) and
its `evidence`, as "Every criterion reads a run's row and its evidence in the record" says.

- **The surface under test** is `runCommandCheck` from `packages/checks-command`, on a real supervisor
  (`openSupervisor`) through `checkHost(supervisor).host`, as the hub's command kind runs it. AC4 and AC5 judge the runs
  through `claimVerdict` from `packages/gate`.
- **The reading's evidence entry** is one string in `CommandRun.evidence`, after `stdout <sha>` and `stderr <sha>`:
  `reading <sha256>` when one was taken, or `no_reading <reason>` when not. AC2's Linux reason names each reader looked
  for; AC3's names the bound as `1.5 s` or `1500 ms`.
- **The reading itself** is on the run as `CommandRun.reading: { text: string; sha256: string; ms: number } | null`.
  `text` is what was read (the Node report's JavaScript stack and live handles, and the platform reader's stacks),
  `sha256` is the SHA-256 hex of `text` and equals the evidence entry's hash, and `ms` is how long the reading took. A
  run that reads nothing has `reading` absent or null.
- **The send-back** is `verdict.send_backs[].smallest`. For an overrun with a reading, it quotes the frame or the handle
  and names the reading's hash. A home folder in a frame's path is written `~`; AC5's checkout is under HOME
  (`~/work/loop-*`) so a path in a frame shows it.
- **The stub reader** is named by the variable `DEEP_TEST_STACK_READER`, read from the hub's environment at the
  deadline: the absolute path of a program the host runs in place of the platform's reader. The suite's stub records
  its PID and never returns; the suite stops it by that PID.
- **The Linux readers**, the issue's "short list the task names", are `eu-stack` and `gdb`, in that order.
- **The bound** is 1.5 s (`BOUND_MS`). AC1's run must end within the deadline plus the bound, measured from the host's
  start to the end of its wait. AC3's stop must come within it, and every process found in the run's process group a
  second before the deadline must be gone by then.
- **Deadline to stop** (AC6) is the time from the run's start plus its deadline to the first `SIGKILL`, `SIGTERM` or
  `SIGINT` sent through host@1. On the base it is `SETTLE_MS`, 500 ms, pinned here as `BASE_DEADLINE_TO_STOP_MS`.
- **The four-process run** (AC3, AC6) is `node four.mjs`, which starts three more Node processes, each awaiting a timer
  in a loop.

## Planted names to add

`CommandCheck.plant` gains these names (`packages/checks-command/src/index.ts`, its `Plant` type):

| Name | Wrong program | Fails |
|---|---|---|
| `stops-before-reading` | the run is stopped at its deadline before anything is read, and keeps no `reading` entry and no `reading` | `ac1-timer.test.ts`'s second test: the judge that passes the real host finds no reading, naming the run |
| `waits-for-reader` | the stop waits for the stack reader to return, however long it takes | `ac3-stub.test.ts`'s second test: with the stub reader, a process of the run is alive at the deadline plus 1.5 s, and the judge names its PID |

At the base, `CommandCheck.plant` has neither name, so the suite casts them in. AC1's twin is BLOCKED until the real host
keeps a reading, and AC3's twin fails because the base's stop doesn't wait.
