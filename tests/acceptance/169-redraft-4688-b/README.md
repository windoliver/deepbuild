# #169's walkthrough budgets, redrafted blind for #4688: second draft

Criterion `#169.e6c2fc38`: on the reference Mac in the local preflight, compared with the merge base, the 24-state walkthrough (3 s states, about 120 edges of 1 s) exports at 1080p30 in under 4 minutes and under 250 MB, and the player is under 100 KB.

Written blind at `4b55707fe`, without opening any other `tests/acceptance/169*` folder.

## What was read

- Issue #169's body and issue #4688's body.
- Design, by hand (`design-section.mjs --issue 169` refuses a closed issue): `docs/canvas-primitives.md` Export, Export: playable page (its Cost line: the 24-state walkthrough renders about 3 minutes of frames and writes under 250 MB), Export: web player, Logic: checkpoints and bake; `docs/technical-design.md` Films and figures on the canvas; #4688's How we know version 0 works.
- `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/1832/README.md` (line twins).
- Code at the base: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`, `validateBudgets`), `scripts/budget-tasks.mjs`, `scripts/loads-lint.mjs`, `scripts/lease`, `scripts/lanes-lists.mjs` (lane.json), `benchmarks/page.mjs` and `benchmarks/tasks/0148-page-export.json` (the perf lane's task for this criterion, and the `deep-show run` scenario shape), `crates/deep-show/src/export/page.rs`, `crates/deep-canvas-export/src/page/list.rs` and `write.rs`, the follow and transport parsing in `crates/deep-canvas-motion/src/doc.rs` and `doc/channel_of.rs`.
- For conventions only: `tests/acceptance/3502-redraft-4688/`, `tests/acceptance/157/budgets.test.ts`, `tests/acceptance/501/helpers.ts`.

## How to run

```
npx vitest run tests/acceptance/169-redraft-4688-b/
```

It runs alone (`lane.json`): it times exports and uses the GPU. Each export test builds `cargo build --locked --release -p deep-show --bin deep-show` under `scripts/lease` and runs `deep-show run` on the walkthrough's scenario.

## Tests

| File | Test | Where it decides |
|---|---|---|
| `sizes.test.ts` | the perf lane has a task whose `criteria` name `#169.e6c2fc38`, and `benchmarks/budgets.json` is valid against the merge base's (`validateBudgets`), so the preflight compares the page export with the merge base's | any machine, untimed |
| `sizes.test.ts` | one 1080p30 export of the walkthrough: 24 states, at least 120 edges, frame rate 30/1, the page folder under 250,000,000 bytes, `player/` under 100,000 bytes | any Mac with a GPU |
| `timing.test.ts` | a warm-up and five exports, each timed from outside around the `deep-show run` process, judged by `judgeLimit` against 240 s with each run's `idle` (`idleMark` before, `idleSince` after) | a fit reference Mac |

Timing verdicts: FAIL and BLOCKED fail. INCONCLUSIVE fails on a fit reference Mac where every run left at least 1,000 thousandths of a core idle, since then the judge read something else; otherwise it is a skip whose message starts `INCONCLUSIVE`. Off a fit reference Mac it skips before any build.

## The walkthrough

`helpers.ts` builds it at 1920 × 1080: a `stages` control of four stages, an `explode` toggle, and a `finish` choice driving a three-option variant set. The transport is 3 s with `loop: wrap` and a keyed opacity channel cycling over it, so every state rests as a 3 s loop. The toggle and the stages control each drive a follow with a 1 s transition, so their edges are 1 s clips.

## Twins (`twins.json`)

- `decides-by-load`: `judgeLimit` reads the load instead of `idle`. `timing.test.ts` plants `os.loadavg` at 4 × cores + 4 before `benchmark.mjs` loads and passes those loads, so under the twin every run reads loaded and the verdict is INCONCLUSIVE, which fails on a fit reference Mac with idle cores. The real load is printed beside.
- `player-past-100kb`: the page writes `player/player.js` padded by 100,000 bytes, so the size test fails on the player.
- `perf-task-drops-criterion`: the perf lane's `page-export` task names no criterion, so the merge-base comparison test fails. Checked here: applied by hand, that test failed at its first assertion. Restored after.

## Readings where the issue leaves a choice, and deviations

- 250 MB is 250,000,000 bytes and 100 KB is 100,000 bytes, the stricter readings. "The player" is the `player/` folder the export writes (the fixed player and nothing else, per the design).
- The export time is the `deep-show run` process's wall time, measured by the test, so it includes startup. It bounds the export from above, and the receipt's own `timing.wall` is not trusted.
- **Edges.** The listing gives each state 3 + 1 + 2 moves, so 144 edges. A `choice` control can't drive a follow, so the 48 finish edges land at once with no clip. That leaves 96 edges of 1 s, where the criterion says about 120. The test asserts at least 120 edges and doesn't check each edge's span.
- "Compared with the merge base" is the perf lane's task, as the merge-base test reads it. The suite doesn't build or time the merge base itself.

## Not run here

Only `tsc` and the untimed merge-base test ran on this Mac (the shared Mac takes no timed, GPU or export runs outside its queue). The walkthrough fixture has not been exported, so it is unproven that it compiles and lists 24 states. The release build and the seven exports share one vitest call. If an export takes near its 4 minutes, they may pass the lane's 20-minute cap.
