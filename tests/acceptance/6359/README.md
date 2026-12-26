# Acceptance tests for #6359: a run doesn't start an issue a live session works

Written first, blind, from issue #6359, the design sections it links and the base commit `9c28e3f4ad`, by a job that
never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#6359.7950db12` | your live session on #7's branch: #8 starts, #7 reads queued and names it, no ask, no attempt | `waits.test.ts` |
| AC2 | `#6359.620b207d` | that session ends with no pull request: attempt 1; the twin with one: no attempt, judged and landed | `waits.test.ts` |
| AC3 | `#6359.e0d61391` | two approved runs on #7: one live attempt, the second run's row names the first's approval | `waits.test.ts` |
| AC4 | `#6359.eaaa77a3` | the issue's link in the first prompt holds it; its number in words holds nothing | `holds.test.ts` |
| AC5 | `#6359.6df298ca` | after "Keep both" the next attempt starts beside your session, with one "keep which?" ask | `holds.test.ts` |
| AC6 | `#6359.ecdf8791` | across a hub restart no attempt on #7 starts | `restart.test.ts` |
| AC7 | `#6359.eac28733` | 500 issues, 50 live sessions: under 5 ms more a pass, no forge call | `budget.test.ts` |

Each test's name is its criterion's ID and full text (`#6359.` and the first 8 hex digits of SHA-256 of the criterion's
text). AC2 and AC5 have two tests each, told apart after a colon.

**No run of this suite has been made.** The base copy wasn't built in this job's 30 minutes. It is type checked, and
the wait and lane lints name nothing in it. There is no `BASE-FAILURE.txt`.

## The world

- `tests/acceptance/1332/helpers.ts` (`World`): a real hub (`deep hub run`), the played forge, played agents, a temp
  HOME. That forge numbers its issues from #100, so the criteria's **#7 is #100 and #8 is #101**. #100 is the lower
  number and nothing blocks either, so the merge base starts #100 first.
- `tests/acceptance/352/helpers.ts` (`ClaudeSession`): your sessions, their hooks sent by the real
  `target/debug/deep-hook` from a process the hub can trace, each in a worktree of its own of the run's checkout.
- A hook that comes late is spooled and arrives with the session's next one, so a session hooks again until the record
  holds what the test needs. What never comes reads `BLOCKED:`, and a planted twin never passes on a `BLOCKED:`.
- Surfaces relied on, all at the base: `deep work "<scope>"`, `deep work show --json` (`runs[].ask`, `.issues[]` with
  `issue`, `word`, `waits_on`), `deep inbox answer`, and the record's `work.attempt`, `ask.created`, `ask.answered`,
  `session.start`, `session.end`, `task.created` and `landing.made`.

## Planted wrong programs

Values of `DEEP_HUB_PLANT`, for the implementer to add to `packages/hub/src/plant.ts`. A hub refuses a plant it doesn't
know, so each planted test fails until its plant exists.

| Plant | What the planted hub does wrong | Read by | Its failure must name |
| --- | --- | --- | --- |
| `run-reads-only-itself` | A run decides as on the merge base: it reads neither the session map nor another run's attempts. | AC1, AC3; AC7 as the merge base's pass | AC1: `#100`, your session's ID, the started session's ID. AC3: `#100`, both runs' approvals |
| `map-reads-issue-from-words` | The session map also takes the number after "issue" in a prompt's words, with no link, as an issue the session is on. | AC4 | `#101` and the session's ID |
| `runs-open-before-map` | At its start the hub opens its runs and lets their first pass finish before the session map is read back. | AC6 | `#100` |

Everything else in a planted hub is the finished program. The planted AC6 hub is planted from its first start, where the
map is empty and no run exists, so only the restart shows the fault.

## How each criterion is read

- **AC1.** "Names your session" is the way #352's notices name one: its ID, the ID's letters or its first 8 characters.
  It is read in `waits_on`, the row's own field for what it waits for. "No ask" is no ask but the run's own approval.
- **AC2.** "Ends" is the session's `SessionEnd`. In the twin the session ends right after it opens the pull request, as
  a finished session does, so a run that starts #7 on a forge reading older than the end of the session fails.
- **AC3.** "Between them" counts attempts on #7 started and not ended, over all runs. The second run also holds #8, and
  #8's start shows that the second run had passed #7 by. The issue's scope says the row names the attempt too; the
  criterion says the approval, and only that is asserted.
- **AC4.** The linked issue is handed to the hub by its test work source (`DEEP_HUB_TEST_WORK`), since its read of a
  forge has a 1 s limit that a loaded Mac can pass. The words are "like issue 101", so the session that holds nothing is
  shown by #101's start.
- **AC5.** "Next attempt" has two readings and each has a test. In the first, the ask is about two sessions of yours,
  both on #7 before the run starts, and the run's first attempt waits until "Keep both". In the second, the ask is about
  your session and attempt 1, which is then killed, and attempt 2 starts. The merge base passes the second; it fails on
  a program that holds #7 whatever the answer. The count of asks is read once your session has hooked more than 5 s
  after the attempt's first turn, when the hub compares the two.
- **AC6.** "Before or after" is bounded by two full reads of the set from the forge by the restarted hub, in which your
  session sends no hook, so the map can only come from the record. The row must still name your session then.
- **AC7.** Two real hub cores (`createCore`) in the test's process read the same seeded record: 500 issues in the set,
  50 sessions on branches `issue-100` to `issue-149`. One is the program; the other has `run-reads-only-itself`, which
  stands for the merge base. The other 450 issues are blocked by #100, the plant's run is paused, and the approved
  agent's name is one the hub can't launch, so neither core starts an attempt. Fifteen pairs of passes are timed in
  turns with the wall clock held still, so the 30 s forge reading stays fresh, and the median difference is judged:
  under 5 ms is PASS; over it, INCONCLUSIVE (a skip) while the 1-minute load is at or above the cores, else FAIL. The
  forge's calls during the timed passes are counted and must be none. It checks first that the 50 rows name their
  sessions, so a pass without the check can't be the one that is timed.

## Running

```
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence -p deep-show -p deep-js-list
node scripts/throttle.mjs test --wait <min> -- npx vitest run --root tests/acceptance/6359 --no-file-parallelism
node_modules/typescript/bin/tsc -p tests/acceptance/6359/tsconfig.json
```

The builds go through `scripts/lease`. One file runs at a time, so no hub runs beside the timed passes; `lane.json` says
why the suite runs alone.

## Not covered, since no criterion asks

- A session not heard from for 24 h, which no longer counts as live.
- Race attempts of one run on one issue, which this issue leaves as they are.
- That the second run's row names the attempt as well as the approval.
- How the app draws the row; teammates' sessions (#110); taking a session over.
