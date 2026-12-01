# Acceptance tests for #1827: fix records keep the problem, failure class, definition gap, fix mechanism and proving check

Written first, blind, from issue #1827's body (as GitHub held it on 2026-12-01, `updatedAt` 2026-12-01T09:09:28Z:
the report, Scope, the two acceptance criteria, Proof, Depends on), the design and the base commit `5522cf282`
(origin/main), by a job that never saw an implementation; none existed, and no other branch, worktree, pull request
or session's notes were read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

| AC | ID | File (tests) |
|---|---|---|
| AC1 a check suggested from another repo's fix record names that record and the condition it depends on | `#1827.1c701dc1` | `fix-records.test.ts` (1) |
| AC2 a closed task with one rework keeps one fix record, five fields, each citing a record handle; a planted recorder that leaves out the proving check fails, naming the task | `#1827.cda1a8bb` | `fix-records.test.ts` (2: the record; the planted recorder) |

IDs are `scripts/proof-change.mjs`'s `criterionId` over each criterion's text in the live issue body. Each test's
name starts with its ID. Every criterion is decided by a vitest `expect`; the story's setup throws plain `BLOCKED:`
errors (a definition that doesn't lock, a first claim that isn't FAIL and sent back, a second that doesn't PASS), so
a broken setup is never read as either program's result.

## What was read

- The issue's body.
- `docs/technical-design.md`: The learned layer (all of it, the fix-record sentences and "Mistakes that come back"),
  Reading by reference (handles), One event log (the `events` table, `definitions`, `attempts`: "the first PASS
  settles the task"), How we know version 0 works, Wrong programs, Dogfooding. `AGENTS.md`.
- At the base, for surfaces only: `packages/hub/src/ask-tasks.ts` (header: the kernel locks the definition it is
  handed, `DEEP_HUB_TEST_DRAFTS`), `stop-judging.ts` (`testVerdict`, `runClaim`), `gate-record.ts` (`claim.sent_back`),
  `plant.ts` (`plantOf`: an unlisted plant stops the hub), `server.ts`; `packages/record/src/projections.ts` (`tasks`,
  `task.closed`); `packages/asks/src/index.ts`; the schemas `task.closed@1`, `definition.drafted@1`,
  `definition.locked@10`, `agent.stop@5`, `claim.made@3`, `learn.proposed@1`, `suggestion.filed@1`;
  `scripts/proof-change.mjs`, `scripts/proof-runs.mjs`, `scripts/wait-ratchet.mjs`.
- Suites `2204` (format), `322` (the world, reused by import), `1862` and `1532` (a story shared by tests, planted
  hubs on a base that lists no plant), `82`.

## The surface

- **The real hub**, `deep hub run`, with #322's test settings (`DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_DRAFTS`,
  `DEEP_HUB_TEST_WORK`, `DEEP_HUB_TEST_GITHUB`), and `DEEP_HUB_PLANT` for the planted recorder.
- **Claude Code sessions through the real deep-hook** (`target/debug/deep-hook`), driven by #322's `Session`
  (SessionStart, the typed prompt, Read, Edit, Stop with the agent's last words), each a child of its own stand-in
  Claude Code process.
- **The real gate**: the claims, the drafted check's runs and the verdicts are the hub's own, made from the repo's
  spec (the unit test) and the handed definition's drafted check `.deepbuild/checks/expired-token.sh`. Nothing is
  planted into the record (`test.verdict` is not used).
- **The record**, read through the hub's socket as the cli role with `events.read`.

Reused by import, unedited: `tests/acceptance/322/helpers.ts` (world under `/tmp/dh322-*` with `HOME` set to it, the
hub as a process stopped by PID, `Session`, `settle`, `events.read`, `trustRepo`) and `EXPIRED` from
`tests/acceptance/323/helpers.ts`: R1's drafted check `.deepbuild/checks/expired-token.sh` runs a node:test file
beside it whose line 4 asserts `rejectsExpired`, so it fails on the base at its named assertion. (#322's one-line
`node -e` check fails on the base before any assertion, and the gate then reads the PASS claim INVALID.)

## The story

One hub, one world with two fixture repos (`repo`, as #322 makes it, and `repo-b`, the same files at its own base
commit in another folder, so another project). Both are trusted as #348 records it, before the hub starts.

1. **Repo A, a closed task with one rework.** You type #322's `make the auth middleware reject expired tokens`; the
   definition handed for it (R1 only, "An expired token is rejected with 401", judged by the drafted check) locks.
   The agent makes the unit test pass (`FIX`) and stops: R1's check fails, the verdict is FAIL and the stop is sent
   back (`claim.sent_back`): the rework. The agent makes `FLAG` and stops again: R1's check passes and the verdict is
   PASS, which settles the task ("the first PASS settles the task"). The record is then read until it holds a fix
   record for the task, or 60 s pass.
2. **Repo B, a drafted definition.** In a session in repo B you type `make the billing middleware reject expired
   tokens`, whose words share repo A's keywords (middleware, reject, expired, tokens). Its task opens and its handed
   definition locks; the record is read until it holds a suggestion for that task, or 60 s pass.

A second hub, `DEEP_HUB_PLANT=fix-record-without-proving-check`, runs step 1 alone.

## Surface choices, for the implementer to build to

The issue and the design name what a fix record holds and what a suggestion names, but no event kind or field. These
tests read the plainest form of the design's words:

1. **A fix record is one event, kind `fix.recorded`**, appended by the core (any writer is accepted), with
   `data.task_ref` the task's `task_ref` (as `definition.locked` and `claim.made` carry it). Its five fields are
   named from the design's sentence, in snake case: `problem`, `failure_class`, `definition_gap`, `mechanism`,
   `proving_check`. Each is an object `{ text: string, cites: string[] }`: `text` non-empty (the design's "problem
   line comes from its records' fields"), `cites` at least one handle. Other members (keywords, a `new` mark on the
   class, more cites) are free.
2. **"A closed task with one rework keeps one fix record."** After the PASS that settles the task, exactly one
   `fix.recorded` has that `task_ref` (counted after the story's settle; a record written at the send-back and another
   at the close reads as two). The base appends no `task.closed` for a definition's task; whether the fix adds one is
   the implementer's: the test reads "closed" as the PASS verdict and doesn't require that event.
3. **"Each citing a record handle", "never an agent's message".** A cite is a record handle when the record itself
   holds it: a value some other event carries as its `subject` or anywhere in its `data` (`verdict:<id>`, `run:<id>`,
   `claim:<id>`, a task's `session:<id>#<message>`, …), `ev:<sha256>` for a hash an event's `evidence` lists, or
   `<prefix>:<id>` where `<id>` is an event's own ID. A transcript message the record never names, a path, or free
   text is not. No field (its text or cites) may carry the agent's last words at either stop (each begins
   `Agent note zq8…`). Two cites are held to their meaning:
   - `problem` cites the FAIL the task was sent back on: its verdict's `data.verdict`, its claim `claim:<id>` (the
     `claim.made` event's ID) or R1's failed run's `data.run`.
   - `proving_check` cites the check that now proves it: R1's passed run's `data.run` on the PASS claim, or the PASS
     verdict's `data.verdict`.
   `failure_class`, `definition_gap` and `mechanism` are held only to a non-empty text and resolvable cites.
4. **A fix record's handle is `fix:<the fix.recorded event's ID>`.**
5. **The drafted definition in a second repo, with #335 unbuilt.** The kernel locks the definition it is handed and
   drafts none, so a suggestion can't be read inside a drafted definition. What drafting will read is recorded when
   the task opens: once repo B's task opens (by its locked definition at the latest, within 60 s), the hub finds fix
   records from every repo by keyword and appends **one event per suggestion, kind `check.suggested`**, with
   `data.task_ref` repo B's task, `data.record` the source record's handle `fix:<id>`, and `data.condition` the
   condition it depends on, a non-empty string. The design's `mechanism` and the suggested `check` belong there too;
   neither is held by these tests. The handed definition locks as handed; the suggestion doesn't change it.
6. **The planted recorder**, `fix-record-without-proving-check`, listed in `packages/hub/src/plant.ts` and selected
   with `DEEP_HUB_PLANT`, read through the hub's plant (`plantOf`/`activePlant`), never the environment directly: the
   right recorder in all but this, it writes each fix record without its `proving_check`. Unset, it changes nothing.
   The same judgment that passes the right program must fail on it with a message naming the task's `task_ref` and
   `proving_check`.

No `twins.json`: every test fails on the base, so the merge base is each test's wrong program, and the planted
recorder is inside the suite.

## Run them

```sh
export PATH=~/.nvm/versions/node/v24.22.0/bin:$PATH   # Node 24.22
npm ci && npm run build --workspaces                    # the hub and the deep CLI the tests start
cargo build -q -p deep-hook                             # target/debug/deep-hook, which every hook runs
npx vitest run tests/acceptance/1827
node node_modules/typescript/bin/tsc -p tests/acceptance/1827/tsconfig.json
```

`lane.json` runs the folder alone: each story starts a hub on a temp home whose hooks run deep-hook from this
checkout's `target/`. The two story tests share one story (one hub); either run alone tells it itself. The planted
test starts a hub of its own. No network, no model, no `gh`; processes are stopped by PID only.

## Not covered

- That drafting finds records only by keyword (a task with no shared word gets no suggestion), that the class is
  reused or marked new, and the "Mistakes that come back" projection: Scope or design, no criterion.
- A fix record for rework on a task that never closes, and a hub restart between the rework and the record.

## Base results

`base-run.txt` is the run at the base (3 tests, 3 failed, 128 s, load average 13): every setup step held (repo A's
definition locked, its first claim FAIL with R1's check failed and the stop sent back, its second claim PASS with R1's
check passed; repo B's task opened and its definition locked), and each test fails at its own assertion.

- **AC2, the record**, fails as it must: task `session:…#0`, closed by its PASS after one rework, keeps no
  `fix.recorded` ("the record holds 0").
- **AC1** fails as it must: no `check.suggested` for repo B's task names a fix record ("repo A's task keeps no
  fix.recorded; the suggestions … are none").
- **AC2, the planted recorder**, fails as it must, at `the hub plants no wrong program
  fix-record-without-proving-check`: the base's `plant.ts` doesn't list it, so the hub refuses to start.

An earlier base run with #322's one-line check was BLOCKED at the second claim (INVALID: the check "failed on the merge
base only off its named assertions"); that is why R1's check is #323's.

## The files

The suite's code holds no comments (`scripts/comment-ratchet.mjs`); what each part does is said here.

- `fix-records.test.ts`: one story on one hub tells both criteria (in repo A a task sent back once and then passed,
  which keeps one fix record; in repo B a task whose words share its keywords, which gets a check suggested from that
  record); the two story tests share it through `theStory`. A second hub runs the planted recorder.
- `helpers.ts`:
  - `AC1`, `AC2`: the criteria's IDs. `FIX_KIND`, `FIELDS`, `SUGGEST_KIND`, `PLANT`, `fixHandle`: the surfaces
    chosen above.
  - `ASK_B`: repo B's ask, another middleware with repo A's keywords (expired, tokens, reject, middleware).
    `DRAFT_A`, `DRAFT_B`: R1 alone, judged by #323's drafted check, so a claim with FIX and FLAG made passes whole.
    `WORDS_1`, `WORDS_2`: the agent's own words at each stop, distinctive, so a fix record that quotes them shows.
  - `repoB`: the same files as repo A at its own base commit, in its own folder, so another project.
  - `rework`: repo A's story (The story, 1), on the hub given, with `BLOCKED:` for each setup step that doesn't
    happen. `twoRepos`: the world with both repos trusted. `tell`: the whole story on one hub. `plantedRework`: repo
    A's story on the planted hub; a base that doesn't list the plant fails there, naming it.
  - `recordsOf`, `suggestionsFor`, `handlesIn`, `resolves`: reading the record; a record handle is as Surface
    choices, 3, defines it.
  - `judgeRecord` (AC2) and `judgeSuggestion` (AC1): the judgments; every AC2 failure names the task.

## History

- 2026-12-01: first draft, blind, at `5522cf282`.
- 2026-12-01: redraft by the same blind job on the coordinator's request: `scripts/comment-ratchet.mjs` failed the
  suite (3 comment lines in `fix-records.test.ts`, 58 in `helpers.ts`, over a ceiling of 0). The comments moved into
  "The files" above; tests, IDs, assertions, messages and surfaces are unchanged, and the suite was not rerun.
