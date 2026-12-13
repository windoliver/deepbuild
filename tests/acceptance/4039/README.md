# Acceptance tests for #4039: filtered incremental physics rollback checkpoints

Written first, blind, from issue #4039 (its Scope, Fields, Design line, four acceptance criteria, Proof and Oracle
lines), the design sections `node scripts/design-section.mjs --issue 4039` prints, and the base commit `ec3024330`
("Merge pull request #5111"), by a job that never saw an implementation. No other worktree, branch, pull request or
stash was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue (`gh issue view 4039 --repo windoliver/deepbuild`). Its parent #4024, epic #3952 and dependencies #551 and
  #520 for scope only, through their suites at the base.
- The design: canvas-primitives.md, Net: rollback and Carried state; for the world's fields, World and backend
  `physics.world@1`, Body `body@1`, Input track entries, Occurrence list (`wake`, `rest`) and Checkpoint ring.
- The Oracle page `doneright/oracles/issues/4039.md` (branch `doneright` of DeepBuildAI/deepbuild): an upstream
  engine's state recorder, with a filter that skips static and sleeping bodies, and its save/restore tests cover
  criteria 1 and 2. That lane is another job's; nothing here stands in for it.
- AGENTS.md, CONTRIBUTING.md, and for surfaces: `tests/acceptance/551` (README, helpers, fixtures, ac2, ac6),
  `tests/acceptance/3985` (README, helpers, lane.json, BASE-FAILURE.txt), `tests/acceptance/549/helpers.ts`;
  `crates/deep-show/src/net.rs` (`match` and its fields), `crates/deep-play/src/net_worlds.rs` (a match's worlds and
  their rollback ring), `crates/deep-physics-rapier/src/runner/net.rs` (a live world's checkpoint, restore and deep
  hash), `crates/deep-net/src/window.rs` (net.budget's `snapshot_bytes_per_s`), `crates/deep-net/src/copy.rs` (when a
  copy takes its hashes), `crates/deep-physics-rapier/src/occurrences.rs` (the `wake` row), `scripts/proof-change.mjs`
  (`criterionId`).

Code was read only to learn the surfaces. Every expected value comes from the issue and the design.

## The world (`fixtures.ts`)

`yardDoc()` is #551's paddle piece (`pieceDoc`: the logic item `rules`, the net item `match` with 2 players, 60 Hz,
delay 2, window 8) with its world `court` replaced by a 4,000-body world at 120 Hz with no gravity:

| Bodies | How many | State |
|---|---|---|
| `spinner_000` … `spinner_199` | 200 | dynamic, `sleep: false`, turning 90°/s about Y, 3 m apart: the active bodies |
| `fixed_0000` … `fixed_1999` | 2,000 | static |
| `idle_0000` … `idle_1748` | 1,749 | dynamic, at rest and apart, so asleep after the sleep time |
| `drift_1_0` … `drift_1_9`, `drift_2_0` … `drift_2_9` | 20 | dynamic, linear damping 2/s; input `nudge_<p>` launches player p's ten at `vec3(0, paddle<p>, 0)` m/s, so they wake, slow and sleep again |
| `wall_00` … `wall_29` | 30 | dynamic 1 m cubes in a 6 × 5 grid at x = 5, 1.05 m apart, asleep: the bodies the projectile strikes |
| `plate` | 1 | dynamic, a 0.5 × 6 × 7 m plate at x = 3.25, asleep; input `fire` (control `serve`) launches it from its pose at 12 m/s toward the wall, so its face meets all 30 cubes in one world step |

So with no entry, from step 300 (5 s, past the sleep time) on, 200 bodies are active and 3,800 static or asleep.

## The surface under test

