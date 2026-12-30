# #291 blind redraft after #6075: lock end and replay

A blind redraft of two of #291's acceptance criteria, written because the owner approved (2026-12-19, #6075) numbering an `actions` control's actions by name, in code-point order as canonical JSON sorts keys, never as a document writes them. It replaces `tests/acceptance/291/ac03-lock-end.test.ts` and `tests/acceptance/291/ac06-replay.test.ts`, which this job did not read.

## What was read

- The issue: `gh issue view 291`, its criteria 3 and 6 and their values.
- The design: docs/canvas-primitives.md "Control: actions, key repeat and gamepads" (its Values line, #6075) and "Control: actions: held actions and fine sticks". `node scripts/design-section.mjs --issue 291` printed `BLOCKED`, since #291 is closed, so the sections were read from docs/ directly.
- For surfaces only, at the base c94d26fb81: `tests/acceptance/291/helpers.ts`, `fixtures.ts`, `twins.json`, `lane.json`, `tsconfig.json`; deep-show's `run` calls (`deep_show`, `input`, `pointer_lock`, `track`, `logic`, `registries`) and `--planted`; the planted names in `crates/deep-show/src/input/actions.rs` and `crates/deep-canvas-input/src/module.rs`; the kit's `read_region` and `input` rules in `crates/deep-canvas-input/src/kit.rs` and `kit/game.rs`.
- Not read: the original suite's `*.test.ts`, its README, any branch, PR, diff or other draft.

## Criteria to tests

| Criterion | Test | Planted twin |
|---|---|---|
| AC3 #291.7cf6f769 | `ac03-lock-end.test.ts`: Esc at step 300 writes one lock end `{lock_end: "esc"}` with Esc's serial and nothing else for Esc (its key-up neither); the lock's release names cause `esc` and Esc's serial; the fixture logic's `paused` is 0 at step 299 and 1 from step 300 to 399, its `ticks` stop; fire, index 1, presses at step 200 and releases at step 330 with its key-up's serial | `router_writes_no_lock_end` fails with "still running at step 300"; `input_lock_end_without_serial` is refused at the seal by `control@1`'s `input` rule for `actions`, naming `lock_end`, where the real build's `actions` entry passes that rule |
| AC6 #291.56c66954 | `ac06-replay.test.ts`: the walk, contexts, lock and focus fixtures each give one track hash at 30, 60 and 120 frames a second; the `actions` kind's value fields are `tag` u32, u32, i32, i32, its read region 16 B with the fields' layout digest; the lock fixture's logic reads `[4, 0, 0, 0]` at step 300 and `[3, 1, 0, 0]` at step 330 | `actions_release_by_frames` gives the walk fixture another hash at 30 than at 120, naming walk's release entry |

## Fixtures

`fixtures.ts` holds the fixture logic (a wasm program that copies each entry's 16 B into `rules.read`, folds tags 0 and 3 into `rules.held` by action index, sets `rules.paused` on tag 4 and counts `rules.ticks` while not paused) and five documents. Each numbers its actions by name, wherever it writes them:

- walk: `walk` (0)
- contexts: written `up`, `north`; numbered `north` 0, `up` 1; contexts `walk: [north]`, `menu: [up]` picked by `rules.mode`, 1 from step 150
- lock: written `fire`, `close`; numbered `close` 0, `fire` 1; `look` with `lock_end`
- focus: written `fire`, `crouch`; numbered `crouch` 0, `fire` 1; with a point control `aim`
- other: walk's shape, shown in the second panel for the focus fixture

The replays put every gesture 12 ms before its step, between a 30 and a 120 frames-a-second vsync, so a release stamped by frames lands on different flicks at each rate while a correct one stays at its gesture.

## Surfaces

`deep-show run` (built with `cargo build --locked --bin deep-show`) with one scenario on stdin; `deep-show run --planted input_lock_end_without_serial` for the seal's refusal; scenario `planted` for `router_writes_no_lock_end` and `actions_release_by_frames`; scenario `displays[0].refresh_hz` for the frame rate.

## How to run

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/291-redraft-6075 --no-file-parallelism --testTimeout=600000 --hookTimeout=3600000
```

## The base run

NOT RUN: INCONCLUSIVE. See BASE-FAILURE.txt.
