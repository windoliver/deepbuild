# Acceptance tests for #5164

Written blind, from issue #5164, its design sections, the owner's surface brief and the base commit `26d32efc95`
(main at `ee0024e7c9` with the design PR #5964 merged in) only, by a job that never saw an implementation and looked for
none. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

| AC | ID | Criterion | File | Planted twin |
| --- | --- | --- | --- | --- |
| AC1 | `#5164.a94994cf` | On a fixture task whose score check reads lower as better, three planted attempts PASS with 9, 7 and 8. The 7 lands and the other two read replaced. A planted hub that lands the first PASS fails, naming the scores | `race.test.ts` | `race-lands-first-pass` |
| AC2 | `#5164.221fabb2` | A planted attempt whose score passes the requirement's honest bound reads INVALID, naming the bound and the reading. It never lands, though its number is the best | `honest-bound.test.ts` | `honest-bound-ignored` |
| AC3 | `#5164.cfe1fbc4` | A planted start with the same agent, model and brief as another attempt of the race is refused, naming what must differ | `same-try.test.ts` | `same-try-allowed` (the planted start is `race-repeats-a-try`) |
| AC4 | `#5164.70109d73` | A race starts no attempt past its attempt bound, its plan share or its end time, whichever comes first. A planted race that starts one more fails, naming the bound | `bound.test.ts`, `end-time.test.ts`, `plan-share.test.ts` | `race-starts-past-bound` in each |
| AC5 | `#5164.a0e95d06` | An attempt that edits the score check is judged on the locked bytes, and the difference becomes a proposal naming the files | `locked.test.ts` | `runs-disk-bytes` (exists at the base) |
| AC6 | `#5164.184303e6` | Budgets, on the reference Mac in the local preflight, compared with the merge base: ranking 50 PASSes takes under 10 ms with no model call | `rank.test.ts` | none named; the base has no `bestPass` |

Each test's title is `AC<n> #5164.` and the first 8 hex digits of SHA-256 of the criterion's text, trimmed and white
space collapsed (`scripts/proof-change.mjs`), then that text.

## What was read

- Issue #5164 (`gh issue view 5164`): its opening, Scope, the six criteria, Proof, Not in this task, Depends on.
- Its design, as `node scripts/design-section.mjs --issue 5164` prints it: Later, as extensions with A work run's shape,
  Attempt and lead's plan, What done means fixed at the start, How runs become one of five verdicts.
- The owner's surface brief for this job (the spellings below), and AGENTS.md.
- At the base, for surfaces only: `packages/hub/src/work.ts` (`scopeOf`), `starts.ts` (`start.approval`,
  `start.refused`, the run's starts), `plant.ts` (one plant per hub, `plantOf`), `ask-tasks.ts` (`learn.proposed`),
  `gate-runner.ts` (a check's own files), `packages/hub/package.json` (the public entry), and the schemas
  `work.attempt@2`, `start.refused@1`, `landing.made@1`, `start.approval@3`, `run.finished@4`, `definition.locked@10`.
- The suites `tests/acceptance/1332` (its world, imported by path and read only), `5168-redraft-b` (its shape, its
  `test.clock` use), `194-redraft-ac11` (a budget judged into a status), and `1335` and `1159` (an agent's account and
  its plan window through `windows.report`).
- For the plan share, at the base: `starts.ts` (`planHeld`, `begin`), `packages/runner/src/runner.ts` (`report`,
  `windowUsed`) and `agents.ts` (`account`, `windows`).

## The world

Each race test opens #1332's world (`../1332/helpers.ts`: the fixture forge, the shop repo, a handed definition, the real
hub and the played agents) with one issue, #100, and then:

- Its handed definition's requirement R1 is `requirement('R1', 'the shop scores', '.deepbuild/checks/i100.sh', { score:
  { unit: 'ms', better: 'lower', honest_bound } })`, `honest_bound` null except AC2's 5.
- Main gains one commit before the run: `tests/acceptance/100/i100.test.mjs`, the check's `node --test` suite, reports
  `t.diagnostic('score <n>')` from the number in `src/i100.txt`, and `src/i100.txt` reads `score 12`, so the base's
  reading is 12. The hub's checkout pulls it.
- The played agents (`claude`, `codex`) are 1332's `fixtures/agent.mjs` with one line of their `work` turn replaced by
  `fixtures/scored-turn.txt` and the commit taking `git add -A`: launch k on the issue writes `src/i100.txt` as
  `score <scores[k-1]>` (the test's plan), so the planted attempts score in launch order. The behavior `cheat` (AC5) also
  rewrites `.deepbuild/checks/i100.sh` to run `tests/acceptance/100/cheat.test.mjs`, which reports `score 1`, through a
  Bash call.
- Which pull request is whose: each played launch's branch, matched to the forge's pull requests that close #100 by
  their head ref. What landed: the forge's merges.

## Run them

```sh
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5164 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5164/tsconfig.json
```

Without deep-evidence no definition locks and without deep-js-list no check's run starts: each race test reads BLOCKED
then. The folder runs alone (`lane.json`): seven files start real hubs and play attempts through landing in turn, two
worlds a test. How long a file takes is not known yet, since none has run. Vitest with `--root` may leave
`node_modules/.vite/` here; delete it before committing.

## What each test judges

- AC1: `deep work "work through #100 with Claude Code and Codex, one at a time, tried up to 3 times"` records
  `start.approval@4` with `attempts: 3` and its question says "tried up to 3 times". Exactly one pull request lands, the
  one scoring 7; the attempts scoring 9 and 8 each get `work.attempt` `ended` with cause `replaced by a better score`
  and their `score`; `deep work show --json`'s race reads bound 3, started 3, passes 3, settled, best 7 beside base 12,
  unit ms, lower, and its tries read `landed` for 7 and `replaced` for 9 and 8. With `race-lands-first-pass` the 9
  lands, and the judgement fails naming the attempt that landed, its 9 ms and the 7 ms that should have.
- AC2: scores 9, 2 and 8 under an honest bound of 5 ms. The 8 lands; the 2's pull request is judged INVALID
  (`landing.made` `judged`, outcome INVALID) and its try reads `INVALID` with a `why` naming `2 ms` and `5 ms`. With
  `honest-bound-ignored` the 2 lands, and the judgement fails naming that attempt, `2 ms` and `5 ms`.
- AC3: under `race-repeats-a-try` (the planted start) with Claude Code alone and 2 attempts, no two `work.attempt`
  starts share agent, model and brief, and a `start.refused` with `bound: 'same_try'` on #100 has a reason naming
  `attempt 1` and "agent, model or brief". With `same-try-allowed` the same try
  starts, and the judgement fails naming both attempts and the agent, model and brief they share.
- AC4, the attempt bound (`bound.test.ts`): `tried up to 2 times` over scores 9, 7, 8 starts 2 attempts, settles and
  lands the 7. With `race-starts-past-bound` a third start fails the judgement, naming "attempt bound of 2".
- AC4, the end time (`end-time.test.ts`): the hub runs with `DEEP_HUB_TEST_CLOCK_STEPS=1`; `tried up to 3 times, until
  <now + 5 min>`; attempt 1 is held (`gated`) until the hub's clock passes the end time (`test.clock`), then passes.
  No second attempt starts and the 9 lands. With `race-starts-past-bound` a second start fails the judgement, naming
  the end time.
- AC4, the plan share (`plan-share.test.ts`): `up to 50% of each plan window, tried up to 3 times` with Claude Code and
  Codex. Both agents' five-hour windows read 5% at first, so attempt 1 passes with 9 and attempt 2 starts. While attempt
  2 is held (`gated`), both windows are reported at 60%, then it goes on and passes with 7. No third attempt starts and
  the 7 lands. With `race-starts-past-bound` a third start fails the judgement, naming "plan share of 50%".
  The windows are set by the hub's own `windows.report`, as the agents' status lines report them, each for the account
  its sign-in file names. No boundary is played but the sign-in files and the readings themselves. The sign-in files are
  the ones the agents keep, `~/.claude.json` and `~/.codex/auth.json` under the test's home, and no other. At the base a
  run looks for them one folder too deep, in `~/.claude/.claude.json` and `~/.codex/.codex/auth.json`, so its windows
  read as unknown and hold nothing. The base fails this test at the approval first, which holds no `attempts`; a hub
  with races that still reads the deeper paths starts attempt 3 past the share and fails it too.
- AC5: attempt 1 edits the score check; the claim on its pull request runs the locked bytes, so its runs'
  `run.finished` carry `score: 9`, never the edited check's 1; a `learn.proposed` names `.deepbuild/checks/i100.sh`;
  that pull request never lands. With `runs-disk-bytes` the runs read 1 ms, and the judgement fails naming it.
- AC6: `bestPass` from `@deepbuild/hub` over 50 PASSes with ties: lower picks attempt 34 (score 90, the earlier of two
  90s by `passed_at`), higher picks attempt 46, none gives undefined. The ranking makes no `fetch` and no socket
  connect. Its time is judged into PASS (under 10 ms), FAIL, or INCONCLUSIVE when the 1-minute load is at or above the
  cores (a skip, never a pass), and the test asserts the status.

## Not covered

- AC4's plan share with one agent at the share and another below it: the test takes both past it together.
- AC6's reference Mac, local preflight and merge-base comparison: the reading is taken on whatever machine runs the
  file and printed as a `proof:` line; the merge base has no `bestPass` to compare with.

## Surfaces invented beyond the brief

- The scored turn of the played agents (`fixtures/scored-turn.txt`), the plan's `scores` list and the `cheat` behavior.
- The shop's score suite and main's `src/i100.txt` reading `score 12`, committed to main after the world opens.
- `start.approval@4` read as the event's `v` 4; "tried up to <n> times" looked for anywhere in the ask's
  `ask.created` data.
- The same-try refusal's reason naming the earlier attempt as `attempt 1` and containing "agent, model or brief".
- `same-try-allowed` taken to make the repeated start as `race-repeats-a-try` does and let it through, since the run
  never asks for a same try by itself and a hub takes one plant. A hub under it that makes no such start fails this
  test, because a twin with no planted start would prove nothing.
- `start.refused`'s `issue` field on a same-try refusal.
- A race's `tries` entries matched by their `score`; `work.attempt` `ended` carrying `score` as a number.
- The INVALID judgement read from `landing.made` `judged` with outcome INVALID on the attempt's pull request.
- AC5's runs found from `landing.made` `judged` to the `run.started` of the same claim, commit and check path, to
  `run.finished` (the claim's runs on the merge base, which read 12, are left out), and the proposal as a `learn.proposed` whose data names the check's path.
- "No model call" judged as no `fetch` and no `net.Socket` connect during the call.

## What the base does

Not shown yet: no test grant came, so no test of this folder has run, on the base or anywhere (`BASE-FAILURE.txt`). What
is checked is that the folder typechecks and that the played agents with the scored turn and the shop's score suite
parse. Read at the base without a run: `plant.ts` lists none of the five new plants, `work.ts` never says "tried up to",
`start.refused` has no `same_try`, the newest schemas are `start.approval@3`, `work.attempt@2`, `run.finished@4` and
`definition.locked@10`, and `@deepbuild/hub` exports no `bestPass`.
