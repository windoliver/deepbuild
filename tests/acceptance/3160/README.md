# Acceptance tests for #3160: a Claude Code turn that ended on its context limit reads as context overflow

Written first, blind, by a job that saw no implementation of #3160; none existed. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3160 as of 2026-11-30: its account, Scope, the six acceptance criteria and Proof.
- `docs/technical-design.md`, the three sections the issue links: One event log (the stop's closed set of causes),
  What each agent gives us (Facts as data: each field with its conformance case), Attempt and plan (an attempt's end,
  context full among its causes).
- `AGENTS.md`, `docs/parallel-proof.md` (a suite's own lane file), `adapters/corpus/README.md`.
- At the base (`91f756592`): `adapters/claude-code.facts.json` (`versions`, `stop.cause`), the corpus's claude-code
  sets, `adapters/index.mjs` (`replaySession`), `scripts/corpus.mjs` (`replay`, `check --facts`),
  `packages/runner` (its entry, `JobRecord`, and the stand-in `claude` of `test/runner.test.ts`),
  `packages/checks-review` (its entry, `reviewJobRun`), `packages/asks` (where a stop is continued), `packages/hub`
  (`kinds.ts`, where the hub hands a review its job; `work.ts`, where an attempt ends), and the blind suites `997`,
  `85`, `87/models`, `2650` and `1335` for surfaces and format.

## Run

```sh
npm ci                        # once, if node_modules is missing
npm run build --workspaces    # the root vitest config and three packages' dist assets need it
node node_modules/vitest/vitest.mjs run tests/acceptance/3160 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3160/tsconfig.json
```

Node 24.22.0. The whole folder takes under ten seconds. Nothing needs the network, a real `claude`, a sign-in, a model
call, a hub or `deep-hook`. Folders are under the system temp folder (`ac3160-*`, and #85's world's own) and removed
after each file; a job's processes are the supervisor's, which the runner stops by its run, never by name or port. The
folder runs alone (`lane.json`): three files open the supervisor and run sandboxed jobs.

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| AC1 the corpus holds both recordings for the newest covered version; without them every other criterion reads BLOCKED | `ac1-recordings.test.ts` | the session recording is there; the `-p` job recording is there; one row per other criterion (AC2 to AC6) that fails `BLOCKED:` while either is missing |
| AC2 replayed, the session's stop reads context overflow, gets its one automatic continue, and an attempt that ended there records context full | `ac2-session-stop.test.ts` | the recorded stop through `replaySession` and the shipped facts reads `context_overflow`, the failure naming the hook's and the error entry's values; that stop in #85's world gets one `session.continued` for a context overflow and no second; the attempt clause, `BLOCKED:` (below) |
| AC3 on the fake agent, `is_error` false with `terminal_reason` `prompt_too_long` reads stopped, context overflow, its text not its result | `ac3-job-reason.test.ts` | one read job through `openRunner` |
| AC4 a review check whose job ended that way doesn't pass, and its run names the cause | `ac4-review-run.test.ts` | one review job through `openRunner`, turned into its run by `reviewJobRun` |
| AC5 `terminal_reason` `completed`, and no such field, read as on the merge base | `ac5-unchanged-results.test.ts` | each of the two with `is_error` false (finished, its text its result) and with `is_error` true (stopped, unknown) |
| AC6 each listed value has its row; a facts file with a listed value and no row fails the conformance case, naming the value | `ac6-reference-rows.test.ts` | the eleven values each have a row and `corpus.mjs check` passes the shipped facts; per value, a facts folder without its row fails the check with a FAIL line naming it |

## What reads BLOCKED, and why

- **The two recordings (AC1).** They are live recordings a person makes on the reference Mac; none is in the corpus at
  the base, and this job made none up. `ac1-recordings.test.ts` fails `BLOCKED:` for AC1 and, by one row each, for AC2
  to AC6, so the folder can't read PASS without both, whatever the other files read. AC3 to AC6 are still exercised on
  the fake agent and the facts, so a wrong program fails them now.
- **AC2, all of it, until the session recording exists.** Its three tests throw the same `BLOCKED:`. The replay and
  continue tests have never run on a recording: their messages and readings are untried.
- **AC2's attempt clause, after the recording too.** An attempt is a session `deep work` started (#91). At the base no
  program ends an attempt as context full (`packages/hub/src/work.ts` has no such end), #91 has no suite, and the one
  world that drives attempts (`tests/acceptance/1335`) plays agents of a fixed plan through a built hub, `deep-hook`
  and a forge; it can't play a recorded session. The test is a `BLOCKED:` that no implementation turns green: it needs
  a blind redraft once a surface plays a recorded stop as a started attempt's.

## Readings where the issue leaves a choice

- **The newest covered version** is the last of `versions` in `adapters/claude-code.facts.json`, in numeric order, as
  it stands when the tests run.
- **Which sets are the recordings.** The issue names no folder, so they are found by what they hold, among the newest
  covered version's sets: the session recording is a set whose `events.jsonl` stores a Stop or StopFailure of the
  session's own with an expected `agent.stop` whose cause is `context_overflow`; the job recording is a set with a
  `.jsonl` or `.json` file holding a result line (`type` `result`) whose `terminal_reason` is set and isn't
  `completed`.
- **"Naming the value" (AC2).** The failure names the stop payload's `error` and the `error` of each API error entry of
  the transcript, whichever the recording carries.
- **"Its run names the cause" (AC4).** The review check's entry that turns a runner's job into the review's run is
  `reviewJobRun` (#87's models suite reads it so). The run it returns must not be `passed`, and the run it names, read
  back from the runner (`status(run.run)`), must carry the cause `context_overflow`. The hub's own hand-off
  (`packages/hub/src/kinds.ts`) is reachable only through a built hub and isn't driven here. The planted runner that
  reads only the flag is the merge base's runner: on it the job reads finished with no cause and the review's run
  `passed` (the fake agent's output names `gpt-5-codex`, another family than the change's), and the failure names the
  job.
- **"As on the merge base" (AC5).** With `is_error` false: finished, the text its result, no stop cause. With
  `is_error` true: stopped, cause unknown.
- **"Its row" (AC6).** A value has a row when the facts' `stop` entry holds it as a key, as a list item, or as a field
  of an object in a list. The planted facts folder is the shipped one with that row taken out of `stop`. The
  conformance case runs where the facts are held to the corpus, `node scripts/corpus.mjs check --facts <dir>`, as
  #997's does; it must exit non-zero with a `FAIL` line holding the value as a word of its own. The eleven values are
  the issue's list, read from the hooks reference on Nov 22 2026.

## On the base

`BASE-FAILURE.txt`: 24 tests fail and 4 pass. AC1's seven and AC2's three fail `BLOCKED:` (no recording). AC3 fails at
its assertion: the job reads finished with its text as its result. AC4 fails at its assertion, naming the job: finished,
no cause, the review's run passed. AC5's four pass. AC6 fails at its assertions: six listed values have no row, and no
planted folder fails the check. The base run used a vitest config of its own beside the repo, with the same setup file,
because the root config needs the workspace build; `@deepbuild/contracts` was built, and the `dist` assets of
`packages/record`, `packages/evidence` and `packages/supervisor` made by their own build scripts.

## Files

- `helpers.ts`: the corpus's recordings and the replay of the recorded stop; the reference's eleven values, a facts
  folder without one's row and the corpus check; the runner opened on a record, asks core, ledger and supervisor of its
  own, with a stand-in `claude` that prints the stream lines its prompt holds.
- `ac1-recordings.test.ts` to `ac6-reference-rows.test.ts`: one file a criterion.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
