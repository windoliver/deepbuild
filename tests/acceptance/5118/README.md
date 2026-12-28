# Acceptance tests for #5118: follow keeps the funnel's clearance

Written first, blind, from issue #5118 (its body: opening paragraphs, Scope, two acceptance criteria, Depends on), the
design and base commit `9c0e737eb` (the head of #925's pull request, nav.lib@1), by a job that never saw an
implementation; none existed, and no other worktree, branch, pull request, comment or session was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- The issue, whole.
- `node scripts/design-section.mjs --issue 5118`: Logic: library interfaces (with its As built sections); `AGENTS.md`.
- At the base, for surfaces only: `tests/acceptance/925/` (README, helpers, programs, follows, runs, levels, graphs and
  the follow tests), `tests/acceptance/183/level.ts`, `tests/acceptance/271/level.ts`, `docs/evidence/925/` (README and
  `pictures/scenes.ts`, which drew `walk.mp4`), `packs/navlib-1.0.0/`, and `crates/deep-canvas-physics/src/nav.rs` with
  `nav/paths.rs` (how nav.reach's `paths` sweep reads a stored path).

## The surface

Nothing here is new: every call is #925's surface, through its helpers (`../925/*.ts`), so the implementer builds no
name, field or record for these tests.

- **The levels and routes** are #925's: `../925/levels.ts`'s `roomsLevel()` (#183's 12 × 12 m level) and
  `blocksLevel()`, the three-block level #925's suite bakes and its evidence calls "#271's three-block level"
  (`docs/evidence/925/README.md`); the issue's "#925's 50 funnelled routes per level" are those 50 seeded pairs, run
  through `path` and `funnel` by the shipped `nav.astar` (`../925/runs.ts`).
- **The walks**: one logic item a pair, `walk<i>`, #925's `followProgram` with the unit at the route's first waypoint,
  `next` 1, speed 4 m/s, arrival 1 m and the graph's radius, moved by `pos += vel ÷ 60` each step, as
  `docs/evidence/925/pictures/scenes.ts` drew `walk.mp4`. The bake runs each route's length ÷ 4 × 60 + 90 steps.
- **The sweep** (`walks.ts`) is this suite's, from the criterion: for each step, the move from the last position to this
  one, sampled at 9 points, holds the graph's capsule lifted by its climb (axis from y + climb + radius to y + height −
  radius, as nav.reach lifts its sweep) at least the radius from every static solid of the level (#183's `SOLIDS`, the
  ramps turned about z; #925's `BLOCKS`). A solid no taller than the climb under the unit never reaches the lifted
  capsule. Steps on a leg whose two waypoints differ in height by more than the climb (a jump or a drop; `follow` takes
  those as a straight line) aren't swept, and each pair must have swept steps. Each unit must end within 0.05 m of its
  goal, so a follow that never moves fails.
- **The planted follow** that moves on within `arrival` is `nav.astar` as it stood at `9c0e737eb`, read by
  `git show 9c0e737eb:packs/navlib-1.0.0/objects/nav_astar.wasm` and linked by its own name, `nav_turns_at_arrival@1`,
  as `scenes.ts` links its "before" library. Without that commit in the history the test throws `BLOCKED:`.

nav.reach's own `paths` sweep isn't used for the walks: it also requires each point to lie on a node, which a straight
line over a jump or between stair heights leaves, and it never sweeps a hop. Walking each funnelled route exactly
through this sweep passes on both levels (`BASE-FAILURE.txt`), so it fails corner cutting, not the routes.

## Criteria to tests

| Criterion | Test | Expects |
|---|---|---|
| 1 `#5118.fd69fd8f` | `ac1-clearance.test.ts` (rooms, blocks) | on each level, all 50 units reach their goals and no swept step brings a centre closer than the radius to a solid; a failure names the pair, the step, the solid, the clearance and the point |
| 1 `#5118.fd69fd8f` | `ac1-clearance.test.ts` (planted) | the planted follow fails the sweep on #183's level, and pair 5 comes inside the radius of `wall_east_north` within 10 steps of step 117 (the issue's measure) |
| 2 `#5118.81643a3d` | `ac2-follow.test.ts` | #925's criteria 3, 7 and 8 again: 2 m/s ± 1e-6 at 0.5 m from the goal, never past it, stopped within 0.05 m; off_route 0 at 0.79 m and 1 at 0.81 m; pushed from (3, 0) to (5, 2) the z velocity is above 0. The planted `nav_follow_never_slows`, `nav_follow_to_next_waypoint` and `nav_follow_waits_for_arrival` still do wrong and are still refused claiming nav.lib@1, naming the step |

## Run them

```sh
npm ci                                                      # once, in a fresh worktree
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=120 node scripts/throttle.mjs build --wait 120 -- \
  sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/5118 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5118/tsconfig.json
```

The files build `deep-logic` (#190's helpers) and #416's assembler, and run the navigate tool by Node (#183's
helpers). Nothing depends on load or time. `lane.json` keeps the folder alone. `BASE-FAILURE.txt` holds the run at the
base.
