# Acceptance tests for #5510: keep parts paired by object path when a one-file mesh sequence changes child order

Written first, blind, from issue #5510, its design sections and base commit `75a54d903b` (main plus the open branch of
PR #5361 for #5143, which #5510 depends on), by a job that never saw an implementation; none existed, and no other
branch, pull request or worktree was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5510 (scope, three criteria, Proof) and #5143 (`mesh.sequence@1` plays a convert's one-file sequence by its
  `asset`).
- `node scripts/design-section.mjs --issue 5510`: "Mesh sequence `mesh.sequence@1`" (frame f = ⌊(t − start) ×
  frame_rate⌋ mixed with the next when the topology holds, seeking equals playing) and "Asset job" (an Alembic convert
  writes per-frame positions for one topology as `mesh.sequence@1` reads them).
- `tests/acceptance/5143/` (README, `plays.rs`): the public surface and the convert's one-file layout.
- `packages/jobs/asset-tools/check/abc.mjs` (`sequenceHolds`, `framePrimitive`): the convert's own check finds frame
  f's child by its object path.
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/{scene.rs,fixtures.rs,gltf.rs,label.rs,geom.rs}`
  (`scene::evaluate_with`, `Refused {code, path}`, refusal paths of the form `items/<id>/params/...`, `Labels` holding
  the session's memo, the one-file reader appending each frame's children in scene order).
- Outside the repo, the private runner's `README.md` (`abc-convert@1.8.12` entry), `abc/abc-convert.cpp` and
  `abc/fixture.cpp`, for the output layout and the writer's build line. Nothing of the runner is copied here.

## Criteria, tests and twins

Every test reads evaluated geometry through `deep_canvas_scene3d::scene::evaluate_with` on a document holding
`seq: mesh.sequence@1 {asset, source: job, interpolate: linear}` and a camera, and takes each drawn triangle's centre
(the mean of its three corners, placed by the solid's `model`). A reading passes when each expected centre has a drawn
triangle within 1e-5 m of it and each drawn triangle is within 1e-5 m of an expected centre. Each test first runs its
planted twins through the same comparison on the same file and requires each to fail.

| Criterion | Test (`pairs.rs`) | Asserts | Planted twins it must fail | File |
|---|---|---|---|---|
| 1, seek | `reversing_only_the_second_frames_child_order_keeps_stationary_parts_at_0_and_10_m_on_seek` | at 0, 0.25 and 0.5 s, each evaluated alone with fresh `Labels`, centres (0, 1, 0) and (10, 1, 0) m | `pairs_children_by_position` (both centres at 5 m at 0.25 s) | stationary, modified: frame 1's children reversed |
| 1, play | `reversing_only_the_second_frames_child_order_keeps_stationary_parts_at_0_and_10_m_on_play` | one `Labels` stepped from 0 to 0.5 s at 60 display frames a second, read at 0, 0.25 and 0.5 s, the same centres | `pairs_children_by_position` | stationary, modified: frame 1's children reversed |
| 2 | `with_the_reversal_a_part_moving_from_10_to_12_m_is_centred_at_11_m_at_a_quarter_second` | at 0.25 s, centres (0, 1, 0) and (11, 1, 0) m | `holds_the_first_sample` (/right at 10 m), `pairs_children_by_position` (6 m and 5 m) | moving, modified: frame 1's children reversed |
| 3 | `a_second_frame_holding_one_path_twice_is_refused_naming_the_frame_and_the_path` | at 0.25 s `evaluate_with` returns `Refused`, and its code and path name frame 1 and `/left` | `presents_the_first_child_with_each_path` (presents a frame), `refuses_naming_the_missing_path` (refuses naming `/right`) | stationary, modified: frame 1's `/right` child renamed `/left` |

Every case used a modified file; no criterion is read on an unmodified conversion.

## The fixture and its provenance

Converted at test time, never stored in the tree. The test builds `two-parts.cpp` with `/usr/bin/clang++` against
Homebrew's Alembic 1.8.12 in `/opt/homebrew` (the runner README's build line), writes two Ogawa files and converts each
with the private runner's real `abc/abc-convert` (`$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`), into
`target/tmp/acceptance-5510-<pid>/`:

- `stationary`: PolyMeshes `/left` and `/right` directly under the top, two samples at 1/2 s from 0 s, one triangle
  each, corners (x − 1, 0, 0), (x + 1, 0, 0), (x, 3, 0), so each is centred at (x, 1, 0): `/left` at x = 0 m in both
  samples, `/right` at x = 10 m in both.
- `moving`: the same, with `/right` at x = 12 m in sample 1.

Before any reading, the test checks the real conversion and records its layout: generator `abc-convert@1.8.12`,
`extras.sequence` frame_rate 2 and start 0, two frame roots, and the same child paths, `/left` and `/right`, in the
same order in both frames. It then makes a copy in which only frame 1's `"children":[…]` list is reversed, byte for
byte the same length, and decodes the copy independently of the crate (its own .glb reader): frame 0 lists the
recorded order, frame 1 the reverse, and by path `/left` is centred at 0 m and `/right` at 10 m (12 m in frame 1 of
`moving`). For criterion 3 the copy renames frame 1's `/right` node to `/left` (the mesh it draws is unchanged), and
the decoded paths are `[/left, /right]` then `[/left, /left]`.

The expected layout comes from the runner's `abc-convert.cpp`: nodes 0 and 1 are frame 0's `/left` and `/right`,
node 2 its root `frame 0`, nodes 3 and 4 frame 1's children and node 5 its root, so the copy's only change is
`"children":[3,4]` to `"children":[4,3]`; the test derives the list from the file rather than assuming it.

Where the convert, the Alembic library or the writer's build is missing, each test fails `BLOCKED: …; this is not a
pass`, never PASS.

## Choices where the issue left room

1. **Centres** are full 3D triangle centres, (x, 1, 0), within 1e-5 m; the issue names only x, and y and z don't move.
2. **Seek and play**: seek evaluates each time alone with fresh `Labels`; play evaluates 31 consecutive display frames
   (1/60 s apart) with one `Labels`, the session state `evaluate_with` keeps between frames. Criterion 2 names neither,
   so it is read on seek.
3. **The duplicated path**: frame 1's `/right` is renamed `/left`, keeping both frames at two children, so the only
   ambiguity is `/left` held twice. The refusal must name `/left` (or `~1left`, its JSON-pointer spelling) and frame 1
   as the token `frame` or `frames` followed by `1` (`frames/1`, `frame 1`, `frame[1]`), 0-based as the per-frame form's
   `frames/<k>` and the convert's root names (`frame 1`) count. A refusal naming only `/right` as missing fails.
4. **No mixed frame presented** is read at 0.25 s, the only time between the two frames; a refusal there presents none.
   The issue lets loading or evaluation refuse, so 0 and 0.5 s are not required to refuse.
5. **Holding the first sample** is a player that draws sample 0 at every time; at 0.25 s it reads the same as one that
   never mixes.

## Run it

Needs the private runner's `abc/abc-convert`, Alembic under `/opt/homebrew` (`brew install alembic`) and
`/usr/bin/clang++`; no deep-hook and no workspace build. The `[[test]]` entry is in
`crates/deep-canvas-scene3d/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-canvas-scene3d --test acceptance_5510_pairs --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked --no-fail-fast -p deep-canvas-scene3d --test acceptance_5510_pairs
```

Not run by this job: a probe of the writer's build and the conversion, and the test target's build, each got no build
grant within 30 minutes (`INCONCLUSIVE no grant`), and the suite's run at the base, queued under `--wait 60`, had no
test grant when the job's hour of testing ran out and was stopped by its own task. So there is no BASE-FAILURE.txt.
The file passes `rustfmt --check` only; it has not been compiled. Expected at the base: the first three tests fail at 0.25 s only, both triangles drawn centred at 5 m
(stationary) or at 6 m and 5 m (moving), since the base's one-file reader appends each frame's children in scene order
and mixes the merged buffers by position; the fourth fails because the base presents a mixed frame at 0.25 s instead
of refusing. The twin assertions before each hold.
