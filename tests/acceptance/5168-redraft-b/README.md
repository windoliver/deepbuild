# Acceptance tests for #5168 AC1, AC2 and AC4, redraft b

Written blind, from issue #5168, its design sections and the base commit `b15d8b1968` only, by a job that never saw an
implementation and looked for none. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion | File |
| --- | --- | --- | --- |
| AC1 | `#5168.85241b4a` | With the bound at 5 min and a planted claim that has waited 6 min, a pass of the work run starts no attempt and records the state word naming the queue. Once that claim's checks end, the next pass starts one | `pass.test.ts` |
| AC2 | `#5168.77029cf1` | A planted work run that starts an attempt past the bound fails, naming the claim and its age | `planted.test.ts` |
| AC4 | `#5168.74a7bb64` | A claim whose checks all carry adds nothing to the queue's age | `carry.test.ts` |

Each test's title is its criterion's ID, `#5168.` and the first 8 hex digits of SHA-256 of the criterion's text, white
space collapsed (`scripts/proof-change.mjs`), then that text. AC3 and AC5 are another suite's; this one uses the surface
names that suite stands on, so one implementation meets both.

## What was read

- Issue #5168 (`gh issue view 5168`): its opening, Scope, the five criteria, Proof, Not in this task and Depends on.
- Its design, as `node scripts/design-section.mjs --issue 5168` prints it: Later, as extensions (the R6 work-run bullet,
  **Work runs**, **Landing in turn**), Attempt and lead's plan, and Scale later.
- At the base, for surfaces only: `packages/hub/src/work.ts` (#1332's run: `scopeOf`, the pass, `work.state` rows,
  `deep work show`), `starts.ts` (`start.approval`, `start.started`), `landing.ts` and `landing-judge.ts` (#1331: `deep
  land judge`, a judgement per session, the merge commit as the claim, `landing.made`), `ask-tasks.ts` (`landing`, a
  prompt nobody typed opens no task), `gate-runner.ts` (the slow queue's pump, `check.held` for a place that waits for a
  slot, the carry from a key in `runPlace`), `shared-runs.ts` (a key's read set and digest), `runs.ts` (`test.run`'s
  runs and their `cpu.slot` leases), `packages/checks-command/src/listing.ts` (deep-js-list), `core.ts`
  (`slots`, `testClock`), `server.ts` (the `test.*` methods and their variables), `hub-shared.ts` (`CORES`),
  `audits.ts`, `plant.ts`, `land-command.ts`, `packages/leases/src/index.ts` (`slowSlots`), `packages/gate/src/exec.ts`
  (`admit`), `packages/readings/src/record.ts` (`SLOT_WAIT`), and the schemas `work.state@1`, `check.held@1`,
  `start.started@1`, `landing.made@1`, `run.finished@4`.
- The suites `tests/acceptance/1332` (its world, imported by path), `965` and `3562` (two check slots, `test.clock`), and
  `29/h-d.ts` (`control`, the hub's socket).

## What the base does

Nothing of #5168 is there: `deep work "<scope>"` ignores the words that name the bound, `start.approval` holds no bound,
a pass starts every ready issue whatever the gate's queue holds, no row names the check queue, `deep work show` has no
`queue` reading, and `plant.ts` lists no `starts-past-check-queue`. Each world comes about on the base and each test
fails at the missing surface (`BASE-FAILURE.txt`).

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"   # the repo's Node
npm ci && npm run build --workspaces                       # every test runs packages/cli/dist/main.js
cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list   # agents' hooks; the definition's lock; a check's run
node scripts/throttle.mjs test --stall 90 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5168-redraft-b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5168-redraft-b/tsconfig.json
```

Without deep-evidence the hub withholds prompt text and no definition locks, with no error printed; without
deep-js-list every check's run ends `missing` before it starts, so no result is kept and none carries. A test whose
binary is missing reads BLOCKED, as does one whose CLI or deep-hook is missing (`../1332/helpers.ts`). The folder runs
alone (`lane.json`): each test starts real hubs with two check slots and plays sessions through deep-hook. Each test
has a 40-minute limit, above the sum of its own waits; on a right program a file takes several minutes. Vitest with
`--root` may leave `node_modules/.vite/` here; delete it before committing.

## The world

Each test opens #1332's world (`../1332/helpers.ts`, `World.open`): its fixture forge on 127.0.0.1, the shop repo with
#100 and #101 (each with its handed definition, one requirement on `.deepbuild/checks/i<n>.sh`, a `node --test` that
passes unless `src/i<n>.txt` says BROKEN), the hub's checkout, `deep hub run`, and the played agents. #100's played
agent is `gated`: it starts and waits for a go no test gives, so no pull request of the run's own is judged, and no
claim of its own joins the queue, while a test reads. This suite adds:

- **The hub's settings**, through `World.prototype.env`: `DEEP_HUB_TEST_CORES=4`, so the gate's pool is two check slots;
  `DEEP_HUB_TEST_CLOCK_STEPS=1`, so `test.clock` steps the hub's clock; `DEEP_HUB_TEST_RUN=1`, so `test.run` starts a run.
- **lee's pull request** #1, `Closes #101`, a branch `lee/101` that changes `src/i101.txt`. lee isn't maya, whose
  token the hub holds, so the run leaves #101 queued (an open PR from another account) and never judges #1 itself.
- **Both slots taken**: two `test.run` runs in the fast lane that wait for a file in the world's folder, or for the
  folder to go. The gate's `slots()` then reads none free, so a slow check takes a place in the queue, recorded as
  `check.held` with reason `a check slot`. Writing the file frees both.
