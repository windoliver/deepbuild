# Acceptance tests for #4401: nav.reach searches in O(V + E), refuses non-finite graph floats, fixes collinear and concave containment and guards a zero quaternion

Written first, blind, from issue #4401 as saved for this job (its opening paragraph, Scope, five acceptance criteria
and Proof line), the design section it links (canvas primitives: Check input: `nav.reach`) and base commit
`dc2d56347` (`dc2d5634731bb0f5974514b3ac25b2b831cf27de`, main), by a job that never saw an implementation, a diff of
one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs computed by `scripts/proof-change.mjs`'s rule, and its design section through
  `node scripts/design-section.mjs --issue 4401`.
- `AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`; the load rule in `docs/parallel-proof.md`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/nav.rs` (`graph`, `Bytes`, `gap_across`,
  `node_under`, `turn`, `read_in`, `nodes_inside`, `search`, `nearest`, `reach`), `crates/deep-physics-rapier/src/runner/nav.rs`,
  `crates/deep-canvas-physics/src/doc.rs` and `doc/shape.rs` (`read`, `World`, `Pose`, `Rot`), `backend.rs`
  (`rotate`), `NAV1_DOC` and `NAV2_DOC` in `crates/deep-canvas-sandbox/src/layouts.rs`.
- Suites for their forms: `tests/acceptance/1468` (a Rust suite, `INCONCLUSIVE:` messages, its load gate),
  `1141/app/environment.rs` (`sysctl -n vm.loadavg` on macOS), `2142` (a Rust suite's `lane.json`),
  `3263-redraft-ac4` (its NAVG writer, `graph.ts`, and its `reach` call), `4352` (README, BASE-FAILURE.txt,
  `lane.json`).

## The surface

`gap_across`, `node_under`, `read_in`, `nav::graph()` and `nav::reach()`, each by the name the issue gives it. The
first three are private to `crates/deep-canvas-physics/src/nav.rs`, so `nav.rs` here is a child module of that file,
reaching them through `use super::*`. Every `Graph` the tests use is built from NAVG bytes through `nav::graph()`, in
the mesh form of `nav.graph@2`, so a field the fix adds to `Graph` (such as an adjacency list) needs no change here.
The world of criterion 4 is read by `doc::read`.

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 \
  node scripts/throttle.mjs test --wait 30 -- cargo test --locked --release -p deep-canvas-physics --lib acceptance_4401
```

Release is the run that proves the criteria: criterion 4 reads its 10 ms in release. The same command without
`--release` runs the logic. In a debug build both criterion 4 timing tests are `INCONCLUSIVE:`, never a pass. The
folder runs alone (`lane.json`, timing).

Load gate: the one-minute load (`/proc/loadavg`, else `sysctl -n vm.loadavg`) is read before and after the timing,
and the greater is used. At or above the cores, or when it can't be read, the timing test fails with a message
starting `INCONCLUSIVE:` that gives the readings. A wrong reply fails under any load.

## Readings where the issue leaves a choice

- Criterion 1: "998²" is 996,004 within a relative 1e-9. `node_under` runs on a one-node graph of the collinear node,
  with radius 0.5 and climb 1, and must return `None`.
- Criterion 2: the L is `(0,0) (2,0) (2,1) (1,1) (1,2) (0,2)` in XZ at y = 0. The interior point is `(0.5, 0, 1.5)`,
  in the L's upper arm, where the base's convex test fails and falls through to 0.25. The notch point is
  `(1.5, 0, 1.25)`, which is 0.25 from its nearest edge `(2,1)-(1,1)`, so it must read 0.0625 within 1e-12.
- Criterion 3: the buffer is two unit squares joined by two walk links, which `nav::graph()` must accept. Each of its
  28 floats (radius, climb, each floor and each vertex coordinate) is set in turn to NaN, +∞ and −∞, 84 buffers in
  all, and every one must be refused. So must radius −0.3 and climb −0.4. For `read_in` with `[0, 0, 0, 0]`,
  "finite" is read as the issue's identity: the pose at `[1, 2, 3]` reads `(4, 6, 8)` as `[3, 4, 5]`.
- Criterion 4's graph: a 100 × 50 grid of unit squares, 5,000 nodes. Each node has three links: walk east, walk west
  (both wrapping around the row) and drop to the next row, or on the last row a jump back to row 0. That makes 15,000
  links, sorted by `(a, b)`. The call has `kinds: [walk, drop]`, starts at cells (3,2) and (60,20), and goals at
  (97,45) and (10,10). It has one need, (3,2) to (97,45) through `wall`, a static box over cells x ≥ 90, z < 30. The
  reply holds one pair the search doesn't join, (60,20) to (10,10), since drops go one way and jumps aren't followed.
  It also holds one `nav.skipped` failure whose route walks west around the wrap. So pairs, `nearest`, route nodes
  and route link indices are all compared.
