# #2750, criterion `#2750.e41e681f`, blind redraft for #4609's timing rule

Criterion (verbatim): "Budgets, on the reference Mac in the local preflight, compared with the merge base: 30 days with
2,000 landed commits recompute in under 2 s (drafted)"

## What was read

Issue #2750's body, issue #4609's body, the criterion file, and in the export at 8bb1ff2e8: `AGENTS.md`,
`docs/technical-design.md` (Landed commits, each with how it was judged; How we know version 0 works),
`scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`), `packages/github/src/landed.ts` and
`index.ts` (the public entry), `packages/github/test/landed.test.ts` (event shapes), `packages/hub/src/numbers.ts` (how
the hub folds the log into the reading), `tests/acceptance/1832/README.md` (the line form), and other suites' budget
tests and `lane.json`/`twins.json`/`tsconfig.json` for conventions (`4291-redraft2-merge-base`, `262-redraft-1830`,
`4609`).

## How to run

`npx vitest run tests/acceptance/2750-redraft-4688/` (typecheck: `npx tsc -p tests/acceptance/2750-redraft-4688 --noEmit`).
No build is needed: the reading is TypeScript in `@deepbuild/github`, imported from its public entry
`packages/github/src/index.ts`, as `tests/acceptance/2128` imports it. No Rust binary is involved, so no release build.

## What is timed and the expected values

- The event log: `fixture.ts` writes, as JSON lines, 400 pushes of 5 commits each to `acme/shop`'s default branch,
  spread over the 29 days before `NOW`, read in thirty daily `pushes.read` events, with the record's `commit.made`,
  `verdict.made` and `holds.watch` events: 2,000 landed commits in 30 days.
- A recompute: parse the log's lines and call `landedReadings` on them, the way the reading is rebuilt from the event
  log alone (design: "so the reading is rebuilt from the event log alone"; the hub's `numbers.read` calls the same
  function on every read).
- Expected reading (checked before timing and on the last timed recompute, so a reader that returns nothing fails):
  one `landed.none` reading for `acme/shop`, `as_of` = `NOW`, value 0.1, counts
  `{ commits: 2000, PASS: 1700, FAIL: 100, none: 200, off: 50, no_session: 50, checks: 50, tree: 50 }`, one row per
  commit and no missing span; a squash row names the PASS on its branch head and that commit; a commit from no session
  names its pusher.
- Limit: 2,000 ms a recompute, judged by `judgeLimit` from `scripts/benchmark.mjs` on five runs after a warm-up of five
  recomputes.

## Timing rule (#4609)

- Each run's `idle` spans well over 100 ms: the warm-up gives the time of one recompute, and each run repeats the
  recompute `ceil(500 ms / that time)` times (at least once) between `idleMark()` and `idleSince(mark)`, so each run
  lasts about half a second or longer. The run's value is its elapsed time divided by the repeats.
- The load is pinned: at the test file's top, before `scripts/benchmark.mjs` is imported, `os.loadavg` answers
  `4 × cores + 1` for all three averages and `syncBuiltinESMExports()` is called; `os.cpus()` stays real. Every run's
  `loads` entry is read from that pinned `os.loadavg()`. So a judge deciding by the load reads INCONCLUSIVE, and one
  deciding by `idle` does not.
- Verdicts: FAIL fails at `expect(...).not.toBe('FAIL')`. PASS passes. On INCONCLUSIVE, a second `judgeLimit` call
  asks only whether this machine is a fit reference Mac: five runs of 0 against a limit of 1, with loads of 0 and every
  core idle, so only the fingerprint can make it fail. When that reads PASS and every timed run's `idle` was 1000 or
  more, the test fails at `expect(verdict.status).toBe('PASS')` (the judge read the load). Otherwise it skips with a
  message starting `INCONCLUSIVE`.
- Wall time: a few seconds (building the log, the warm-up, five half-second runs).

## Wrong program

`twins/decides-by-load/lines.json` replaces `judgeLimit`'s three `idle` lines in `scripts/benchmark.mjs` with a check
on `loads`: a run whose load at start or end is at or above `cpus().length` is loaded, and `idle` is ignored. Under it
the pinned load makes the real verdict INCONCLUSIVE while the fitness probe (loads 0) still reads PASS, so on a fit
reference Mac with cores idle the test fails at its assertion on the verdict.

## Readings where the issue leaves a choice

- "compared with the merge base": this folder judges the criterion's absolute number, 2 s a recompute, and does not
  time the merge base. The reading is new in #2750, so at its own merge base there is nothing to recompute, and a
  later change's merge-base comparison is the perf lane's (`scripts/perf.mjs`, `benchmarks/budgets.json`), a file
  outside this folder. That part of the criterion is not proven here.
- "recompute": read as rebuilding the reading from the event log in process through `@deepbuild/github`'s
  `landedReadings`, not through a running hub and `deep numbers`; the hub's own SQLite read and HTTP serve are not timed.
- The mix of verdicts and causes in the 2,000 commits is this draft's choice (the issue gives only the count and span).
