# Acceptance tests for #3979, Oracle lane: upstream ray, sweep and overlap tests, pinned by commit, run against our output

Written blind, from issue #3979 (`gh issue view 3979 --repo windoliver/deepbuild`), its Oracle page
(`doneright/oracles/issues/3979.md` on branch `doneright` of DeepBuildAI/deepbuild), the four upstream files that page
pins (read from its vendor copies under `doneright/oracles/vendor/`), the #3979 suite's surface
(`tests/acceptance/3979/README.md`, its helpers and the #213 helpers they use) and commit `6a6e7ea524` (base
`ec3024330e` plus that suite), by a job that never saw an implementation of #3979; none existed there, and no other
worktree, branch, pull request or plan was read. #136's rule applies: a linked test counts only when run against our
output, so every case here builds our scene, world and logic items, each calling physics.query_sync@1 during its step,
and asserts on what `deep-show run` answers, never on an engine called directly. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Scope: criterion 1 (`#3979.3bff3d80`), the one the page links upstream tests to. Criteria 2 to 4 have none (the page's
"No upstream test" table) and stay with `tests/acceptance/3979/`, as do criterion 1's comparison with physics.cast@1 and
its identical bytes on arm64, x86_64 and wasm32.

## Sources

| Criterion | Upstream, pinned | File (case) | Use | License |
|---|---|---|---|---|
| 1 | the upstream geometry library, commit `3383f51cbbe9af70565427e7a66c605e1557c1fc` | its 3D crate's `tests/geometry/cuboid_ray_cast.rs` (shape_ray_cast_points_to_surface) | port: `cuboid-rays.test.ts` | Apache-2.0 |
| 1 | unreal `396c9f059903aed5fec78ecd3d437a40c6415368` | `Engine/Source/Programs/ChaosSpatialPartitionsTests/Private/SharedRaycastTests.h` (TestRaycastBuildBasic) | cases re-expressed: `raycast.test.ts` | Unreal Engine EULA |
| 1 | unreal, the same commit | `…/Private/SharedSweepTests.h` (TestSweepBuildBasic) | cases re-expressed: `sweeps.test.ts` | Unreal Engine EULA |
| 1 | unreal, the same commit | `…/Private/SharedOverlapTests.h` (TestOverlapBuildBasic) | cases re-expressed: `overlaps.test.ts` | Unreal Engine EULA |

