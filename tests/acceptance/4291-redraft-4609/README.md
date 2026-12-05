# #4291's criterion 6, redrafted blind for #4609: the two budgets judged on each run's idle cores

Redrafted blind at base `4735b9988` (origin/main, "Merge pull request #4735 …"). `ac6-budgets.test.ts` here replaces
`../4291/ac6-budgets.test.ts` once the owner swaps it in; the old file stays as it is until then, and no file under
`../4291/` or elsewhere is edited.

Why: since dec2f2f2e (Part of #4609) `judgeLimit` in `scripts/benchmark.mjs` takes `idle`, one `idleSince(mark)` reading
per run in thousandths of a core, with `idleMark()` taken before the run, and reads INCONCLUSIVE ("the cores weren't
read: each run's idle cores over it are null") when a call gives none. The first draft, written at `bb228c4b5`, gives
`loads` only, so on main it reads INCONCLUSIVE on every machine and can never pass.

## What was read

AGENTS.md; issue #4291 (body, its six criteria); issue #4609 (body, scope and criteria);
`node scripts/design-section.mjs --issue 4291` (it prints `BLOCKED #4291's linked sections: #4291 is not among the 1117
open issues read`, so no section text); the first draft in `../4291/` (README, `ac6-budgets.test.ts`, `helpers.ts`,
`lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`) from the head of `claude/issue-4291-limit-start`, which holds the
blind suite as committed and only adds twins after it; `../191/helpers.ts` (`prebuild`, `physicsBin`,
`mergeBasePhysics`, `REPO`, `TIMEOUT`); `scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`,
called, not copied); `scripts/loads-lint.mjs`; `../311-redraft-4609/` and `../992-redraft-3172/README.md` for the
redraft's shape. No implementation of #4291 was read.

## Old test, new test, criterion

| | |
|---|---|
| Old test | `../4291/ac6-budgets.test.ts`: five runs after one warm-up per budget, `judgeLimit({ limit, runs, fingerprint, loads })`, no `idle` |
| New test | `ac6-budgets.test.ts`: the same, with `idleMark()` taken just before each timed run and `idleSince(mark)` just after it, the five readings passed as `idle` beside `loads`, in the runs' order, and printed with them |
| Criterion | `#4291.dc0f4ee8`: "Budgets, on the reference Mac in the local preflight: the reading at step 0 of a world of 800 bodies and 400 joints takes under 1 ms, and the audit's time for a 10 s lab is within 2% of the merge base's" |
| Kept criteria | #4291's other five (`#4291.be662f95`, `#4291.f0d8c013`, `#4291.aa5767bc`, `#4291.fe5bc367`, `#4291.902d657e`), which `../4291/ac1` to `ac5` serve as before |
| Wrong program | The old `../4291/ac6-budgets.test.ts` judged by main's `judgeLimit`: it gives no `idle`, so every budget reads INCONCLUSIVE naming the unread cores, whatever the machine (below) |
| Run | `NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4291-redraft-4609 --no-file-parallelism --testTimeout=1200000`, under `node scripts/throttle.mjs timed --wait 120 -- …`, with `$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin` first on PATH; `node node_modules/typescript/bin/tsc -p tests/acceptance/4291-redraft-4609/tsconfig.json` |

## What changed

Only the judging. The worlds (400 pairs of 1 kg bars, 800 bodies, each pair on one hinge or slider inside its limits,
400 joints; the lab with gravity over a static floor), the 50 step-0 audits a run, the 1,200-step lab, the release
`deep-physics` here against the merge base `bb228c4b5`'s built in its own checkout, the one warm-up and five runs, the
limits 1 ms a call and 1.02, and the outcomes (FAIL fails; INCONCLUSIVE or BLOCKED throws, never passes) are the first
draft's. A timed run is the whole `run()`: both binaries' walls, so each run's span is well over the 100 ms `idleSince`
needs. The worlds, `wall` and `baseBin` are copied from the old test file, which can't be imported without running its
tests; `world`, `audit`, `show` and `AC` come from `../4291/helpers.ts` and the builds from `../191/helpers.ts`.

## Proof

`BASE-RUN.txt`: this file run once at `4735b9988`, where #4291 isn't implemented, so "this build" is main's
`deep-physics` against `bb228c4b5`'s. It shows the file builds both binaries, times both budgets and passes `idle`.
Both budgets read INCONCLUSIVE (exit 1, `Tests 2 failed (2)`) for one reason, the thermal state, with every run's idle
cores read beside a one-minute load of 25.6 to 28.6 on 18 cores:

```
the 10 s lab's audit, this build over the merge base: five runs 0.9529, 1.0274, 1.0095, 0.9191, 1.0162 against 1.02, cores idle over each 9.38, 9.97, 10.49, 8.49, 10.91, 1-minute loads 26.9–25.6, 25.6–25.6, 25.6–25.6, 25.6–25.6, 25.6–25.6: INCONCLUSIVE (a reading, not a budget result: off the reference Macs (…): thermal state is "fair", not "nominal")
```

The step-0 reading's runs were 0 to 0.157 ms a call, with 8.98 to 9.93 cores idle over each, so each run lasted long
enough for `idleSince` to read it.

The wrong program, `../4291/ac6-budgets.test.ts` run once on the same tree under main's judge (09:42 to 10:11 PST, the
power on battery by then), read INCONCLUSIVE on both budgets, each naming the unread cores:

```
the 10 s lab's audit, this build over the merge base: five runs 1.0020, 0.9776, 1.0089, 1.0201, 0.9741 against 1.02, 1-minute loads 11.7–11.7, 11.7–11.7, 11.7–11.7, 11.7–11.7, 11.7–11.7: INCONCLUSIVE (a reading, not a budget result: off the reference Macs (…): power (mains) is "battery", not "ac"; thermal state is "fair", not "nominal"; the cores weren't read: each run's idle cores over it are null, not 5 readings)
```

The step-0 budget printed the same reason. On a reference Mac at nominal heat on mains power, the old file would still
read INCONCLUSIVE on its last clause; this file reads the cores and can pass.

`scripts/loads-lint.mjs` on this tree names the old file and not this one:
`FAIL loads: tests/acceptance/4291/ac6-budgets.test.ts:66: judgeLimit gives loads but no idle`.

## Readings a reviewer may revisit

- **The merge base stays `bb228c4b5`.** The first draft pins the base it was drafted at; this redraft keeps it, as the
  dispute is the judge alone. The PR for #4291 has since merged main, so the lab's 2% compares more than #4291's change
  with `bb228c4b5`. Pinning the PR's own merge base instead is the owner's call.
- **One `idleMark` per timed run, not per binary.** `judgeLimit` takes one reading per run, and a run's number is the
  two binaries' walls together, so the span read is the whole run.
- **The step-0 run's span.** Two processes of 50 audits each; if a run took under 100 ms `idleSince` would read null and
  the budget INCONCLUSIVE. The base run's readings above show it doesn't.
- **`../4291/` isn't on main.** The first draft lives on `claude/issue-4291-limit-start`; this folder imports its
  `helpers.ts`, so it runs where that folder is, as it will once both land.
