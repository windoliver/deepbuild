# #3289 acceptance suite, blind redraft: each criterion read inside the before lane's 20-minute cap

Blind redraft of `tests/acceptance/3289/` (AGENTS.md, Proof; design: Dogfooding). Base: `93b69b5b0` (origin/main).

## Why this redraft exists

The before lane (`scripts/proof-runs.mjs`) stops any one runner spawn after 20 minutes (`TIMEOUT`) and counts its files
unrun: "the run was stopped after 20 minutes", BLOCKED. Every vitest `.ts` file of a copy runs in one spawn, and the
timed set in another.

The first draft was one vitest file. Its tests ran the before lane itself, nested, over the three files of
`tests/acceptance/25-redraft-3289/` on main, the merge base and the four twins. That nested run took 17 to 20 minutes on
the Mac at load 2 to 32, using the bays. Inside the before lane there is no bay pair for it (`scripts/bays.mjs`
`refusal`: an ancestor holds the pair, or the root is no worktree), so its copies are temporary ones, each with
`npm ci` or a workspaces build and cold cargo builds. The lane stopped it at 20 minutes, read it BLOCKED, and trace
kept all five #3289 criteria open, though they passed by hand.

## How this draft reads the criteria

No lane runs inside a test here. Each test file takes one file of `tests/acceptance/25-redraft-3289/` unchanged and
registers its tests inside a suite whose title carries the #3289 tags (`registerRedraftTestsHere`, a dynamic import
inside an async `describe`). The before lane then runs the redrafted tests as tests of this suite: on the change, on
the merge base, and on this folder's twins, which are the four #25 twins, their `lines.json` copied byte for byte from
`tests/acceptance/25-redraft-3289/twins/`. So the lane itself lays each twin alone, builds, runs the redrafted test
and applies its own at-assertion rule (`atAssertion`), and its line for each redrafted test is the reading:
`PASS before: <test>: failed on <twin> at its assertion`, or `FAIL ... fails on neither ...`.

After the redrafted tests, each file's own test (`expectEachFailureAnAssertionNaming`) reads their results from vitest's
task tree and checks the naming the criterion asks for:

- every redrafted test passed or skipped: it passes (the change, the merge base: "without the twin");
- one failed with a message starting `BLOCKED` or `INCONCLUSIVE`: it throws that message, so it is no reading;
- one failed on anything but an `AssertionError` whose message holds every pattern of the criterion: it throws a
  plain `Error` ("not counted as a reading"), which the lane never counts as a failure at an assertion, so the test
  reads "fails on neither";
