# Acceptance tests for #4279: a stopped job says where it stood

A blind job wrote these tests before any work on #4279 existed, from these inputs only: the issue (its Why, Scope and
eight criteria), the design sections `node scripts/design-section.mjs --issue 4279` lists, `AGENTS.md`, and the base
commit `bc8c0ef38`, where I read `scripts/affected.mjs` (`run`, `main`), `scripts/proof-reporter.mjs`,
`scripts/proof-vitest-reporter.mjs`, `reportResults` in `scripts/lanes.mjs`, `scripts/proof-change.mjs` (the criterion
ID), `scripts/lanes-lists.mjs` (`lane.json`'s keys) and `tests/acceptance/2627/` and `3567/` for conventions. Nothing
here imports the code under test or another suite: `affected.mjs` is reached by running it, the reporters by being a
run's reporters. The implementing agent doesn't edit these files; a dispute goes to a blind redraft by this job.

## Run

```sh
node --test 'tests/acceptance/4279/*.test.mjs'
```

They must run under `node --test`: a request reads `DEEP_THROTTLE_TABLE` only inside a test run. Each test runs this
checkout's real `scripts/affected.mjs` in a scratch git tree (a copy of `scripts/`, the lint lane's scripts stubbed, an
empty known-failures baseline, links to `node_modules`), with real `node --test` and real vitest jobs. `cargo` is a stub
first on `PATH` (`metadata` reports no crates). Every run gets a sandbox `HOME`, `DEEP_THROTTLE_TABLE` and `TMPDIR` (so
the run's logs folder lands in the sandbox), with `NODE_OPTIONS`, `DEEP_*` bounds and the jobserver variables unset
unless a test sets one. Each run starts in its own process group and has a wall-clock limit (240 s; 90 s for the bounded
run); past it the test SIGKILLs that group and fails with the output so far. After each test its groups and the
processes its fixtures noted (by PID, while their start still matches) are SIGKILLed and the sandbox is removed. Nothing
is stopped by name or port.

The idle bound is `DEEP_JOB_IDLE_MIN=1` (the base watches every `min(10 s, IDLE_MIN × 10 s)`), so a stop for standing
still comes 60 to 70 s after the job's last write. On the base, with the files side by side, the suite took 157 s at
a 1-minute load of 25 to 177 on 18 cores. Each stop test takes 90 to 140 s, and `suites.test.mjs` takes about 2 min.

## Criteria to tests

The ID is `#4279.<first 8 hex of the SHA-256 of the criterion's "- [ ]" text, trimmed, white space collapsed>`, as
`scripts/proof-change.mjs` works it out.

| Criterion | ID | File | What the test requires |
|---|---|---|---|
| 1 timer re-arming every 25 ms | `#4279.8104cca4` | `timer.test.mjs` | the job is stopped for standing still; a line of the stop's message names the file's PID with a CPU reading under 100 ms; a live, referenced timer due within 25 ms, in a diagnostic report of that PID kept in the logs folder or on a line naming the PID |
| 2 child never unref'd | `#4279.7b8667ac` | `child.test.mjs` | the job is stopped; a line of the stop's message names the child by the PID the fixture wrote |
| 3 vitest promise spin | `#4279.508d908e` | `spin.test.mjs` | the stop's message holds `the promise spin › it spins in promise work`; a line names the worker's PID with over 500 ms of CPU; no report of that PID is kept; on a Mac the line or a kept file holds a promise-work frame (`RunMicrotasks`, `PromiseFulfillReactionJob`, `AsyncFunctionAwait`, … or the words "promise work"); elsewhere a line names the missing sampler |
| 4 node test that never ends; begin rows | `#4279.891c0273` | `rows.test.mjs` | (a) the stop's message holds `the hang › it never ends`, and the job's report (`node.jsonl`) holds a row naming it; (b) a clean run of a node file and a vitest file of two tests each reads `PASS`, its `--results` file is exactly the base's `{ state: PASS, files: [both PASS], other: [] }`, and in each report every result row has an earlier non-result row of the same test |
| 5 no planted variable, home reads `~` | `#4279.169224e9` | `env.test.mjs` | the tree sits under the run's `HOME`; a variable set to a random value is in no line naming the job's processes and in no file kept in the logs folder; no home path reads as itself there, and the tree's path reads `~/tree/` somewhere the look kept |
| 6 a second job's node process | `#4279.92b2080b` | `beside.test.mjs` | a `node --test` process started beside the job, outside its tree, with the `NODE_OPTIONS` the job's file saw (the report flags), writes no report (no JSON report with its PID in the logs folder or its own folder) and still runs after the stop |
| 7 times | `#4279.1e9c8794` | `timing.test.mjs` | (a) from the timer file's last note to the run's exit at most 60 s bound + 10 s watch + 15 s the base's stop takes + 15 s for the looks = 100 s, the reading logged with the load; (b) with `DEEP_AFFECTED_MIN=0.5` and the idle bound at 360, a node test that never ends is read (a line names its PID) and the run exits within 20 s of its 30 s bound, logged with the load |
| 8 a look after SIGTERM finds nothing; #2627's and #3567's suites | `#4279.caf2a27b` | `order.test.mjs`, `suites.test.mjs` | the timer file's process, which ends on SIGTERM, is named on a line of the stop's message with a CPU reading, else the test fails saying "an empty look"; `node --test` of every `*.test.mjs` in `tests/acceptance/2627/` and `3567/` exits 0 with `fail 0` |

## The surface (my choice where the issue leaves it open)

- **The record** is `affected.mjs`'s stdout after the INCONCLUSIVE `<label> job` line, plus every file in the run's logs
  folder (`logs in <dir>`, the summary's end) other than the base's own (`node.log`, `node.jsonl`, `vitest.*`, `lint-*`,
  `build-*`, `cargo-*`, `binaries/`). No test depends on a kept file's name.
- **A process is named** when a line of stdout holds its PID as a whole number. Its **CPU** is a number with `ms` or `s`
  next to the word `cpu` (either order, within one clause), read from the lines naming its PID.
- **A timer due within 25 ms**: a kept node diagnostic report (any JSON holding `header.processId` equal to the PID and a
  `libuv` list) with an active timer whose `firesInMsFromNow` ≤ 25, or a clause of a line naming the PID that says
  `timer` and a number of `ms` ≤ 25 and isn't the CPU reading.
- **A test's full name** is the base's `<suite> › <test>` form; the stop's message holding it is enough, with or
  without the file in front.
- **A row for beginning** is any row in the job's report that isn't `pass`/`fail`/`skip`/`end`/`unhandled`/`no-grant`
  and has the test's name and file (and nesting, for node). The issue says readers skip them, so the base's
  `--results` must read the same.
- **The missing sampler** (off a Mac): a line naming the worker says `no`/`missing`/`not found`/`not installed` and one
  of `sample`, `perf`, `eu-stack`, `gdb`, `pstack`, `gstack`, `py-spy`.
- **Criterion 7's bound for standing still** is measured from the file's last note (its last write) to the run's exit,
  and allows the base's own 15 s stop (10 s to SIGKILL, 5 s for the throttle) plus the criterion's 15 s.

## The planted runner (criterion 8)

On the base there's no look, so `order.test.mjs` fails there at its first look-reading assertion with the words "an
empty look". The criterion's own wrong program is a runner that looks after its SIGTERM. I can't see the change, so I
can't write its lines; the twin listed in `twins.json`, `idle-bound-ignored`, only makes the idle bound unreadable (the
base's `IDLE_MIN` line), so a runner never stops, and fails the test at its first assertion. **The implementer must add a
twin to `twins.json` under `#4279.caf2a27b` that moves the look after `child.kill('SIGTERM')` in the stop for standing
still** (a `lines.json` against `scripts/affected.mjs` as the change holds it), and show `order.test.mjs` failing on it
with "an empty look". If the base's `IDLE_MIN` line changes, `idle-bound-ignored` goes stale and needs the same redraft.

`suites.test.mjs` is a regression guard and proves nothing about a wrong program by itself. On this Mac it fails on
the base too (`BASE-FAILURE.txt`): run alone, every test of both suites passes except #3567's `grant.test.mjs` test of
"a run still waiting for the build grant of its binaries", which reads `BLOCKED test binaries: cargo reported no
successful build` there. That failure is main's. Side by side with this suite's own runs, at a load of up to 177,
#3567's `bound.test.mjs` also ran past its 45 s, so run it alone, as `lane.json` says.

## What the tests can't see

- The two looks' 2 s spacing, the 2 s wait for a report and the one-second sample are not timed; only their outcomes
  (CPU between looks, report or sample) and criterion 7's totals are.
- That the look signals only by PID **and start** is not tested apart from the neighbour outside the tree.
- A node process started outside the run's environment ending on the signal is not tested.
- A suite that signals its own processes reading as on the base is covered only by #2627's and #3567's suites.
- The criteria's "On the merge base the record says ... and no more" and "on the merge base its report holds no row
  of it" are what `BASE-FAILURE.txt` shows; no test asserts the base's wording.
- Linux: drafted and run on the Mac only; the no-sampler branch of criterion 3 was never run.

## Files

- `helpers.mjs`: the sandbox, the scratch tree, the fixtures, the limited run, the process table and the readers of
  the record.
- `timer.test.mjs`, `child.test.mjs`, `spin.test.mjs`, `rows.test.mjs`, `env.test.mjs`, `beside.test.mjs`,
  `timing.test.mjs`, `order.test.mjs`, `suites.test.mjs`: the criteria, as the table says.
- `lane.json`: the folder runs alone (timing), `timing.test.mjs` is timed and `suites.test.mjs` slow.
- `twins.json`, `twins/idle-bound-ignored/lines.json`: the twin above.
- `BASE-FAILURE.txt`: the run on the base, paths redacted.
