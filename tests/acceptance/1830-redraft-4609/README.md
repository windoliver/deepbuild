# Blind redraft of #1830's acceptance tests for #4609: a timing run is loaded by the cores it left idle

This folder replaces `../1830/` (`ac1-lint.test.ts`, `ac2-redrafts.test.ts`, `ac2-timing.test.ts`, `ac3-judge.test.ts`,
`helpers.ts`, `twins/`). #4609's Scope says #1830's suites "hold the rule as it stands. They go to their blind redraft
with this change, as an approved proposal": since #4609 a timing run counts as loaded by its `idle`, the cores' worth of
time the machine left idle over it in thousandths of a core, not by the one-minute load, and the loads lint asks for
`idle` beside `loads`. The originals are not edited. A person approves the swap: the implementer of #4609 lists
`../1830/`'s files as replaced by this folder (`redrafted`, `byHand`) only once the owner approves it.

Written blind at base `73acb6798` from: issue #1830's and #4609's bodies; AGENTS.md and GLOSSARY.md;
`node scripts/design-section.mjs --issue 4609` (its outline); the whole of `../1830/` (README, tests, twins);
`scripts/loads-lint.mjs`, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`), `scripts/lanes.mjs` and
`scripts/lanes-lists.mjs` (`redrafted`, `byHand`, `listed`, `checks`, the lane file), `scripts/throttle.mjs`'s `ticks()`,
`../568-redraft-1830/` and the SURFACE section of `../4609/README.md`. No implementation of #4609 was read.

## Run

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1830-redraft-4609 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1830-redraft-4609/tsconfig.json
```

`ac1-lint`, `ac2-redrafts` and `ac3-judge` run on any machine in under a minute: they run the lint on scratch checkouts
and on this one, and the judge suite in `judge/` (milliseconds). `ac2-timing.test.ts` runs #311's redrafted AC12 for
real, four times, and needs a fit reference Mac: one of `references`, mains power, Low Power Mode off, thermal state
nominal, and a core or more left idle over a one-second reading of `os.cpus()` ticks, as `judgeLimit` decides it.
Anywhere else it is skipped as `INCONCLUSIVE: ...`, never passed. It is timed, so `lane.json` runs the folder alone and
lists it timed, where `../1830/` had it in `scripts/lanes-lists.mjs`.

On the base, the tests of the new rule fail at their assertions, as `BASE-FAILURE.txt` shows.

## What each file replaces

| Here | Replaces | Change |
|---|---|---|
| `helpers.ts` | `../1830/helpers.ts` | `lint()` reads two FAIL forms: `FAIL loads: <path>:<line>: judgeLimit gives no loads`, pinned exactly as before, and `FAIL loads: <path>:<line>: ...` naming `idle`, returned apart as `noIdle`. Any other FAIL line still fails. `listsNoneWithoutLoads` and `idleLinesUnder` are new |
| `ac1-lint.test.ts` | `../1830/ac1-lint.test.ts` | Same four tests, the clean plants now give `loads` and `idle`; a fifth test plants calls that give loads and no idle |
| `ac2-redrafts.test.ts` | `../1830/ac2-redrafts.test.ts` | Same 18 tests; idle lines are allowed beside the original and its redraft, under their own paths only |
| `ac2-timing.test.ts` | `../1830/ac2-timing.test.ts` | Fitness and the skip read idle cores, not the load; the load is planted above the cores for the PASS and FAIL runs |
| `ac3-judge.test.ts`, `judge/` | `../1830/ac3-judge.test.ts` | Runs the judge suite here, not `../568-redraft-1830/`, and its plant decides by the load |
| `twins/lint/` | `../1830/twins/lint/` | Copied; each call that gives loads gives `idle` too; `idle/` is new |
| `twins/judge/` | `../1830/twins/judge/` | `honest.mjs` copied; `decides-by-load.mjs` replaces `ignores-loads.mjs` |
| `twins/judge-plant/`, `twins/machine.mjs` | the same in `../1830/twins/` | Copied unchanged except a header line |
| `twins/counters.mjs` | none | Plants the load and, when asked, the per-core counters |

## Why the judge suite is here

#1830's AC3 runs `../568-redraft-1830/judge.test.mjs`. That suite can't hold under #4609: none of its calls gives
`idle`, so every PASS and FAIL test reads INCONCLUSIVE, and its two #1830 tests require a load of 1e6 to make a run
INCONCLUSIVE, which #4609 forbids ("whatever the one-minute load reads"). `judge/judge-suite.mjs` is that suite with
each call given `idle: spare()` (2000, two cores idle, per run) beside its unloaded `loads`. Its 21 first-draft tests
keep their names, sets and assertions. Its two #1830 load tests are replaced by three tests of the idle rule. It is not
named `*.test.mjs`, so no lane runs it alone; `ac3-judge` runs it. It finds `scripts/benchmark.mjs` four folders up
and its fixtures in `judge/fixtures/`, copies of `../568-redraft-1830/fixtures/`.

## Criteria, tests and wrong programs

IDs are #1830's. Titles keep the original's where they hold.

