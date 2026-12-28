# Acceptance tests for #4277: a playtest's goal can ask to hold

Written first, blind, from issue #4277 (its opening paragraph, Scope, eight acceptance criteria, `Runs on` line and
Proof line), the three design sections it links and the base commit 6db2698b7 (main; its last merges are #4692 and
#4696), by a job that never saw an implementation; no other worktree, branch, pull request, plan or session was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Lean: one file per criterion, one or two tests each, and the planted judge criteria 1 and 2 name.

## What was read

- The issue as saved for this job. Its eight criteria are tagged by `scripts/proof-change.mjs`'s rule (`#4277.` and
  the first 8 hex of SHA-256 of the text, white space collapsed).
- `docs/canvas-primitives.md`: Check input: playtest; Check input: playtest: rules over every step; Play interface
  `game.play@1`. AGENTS.md, GLOSSARY.md, `docs/adr/0001-code-carries-no-comments.md`.
- At the base, for surfaces only: `packages/checks/playtest` (`types.ts`, `judge.ts`, `run.ts`, `iface.ts`, `bots.ts`,
  `index.ts`), `packages/checks/test/playtest.test.ts`'s imports, `tests/acceptance/3264` (README, helpers, judges,
  recorded replica), `1047`'s file list and lane, `555`/`556`'s `playtestEntry`.

What the base does, which these tests don't credit: a goal has no `hold`; it is reached at the first step its test is
true, so the fixture's goal reads step 100, a save's run reads its first step, a touch for one step reaches it, the cut
span passes, the replay's goal steps are never read, and a `hold` of 0 or longer than the span is played and passes.

## Run them

```sh
npm ci                          # once, in a fresh worktree
NO_COLOR=1 npx vitest run --root tests/acceptance/4277 --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4277/tsconfig.json
```

Pure logic on any machine: the check is given a recorded replica (`helpers.ts`, `recorded`), which answers each play
from a function of the path, the step, the seed and the bot, so nothing builds, no replica starts and no folder is
made. The whole folder runs in under a second; it needs no lane of its own, so it has no `lane.json`.

## The surface

The issue names `goals: [{name, when, hold, each}]` with `hold: s | {steps: u32}`, seconds as the piece's steps rounded
up, `playtest.goal_missed` naming the longest hold in steps beside the `hold`, `playtest.expect`, `playtest.band`,
`playtest.stuck`, and refusals before any run naming the goal. **What the issue leaves open, this job chose, the least
the criteria need**; the implementer builds these or a dispute goes to a blind redraft.

- **The entry.** Every test reaches the check as the hub does: `register(deep)`, the default export of
  `packages/checks/playtest/index.ts`, given `{registerCheck, canvas: {play}, source: {ask}}`, and then the runner it
  registers for the kind `playtest`, called with `{play: <the playtest's input>}`.
