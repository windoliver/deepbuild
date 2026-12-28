# Acceptance tests for #5510: a converted mesh sequence pairs its parts by full object path

Written blind (redraft `5889a`) by a job that saw only issue #5510, the design and the base commit `acee732048`
(main), as a git-less export. No branch, PR or commit after the base was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #5510: its opening, Scope, three criteria, Proof and Depends on.
- `AGENTS.md` (Proof), `docs/technical-design.md` ("Tests written first", "Dogfooding"), and in
  `docs/canvas-primitives.md` "Mesh sequence `mesh.sequence@1`" (frame f is the floor of (t − start) × frame_rate,
  mixed with the next frame when the topology holds, so seeking equals playing). `node scripts/design-section.mjs
  --issue 5510` needs git and printed `BLOCKED` in the export.
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/gltf.rs` (`split`, `mesh`, `sequence`, `frame`),
  `src/fixtures.rs` (`Played`, `played`, `sequence` and its unit tests' one-file layout, `convert_sequence`),
  `src/scene.rs` (`Refused`, `Solid`, `Layer3`, `Scene`, `evaluate_with`, where `mesh.sequence@1` is drawn),
  `src/spec.rs` (`mesh_sequence`), `src/skin.rs`'s test (how a test reads a solid's placed mesh),
  `lint/canvas/clippy.toml`, `tests/acceptance/1832/README.md` (the line form), and `tests/acceptance/3527/`,
  `2142/`, `5509/` and `1990-redraft-b/` for the house form and the converter's one-file layout.

## Criteria to tests

Each ID is `#5510.` and the first 8 hex digits of the SHA-256 of the checkbox's text after `- [ ] `, trimmed, white
space collapsed. Every assertion and panic message starts with it. All tests are in `pairing.rs`, the cargo target
`acceptance_5510_redraft_5889a_pairing`.

