# Acceptance tests for #1890: the hub's background-job test passes on main, and is listed until it does

These tests were written blind at base `81a5a9b2f` ("Merge pull request #2349 …"), from the issue, the design and the
base alone, before any fix. The drafting job read no other branch, no other worktree and no pull request. Per AGENTS.md,
the implementing agent doesn't edit these files. A dispute goes to a blind redraft by this job.

## The reissue

The suite hadn't landed when main's rules for a new suite changed. So the same job issued it again on 2026-11-29 at base
`b6c77e74f`, blind as before: it read the issue's live body with the owner's comment, that base, and the suite as it
first wrote it, and no fix. What the tests assert, their titles, the criterion IDs, the plant's name and the Surface
choices are as they were. What changed:

- **No comments** (AGENTS.md, Proof; `docs/adr/0001-code-carries-no-comments.md`). `helpers.ts` and `runs.test.ts` lost
  every comment and kept their code, token for token (What the drafting job ran). What the comments said is in The
  helpers, below.
- **Two timers marked** (`scripts/wait-ratchet.mjs`). Each has a `// deadline:` line above it in `helpers.ts`: the 300 s
  stop of a child vitest that hangs, and the second between two reads of the load average.
- **Twins as lines** (#1832). Each twin is its `twins/<name>/lines.json`, no longer a whole copied file
  (`twins/README.md`).
- **`lane.json`** says how the suite runs (How the suite runs, below).
- **The base's run** is new, as the base is. On `b6c77e74f` the background test passes, which it didn't on `81a5a9b2f`
  (On the base, below). The line numbers named here are today's: without the comments, each assertion of
  `runs.test.ts` sits four to six lines higher than in the first record.

## What was read

- Issue #1890 as the brief quoted it: body, Scope, AC1, AC2, Proof, Depends on, and the owner's comment of Nov 10.
- AGENTS.md. In `docs/technical-design.md`: "One hub per user, a tiny hook client, and extensions in-process", Fail
  before, pass after, Failing on an assertion, Known failures are waivers, Criteria to tests, Wrong programs, and The
  edit guard (the known failures' rules).
- At the first base, to learn the surface:
  - The hub: `packages/hub/test/background.test.ts`; `packages/hub/src/core.ts` (`every()`, `run()`, the `asks` job,
    `testJob`, `test.clock`); `server.ts` (`plantOf(DEEP_HUB_PLANT)`, `DEEP_HUB_TEST_*`); `plant.ts`; `vfs.ts`;
    `hub-readings.ts` (`jobs` in `hub.health`); `paths.ts` (`deepHook()`).
  - The asks: `packages/asks/src/index.ts` (`away`, `settle`, `giveNotice`, `moveDeadline`) and `showing.ts` (#908's
    rules).
  - The scripts: `scripts/known-failures.json`, `known-failures-check.mjs`, `affected.mjs` (`classify`), `lanes.mjs`
    (`reportResults`, the test paths), `proof-runs.mjs` (the `before` lane, `twinsOf`, `childEnv`), `proof-change.mjs`
    (`criterionId`, `underTestPaths`) and `proof-vitest-reporter.mjs`.
  - Other suites: `tests/acceptance/909/` and `908/` (README and tests), `2201/` (its twins for a fix that edits a
    test), and the plant twins of `1156/`, `65/` and `668/`.
- For the reissue, at `b6c77e74f`:
  - The rules: AGENTS.md, `docs/adr/0001-code-carries-no-comments.md`, `docs/adr/0010-lane-lists-reasons.md`,
    `docs/parallel-proof.md` (sections 6 and 7), `tests/acceptance/1832/README.md` (The line form), and `GLOSSARY.md`.
  - The scripts that hold them: `comment-source.mjs`, `comment-ratchet.mjs`, `wait-ratchet.mjs`, `twins-lint.mjs`,
    `alone-lint.mjs`, `lanes.mjs` and `lanes-lists.mjs` (a suite's `lane.json`, `aloneReasons`, `timed`), and
    `proof-runs.mjs` (`twinOverlay`, `runTests`).
  - The surface again: `packages/hub/test/background.test.ts`, `packages/hub/src/plant.ts`, `core.ts` (`every()`,
    `run()`), `scripts/known-failures.json`, and `classify`, `reportResults` and `childEnv` as the helpers call them.
  - Other suites: the line twins of `tests/acceptance/25/`, about forty suites' `lane.json`, the `// deadline:` lines
    of landed suites, and `docs/evidence/2690/reissue-tokens.txt`.
  - Of the first base, two readings beside the first suite's own files: the first twin's list compared with
    `81a5a9b2f`'s `scripts/known-failures.json` (one entry added), and how many lines of the background test differ
    between the two bases (one; the line itself was not read).

## The surface under test

- **The test file** `packages/hub/test/background.test.ts`, run by itself and unchanged, as `npx vitest run <file>` runs
  it from the checkout's root. Its run is reported through the proof lanes' own reporter
  (`scripts/proof-vitest-reporter.mjs`) and read with their own reader (`reportResults` in `scripts/lanes.mjs`), so a
  test's ID is `packages/hub/test/background.test.ts › <its name>`, as `affected.mjs` and `known-failures.json` name it.
- **The planted hub** `DEEP_HUB_PLANT=drops-job-failure` (Surface choices, below).
- **The list** `scripts/known-failures.json` (`failures`), and `classify` from `scripts/affected.mjs`, which sorts a
  failure as new or already failing on main.

## Surface choices

The issue leaves these open. The tests use them exactly, so the implementation must match them.

1. **The planted hub is `drops-job-failure`.** The fix adds `'drops-job-failure'` to `Plant` and `PLANTS` in
   `packages/hub/src/plant.ts`. A hub with that plant keeps no background job's failure: every job in `hub.health`'s
   `jobs` reads `failing: null` however its runs end. Everything else stays as in the fixed hub. The plant is read from
   the hub's options (`options.plant === 'drops-job-failure'`), which `plantOf` sets as it does for every plant. The fix
   adds no new export to `plant.ts`. The first twin, a whole copy of that file, needed this to build; the twin's lines
   no longer do.
2. **How the planted hub reaches the hub the test starts: through the build, not the environment.** The background test
   starts its hub as `node packages/cli/dist/main.js hub run`, a path it takes from its own file's place, with an
   environment of its own (`PATH`, `HOME`, `DEEP_HUB_TEST_VFS`). So `DEEP_HUB_PLANT` set around vitest never reaches
   that hub, and the test needn't pass it on.
   - **In this suite:** `copyOfCheckout()` (in `helpers.ts`) makes a temporary copy of the checkout. `packages/hub` and
     `packages/cli` are copied, their built `dist` and the test file included. Every other path links to the
     checkout's, and `node_modules` is laid out as the proof lanes lay a copy's, so `@deepbuild/hub` and
     `@deepbuild/cli` resolve to the copies. For the planted run, the copy's `packages/hub/dist/plant.js` becomes the
     checkout's own module (renamed `plant.checkout.js`) behind a module that re-exports it and answers
     `drops-job-failure` from `plantOf` and `activePlant`. The test file run in the copy starts the copy's CLI, whose hub
     is planted. The copy holds the checkout's test file, byte for byte. A run in the same copy without the plant must
     pass first, which shows that the copy itself runs the test as the checkout does.
   - **In the proof lanes:** the twin `twins/drops-job-failure` makes `plantOf` and `activePlant` in
     `packages/hub/src/plant.ts` answer `drops-job-failure` whatever the environment says, and the lane builds it.
     Every hub of that build is planted, including the one in the checkout itself (`twins/README.md`).
3. **The test file stays `packages/hub/test/background.test.ts`**, runnable alone from the checkout's root. Its test
   names, and how it holds with #908's moved deadline, are the fix's choice (the Scope names an ask that had shown before
   the hub stopped). The fix reaches it through an approved proposal, as the issue says.
4. **The list's entry**, while the test fails, is in `known-failures.json`'s `failures`, keyed by the failing test's
   ID. Its note ends `(#1890, added <YYYY-MM-DD>)`, the shape `known-failures-check.mjs` reads.
5. **deep-hook is built** under `target/` (`cargo build -p deep-hook`). Without it, every hub this file starts stops at
   once ("no deep-hook is built under …"), and every run fails for that reason.

## Readings

- **Criterion IDs** are `criterionId` (`scripts/proof-change.mjs`) over each criterion's `- [ ]` line text in the live
  issue body, which has no `AC1:` or `AC2:` prefix. AC1 is `#1890.e77cd011` and AC2 is `#1890.75952fb4`. The
  coordinator supplied them at first, because the first brief's copy of the criteria added the prefix. The reissue's
  brief quoted the live body, and that rule over its two lines gives the same IDs.
- **"Passes"** means vitest exits 0, its report is whole (the reporter's end row), at least one test of the file
  passed, and none failed or skipped. A file whose test is skipped or deleted doesn't pass (invariant 2).
- **"Three runs in a row"** means three runs one after another, each passing. The first that doesn't pass fails the
  test, and nothing is retried.
- **"A loaded machine"** means a one-minute load average above the core count (`os.availableParallelism()`) as each run
  starts. This is the line `classify` in `scripts/affected.mjs` draws, and the one the design uses to set a timing
  failure apart "as loaded". At or below that line, the test starts two busy processes a core (`node -e 'for (;;);'`)
  and waits up to 240 s for the load to rise above it. The processes run through the three runs and are then stopped by
  their PIDs. So an idle machine is loaded by the suite, never skipped. If the load still doesn't rise, the test fails
  with a message starting `INCONCLUSIVE`, which the lanes read as INCONCLUSIVE. Each run's load at its start and end is
  printed.
- **"Fails on a planted hub"** means at least one test of the file reports a failure (state FAIL) when the file runs in
  the planted copy.
- **AC2's "until then"**: the list must agree with the test as it runs on the checkout under test.
  - While any test of the file fails, each failing test is listed with #1890, and `classify` reads its failure as
    already failing on main, not new.
  - Once the file passes, the list names none of its tests. The design says the fix takes a failure off the list, and
    the lint lane fails an entry that passes on main's head or names a closed issue.

  The 14-day lapse and the issue's state are `known-failures-check.mjs`'s to check. That check calls GitHub, so this
  suite doesn't run it.
- **The owner's comment** leaves two ways open: an ask that had shown before the hub stopped, or removing the unit
  test. These tests take AC1 as written: the test must exist and pass. A removed file fails both tests (no run passes),
  so a removal needs the criteria changed by an approved proposal first. Neither test repeats #909's blind suite: they
  run the hub's own test file, which is what the issue fixes.
- **The issue's commit and the two bases differ** (6a6d6b4f, then `81a5a9b2f` and `b6c77e74f`). The failure reproduced
  at the first base, with the issue's own message (`BASE-FAILURE-81a5a9b2f.txt`). At the reissue's base the background
  test passes (`BASE-FAILURE.txt`).

## The tests

All in `runs.test.ts`, with helpers in `helpers.ts`. Each test's name starts with its criterion's ID.

| Criterion | Test | Wrong programs it fails on |
|---|---|---|
| AC1 `#1890.e77cd011` | **AC1 … passes in three runs in a row on a loaded machine, and fails on a planted hub that drops a job's failure.** First, three runs in a row of the file in the checkout, each started on a loaded machine and each passing. Then two runs in a copy of the checkout: one as built, which must pass, and one with the hub planted (`drops-job-failure`), where a test of the file must fail. | The reissue's base, whose test passes and whose hub lacks the plant (the planted run passes). The first base (run 1 fails). The twin `drops-job-failure` (run 1 fails) |
| AC2 `#1890.75952fb4` | **AC2 until … passes, scripts/known-failures.json lists it with #1890, so affected.mjs sets it apart.** One run of the file in the checkout. If a test of it fails, that test is listed with `(#1890, added <date>)` and `classify` reads it as known. If every test passes, no test of the file is listed. | The twin `drops-job-failure` (fails, unlisted). The twin `listed-after-fix` (passes, still listed). The first base (fails, unlisted). The reissue's base passes it |

On a fix at the first base, the suite took about a minute at a load of 70 on 18 cores: three runs of 6 to 10 s, the
copy's two runs of 9 s and 21 s (the planted run waits out the test's own 15 s), and AC2's run. On a fix at the
reissue's base it took 33 s at loads of 15 to 21: runs of 3.0 to 3.3 s, and the planted run's 16.3 s.

## The helpers

`helpers.ts` holds what the two tests share. Its code carries no comments, so this says what each name does:

- **`runFile(cwd)`** runs `FILE` by itself with vitest in `cwd`, with the proof lanes' reporter beside the default one.
  It gives the exit status, the results by test ID, what vitest printed, the seconds taken, and the load average at the
  start and end. The child has a process group of its own. A run ends by itself: the hub's start, the test's own 60 s at
  most, and its teardown. `RUN_MS`, 300 s, only stops a run that hangs, by its PID.
- **`reportResults`, `childEnv` and `classify`** are the lanes' own, from `scripts/lanes.mjs`, `proof-runs.mjs` and
  `affected.mjs`. Those scripts have no types, so the helpers import them at run time and type what they call.
- **`passes(run)`** is Readings' "passes". **`summary(run)`** is a run in a few lines: how it ended, its loads and each
  test's result. **`told(run)`** adds the last 25 lines vitest printed.
- **`loaded()` and `unload()`** are Readings' "a loaded machine". No event tells when the load average rises, so
  `loaded()` reads it once a second, for `LOAD_WAIT_MS`, 240 s, at most.
- **`copyOfCheckout(plant)`** is Surface choice 2's copy. It holds a copy of `vitest.config.ts`, so vitest's root is
  the copy's, and an empty folder for each tool cache under `node_modules`, such as vite's, so a run there writes none
  into the checkout's.

## How the suite runs

`lane.json` runs the folder alone, and its reason is `shared: the cores`. On a machine whose load is not above its
cores, AC1 starts two busy processes a core and keeps them through its three runs, which takes the cores from whatever
runs beside it. `binary` holds as well: each run is a child vitest of the background test, which starts a real hub, and
a hub takes deep-hook from this checkout's `target/`. Where both hold, the shared resource is the one named
(`docs/parallel-proof.md`, section 7).

The file lists nothing as timed or slow:

- **Not timed.** AC1 gates on the load, but the other way round from a timing test: it needs a loaded machine, and
  loads an idle one itself. A timed grant empties the machine first. That would add nothing to this verdict, and the
  test would fill the machine again. It reads INCONCLUSIVE only if the load stays at or below the cores for 240 s
  with the busy processes running.
- **Not slow.** Every run of the suite so far took between 29 and 57 s.

## On the base

Run once at `b6c77e74f` (`BASE-FAILURE.txt`). The load was 15.5 on 18 cores as it began, so AC1 started 36 busy
processes, and its three runs started at loads of 21.0, 21.0 and 24.6. One test fails and one passes:

- **AC1** fails at line 27, at its assertion. The base's background test passes: runs 1 to 3 in 4.1, 3.4 and 3.4 s, and
  the copy as built in 3.3 s. The planted run passes too, in 3.4 s. The base's hub knows no `drops-job-failure`, so it
  drops nothing.
- **AC2** passes. The background test passes, and `known-failures.json` lists none of its tests.

So the failure the issue reports doesn't show at this base. Its one test passed in all six runs above. One line of the
test file differs from the first base's; this job read neither that line nor the change that made it. What the base
lacks is the planted hub, which is what AC1 fails on.

At the first base, `81a5a9b2f`, both tests failed, at a load of 50 to 67 (`BASE-FAILURE-81a5a9b2f.txt`, which names the
lines as they then were). AC1 failed on run 1 of 3, at today's line 15: the base's test failed with `timed out after
15000 ms waiting for the asks job to read failing while its default cannot be appended`, the failure the issue quotes.
AC2 failed at today's line 42: the same test failed, and `known-failures.json` didn't list it.

In the `before` lane, the merge base holds the change's test files, the background test among them if the change edits
it. A merge base at or after `b6c77e74f` reads as this run does. AC1 fails at line 27, at its assertion, since that
base's hub has no `drops-job-failure`. AC2 passes there, so the lane proves it on its twins (`twins.json`,
`twins/README.md`).

## What the drafting job ran, and what it did not

All runs were on this Mac (18 cores) with Node 24.

### At the first base, 2026-11-12

- **The base's background test alone**, once: it failed as the issue says, in 17 s.
- **A throwaway fix of its own, in that worktree.** The ask had shown before the hub stopped (an `ask.batched` before
  the start), its deadline lay ahead, and `test.clock` stepped past it once writes were refused. With it went the plant
  in `plant.ts` and `core.ts`'s `run()`, and a hub rebuild. Afterwards everything was reverted with git and the base's
  hub build restored from a saved copy. On it:
  - The suite: 2 of 2 passed, in 57 s.
  - AC1 alone, with `--silent=false`: runs 1 to 3 passed in 9.8, 6.5 and 6.2 s at loads from 68.4 to 75.1. The copy as
    built passed in 8.6 s. The planted copy failed in 20.7 s.
  - The first twins, then whole files, laid over `plant.ts` and `known-failures.json`: each failed its tests as
    `twins/README.md` says.
  - `classify`, called directly on the twin's list and the base's: the listed failure reads as known, and the unlisted
    one as new.
- **The suite once at that base**, for the record now named `BASE-FAILURE-81a5a9b2f.txt`.

### For the reissue, 2026-11-29 at `b6c77e74f`

- **The code is the same.** `tokens()` of `scripts/comment-source.mjs` over each file as first written and as it is
  now, compared element by element, with the sha256 of the tokens' JSON the same both times:
  - `helpers.ts`: 1,574 tokens, `cc1ab0d2f20bc08f7f173e609cd175f4d9fe0138f3dda742913229ad2ed64180`.
  - `runs.test.ts`: 589 tokens, `9b86e111fc001956cd3e89efe13acf86007764af507e4adf58a63381b65d5497`.

  The only comments left are the two `// deadline:` lines.
- **The lints.** `comment-ratchet.mjs`, `wait-ratchet.mjs` and `twins-lint.mjs` print no line that names this folder.
  Each exits 1 on main's own findings (14, 4 and 740 lines of output). `alone-lint.mjs` prints `PASS alone: 957
  entries each name their reason`.
- **Types.** `tsc -p tests/acceptance/1890/tsconfig.json --noEmit` exits 0.
- **Each twin's lines against the base's file**, by a script of this job's that places lines as the line form says:
  every `find` matches at one place. With `drops-job-failure` laid over the base's `plant.ts`, `tsc -p
  packages/hub/tsconfig.json --noEmit` exits 0 with no output, as on the base alone. With `listed-after-fix` laid, the
  list is still JSON.
- **The suite once at the base**, for `BASE-FAILURE.txt` (On the base).
- **A throwaway fix of its own, in this worktree.** The base's test file passes, so the fix was the plant alone:
  `'drops-job-failure'` in `Plant` and `PLANTS`, and one line in `core.ts`'s `run()` that keeps no failure on that
  plant. The hub and the CLI were rebuilt. On it:
  - The suite: 2 of 2 passed, in 33 s. Runs 1 to 3 passed in 3.2, 3.0 and 3.1 s at loads of 19.0 to 19.7. The copy as
    built passed in 3.3 s. The planted copy failed in 16.3 s, on the timeout the issue quotes.
  - The twin `drops-job-failure`, laid by its lines over the fix's `plant.ts`, where each `find` matched once, and the
    hub and the CLI rebuilt. The build type-checked, and both tests failed at their assertions: AC1 at line 15 on run
    1, AC2 at line 42 ("lists it").
  - The twin `listed-after-fix`, laid by its lines over the base's list: AC2, run alone, failed at line 47 ("lists
    none of its tests"), naming the entry.
  - Afterwards every file outside this folder was reverted with git, and the hub and the CLI rebuilt.
- **The path where the suite adds its own load**, which the first runs never reached. The load was at or below the 18
  cores as the base's run and the twin's run began. Each started 36 busy processes, the load read above the cores
  within seconds, and `unload()` stopped all 36 by their PIDs. None was left running. Other sessions worked on the
  machine too, so these runs don't show how long the 36 processes alone take to lift the load.
- **`scripts/repo-rules.mjs`**: its `secrets` line passes.

Did not run:

- `scripts/proof.mjs` or any of its lanes, `scripts/affected.mjs` as a command, `known-failures-check.mjs`, the
  preflight, any other suite, or the lint lane's other scripts.
- The lane's own `twinOverlay` on these twins. The lines were placed by this job's script, written to the line form's
  rules.
- The INCONCLUSIVE path, where the load never rises above the cores.
- The suite on a heavily loaded machine at this base. The loads here were 12 to 80; at the first base they were 50 to
  92.
- Once at the first base, `target/` was removed from under the worktree, probably by this machine's cleanup of idle
  `target` folders. A hub run then fails with "no deep-hook is built". deep-hook was built again before those runs.

## Running them

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook        # the hub the test starts refuses to run without it
npx vitest run tests/acceptance/1890 --testTimeout=600000
```

On a machine other sessions share, each goes through the throttle: `node scripts/throttle.mjs build --wait 60 --
<build>`, then `node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run
tests/acceptance/1890 --testTimeout=600000`.

Add `--silent=false` to see each run's line, with its load, when the tests pass. vitest prints a passing test's output
only then. Failing tests print it anyway. The suite starts real hubs through the test file, and through the copy it
makes under the system's temporary folder. Each child vitest runs in its own process group, which is stopped by its PID
if a run overruns 300 s. The busy processes, when any are started, are stopped by their PIDs. Nothing is killed by name
or port.
