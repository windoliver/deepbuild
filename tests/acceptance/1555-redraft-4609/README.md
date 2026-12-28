# Blind redraft for #4609 of #1555's budget-load suite

A redraft of `tests/acceptance/1555/budget-load.test.mjs`, written blind for #4609 at `73acb6798`. It holds #1555's
criteria as #4609 leaves the rule: a timing run counts as loaded by the cores the machine left idle over it (`idle`,
thousandths of a core, loaded when under 1000), not by the one-minute load against the cores. #4609's scope sends
#1555's suite here as an approved proposal. The original is not edited; a person approves the swap (retiring the
original and listing this folder in its place in `scripts/lanes-lists.mjs`), which is outside this folder and not done
here.

It read only:

- issue #1555's body and issue #4609's body;
- `AGENTS.md`, `GLOSSARY.md` and `node scripts/design-section.mjs --issue 4609` (its outline);
- the original `tests/acceptance/1555/budget-load.test.mjs`;
- `scripts/benchmark.mjs`, for `judgeLimit`'s arguments only;
- `tests/acceptance/4609/README.md`, whose SURFACE section fixes the shape: `judgeLimit({ limit, runs, fingerprint,
  loads, idle })`, `idle` five numbers in runs' order; a run under 1000 reads INCONCLUSIVE, its `reason` naming
  `run <n>` (1-based) and its idle (`640` or `0.64`); no idle, or an entry that isn't a finite number of at least 0,
  reads INCONCLUSIVE with `cores weren't read` (or `cores were not read`); loads decide nothing;
- `tests/acceptance/103-redraft-1830/README.md`, for form.

## Run

```sh
node --test --test-reporter=spec tests/acceptance/1555-redraft-4609/*.test.mjs
```

Any machine; no timing, no child process, no `lane.json`. Every call gives both `loads` and `idle`, so
`node scripts/loads-lint.mjs` reads `PASS loads` with these files.

## Tests

`budget-load-cases.mjs` holds the cases; `budget-load.test.mjs` runs each against `judgeLimit`. The machine is a
reference Mac (`Mac15,7`) on mains power, the limit 100, within runs 90 to 99, over runs 110 to 112. "Loaded" is an
`idle` of 640; "not loaded" is 2000, two cores idle. Load 0.5 and load 200 are given beside them.

| Test | #1555 criterion it holds |
|---|---|
| `with a core or more idle, within runs still PASS and over runs still FAIL, whatever load is given beside them` | the original's first test; also idle 1000 exactly is not loaded, and load 200 beside two cores idle still PASSes and FAILs |
| `with every run under one core idle, five runs over the limit read INCONCLUSIVE and name the run and its idle` | AC1 (main read FAIL) |
| `with every run under one core idle, five runs within the limit read INCONCLUSIVE and name the run and its idle` | AC2 (main read PASS) |
| `under one core idle only in the {first,middle,last} run ({within,over} the limit) is INCONCLUSIVE, naming it` (six) | AC3, at any run; the reason names `run 1`, `run 3` or `run 5` and 640 |
| `an idle that cannot be read is INCONCLUSIVE and says the cores weren't read, whichever way the runs went` | AC3, a reading that can't be read: `null`, `NaN`, `undefined`, `-1`, `Infinity` at run 4, four readings for five runs, and no `idle` |

#1555's issue gives its criteria no IDs and the original's titles carry none, so the titles keep the original's
wording with the load read as `idle`. The original's per-edge cases (start and end) fold into one per run: `idle` is
one reading per run, over its start to its end.

## Planted judge

`plants/judge-reading-the-load.mjs` `judgeReadingTheLoad` wraps `judgeLimit` and hands it an `idle` made from the
load: the cores minus the higher of the run's start and end load, in thousandths. `plant.test.mjs` runs every case
against it and passes when each case fails at an assertion: it calls a run at load 0.5 with 640 idle not loaded, and a
run at load 200 with two cores idle loaded, and fills an unreadable idle from the load.

## The base run

`BASE-FAILURE.txt`, at `73acb6798` on macOS: 10 of 10 criterion tests fail at their assertions, each because
`judgeLimit` reads the load and ignores `idle` (load 200 beside two cores idle reads INCONCLUSIVE, not PASS; 640 idle
beside load 0.5 reads PASS or FAIL, not INCONCLUSIVE; an unreadable idle reads PASS). The 10 plant tests pass there.
At the base they show nothing on their own, since the base judge already reads the load; they are the twin for the
change.
