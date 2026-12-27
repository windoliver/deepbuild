# Acceptance tests for #6269: a vehicle's wheels in the first frame

Written blind from issue #6269 as of December 22, 2026, and base commit `be0e43ff02`, by a job that never saw an
implementation; none existed, and no other worktree, branch or pull request was read. The implementer doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- The issue, live. It links no design section (`node scripts/design-section.mjs --issue 6269` prints none), so the
  text on Body `body@1`: vehicle in `docs/canvas-primitives.md` was read in its place: a wheel whose ray meets a shape
  touches it, its suspension's length the hit's distance less its radius; it settles g ÷ (2π × `hz`)² on level ground;
  a wheel's `pose` is its hub at its suspension's length, its `contact_count` 0 or 1.
- At the base, for surfaces and names: `crates/deep-physics-rapier/src/runner.rs`, `runner/timeline.rs`,
  `runner/posed.rs`; `packages/jobs/game/check/wasm.mjs`; `scripts/player-sets.mjs`, `scripts/player-wasm.mjs`,
  `crates/deep-player/web/dist/sets.json`; suites 172, 191, 251, 522 and 5985 for their helpers, which this one imports.

## The car

The issue's: 1,200 kg, four wheels of radius 0.35 m, `rest` 0.3 m, 2 Hz, on a level road whose top is y = 0. Its
springs hold it g ÷ (2π × 2)² = 0.06212 m above their rest length's place, so it stands with its body at
radius + rest − 0.06212 − `at`.y = 0.68788 m and every hub at its radius, 0.35 m. In the air it is a metre higher, and
every hub is at body + `at`.y − rest. Both are computed in `cars.ts`; neither is read from a run.

## The tests

| Criterion | File | Test | What fails it |
|---|---|---|---|
| AC1 `#6269.a9975739` | `ac1-first-frame` | the standing car | a hub whose heights at steps 0 and 1 are over 0.1 mm apart, or not 0.35 m within 0.1 mm at step 0; a wheel whose `contact_count` isn't 1 at step 0 |
| | | twin: the base commit's own runner | not caught by the same judge, or a hub that doesn't rise 62 mm from step 0 to step 1 |
| AC2 `#6269.7e307fa8` | `ac2-in-the-air` | the car a metre up | a hub not at its rest length within 0.1 mm at step 0; a `contact_count` not 0 |
| | | twin: the standing car, judged as one in the air | not caught |
| AC3 `#6269.3ccdcce5` | `ac3-one-pose` | bake, seek, restore | a seek to frame 0 that isn't from step 0, or one to frame 60 that isn't from the bake's checkpoint at step 60; a hub over 0.1 mm from the bake's at that step on any axis, or another `contact_count`; step 0's hubs not where the springs hold them |
| | | hashes | a standing, falling, driven or tyred car whose hashes of steps 1 to 240 aren't the base's in `base-hashes.json` |
| | | twin `spring_on_whole_mass` (`deep-physics --planted`) | the hashes still the base's |
| AC4 `#6269.3d25c24d` | `ac4-players` | every set in `sets.json` whose modules hold `physics` | `game2d` or `full` not among them; a laid `player_bg.wasm` that isn't the recorded one; in headless Chrome, a hub or a contact that AC1's judge refuses in the player's `probe()` at frames 0 and 1 |
| | | twin: the `game2d` player the base commit records (`c0cae9f976`) | not caught by the same judge, or a hub that doesn't rise 62 mm |

`twins.json` names each criterion's twins.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 15 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6269 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6269/tsconfig.json
```

The first three files build `deep-physics` once each through #191's helper. `ac4-players` builds nothing: it lays the
recorded sets with `node scripts/player-sets.mjs` and is `BLOCKED:` without Google Chrome. Both twins that read a past
commit take its files from git and are `BLOCKED:`, naming the fetch, where git doesn't hold them. `lane.json` runs the
folder alone.

## Choices beyond the contract

- "Today's hashes" were read on December 22, 2026 from `packages/jobs/game/check/game.wasm` as the base commit holds it:
  the base's `deep-physics` runner built for wasm32, called through `packages/jobs/game/check/wasm.mjs` with the worlds
  of `cars.ts`. The physics crates and `vendor/` don't differ between the commit that built it (`492e9d6718`) and the
  base. They weren't read from a native build, because no build grant came; the design holds the two to the same hashes
  (#1983). `base-hashes.json` keeps, for each car, the SHA-256 of the hashes of steps 1 to 240 joined by newlines, and
  the hash of step 1 and of every 60th step to name where a run leaves the base.
- Step 0's hash isn't kept: the criterion keeps step 1's and later, and a wheel's touch is part of a step's state.
- A bake keeps no checkpoint of step 0. "A restore of its checkpoint" is the seek to frame 60, which restores the
  checkpoint of step 60 and takes no step, so its hubs are read from the restored state alone.
- The driven and tyred cars take `drive` 4,000 N from step 1, `steer` 12° from step 40, and `brake` 6,000 N with no drive
  from step 150.
- The player is read through its own page API (`Player`, `add_file`, `load`, `frame`, `probe`), with each wheel's `pose`
  and `contact_count` bound to an item. Nothing is drawn, so it needs no WebGPU.

## Not tested

- `figure`, the set without `physics`.
- A car on a slope or half over an edge: no criterion names one.
