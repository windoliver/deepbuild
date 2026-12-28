# Acceptance tests for #5168: a work run's starts wait while a claim has queued for checks past its bound

Written first, blind, from issue #5168 as of 2026-12-17 (Scope, the five criteria, Proof, Depends on; no comments), by a
job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#5168.85241b4a` | bound 5 min, a claim waiting 6 min: a pass starts nothing and records the state word naming the queue; once its checks end the next pass starts one | `queue.test.ts` |
| AC2 | `#5168.77029cf1` | a planted run that starts past the bound fails, naming the claim and its age | `queue.test.ts` |
| AC3 | `#5168.a1016a4e` | 4 attempts: each one's held time and working time, from the record, no model call | `attempts.test.ts` |
| AC4 | `#5168.74a7bb64` | a claim whose checks all carry adds nothing to the queue's age | `carry.test.ts` |
| AC5 | `#5168.bb1f3993` | reading the queue for 200 open claims takes under 20 ms | `budget.test.ts` |

Each test's name is its criterion's ID and full text (`#5168.` and the first 8 hex digits of SHA-256 of the text, white
space collapsed, as `scripts/proof-change.mjs` computes it).

## What was read

- Issue #5168, and the design sections it links (Later, as extensions; Attempt and plan; Scale). In
  `docs/technical-design.md` also "Held time is counted" (An agent says it's done): a held time is the sum of its stops'
  holds, a send-back's among them, never the working time between them.
- `AGENTS.md` (Proof) and `GLOSSARY.md`.
- At the base `b15d8b1968`, for surfaces only: `packages/hub/src/work.ts` (a pass, its rows, `deep work show`, the words
  of a scope), `gate-runner.ts` (the queue of slow checks, `check.held`, what a check carries from another session's
  claim), `runs.ts` (`test.run`), `starts.ts`, `plant.ts`, `packages/readings/src/record.ts` (`SLOT_WAIT`), the schemas
  of the events named below.
- The suites `1332` (its world for `deep work` is imported by path, not copied), `1335`, `3562`, `965` and `1510`.

## The surfaces the implementation must meet

The issue names no field, flag or plant, so these names are this suite's.

1. **The bound in a run's words.** `deep work "... with claims waiting at most 5 min for checks"` sets the approval's
   bound to 5 minutes. Words that name none get the default, which no test here reads.
2. **The bound on the approval.** The run's `start.approval` holds it under any key whose name has `check`, `queue`,
   `wait` or `bound`, in milliseconds, seconds or minutes (300000, 300 or 5).
3. **The row of an issue that waits for the queue**, in the newest `work.state` for it and in its row of
   `deep work show --json`: a state word the record already allows, the same in both, and a `waits_on` or `why` with the
   word `check` or `checks` and a word of `queue`, `queued`, `wait`, `waits`, `waited` or `waiting`.
4. **The run's reading**, two keys on its object in `deep work show --json` (the `work.show` method's `runs[]`), beside
   `ask`, `repo`, `paused` and `issues`:
   - `queue`: `{ "claims": <number>, "oldest_ms": <number or null>, "claim": <"claim:<id>" or null> }`: the claims waiting
     for checks, the age of the oldest in ms, and that claim. With none waiting `claims` is 0 and `oldest_ms` is null
     or 0. More keys are allowed.
   - `attempts`: one object per attempt, `{ "issue": <n>, "attempt": <n>, "held_ms": <number>, "worked_ms": <number> }`.
     More keys are allowed.
5. **The plant** `starts-past-check-queue`, a value of `DEEP_HUB_PLANT` added to `packages/hub/src/plant.ts`.

| Plant | The wrong program | Read by | Its failure names |
| --- | --- | --- | --- |
| `starts-past-check-queue` | a work run that starts an attempt though the oldest waiting claim is older than the approval's bound | AC2 | the waiting claim (`claim:<id>`) and its age in whole minutes (`6 min`) |

AC2 runs the right program first, so on the base it fails there, before a planted hub is started.

## The worlds

Real: the hub, its record, the starts, the gate and its queue, deep-hook, git, the CLI. Played, as in #1332's suite:
the forge on 127.0.0.1, and the agents (`claude`, `codex`), with one more behavior, `claims` (`fixtures/claims.mjs`): it
waits for the test's go (`go-<n>` in the agents' folder, made a named pipe it reads, so it
wakes when the test writes it; a go written first is a plain file it finds), writes one file, commits it and stops
saying done. It opens no pull request, so its attempt stays live and no landing judges it while its claim waits.