- **The planted claim** (AC1, AC2): `deep land judge --repo <checkout>`, run in the background, judges #1 on its merge
  with main as a session of its own (#1331): #101's task locks from the handed definition and the merge commit is its
  claim. Its check can't run, so it waits in the queue. The claim is the newest `check.held` with that reason and no
  start, its wait counted from `held_at`.
- **A claim whose checks all carry** (AC4): #1 is judged once on main with the slots free, so its check runs; main then
  moves by a commit that changes only `README.md`, which the check never reads; with both slots taken, `deep land judge`
  judges #1 again, on its merge with the new main. That claim's check has the same key, so it carries (#1018) and runs
  nothing of its own. On the base it first takes a place in the queue, and carries once a slot frees.
- **6 minutes**: the hub's clock is stepped (`test.clock`) so that, at the step, the claim's age on the hub's clock is
  exactly 6 minutes, from its `held_at` (AC1, AC2) or its `claim.made` (AC4); the approval is answered right after, so
  the run's first pass reads it at 6 minutes and seconds.

Proof lines (`proof: ...` on stdout) print the planted claim's place, the approval, the waiting pass, the pass that
starts, the carrying claim's places and the reading, as the issue's Proof asks.

## Surfaces under test

1. **The bound in words**: `deep work "work through #100 and #101 with Claude Code, one at a time, with claims waiting
   at most 5 min for checks" --repo <checkout> --json`, answered yes with `deep inbox answer` (`World.approve`).
2. **The bound on the approval**: the run's `start.approval` holds 5 minutes (300000 ms, 300 s or 5 min) under a key,
   at any depth, whose name has `check`, `queue`, `wait` or `bound`.
3. **The wait as a state word**: the newest `work.state` for #100 under the run's ask, and #100's row of `deep work
   show --json`: a word from the record's list at the base (`work.state@1`'s enum), the same in both, and a `waits_on`
   or `why` with the word `check` or `checks` and one of `queue`, `queued`, `wait`, `waits`, `waited`, `waiting`.
4. **The reading**: the run's entry in `deep work show --json`'s `runs[]` (the one whose `ask` is the run's) holds
   `queue: { claims, oldest_ms, claim }`; with none waiting, `oldest_ms` is null or 0.
5. **The plant** `starts-past-check-queue`, a value of `DEEP_HUB_PLANT` that `packages/hub/src/plant.ts` lists: a work
   run that starts an attempt though the oldest waiting claim is older than the approval's bound.
6. **The record**: `check.held` (the claim's place), `start.started` with `issue` (a start; its `ts` is on the hub's
   clock), `run.started` naming a claim and `run.finished` naming the run (the claim's checks and their end),
   `claim.made` and `landing.made` with `step: "judged"` (a judgement of #1 and its claim).

## How each criterion is read

- **AC1** (`pass.test.ts`): both slots taken, the planted claim waits; after 6 minutes on the hub's clock the run is
  approved. The approval must hold the bound. Within 3 minutes a pass must record #100's state naming the check queue;
  a start on #100 (`start.started`) is then waited for up to 10 s (five more passes) and none may come, and the record's word and `deep work
  show`'s row read as surface 3 says. Then the slots free; once every run of the claim has finished (`run.finished`), an
  attempt must start on #100 within 3 minutes. A start before the slots free fails naming the claim and how many whole
  minutes it had waited at that start.
- **AC2** (`planted.test.ts`): the twin of AC1's first half. A hub with no plant first shows the world comes about (the
  claim takes a place in the queue and waits 6 minutes on the hub's clock); then `plant.ts` must list the plant; then a
  hub with `DEEP_HUB_PLANT=starts-past-check-queue`, in a world of its own, runs the same judgement, which must fail, its
  failure naming the planted claim (`claim:<id>`) and `6 min`.
- **AC4** (`carry.test.ts`): the claim whose checks all carry is made with both slots taken, and 6 minutes on the hub's
  clock later the run is approved. While the slots stay taken, an attempt must start on #100 within 3 minutes and `deep
  work show --json`'s `queue.oldest_ms` must be null or 0. Then the slots free; the claim must have been judged with no
  run of its own, else the world isn't AC4's and the test is BLOCKED. Only then are the approval's bound, the reading and
  the start judged, in that order.

## Readings of what the criteria leave open

- **"A planted claim"** is one the test puts in the queue, not a claim of the run's own attempts: a work-run session's
  stop makes a claim with no checks (a prompt nobody typed opens no task), and the run's own landing judgement awaits
  its verdict inside the pass. The claim is on #101, an issue in the run's set, in the run's repo, so a queue read for
  the hub, the repo or the run's issues all hold it.
- **"Has waited 6 min"** is on the hub's clock, which every reading of the hub uses (`test.clock`, as #965 and #3562 do).
- **"Once that claim's checks end"** is every run naming the claim finished; "the next pass starts one" is a start on
  #100 within 3 minutes of that, a test timeout and not a criterion.
- **"Fails, naming the claim and its age"** is the judgement of AC1 failing on the planted run, as #1332's planted runs
  fail; the age is whole minutes, floored, from the claim's `held_at` to the start's `ts`.
- **"Adds nothing to the queue's age"** is the reading's `oldest_ms` null or 0 while that claim is the only one, and the
  run starting past the bound as if it weren't there.

## Not covered, because no criterion here asks

AC3 and AC5 (another suite), the default bound, the run's page, and a check that carries at a real landing round.
