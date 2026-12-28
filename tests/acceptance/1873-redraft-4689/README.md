# Blind redraft for #4689 of #1873's load suite

A redraft of `tests/acceptance/1873/load.test.mjs` (`#1873.36e78550`), written blind for #4689 at `62ccac081`
(main `74cdf84fb` plus #4689's blind suite, no implementation of #4689). It holds #1873's criterion as #4689 leaves the
rule: the main watch's tick sets a listed timing failure apart by the cores the machine left idle over its own run of
main's head (#4609's rule: under 1000 thousandths of a core), not by the one-minute load against the core count. #4689's
scope sends the suites that pin the load for this path to their blind redraft. The original is not edited; a person
approves the swap (retiring the original test and running this folder in its place), which is outside this folder and
not done here.

It read only:

- issue #1873's body and issue #4689's body;
- `AGENTS.md`, `GLOSSARY.md`, `node scripts/design-section.mjs --issue 4689` and `docs/parallel-proof.md` section 12b;
- the original `tests/acceptance/1873/load.test.mjs`, `helpers.mjs` and `README.md`;
- `tests/acceptance/4689/README.md`, whose SURFACE section fixes the shape: the tick marks `idleMark()` just before its
  own run of main's head and reads `idleSince(mark)` just after; a listed timing failure is set apart (a line starting
  `INCONCLUSIVE` holding the test's ID, landings open) when that reading is under 1000, whatever the load; at 1000 or
  more, or `null`, it counts as a failure (landings pause, `status` naming the test). The load is still read and stays
  in output as a reading only. No new variable: the tests plant `os.cpus()`, `os.loadavg()` and
  `availableParallelism()` through `NODE_OPTIONS=--import` with `tests/acceptance/4689/plants/counters.mjs`;
- `scripts/main-watch.mjs` and `scripts/benchmark.mjs`, for surfaces only;
- `tests/acceptance/1555-redraft-4609/README.md`, for form.

## Run

```sh
PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH node --test tests/acceptance/1873-redraft-4689/*.test.mjs
```

macOS or Linux, offline, with git. About 30 s for four ticks. No `lane.json`: the idle cores, the load and the cores
(4) are planted in the tick's process only, so the machine's own load moves nothing, and the planted landing's timing
(2.5 s against a 1000 ms budget) is far from its bound.

The scenes reuse `tests/acceptance/4689/watch-helpers.mjs` (imported, not copied): each scene gets its own temporary
folder as `HOME` and `TMPDIR`, with `DEEP_*`, `GH_*`, `GITHUB_*`, `PLANT_*`, `NODE_OPTIONS` and the like unset;
stand-ins for `gh`, `claude`, `codex` and `deep lease` first on `PATH`; every proxy and model endpoint pointed at a
recorder on 127.0.0.1. Every child runs in its own process group and is stopped only by its PID. No network, nothing
under the real `~/.deepbuild`.

## Tests

`cases.mjs` holds the fixture (the original's: a listed `timing` test with a 1000 ms budget, and a landing that makes
its work take 2.5 s) and the scene: one tick of the real `scripts/main-watch.mjs` with planted counters, `status`
polled every half second while it runs and once after. In each scene the load disagrees with the idle reading, so
the load visibly decides nothing.

| Test | Criterion | What it shows |
|---|---|---|
| `load.test.mjs`: `#1873.36e78550 a planted landing that slows a listed timing test, ticked with one core or more idle over its run, pauses landings naming the test; with under one core idle, it pauses nothing and names the idle cores, whatever the load` | `#1873.36e78550` | With 1.5 of 4 cores idle beside a load of 200 (above the cores), `status` after the tick reads `landings paused` naming the test. With 0.5 of 4 cores idle beside a load of 0.2 (below the cores), every poll and the status after read `landings open`, and a line of the tick names the test, the word `idle` and the reading (`0.5` or `500`). |
| `plant.test.mjs` (two, untagged): `a planted main watch whose idle reading is made from the load reads … the other way` | twin for `#1873.36e78550` | Each scene ticked under `counters.mjs`'s `from-load` mode (idle cores = cores minus the load: 0 beside load 200, 3.8 beside load 0.2) reads the other way: a tick that reads the load can't pass the tagged test. |

The original's "names the load" becomes "names the idle cores", since the idle reading is what sets the failure
apart; the load may be named beside it and isn't read. The original's "below/above the core count" becomes "one core
or more idle / under one core idle". The loads 200 and 0.2 differ from both idle readings, so a line naming the load
can't stand in for one naming the idle cores.

## The base run

`BASE-FAILURE.txt`, at `62ccac081` on macOS (12 cores, 4 planted), Node 24.22.0: 3 tests, 1 fails, 2 pass. The tagged
test fails at its assertion (`'open' !== 'paused'`): the base tick reads load 200 above 4 cores, prints
`INCONCLUSIVE … unmeasured at load 200.0 above 4 cores` and leaves landings open with 1.5 cores idle. The plant tests
pass there, since the base already reads the load; they show nothing at the base on their own and are the twin for
the change.

## Not covered here

- The boundary (exactly 1000 idle) and a `null` reading: #4689's SURFACE states them; #1873's criterion doesn't name
  them.
- Linux: run on macOS only.
