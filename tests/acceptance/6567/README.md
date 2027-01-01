# Acceptance tests for #6567: a Part of proof builds a wrong program only for the tests its change touches

Drafted blind from issue #6567, AGENTS.md, `docs/technical-design.md` ("Wrong programs"), `docs/parallel-proof.md`
(section 5) and the base commit `973796ce04f1c1521b7c4b4659eb52114ee71f95`, which has no implementation of the issue.
The code read there is `scripts/proof.mjs`, `proof-runs.mjs` (`prepareRuns`, `before`, `twinsOf`, `twinOverlay`),
`proof-change.mjs` (`readIssue`) and the suites of #6460 and #1327. The job ran none of these tests.

## Surface

Each test runs this checkout's `node scripts/proof.mjs before` or `trace` in a scratch repository whose merge base holds
one npm workspace, `packages/price`, and two suites of the scratch issue #9567: `tests/acceptance/9567` (a total, its
helper `cases.mjs`, its wrong program `total-ignores-count`) and `tests/acceptance/9567-count` (a count, its wrong
program `count-counts-items`). Both tests pass on the merge base and fail on their wrong program. The workspace's
build appends the source it was built from to a log outside the repository, so the log shows which wrong programs
were built. The tests read the lane's lines, its exit status and the change side's kept report (`DEEP_PROOF_REPORTS`).
`same-lines.test.mjs` also runs the merge base's `scripts/`, taken with `git archive` from `git merge-base HEAD
origin/main` of this checkout, over the same scratch repository.

## Criteria

| ID | File | Wrong program |
|---|---|---|
| `#6567.2e2d1a0e` | `left-alone.test.mjs`, first | the merge base, which builds the first suite's wrong program and prints a PASS for it |
| `#6567.355ddffd` | `left-alone.test.mjs`, second and third | the merge base for the Part of trace, which credits the first criterion; the twin `left-alone-under-closes`, which leaves a test alone under `Closes` too, for the third |
| `#6567.a82a8c94` | `touched.test.mjs` | the twin `helper-touch-ignored`, which counts only the test's own file and not the helpers under the test paths it imports, so the second of the four changes leaves the first suite alone |
| `#6567.3e018925` | `runs.test.mjs` | the merge base for the first test, which builds the left-alone test's wrong program; the twin `base-failure-unread-when-left-alone`, which does not read a left-alone test's failure on the merge base, for the second |
| `#6567.1dcd550f` | `same-lines.test.mjs` | the twin `pass-line-reworded`, which rewords the before lane's PASS line |

## Running it

`node --test tests/acceptance/6567/<file>`, with the repository's packages installed and `origin/main` fetched, on
macOS or Linux with Node 24. No network, GPU, hub or cargo build. Every file is slow: each lane run does an offline
`npm ci`, workspace builds and `node --test` per side; `touched.test.mjs` runs the lane four times. Nothing is timed.
Each test removes its temporary folder.

## Not proven here

- The left-alone line's wording beyond its start, `before: <test>: `, and the words `left alone`.
- The `not built` line for the first suite's wrong program.
- The mutation lane's being proven whole under Part of.
- The twins were written after the lane, against `scripts/proof-runs.mjs` as commit `f2e7f758fe` holds it, from the
  issue's words for each criterion. `touched.test.mjs` has one twin, for the imported helper; no twin leaves the test
  alone when the change touches its test file, its `twins.json` or a file of its wrong program.
- No twin skips a left-alone test's run on the change; the first test of `runs.test.mjs` fails on the merge base,
  which builds the wrong program, and on no twin.
