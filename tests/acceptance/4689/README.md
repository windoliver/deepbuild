# Acceptance tests for #4689: affected.mjs and main-watch.mjs set a timing failure apart by the idle cores, not the load

Written blind at the base `74cdf84fb` from issue #4689. No implementation of #4689 existed. Per AGENTS.md the
implementer doesn't edit these files; a dispute goes to a blind redraft.

It read only:

- issue #4689's body;
- `node scripts/design-section.mjs --issue 4689` (Dogfooding's edit guard paragraph on idle cores, #4609) and
  `docs/parallel-proof.md` (sections 2, 3, 6, 7a and 12b, the parts on #4609, idle cores, the main watch and
  affected runs);
- `AGENTS.md`, `GLOSSARY.md`;
- for surfaces only: `scripts/affected.mjs` (its header, `classify`, and the call that reaches it),
  `scripts/main-watch.mjs` (its header, `runAt`, `run`, `status`, `DEEP_MAIN_WATCH_LOAD`), `scripts/benchmark.mjs`
  (`idleMark`, `idleSince`, `coreTicks`), `scripts/throttle.mjs` (which table a test run's request uses);
- for shape: `tests/acceptance/4609/` (its SURFACE and `plants/counters.mjs`, copied here, not imported),
  `tests/acceptance/1406/` (the classify tests), `tests/acceptance/1873/` (the tick scenes; `watch-helpers.mjs` copies
  its sandbox, stand-ins and fixture repository, not imported), `tests/acceptance/1555-redraft-4609/` (plant test and
  README form).

## Run

```sh
PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH node --test tests/acceptance/4689/*.test.mjs
```

macOS or Linux, offline, with git and the checkout's `node_modules` (`npm ci`; `affected.mjs` imports typescript).
About 25 s. No `lane.json`: the idle cores and the load are planted in the process under test, so the machine's own
load moves nothing, and every timing in the fixture is far from its bound (a 2.5 s task against 1000 ms).

Each scene points `HOME` and `TMPDIR` at a temporary folder of its own and unsets `DEEP_*`, `GH_*`, `GITHUB_*`,
`NODE_OPTIONS` and the like. The tick's scenes put stand-ins for `gh`, `claude`, `codex` and the hub's `deep lease`
first on `PATH` and point every proxy and model endpoint at a recorder on 127.0.0.1, as #1873's do; the throttle keeps
its table in the scene's `HOME`, since it runs inside a test run. Each process is started in its own process group and
stopped only by its PID. No network, no model, nothing under the real `~/.deepbuild`.

## SURFACE

Where the issue leaves a shape open, these are the choices. Each is the smallest one the issue's wording gives.

- **The reading.** Both scripts read the machine's idle cores with `idleMark()` before the timed block and
  `idleSince(mark)` after it, from `scripts/benchmark.mjs`, as they are at the base: thousandths of a core, or `null`
  when the counters can't be read or the block ran under 100 ms. Nothing else reads the cores.
- **The rule.** A timing failure (an ID on `known-failures.json`'s `timing` list that failed) is set apart, as
  `INCONCLUSIVE`, when that reading is a number under 1000, whatever the load. At 1000 or more it stands as a failure,
  whatever the load. A `null` reading (unread counters, a block under 100 ms) also leaves it standing as a failure, as
  a block with no load reading counts today: never set apart.
- **The load** is still read (`os.loadavg()[0]`, or `DEEP_MAIN_WATCH_LOAD` for the tick) and stays in each script's
  output as a reading only. It decides nothing, and the core count (`availableParallelism()`) decides nothing.
- **`classify(failures, findings, baseline, idle)`** in `scripts/affected.mjs`: the fourth argument, which was the load,
  is now `idle`, the `idleSince` reading over the run's timed block (or `null`). `classify` no longer takes the load. A
  set-apart failure goes to `unsure` with `state: 'INCONCLUSIVE'`; a standing one to `fresh` as `FAIL` (or `known` if
  `baseline.failures` names it), as at the base. Its message may name the idle cores and the load; the tests don't
  read it.
- **`affected.mjs`'s run** takes `idleMark()` as its timed files start and `idleSince(mark)` when they end, and passes
  that to `classify`. The tests reach only `classify`, with a reading taken by the real `idleMark`/`idleSince` over a
  300 ms block under planted counters.
- **`node scripts/main-watch.mjs tick`**: in its own run of main's head (`runAt` with `excuse` set), the reading is
  `idleSince` over that run of the lanes, marked in the tick's process just before the lanes start and read just after
  they end. "Counts as a failure" is as #1873 has it: the failure is new, runs again alone, holds, and landings pause;
  `status` then reads `landings paused`, its first line naming the test. "Set apart" is a line of the tick's output
  starting `INCONCLUSIVE` that holds the test's ID (and doesn't call it flaky), and `status` reading `landings open`
  after the tick. The runs after the head's (repeats, bisection, a revert's) still read a budget strictly.
- **No new variable or option.** The tests plant the kernel's counters (`os.cpus()`), the load (`os.loadavg()`) and
  the cores (`availableParallelism()`) in the process under test through `NODE_OPTIONS=--import`, the boundary the
  repo doesn't own. A shipped program reads none of the plant's variables.

## Tests and criteria

| Test | Criterion | What it shows | On the base |
|---|---|---|---|
| `classify.test.mjs`: `#4689.a33d20f8 a timing failure in affected.mjs's classify with 1.5 cores idle beside a load of 200 counts as a failure; one with 0.5 cores idle beside a load of 0.5 is set apart` | `#4689.a33d20f8` | In a child on 4 planted cores: `idleSince` over a 300 ms block reads 1500 (within 20) beside load 200, and `classify` puts the timing failure in `fresh` as FAIL; 500 beside load 0.5 puts it in `unsure` as INCONCLUSIVE. Both cases in one assertion, so the test fails on either. | Fails at its assertion: `classify` reads its fourth argument as the load, 1500 above 4 cores, and sets the 1.5-idle failure apart. |
| `watch.test.mjs`: `#4689.47564402 … with 1.5 cores idle beside a load of 200 over its run, reads it as counted as a failure` | `#4689.47564402` | A planted landing slows a listed timing test (2.5 s against 1000 ms); one tick with 1.5 of 4 cores idle and load 200 planted in the tick pauses landings naming the test. | Fails at its assertion: the tick reads load 200 above 4 cores, prints INCONCLUSIVE, landings stay open. |
| `watch.test.mjs`: `#4689.47564402 … with 0.5 cores idle beside a load of 0.5 over its run, reads it as set apart` | `#4689.47564402` | The same landing, ticked with 0.5 of 4 cores idle and load 0.5: an INCONCLUSIVE line names the test and landings stay open. | Fails at its assertion: load 0.5 is below the cores, so the failure holds and landings pause. |
| `classify-plant.test.mjs` (two, untagged) | twin for `#4689.a33d20f8` | Each case run against `plants/classify-reading-the-load.mjs` reads the other way. | Pass. |
| `watch-plant.test.mjs` (two, untagged) | twin for `#4689.47564402` | Each case ticked with the idle cores made from the load reads the other way. | Pass. |

## The plant

- `plants/counters.mjs`, loaded by `NODE_OPTIONS=--import`, replaces `node:os` in the one process it loads in:
  `os.cpus()` answers `PLANT_4689_CORES` cores whose idle share of the ticks is `PLANT_4689_IDLE` cores, ticking with
  the clock; `availableParallelism()` the same cores; `os.loadavg()` `PLANT_4689_LOAD`. With
  `PLANT_4689_COUNTERS=from-load` the idle cores are the cores minus the load (at least 0). It then removes
  `NODE_OPTIONS` and its own variables from `process.env`, so the tick's children (the lanes, the tests, the throttle)
  run on the real machine.
- `plants/classify-reading-the-load.mjs` is the planted wrong `classify`: it ignores the idle reading and sets a timing
  failure apart when `os.loadavg()[0]` is above `availableParallelism()`, as the base does. `classify-plant.test.mjs`
  runs the criterion's two cases against it and passes when each reads the other way: 1.5 idle beside load 200 set
  apart, 0.5 idle beside load 0.5 counted as a failure.
- The main watch's twin is the real tick under `from-load` counters: its idle reading is the load's, so a tick that
  reads it sets the 1.5-idle, load-200 failure apart (0 cores idle) and counts the 0.5-idle, load-0.5 one (3.5 idle).
  `watch-plant.test.mjs` passes when each case reads the other way.

The plant tests are untagged: they pass on the base, where the base already reads the load, so they show nothing
there on their own. After the change they show the criterion tests can tell idle from load. There is no `twins.json`;
the implementer may add whole-file twins.

## The base run

`BASE-FAILURE.txt`, at `74cdf84fb` on macOS (12 cores), `node --test tests/acceptance/4689/*.test.mjs`: 7 tests, 3 fail,
4 pass. The 3 tagged tests fail at their assertions, as the table says. The 4 plant tests pass.

## Not covered here

- The output's load reading (Scope's second bullet) and the `null` reading (unread counters, a block under 100 ms):
  stated in SURFACE; no criterion names them.
- `affected.mjs`'s own run marking the idle cores over its timed files: the test reaches `classify` only.
- The redrafts of the suites that pin the load for these paths (#1406's, #1873's), Scope's third bullet: proposal
  work outside this folder.
- Linux: run on macOS only.
