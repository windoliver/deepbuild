# Acceptance tests for #5165

Written blind, from issue #5165, its design sections, the owner's surface brief and the base commit `658b8cd641` (main)
only, by a job that never saw an implementation and looked for none. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion | File | Planted twin |
| --- | --- | --- | --- | --- |
| AC1 | `#5165.a26fe9a5` | On a fixture with a reference program and a result that differs in one planted case, the job proposes one check that fails on the result and passes on the reference, and the work run's proposal ask gains one row. A planted candidate whose check passes on both is dropped, and the page names the drop | `program.test.ts` | `difference-keeps-unreproduced` |
| AC2 | `#5165.b2a43c02` | Nothing the job proposes changes a verdict, a definition or the work run's set before your approval. A planted hub that adds the check unapproved fails, naming the check | `unapproved.test.ts` | `difference-adds-unapproved` |
| AC3 | `#5165.d9c475fe` | A difference you answered "keep" is not proposed again in that work run or a later one on the same reference. A planted second proposal of it fails, naming the decision | `kept.test.ts` | `difference-proposed-again` |
| AC4 | `#5165.7afda647` | The job's recorded inputs hold the result's commit and the reference's handle, and no transcript handle. A planted input that names one refuses the job | `inputs.test.ts` | `difference-reads-transcript` (the planted input, not a wrong program) |
| AC5 | `#5165.082ca8f0` | Ten differences found in one pass raise one ask with ten rows, never ten asks | `ten.test.ts` | `difference-ask-each` |
| AC6 | `#5165.7a80a76a` | Budgets, on the reference Mac in the local preflight, compared with the merge base: comparing 1,000 recorded requests with their answers takes under 60 s, with no model call in the comparison | `thousand.test.ts` | `difference-compares-by-model` |

Each test's title is `AC<n> #5165.` and the first 8 hex digits of SHA-256 of the criterion's text, trimmed and white
space collapsed (`scripts/proof-change.mjs`), then that text.

## What was read

- Issue #5165 (`gh issue view 5165`): its opening, Scope, the six criteria, Proof, Not in this task, Depends on.
- Its design, as `node scripts/design-section.mjs --issue 5165` prints it: Later, as extensions with A work run's shape,
  What done means fixed at the start, How runs become one of five verdicts, The learned layer.
