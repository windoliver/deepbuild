# Acceptance tests for #6356: two ready issues that plan the same files run one after the other

Written first, blind, from issue #6356 as of 2026-12-25 (no comments), the design and the base commit `9c28e3f4ad`, by a
job that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding).

Redrafted blind on 2026-12-26, for `in-process.ts` alone (see The redraft below).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#6356.dbcd702d` | #8 plans a file under #7's glob: it reads queued, names #7 and the path, starts once #7 lands from a base that holds its change, with no conflict round; #9 shares nothing and starts | `lands-first.test.ts` |
| AC2 | `#6356.5ab71ee6` | #7's session changed a file outside its planned paths; #8, which plans that file, waits | `session-files.test.ts` |
| AC3 | `#6356.02a79b52` | #7's attempt gives up its slot for an ask to you; #8 starts within 10 s | `gives-up.test.ts` |
| AC4 | `#6356.68c1fde1` | `src/api/*.ts` waits for `src/**`; `src/*.md` starts beside `src/*.ts` | `globs.test.ts` |
| AC5 | `#6356.6467f647` | issues with no `Planned paths:` line start side by side, in the merge base's order | `unplanned.test.ts` |
| AC6 | `#6356.89e41f30` | 500 issues of 10 globs, 10 live attempts: the next issue is picked in under 50 ms | `budget.test.ts` |

Each test's name is its criterion's ID and full text (`#6356.` and the first 8 hex digits of SHA-256 of the criterion's
text, white space collapsed, as `scripts/proof-change.mjs` computes it).

## What was read

- Issue #6356, and lines of #1011 (the 50 ms bound), #1236 (planned paths are globs) and #1332 (the order).
- `node scripts/design-section.mjs --issue 6356`: A work run's shape, Sessions that know about each other. `AGENTS.md`.
- How open issues on the tracker write a `Planned paths:` line: globs in backticks, parted by commas.
- At the base, for surfaces and conventions only: `packages/hub/src/work.ts`, `siblings.ts`, `plant.ts`,
  `packages/leases/src/index.ts`, `packages/hub/test/work-settles.test.ts`.
- The suites `1332`, `1331` (its forge), `354` and `5167`, for how a world is built. Imported by path, not copied:
  `../1332/helpers.ts` (`World`, `waitUntil`, `must`, `mustFail`, `asksBesides`, `names`) and `../29/h-d.ts`.

## The redraft of 2026-12-26

- **What moved on main.** #6359 landed in `67eafb5f88` (`docs/adr/0175-a-work-run-waits-for-whoever-holds-an-issue.md`).
  Each pass of a work run now reads who already works an issue. For that `Work` requires a new option, `working`, and
  reads `runOf` from its starts (`packages/hub/src/issue-holders.ts`). `in-process.ts` was drafted at `9c28e3f4ad` and
  gave neither, so AC5 and AC6 would have thrown in their first pass on main, whatever this work does.
- **What changed here.** `in-process.ts` gives `working`, which answers that no session works any issue, and `runOf`,
  which knows no run, both as `packages/hub/test/work-settles.test.ts` gives them. A `Work` from before #6359 ignores
  both. No assertion, number, title or plant changed, and no other test file or helper.
- **What was checked for the other files.** They run the real hub, which gives `Work` its options itself. The new rule
  holds none of their issues: a played session's branch is `deep/<n>-…` and its prompt holds no issue link, a run leaves
  out the sessions it started, and the two runs of `globs.test.ts` share no issue. The helpers they import didn't change.
- **What was read for it.** Main's diff from `9c28e3f4ad` to `67eafb5f88` in `packages/hub`, and ADR 0175.
- **Not blind to one thing.** This job's context held one line of a notes index, which said that this issue's pull request
  was open with only the 50 ms budget unmet. The note itself, the pull request and its branch were not read, and nothing
  here was changed for it.

## The numbers

#1332's forge numbers issues from #100. In the four files that use it, constants named `SEVEN`, `EIGHT` and `NINE` hold
the numbers that stand for the issue's #7, #8 and #9, and a failure names those numbers:

| File | #7 | #8 | #9 | Others |
| --- | --- | --- | --- | --- |
| `lands-first.test.ts` | #100 | #101 | #102 | |
| `session-files.test.ts` | #101 | #102 | | #100 holds the second slot until #7's session has changed the file |
| `gives-up.test.ts` | #100 | #101 | | |
| `globs.test.ts` | #100, then #102 for the second pair | #101 | #103 | |

## The surfaces relied on

1. `deep work "<scope>" --repo <checkout> --json`, its approval answered with `deep inbox answer`, as #1332's suite does.
2. `deep work show --repo <checkout> --json`: the row that holds `issue` and `word`. What the row says is read from its
   whole text, whichever field holds it.
3. The record: `start.started` (`issue`, `base`), `work.attempt` (`step`, `issue`, `cause`), `landing.made` (`step`,
   `issue`), `work.state` for the printed history, and `ask.created` for the taste ask.
4. The forge: an issue's body with the line `Planned paths: <glob>` on a line of its own, and its merges.
5. `overlap('glob', a, b)` from `packages/leases/src/index.ts`, the lease table's answer.
6. For AC5 and AC6, `Work` built in process on a real record (`in-process.ts`), as
   `packages/hub/test/work-settles.test.ts` builds it. It is given every option these two runs read on main at
   `67eafb5f88`, and none that test doesn't give; `judgeTask`, `answered` and `compare` are left out, as they are there. So
   an option this work adds to `Work` must be one a run can do without, as `score` and `due` are; when it is left out, a
   live attempt has changed no file. `Work.pass` is called as that test calls it.

## How each criterion is read

