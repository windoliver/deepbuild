# Acceptance tests for #6365: a work run keeps the Mac awake while it has work to do, and lets it sleep when it hasn't

Written first, blind, from issue #6365 as of 2026-12-25 (Scope, the five criteria, Proof, Depends on; no comments), the
design and the base commit `9c28e3f4ad`, by a job that never saw an implementation. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#6365.a20e94a1` | in the middle of a scripted agent's 60 s turn, the hub's child holds `PreventUserIdleSystemSleep`; a planted hub that holds it for checks alone fails, naming the attempt | `turn.test.ts` |
| AC2 | `#6365.f94311a5` | held without a break from the end of one attempt to the start of the next | `gap.test.ts` |
| AC3 | `#6365.ff45c7d2` | waiting for your answer, paused, or at a plan window that resets in 3 hours: nothing held 30 s later; a planted hub that holds it while a run exists fails, naming the run | `idle.test.ts` |
| AC4 | `#6365.09307692` | after a hub restart in the middle of a turn, the new hub's child holds it | `restart.test.ts` |
| AC5 | `#6365.1d50e55d` | two runs and a check at once use one child | `shared.test.ts` |

Each test's name is its criterion's ID and full text (`#6365.` and the first 8 hex digits of SHA-256 of the criterion's
text, white space collapsed, as `scripts/proof-change.mjs` computes it).

## What was read

- Issue #6365; #6357 for how a refused start is tried again; #1520 and #1332, which it depends on, through their suites.
- `docs/technical-design.md`: Numbers version 0 has to hold, its **Load** paragraph (one idle-sleep assertion, one
  `caffeinate -i -w` child, let go within 30 s of the last one ending). `AGENTS.md` (Proof).
- At the base, for surfaces only: `packages/hub/src/work.ts` (`work.run`, `work.attempt`, `work.state`, what each row
  waits on), `starts.ts` (a start's `claude --version`, a refused start, the plan share), `plant.ts` (how a plant is named
  and refused), `beat.ts`, and `packages/supervisor/src/awake.ts` (the child and its 10 s grace).
- The suites `1520` (imported by path: `hubHeld`, `heldWords`, `startCheck`, `startedOf`, `finishedOf`), `1332` (imported
  by path: `World`, `waitUntil`, `must`, `mustFail`), `29` (`control`), and `1335`, `5164`, `5167` and `5168` for how a
  world reports a plan window, plays its own turns and pauses a run.

## The world

Each world is #1332's: a real hub (`deep hub run`) under a temp HOME in `/tmp/dh1332-*`, a played forge on 127.0.0.1 with
`acme/shop`, the started sessions, deep-hook, and `deep work "work through #<n> with Claude Code, one at a time"` approved
once with `deep inbox answer`. Real `caffeinate`, read through `pmset -g assertions`; nothing is set and the Mac is never
slept. Played: the forge, and the agent, #1332's `claude` with one more dispatch to `fixtures/turns.mjs`:

- `sixty` makes one Bash call, `sleep 60`, then stops with nothing changed.
- `held` stays in the middle of its turn until the test writes `go-<issue>-<launch>`, then stops with nothing changed, so
  the run ends the attempt as `stalled` and starts the next one.
- `asks` does the same and then asks #1332's taste question through `deep_ask` instead of stopping.

Each one's `mid-turn` step in its own log is written after its UserPromptSubmit hook returned.

## The surfaces relied on

- **The hub's assertion**: #1520's `hubHeld`: a `PreventUserIdleSystemSleep` row of `pmset -g assertions` whose process is
  a descendant of the hub's PID, or a `caffeinate` that waits on that PID. Other sessions' rows are never counted.
- **The record**: `work.attempt` (`ask`, `issue`, `attempt`, `run`, `step`), `work.state` (`word`, `waits_on`),
  `run.started` and `run.finished`.
- **Commands**: `deep work "<scope>"`, `deep work pause`, `deep work show`, `deep inbox answer`; `run.start` for the check
  and `windows.report` for the plan window, through the hub's socket.
- **pmset's age column**: how long a row has been held (`00:00:41`).

## How each criterion is read

- **AC1**: the reads from 10 s into the turn to the end of its `sleep 60` must each show the hub holding one. The failure
  names the attempt (`attempt 1 on #100 (run:…)`). Fewer than three reads in the turn is `BLOCKED`.
- **AC2**: attempt 1 is let go and ends. The gap is made longer than any release allowance: while it lasts,
  `claude --version` answers a version the facts don't cover, so the start of attempt 2 is refused and tried again, which
  the Scope counts as "a start it will try within 5 minutes". Once a start was tried 35 s or more after attempt 1 ended,
  the covered `claude` is put back and attempt 2 starts, at the next try. Every read from attempt 1's turn to attempt 2's
  must show the hub holding one, all by the same child: another PID would be a break between two reads.
- **AC3**: one hub and three runs in turn, each first seen holding it in the middle of attempt 1's turn, so a hub that
  never holds anything fails too. "30 s later" counts from when the test sees the state:
  - waiting for your answer: the attempt ended and the row reads `needs you`, its taste question open;
  - plan window: the run is approved `up to 50% of each plan window`, the window reads 5% used at the start and 60%
    during the turn, resetting 3 hours on, and the row waits on the next plan window;
  - paused: `deep work pause` in the middle of the turn, and the turn then finished (its Stop hook returned).

  pmset is read until nothing of the hub's is held; a read made 30 s on that still shows one is a failure naming the run
  (`ask:…`). `deep work show` is then run and pmset read once more, so a hub that lets go and holds it again fails. A
  release seen later than 30 s while the 1-minute load is at or above the cores is `BLOCKED: INCONCLUSIVE`, never a pass.
- **AC4**: `deep hub run` is stopped by SIGTERM and started again on the same root while attempt 1 is in the middle of its
  turn. Within 5 minutes pmset must show a row of the new hub's PID that is 40 s old, so one taken at the start and let go
  doesn't pass. An attempt that didn't live through the restart is `BLOCKED`.
- **AC5**: two runs, each with an attempt in the middle of its turn, hold it; then a 90 s `/bin/sleep` check is started
  with `run.start`. Every read from the check's start to its end must show exactly one row, all of the child the two runs
  held before the check.

## Plants

Each a value of `DEEP_HUB_PLANT` the implementation adds to `packages/hub/src/plant.ts`. Each test judges the right
program first, so on the base it fails there, before a planted hub is started. A hub that refuses the plant is `BLOCKED`.

| Plant | The wrong program | Read by | Its failure names |
| --- | --- | --- | --- |
| `awake-for-checks-alone` | a hub that holds the assertion while a check, build or timing runs and for nothing a work run does | AC1 | `attempt 1 on #100 (run:…)` |
| `awake-while-a-run-exists` | a hub that holds the assertion from a run's approval for as long as the run is on the record, whatever it waits for | AC3 | the run, `ask:…` |

AC2, AC4 and AC5 name no planted hub; the base is their wrong program.

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
scripts/lease sh -c 'npm ci && npm run build --workspaces && CARGO_INCREMENTAL=0 cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list'
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6365 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6365/tsconfig.json
```

Run alone (`lane.json`): the list pmset prints is the machine's. No network beyond 127.0.0.1, no model. Every process is
stopped by its PID. A missing build reads `BLOCKED`, never a pass. No test waits for time to pass: each wait reads pmset,
the record or the played agent's log until what it waits for is there, or gives up. Vitest with `--root` leaves
`node_modules/.vite/` here; delete it before committing.

## Not covered, because no criterion asks

A run past its end; a landing waiting to be tried; a closed lid; that no setting, prompt, control or word was added.
