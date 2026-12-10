# Acceptance tests for #5184: filtered rollback checkpoints mark contact graph edges by island

Written first, blind, from issue #5184 (its Scope and three acceptance criteria), the design section
`node scripts/design-section.mjs --issue 5184` prints (canvas-primitives.md, Net: rollback), and the base commit
`70b48c761b` ("Merge pull request #5008"), by a job that never saw an implementation. No other worktree, branch, pull
request or stash was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft.

## What was read

- The issue (`gh issue view 5184 --repo windoliver/deepbuild`); its dependency #4039 and parent #4024 for scope only.
- The design: canvas-primitives.md, Net: rollback (physics rollback checkpoints record active bodies, wake/sleep
  transitions, active contacts and the contacts, islands and broad-phase entries a step changed, restoring
  byte-identically to full-world snapshots).
- AGENTS.md, and for surfaces: `tests/acceptance/4039` (README, helpers, fixtures, the four tests, lane.json,
  tsconfig.json), `tests/acceptance/551` (fixtures: `pieceDoc`, `rulesItem`, `restWorld`, `courtWorld`; helpers:
  `sameHashes`, `referenceMacProblem`), `tests/acceptance/549/helpers.ts` (`failsNaming`, `none`, `useBuilds`);
  `crates/deep-show/src/net.rs` (how a scenario's `planted` name reaches a match's worlds),
  `crates/deep-net/src/lib.rs` (`PLANTED`, the names a match accepts), `crates/deep-play/src/net_worlds.rs` and
  `crates/deep-play/src/net.rs` (`worlds_ring`), `crates/deep-physics-rapier/src/recorder.rs` (the filtered recorder,
  its marks and the contact graph it compares), `crates/deep-physics-rapier/src/runner/net.rs` (the deep hash covers the
  whole checkpoint state), and for the redraft `crates/deep-physics-rapier/src/lanes.rs` (`Lanes::of`) and the base recorder's
  `whole_only`, both read at `70b48c761b` with `git show`, `Cargo.toml` (deep-physics-rapier and rapier3d build at release speed in dev).

Code was read only to learn the surfaces. Every expected value comes from the issue.

## The world (`fixtures.ts`)

`floorDoc()` is #551's paddle piece (`pieceDoc`: the logic item `rules`, the net item `match` with 2 players, 60 Hz,
delay 2, window 8) with its world `court` replaced by a 4,000-body world at 120 Hz with gravity `[0, -9.81, 0]`, on one
static floor. The issue's 4,000 bodies are its 3,800 sleeping and 200 awake; the floor is the static body they rest on.

| Bodies | How many | State |
|---|---|---|
| `floor` | 1 | static, a 400 × 1 × 400 m box whose top is at y = 0 |
| `spinner_000` … `spinner_198` | 199 | dynamic, `sleep: false`, `gravity_scale: 0`, hovering at y = 5 in a 20-wide grid 3 m apart, turning 90°/s about Y: awake, touching nothing |
| `plate` | 1 | dynamic, `sleep: false`, `gravity_scale: 0`, a 0.5 × 2 × 16 m plate at x = 3.25, its bottom 0.05 m above the floor; input `fire` (control `serve`) launches it from its pose at 12 m/s toward the stack |
| `rest_0000` … `rest_3769` | 3,770 | dynamic 1 m cubes resting on the floor in a 65 × 58 grid 2 m apart (1 m gaps), at x from −170 to −42 and z from −57 to 57: each in contact with the floor only |
| `stack_00` … `stack_29` | 30 | dynamic 1 m cubes on the floor at x = 5 stacked 2 high and 15 wide, face to face: one island of 30, 1 m in front of the plate's face and apart from every other cube |

So with no entry the 3,800 cubes settle under gravity and from step 300 (5 s) on 200 bodies are awake and 3,800 asleep
in contact with the floor. Only the 30 stacked cubes touch another dynamic body as built, so the world steps as one lane
(design: World and backend, `parallel_islands`: a lane for each 512 dynamic bodies that touch another, and under two the
world steps as one). A world of lanes keeps whole rollback checkpoints (Net: rollback), which record no active bodies;
the first draft laid the 3,770 cubes face to face in rows, which made 8 lanes, and its run at the base read 0 active
bodies in every steady checkpoint.

The strike (criteria 2 and 3), #4039's timing: player 1 fires at step 400 (stamped 402); the plate's face crosses the
1 m to the stack at 12 m/s and wakes the stacked island, all 30 at one step, a few steps after 402. Player 2's spin entry
stamped 403 reaches copy 1 only after it ran step 410 (`relay.deliver`), so copy 1 rolls back to 403, 8 steps, across
the strike. Matches run 500 steps.

