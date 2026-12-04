# Acceptance tests for #4283: a node file with nothing left to run is ended after a grace

A blind job wrote these tests before any work on #4283 existed, from these inputs only:

- issue #4283: its probe, its Scope, its seven acceptance criteria and what is not in this task;
- the issues it cites, for the words it cites: #3567 (the hour), #2627 (the idle stop), #2804 (the sampler's timer) and
  #4279 (the look, not in this task);
- the design sections it links, `docs/parallel-proof.md` sections 6 and 7a, and `AGENTS.md`, `CONTRIBUTING.md` and
  `docs/technical-design.md`, "Dogfooding";
- the base commit `ede0111ba`, which has no grace. There I read `scripts/affected.mjs` (`run`, the idle watch,
  `IDLE_MIN`, the bound, `--results`), `scripts/proof-reporter.mjs`, `reportResults` in `scripts/lanes.mjs`,
  `scripts/throttle.mjs`, `scripts/lease`, `scripts/wait-ratchet.mjs` and `scripts/comment-ratchet.mjs`, and the
  suites `2627` and `3567` for conventions.

No test imports the code under test, and the helpers are written here, never imported from another suite. Per
AGENTS.md the implementing agent doesn't edit these files; a dispute goes to a blind redraft by this job.

## Run

```sh
node --test 'tests/acceptance/4283/*.test.mjs'
```

They must run under `node --test`: section 6 lets a request use `DEEP_THROTTLE_TABLE` only inside a test run. All are
offline, on real processes: this checkout's real `scripts/affected.mjs`, `scripts/throttle.mjs`, `scripts/lease`
and `scripts/proof-reporter.mjs`, and real `node --test` jobs, in a scratch git repository. Stubbed, at boundaries
#4283 doesn't own: `cargo` and `npm` (first on `PATH`; `cargo metadata` reports no crate) and the lint lane's own
scripts (each an empty file).

Side by side, as `node --test` runs them, the suite took 3.3 minutes on the base on the Mac (18 cores, a 1-minute
load of 6 to 15). On the base the three tests of a lingering file run until the idle stop's 1 minute and its 10 s,
95 to 117 s each; the four others take 12 to 36 s, as their hooks do.

**No test reads or writes the machine's table at `~/.deepbuild/throttle/`.** Every process a test starts gets a
temporary `HOME`, a `DEEP_THROTTLE_TABLE` folder and a `TMPDIR` in the test's sandbox, with `DEEP_THROTTLE`,
`DEEP_PERF_LOCK`, `NODE_TEST_CONTEXT`, `DEEP_TEST_GRANT_WAIT`, `DEEP_JOB_IDLE_MIN`, `DEEP_JOB_LINGER_MIN`,
`DEEP_AFFECTED_MIN`, `DEEP_SHARDS`, `DEEP_THROTTLE_READINGS`, `NODE_OPTIONS`, the jobserver variables and others unset
unless the test sets one. Each run starts in a process group of its own and has its own wall-clock limit, 150 s: a run
still going then is SIGKILLed by its group and the test fails with the output so far. After each test, every group it
started and every process a fixture noted (by PID, while its start time still matches) is SIGKILLed, and the sandbox is
removed. Nothing is stopped by name or port.

No `lane.json`: the suite needn't run alone. Each run has its own table, and the one test that needs a neighbour
starts its own.

## The setup (`helpers.mjs`)

- **A scratch tree** (`tree`): a copy of this checkout's `scripts/` with each script of the lint lane emptied, an empty
  known-failures baseline, a vitest config, links to `node_modules`, and the test's files, committed in a fresh
  repository whose `origin/main` is that commit.
- **One node job of two files, one at a time.** A node job runs its files in order (`--test-concurrency=1` in the alone
  block). So the fixtures of a job sit in a folder of the scratch tree with its own `lane.json`
  (`tests/acceptance/900004283/`, `alone`), and one folder makes one job of its files, in name order: `a-…` first,
  `b-later.test.mjs` second. The run makes no shard for one folder.
- **The fixtures**, all `node --test` files. Each notes its PID and start (`ps -o lstart=`) in the sandbox when it loads.
  - `a-timer`: two tests that pass, the second leaving a timer that re-arms every 25 ms.
  - `a-child`: two tests that pass, the second leaving a child that ignores SIGTERM and is never unref'd; it notes the
    child's PID and start.
  - `b-later`: one test that passes.
  - `suite-hook`: a test that passes, then a suite whose `before` hook waits 20 s with nothing written, then a test.
  - `top-hook`: a top-level `before` hook that waits 20 s before the file's one test.
  - `after-hook`: one test, then an `after` hook that takes 5 s.