- The owner's surface brief for this job (the spellings below), AGENTS.md and GLOSSARY.md.
- At the base, for surfaces only: `packages/hub/src/work.ts` (`scopeOf`, the session's brief), `work-rule.ts`
  (`ruleOf`), `starts.ts` (`start.approval`, `versionOf`), `land-command.ts` (`deep work show`), `inbox.ts`
  (`deep inbox answer`), `plant.ts` (one plant per hub), `memory.ts` (a decision's handle), `packages/runner/src/runner.ts`
  and `agents.ts` (a headless job's inputs, grant, launch and plan window), `adapters/claude-code.facts.json`, and the
  schemas `start.approval@4`, `job.recorded@1`, `plan.proposed@2`, `ask.created@7`, `ask.answered@7`,
  `decision.created@1`, `run.started@4`, `run.finished@5`, `verdict.made@3`.
- The suites `tests/acceptance/1332` (its world, imported by path and read only) and `5164` (its shape, its sign-in and
  plan window), `1328` and `356` (a headless `claude` that works), `194-redraft-ac11` (a budget judged into a status).

## The world

Each test opens #1332's world (`../1332/helpers.ts`: the fixture forge, the shop repo, handed definitions, the real hub
and the played agents) with issue #100, and #101 too in AC3. Then:

- Main gains one commit before the run: `bin/slug.mjs`, the result's program. It lower-cases a request and turns each
  run of other characters into `-`, so an accented letter is lost and `&` vanishes. The hub's checkout pulls it.
- The reference is outside the repo, under the hub's home. For AC1 and AC4 it is a program, `~/legacy/slug.mjs`, which
  strips accents and spells `&` as `and` first: "Crème Brûlée" answers `creme-brulee` where the result says
  `cr-me-br-l-e`, and "Hello World" answers `hello-world` on both. For AC2, AC3, AC5 and AC6 it is a recording,
  `~/legacy/slug.jsonl`, of requests and the answers that program gives.
- `claude` on the login PATH is `fixtures/claude.pl`: it answers `--version` with the newest version the facts cover, a
  headless call (`-p`) with the requests the test handed it, after one `{"type":"system","subtype":"given"}` line that
  repeats the prompt, the arguments and the files it was given, and anything else by running #1332's played agent, moved
  to `<tmp>/bin/played/claude`.
- That played agent has one line of its `work` turn replaced by `fixtures/fixing-turn.txt`: on an issue the test planned
  it works as in #1332, and on any other, a task the run filed, it also writes `bin/slug.mjs` from the plan's `fix`.
- The hub's home is signed in to a Claude Code account whose five-hour window reads 5% used, so a headless job starts.

The run is approved by `deep work "work through #100 with Claude Code, matching 'node bin/slug.mjs' to <reference>"`.
Every test first judges the approval: `start.approval@5` whose `reference` holds the kind, the handle, the name and the
command, and a question naming the command and the reference. On the base this is where each test fails.

## What each test judges

- **AC1** (`program.test.ts`). The headless job proposes "Crème Brûlée" and "Hello World". The page proposes the first
  alone, as row 1, with the reference's answer and a check at `.deepbuild/goal/<12 hex>.test.mjs` whose two runs
  finished `failed` on the result and `passed` on the reference; the ask's newest `plan.proposed` has one step, changing
  that check and naming the request. "Hello World" is dropped, its two runs `passed`, with "its check passes on both" in
  the page's reason and on its line of `deep work show`. The planted hub proposes it, and the failure names it.
- **AC2** (`unapproved.test.ts`). From the pass to a minute after it, with no answer given: no `goal.locked`, the page's
  goal at version 1 with no checks, no `definition.locked` naming a `.deepbuild/goal/` check, no new issue on the forge or
  row in the run's set, and every claim judged before the comparison keeps its outcome. Then `allow` locks version 2 with
  the check, files its task (its body with a `## Acceptance criteria` item, the request and the answer), adds the task to
  the run and starts an attempt on it. The planted hub's failure names the check it added.
- **AC3** (`kept.test.ts`). "Crème Brûlée" is kept with `--rows`, so "Salt & Pepper" comes back in the next ask, is
  approved, and its task's pull request, which fixes `&` alone and carries no check, lands on the approved check. The
  pass after it proposes "Crème Brûlée" no more and names the `decision:` handle in `kept`, and so does the pass of a
  second run, over #101, on the same reference. On the planted hub the second run's pass proposes it again, and the
  failure names the decision.
- **AC4** (`inputs.test.ts`). One `job.recorded@2` of kind `difference`, the page's `job`, with exactly the result's
  commit (the forge's main) and the reference's handle. What the job was given names no `session:` handle, no attempt's
  session, no `.claude/projects` path and nothing the attempt said. Handed a transcript, the job is refused: none of kind
  `difference` recorded, nothing proposed, and the page's `refused` names a `session:` handle.
- **AC5** (`ten.test.ts`). Eleven recorded requests, ten differing. One ask, whose rows 1 to 10 are the ten with the
  recorded answers, and whose newest `plan.proposed` has one step a row in the same order. On the planted hub, 10 asks.
- **AC6** (`thousand.test.ts`). 1,000 recorded requests, one differing. The comparison is one run whose check is
  `differences`; it read all 1,000 and proposes the one difference. Its `run.started` to `run.finished` reads PASS under
  60 s, INCONCLUSIVE past it at a 1-minute load at or above the cores, else FAIL, and only PASS passes. No headless job
  is submitted; on the planted hub one is, and the failure names it. The merge base has no comparison to compare with.

## Run them

```sh
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
env -u ANTHROPIC_BASE_URL PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5165 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5165/tsconfig.json
```

Each test opens two hubs, one after the other, and works issues to their landing in each, so a file takes from ten
minutes to two hours by the load. Run one file alone with its name after `--root tests/acceptance/5165`. A `proof:` line
on stdout gives each approval, pass, goal definition, decision, job and comparison as read.

## Surfaces invented beyond the brief

The spellings are the owner's (the brief): the `matching` clause, `start.approval@5`'s `reference`, `job.recorded@2`,
the check's path, the ask and its options, `--rows`, `goal.locked@1`, `decision.created@1`, the page's `reference`,
`goal` and `differences`, the plants. What this suite adds:

- `fixtures/claude.pl`'s `given` line, read back through `job.output`: only this suite's, for AC4's "no transcript handle".
- The approval's question holds the result's command and the reference's name as typed, home as `~`, word for word.
- A row's step order in `plan.proposed` is the page's row order (AC5), and a proposed check's two runs carry its path as
  their `check` (AC1).
- AC2 reads "changes a definition" as a `goal.locked`, a page goal past version 1, or a `definition.locked` naming a
  `.deepbuild/goal/` path; "the set" as the run's page rows and the forge's issues; "a verdict" as each claim's newest
  `verdict.made` outcome before the comparison's `run.started` against its newest now.
- A filed task's body holds the request and the reference's answer as written (from "the whole check").
- Bounds of waiting: 45 minutes to a pass or a landing, 5 to a goal version or a joined task, 20 to an attempt, 10 to the
  next ask, 1 to a decision; a minute for nothing to change.

Not judged here, though the brief spells them: an `implementation` reference; a `matching` clause that names no reference;
JSON requests and answers; `deny` and the deadline's default; the 20-row limit and `more`; the check's bytes against
`sha256`.

## What the base does

Not run: no build grant came within an hour, so `deep-hook`, `deep-evidence` and `deep-js-list` were never built and no
test grant was asked. `BASE-FAILURE.txt` holds the attempt and what the base's code reads as: a scope's `matching`
clause is ignored, so each test should fail at its first judgement, `start.approval@3 with no reference`. That is a
reading, not a result; a run on the base is still owed.