## The surface under test

All calls go through `deep-show run` (#393's scenario, built by #549's `scenario`), each file building `deep-show`
(`full`) with #549's `useBuilds`. `match`, `relay.deliver`, a copy's `hashes`, `rolled_back`, `occurrences` (`wake`),
`rollback_checkpoints` with `save_ms`, `active_bodies` and `state_changes`, and `rolled_back[].restored {hash, awake}`
are the base's (#549, #551, #4039), read through `../4039/helpers.ts`. Added here, and the implementer builds it exactly
or takes a dispute to a blind redraft:

| Field | What | Whose |
|---|---|---|
| scenario `planted: "physics_ring_skips_woken_island_edges"` | criterion 3's wrong program: the filtered recorder never records the contact-graph edges of an island that wakes inside the rollback window; nothing else changes. Exactly: at the checkpoint of the step in which an island wakes, and at every later checkpoint while that step is still in the rollback ring, the filtered recorder records none of the narrow phase's contact-graph edges (contact pairs) with a collider of a body of that island; bodies, colliders, islands, joints and broad-phase entries are recorded as without it, and a match accepts the name as it accepts `physics_ring_skips_wake` | the issue's planted program; the name and its exact reading this job's |

Expected values: under 0.15 ms p95 (`save_ms`), 3,800 asleep and 200 awake, 8 steps rolled back, 30 struck bodies:
the issue's. 200 active bodies and 0 wake or sleep changes in a steady checkpoint: the issue's world at rest.

## Criteria to tests

IDs are `#5184.` plus the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed
(`criterionId`), computed from the live issue.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#5184.ea3e64e1` | `ac1-resting-checkpoint.test.ts` (1) | 600 steps with no entry. In each copy, at each step from 300 on, the filtered checkpoint records 200 active bodies and 0 changes (the world is the issue's: 3,800 asleep in contact, 200 awake). The p95 of every steady save's `save_ms`, both copies, is under 0.15 ms; the reading is printed with the 1-minute load, the cores and whether this is a reference Mac (#551's list); over the line off a reference Mac or with the load above the cores it is `INCONCLUSIVE`, never a pass |
| 2 | `#5184.da4ad503` | `ac2-strike-rollback.test.ts` (1) | A full-state hash every step. Copy 1 rolls back to 403, 8 steps (at most 9); all 30 stacked bodies first wake at one step inside the rolled-back steps, and no other resting body wakes from step 300 to the rollback's last step; the restored state's hash is the on-time run's hash after step 402, with exactly the 200 awake bodies awake and no stacked body; copy 1 from 403 on, and copy 2 throughout, give the on-time run's hash at every step |
| 3 | `#5184.904089a3` | `ac3-planted-skips-island-edges.test.ts` (1) | Criterion 2's match under `physics_ring_skips_woken_island_edges`: criterion 2's judge (`strikeFailures`) fails, a failure naming the restored state's hash at step 403 differing from the on-time run's, or the first step at which the full-state hashes differ |

Test count: 3. Criterion 3 is criterion 2's planted twin; criterion 1 names none.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
npm ci --ignore-scripts                     # once, in a fresh worktree
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5184
node node_modules/typescript/bin/tsc -p tests/acceptance/5184/tsconfig.json
```

Everything runs in process through `deep-show run`: no socket, relay, browser or other host. Each `it` has #549's
5,400,000 ms timeout. The suite plays 2,600 match steps in all (600 + 2 × 500 + 2 × 500), each two world steps on each
of two copies, against #4039's 8,600 or so; past the build it should take a few minutes, well inside the lane's
20-minute cap. `lane.json` marks ac1 timed (it reads the implementation's save times and the load).

**Gates.** None is a pass. `BLOCKED:` when cargo can't run. `INCONCLUSIVE:` for ac1's save time over the line off a
reference Mac or under load, and when a `deep-show run` outlasts #549's 40 minutes with the load above the cores.

## What the base already does, and these tests don't credit

The base's filtered recorder (#4039) skips untouched sleeping bodies but compares the contact graph's edges whole at
every save, the issue's Scope: about 1.6 ms a save in this world, so ac1 fails at the base on its p95. The base restores
the strike's rollback exactly, so ac2 is criterion 2's guard at the base and its proof is ac3, which fails at the base
because the base refuses the planted name.
