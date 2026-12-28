# #4291's criterion 6, second blind redraft: the two budgets against the moving merge base

Redrafted blind at base `4746e2084` (origin/main, "Merge pull request #4769 …"). `ac6-budgets.test.ts` here replaces both
earlier drafts of criterion 6 once the owner swaps it in: `../4291/ac6-budgets.test.ts` (the first draft) and
`../4291-redraft-4609/ac6-budgets.test.ts` (the first redraft, for #4609). Neither is edited here.

Why: both earlier drafts pin the merge base to `bb228c4b5`, the base when the first draft was written. #4291's branch
merges main as it goes, so its merge base moves, and against the pinned commit the lab's ratio also counts every commit
main landed since. On a branch that merged main at `4746e2084`, the first redraft read the 10 s lab at 1.36 to 1.39 times
`bb228c4b5` on all five runs, a FAIL that isn't #4291's. The design's "Speed claims name their baseline" bullet
(`docs/technical-design.md`) makes the baseline "the merge base by default for the repo's own code", and the budget
suites on main read it at run time as `git merge-base HEAD origin/main` (`../103/budgets.test.ts`,
`../1030/budgets.test.ts`, `../1015-redraft-4644a/helpers.ts`).

## What was read

AGENTS.md; issue #4291's criterion `#4291.dc0f4ee8`; the design's "Speed claims name their baseline" bullet; from
`claude/issue-4291-limit-start`, only `../4291/ac6-budgets.test.ts`, `../4291/helpers.ts` and every file of
`../4291-redraft-4609/`; `../191/helpers.ts` (`prebuild`, `physicsBin`, `mergeBasePhysics`, `REPO`, `TIMEOUT`);
`scripts/benchmark.mjs`'s exports (`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`); the merge-base lines of
`../103/budgets.test.ts`, `../1030/budgets.test.ts` and `../1015-redraft-4644a/helpers.ts`. No implementation of #4291
was read, and no branch was diffed against main.

## Old test, new test, criterion

| | |
|---|---|
| Old tests | `../4291/ac6-budgets.test.ts` (first draft: no `idle`, base pinned to `bb228c4b5`) and `../4291-redraft-4609/ac6-budgets.test.ts` (first redraft: `idle` read per run, base pinned to `bb228c4b5`); both replaced |
| New test | `ac6-budgets.test.ts`: the first redraft's file, with the merge base read at run time as `git merge-base HEAD origin/main` in the checkout, BLOCKED when git gives none, printed as `the merge base: <sha> (git merge-base HEAD origin/main)` and named by its first 12 digits in both judge lines |
| Criterion | `#4291.dc0f4ee8`: "Budgets, on the reference Mac in the local preflight: the reading at step 0 of a world of 800 bodies and 400 joints takes under 1 ms, and the audit's time for a 10 s lab is within 2% of the merge base's" |
| Kept criteria | #4291's other five, which `../4291/ac1` to `ac5` serve as before |
| Wrong program | The first redraft's file as it is, pinned to `bb228c4b5`, run on the same tree (below) |
| Run | `NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4291-redraft2-merge-base --no-file-parallelism --testTimeout=1200000`, under `node scripts/throttle.mjs timed --wait 1800 -- …`, with `$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin` first on PATH; `node node_modules/typescript/bin/tsc -p tests/acceptance/4291-redraft2-merge-base/tsconfig.json` |

## What changed

Only where the merge base comes from. The worlds (400 pairs of 1 kg bars, 800 bodies, each pair on one hinge or slider
inside its limits, 400 joints; the lab with gravity over a static floor), the 50 step-0 audits a run, the 1,200-step
lab, the release `deep-physics` here against the merge base's built by `mergeBasePhysics` in its own checkout and
`CARGO_TARGET_DIR`, one warm-up and five runs, `idleMark()` before and `idleSince(mark)` after each timed run, the limits
1 ms a call and 1.02, and the outcomes (FAIL fails; INCONCLUSIVE or BLOCKED throws, never passes) are the first
redraft's, copied. `world`, `audit`, `show` and `AC` come from `../4291/helpers.ts`, so this folder runs where that
folder is, as the first redraft does.

## Proof

Not yet shown. `BASE-RUN.txt` records the typecheck passing, and `git merge-base HEAD origin/main` reading HEAD
(`4746e2084`) at the base. It also records the timed run of this file waiting an hour, 13:45 to 14:45 PST, for a grant
it never got, with other sessions' build and test grants on the machine, and being stopped by PID. So this file's run
at the base and the wrong program's run on the same tree are both INCONCLUSIVE, with no judge line printed. Both still
need one timed run each:

- this file at the base, where it should print `the merge base: 4746e2084… (git merge-base HEAD origin/main)` and
  read the lab at about 1.0;
- the first redraft's file, laid in for the run only, on the same tree, where the dispute expects its lab ratio well
  past 1.02 against `bb228c4b5`.

## Readings a reviewer may revisit

- **`origin/main` as the run finds it.** The suite doesn't fetch. A checkout whose `origin/main` is stale reads an
  older merge base; on the reference Mac in the local preflight it is fetched.
- **At the base the merge base is HEAD.** On main itself both sides are the same commit, so the lab reads about 1.0 and
  the step-0 reading about 0: that run shows the suite reads git, builds and times, not that #4291 holds.
- **`../4291/` isn't on main.** The run at the base laid `../4291/helpers.ts` in from `claude/issue-4291-limit-start`
  for the run only; it isn't committed with this folder.
