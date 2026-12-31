# #29 (timing-hub): a timing check under load, through the hub's gate runner

Blind acceptance tests for one criterion of issue #29, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** the issue's text (body); `AGENTS.md`; `docs/technical-design.md`, How runs become one of five verdicts (the
  run endings, the timing rule "rerun alone once; the loaded run keeps its idle cores and load, uncounted", and
  "after a run fails … up to two more runs start"); `tests/acceptance/1832/README.md` (twin format) and
  `tests/acceptance/28-ids-runs/` README, `twins.json`, `tsconfig.json` and one twin (folder shape). As harness only:
  `tests/acceptance/29/h-a.ts`, `h-c.ts`, `h-d.ts`, `helpers.ts` and the name of `fixtures/agent.mjs`. Product code at
  the base: `packages/hub/src/gate-runner.ts` (`runOwn`, `alone`, `begun`, `runsOf`, the verdict's reasons),
  `gate-options.ts`, `core.ts` (`wireGateServices`), `hub-shared.ts` (`machineLoad`, `machineIdle`), `ask-tasks.ts`
  (how a handed requirement's `timing` reaches the claim's checks), `stop-judging.ts` (`runClaim`, `writeVerdict`,
  `runApproved`), `runs.ts` (`run.started`, `run.finished`, `output`), `spec-checks.ts`,
  `packages/gate/src/exec.ts` (`setAsideUnderLoad`), `packages/gate/src/mask.ts`, `packages/checks-command/src/index.ts`
  and `shell.ts` (what a drafted check's script may hold), `packages/supervisor/src/seatbelt.ts`,
  `packages/verdicts/src/record.ts` and `types.ts`. No test of another folder, PR, branch, git log message or issue
  comment was read; nothing under `tests/acceptance/29/` but the harness files named.
- **Not run here** (the brief's machine rules): no test ran on this machine. `node_modules` is missing in this
  worktree, so `tsc --noEmit` was skipped too. Every twin's `find` was checked to occur exactly once at the base.

- **Round 2** (Spark reading i29u, Linux, at the base): the PASS test passed; the FAIL and INCONCLUSIVE tests failed
  at their run-count assertions with two runs (one under load, one alone, failed) where four and three are expected,
  the product gap below. Round 2 changed only the lints: no comment lines in the folder's `.ts` files (their notes are
  here), the hub-start bound is a `setTimeout` marked `// deadline:`, and the two fixed pauses became waits on the
  record (`settle` until a second run starts, bounded by the 3 s the machine stays loaded; and until a further run
  starts, bounded by 3 s). `comment-ratchet.mjs` and `wait-ratchet.mjs` pass. The stop hold (round 2's common note 1)
  is left as it is: this criterion reads runs, marks and verdicts, which the gate runner records whether or not the
  stop is held, and no hub test setting beyond load, idle and cores is set.

## The surface under test, and its production caller

A running hub: `deep hub run` (`packages/cli/dist/main.js`), a Claude Code session driven through the real
`deep-hook` binary (h-d.ts's `Session`), and the record read back over the hub's socket (`events.read`, `run.output`).
The hub's own gate runner (`GateRunner`, built by `Core.wireGateServices` in `packages/hub/src/core.ts`) runs the
check: `runOwn` → `alone`, which calls `@deepbuild/gate`'s `setAsideUnderLoad`. The gate package's `runTiming` is not
used (the hub doesn't call it).

The controlled readings are the hub's own test settings, which only tests set: `DEEP_HUB_TEST_LOAD` and
`DEEP_HUB_TEST_IDLE` name files the hub reads afresh for the machine's 1-minute load and the idle cores over a run
(thousandths of a core), and `DEEP_HUB_TEST_CORES` its core count (`machineLoad`, `machineIdle`, `CORES` in
`packages/hub/src/hub-shared.ts`, handed to the gate runner as its `load` and `idle` options). A hub process, not a
hand-built `GateRunner`, because the criterion is about the record the hub writes, and these readings are the only
ones the hub's construction takes from outside; the clock is real time (no `DEEP_HUB_TEST_CLOCK`).

**One scenario** (`h-timing.ts`, `timingClaim`): a world from h-d.ts's `makeWorld` whose handed definition has one
requirement, its check `.deepbuild/checks/timing.sh` declared `timing: true` with `on_base: passes`; the check is
committed at the base. A session types the prompt, the definition locks, the agent reads and edits `src/auth.ts`, and
stops while the files say a load of 9.5 on 4 cores with 0.2 cores idle (other sessions loading the machine past its
core count). Once the record shows `run.under_load` (or a verdict, on a runner that sets nothing aside), the machine
stays loaded 3 s more, then the files say 0.5 and 4 cores idle. The record is read until every run started has
finished and a `verdict.made` judging the check comes after the last of them, then once more 3 s later.

**The check** is one `node -e` line (a drafted check is a shell line around its tool; the core's mask rule reads a
second command as a mask, and the tracer refuses `<` and `$(`). On the base it passes (under its budget). On the change
its n-th run in the claim's checkout ends as the n-th entry of its plan, keeping its count in `.timing-runs` in the
checkout (the run may write there), and prints `timing run <n>: <fail|pass>`.

## Criteria

| Criterion | Tests (`timing.test.ts`) | Twins and what each breaks |
|---|---|---|
| `#29.d5d1744c` a timing check failing under load then passing alone is PASS, both runs in the record, the first marked under load with the load; failing alone too starts up to two more runs: all fail FAIL, a pass INCONCLUSIVE, every run's output in the record | `… fails under load, then passes alone: PASS …` (plan f p); `… fails both more runs: FAIL …` (plan f f f f p: four runs, no fifth); `… a pass among the more runs ends them: INCONCLUSIVE …` (plan f f p f: three runs, no fourth). Each also asserts: the first run failed and has exactly one `run.under_load` with `under_load: true`, `load` 9.5, `cores` 4, `idle` 200; no other run is marked; the first is not among the verdict's counted runs; the second run starts only once the load is gone; each run's `run.output` holds its own `timing run <n>: …` line | `loaded-run-counts`: the hub's `alone` never sets a failure aside, so the run under load counts and nothing reruns; `verdict-counts-loaded`: the run is set aside and rerun, but the verdict counts it (PASS reads INCONCLUSIVE); `rerun-while-loaded`: the rerun starts a second after the mark, while the machine is still loaded; `mark-without-load`: `run.under_load` drops the machine's load; `gate-rule-never-sets-aside`: `@deepbuild/gate`'s `setAsideUnderLoad` never sets aside, so the hub's flow counts the run under load |

`mark-without-load` fails all three tests at the load assertion; `loaded-run-counts` and `gate-rule-never-sets-aside`
fail all three at the mark; `rerun-while-loaded` fails all three at the rerun's start; `verdict-counts-loaded` fails the
PASS test at its outcome and all three at the counted-runs assertion.

## Evidence for #1982 (first criterion, its timing half)

The same three tests, tagged with the #29 id only, show the hub's flow uses the gate's set-aside rule: on
`gate-rule-never-sets-aside`, a one-line change in `packages/gate/src/exec.ts`'s `setAsideUnderLoad` alone, each test
fails at its assertion that the first run is marked under load, through the running hub. (Only #1982's reference as the
brief gives it was read, not its text.)

## Readings where the criterion leaves a choice

- **"Under load"** is the hub's reading: under one core idle over the run, with the load past the core count (both
  are set so, 0.2 idle and 9.5 on 4). The issue's Scope says "loaded the machine past its core count"; the design's
  rule says "under one core idle over its run". The test sets both, so either reading marks it.
- **"Passes alone"**: the rerun starts only once the machine is no longer loaded, read as its `run.started` time at or
  after the moment the files went quiet (the hub's clock is real time here).
- **"Both runs in the record"**: two `run.started`/`run.finished` pairs of the check on the claim's snapshot (base
  runs, whose commit is the base, are left out), and no third.
- **"Marked under load with the machine's load"**: the `run.under_load` event naming the first run with its load,
  cores and idle reading; the verdict's counted runs (`requirements[].runs.counted`) leave it out.
- **"Up to two more runs, as any failed run does (#28)"**: after the run alone fails, the run counts as the check's
  first counted failure and #28's retry rule applies: two more after it, a pass ending them. So FAIL is four runs in
  the record (one under load, three alone) and INCONCLUSIVE with a pass third is three.
- **"Every run's output in the record"**: `run.output` over the hub's socket returns each run's stdout from its
  `run.finished` evidence; each holds that run's own line.

## What is not proven, and what the product seems to lack

- **Likely failing at the base (a product gap, not hidden):** the FAIL and INCONCLUSIVE tests. At the base, `runOwn`
  starts further runs after a failure only for `source === 'spec'` checks, and a timing check lands on no key, so
  nothing else fills its count; a timing check can only come from a handed definition (`ask-tasks.ts` carries
  `timing` for a definition's requirement; `spec-checks.ts` sets none), whose checks are `source: 'definition'`. So a
  definition's timing check that fails under load and fails alone gets no third or fourth run: the tests should fail
  at the run count (two runs where four or three are expected), and the claim's verdict may stay pending. The PASS
  test is expected to pass at the base.
- Whether a claim on this one-requirement definition reaches PASS at all depends on hub parts outside this criterion
  (open items, the definition's lock, the validity gate): a BLOCKED setup throws `BLOCKED:`; any other failure of the
  PASS test at the base should be returned to this job.
- The run under load being set aside "while other sessions loaded the machine" is driven by the hub's test readings,
  not by other real sessions' runs.
- Twins against a fix for the gap above (a runner that retries to the needed count, or never stops at a pass) can't be
  written blind against lines that don't exist yet; #28's own suite covers those rules in the verdict engine.
