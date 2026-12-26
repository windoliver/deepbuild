# Acceptance tests for #6110 (redraft 2): a workspace task BLOCKED on what only you can do

Second blind redraft of `tests/acceptance/6110/` (REDRAFT.md says why and what changed), written from issue #6110, ADR
0108 and the base `84488eae98`, by a job that never saw an implementation. The implementing agent doesn't edit these
files (AGENTS.md, Proof).

| ID | Criterion | Test |
| --- | --- | --- |
| `#6110.22e792bd` | A workspace work run whose task's merge reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the task's newest `work.state`, the words `cargo build -p deep-js-list` | `held.test.ts`, first test |
| `#6110.278c26ea` | That run starts one attempt on the task, not three, and raises at most one ask about it, which names the same command | `held.test.ts`, second test |

Each title is its criterion's ID and full text, then ` (redraft 2)`. Both tests read one run, opened once.

## The world

#1347's workspace world as redrafted for #1812 (`World` of `../1347-redraft-1812/helpers.ts`, which reads
`deep workspace new` and `deep workspace task` with `--json`): the real hub under a temp HOME with no forge configured
and the forge's address unreachable, a workspace `deep workspace new Client report --json` made, the played Claude Code
(#1332's `fixtures/agent.mjs`), and `deep` as you run it. Two tasks, entered in this order:

- **The held task**, with #1347's own `node --test` check, whose judgement lists tests with `deep-js-list`.
- **The clock task**, whose check `.deepbuild/checks/i<n>-exit.sh` is a `node -e` exiting 1 when `src/i<n>.txt` says
  BROKEN; it lists no tests, so it can finish PASS with no `deep-js-list`.

Once the tasks and their files are committed, the world stops #1347's hub by PID and starts `deep hub run` on the same
root and environment from `codeWithoutLister(<world>/code)` of `../6061/world.ts`: this checkout's built packages
beside every `target/debug` helper but `deep-js-list`. Then
`deep work "work through #<held> and #<clock> with Claude Code, one at a time" --repo <workspace> --json`, answered yes
with `deep inbox answer`.

Before any assertion the world requires a `verdict.made` reading BLOCKED with a reason naming
`no deep-js-list is built under <world>/code/target` (else it throws `BLOCKED:` quoting the newest verdicts), then waits
(2 s reads of the record) up to 30 minutes for the clock task's newest `work.state` to read `PASS`.

## What each test reads

1. `deep work show --repo <workspace> --json`'s row for the held task (#1332's `rowsOf`) holds
   `cargo build -p deep-js-list`, and so does the data of the record's newest `work.state` for that task.
2. The clock task finished; the played agents' own logs hold one start on the held task; the record holds at most one
   `ask.created` besides the run's approval and the hub doctor's (`proves` starting `doctor `), and each holds the
   same command.

"Not three" is judged once the clock task, one at a time after the held task, has finished: the pass that ends the
clock's attempt is the one that would start the held task again. "I did it" judging the merge again is in the issue's
Scope but no criterion, and is not tested.

## Twins (`twins.json`)

| Twin | Criterion | The wrong program | Where the test fails |
| --- | --- | --- | --- |
| `reason-names-no-command` | `#6110.22e792bd` | `listing.ts`'s message for a missing `deep-js-list` ends `; build it first`, naming no command | the first test's `toContain(COMMAND)` on the row |
| `missing-owned-by-agent` | `#6110.278c26ea` | a missing run's owner is the agent, in `gate/src/claim.ts` and `gate/src/checkouts.ts` | the second test's `toBe(1)`: the agent is sent back |

## Run them

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6110-redraft2-1812 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6110-redraft2-1812/tsconfig.json
```

The world lives under `/tmp/dh1347-*`, its HOME there, removed at the end; every process is stopped by its PID. It runs
alone (`lane.json`). Delete `node_modules/.vite/` here after a run.
