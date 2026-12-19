# Acceptance tests for #5168 AC1, AC2 and AC4: the work run looks at the check queue (redraft a)

Written blind from issue #5168 as of 2026-12-17 (Scope, the five criteria, Proof, Not in this task, Depends on), the
design sections it links and the base `b15d8b1968`, by a job that never saw an implementation. Another suite proves
AC3 and AC5; this one names the same surfaces, so one implementation meets both. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#5168.85241b4a` | bound 5 min, a planted claim waiting 6 min: a pass starts nothing and records the word naming the queue; once the claim's checks end, the next pass starts one | `wait.test.ts` |
| AC2 | `#5168.77029cf1` | a planted run that starts past the bound fails, naming the claim and its age | `wait.test.ts` |
| AC4 | `#5168.74a7bb64` | a claim whose checks all carry adds nothing to the queue's age | `carry.test.ts` |

Each test's name is its criterion's ID and full text (`#5168.` and the first 8 hex digits of SHA-256 of the text,
white space collapsed, as `scripts/proof-change.mjs` computes it). AC2 is AC1's planted twin: both read one right
scene, so they share a file and the scene is made once.

## What was read

- Issue #5168 (`gh issue view 5168`).
- `docs/technical-design.md` at the base through `node scripts/design-section.mjs --issue 5168`: Later, as extensions
  (the R6 work-run line, **Work runs**, **Landing in turn**), Attempt and plan, and Scale. `AGENTS.md` (Proof).