- Every hub has `DEEP_HUB_TEST_CORES=4` (two check slots, as in #965's and #3562's suites), a clock the test steps
  (`test.clock`) and `test.run`. Audits of carried results are off (`audit.rate` 0), so a check that can carry does.
- Each issue's one requirement is on a check of journey depth that takes 300 s by its definition, so a stop leaves it
  to the slow lane and the stop itself is not held for it. It really takes a moment.
- **A claim that waits.** Two `test.run` runs that belong to no claim hold both check slots until the test frees them.
  A claim made then is the only one in the hub, and its check takes a place in the queue, recorded as `check.held` with
  the reason `a check slot`. So "the oldest waiting claim" is that claim however the queue is read: over the run's
  claims or the whole hub's, from the claim or from its place, with running checks counted as waiting or not.
- **The next issue** names a machine this Mac is not (`Runs on: Spark`), so it isn't ready while the claim is young. The
  test takes the line off on the forge and steps the hub's clock 6 min at once, so the pass that first reads it ready is
  one at which the claim has waited 6 min. A slot of the run is free throughout, so nothing else holds the start.
- **AC3 and AC5** write a run's attempts into the record with the hub stopped, after its `hub.stopped`, and start the
  hub on it. The run is really asked for, paused and approved, so its passes run and start nothing.

## How each criterion is read

- **AC1.** Within 3 min of the step, #101's row in the record names the check queue, and there is no `start.started` for
  it. The clock then steps 40 s more, so the forge is read again, and the test waits until the run has read #101 from the
  forge twice since then (two passes, as passes run one at a time; at most 2 min): still no start, in the record and
  by the played agents. The approval holds the 5 min bound; `deep work show` has the record's word, names the
  queue, and its `queue` reads 1 claim, that claim, at 6 min or more. Then the slots are freed, the claim gets its
  verdict, and #101 starts within 2 min.
- **AC2.** The same judgement on the planted run fails, and its message holds the claim and its age at the start.
- **AC3.** Four attempts over three issues, two of them on #101, one with two stops. Every attempt starts its session at
  once, works and is held with no gap, and ends as its last hold ends, so working time is the same whether read as the
  attempt less its holds or as the time from each prompt or reply to the next stop. A session of no run, held 40 min,
  stands beside them. The values are exact. No played `claude` or `codex` was started as a
  session, in print mode or as `codex exec`, the ways a model is reached.
- **AC4.** #100 and #101 make the same change and name the same check. #100's claim PASSes; then both slots are taken,
  and #101 claims: its check will carry #100's result and never run. 6 min on, the reading counts 0 claims with no age,
  and #102 starts. The test then frees the slots and checks its own fixture: #101's claim got a verdict and no run of
  its own, else the test is BLOCKED. "As it does at landing" is why the carry is from another session's claim: a
  landing's claim is one too. On the base such a claim takes a place in the queue and only finds the result once a slot
  is free, so a reading that counts every `check.held` place counts it, and fails here.
- **AC5.** The cost of reading the queue is the median of 30 `work.show` calls on a run of 200 attempts whose 200 claims
  all wait, less the median on the same run before those claims were made. That is the comparison with a page that has no
  queue to read, which the merge base can't give because it has no reading. The reading must first hold all 200 and name
  the oldest. Over 20 ms with the 1-minute load at or above the cores reads INCONCLUSIVE, a skip and never a pass.

## What the criteria leave open

- Whether a claim whose check is running still waits: nothing here depends on it. Between the claim's check starting and
  its verdict, a start is neither required nor refused.
- Whether `attempts` counts an attempt still live, and how far: AC3's have all ended.
- The default bound, and the wait's look on the app's page of the run: no criterion states either. The pages the Proof
  asks for are shown by hand.

## Run them

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 15 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5168 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5168/tsconfig.json
```

The folder runs alone (`lane.json`). A missing build, a plant the hub doesn't list, or a world that doesn't come about
throws `BLOCKED: …`, never a pass. Each world lives under `/tmp/dh1332-*` (made by #1332's helpers) and is removed at
the end; processes are stopped by PID. Vitest with `--root` can leave `node_modules/.vite/` here; delete it before a
commit.

`BASE-FAILURE.txt` is the base's reading of each file.