No upstream code is copied, so no file carries a license notice, and a blind suite's file carries no comment
(`scripts/comment-ratchet.mjs`): this table is each file's provenance, and each `describe` names its upstream case. The
geometry library's case is re-expressed with upstream's numbers (5 m out, 1 mm in and out, the four shapes, 1,000 rays a
shape, about 1 rotation in 100 the identity). Unreal Engine's source is Epic's under the Unreal Engine EULA ("All Rights
Reserved"), so only its cases' queries and expected sets are re-expressed, as numbers in our own scenes, with no text of
the files. Those files place their objects through a helper the vendor copy doesn't hold (`BuildObjectList`); the
layout here, 1 m cubes whose low corners are 2 m apart from the origin, is the one their query coordinates imply (a ray
at y = z = 0.5 from x = −1 meets every object; one at y = 2 meets none).

## Left out, and why

- cuboid_ray_cast: nothing. Its rotation per ray becomes 25 seeded rotations a shape, 40 rays each (one world holds the
  bodies; a body's pose is its document's), as in `tests/acceptance/213-oracle/`.
- The Unreal files' Empty Spatial Partition sections: an empty world answers 0 hits, which a service writing nothing
  also gives; each file's Hit None case holds the same reading beside hits in the same run.
- Insert, Remove, Update and UpdateWithinBounds: they add, remove, move or shrink objects in the partition between
  queries; a world's bodies are its document's and are never added or removed mid-run, and a moving body's answers
  against the state each step read are the #3979 suite's (ac1).
- EarlyVisitResultTermination and EarlyLengthTermination: a visitor that stops or shortens the query has no counterpart
  in a request; a result's 8-hit cap is the issue's, not upstream's.
- The Performance benchmarks: criterion 3's budget is our own and its timing is the #3979 suite's (ac3).
- Upstream's visit result (`Continue`): no reply field holds it. Upstream's result order is its visitor's; ours are
  sorted by distance, so the expected sets are compared sorted.
- Sweeps: upstream sweeps a box of half extents h; our requests also hold a sphere and a capsule, so each case is also
  asked as a sphere of radius h and a capsule (its axis the shape's y) of half height and radius h / 2, which meet the
  same cubes at these positions. Overlaps: upstream's query is a box, asked here as a box only.

## Run

```sh
npm ci                      # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/3979-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/3979-oracle/tsconfig.json
```

`helpers.ts` re-exports the #3979 suite's helpers (`../3979/`, read only) and uses the #213 helpers and fixtures they
use, so the lanes build and ask the same binary the same way: each file builds `cargo build --locked -p deep-show --bin
deep-show` once; programs are the #3979 suite's `everyStep`, assembled by #544's assembler. `lane.json` runs the folder
alone. No cargo is `BLOCKED:`, never a pass; nothing here is timed. `BASE-FAILURE.txt` is the run at the base.

## The surface under test

The #3979 suite's (its README: The surface under test), naming nothing new: a scene's one world beside logic items
declaring `services: {"physics.query_sync@1": {"max_per_step": m}}` and importing `"physics.query_sync@1" "query"`,
physics.cast@1's 160-byte request and 520-byte result layouts, `deep-show run`'s `logic` call with its `handles`, `traps`
and step records' arrays. Each case's requests are split over items of at most 200; each item's `everyStep` program
calls `query` for every request in every step, its results straight into its `seen` array, and the tests read step 1's.
A handle probe (the #213 suite's `ticker`) names the world's and bodies' handles first.

## Upstream's cases as ours

- **shape_ray_cast_points_to_surface** (`cuboid-rays.test.ts`): one world of 100 static bodies, a ball of radius 1, a
  cube of half-side 1 and boxes of half-sides (1, 1, 0.5) and (0.5, 1, 0.5), each at 25 seeded rotations (a seeded
  quaternion of components in [0, 1), the identity when a draw is under 0.01), 30 m apart; 40 seeded rays at each body
  from its centre plus 5 m along a seeded direction of the positive octant toward its centre, max 10 m: 1,000 a shape.
  Each ray's first hit must name the body aimed at; the ray's point at the distance read, moved 1 mm along the hit's
  normal inward, must be inside the body as the world document places it, and 1 mm outward, outside. Then a second run
  asks, from each nudged-out point, a ray toward its first ray's origin, max 10 m, and each must hit nothing.
- **TestRaycastBuildBasic** (`raycast.test.ts`): four 1 m cubes centred at (2i + 0.5, 0.5, 0.5); rays of length 10. Hit
  None, from (−1, 2, 0.5) along +x: no hit. Hit Object i, down from 5 m above cube i's centre: cube i alone. Hit All,
  from (−1, 0.5, 0.5) along +x: all four.
- **TestSweepBuildBasic** (`sweeps.test.ts`): the same row; sweeps of length 10 as a box (half extents 0.5), a sphere
  and a capsule. Hit None and Hit All as the rays; Hit Object i, down through cube i's centre: cube i alone; Hit Objects
  [i − 1, i], at h = 1.5, down through the midpoint of the two cubes' centres: those two.
- **TestOverlapBuildBasic** (`overlaps.test.ts`): eight 1 m cubes centred at (2i + 0.5, 2j + 0.5, 2k + 0.5), i, j, k in
  {0, 1}; box overlaps. Empty Results, the box from (−5, −5, −5) to (−4, −4, −4): none. Hit Object i, each cube's own
  box: that cube alone. Multiple Results, the box from (0, 0, 0) to (3, 3, 3): all eight.
