# #3264's budget criterion, blind redraft for #4609's timing rule

Drafted blind at the export of `main` at `8bb1ff2e8`. It proves one criterion:

| ID | Criterion |
|---|---|
| `#3264.bb05cf1b` | Budget, drafted, on the reference Mac in the local preflight: eight rules over 20 runs of 14,400 steps add under 100 ms to the check |

## What was read

Issue #3264's body, issue #4609's body (the timing rule), the criterion text; in the export: `AGENTS.md`, the design's
"How we know version 0 works" timing rule, `docs/parallel-proof.md` 12a, `scripts/benchmark.mjs` (`judgeLimit`,
`fingerprint`, `idleMark`, `idleSince`), `packages/checks/playtest/` (`run.ts`, `judge.ts`, `iface.ts`, `types.ts`,
`bots.ts`), and as conventions only `tests/acceptance/4354/helpers.ts`, `tests/acceptance/4278/ac6-added-runs.test.ts`,
`tests/acceptance/4291-redraft2-merge-base/`, `tests/acceptance/262-redraft-1830/budgets.test.ts`,
`tests/acceptance/1830/twins/machine.mjs` and `tests/acceptance/1832/README.md` ("The line form"). No test folder or
evidence of #3264 itself was read.

## Run

```
npx vitest run tests/acceptance/3264-redraft-4688/
```

Alone, on a reference Mac on mains power. Nothing is built: the check is the TypeScript in `packages/checks/playtest/`,
run from source as vitest loads it. Expected wall time: about 10 to 60 s (three checks as preconditions, two warm-up
pairs, five runs of three or more pairs, each run at least about 600 ms).

## The test

`budget.test.ts`, one test: `#3264.bb05cf1b the check with five always and three order rules over 20 runs of 14,400
recorded steps takes under 100 ms more than the same check with none, judged by judgeLimit on five runs with each
run's idle cores and the one-minute load pinned above the cores`.

- **The check.** The real `runPlaytest` with a policy bot, 20 runs, a span of 14,400 steps, one goal and a play
  interface of eight names. The replica is a stand-in that answers each run's recorded values (one array per name,
  14,400 entries), as #4354's and #4278's suites play it. The eight rules are five `always` (`hp >= 0`, `hp <= 10`,
  `gold >= 0`, `x` and `y` on a 64 by 64 map, `depth` in 0 to 9) and three `order` (`has_key` before `door_open`,
  `gold > 0` before `depth > 0`, `turn >= 100` before `depth >= 9`), each `then` first true late in the run, so every
  rule reads nearly every step.
- **Preconditions, untimed.** The ruled check passes with 20 runs counted; the bare check passes; and with `hp` at -1
  on the last step of run 19 alone, the ruled check fails with exactly one `playtest.always`, on `bot 0 run 19`, naming
  `alive is false at step 14399`. So the rules are really read to the last step of the last run, and a check that
  skips them cannot pass the budget by being fast.
- **What is timed.** One timed run is `count` pairs of (the ruled check, the bare check), the order inside a pair
  alternating, and its value is the ruled time minus the bare time over `count`, floored at 0: the ms the eight rules
  add to one check. `count` is the larger of 3 and 600 ms over the warm-up's mean pair, so every run lasts about
  600 ms or more, well over the 100 ms under which `idle` reads null.
- **The judge.** `judgeLimit` from `scripts/benchmark.mjs` with limit 100, the five runs, `fingerprint()`, `loads` (the
  one-minute load at each run's start and end) and `idle` (`idleMark()` before each run, `idleSince(mark)` after).
- **The load is pinned.** Before `scripts/benchmark.mjs` is imported, the file sets `os.loadavg` to answer twice the
  core count plus one and calls `module.syncBuiltinESMExports()`; `os.cpus()` stays real. So a judge that decides by
  the load reads every run loaded, and one that decides by `idle` does not.
- **Fit machine.** One `judgeLimit` call asks whether this machine can judge at all: five runs of 1 against a limit of
  1, with loads of 0 and one core idle each. PASS there means the judge's own fingerprint checks find a fit reference
  Mac.
- **Verdicts.** FAIL fails. PASS passes. INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more
  fails at the test's own `expect` (the judge read something other than the cores). Any other INCONCLUSIVE skips with
  a message starting `INCONCLUSIVE`. Every reading is printed in one line.

## Wrong program

`twins/decides-by-load/lines.json` (named for the criterion in `twins.json`) replaces `judgeLimit`'s three `idle` lines
with a judge that reads a run loaded when its load at start or end is at or above `cpus().length`, and ignores `idle`.
Applied to a copy of `scripts/benchmark.mjs` outside the export, it passed `node --check`. Under it, on a fit reference
Mac with cores to spare, the fit probe still reads PASS (its loads are 0), the five runs read INCONCLUSIVE under the
pinned load, and the test fails at `expect(verdict.status).toBe('PASS')`.

## Readings where the issue leaves a choice

- **"Add to the check"** is read as the same build's check with the eight rules against it with none, not against the
  merge base: the rules are this issue's addition, and the bare check is the base's work on the same input. No
  merge-base build is made.
- **The replica is a stand-in.** The issue says the rules read recorded values; the stand-in answers recorded values
  at no cost, so the difference is the TypeScript the rules add (compiling, binding and reading them). Not tested:
  any time the real replica spends recording the extra names the rules read at each step (the deep-logic play). On
  the crawler, a rule reads names a goal or the interface already records, but a rule on a name nothing else reads
  would add that recording, and this test doesn't see it.
- **Eight rules** are five `always` and three `order`; the issue doesn't say the mix.
- **No run is played twice for a rule:** a passing run's replay isn't read for rules (`run.ts` reads it only when a
  rule broke), so the timed checks have no broken rule.
