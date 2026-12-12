# Acceptance tests for #5384: the budget window reads criteria under a `## Acceptance criteria` heading

Written first, blind, by a job that never saw an implementation. Never edit these; a dispute goes to this job's blind
redraft (design: Dogfooding). The test file holds no comments, so what it would say is here.

## Sources

- issue #5384's body, as saved verbatim for this job (What happens, Scope, its two acceptance criteria)
- `docs/technical-design.md`, How we know version 0 works (criteria to tests, wrong programs, dogfooding), and AGENTS.md
- the code at the base: `scripts/budget-window.mjs` (`unticked`, `ticked`, `close`, the main loop), `scripts/lanes.mjs`
  (`writeRecord`), `scripts/lanes-lists.mjs` and `scripts/alone-lint.mjs` (lane files), and the earlier suites
  `tests/acceptance/1116/`, `tests/acceptance/1874/`, `tests/acceptance/5349/` and `tests/budget-window.test.mjs`

The job was given base `d02519501c`. The checkout it ran in was at `27723e6bd2`, a descendant of it; `git diff` between
the two is empty for `scripts/budget-window.mjs`, `tests/budget-window.test.mjs` and `tests/acceptance/1116`, `1874`,
`5349`, so the runs below stand for the base.

## The surface

The issue names the window's behaviour: a pass ticks the box the trace lane proved and closes the issue. The tests
reach it as #1874's suite does, through one real window, `node scripts/throttle.mjs window` in a fixture checkout that
holds this checkout's `scripts/`, with #1116's sandbox unchanged: its own `HOME`, a stand-in `gh` whose issues are JSON
files, stand-in fingerprint tools, a pinned load. Nothing touches GitHub. `../1116/helpers.mjs` and
`../1874/helpers.mjs` are imported as they are (`criterionId`, `fileBody`, `nameCriteria`, `SLOW`, `WINDOW_MS`).

The scene, played once on the first test's turn:

1. Two open fixture issues, #9538 headed with `##` throughout and #9539 with `###` throughout, otherwise the same body:
   a `What happens` section, an `Acceptance criteria` section with two unticked boxes (one "other behaviour" line and
   one budget line naming `fixture-bench`), then a `Proof` section holding one more unticked line that nothing names
   or proves.
2. A commit on main makes the fixture's task name both issues' budget criteria by ID, then a first window marks main.
3. One commit per issue (`Part of #n`), pushed straight to main. For each commit's tree the test writes the trace
   lane's record, `~/.deepbuild/lanes/<tree>-trace.json`, with a `PASS` row for that issue's "other behaviour"
   criterion. That is the file `ticked` reads.
4. One full window measures both commits.

Each test then checks its issue against what main does for a `###` issue:

- the commit's record and its `fixture-bench` row are `PASS`, so a window that did nothing proves nothing;
- the issue body equals the filed body with exactly the proved box ticked, in main's form
  (`- [x] <text>` and a sub-line `- Proved by the trace lane's record \`<tree>-trace.json\``), the budget box and the
  `Proof` line left as they were;
- the issue is `CLOSED`;
- the record's `unmeasured` is empty, since the task names the one criterion left unticked.

The `Proof` section's line covers the Scope's "stop at the next heading": a reading that ran past the next heading
would find an unnamed unticked line and keep the issue open.

## Criteria to tests

| Criterion | ID | Test | Fails on |
|---|---|---|---|
| 1. A window that passes a commit whose issue is headed `## Acceptance criteria` ticks the box it measured and closes the issue, as for `###` | `#5384.ac7f178c` | `window.test.mjs`, first test, issue #9538 | the base: `ticked` finds no `###` heading, so the body stays as filed, and `unticked` returns null, so the issue stays open. The test fails at the body assertion, showing the unticked line |
| 2. An issue headed `### Acceptance criteria` reads the same as on main | `#5384.85ede062` | `window.test.mjs`, second test, issue #9539 | twin `level-three-heading-unread` (passes on the base) |

The twin `level-three-heading-unread` is kept in the line form (`twins/level-three-heading-unread/lines.json`): it adds
one line in `gh()` of `scripts/budget-window.mjs`, after the `status !== 0` throw, so every `gh issue view` answer has
`### Acceptance criteria` turned into `#### Acceptance criteria`, as a reading of level 2 only would see it. It leaves
`unticked` and `ticked`, the lines the fix is expected to change, untouched, so it still applies over a fix that keeps
`gh()` as it is.

## Run

From the repo root, with the locked dependencies installed:

```sh
node scripts/throttle.mjs test --wait 10 -- node --test --test-concurrency=1 tests/acceptance/5384/window.test.mjs
```

One file, two tests, one scene of two windows; about 30 s on this Mac. Node 22 refuses a folder as `--test`'s
argument, so name the file. `lane.json` runs the folder alone: the window's record goes `INCONCLUSIVE`, and closes
nothing, when a round of the fixture task leaves under one core idle. That happened in this job's first twin run, at a
load near 20, and both tests then fail on the record, not on the criterion. On a platform other than macOS the tests
skip, as #1116's do.

## Runs

- `BASE-FAILURE.txt`: the base. `#5384.ac7f178c` fails at its assertion: "the window didn't tick the box the trace lane
  proved", the diff showing `- [ ] The fixture's other behaviour holds` where the ticked line and its sub-line were
  expected; the gh calls show only `issue view 9538`, no edit and no close. `#5384.85ede062` passes: #9539 is
  ticked by `issue edit` and closed.
- `TWINS-RUN.txt`: twin `level-three-heading-unread` laid on the base in a scratch tree. Both tests fail at the body
  assertion; for `#5384.85ede062`, #9539's body stays as filed and no `edit` or `close` call is made. A first attempt of
  that run failed `#5384.85ede062` on an `INCONCLUSIVE` record from the machine's load instead; it was run again.

Fixture criterion IDs in both files are redacted, as are paths, the host name and temp folders.