- At the base, for surfaces and conventions only: `packages/hub/src/work.ts` (the pass, its rows, `work.state`,
  `work.show`, the words of a scope), `landing.ts` and `landing-judge.ts` (`deep land judge`, each judgement a session
  of its own that waits for its verdict), `gate-runner.ts` and `slow-queue.ts` (the slow lane, `check.held` with
  reason `a check slot`, a result carried by key from another session), `shared-runs.ts` (the key's stem), `runs.ts`
  and `server.ts` (`test.run`), `core.ts` and `hub-shared.ts` (two check slots under `DEEP_HUB_TEST_CORES=4`,
  `test.clock`), `audits.ts` and `root-config.ts` (the audit rate), `starts.ts` (`start.started`, `start.approval`),
  `plant.ts`, `packages/readings/src/record.ts` (`SLOT_WAIT`), `packages/checks-command/src/listing.ts` (the
  `deep-js-list` binary a command check needs), `packages/contracts/schemas/work.state@1.json` (the words the record
  allows), `scripts/proof-change.mjs`.
- The suites `tests/acceptance/1332` (the work-run world), `1331` (landing, carry across judgements), `965` and `3562`
  (check slots, the hub's test clock), `3220` (`test.run`). Imported by path, not copied: `../1332/helpers.ts` (on
  `../1332/forge.ts`, `../1331/forge.ts`, `../1325/forge.ts`, `../46/forge.ts`) and `../29/h-d.ts`.

## Surfaces

1. **The bound in the run's words.** `deep work "work through #100 with Claude Code, with claims waiting at most 5 min
   for checks"` raises the run's one approval; its `start.approval` holds the bound under a key whose name has
   `check`, `queue`, `wait` or `bound`, at any depth, as 300000 (ms), 300 (s) or 5 (min).
2. **The queue** is the hub's check queue: every claim with a check waiting for a check slot, the run's own or not.
   The record says so as the newest `check.held` for each check and snapshot of a claim with reason `a check slot` and
   neither `started_at` nor `replaced_by`. A claim's age is the hub clock's `ts` minus its earliest `held_at`, both on
   the hub's clock. The planted claim is no claim of the run's: it is the landing claim of another issue's PR, made
   by `deep land judge` (#1331).
3. **The waiting row.** #100's newest `work.state` and its row in `deep work show --json` (the run in `runs[]` by its
   `ask`) say the same word, one `work.state@1` already allows (`queued`, `working`, `says done`, `PASS`, `sent back`,
   `BLOCKED`, `INVALID`, `INCONCLUSIVE`, `needs you`, `stale`, `finished`, `closed`, `closed before the gate`), and a
   `waits_on` or `why` holding `check` or `checks` and one of `queue`, `queued`, `wait`, `waits`, `waited`, `waiting`.
4. **The run's reading** in `deep work show --json`, beside `ask`, `repo`, `paused`, `issues`:
   `queue: { claims, oldest_ms, claim }`. AC4 reads `oldest_ms` (null or 0) and `claim` (not the carried claim); it
   leaves `claims` alone, since the criterion is about the age.
5. **The plant** `starts-past-check-queue`, a `DEEP_HUB_PLANT` value listed in `packages/hub/src/plant.ts`: a work run
   that starts an attempt though the oldest waiting claim is older than the approval's bound.
6. **Read without the hub's cooperation:** the record's `start.started` (the run's attempts, by `ask`), `check.held`,
   `claim.made`, `run.started` and `run.finished` (`events.read`), and `deep land judge --json`'s `held` and `sent_back`.

## The world

`openShop()` builds #1332's world (`World.open`): `acme/shop` on the fixture forge, issues #100 and #101, each with
the check `.deepbuild/checks/i<n>.sh` (`node --test` of its suite, failing on `BROKEN` in `src/i<n>.txt`) and its
definition handed through `DEEP_HUB_TEST_DRAFTS`. #101 has an open PR from before the run (maya's, `Closes #101`,
changing `src/i101.txt`); #101 is not in the run's set. #100's played Claude Code session, once started, waits for a go
it never gets. The hub restarts with `DEEP_HUB_TEST_CORES=4` (two check slots, as #965), `DEEP_HUB_TEST_CLOCK_STEPS=1`
(`test.clock`), `DEEP_HUB_TEST_RUN=1` (`test.run`), and `audit: { rate: 0 }` in its `config.json`, so a check whose
key carries is never drawn for an audit run. `holdBothCheckSlots()` starts two hub runs through `test.run` that wait
for a file: while they go, every claim's check waits for a slot; writing the file frees both.

- `wait.test.ts`: both slots held, `deep land judge` judges #101's PR; its landing claim's check waits for a slot
  (`check.held`, `a check slot`). The hub's clock steps 6 min, then the run is approved with the 5 min bound, and the
  record and `deep work show` are read once #100 started or its row names the queue, at most 3 min on. For AC1 the
  slots then come free, the claim's check runs and ends, and the run must start #100 within 3 min. AC2 reads the same
  right scene, then the same scene on a hub started with the plant.
- `carry.test.ts`: with the slots free, `deep land judge` judges #101's PR: its check runs and passes. Main moves by an
  empty commit and the PR is judged again, a new session on the same tree, so its check's key is unchanged: the test
  requires a PASS with no `run.started` for that claim (`BLOCKED` otherwise). Then both slots are held, main moves by
  another empty commit, and the third judgement's claim, whose only check carries, is made; on the base it waits for a
  slot. The hub's clock steps 6 min and the run is approved with the 5 min bound.

## How each criterion is read

- **AC1**: (a) no `start.started` of the run's came while the planted claim waited past 5 min; (b) #100's newest
  `work.state` has an allowed word and names the queue; (c) its `deep work show --json` row says the same; (d) the
  approval holds the bound; (e) once a run of the claim's check has `run.finished`, the run's first `start.started`
  comes within 3 min.
- **AC2**: (a) to (c) hold on the right scene; on the planted scene the run started past the bound, and the same
  judgement fails with a message holding `claim:<id>` and the claim's age then in whole minutes (`6 min` on a quick
  pass).
- **AC4**: while the claim whose only check carries is the one claim waiting, and older than the bound, the run's
  `queue` reading has `oldest_ms` null or 0 and a `claim` that isn't it, and the run starts #100.

## How to run

Build first: `npm ci && npm run build --workspaces` and
`cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list`. Without `deep-evidence` the hub withholds prompt
text and locks no definition; without `deep-js-list` every check run ends `missing` (the command check kind lists its
tests through it, `packages/checks-command/src/listing.ts`). Either way `openShop()` stops `BLOCKED`.

```
node scripts/throttle.mjs test --stall 90 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5168-redraft-a --no-file-parallelism --testTimeout=600000
```

The folder runs alone by its `lane.json` (`binary`: its hubs run deep-hook and deep-evidence from this checkout's
`target/`). No network beyond 127.0.0.1, no model, and processes are stopped by PID only. `BASE-FAILURE.txt` holds the
base run.
