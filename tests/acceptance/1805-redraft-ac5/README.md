# Blind redraft of #1805's AC5

Fresh tests for one criterion of #1805 (the behaviour kit, `behave@1.0.0`), written blind from the issue, the design
sections it links and commit `c01f8d1ff2` (main's `154fa80ff2` plus the first draft's tests in `../1805/`). No
implementation of #1805 existed or was looked for. The first draft's `ac5-memory.test.ts` was not opened; these tests
are written from the criterion, on the first draft's surface.

## What was read

- `gh issue view 1805 --repo windoliver/deepbuild --comments`, whole, and the owner's facts: `sense.lib@1` is #959's,
  so this kit's sensing interface is `perceive.lib@1`; the library keeps the name `behave.sense`; the pack is
  first-party, `packs/behave-1.0.0`, held in `deep-logic`'s binary and listed by `first_party`.
- `node scripts/design-section.mjs --issue 1805`: Logic: library interfaces; Logic: linked libraries; Logic:
  between-step services (physics.cast@1, `max_per_step`, the `services {service, count}` trap); Check input: playtest.
- `../1805/README.md` ("The surface": perceive.lib@1's exports, the sense form, agent and target records, the round
  robin under the cap, the memory and its age, the planted `sense_asks_all`), and its `helpers.ts`, `programs.ts`,
  `senses.ts`, `sight.ts`, `scenes.ts`, `ac4-sight.test.ts`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
- `../213/README.md` and `helpers.ts` (the services block: a u32 count, then 160-byte ray requests with `max` at +16,
  `from` at +24, `dir` at +48; `deep-show run`'s `logic` call; traps with `item`, `kind`, `service`, `count`; a trapped
  item stops and the steps go on being listed), `ac3-trap-fuel.test.ts` (how a trap is read).

## Criterion

| ID | Criterion | File |
|---|---|---|
| `#1805.d5ddaf12` | Memory: a target lost at step 600 with `max_age` 180 steps keeps its last seen point through step 779 and has none at step 780; 64 agents with 4 targets each under a cap of 32 casts a step test every pair at least once in any 8 steps, and no step asks more than 32; a planted library that asks all 256 in one step traps `services`, naming the count | `ac5-memory-cap.test.ts` |

## Tests

All three run `deep-show run`'s `logic` call over a scene whose one world, `level`, holds only the first draft's far
post (50 m below, off every ray), through `../1805/senses.ts`' `senseRun`: the first draft's sense driver linking
`behave.sense` (or the planted library) with `services: {"physics.cast@1": {"max_per_step": 32}}`, the first draft's
sense form (radius 10 m, lose_radius 12 m, half_angle 45°, `max_age` 180 steps, eye height 0).

| Test | Scene | Expects |
|---|---|---|
| a target lost at step 600 … none at step 780 | one agent at (0, 1, 0) facing +x and one target standing at (5.5, 1, 0.75) (5.55 m, 7.8° off the facing) through step 599; from step 599 the agent faces −x, so step 599 asks nothing for the pair; from step 600 the target walks off along +x at 1/64 m a step, so its current point is never the remembered one; 800 steps | `seen` 1 at step 599 and 0 at step 600 (the loss); `seen` 0 from 600 to 799; at each step 600–779 `sense_memory`'s age is k − 600 and its point is exactly (5.5, 1, 0.75); at each step 780–799 it answers −1 (none) |
| 64 agents with 4 targets each … no more than 32 | 64 agents on a 5 m ring at y 1, each facing the ring's middle, and 4 targets at (±0.5, 1, ±0.5): every pair within 5.71 m and 9.5° of its agent's facing (asserted first); one frame held for 40 steps | each step's request count in the physics.cast@1 block is at most 32; each request is a ray whose `from` is an agent's eye and whose `from + dir × max` is a target; for every 8 consecutive steps from 0–7 to 32–39 the requests cover all 256 pairs |
| a planted library that asks all 256 in one step traps `services`, naming the count | the same crowd, linking `sense_asks_all`; 4 steps | the item's traps are exactly one, `{kind: "services", service: "physics.cast@1", count: 256}` |

Wrong programs each fails: a memory that clears at the loss, at `max_age` + 1 or never; one that answers the target's
current point; a cap that restarts at pair 0 each step (pairs 32–255 never asked) or skips pairs; a step that asks
past 32 (the run traps, and the no-trap check fails); a planted library that clamps, drops its requests or traps
naming another count.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=$PWD/target NO_COLOR=1 DEEP_LEASE_WAIT=60 \
  node scripts/throttle.mjs build --wait 60 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1805-redraft-ac5 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1805-redraft-ac5/tsconfig.json
```

The file builds `deep-show` (#213's `useBuilds`) and `deep-logic` (#190's `logicBin`, for `first_party`), honoring
`CARGO_TARGET_DIR`. `lane.json` keeps the folder alone.

## Surface added beyond the first draft's

None. The tests read only what the first draft's sense driver already writes (`seen`, `age`, `mem`, `count`, `req`)
and #213's trap fields. Readings fixed here: "lost at step 600" is the step `seen` first reads false, which the
surface's age counts from (0 there), so the age at step k is k − 600 and the memory clears at 780 when it reaches 180;
"casts a step test every pair" is read from the requests the library writes into the physics.cast@1 block, each
matched to its pair by its ray; "naming the count" is the trap's `count`.
