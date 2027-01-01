# Acceptance tests for #6357: a refused start waits before the next try

Written first, blind, from issue #6357 as of 2026-12-25 (scope, six criteria, proof; no comments), the design and the
base commit `8c715348ca`, by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#6357.0e02b605` | three ready issues, an uncovered version, ten minutes: at most 7 `--version` calls, one `start.refused`, three rows naming the version and the next try; a planted run with no wait fails, naming its count | `wait.test.ts` |
| AC2 | `#6357.5b533588` | back on a covered version, the first issue starts at the next try as attempt 1, and the wait is 10 s again | `wait.test.ts` |
| AC3 | `#6357.91c0c3d7` | two approved agents, one refused: the other agent's issues start as today | `other-issues.test.ts` |
| AC4 | `#6357.e6d8fa68` | the first issue's start throws: the second starts in the same pass, the first's row carries the message, both rows recorded; a planted pass that lets the throw out fails, naming the issue | `other-issues.test.ts` |
| AC5 | `#6357.e8c6d842` | a start that fails after its worktree was made leaves no worktree or branch over three tries; an earlier attempt's worktree stays with its files; a planted start that cleans both fails, naming the lost file | `left-behind.test.ts` |
| AC6 | `#6357.90a539ed` | a pass over 500 waiting issues runs no process and appends no event | `budget.test.ts` |

Each test's name is its criterion's ID and full text (`#6357.` and the first 8 hex digits of SHA-256 of the criterion's
text, white space collapsed, as `scripts/proof-change.mjs` computes it).

## What was read

- Issue #6357; the design's Attempt and plan, Wrong programs and Dogfooding; AGENTS.md.
- At the base: `packages/hub/src/work.ts`, `starts.ts`, `plant.ts` and `beat.ts`, `core.ts` for `test.clock`,
  `agent-files.ts` for how a settings file is written through a link, `packages/hub/test/work-settles.test.ts`, the
  schemas of `start.approval`, `start.refused` and `ask.answered`, and both agents' facts files.
- The suites `1332` (its `World`, imported by path), `29` (`control`, `failureOf`), `1335` and `5167`.

## The world

AC1 to AC5 run in #1332's `World`: the real hub, a played forge on 127.0.0.1, played agents, a temp HOME.
`SteppedRun` in `helpers.ts` changes two things in it before any run is raised:

- The hub is restarted with `DEEP_HUB_TEST_CLOCK_STEPS=1`, so `test.clock` steps its clock. That clock also goes on with
  the real one, so its time is the wall clock plus the steps taken.
- `claude` and `codex` on the login PATH become a small script that answers `--version` from a file and writes each call
  down with its time; every other call goes to #1332's played agent.

AC6 runs the real `Work` and the real `Starts` on a real record in this process, with stand-ins only for the forge's
answers, the landing and asks. Node's `child_process` diagnostics channel lists every process started.

## Surfaces relied on

- `deep work "<scope>" --repo <checkout> --json`, `deep inbox answer`, and `deep work show --repo <checkout> --json`: one
  row an issue, with its `issue` and `word`.
- The record's `start.refused` (`agent`), `start.started` (`issue`, `agent`), `work.attempt` (`step`, `issue`,
  `attempt`) and `work.state` (`issue`, and the row's words).
- `test.clock`, and a pass that reads the forge's pull requests again once 30 s have passed on the hub's clock.
- Worktrees under `~/.deepbuild/worktrees/checkout/`, branches `deep/issue-100-*`.
- For AC6, `Work` and `Starts` built from the options they take at the base, `Work.show`, and one `pass()`, as
  `work-settles.test.ts` calls it.

## How each criterion is read

- **AC1.** Uncovered is `9.9.9`. The ten minutes run from the approval's answer in 30 s steps, each followed by a wait
  until a pass has read the forge. Only `--version` calls after the approval was raised count, since raising it reads the
  version too. "One `start.refused` event for the agent" is one such event in the whole record. A row names the next try when any
  of its fields holds a time (a date and time, a time of day or epoch milliseconds) from 2 minutes before to 6 minutes after
  the hub's clock, which leaves room for a time written to the minute.
- **AC2.** After five refusals the next try is 160 s away. The version goes back to a covered one, the clock steps 60 s and
  a pass begins, then it steps the wait. The start's `ts` must be at least half the wait after the last refusal. For "10 s
  again" the started agent is killed with its version uncovered again: the next refusal comes, the clock steps 10 s, and the
  one after it comes between 5 s and 2 minutes later on the hub's clock. A wait that wasn't reset would be 5 minutes.
- **AC3.** Turns go by attempt, so every first attempt is the first named agent's. #100's first attempt in Claude Code
  changes nothing and ends, which makes it Codex's turn, and Codex is on `9.9.9`; #101's turn is Claude Code's. #101 must
  start after Codex was refused and before Codex has been tried three times.
- **AC4.** The same shape with the agents the other way round and both versions covered. `~/.claude.json` is a link into
  a read-only folder, so the real start in Claude Code throws `EACCES: permission denied` while it writes the
  worktree's trust; Codex has no such file. "In the same pass" is read as: #101's `start.started` comes before the first
  `work.state` that carries #100's error, since a pass records its rows once it has gone through the issues, as at the base.
- **AC5.** The same read-only settings with one issue. Three tries have ended once a fourth has begun; then no worktree
  that git lists or that lies in the folder, and no `deep/issue-100-*` branch, may be left. In the twin #100's first attempt
  leaves an uncommitted `notes-100.txt` and is killed, so its next attempt goes on in that worktree and fails to start.
- **AC6.** Read as written: no process at all, the pass's own `git` calls included, and no event of any kind. The pass
  measured comes 2 s after the first one, so it needs no new forge read. Then the clock moves a minute, and the agent must be
  asked again: a pass that stopped working would read zero too. No time is asserted.

## Plants

Each is a value of `DEEP_HUB_PLANT` the implementation adds to `packages/hub/src/plant.ts`. The issue names three; the
second is this suite's own, since AC3 holds at the base and needs a wrong program to fail on.

| Plant | What the planted hub does | Read by | Its failure names |
| --- | --- | --- | --- |
| `refused-start-no-wait` | keeps no wait after a refused start: every pass tries every ready issue again, running `--version` each time, as the base does | AC1 | the number of `--version` calls |
| `refused-agent-holds-run` | when an agent's version is refused, holds every ready issue of the run for the wait, whichever agent's turn it is, the later issues of the same pass included | AC3 | #101 |
| `start-throw-ends-pass` | lets a throw out of the pass while an issue starts, so the later issues aren't reached and no row is recorded, in each pass that tries that issue | AC4 | #101 |
| `failed-start-cleans-earlier-tree` | when a start fails, removes the worktree and branch it was to run in even when an earlier attempt made them and they hold changes | AC5 | `notes-100.txt` |

AC2 and AC6 name no planted program: the merge base is theirs.

## Run them

```sh
scripts/lease sh -c 'npm ci && npm run build --workspaces'
CARGO_INCREMENTAL=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6357 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6357/tsconfig.json
```

A helper that isn't built, a hub that won't start with a plant it doesn't list, a played agent that never reaches its turn
or a hub whose passes stop reading the forge reads BLOCKED, never a pass. Each world lives under `/tmp/dh1332-*` and is
removed at the end; processes are stopped by PID. Vitest with `--root` leaves `node_modules/.vite/` here: delete it
before committing.

## Not covered, because no criterion asks

The first try right after a hub restart; the 5 minute cap by itself; a second `start.refused` when the reason changes; a
failed start's worktree that something changed in since; a workspace's run and a standing rule's.