- "Identical routes and reach results": `nav::reach()`'s whole reply, without each failure's `what` text, equals the
  reply built by the planted twin. The twin is `full_g_links_scan`, the base's `search` loop over all of `g.links`
  for each popped node, with the base's reply built around it.
- "Under 10 ms in release, at least 20× faster": the median of 5 `nav::reach()` calls is under 10 ms, and the median
  of 3 twin replies divided by it is at least 20. The planted twin goes through the same judge and must fail it.
- Criterion 5 gets no new test here (below).

## Criteria → tests

| Criterion | Tests in `nav.rs` |
|---|---|
| AC1 `#4401.80ba6c28` collinear node: `gap_across` at (1000,0,0) is 998², `node_under` doesn't match | `ac1_a_collinear_node_reads_998_squared_across_at_1000_m`, `ac1_a_point_1000_m_along_a_collinear_node_lies_under_no_node` |
| AC2 `#4401.c61ca847` L-shaped node: interior reads 0, the notch its squared distance | `ac2_a_point_inside_the_arm_of_an_l_shaped_node_reads_0_across`, `ac2_a_point_in_the_notch_of_an_l_shaped_node_reads_its_squared_distance_to_the_nearest_edge` |
| AC3 `#4401.efa01fe1` `nav::graph()` refuses non-finite floats and negative radius or climb; `read_in` with a zero quaternion is finite | `ac3_graph_refuses_a_nan_or_infinite_radius_climb_floor_or_vertex`, `ac3_graph_refuses_a_negative_radius_or_climb`, `ac3_read_in_with_a_zero_quaternion_stays_finite` |
| AC4 `#4401.f47ac5a7` 5,000 nodes and 15,000 links: identical results, under 10 ms in release, ≥ 20× the planted O(V·E) scan | `ac4_reach_on_a_5000_node_15000_link_grid_gives_the_full_scans_pairs_and_route`, `ac4_reach_on_the_grid_runs_under_10_ms_in_release_and_20_times_faster_than_the_full_scan` (timed); planted twin: `ac4_the_planted_full_g_links_scan_fails_the_same_judge` |
| AC5 `#4401.61dc4fee` existing `nav.reach` tests pass unchanged | none new: the suites below |

Criterion 5. The tree at the base holds one suite that calls `nav.reach`: `tests/acceptance/3263-redraft-ac4`
(`ac04-bridge.test.ts`, through `deep-physics`'s call `reach`). #183 and #271 have no acceptance folder, and
`nav.rs` and `runner/nav.rs` have no unit tests. Searched: `nav.reach`, `nav::`, `"reach"` and `NAVG` across
`tests`, `crates`, `packages` and `scripts`. `tests/acceptance/3263` and `1919` name `nav.reach` only in their READMEs, and
`tests/acceptance/415` checks the `nav.graph` layout, not `nav.reach`. Run it as that README says:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/3263-redraft-ac4 --testTimeout=600000 --no-file-parallelism ac04-bridge.test.ts
```

Its fixture's NAVG floats are finite, its radius and climb positive, and its polygons convex, so the fix should leave
it unchanged.

## On the base

See `BASE-FAILURE.txt`. In debug, 8 tests fail and 2 pass. The six AC1–AC3 failures are each for its criterion's
reason. Both AC4 timing tests read `INCONCLUSIVE:` (a debug build). AC2's notch test and AC4's equality test pass on
the base, as they should: the base already gives the notch's distance and is the full scan itself. In release the
same eight fail. The timing tests read `INCONCLUSIVE:` at a load of 32 on 18 cores, with `nav::reach()` at about
1× the full scan, 83 to 300 ms. No timing was taken below the load gate.

## What the implementer adds outside this folder

At the end of `crates/deep-canvas-physics/src/nav.rs`:

```rust
#[cfg(test)]
#[path = "../../../tests/acceptance/4401/nav.rs"]
mod acceptance_4401;
```

The tests reach `Graph`, `V3`, `gap_across`, `node_under`, `read_in`, `graph`, `reach`, `Pose`, `Rot`, `World`,
`VecDeque`, `json` and `Value` through `use super::*`, and `crate::doc` for
`doc::read`. A fix keeps those names, and the signatures `gap_across(&[V3], V3) -> f64`,
`node_under(&Graph, V3) -> Option<usize>`, `read_in(&Pose, V3) -> V3`, `graph(&[u8]) -> Result<Graph, String>` and
`reach(&World, &Graph, &Value) -> Result<Value, String>`, along with `nav.rs`'s imports of `VecDeque`, `json` and
`Value`. Nothing else outside this folder is needed: no planted name, feature or `Cargo.toml` entry, because the
planted twin is in the test file.