- else it fails at its own assertion, its message listing each redrafted failure (what the twin's run shows).

Every test of a file carries its tags: the redrafted tests by the suite title, and the naming test by its own title.
The before lane judges each tagged test, so each must fail on its twin at its assertion.

| Criterion | ID | File | Twin (this folder's `twins.json`) | Read |
| --- | --- | --- | --- | --- |
| AC1 `waiter-never-wakes`, redrafted AC2 test | `#3289.4d4ebb87` | `waiter-never-wakes.test.ts` (timed) | `waiter-never-wakes` | each redrafted wake test, and the naming test: a session id and `never woke within 30 s` |
| AC2 `waiter-outlives-session`, redrafted AC3 test | `#3289.0057f123` | `waiter-outlives-session.test.ts` | `waiter-outlives-session` | each redrafted session-end test, and the naming test: `waiter (pid N)` and `still running 10 s after` |
| AC3 only `routes-from-settings`, redrafted AC5 test | `#3289.4932b560` | `routes-from-settings.test.ts` | `routes-from-settings` | the redrafted flags test, and the naming test: `ask:<26-character id>`, `next_prompt`, `delivered`, `once`, `missing` |
| AC4 only `routes-kept-across-sessions` | `#3289.1de37162` | `routes-kept-across-sessions.test.ts` | `routes-kept-across-sessions` | the redrafted flags test, and the naming test: an `AssertionError` |
| AC5 the before lane reads each twin laid alone as `failed on <twin> at its assertion` | `#3289.24701d6f` | all four | the twin of each file's other tag | the lane's own `before:` line for every test of the four files |

AC5 has no twins of its own in `twins.json`: a test tagged AC5 and AC1 is laid with AC1's twin only, so each twin is
laid alone, on the files that name it. "Without the twin" (AC1 to AC4) is the change's and the merge base's run: a
redrafted test failing there fails the lane on the change. AC1 allows the p95 reading to skip INCONCLUSIVE under
load; a skipped redrafted test is no failure, and a run where all of them skipped skips the naming test INCONCLUSIVE.

The two flags twins are in separate files, so each is laid alone ("with only ...") and proves its own file. Each file
names its redraft file as a string literal, so `scripts/proof-binaries.mjs` `selectBinaries` follows it and places the
hub binaries (`deep-hook`, `deep-show`) as for the redraft's own lane. The import path is built at run time, so
`tagsWithImports` doesn't follow it and no #25 tag counts as this suite's.

## Time budget, per spawn

Each spawn runs what the redraft's own before lane runs, once:

- timed set, `waiter-never-wakes.test.ts`: one run of the redraft's `wake.test.ts` (two 20-session p95 tests and two
  wrong-program tests), on the change, the merge base and `waiter-never-wakes`;
- the rest, in one vitest spawn: `session-end.test.ts` and `flags.test.ts` twice on the change and on the merge base;
  one file on each other twin.

Measured: `flags.test.ts` with `session-end.test.ts`, one vitest spawn on the change, 70.3 s (2026-11-28 04:08, load
2.5 to 4.7). So the non-timed spawn here is about 110 s. Not measured: `wake.test.ts` alone. Budgeted from the nested
run above: 19.6 minutes for six workspaces builds and ten file runs in the bays puts one `wake.test.ts` run at about 2
to 3 minutes. Each spawn is 2 to 4 minutes at that load, so a machine 5 times slower still fits 20 minutes. The copies'
builds and installs are the lane's own, outside every spawn's cap.

## What was read

Issue #3289 and #25 bodies, AGENTS.md, docs/technical-design.md (Dogfooding, Failing on an assertion), the code at the
base: `scripts/proof-runs.mjs`, `proof.mjs`, `proof-change.mjs`, `proof-binaries.mjs`, `proof-vitest-reporter.mjs`,
`lanes-lists.mjs`, `bays.mjs` (`claimPair`, `refusal`), `throttle.mjs` (`acquire`), `twins-lint.mjs`, `alone-lint.mjs`,
`tests/acceptance/25/routes/helpers.ts` (paths it names), and from `tests/acceptance/25-redraft-3289/` only file names,
`lane.json`, `twins.json`, `twins/*/lines.json` and test titles. Also the implementer's saved readings under
`~/mac-runs/3289-lane-out/` for timings, loads and the failure causes the lane recorded on each twin (`lane2/lane-reading.json`,
`after/logs/vitest-alone-0.log`); they show the first draft's test titles and durations, not its code. Not read:
`tests/acceptance/3289/`, history after `254bdc87c`, PRs.

## Assumptions and readings

- The patterns are the criteria's words (30 s, 10 s, `next_prompt`, `delivered`, once) matched against the messages
  the lane recorded on each twin in the nested reading: `AC2 idle session <uuid> (1 of 20 answered) never woke within
  30 s of its answer to ask:…`, `AC3 <uuid>'s waiter (pid N) outlived its session: 1 process(es) still running 10 s
  after it ended …`, `… your answer to ask:<id> (…) must arrive through the next route: its delivery outcome must read
  next_prompt delivered, once, by A's next prompt, and that delivery is missing …`.
- In that reading every redrafted test of each file failed on its twin at its assertion, the wrong-program tests too,
  so every test tagged here has a wrong program.
- The merge base holds `tests/acceptance/25-redraft-3289/`, so this suite passes there; the twins are its wrong programs.
- `tests/acceptance/3289/lane.test.ts` goes to the `redrafted` and `byHand` lists by the implementer's signed change.

## How to run

```sh
node scripts/proof.mjs before trace
node scripts/throttle.mjs timed --wait 30 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/3289-redraft-bound/waiter-never-wakes.test.ts
node scripts/throttle.mjs test --wait 720 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/3289-redraft-bound/waiter-outlives-session.test.ts tests/acceptance/3289-redraft-bound/routes-from-settings.test.ts tests/acceptance/3289-redraft-bound/routes-kept-across-sessions.test.ts
```

Needs what `tests/acceptance/25-redraft-3289/` needs: workspaces built and cargo.
