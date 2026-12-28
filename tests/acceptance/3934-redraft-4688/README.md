# Acceptance tests for #3934 (blind redraft for #4688), as #4609 leaves the rule

Written blind at the base `2c6e26588` from issue #3934's body and issue #4609's body. For the job's rules I read
`AGENTS.md`. For the surfaces I read `scripts/throttle.mjs` (`grantable`, `idleOver`, `ticks`, `acquire`, the CLI,
`DEEP_THROTTLE_TABLE`, `DEEP_THROTTLE_ASIDE_MIN`, the log's `aside`, `drain`, `granted` and `released` entries),
`tests/acceptance/4609/` (README, `helpers.mjs`, `timed.test.mjs`, `plants/`) and `tests/acceptance/1832/README.md`
(the line form of a twin). I read no other test of #3934 and no git history.

## Run

```sh
node --test 'tests/acceptance/3934-redraft-4688/*.test.mjs'
```

Node 24, macOS or Linux. Two tests of about 10 s and 20 s. A directory argument to `node --test` doesn't work on
Node 24, so give the glob. Each test runs the real `scripts/throttle.mjs` as child processes, each in its own process
group, on a table in a temporary folder of the test's own (`DEEP_THROTTLE_TABLE`, with `HOME` and `TMPDIR` there),
with `DEEP_THROTTLE_ASIDE_MIN=0.05` (3 s). The folder is removed and the groups are killed by PID at each test's end.

## Pinned at the boundary

`plants/machine.mjs` is loaded with `NODE_OPTIONS=--import` in every child. It replaces `node:os` there: `os.cpus()`
answers 8 cores whose per-core counters tick with the clock, each core's idle share taken from the file
`PLANT_3934_MACHINE` names at each read (`{"cores", "idle", "load"}`, `idle` in cores); `os.loadavg()` answers that
file's `load`; `availableParallelism()` its cores. The counters are summed as whole numbers, so 4 of 8 idle reads
exactly 4000 thousandths over a window. A test changes the file while the throttle runs, to move the machine from
"the outside's work" to "half idle". No shipped program reads these variables.

## Tests

| Test (`timed-aside.test.mjs`) | Criterion | What it asserts |
|---|---|---|
| `#3934.5b34efd5 a drained top-level timed request with under half the cores idle stands aside after its bound, and build and test grants flow again, whatever the load` | `#3934.5b34efd5` | 1 of 8 cores idle and a load of 0.5: the timed request doesn't start, logs `aside` with its pid, and only after that `aside` entry is a build granted and run; a test request is then granted and ends 0; the timed request still waits |
| `#3934.5b34efd5 once half the cores are idle the timed request drains again and runs alone: nothing is granted beside it` | `#3934.5b34efd5` | From the state above, the machine goes to 4 of 8 idle and a load of 16: the timed request logs `drain`; a new build is held off, and the timed request doesn't start while the first build holds; once that build ends, the timed command starts; the new build doesn't start beside the held timed grant, and is granted only after the timed grant is released |

## Twins (`twins.json`)

| Twin | Edit in `scripts/throttle.mjs` | Where the tests fail on it (expected) |
|---|---|---|
| `waits-on-load` | the top-level timed request's test `idle !== null && 2 * idle >= 1000 * cores` becomes `load < cores` | both tests: with the load 0.5 under the 8 cores and 1 core idle the timed request starts at once, "started its command with 1 of 8 cores idle ... because the load read 0.5" |
| `drains-while-aside` | `const drains = timed[0]?.aside ? [] : timed;` becomes `const drains = timed;` (the freeze #3934 reports) | both tests: the build behind the aside timed request never starts, "never started" within 20 s |
| `runs-beside-timed` | the exclusive check of a held timed grant applies only to timed requests | second test: "started beside ... held timed grant" |

## Not run here

The coordinator stopped every test run on this machine while this suite was written (a timed, machine-alone run was in
progress). The tests were not run on BASE nor on any twin by this job; only `node --check` parsed both files, and each
twin's `find` line was checked to match `scripts/throttle.mjs` exactly once. The parent runs them.

## What this suite does not prove

- Real kernel counters or a real loaded machine: the cores' counters and the load are pinned. #4609's own suite spins threads.
- The five-minute production bound: the test bound `DEEP_THROTTLE_ASIDE_MIN` stands in for it.
- Nested timed requests, budget windows, the `blocked` mark of a drain that timed out, and the job pool's turn counts.