- **The grace** is `DEEP_JOB_LINGER_MIN`, in minutes, as the Scope names it: 0.1 (6 s), and 1/6 (10 s) for the
  `after` hook. Every run of a lingering file or a hook also sets `DEEP_JOB_IDLE_MIN=1`, the idle stop of #2627, so
  that on the base the job is stopped for standing still within the run's limit (the criterion's "On the merge base,
  with `DEEP_JOB_IDLE_MIN` set low"). The hooks (20 s, 5 s) are under that minute, and over the grace where the
  criterion says so.
- **The signals** (criterion 6): every node process of that test's two runs is started with
  `NODE_OPTIONS=--require=<sandbox>/trap.cjs`, which notes each process's start (PID, parent, whether it is a
  `node --test` runner, its run) and each SIGTERM, SIGINT or SIGHUP it gets. A process with no handler of its own
  still ends on the signal as it would without the trap.

## The surfaces assumed where the issue is silent

1. **"Reads FAIL, naming that its tests ended and its process didn't"**: a line of stdout starting `FAIL` or
   `NEW FAIL` holds the file's repo path and, beside it, the word `process` and one of `ended`, `end`, `exit`,
   `exited`, `grace`, `linger…`, `alive` or `running` (`ENDED_NOT_EXITED`). No line starting with another state names
   it. Its `--results` row reads `FAIL`.
2. **"Its two tests read PASS"**: no line starting with a state names `<file> › <test>` for either test (the base
   prints no per-test pass line), and the summary counts 3 passed: the lingering file's two and the later file's one,
   the only tests of the run.
3. **"The second file's test reads PASS"**: the later file noted that it ran, no state line names it, and its
   `--results` row reads `PASS`.
4. **"The run reaches its last line"**: the run ended by itself, within its limit, and printed its ` affected: `
   summary. A run with a FAIL reads `FAIL affected: ` and exits 1, as on the base.
5. **"Isn't ended, and passes"** (criteria 3 and 4): no `FAIL` line names the file, no state line names it, its
   `--results` row reads `PASS`, the summary reads `PASS affected: ` and the exit is 0.
6. **"The PID its fixture wrote names no process"**: within 5 s of the run's exit the child's PID, with its start
   time, isn't in the process table (a zombie runs nothing).
7. **"Get no signal"** (criterion 6): no SIGTERM, SIGINT or SIGHUP is noted by the job's runner (the `node --test`
   process whose arguments name the lingering file), by any process of the second run, or by any process but the
   lingering file's own, which must get one. The second run, a `node --test` file beside it in a run of its own, waits
   until the first job's later file has started (up to 100 s), so it runs while the lingering file is ended, and it
   must then pass by itself.
8. **"Reads as on the merge base"** (criterion 7): for two passing files, one with a suite, `--results` holds exactly
   what the base writes (no times are in it, so nothing is normalised), the summary's counts read as the base's, with
   4 passed, and the exit is 0. A row for a test or suite queued or completed that a reader took for a result would
   change that count.

## Criteria to tests

The ID is `#4283.<first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed>`, as
`scripts/proof-change.mjs` works it out. A planted wrong program isn't shipped; each is named so the implementer can
plant it as a twin, with the message the test prints on it. The bold one is the criterion's own.

