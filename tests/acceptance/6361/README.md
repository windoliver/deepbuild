# Acceptance tests for #6361: a work run fetches main before a first start

Written first, blind, from issue #6361 as of 2026-12-30 (scope, five criteria, proof; no comments), the design's
Attempt and plan and Sessions that know about each other, and the base commit `11c41db6ef`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). Nothing here was run when it was written: the Spark run reads the suite.

| AC | ID | Criterion, in short | File | Wrong program |
| --- | --- | --- | --- | --- |
| AC1 | `#6361.dea818fb` | forge's main one commit ahead of the checkout's `origin/main`: #100's `start.started` names the forge's commit as `base` | `base.test.ts` | twin `run-skips-fetch`; the merge base |
| AC2 | `#6361.78baf751` | the checkout's HEAD, index, files, local branches and stash read the same before and after, by digest | `checkout.test.ts` | twin `run-pulls` |
| AC3 | `#6361.7eb170ff` | three starts in one pass cost one fetch; passes that start nothing, 6 minutes on, fetch nothing, by the forge's log | `one-fetch.test.ts` | the merge base (no fetch) |
| AC4 | `#6361.741578e5` | the forge refuses the fetch: no worktree, no attempt, the row names the reason and the next try; once it answers, attempt 1 on the new head | `refused.test.ts` | the merge base (starts at once, on the stale main) |
| AC5 | `#6361.9a97e00d` | nothing new to fetch: the fetch a start adds takes under 2 s | `budget.test.ts` | the merge base (no fetch to measure) |

Each test's name is its criterion's ID and full text.

## The world

#6357's `SteppedRun` over #1332's `World`: the real hub with a stepped clock, a played forge on 127.0.0.1, played agents
(each issue `gated`, so no agent runs git and nothing lands), a temp HOME. `openRun` in `helpers.ts` adds one thing: a
`Door`, the forge's git front door, which forwards git over HTTP to the forge, logs every call with its time, path and
status, and answers `503` to `git-upload-pack` while `refuse` is set. The checkout's `origin` is pointed at it before the
run is raised, so every fetch the hub makes is in the forge's own log; maya's own pushes go to the forge directly and
are not. A fetch is one `GET .../info/refs?service=git-upload-pack` answered 200. Main moves on by a commit pushed to the
forge from the world's `work` clone.

## Readings

- **#7 is #100.** The played forge numbers issues from #100 (`World` refuses any other number), so the issue the
  criteria call #7 is #100 here. This is the one deviation from the issue's values.
- **AC2.** HEAD is the symbolic ref and its commit; the index is `git ls-files --stage`; the files are every path under
  the checkout but `.git`, with its bytes' SHA-256; the local branches are `refs/heads` without `refs/heads/deep/`, the
  branches the run's own worktrees are made on; the stash is `refs/stash`'s reflog. The checkout holds a local branch, a
  stash entry, a staged file, an edited tracked file and an untracked file. "After" is read once a pass has read the
  forge after #100's `start.started`. `refs/remotes/origin/main` is not read: the fetch moves it by design.
- **AC3.** Every fetch since the door opened counts, the run's raising included. "Starts nothing" is read after the
  hub's clock steps 6 minutes, past the 5 minutes a fetch serves, and one more pass.
- **AC4.** The reason is any of `fetch`, `503` or `unavailable` in the row; the next try is read as #6357 reads it
  (`timesIn`, from 2 minutes before to 6 minutes after the hub's clock). The new head is a second commit pushed while the
  forge refused.
- **AC5.** The merge base doesn't fetch, so what a start takes longer than on the merge base is read as the fetch the
  start adds: from the first `git-upload-pack` call reaching the forge to the end of the last one before
  `start.started`. It doesn't count git's own start-up or the hub's bookkeeping around the fetch. Over budget at a
  1-minute load at or above the cores reads INCONCLUSIVE (#1332's `withinBudget`). Off macOS it reads INCONCLUSIVE; the
  test doesn't check the machine's model, so where it counts as the reference Mac's is the lane's to say.

## Twins

Line form (`tests/acceptance/1832/README.md`, The line form), each `find` written against the base's file.

| Twin | What it does | Read by |
| --- | --- | --- |
| `run-skips-fetch` | every `git fetch` through the hub's git helpers in `starts.ts` (`exec`), `work.ts` (`git`) and `landing.ts` (`git`) answers success and runs nothing | AC1: fails naming the stale and the forge's commit |
| `run-pulls` | just before a first attempt's worktree is made, fast-forwards the checkout's current branch to the base the start reads | AC2: fails naming HEAD, index, files and local branches |

`run-skips-fetch` catches a fetch made through those three helpers. A fetch made through a new helper elsewhere would
leave the twin applied but the fetch made, and AC1 would pass on it: that reads as a twin to redraft, never a pass.

## Run them

```sh
scripts/lease sh -c 'npm ci && npm run build --workspaces'
CARGO_INCREMENTAL=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6361 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6361/tsconfig.json
```

No `BASE-FAILURE.txt` yet: this job runs nothing. A helper that isn't built, or a hub that won't start, reads BLOCKED.

## Not covered, because no criterion asks

A next attempt staying on its own worktree, a repo with no remote, the 5-minute window by itself, and a start from the
box or `deep start`.