| Criterion | Test | Checks | Twins it must fail on |
|---|---|---|---|
| 1 `#5510.a38dd193` | `ac1_identical_stationary_triangles_stay_put_when_the_second_frame_lists_its_children_reversed` | On the modified file (frame 1's child list reversed, nothing else changed, checked first), the `pair` item's two triangle centres are (0, ⅓, 0) and (10, ⅓, 0) m within 0.00001 m at 0, 0.25 and 0.5 s, on seek and on play | `pairs-by-child-position` |
| 1 `#5510.a38dd193` | `ac1_a_real_conversion_with_its_second_child_list_reversed_plays_as_its_decoded_endpoints` | The Proof's real-conversion comparison, below. `BLOCKED` without one | none (`BLOCKED` here) |
| 2 `#5510.bdcdf6da` | `ac2_with_the_reversal_kept_a_right_triangle_moving_to_12_m_is_at_11_m_at_a_quarter_second` | Same reversal; `/right` at 12 m in frame 1 only. At 0.25 s the centres are at x = 0 and 11 m within 0.00001 m, on seek and on play | `pairs-by-child-position`, `holds-on-reorder` |
| 3 `#5510.c73f62b2` | `ac3_a_second_frame_holding_one_path_twice_is_refused_naming_the_frame_and_the_path` | Frame 1's `/left` renamed `/right` (checked first). At 0.25 and 0.5 s, on seek and play, evaluation is refused at a path holding `frames/1` and `right`; at 0 s it is refused so too, or shows the unmixed frame 0 (0 and 10 m) | `skips-duplicate-check`, `names-frame-zero` |

## The fixture: one GLB per case, written in the test

`sequence_file` writes the converter's one-file layout as `fixtures.rs`'s unit tests and #1990's README give it: one
root node per frame in `scenes[0].nodes` (`frame 0`, `frame 1`), each with mesh children named by full object path,
`extras.sequence {frame_rate: 2, start: 0, frames: 2}`, one shared `u32` index accessor `[0, 1, 2]`, and per child a
`VEC3` float position accessor with min and max. A triangle centred at x = c is (c − 0.5, 0, 0), (c + 0.5, 0, 0),
(c, 1, 0), so its centroid is (c, ⅓, 0) exactly. Which case used a modified file (the Proof asks):

- AC1: the plain file (`/left` 0 m, `/right` 10 m in both frames), modified by reversing frame 1's `children` only.
  The test first checks the modified file's frame 0 lists `/left, /right`, its frame 1 the reverse, the plain file's
  frame 1 `/left, /right`, and both binary chunks are byte-equal (the order changed, the scene held fixed).
- AC2: the plain file with `/right` at 12 m in frame 1, modified the same way, with the same checks.
- AC3: the AC1 plain file, modified by renaming frame 1's first child `/right`; no reversal.

The item is `mesh.sequence@1 {asset, interpolate: linear}` in a document with a camera, evaluated through
`scene::evaluate_with` with a store that answers the file for its hash. Centres are read from the item's solids: each
triangle of the solid's mesh, its vertices placed by the solid's model, averaged; sorted by x. **Seek** evaluates
0.5, 0 and 0.25 s in that order, each with fresh `Labels`. **Play** evaluates every 1/60 s from 0 to 0.5 s with one
`Labels`, and reads 0, 0.25 and 0.5 s on the way.

## The real conversion (Proof)

No real converted `mesh.sequence@1` asset is in the base (`packages/jobs/asset-tools/fixtures/convert/` is empty in
the export) and this job may not run a converter, so the second AC1 test takes one from outside:
`DEEP_5510_CONVERTED_GLB` names a converter's one-file `.glb` of a two-part asset. Without it, or when the file is
unreadable, is not such a GLB, lacks `extras.sequence`, has fewer than two uniquely named parts in its first two
frames, or holds positions this test can't decode, the test fails `BLOCKED: … ; this is not a pass`. With it, the
test prints both frames' child paths, decodes each part's endpoint positions itself (f32 `VEC3` from the binary
chunk, in each node's own space as `gltf::frame` reads them), makes a copy with only frame 1's child list reversed,
and requires both the file as converted and the modified copy to draw, at frame 0, halfway and frame 1, exactly the
decoded vertices (halfway: each part's frame 0 and frame 1 vertices mixed by the evaluator's fraction, pairing by
path), compared as sorted point lists within 0.00001 m.

## Choices where the issue leaves room

1. **Linear playback** is `interpolate: linear`; 0.25 s is halfway between the frames at 0 and 0.5 s.
2. **Centres** are triangle centroids in world metres; the two identical triangles can't be told apart, so the
   centres are compared sorted by x. A pairing by child position puts both at 5 m (AC1), and at 5 and 6 m (AC2).
3. **"Refuses it, naming the frame and conflicting path"** (AC3) is a `Refused` whose path holds `frames/1` (the
   second frame, 0-based as `fixtures.rs` counts) and `right`. A refusal at load (every t) or only where frame 1 is
   reached both pass; at 0 s showing frame 0 unmixed is allowed, since nothing is mixed there.
4. **"No mixed frame is presented"** is read as: no `Ok` scene at 0.25 or 0.5 s.
5. **The real-conversion comparison** is one test of its own, tagged with AC1, so a missing conversion blocks only
   that comparison, as the Proof says. A rare risk: two vertices whose x differ by less than the tolerance can sort in
   a different order on each side; none of the written fixtures has such a pair.

## Twins (`twins.json`)

Each twin is its wrong lines over the base's own source (`twins/<name>/lines.json`, the form in
`tests/acceptance/1832/README.md`); every `find` matches exactly once at the base.

| Twin | Lines | Wrong program | Fails |
|---|---|---|---|
| `pairs-by-child-position` | `gltf.rs`: the sort of a frame's parts by path becomes a no-op; `fixtures.rs` `Played::pairs`: two frames pair when they hold as many parts | mixes by child position | AC1 (both centres at 5 m at 0.25 s), AC2 (5 and 6 m) |
| `holds-on-reorder` | `gltf.rs`: the same no-op sort alone | sees the reversed frame as unpaired and holds the first sample | AC2 (0 and 10 m at 0.25 s) |
| `skips-duplicate-check` | `fixtures.rs` `played`: the doubled-path check never fires | presents the ambiguous file | AC3 (`Ok` at 0.25 and 0.5 s) |
| `names-frame-zero` | `fixtures.rs` `played`: the refusal names `frames/{f / 2}` | refuses, naming frame 0 | AC3 (`frames/0/right`) |

## Run it

```sh
cargo test -p deep-canvas-scene3d --test acceptance_5510_redraft_5889a_pairing
DEEP_5510_CONVERTED_GLB=/abs/path/to/converted.glb cargo test -p deep-canvas-scene3d --test acceptance_5510_redraft_5889a_pairing
```

No GPU, clock, network or temp folder. `lane.json` runs the folder alone, as other Rust test binaries of this crate do.

## What I expect at the base

Not run: this job may not build or test. Reading the base: `gltf::sequence` already sorts each frame's parts by name,
`Played::pairs` compares path lists, and `played` refuses a frame whose sorted paths repeat, at
`<item>/params/asset/frames/<f>/<path without its leading slash>`. So I expect the AC1, AC2 and AC3 tests to pass at
the base, each twin to fail its tests as tabled, and the real-conversion test to end `BLOCKED` unless
`DEEP_5510_CONVERTED_GLB` names a converted file. Unsure: whether `evaluate_with` accepts this minimal document as it
does `skin.rs`'s, and whether the converter's real files carry child transforms (`gltf::frame` reads each part in its
own space, and so does the decoding here).