- **AC1.** #7 and #9 hold their turns, so three slots are taken by two attempts and one stays free. Both must have
  started before #8 is judged. #8 passes when it has not started and its row reads `queued`, names #7 and holds
  `src/cart/total.ts`. Then #7 goes on, writes that file, and lands. #8's `start.started` names a base commit whose
  `src/cart/total.ts` is #7's. #8 writes the same file and lands on its first attempt, with no `sent_back` step.
- **AC2.** The run lets two work at once. #100 and #7 take both slots. #7's session writes `src/cart/total.ts` with its
  own Write tool, so its PreToolUse and PostToolUse hooks name the file. Only then does #100 ask you a question and give
  up its slot. The free slot is #8's, but for the file, so #8 must read queued and name #7 and the file.
- **AC3.** #8 is first seen waiting for #7. #7's session then raises a taste ask, and the record says its attempt gave up
  its slot. The 10 s run from that event to the start #8's played agent logs. The reading is PASS under 10 s, else
  INCONCLUSIVE when the one-minute load is at or above the cores, else FAIL. An INCONCLUSIVE is a skip, never a pass.
  A #8 that has not started after 3 minutes fails at any load.
- **AC4.** The two pairs can't share one run: `src/**` covers all four globs. They are two runs under two approvals on
  one hub, which also shows that a run is not held by another run's attempt (Scope: "a live attempt in the same run").
  The first pair's #8 must not start and must read queued, naming #7. The second pair's #9 must start while its #7 is
  live. The lease table's answer for each pair is checked and printed.
- **AC5.** "#1332's fixture set" is its six issues with seven blocked-by links, two at a time. The first two start in one
  pass. Each then lands in turn, and the starts must be in the order #100 to #105, which is the merge base's.
- **AC6.** "Picking the next issue" is the time from the start of the run's pass to the call that starts the next
  session, with ten attempts live and one slot free. Every waiting issue but #500 shares its first glob with one of the
  live attempts, so the pick reads all 490 and must be #500. The same set with no planned paths is timed first in the
  same process, which is how the merge base picks; both readings are printed with the load. The bound is read as AC3's.
  One reading is taken, of the first pick with a free slot.

## Plants

Each is a value of `DEEP_HUB_PLANT` that the implementation adds to `packages/hub/src/plant.ts`. A hub whose list lacks
it refuses to start, which reads BLOCKED here and never a pass.

| Plant | What the planted hub does | Read by | Its failure must name |
| --- | --- | --- | --- |
| `planned-paths-unread` | reads no `Planned paths:` line and no session's files, so every ready issue starts as at the merge base | AC1 | #7, #8 and `src/cart/total.ts` |
| `planned-lines-only` | compares the two issues' lines and never the files a live attempt's session changed | AC2 | #8 and `src/cart/total.ts` |
| `planned-paths-held-through-ask` | goes on holding an issue for an attempt that gave up its slot for an ask to you | AC3 | the ask, as `ask:<id>`, and #8 |
| `planned-globs-as-text` | takes two globs as shared only when their text is the same | AC4 | `src/api/*.ts` and `src/**` |

AC5 and AC6 are judged against the merge base and have no plant.

## What is played

As in #1332's suite: the forge on 127.0.0.1, and the agent with its model. `openWorld` in `helpers.ts` writes the
`Planned paths:` line into each issue's body before the run is asked for, and changes three lines of the installed
played agent: it can write files first, hold its turn until the test says go, and write and commit the files its plan
names. If those lines are no longer there, the world reads BLOCKED. The hub, its record, the starts, the landing, the
gate's checks, deep-hook and git are real. In AC5 and AC6 the starts, the landings and the forge are played too, and
`Work`, the record and git are real.

## Run it

```sh
npm ci && scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 20 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6356 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6356/tsconfig.json
```

`unplanned.test.ts` and `budget.test.ts` start no hub and need no build.

## Not covered

- A `Planned paths:` line that can't be read as globs, and the row that says so: the scope names it, no criterion does.
- That a waiting issue raises no ask, counts no attempt and keeps its place, beyond AC1's one attempt.
- The join points #91 will declare, and attempts of one approved race on an issue.
- That the wait goes on while #7's pull request is on its way to landing with its session gone.
- A file a session changed through a shell command, which the session map doesn't take by that alone.

## This job made no base run

On 2026-12-25, at one-minute loads of 160 to 290, two waits of 20 minutes each ended with no grant, and nothing runs
without one:

- `scripts/lease` for the build of the packages and the four programs: `INCONCLUSIVE no grant: no build grant came
  within 20 min`. So no hub could start, and the four files that start one were not run.
- `scripts/throttle.mjs test` for `unplanned.test.ts` and `budget.test.ts`, which need no build: `INCONCLUSIVE no
  grant: no test grant came within 20 min`.

So there is no `BASE-FAILURE.txt`, and this job has run no test here, at the draft or at the redraft. What was checked at
the draft: the suite typechecks, the played agent's changed program parses, and the wait lint, the alone lint and the repo
rules' secrets check name no file here.

By reading the base, `work.ts` reads no `Planned paths:` line, so this is what a run there should show:

| File | At the base |
| --- | --- |
| `lands-first.test.ts`, `session-files.test.ts`, `gives-up.test.ts`, `globs.test.ts` | FAIL: #8 started beside #7, naming the path or the pair |
| `unplanned.test.ts` | passes, since AC5 says nothing there changes |
| `budget.test.ts` | FAIL: the pick is issue 11, not 500 |

`unplanned.test.ts` must be seen to pass at the base before its order counts as the merge base's. The base's own pick
over 500 issues has not been timed either: if `budget.test.ts` prints more than 50 ms for the set with no planned paths
on a quiet machine, main is over the bound before this work adds anything.
