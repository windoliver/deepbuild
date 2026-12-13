# Acceptance tests for #5143: mesh.sequence@1 plays a convert's one-file sequence .glb

Written first, blind, from issue #5143 and base commit `dc81762393` (main), by a job that never saw an implementation;
none existed, and no other branch, pull request or worktree was read. The issue links no design section
(`node scripts/design-section.mjs --issue 5143`). The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5143 and its source #1990 (PR #5142, merged at the base).
- `docs/canvas-primitives.md` "Mesh sequence `mesh.sequence@1`" (`asset: sha256`, `source: job`, frame f =
  ⌊(t − start) × frame_rate⌋ mixed with the next frame when the topology holds); `docs/technical-design.md` "Mesh
  sequence", "Dogfooding", "Tests written first".
- The convert's output contract and its own output check: `packages/jobs/asset-tools/check/abc.mjs`
  (`sequenceHolds`, `framePrimitive`: one root node per frame in `scenes[scene].nodes`, a child per mesh object named
  by its Alembic path, top-level `extras.sequence {frame_rate, start, frames}`, frame f = ⌊(t − start) × rate⌋ mixed
  linearly with f + 1, tolerance 1e-5 m) and `tests/acceptance/1990/README.md`.
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/{spec.rs,fixtures.rs,scene.rs,cycle.rs,module.rs,
  skin.rs}` (`scene::evaluate_with` with an asset reader; `fixtures::sequence` reads only `frames: [sha256]`),
  `tests/acceptance/1729/sequence.test.ts` (the per-frame form through deep-show, Metal only) and
  `tests/acceptance/4868/` (a Rust acceptance file registered as a `[[test]]` of the crate).

## Criterion, tests and twins

The issue's one criterion: `mesh.sequence@1` takes a convert's one-file sequence by its `asset` and plays frame
⌊(t − start) × rate⌋ with linear mixing, matching convert's own output check.

| Test (`plays.rs`) | Asserts | Planted twins it must fail |
|---|---|---|
| `a_converts_one_file_glb_plays_frame_floor_of_t_minus_start_times_rate_mixed_linearly_with_the_next` | at t = start + 1.25, 2 and 0.5 frames, every vertex within 1e-5 m of the check's mixed position | `plays_from_time_zero_ignoring_start`, `plays_the_frame_without_mixing` |
| `every_mesh_object_plays_from_its_frames_root_node_in_scene_node_order` | the same readings, both objects drawn | `plays_only_the_first_child`, `plays_root_nodes_in_node_array_order` |

Each test first runs its twins through the same comparison and requires each to fail, then evaluates the real scene.

## The fixture

Built by the test as a binary .glb in the convert's layout: `extras.sequence {frame_rate: 24, start: 0.5, frames: 4}`;
four root nodes listed in frame order in `scenes[0].nodes` but stored in reverse in `nodes`; each holds two children
named `/cloth/clothShape` and `/flag/flagShape`, one triangle each, with shared `indices` and `TEXCOORD_0` and a
`POSITION` per frame. The cloth rises by y = 0, 1, 3, 7 m over the frames; the flag moves by z = 0, 2, 2.5, 6 m. The
scene holds a camera and `seq: mesh.sequence@1 {asset, source: job, interpolate: linear, paint}`, with no
`frame_rate` or `start` on the item: the timing comes from the asset. Positions are read from every solid of the
evaluated scene (`mesh.positions` through `model`), so one solid or one per object both count.

## Choices where the issue left room

1. Timing is read from `extras.sequence`; the item names neither `frame_rate` nor `start`.
2. `interpolate: linear` is set on the item, so the test doesn't depend on the kind's default.
3. Vertex counts aren't compared: each expected vertex must have a drawn one within 1e-5 m.

## Run it

Needs no binaries, no deep-hook and no workspace build: cargo builds the crate's test target. The `[[test]]` entry is
in `crates/deep-canvas-scene3d/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked --no-fail-fast -p deep-canvas-scene3d --test acceptance_5143_plays
```

Not run by this job: it was granted no build or test unit. Expected at the base: both tests fail at the real scene,
refused `out_of_range` at the item's `frames`, since the base's `fixtures::sequence` reads only `frames`; the twin
assertions before it hold.
