# Acceptance tests for #1927: bevel profiles, miters and vertex cuts, each with a planted twin

Written first, from issue #1927 (its scope, its seven acceptance criteria and its proof line), the design sections it
links, and base commit `8b475f2e8` ("Merge pull request #5753 …"), by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

What was read:

- Issue #1927. Its oracle page (`doneright/oracles/issues/1927.md` in `DeepBuildAI/deepbuild`, branch `doneright`)
  could not be read: `gh api` answered 404 for the repository from this machine. So no upstream test's method is
  ported here, and none of the upstream tests the issue pins for 3 of 7 criteria ran on our output; the issue's own
  numbers are checked instead, each asserted from its rule in the test before the build is compared.
- `docs/canvas-primitives.md`: Modifier: bevel (the fields `profile`, `affect`, `limit: weight`, `weight`, `miter`,
  and the issues `bevel.profile {item, point | field}` and `bevel.vertices {item, field}`), Modifier: store
  (`domain: point`, `field`), and Builder (`slab {outline: polygon | size; thickness}`). `docs/technical-design.md`:
  Modeling steps.
- `tests/acceptance/1778/` and `tests/acceptance/440/` at the base: the `geometry` call on `deep-show run`, builder
  rows, `declared {vertices, points, edges, faces}`, `estimate_only`, `blocks` and `rotate_corners`, welded positions,
  face edges with diagonals left out, refusals read from `issues_evidence`, and scenario `planted` values.