- **The input.** The play interface `{values: {in_cup: "cup.in_cup"}}`, so a goal reads `when: "in_cup"` as the issue
  writes it; one goal `{name: "cup", when: "in_cup", hold}`, `hold` left out where the test says no hold. A policy
  bot, 3 runs (20 in criterion 6's first test), seed 4277, `span: {steps: 600}` unless the test cuts it.
- **The run's record names both steps.** Each entry of the result's `runs` (the base's `RunShown`) gains
  **`goals: {<goal name>: {from_step, step}}`** for each goal the run reached: `step` the step it was reached at,
  `from_step` the step it held from. With no hold both are the first true step. The names mirror the stuck outcome's
  `{step, from_step}`. The run's `outcome` stays `{kind: "reached", step}`, with `step` the step every goal was
  reached at, now the held step.
- **The replay.** A replay whose goal is reached at another step than its run's (the recorded replay reads `in_cup` 0
  at step 330, so it holds from 331 and reaches at 390) fails the check with a failure starting **`playtest.replay`**
  that names the run (`bot 0 run <i>`, in its `test` or its message). The rest of its wording is free.
- **`playtest.goal_missed`.** A failure starting `playtest.goal_missed` names the goal (`cup`, in its `test` or message)
  and its message holds **`41`** and **`60`** as whole numbers; the rest is free. Each run's outcome is `ended`.
- **Refusals.** For `hold: 0`, `hold: {steps: 0}`, and `hold: {steps: 342}` over `span: {steps: 341}`: the outcome isn't
  `passed`, `testsRun` is 0, every play the check asked the replica for is of no step (`span: {steps: 0}`) or none at
  all, and a failure names `cup` in its `test` or message. Its code and words are free.
- **Stuck.** A step at which a goal not yet reached is true doesn't count toward `within`. The twin with `in_cup` 0
  throughout is stuck, its outcome `{kind: "stuck", from_step: 300}`, one `playtest.stuck` a run.
- **Save.** As #1047: the replica's answer to a play `from` a save lists its first checkpoint at the save's step (320)
  and its values from there. The goal held from 320 is reached at 379.

## The planted judges (`planted.ts`)

Criteria 1 and 2 each name a planted judge. Each is a function from a run's recorded `in_cup` series and the hold to
`{from_step, step}`, played on the same recorded replica and listed as the check's result lists runs; this suite's judge
`reachWrong` (`helpers.ts`), the one each criterion's test holds the real check to, must fault it, naming both steps.

| Judge | Reads on the fixture | Criterion |
|---|---|---|
| `takesFirstTrueStep` | step 100, held from 100 | AC1 |
| `countsTrueStepsInAll` | step 347 (12 true steps at 100 to 111, 48 from 300) | AC2 |

## Criteria to tests

| ID | Test file | What it holds |
|---|---|---|
| AC1 #4277.43618125 | `ac01-hold.test.ts` | hold 60: passes, each run reached at 359 held from 300; no hold: reached at 100 held from 100. A replay reaching at 390 fails `playtest.replay` naming each run. The first-true-step judge reads 100 and is faulted, naming 100 and 359 |
| AC2 #4277.6dcc53bf | `ac02-in-a-row.test.ts` | the check reads 359, not 347; the in-all counter reads 347 and is faulted, naming 347 and 359 |
| AC3 #4277.850311b2 | `ac03-cut-span.test.ts` | span 341: no run reached, each `ended`, `playtest.goal_missed` naming `cup`, 41 and 60 |
| AC4 #4277.3e8b1ffc | `ac04-seconds.test.ts` | `hold: 0.5` at 120 Hz reached 359; at 60 Hz 329 (30 steps); `hold: 0.51` at 120 Hz 361 (62 steps, rounded up, where rounding to nearest gives 360) |
| AC5 #4277.b6e5400a | `ac05-holding-not-stuck.test.ts` | measure still from 300, `within: {steps: 30}`, hold 60: no `playtest.stuck`, reached 359, passes. Twin with `in_cup` 0: stuck from 300 in each run, as on the base |
| AC6 #4277.24d6345b | `ac06-share-expect.test.ts` | 20 runs, 12 touching at 300 and 5 of those holding: reached in 5 with the hold (band [0.25, 0.25] passes), 12 without (the same band fails `playtest.band`). A toucher bot with `expect: {cup: miss}` beside a holder: passes with the hold; without it fails `playtest.expect` for `bot 1 run 0..2`, naming step 300 |
| AC7 #4277.49b562ee | `ac07-from-save.test.ts` | from a save at 320, `in_cup` 1 since 300: passes, reached at 379 held from 320 |
| AC8 #4277.f8988118 | `ac08-refused.test.ts` | `hold: 0`, `hold: {steps: 0}`, a hold of 342 over a span of 341: each refused before any run, naming `cup` |

## Not covered

`each` with a hold beyond what criterion 6 reads; a hold on a region or sensor goal; a hold in seconds longer than a
span in seconds; `hold` from the brief or the definition (who writes it); the codes' meaning in `codes.ts`; the
design's lines for the new field.

## Files

`README.md`, `BASE-FAILURE.txt`, `TWINS-RUN.txt`, `tsconfig.json`, `helpers.ts` (tags, the recorded replica, the
plug-in's entry, `reachWrong`), `planted.ts` (the two planted judges), and one test file per criterion.