All calls go through `deep-show run` (#393's scenario, built by #549's `scenario`), each file building `deep-show`
(`full`) with #549's `useBuilds`. `match`, `relay.deliver`, `relay.back`, `ring: "full"`, `replay`, a copy's
`hashes`, `rollbacks`, `rolled_back` and `occurrences` are the base's (#549, #551). Added here, and the implementer
builds them exactly or takes a dispute to a blind redraft:

| Field | What | Whose |
|---|---|---|
| copy report `rollback_checkpoints: [{world, step, bytes, save_ms, active_bodies, state_changes, active_contacts, dirty_constraints}]` | one row for each physics rollback checkpoint the copy saved, in the order saved (a replaced step saved again adds a row): the world, the match step it is saved at, its size in bytes, the time the save took in ms, and how many active bodies, wake or sleep changes since the prior step, active contacts and dirty constraints it records | the issue's snapshot `{step, active_bodies, state_changes, active_contacts, dirty_constraints}`, reported as counts; `world`, `bytes`, `save_ms` and the row this job's |
| `ring: "full"` | every canvas module's rollback checkpoints are whole: logic's whole memory (#551) and each world's whole state, the full-world snapshot the issue measures against | #551's field; its physics half this job's reading of the issue's "full-world snapshot" |
| `rolled_back[].restored: {hash, awake: {<world ID>: [body ID]}}` | the copy's state right after it restored its checkpoints at `to`, before stepping again: its full-state hash, the hash the copy's `hashes` give for step `to − 1` (a copy hashes a step's state after running it, as at the base), and each world's dynamic bodies awake then | this job's |
| scenario `planted: "physics_ring_skips_wake"` | criterion 4's wrong program: the filtered recorder never records a body's sleep-to-awake transition; nothing else changes | the issue's planted program; the name this job's |

Expected values: at most 20% (`bytes` against the `ring: "full"` run's row at the same step), under 0.15 ms p95
(`save_ms`), 200 active bodies and 0 changes in a steady step, 8 steps rolled back, 30 struck bodies, 50 rollbacks,
3,600 steps: the issue's.

## Criteria to tests

IDs are `#4039.` plus the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId`), computed from the live issue.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#4039.1ee854d3` | `ac1-filtered-checkpoint.test.ts` (2) | 600 steps with no entry, once filtered and once with `ring: "full"`. In each copy, at each step from 300 on, the filtered checkpoint records 200 active bodies and 0 changes and takes above 0 and at most 20% of the full-world snapshot's bytes at that step. The p95 of every steady save's `save_ms`, both copies, is under 0.15 ms; the reading is printed with the 1-minute load, the cores and whether this is a reference Mac (#551's list); over the line off a reference Mac or with the load above the cores it is `INCONCLUSIVE`, never a pass |
| 2 | `#4039.a95ba59c` | `ac2-wake-rollback.test.ts` (1) | A full-state hash every step. Player 1 fires at step 600 (stamped 602); player 2's spin entry stamped 603 reaches copy 1 only after it ran step 610. Copy 1 rolls back to 603, 8 steps (at most 9); all 30 wall bodies first wake at one step inside the rolled-back steps; the restored state's hash is the on-time run's hash after step 602, no wall body and every spinner awake in it; copy 1 from 603 on, and copy 2 throughout, give the on-time run's hash at every step |
| 3 | `#4039.cfe32e39` | `ac3-match-replay.test.ts` (1) | 3,600 steps, frames held back a seeded 0 to 8 steps (`relay.back: {up_to: 8}`, seed 4039), each player nudging its drifters every 45 steps, player 1 firing at 900, player 2 spinning every 90: 50 or more rollbacks in all, 10 or more of them across a step whose checkpoint recorded a wake or sleep change, and each copy's hash at every 60-step interval equals the straight `replay` of its own record |
| 4 | `#4039.4edb926a` | `ac4-planted-skips-wake.test.ts` (1) | Criterion 2's match under `physics_ring_skips_wake`: criterion 2's judge (`strikeFailures`) fails, a failure naming a wall body awake after the rollback to step 603 |

Test count: 5. Criterion 4 is criterion 2's planted twin; criteria 1 and 3 name none.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci --ignore-scripts                     # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4039
node node_modules/typescript/bin/tsc -p tests/acceptance/4039/tsconfig.json
```

Everything runs in process through `deep-show run`: no socket, relay, browser or other host. Each `it` has #549's
5,400,000 ms timeout. `lane.json` marks ac1 timed (it reads the implementation's save times and the load) and ac3
slow (3,600 steps and two replays).

**Gates.** None is a pass. `BLOCKED:` when cargo can't run. `INCONCLUSIVE:` for ac1's save time over the line off a
reference Mac or under load, and when a `deep-show run` outlasts #549's 40 minutes with the load above the cores.

## What the base already does, and these tests don't credit

The base keeps the whole world as each match step's physics rollback checkpoint (`net_worlds.rs`), the issue's Proof
line, and restores it exactly: in this job's base run a rollback of 8 steps across the strike gave the on-time run's
hash at every step after, and a 3,600-step match with 50 or more rollbacks equalled its straight replay at every hash
interval. It reports no `rollback_checkpoints`, no `rolled_back[].restored`, and refuses the planted name. Every test
fails at the base on those, and none is a guard; `BASE-FAILURE.txt` is the run.
