# Blind redraft of #352's criterion `#352.d7ef24cb` (for #4688), as #4609 leaves it

Written blind at the base `2c6e26588` for one criterion of issue #352:

> A timing check that fails while load exceeds the core count is rerun alone once; the rerun decides, and the run under
> load stays attached to the verdict with its load reading

as #4609 changed the rule it rests on: the hub sets a timing check's failed run aside when the cores the machine left
idle over that run were under one core's worth (`idle` under 1000, thousandths of a core), whatever the one-minute load
reads; it runs the check alone once more and that run decides; with one core or more idle the failure counts, beside any
load; the verdict keeps the set-aside run with its `idle` and its load.

## What I read

- Issue #352's body and issue #4609's body, as saved for this job.
- `AGENTS.md`, and the design as the brief names it.
- `tests/acceptance/4609/README.md` (the surfaces #4609 added) and `tests/acceptance/1832/README.md` (the twin line form);
  `tests/acceptance/1018/helpers.ts` for house style only (its harness imports a suite this base doesn't hold, so it is
  not used).
- At the base, for surfaces only: `packages/hub/src/hub-shared.ts` (`machineLoad`, `machineIdle`: `DEEP_HUB_TEST_LOAD`,
  `DEEP_HUB_TEST_IDLE`, `DEEP_HUB_TEST_CORES`), `packages/hub/src/gate-runner.ts` (`alone`, `runsOf`, the verdict's
  reasons), `packages/gate/src/exec.ts` (`setAsideUnderLoad`, `idleReading`), `packages/hub/src/ask-tasks.ts` (a handed
  requirement's `timing`), `packages/contracts/schemas/run.under_load@2.json` and `verdict.made@2.json`,
  `packages/hub/test/gate-runner.test.ts`, `packages/hub/test/hub.ts`, `packages/hub/test/one-core.test.ts`, and
  `packages/conformance/src/gate-play.ts` with `packages/conformance/runtime/gate/agent.mjs`.

## Surfaces under test

- **The real hub**: `node packages/cli/dist/main.js hub run`, on a temporary home, with the hub's test seams for the
  world (`DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_DRAFTS`, `DEEP_HUB_TEST_WORK`, `DEEP_HUB_TEST_GITHUB`) and for what the
  machine gives: `DEEP_HUB_TEST_CORES=4`, and `DEEP_HUB_TEST_IDLE` / `DEEP_HUB_TEST_LOAD` naming files the test writes,
  which the hub reads afresh at each reading. These files are the boundary: the kernel's per-core counters and the load.
- **A Claude Code session** driven as `packages/conformance/src/gate-play.ts` drives one (its `Session` and world setup
  are ported into `helpers.mjs`, same repo and license): each hook through `target/debug/deep-hook`, a child of the
  repo's Claude Code stand-in `packages/conformance/runtime/gate/agent.mjs`, with a transcript where Claude Code keeps
  one. The session types the ask, reads while the handed definition locks, writes `src/cart.js`, and stops.
- **The handed definition**: one requirement `R1` with `check: .deepbuild/checks/timed.sh`, `on_base: passes` and
  `timing: true`. The check runs `node --test tests/unit.test.js`, which passes once `Date.now()` reaches the
  `readyAt` the agent writes into `src/cart.js`. So a run before that time fails and a run after it passes: the test
  sets that time, never the program's verdict.
- **The record**, read over the hub's socket as the CLI reads it (`events.read`): `claim.made`, `run.started` /
  `run.finished` of the check for the claim, `run.under_load` (its `run`, `idle`, `load`, `cores`), and the newest
  `verdict.made` about the claim (`requirements[R1].outcome`, `requirements[R1].runs.counted`, `reasons`).

## Run

Build first (from the checkout's root, Node 24):

```sh
npm ci                                   # if node_modules is missing
npm run build --workspaces --if-present
cargo build -p deep-hook -p deep-js-list -p deep-evidence
```

Then:

```sh
node --test --test-reporter=spec tests/acceptance/352-redraft-4688/rerun-alone.test.mjs
```

Each test fails at its first assertion naming what is missing when `packages/cli/dist/main.js` or
`target/debug/{deep-hook,deep-js-list,deep-evidence}` isn't built. The first test takes at least 60 s (it waits for the
cart's time); either may take minutes while the definition locks. `lane.json` runs the folder alone and marks the file
timed and slow. Every folder is under the OS temp folder (`dh352r-*`) and removed at the test's end; the hub and the
agent stand-in are stopped by their own PIDs.

**Not run by this job.** By the coordinator's ruling no test, tsc or build ran on this machine for this draft; only
`node --check` of both files and a read of the twin's `find` line against the base file (it matches once). The parent
runs the suite and the twin. There is no TypeScript here, so no `tsconfig.json`.

## Test → criterion

| Test (in `rerun-alone.test.mjs`) | Criterion | Expected values |
|---|---|---|
| `#352.d7ef24cb a timing check's run that fails with 0.4 cores idle at a load of 0.5 on 4 cores is set aside, rerun alone once, and the rerun decides; ...` | `#352.d7ef24cb` | `idle` 400, load 0.5, 4 cores. The first run fails (before the cart's time); exactly one `run.under_load` names it, with `idle` 400, `load` 0.5, `cores` 4. Once the cart's time is past the test writes `idle` 2000; then exactly one more run of the check starts, after the set-aside, and passes; no third run. The verdict after it counts only the rerun for R1 (`runs.counted` is `[rerun]`), R1 reads `PASS`, and a reason naming the set-aside run holds `0.4` (its cores idle) and `0.5` (its load). |
| `#352.d7ef24cb a timing check's run that fails with 1.5 cores idle at a load of 200 on 4 cores counts as failed: nothing set aside, no rerun alone` | `#352.d7ef24cb` | `idle` 1500, load 200, 4 cores; the cart's time an hour off. The run fails; no `run.under_load`; one run only; R1's `runs.counted` holds it and R1 reads `FAIL`. |

## Twin

`twins.json` names one line-form twin for the criterion, `twins/sets-aside-by-load/lines.json`. It edits one line of
`packages/hub/src/gate-runner.ts` (`alone`): the hub calls `setAsideUnderLoad` with `load > cores ? 0 : 1000` in place
of the run's `idle`, so it sets a failed timing run aside by the one-minute load against the cores, as before #4609.
The record still keeps the real `idle`; it compiles (every name stays used).

- The first test must fail on it: load 0.5 is under the 4 cores, so the run with 0.4 cores idle is counted as failed and
  nothing is set aside: `the run that failed with 0.4 cores idle at a load of 0.5 on 4 cores is set aside, once`
  (actual 0, expected 1).
- The second test fails on it too: load 200 is over the cores, so the run with 1.5 cores idle is set aside and recorded
  `run.under_load`: `with 1.5 cores idle the failed run <run> is not set aside, whatever the load of 200`.

## Readings where the criterion leaves a choice

1. "Under one core" is `idle` under 1000; 1500 and 2000 are not loaded. "Its load reading" is the `load` the hub read
   for the run, kept in `run.under_load` and named in the verdict's reasons.
2. "Rerun alone once" is read on the record: exactly two runs of the check for the claim, the second starting after
   the `run.under_load`. That the second run had the machine to itself is the hub's wait for a core's worth idle, which
   the test meets by writing `idle` 2000; it doesn't measure other processes.
3. "The rerun decides" is R1's `runs.counted` holding only the rerun, and R1's outcome being the rerun's (`PASS`).
4. "Stays attached to the verdict" is a `reasons` line of the verdict after the rerun naming the set-aside run's handle
   with `0.4` and `0.5`. The words around them are left open.

## What this suite does not prove

- The real kernel counters and the real one-minute load: both are pinned through the hub's test files. That the hub's
  `idle` is read from `os.cpus()` over the run is #4609's suite's.
- A set-aside run the load never lets rerun within the hub's 30-minute wait, and a hub restart between the set-aside and
  the rerun.
- The text the chat or `changes.read` shows of the verdict: only the record's `verdict.made` is read.
- Whether R1 reads `PASS` also needs anything outside this criterion (the claim's other gates). If the right program
  makes R1 another outcome for such a reason, the third assertion in reading 3 fails and goes to a blind redraft.
- Linux, and any run at all: see Run.
