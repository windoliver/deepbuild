# Blind redraft A of #1805's AC3 and AC8

Fresh tests for two criteria of issue #1805 (the behaviour kit, `behave@1`), written blind at commit `c01f8d1ff2`
(main's `154fa80ff2` plus the first draft's tests in `tests/acceptance/1805/`). No implementation of #1805 existed or
was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #1805 whole, with its one comment: `sense.lib@1` is #959's, so this kit's sensing interface is
  **`perceive.lib@1`**; `behave.sense` and `sense.agree` keep their names. The owner's facts: the pack is first-party,
  `packs/behave-1.0.0` (`behave@1.0.0`), held in `deep-logic`'s binary and listed by `first_party`.
- `node scripts/design-section.mjs --issue 1805`: Logic: library interfaces, linked libraries, between-step services,
  Check input: playtest.
- The first draft's `README.md` ("The surface") and helpers `helpers.ts`, `programs.ts`, `trees.ts`, `sight.ts`,
  `scenes.ts`, `drives.ts`, `senses.ts` (head). Not its `ac3-hosts.test.ts` or `ac8-checks.test.ts`.
- `tests/acceptance/925/ac1-hosts.test.ts` and `190/helpers.ts` (hosts, bake, `web_plan`, Chrome), `213/helpers.ts`
  (deep-show builds, `runShow`, `scenario`), `531/README.md` (checkpoints and restores), `1051/kit.test.ts`
  (`deep_kinds` paging), and for surfaces only `crates/deep-logic/src/lib.rs` (`bake`'s `restores` and `arrays`,
  `web_plan` passing `restores`), `world.rs` (step hash over globals and arrays; full-state hash over memory too),
  `world/world_impl.rs` and `piece/checks.rs` (checkpoint `every` default 60, ring `budget` default 64 MiB, thinned
  past it), `web/logic.mjs` (restores in the web runner), `crates/deep-show/src/kinds.rs` (listing rows).

## Criteria

| ID | Criterion (start) | File |
|---|---|---|
| `#1805.c3073d8d` | 64 agents on one 40-node tree, run 3,600 steps, restored from each checkpoint … | `ac3-restores.test.ts` |
| `#1805.2d06bcd5` | A fixture piece whose 9-node tree has one guard reading an array nothing sets … | `ac8-checks.test.ts` |

## Tests

| Test | Asserts |
|---|---|
| AC3: on this machine, restored from each checkpoint | 64 agents on `wideTree()` (40 nodes, every node kind, depth 5) at 60 Hz, board flags and leaf answers drawn by hash of seed, agent, step and index; `bt_init` returns 0, `bt_step` returns 64 every step; checkpoints at 0, 300, …, 3,600; a restore from each of 0 to 3,300 run to step 3,600 gives the straight run's full-state hash at every checkpoint and its step hash at every step |
| AC3: Linux x86_64 and headless Chrome | the same bake on Linux x86_64 (Docker, linux/amd64) and the web runner's bake of `web_plan`'s request in headless Chrome give this machine's straight and restored full-state and step hashes; off a macOS arm64 machine it ends `BLOCKED` after comparing |
| AC3 twin: hash-map order | the same piece linking `bt_hash_order`: behave.tree's per-agent stamps are agent ID order at every step; the twin's step hashes first differ from behave.tree's at a step, named in the verdict, which is the first step its stamps are not agent ID order; its full-state hash differs at the next checkpoint |
| AC8: behave.reach | a 9-node tree (parallel over a selector of guard(0)→leaf, guard(5)→leaf, wait, and a cooldown→leaf), flag 5 never set, 2 agents, 300 steps: `judge` `behave.reach {runs: 20, seed: 1805}` is FAIL with `runs` 20 naming exactly node 4 (the guard) and node 8 (the leaf only it leads to), tree 0; with the guard taken out (its leaf in its place, 8 nodes) PASS with no fails |
| AC8: sense.agree | 3 agents at (0, 1, 20a) facing +x, each aiming at its target at (6, 1, 20a); a 3 m-high screen (x 2.8–3.2, z 38.5–41.5) hides agent 2's; the fire leaf (`needs: seen`) is chosen from step 30: `sense.agree` is FAIL, naming agent 2 only, its first fail at step 30, target 2, node 4 |
| AC8: deep_kinds | `deep-show run`'s `deep_kinds` `list`, paged, holds `bt@1` and `perceive.lib@1` in `lib.interface@1`, `bt.tree@1` in `data.layout@1`, and `behave.reach` and `sense.agree` in `check.kind.doc@1`, each once |

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=target NO_COLOR=1 DEEP_LEASE_WAIT=60 \
  node scripts/throttle.mjs build --wait 60 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1805-redraft-a --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1805-redraft-a/tsconfig.json
```

Both files build `deep-logic` and #416's assembler; `ac8-checks.test.ts` also builds `deep-show`. The hosts test builds
`deep-logic` for linux/amd64 in Docker (it pulls nothing) and starts headless Chrome (`CHROME_BIN` or the usual
paths); a missing host is `BLOCKED`, never a pass.

## Surface beyond the first draft's

Everything is the first draft's surface (README: The surface), imported from `../1805/`. This redraft adds only test
side code and two uses of the base's own fields:

- `stamped.ts`: its own driver over `bt@1`'s `bt_init` and `bt_step` that, after each `bt_step`, copies each agent's
  `stamp` from bt.state@1 (state at 8 MiB, 32-byte head, 256 bytes `entered`, 2,064 bytes an agent, `stamp` at +4)
  into a write array, so the step hash covers tick order and the test reads it. The leaf output goes to scratch memory.
- The item sets `checkpoint: {every: 300, budget: 268435456}`: the base's `every` (60 by default) chooses the
  checkpoints, and its ring budget (64 MiB by default, thinned past it, so an early checkpoint could no longer be
  restored) is raised to hold all 13 checkpoints of a 16 MiB item. `bake` takes `arrays` to keep the replies small.