- At the base, for call shapes only: `crates/deep-show/src/geometry.rs`, `crates/deep-show/src/main.rs`,
  `crates/deep-canvas-scene3d/src/stack.rs` (the bevel's param names and its default of 1 segment),
  `crates/deep-canvas-scene3d/src/builders.rs` (a slab's outline is its plan in (x, z), standing on y = 0) and
  `crates/deep-canvas-scene3d/src/field.rs` (a store's field reads `x`, `y`, `z`).

## Run them

Each file builds `deep-show` in the `full` set (`cargo build --locked --bin deep-show --no-default-features
--features full`, honouring `CARGO_TARGET_DIR`), once, copies it out, and fails each test if the build failed. So
the folder runs alone, one file at a time; `lane.json` says so. Every test is CPU only; no criterion has a time
budget.

```sh
npm ci
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/1927 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1927/tsconfig.json
```

## The surface under test

Everything #1778's README defines for `deep-show run` and its `geometry` call holds unchanged, with #440's `blocks:
1` and `rotate_corners: k` and each row's `blocks`. This suite adds the issue's fields and issues and **eight planted
names**. No new call, no new binary.

- `mod.bevel@1 {width, segments, profile: [[u, v]], affect: edges | vertices, limit: angle | parts | all | weight,
  weight, parts, miter: {inner: patch | sharp, outer: patch | sharp}}`.
- `mod.store@1 {name: "wear", domain: "point", type: "f32", field: "y"}` (1 on the cube's top, 0 below) or `field:
  "0.5 + 0.5 * y"` (1 on top, 0.5 below), before the bevel in the stack.
- `slab@1 {size: [1, 1, 1]}` (centred on x and z, on y = 0, its upward face the part `top`) and `slab@1 {outline:
  [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], thickness: 1}`, whose outline points are (x, z) and whose notch
  corner is (1, 1, 1) on top.
- A refusal is `deep_show` outcome `refused` with an error issue of the code whose `path` is under `items/<id>` (or
  whose `item` is the ID), read from the whole list at `issues_evidence`, and a `geometry` call after it reporting no
  build and no mesh.

### `deep-show run`: scenario `planted` values added (each reachable only there)

| Value | The wrong program it must be | Criterion | What its failure names |
|---|---|---|---|
| `bevel_profile_ignored` | `mod.bevel@1` ignores `profile` and builds `shape: 0.5` with 2 segments | AC1 | `cube_profile: the edge along z at x+ y+`, its point `lies 0.029289…` m, `not 0.075 m` |
| `bevel_profile_unchecked` | the check accepts every `profile` (any point, any count, beside `segments`) and the build takes it | AC2 | `profile_lopsided: … is presented, not refused at check` and `profile_lopsided: the geometry call after it` |
| `bevel_miter_ignored` | `mod.bevel@1` ignores `miter` and closes every vertex with `patch` | AC3 | `cube_sharp: 36 welded points built, not 24` and `cube_sharp: the top corner at x+ z+` |
| `bevel_corner_edge_sum` | a face corner the bevel moves goes along the sum of its two edge directions, as the base does, so a corner over 180° moves out | AC4 | `l_default: the top face's corner at the notch (1, 1, 1)` |
| `bevel_vertices_cut_edges` | `affect: vertices` bevels the picked edges (1 segment) instead of cutting the vertices | AC5 | `cube_cut: 26 faces built, not 14` |
| `bevel_weight_larger` | under `limit: weight` an edge takes the larger of its two points' values | AC6 | `wear_half: the side plane x = 0.5 keeps 0.68 m², not 0.765 m²` |
| `bevel_weight_unscaled` | under `limit: weight` an edge above 0 is beveled at the full width, ignoring the value | AC6 | `wear_half: the bottom plane y = 0 keeps 0.64 m², not 0.81 m²` |
| `bevel_miter_first_corner` | a `sharp` miter starts each shared end profile from the face's first corner, so a face listed from another corner gives other points | AC7 | `rotate_corners: 1 at the registered block count: its welded-position hash` |

## Fixtures

`fixtures.ts` holds every document's items; nothing is read from disk. `reference.ts` holds welding, face edges,
triangle area and volume, the welded-position hash (SHA-256 of the sorted distinct welded positions, rounded to
1e-6, as #440's AC7 hash without UVs), the quarter circle at n segments, and box-edge names.

## Criteria to tests

| ID | File (tests) | What each asserts |
|---|---|---|
| AC1 `#1927.2d05a272` | `profile.test.ts` (2) | On the 1 m cube under `limit: all`, `profile: [[1, 0], [0.25, 0.25], [0, 1]]` at 0.1 m, every vertex lying beyond the cube shrunk by the width on exactly two axes is a middle profile point and lies 0.075 m from both of that edge's faces within 1e-9 m, and each of the 12 edges has one at both ends; `bevel_profile_ignored` fails naming the edge |
| AC2 `#1927.cbc83e76` | `profile-check.test.ts` (2) | The five documents are each refused with `bevel.profile` naming the item and point 1, point 1, point 0, point 9 or field `profile`, and field `segments`, with no build after; `bevel_profile_unchecked` fails naming the first one, presented and built |
| AC3 `#1927.926bba4d` | `miter.test.ts` (2) | `miter: {inner: sharp}` builds 24 / 44 / 22 and the default 36 / 60 / 26 welded points, face edges and faces, each with V − E + F = 2; at each top corner a point lies 0.061732 m from both side faces and 0.007612 m below the top, and one 0.029289 m from both and below, within 1e-9 m; `bevel_miter_ignored` fails naming 36 points and a top corner |
| AC4 `#1927.32d89ee7` | `notch.test.ts` (2) | The L slab's top face holds a point at (0.9, 1, 0.9), 0.141421 m from the notch corner; both `sharp` builds 36 / 66 / 32 with a point at (1, 1, 1) − 0.029289 on each axis; both `patch` builds 54 / 90 / 38; `bevel_corner_edge_sum` fails naming the notch corner |
| AC5 `#1927.f026d39c` | `vertices.test.ts` (2) | The vertex-cut cube builds 24 / 36 / 14, holds 0.998667 m³ and has six faces of 0.98 m² and eight of 0.0086603 m², within 1e-6 relative; `segments: 2` and `limit: angle` are refused with `bevel.vertices` naming `segments` and `limit`; `bevel_vertices_cut_edges` fails naming 26 faces |
| AC6 `#1927.25628112` | `weight.test.ts` (3) | Plane areas 0.64 / 1 m² with wear 1 and 0, and 0.64 / 0.81 / 0.765 m² (each of four side planes) with wear 1 and 0.5, within 1e-9 relative; each twin fails naming its plane |
| AC7 `#1927.cc83766a` | `counts-order.test.ts` (3) | With `estimate_only` (`builds: 0`) every built fixture of AC1 and AC3–AC6 declares `points` equal to the welded points it then builds; the L slab under AC1's profile with both miters `sharp` gives one welded-position hash unrotated and with `rotate_corners: 1`, each at `blocks: 1` (reported 1) and at the registered count (reported at least 2); `bevel_miter_first_corner` fails naming the rotated run's hash |

## Readings where the issue leaves a choice

- **Points and planes.** "Lies x m from a face" is the distance to the face's plane, and a plane's area is the summed
  area of the triangles whose three vertices lie in it within 1e-9 m. Counts are welded points, face edges with a
  face's diagonals left out, and distinct face IDs, as #1778's are.
- **AC1's middle profile point** is any vertex beyond the shrunk cube on exactly two axes: the profile's end points
  lie on the large faces, and the three-edge corners beyond it on all three.
- **AC2's "first bad point or field".** The issue `bevel.profile {item, point | field}` names a point as `"point": k`
  (0-based, as the design's "point k") or a field as `"field": name` or a path ending in it. The 10-point profile is a
  valid quarter circle but for its count, so either `point: 9` or `field: profile` is accepted. "Builds the first
  one" is the first document presented and the geometry call after it reporting a build.
- **AC3's and AC4's shared end profile points** are found by position. Their place follows the criterion: a point
  equally far from the two faces the strips run along, at the 4-segment quarter circle's offsets (the bevel's default
  shape, 0.5). AC4 reads "behind both notch faces' planes and below the top" as the point (1, 1, 1) − 0.029289 on
  each axis.
- **AC4's corner** is checked on the default document (no `miter`), the one the criterion's first sentence describes.
- **AC5's bevel** gives no `segments`, as the criterion gives none; the base's default is 1.
- **AC6's weights** come from a point store; `field: y` and `field: "0.5 + 0.5 * y"` read the slab's height, 0 to 1 m.
- **AC7's "declares its point count"** is the estimate's `declared.points`, compared with the welded point count
  built. **"Each face's corner list turned by one"** is #440's `rotate_corners: 1`; the L slab is beveled 0.1 m wide
  on `parts: [top]`, as AC4's.

## Not tested, because no criterion asks

Profiles drawn as curves, beads, arc miters, miters where three or more beveled edges meet, multi-segment vertex
cuts, weights per edge, widths as depths or percentages, and any change to `shape`, `clamp` or `harden`: the issue
puts them out of this task.
