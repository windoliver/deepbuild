# Blind redraft B of #1805's AC5

Fresh tests for one criterion of issue #1805 (the behaviour kit), written blind at commit `c01f8d1ff2` (main's
`154fa80ff2` plus the first draft's tests in `tests/acceptance/1805/`) by a job that saw no implementation of #1805 and
looked for none. The first draft's `ac5-memory.test.ts` was not opened; these tests are written from the criterion.
The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- Issue #1805, whole, and its one comment (the owner's tracker note: this kit's sensing interface is
  `perceive.lib@1`, since `sense.lib@1` is #959's).
- `node scripts/design-section.mjs --issue 1805`: Logic: library interfaces; Logic: linked libraries; Logic:
  between-step services (physics.cast@1 at most 256 a step, a count over `max_per_step` traps `services` naming the
  service and the count); Check input: playtest.
- The first draft's `README.md` ("The surface": perceive.lib@1's exports, the sense form, agent and target records,
  the cap shared round robin, the memory's age and clearing, the planted `sense_asks_all`) and its helpers
  `helpers.ts`, `programs.ts`, `senses.ts`, `scenes.ts`, `sight.ts`, and `ac4-sight.test.ts` for how they are driven.
- `tests/acceptance/213/` (README, `helpers.ts`, `ac3-trap-fuel.test.ts`, `programs.ts`): the services block, the
  160-byte ray request, `deep-show run`'s `logic` call and its `services` trap `{item, step, kind, service, count}`.
- `crates/deep-logic/src/services.rs` and `world/world_impl.rs` (the count check after a step, before answering).

## Criterion

| ID | Criterion | Tests |
|---|---|---|
| `#1805.d5ddaf12` | Memory: a target lost at step 600 with `max_age` 180 steps keeps its last seen point through step 779 and has none at step 780; 64 agents with 4 targets each under a cap of 32 casts a step test every pair at least once in any 8 steps, and no step asks more than 32; a planted library that asks all 256 in one step traps `services`, naming the count | `memory-and-cap.test.ts` |

## Tests

All three run `deep-show run`'s `logic` call over a scene with one world (a single box 50 m below, never in a ray's
way), the item declaring `services: {"physics.cast@1": {"max_per_step": 32}}`, linking `behave.sense` (or the planted
library) by the first draft's `senseRun` and sense driver, with its sense form: radius 10 m, lose_radius 12 m,
half_angle 45°, `max_age` 180, eye height 0.

1. **The lost target.** One agent at (0, 1, 0), one target. The target walks from (4, 1, 0) along x at 0.005 m a step
   to step 499, rests at (6.5, 1, 0.25) from step 500, and from step 600 stands at (30, 1, 0). The agent faces +x
   through step 598 and −x from step 599, so step 598's ray is the last that sees it and step 599 asks none. Expects
   `seen` 1 at step 599 and 0 at step 600; from step 600 to 779 `sense_memory` returns age k − 600 with the point
   (6.5, 1, 0.25) (within 1e-9), the same whether a library takes the point at the ray's step or the step after; from
   step 780 to 800 it returns −1. A library that reports the live target, the first seen point, or keeps or drops the
   memory a step off fails.
2. **The cap.** 64 agents on an 8 × 8 grid at x = 0 (y 0.65–1.35, z −0.35–0.35, 0.1 m apart), all facing +x, and 4
   targets at (5, 1, −0.3 | −0.1 | 0.1 | 0.3), so all 256 pairs are within radius and the cone at every step; 40
   steps. Each step it reads the request count at `services_at` and `sense_step`'s return (both ≤ 32), decodes each
   request in the block (from = an agent's eye within 1e-9, from + dir × max = a target within 1e-6) to its pair, and
   expects every one of the 256 pairs among the requests of every window of 8 consecutive steps (steps 0–7 to 32–39).
   No step traps.
3. **The planted twin.** The same 64 × 4 scene linking `sense_asks_all`, 10 steps: the item's traps are exactly one
   `{kind: "services", service: "physics.cast@1", count: 256}`. The right library passes the same scene's cap with no
   trap (test 2).

## Surface beyond the first draft's

None. The tests use the first draft's surface as its README states it (exports, sense form, records, `services_at`
at 3 MiB, the request block copied into the driver's `req` array, `sense_memory`'s age counted from the step `seen`
first reads false and −1 once it reaches `max_age`) and #213's `logic` call and trap.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<worktree>/target NO_COLOR=1 DEEP_LEASE_WAIT=60 \
  node scripts/throttle.mjs build --wait 60 -- sh scripts/lease node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/1805-redraft-ac5b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1805-redraft-ac5b/tsconfig.json
```

It builds `deep-logic` (the first draft's `first_party` lookup and layout probe) and `deep-show` (#213's builds),
honoring `CARGO_TARGET_DIR`. `lane.json` keeps the folder alone.
