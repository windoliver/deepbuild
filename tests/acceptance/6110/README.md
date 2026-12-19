# Acceptance tests for #6110: a workspace task BLOCKED on what only you can do

Written blind, from issue #6110, ADR 0108 and the base commit (`2c3c707e60`, PR #6112's head, the change for #6061 this
issue extends to workspaces), by a job that never saw an implementation; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| ID | Criterion | Test |
| --- | --- | --- |
| `#6110.22e792bd` | A workspace work run whose task's merge reads BLOCKED because `deep-js-list` isn't built shows, in `deep work show` and the task's newest `work.state`, the words `cargo build -p deep-js-list` | `held.test.ts`, first test |
| `#6110.278c26ea` | That run starts one attempt on the task, not three, and raises at most one ask about it, which names the same command | `held.test.ts`, second test |

Each test's title is its criterion's ID and full text (`#6110.` and the first 8 hex digits of SHA-256 of the
criterion's text, white space collapsed, as `scripts/proof-change.mjs` computes it). Both read one run, opened once.

## What was read

- The issue's text (it links no design section: `node scripts/design-section.mjs --issue 6110` prints none) and
  `docs/adr/0108-a-held-change-only-you-can-clear.md`.
- `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/6061/` (README, `world.ts`, `held.test.ts`, `lane.json`, `twins.json`,
  the twins' `lines.json`, `tsconfig.json`), and `tests/acceptance/1347/` (README, `helpers.ts`, `run.test.ts`).
- At the base, for surfaces and twins only: `packages/hub/src/work.ts` (`settleSpace`, `finish`, the rows, the repo
  path's unblock ask), `packages/hub/src/landing-judge.ts` (`judgeTask` judges a task's merge through the gate, as a
  pull request's), `packages/checks-command/src/listing.ts`, `packages/gate/src/claim.ts` and `checkouts.ts`.

## The world

#1347's world (`World.open` of `../1347-redraft-1812/helpers.ts`, #1347's helpers redrafted for #1812's `--json`, imported by path): the real hub under a temp HOME with no forge
configured and the forge's address unreachable, a workspace `deep workspace new` made, the played Claude Code
(#1332's `fixtures/agent.mjs`, which writes `done <n>` to the task's `src/i<n>.txt` and commits), and `deep` as you run
it. Two tasks, entered in this order with `deep workspace task`:

- **The held task** (the lower number), with #1347's own check (`taskCheck`): `node --test` on a drafted test file.
  Judging a `node --test` run lists its tests with `deep-js-list`, so its merge reads BLOCKED.
- **The clock task**, whose one requirement's check is `.deepbuild/checks/i<n>-exit.sh`, a `node -e` that exits 1 when
  `src/i<n>.txt` says BROKEN. It starts no test tool, so it finishes PASS with no `deep-js-list`.

The run is `deep work "work through #<held> and #<clock> with Claude Code, one at a time" --repo <workspace> --json`,
answered yes with `deep inbox answer`.

**The hub runs from code with no `deep-js-list`**, as #6061's world does: once the tasks are in and their files
committed, the world stops the hub #1347's world started (by PID) and starts `deep hub run` again on the same root and
environment from `codeWithoutLister(<world>/code)` of `../6061/world.ts`, imported by path: this checkout's entries
linked, `packages/*/dist` copied, and `target/debug` holding every helper this checkout built but `deep-js-list`. A
missing deep-hook or deep-evidence, a hub that doesn't start or an approval that can't be raised reads `BLOCKED:`.

**What the world proves before any assertion.** A `verdict.made` reads BLOCKED with a reason naming
`no deep-js-list is built under <world>/code/target`, the listing module's own message, from the copy; only the held
task's check lists tests. Otherwise the world throws `BLOCKED:` quoting the newest verdicts. The test then waits (2 s
reads of the record) until the clock task's newest `work.state` reads `PASS`, up to 30 minutes.

## What each test drives and reads

1. **`#6110.22e792bd`**: `deep work show --repo <workspace> --json`, run in the workspace's folder, prints a row for the
   held task (#1332's `rowsOf`: the shallowest object naming it with a string `word`), and that row's JSON holds
   `cargo build -p deep-js-list`. The record's newest `work.state` whose `data.issue` is the held task holds the same
   words in its data.
2. **`#6110.278c26ea`**: the clock task finished (its newest `work.state` reads `PASS`) within the 30 minutes; the played
   agents' own logs hold one start on the held task; the record holds at most one `ask.created` besides the run's
   approval and the hub doctor's, and each one's data holds `cargo build -p deep-js-list`.

## Readings of what the criteria leave open

- **"Starts one attempt"** is read off the played agents' own logs (#1347's `on(n)`), which the hub can't edit.
- **"Not three"** is judged once the run has had its chance to start another, as #6061's tests judge it: one at a
  time, the clock task starts only once the held task gives up its slot, and the pass in which the clock's attempt
  ends PASS is the pass that would start the held task again, before it records the clock's `PASS`. A run that never
  lets the clock finish within 30 minutes fails the second test at its first assertion.
- **"At most one ask about it"**: every `ask.created` but the run's approval and the hub doctor's (`proves` starting
  `doctor `, #6061's reading on the owner's word). The clock task raises none on a run that works, so any other is the
  held task's.
- **"Names the same command"**: the ask's recorded data holds `cargo build -p deep-js-list`.
- **"Shows in `deep work show`"**: the row's JSON, any field of it.
- "I did it" judging the merge again is in the issue's Scope but no criterion; it is not tested here.

## Twins (`twins.json`), one per criterion, kept as lines

The same two wrong programs as #6061's, which reach a workspace's judgement too (`judgeTask` judges through the gate):

| Twin | Criterion | The wrong program | Where the test fails |
| --- | --- | --- | --- |
| `reason-names-no-command` | `#6110.22e792bd` | `listing.ts`'s message for a missing `deep-js-list` keeps `no deep-js-list is built under <root>/target` but ends `; build it first`, naming no command | the first test, at `deep work show's row ... names cargo build -p deep-js-list` (`toContain`) |
| `missing-owned-by-agent` | `#6110.278c26ea` | a missing run's owner, in `gate/src/claim.ts` and `gate/src/checkouts.ts`, is the agent, not you: the verdict still reads BLOCKED on the same message, now `owner agent` | the second test, at `the run starts one attempt on #<held>, not one per send-back` (`toBe(1)`): a run that sends the agent back starts three |

Neither twin touches a line a change for this issue has reason to edit (`settleSpace`, `finish`, the rows). Both keep
the world's own reading, so they fail at the criterion's assertion, never `BLOCKED`. `missing-owned-by-agent` assumes
the change reads the owner the verdict gives (ADR 0108: "whose reason it is comes from the verdict's structure").

## What the base does

Not run by this job (no test grant). From the issue: `finish` holds the task with `BLOCKED: R1 BLOCKED`, naming no
command, and `settleSpace` ends each held attempt `sent back past its rounds`, so both tests should fail at their own
assertion: the first at the row's `toContain`, the second at `expected 3 to be 1`.

## Run them

```sh
export PATH="$HOME/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"   # the repo's Node
npm ci && npm run build --workspaces                                  # the hub runs a copy of packages/*/dist
cargo build --locked -p deep-hook -p deep-evidence                    # deep-js-list is left out of the copy, built or not
node scripts/throttle.mjs test --wait 240 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6110 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6110/tsconfig.json
```

The world lives under `/tmp/dh1347-*` (#1347's world), HOME set there, removed at the end. Every process is stopped by
its PID: the hub this folder started and what runs under it, then #1347's own cleanup. It runs alone (`lane.json`).
Vitest with `--root` leaves `node_modules/.vite/` here; delete it after a run.

## After the blind draft

The implementing session changed this folder in one way, disclosed in the PR: the blind draft imported
`../1347/helpers.ts`, whose `World.open` reads `deep workspace new` and `deep workspace task` without `--json`, so on
main since #1812 every world stops at setup ("#67's `deep workspace new Client report` makes the workspace"). It
imports `../1347-redraft-1812/helpers.ts` instead, the same helpers with `--json` added (that folder's REDRAFT.md), and
`world.ts` marks its hub-start timer `// deadline:` for the wait ratchet. No assertion changed.
