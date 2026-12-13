# Blind redraft B of #1805's AC3 and AC8

Fresh acceptance tests for two of #1805's criteria, written blind at commit `c01f8d1ff2` (main's `154fa80ff2` plus the
first draft's tests in `../1805/`) by a job that never saw an implementation; none existed. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #1805, whole, and its one comment: `sense.lib@1` is #959's, so this kit's sensing interface is
  **`perceive.lib@1`** wherever the issue says `sense.lib@1`. The library `behave.sense` and the check `sense.agree`
  keep their names.
- `node scripts/design-section.mjs --issue 1805`: Logic: library interfaces, Logic: linked libraries, Logic:
  between-step services, Check input: playtest.
- The first draft's `README.md` ("The surface") and its helpers `helpers.ts`, `programs.ts`, `trees.ts`, `sight.ts`,
  `senses.ts`, `scenes.ts`, `drives.ts`. Not its `ac3-hosts.test.ts` or `ac8-checks.test.ts`.
- `../925/` (`ac1-hosts.test.ts`: hosts), `../190/helpers.ts` (bake, `web_plan`, `onLinux`, `inChrome`),
  `../532/ac01-flock-determinism.test.ts` (restores against a straight run), `../1051/kit.test.ts` (`deep_kinds`
  paging), `../213/helpers.ts` (`deep-show run` scenarios).
