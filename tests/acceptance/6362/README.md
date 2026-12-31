# Acceptance tests for #6362: a start whose earlier worktree is gone

Written first, blind, from issue #6362 as of 2026-12-30 (scope, six criteria, proof), the design's Attempt and plan and
the base commit `50841cc862`, by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | Criterion, in short | File |
| --- | --- | --- | --- |
| AC1 | `#6362.aaf58018` | attempt 1 commits once and is killed, its folder deleted: attempt 2 starts in a new worktree on the same branch, holding that commit; a planted run that goes on with the recorded path fails, naming it | `gone-tree.test.ts` |
| AC2 | `#6362.60f4b000` | the same with the branch deleted too: attempt 2 starts from the default branch | `gone-tree.test.ts` |
| AC3 | `#6362.a329a633` | in both, the brief says the uncommitted work is gone; in a twin with the folder kept, attempt 2 goes on in it with its uncommitted files and the brief doesn't say so | `gone-tree.test.ts` |
| AC4 | `#6362.d2eba2a2` | a second worktree in the repo's list whose folder is missing is still listed afterwards; a planted run that prunes the whole list fails, naming it | `gone-tree.test.ts` |
| AC5 | `#6362.513c6648` | with the folder of all worktrees missing, no worktree is made and the issue's row names the reason | `no-worktrees-folder.test.ts` |
| AC6 | `#6362.3694cf03` | while one issue's folder is gone, the other issue starts in the same pass | `other-issue.test.ts` |

Each test's name is its criterion's ID and full text (`#6362.` and the first 8 hex digits of SHA-256 of the criterion's
text, white space collapsed, as `scripts/proof-change.mjs` computes it).

## What was read