| Criterion | Test (file) | What it holds | Wrong program, and the test's message on it |
|---|---|---|---|
| 1 `#4283.381a8e93` | `linger.test.mjs`, first | A job of `a-timer` and `b-later`, grace 6 s: surfaces 1 to 4 | **the base**, `waits-for-the-process`: the job is stopped for standing still at 1 min and the later file reads INCONCLUSIVE. "no FAIL line names tests/acceptance/900004283/a-timer.test.mjs, whose tests ended while its process didn't". `reads-inconclusive`: the file is ended but read INCONCLUSIVE: the same message |
| 2 `#4283.d61fe5e9` | `linger.test.mjs`, second | The same with `a-child`; and its child's PID names no process once the run ended (surface 6), checked before the lines | `ends-the-file-alone`: SIGTERM and the kill go to the file's process only, not its tree. "the child tests/acceptance/900004283/a-child.test.mjs left, pid <n>, still runs after its file was ended and the run ended" |
| 3 `#4283.2bed889c` | `hooks.test.mjs`, first | `suite-hook`, grace 6 s: surface 5 | **`reads-only-results`**: the runner reads only result rows, so after the first test's pass nothing is open. "tests/acceptance/900004283/suite-hook.test.mjs was ended while the before hook of its suite "the suite whose hook is slow" ran, after an earlier test had passed: a FAIL line names it" |
| 4 `#4283.a0f296e6` | `hooks.test.mjs`, second | `top-hook`, grace 6 s: surface 5 | `counts-only-started-tests`: a file counts as having nothing left once every test it has taken up has completed, so a file whose first test waits on a hook has none open. "tests/acceptance/900004283/top-hook.test.mjs was ended while its top-level before hook ran before its first test: a FAIL line names it" |
| 4 `#4283.a0f296e6` | `hooks.test.mjs`, third | `after-hook`, grace 10 s (`DEEP_JOB_LINGER_MIN` = 1/6): surface 5 | `no-grace`: the file is ended as soon as its last test completes. "tests/acceptance/900004283/after-hook.test.mjs was ended while its after hook ran: a FAIL line names it" |
| 5 `#4283.7616b553` | `linger.test.mjs`, both | The first criterion's file must read FAIL, and under the second criterion's file its child must be gone | **`forces-exit`**: the runner is given `--test-force-exit`. First test: "no FAIL line names tests/acceptance/900004283/a-timer.test.mjs, whose tests ended while its process didn't"; second: "the child tests/acceptance/900004283/a-child.test.mjs left, pid <n>, still runs after its file was ended and the run ended" |
| 6 `#4283.e3d7f4de` | `signals.test.mjs` | A job of `a-timer` and `b-later` beside a second `affected.mjs` run: surface 7 | **`signals-the-job`**: the job is sent SIGTERM, as the idle stop does, which reaches its runner. "the job's runner, the node --test parent (pid <n>), got a signal". The base fails the same way: its idle stop signals the job's throttle and runner |
| 7 `#4283.a79f38e6` | `clean.test.mjs` | Two passing files, one with a suite: surface 8 | `reads-queue-rows`: a reader takes a queued or completed row for a pass. "the clean run's summary doesn't read as on the merge base" |

Criterion 7's other half, "#2627's and #3567's suites pass unchanged", is the implementer's to run, as they are:
`node --test 'tests/acceptance/2627/*.test.mjs' 'tests/acceptance/3567/*.test.mjs'`. No test here repeats them.

Criteria 3, 4 and 7 hold on the base by nature: it ends no file for lingering, so nothing is ended early, and its
results are the base's. Only their planted runners fail them. Criteria 1, 2, 5 and 6 fail on the base.

## On the base

`BASE-FAILURE.txt` holds `node --test 'tests/acceptance/4283/*.test.mjs'` at `ede0111ba`, on the Mac. Three tests
fail at an assertion and for the expected reason: with no grace, the job holding `a-timer` or `a-child` was stopped
for standing still at `DEEP_JOB_IDLE_MIN=1`, the later file read INCONCLUSIVE ("its job reported nothing for 1 min and
was stopped"), the run read INCONCLUSIVE and exited 2; so no FAIL line names the lingering file, and in criterion 6
the stop signalled the job's runner. The four tests of criteria 3, 4 and 7 pass.

I wrote no throwaway guess at the change, so the wrong programs above weren't planted and the messages quoted for
them are read from the tests, not seen. The base's messages were seen.

## What the tests can't see

- **The 10-minute default.** Only `DEEP_JOB_LINGER_MIN` at 0.1 and 1/6 is run.
- **The new report rows themselves.** The Scope's rows for a test queued and completed are read only through what the
  run does with them: a run that ends the right files and reads as on the base. No test reads the report.
- **SIGTERM, then a kill 10 s later.** Only the outcome is seen (the file is ended, its child is gone); `a-child`'s
  child ignores SIGTERM, so it is gone only if the kill came, but the 10 s isn't timed.
- **"By PID and start".** Not observed beyond the processes being gone and no other process being signalled.
- **The runner writes the file's own row and goes on.** Seen only as the FAIL line, the later file's run and its pass.
- **vitest jobs, the 360-minute rule and the hour**: not in this task, not tested.
- **Linux.** Drafted and run on macOS (arm64, 18 cores, node v24.22.2). `ps -o lstart=` and the `sh` stubs work on
  Linux too, but nothing ran there.
- **Fixed waits**, each marked `// deadline:`: the run's 150 s limit, the 1 s for a run's pipes, and the 100 ms looks
  of `until`. The neighbour fixture's 100 ms looks for the later file are inside a fixture's source string.

## Files

- `helpers.mjs`: the sandbox, the scratch tree, the fixtures, a run under its limit, the process table, the signal
  trap, and the checks the tests share.
- `linger.test.mjs`: criteria 1, 2 and 5.
- `hooks.test.mjs`: criteria 3 and 4.
- `signals.test.mjs`: criterion 6.
- `clean.test.mjs`: criterion 7.
- `BASE-FAILURE.txt`: the run on the base, paths redacted.

No fixture holds a secret or personal data.