- `crates/deep-logic/src/` for surfaces only: `lib.rs` (`bake`'s `restores` `{from, steps}` and its reply's
  `restores[].{from, checkpoints, steps}`; `web_plan` passing `restores` to the web runner), `piece/checks.rs`
  (`checkpoint: {every, budget}`, default every 60 steps and a 64 MiB ring), `world/world_impl.rs` (a restore needs the
  ring to hold the checkpoint), `judge.rs`, `web/logic.mjs` (the web runner's restores).

## Criteria

| ID | Criterion (start) | File |
|---|---|---|
| `#1805.c3073d8d` | 64 agents on one 40-node tree, run 3,600 steps, restored from each checkpoint and run on … | `ac3-restores-hosts.test.ts` |
| `#1805.2d06bcd5` | A fixture piece whose 9-node tree has one guard reading an array nothing sets … | `ac8-reach-agree-kinds.test.ts` |

## Tests

### `ac3-restores-hosts.test.ts`

One piece (`hosts.ts`): item `crowd` links `behave.tree` (`lib:bt@1`) and steps 64 agents at 60 Hz on this job's own
40-node tree (`patrolCrowdTree`: a selector over guards, sequences, parallels, cooldowns and waits whose seconds are
whole steps at 60 Hz). Each step its driver fills every agent's board from a hash of the seed, the agent, the step and
the slot: flags 0–5 held for 37-step blocks, leaf answers 0–15 drawn each step; calls `bt_step`; and copies each
agent's `stamp` from bt.state@1 (`s + 288 + 2064 × agent + 4`) into the write array `stamp`. The item keeps a checkpoint
every 60 steps in a 256 MiB ring, so the ring holds all 61. One `bake` of 3,600 steps carries a restore from each
checkpoint 0, 60, …, 3,540, each run on 600 steps (or to step 3,600).

| Test | Expects |
|---|---|
| on this machine … restored from each checkpoint and run on give the straight run's full-state and step hashes | the tree has 40 nodes; `bt_init` returns 0; 3,600 step records; checkpoints at 0, 60, …, 3,600 with 61 distinct full-state hashes; at every step the 64 stamps are agent 0's plus the agent ID and agent 0's rises by 64 a step (agent ID order); every restore's checkpoints and step hashes equal the straight run's over its span |
| Linux x86_64 and headless Chrome give this machine's … and this machine is macOS arm64 | `web_plan` with the same restores run in headless Chrome, and the same `bake` in a linux/amd64 container (`uname` Linux x86_64), each give restores equal to their straight run and the same checkpoints, step hashes and restores as this machine, line for line; a missing host, or this machine not macOS arm64, ends `BLOCKED:` after comparing what ran |
| a planted library that visits agents in hash-map order fails, naming the first step that differs | the same piece linking `bt_hash_order` (`lib:bt_hash_order`): the stamps leave agent ID order at some step; that step is the first whose step hash differs from behave.tree's run, and the failure names it (`step N: agent a was ticked …`); its full-state hashes part from behave.tree's at a checkpoint after it |

### `ac8-reach-agree-kinds.test.ts`

| Test | Expects |
|---|---|
| a fixture piece whose 9-node tree has one guard reading an array nothing sets fails behave.reach over 20 seeded runs … | `sentryTree(true)`: selector(cooldown 1 s → leaf 0, guard flag 3 → sequence(leaf 1, wait 0.2 s), guard flag 9 → leaf 2), 9 nodes, the guard on flag 9 node 3 and its leaf node 6. 4 agents, 180 steps, flag 3 and every leaf answer hashed by seed, nothing ever sets flag 9. `judge` with `{"behave.reach": {"runs": 20, "seed": 18052}}`: `runs` 20, `FAIL`, fails naming nodes exactly [3, 6]. Without the guard (7 nodes): `PASS`, no fails |
| a fixture whose fire leaf is chosen at a target behind a wall fails sense.agree, naming the agent and the step … | `shooterTree`: selector(guard flag 4 → fire leaf 7 `needs: seen`, sequence(leaf 5, wait 0.25 s), leaf 2); the fire leaf is node 4. Agent 0 at (0, 1, 0) and agent 1 at (0, 1, 20), both facing +x, aim at targets (6, 1, 0) and (6, 1, 20); flag 4 rises for both at step 45. A wall 3 m tall (x 2.9–3.1, y 0–3, z 18–22) stands between agent 1 and its target. `judge` with `{"sense.agree": {}}` over 120 steps: `FAIL`, every fail names agent 1, the first `{agent 1, step 45, target 1, node 4}`. With only a post 40 m below the floor: `PASS`, no fails |
| deep_kinds lists bt@1, perceive.lib@1, bt.tree@1, behave.reach and sense.agree | `deep-show run`'s `deep_kinds` `list`, paged: `bt@1` and `perceive.lib@1` in `lib.interface@1`, `bt.tree@1` in `data.layout@1`, `behave.reach` and `sense.agree` in `check.kind.doc@1` |

The criterion's twins: AC3's is `bt_hash_order`; AC8's are the fixtures themselves (the unset guard, the shot through
the wall), each judged beside the same piece without its fault, which must pass.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target NO_COLOR=1 DEEP_LEASE_WAIT=60 \
  node scripts/throttle.mjs build --wait 60 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1805-redraft-b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1805-redraft-b/tsconfig.json
```

Both files build `deep-logic` (#190's helpers); `ac8` also builds `deep-show` (#213's `useBuilds(['show'])`).
`ac3` builds `deep-logic` for linux/amd64 in Docker (it pulls nothing) and starts headless Chrome (`CHROME_BIN` or the
usual paths). `lane.json` keeps the folder alone.

## Surface beyond the first draft's

All calls, layouts, names and planted libraries are the first draft's ("The surface"). This redraft adds only what
the issue and the base already define, used as the base implements it:

- The item param `checkpoint: {every: 60, budget: 268435456}` (`piece/checks.rs`), so the ring keeps all 61
  checkpoints and each can be restored.
- `bake`'s and `web_plan`'s `restores: [{from, steps}]` and the reply's `restores[].{from, checkpoints, steps}`.
- Its own driver (`hosts.ts`, `crowdProgram`) reading `stamp` from bt.state@1 at the first draft's documented offset.
- The reading of "entered" for a guard the first draft gives (only when it passes into its child) means the leaf under
  the unset guard is never entered either; behave.reach's "a fail for every node no run entered" then names both.