| ID | Tests | Wrong program it fails on |
|---|---|---|
| `#1830.c80971bc` (AC1) | `ac1-lint`: *the lint fails each planted judgeLimit call that gives no loads, by name, through its module, through a variable and inside a lane string, naming its file and line*; *calls that give loads and idle or a spread, a local judgeLimit called with positional arguments, type signatures, comments, a README and a twins/ folder are not findings: the lint prints PASS loads*; **new** *a planted judgeLimit call that gives loads and no idle is a FAIL line naming idle with its file and line, beside the calls that give no loads, each still named "judgeLimit gives no loads"*; *an original a redraft replaced is listed with its file and line until its redraft folder exists under the root*; *over this checkout the lint lists none once the redrafts land, and the lint lane runs it* | The base lint, which asks for no `idle`: the idle plants (5 marked `// no idle`: by name, a multi-line call, through the module, through a variable, a lane string) get no line. A lint that names idle on a call giving no loads, or calls a no-loads finding by another name |
| `#1830.c69ecf39` (AC2) | `ac2-redrafts`: one test per suite, *`<suite>`: the lint lists the original's judgeLimit calls, which give no loads, and its blind redraft, listed in redrafted, gives loads* (18). `ac2-timing`: *on a fit reference Mac, #311's redrafted AC12 reads PASS with runs inside its limit and FAIL with runs over it whatever the load, INCONCLUSIVE with half a core idle, naming the run and its idle, and the original reads INCONCLUSIVE, saying the cores weren't read* | A redraft whose calls give no loads. On the reference Mac: a redraft that gives no `idle` (all of the `-redraft-1830` suites at the base), a constant `idle`, or one read anywhere but `os.cpus()` ticks (the planted counters must reach every call); a judge that reads the load (the planted load is above the cores while the PASS and FAIL runs must count); one that skips or passes when its runs are over the limit (`twins/judge-plant/judge.mjs` moves them over) |
| `#1830.7a035631` (AC3) | `ac3-judge`: *the redrafted judge suite, judging each run by its idle, passes on this machine, loaded or not, and on planted machines of 2 cores at load 300 and 256 cores at load 0.1*; *a copy of the redrafted judge suite passes beside the real judgeLimit and fails beside a planted judgeLimit that ignores idle and decides by the load*. In `judge/judge-suite.mjs`: *AC3 #1830.7a035631 with two cores idle in each run, a passing set reads PASS and a failing set FAIL whatever load is given beside them*; *... a run with under one core idle makes a budget INCONCLUSIVE beside an idle load, naming the run and its idle ...*; *... a call with no idle, or idle that can't be read, makes a budget INCONCLUSIVE saying the cores weren't read ...* | The base judge (all three idle tests fail). `twins/judge/decides-by-load.mjs`: drops the `idle` given and hands the real judge one made from the load (cores less the higher reading), laid in a scratch checkout as `scripts/benchmark.mjs`; only the three idle tests may fail beside it. `honest.mjs` is the control |

## How the plants work

- **Lint plants** (`twins/lint/findings`, `clean`, `idle`) keep the `.txt` suffix, so no lane, typecheck or the lint
  reads them in place. A test lays a set, without the suffix, at `tests/acceptance/9830/<set>/` in a scratch checkout
  holding a copy of `scripts/`, and runs the lint with `--root`. Lines ending `// finding` must be no-loads lines;
  lines ending `// no idle` must be idle lines.
- **Before and after per suite** (`ac2-redrafts`): as in `../1830/`. Idle lines may sit beside the no-loads lines, but
  only under the original's or the redraft's own path: a `-redraft-1830` folder gives loads and, until its own redraft,
  no idle.
- **The planted judge** (`twins/judge-plant/`): as in `../1830/`; it passes `idle` through untouched.
- **Planted counters** (`twins/counters.mjs`, through `NODE_OPTIONS=--import`): `os.loadavg()` answers `PLANT_LOAD`;
  with `PLANT_IDLE`, `os.cpus()` answers this machine's cores ticking with the clock, `PLANT_IDLE` cores of them idle.
  The kernel is the boundary it stands in for; no shipped program reads these variables.
- **Planted machines** (`twins/machine.mjs`): as in `../1830/`, `PLANT_CORES` cores at load `PLANT_LOAD`.

## Readings where the issues leave a choice

1. **The idle FAIL line** is any line starting `FAIL loads: <path>:<line>:` whose text names `idle` (`../4609/README.md`).
   A call that gives neither is a no-loads finding only.
2. **"Lists none once the redrafts land"** (over this checkout and per suite): no no-loads line. Idle lines may remain:
   the `-redraft-1830` suites give no `idle` until their own redraft, which #4609 doesn't name. With none, the lint must
   print `PASS loads` and exit 0; with some, exit 1 and no PASS line.
3. **Which redraft `ac2-timing` runs**: `redrafted`'s entry for `../311/redraft-ac12/budgets.test.ts`, followed while a
   later redraft of that folder is listed and exists. A suite that gives no `idle` fails it on a fit Mac, as #4609 says
   such a suite reads INCONCLUSIVE on every machine.
4. **"On the merge base … INCONCLUSIVE, naming the load"** becomes "saying the cores weren't read": the original gives
   neither loads nor idle, and #4609 reads a run with no `idle` that way.
5. **The planted load** is the cores plus 7.25 for the PASS and FAIL runs, and 0.5 for the half-core run, so the load
   never decides.
6. **Fit** is judged by `judgeLimit` on the fingerprint now, given unloaded loads and the cores idle over one second.

## Checked against a sample implementation

In a scratch copy outside this checkout (deleted after) I gave `judgeLimit` an `idle` check in place of its load check
and gave the lint an idle line (`judgeLimit gives loads and no idle`). With the suites of #1830's Scope copied in,
`ac1-lint` (5/5), `ac2-redrafts` (18/18) and `ac3-judge` (2/2) passed, and `judge/judge-suite.mjs` beside
`decides-by-load.mjs` failed exactly its three idle tests (21 pass, 3 fail). `ac2-timing` was not run against it.

## Not covered here

- `ac2-timing` was not run to its end: no redraft of #311's AC12 that gives `idle` exists at the base, so it fails at
  its first idle assertion.
- The real timing runs of the other redrafted suites; they are held by the lint and the per-suite tests only.
- Linux: run on macOS only.