- Issue #6362; the design's Attempt and plan; AGENTS.md.
- At the base: `packages/hub/src/work.ts` (`start`, `brief`, `failed`, the pass's catch around `start`), `starts.ts`
  (`runStart`, `begin`, `worktree`, `discard`, `treeOf`), `refused-starts.ts` and `plant.ts`.
- The suites `1332` (its `World`, its played agent and `mustFail`, imported by path) and `6357` (its shape, its README,
  its plants and how it reads a pass).

## The world

Every test runs in #1332's `World`: the real hub, a played forge on 127.0.0.1, played agents, a temp HOME under
`/tmp/dh1332-*`. The issue's #7 and #8 are the world's #100 and #101, since it numbers issues from #100. Every worktree a
test makes, deletes or finds missing is in that world's checkout and its `~/.deepbuild/worktrees/`.

- Attempt 1 is the played agent's `hang`: it writes an uncommitted `notes-100.txt` and hangs mid-turn. The played agents
  commit only as they finish, so while it hangs the test makes attempt 1's one commit in its worktree, on its branch
  (`src/kept-100.txt`). Attempt 2 is `gated`: it starts, records what it found and waits, so its worktree is read as it
  started.
- The folder goes as by hand: `rm -rf`, so the repo's list still holds its entry. It is deleted before the agent is
  killed, so no pass can start attempt 2 while the folder is still there. "The branch deleted too" is
  `git update-ref -d`, since git refuses `branch -D` on a branch a listed worktree holds.
- The second worktree of AC4 is made in the checkout's list before the run, as `/tmp/dh1332-*/unplugged-tree` on a
  branch `elsewhere`, and its folder is removed at once. It is in every `gone-tree.test.ts` run.
- One run of each state (folder gone, branch gone too, folder kept) is made once per file and read by every test that
  needs it; each planted run has its own world.

## Surfaces relied on

- `deep work "<scope>" --repo <checkout> --json`, `deep inbox answer`, and `deep work show --repo <checkout> --json`: one
  row an issue.
- The record's `work.attempt` (`step`, `issue`, `attempt`, `worktree`), `start.refused` (`issue`), `work.state`, and its
  asks.
- The played agent's own log of each start: its working folder, its branch, its launch number on the issue, the files it
  found, and its prompt, which is the brief the attempt starts from.
- `git worktree list --porcelain` and the branches of the hub's checkout.
- The hub's PID, as its ready line gives it, for AC6.

## How each criterion is read

- **AC1.** Attempt 2 must start within 5 minutes of the kill, be recorded as attempt 2 in the worktree it runs in, run in
  a folder that exists and isn't attempt 1's, be on attempt 1's branch, have attempt 1's commit in its history, and raise
  no ask besides the run's approval (scope). Its failure when it never starts names the recorded path in `~` form.
- **AC2.** The same start, then its worktree's HEAD is the checkout's `origin/main` and doesn't hold the deleted
  branch's commit.
- **AC3.** "Says the uncommitted work is gone": one sentence of the brief names uncommitted work (`uncommitted`, `not
  committed` or `never committed`) and says it is gone, lost, deleted, removed, missing or discarded. Read in both gone
  runs. In the twin the folder stays: attempt 2 runs in attempt 1's folder, finds `notes-100.txt` as attempt 1 wrote it,
  and no sentence of its brief says so.
- **AC4.** Once attempt 2 has started, `git worktree list --porcelain` still has `worktree <…>/unplugged-tree`.
- **AC5.** All of `~/.deepbuild/worktrees` is removed before attempt 1 is killed. Within 3 minutes #100's row must name
  that folder, `~/.deepbuild/worktrees` or its full path, and not only a worktree inside it (git's own error at the base
  names `~/.deepbuild/worktrees/checkout/<id>`). Then, 30 s on at least: the folder doesn't exist again, git lists no
  worktree under `~/.deepbuild` but attempt 1's, and no attempt 2 started.
- **AC6.** Two at a time, both issues' first attempts hang. The hub is stopped with SIGSTOP by its PID; #100's folder is
  deleted and both agents are killed; then the hub goes on with SIGCONT, so it sees both ends at once. #101's attempt 2
  must start within 5 minutes, and #100's next start must be handled (its attempt 2, or a refused start) with no
  `work.state` between the two: a pass records its rows once it has gone through the issues, as 6357 read it at the
  base.

## Plants

Each is a value of `DEEP_HUB_PLANT` the implementation adds to `packages/hub/src/plant.ts`. AC1 and AC4 name theirs; AC6
names none and holds at the base, so the third is this suite's own, as 6357 did for its AC3.

| Plant | What the planted hub does | Read by | Its failure names |
| --- | --- | --- | --- |
| `gone-tree-recorded-path` | goes on with the last attempt's recorded worktree path though its folder is gone, as the base does: git fails in it and the start is refused at every try | AC1 | the recorded path, `~/.deepbuild/worktrees/checkout/<id>` |
| `gone-tree-prunes-all` | does everything right, but clears the gone worktree's entry by pruning the repo's whole list (`git worktree prune`), so every entry whose folder is missing goes | AC4 | `unplugged-tree` |
| `gone-tree-ends-pass` | when an issue's last worktree is gone, lets the error out of the pass in every pass that tries that issue, so the issues after it don't start | AC6 | `#101 never started` |

AC2, AC3 and AC5 name no planted program: AC3's twin and the merge base are theirs.

## Run them

```sh
scripts/lease sh -c 'npm ci && npm run build --workspaces'
CARGO_INCREMENTAL=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6362 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6362/tsconfig.json
```

A helper that isn't built, a hub that won't start with a plant it doesn't list, or a played agent that never reaches the
middle of its turn reads BLOCKED, never a pass. Each world is removed at the end; processes are stopped by PID. Vitest
with `--root` leaves `node_modules/.vite/` here: delete it before committing.

## Not covered, because no criterion asks

The brief's naming of which of the two it starts from, and its never saying files were kept; #6357's wait when the folder
of all worktrees is missing; the record of the cleared entry; uncommitted files brought back.
