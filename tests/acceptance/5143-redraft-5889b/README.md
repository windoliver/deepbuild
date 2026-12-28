# Blind redraft (5889b) of #5143's acceptance test: `mesh.sequence@1` plays a convert's one-file sequence

Written blind at base `acee732048` (main) from issue #5143 ("Follow-up from #1990 ... Done when `mesh.sequence@1`
takes a convert's one-file sequence by its `asset` and plays frame floor((t − start) × rate) with linear mixing,
matching convert's own output check"), the design and the base export. No implementation of #5143 after the base, no
branch, PR or commit, was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft (design: Dogfooding).

What was read: AGENTS.md; `docs/technical-design.md` (Mesh sequence, `mesh.sequence@1`, the frame table and
`interpolate` field list); `docs/canvas-primitives.md` (mesh sequence row); `crates/deep-canvas-scene3d/src/spec.rs`
(`mesh_sequence`), `fixtures.rs` (`sequence`, `played`, `Played`, `time`, its unit tests), `gltf.rs` (`sequence`,
`frame`, `mesh`, `split`), `gltf/topology.rs`, `scene.rs` (`evaluate_with`, `Solid`, `Scene`, the `mesh.sequence@1`
arms), `contributed.rs` (`params`, `SharedMesh`), `module.rs`, `lint/canvas/clippy.toml`;
`packages/jobs/asset-tools/check/abc.mjs` (`sequenceHolds`, `framePrimitive`: convert's own output check);
`tests/acceptance/1832/README.md` (line form), `tests/acceptance/3527/` and `4389/` (house form). `node
scripts/design-section.mjs --issue 5143` printed BLOCKED (it needs git), so no linked section was read through it.

## Criterion → test → twins

The issue has no `- [ ]` line; its one criterion is its "Done when" sentence, tagged `#5143`. Every assertion and
panic message in `played.rs` carries the literal `#5143`.

| Criterion | Test (`played.rs`) | Twins it must fail on |
|---|---|---|
| `#5143` | `a_converts_one_file_sequence_by_its_asset_plays_the_floor_frame_mixed_linearly_toward_the_next` | all seven |
| `#5143` | `a_converts_one_file_sequence_without_linear_mixing_plays_the_floor_frame_whole` | `asset-rate-ignored`, `asset-start-ignored`, `frame-rounded-not-floored`, `frames-reversed`, `asset-refused` |

Both tests build, in memory, a .glb in convert's one-file form (as `sequenceHolds` reads it): the scene's root nodes
are the frames in order, `frame 0` to `frame 3`; each root's children are the meshed nodes named by object path,
`/cloth/clothShape` and `/flag/flagShape`, one triangle each with float positions and u32 indices; the root holds
`extras.sequence {frame_rate: 4, start: 0.5, frames: 4}`. Frame k moves both triangles by a different offset
((0,0,0), (1,0,0), (1,2,0), (3,2,1)), so neighbouring frames and mixes of them differ and the path is not a line. The
document is a camera and one item `seq`, `mesh.sequence@1 {asset: <sha>, interpolate}`, with no `frame_rate` or
`start`, so the timing can come only from the asset. It is evaluated through `scene::evaluate_with` with a store that
answers only that sha, and the test reads the positions of solid `seq`'s mesh.

Times are t = 9, 12, 15, 17 and 20 sixteenths of a second (exact in flicks), so (t − start) × rate = 0.25, 1, 1.75,
2.25 and 3. The expected frame and mix are worked out as convert's check works them: f = floor(at + 1e-9), mix = at −
f, mixing toward f + 1 only when it exists; with `interpolate: linear` each vertex must be a + (b − a) × mix of the
two frames' vertices, and with `interpolate: none` frame f whole, within 1e-6 (squared distance ≤ 1e-12; no sqrt).

## Twins (`twins.json`, each `twins/<name>/lines.json`, one line each)

| Twin | File | Wrong program |
|---|---|---|
| `asset-rate-ignored` | `src/fixtures.rs` | the asset's `frame_rate` replaced by 24 |
| `asset-start-ignored` | `src/fixtures.rs` | the asset's `start` replaced by 0 |
| `frame-rounded-not-floored` | `src/fixtures.rs` | round in place of floor (at 1.75 plays frame 2) |
| `never-mixes` | `src/fixtures.rs` | the linear branch needs a fraction above 1, so it never mixes |
| `mixes-from-the-next-frame` | `src/fixtures.rs` | mixes by 1 − fraction |
| `frames-reversed` | `src/gltf.rs` | `sequence` takes the scene's roots in reverse order |
| `asset-refused` | `src/fixtures.rs` | `asset` is refused at `items/seq/params/asset` even with no `frames` |

Each `find` was checked to match exactly once in its base file. A twin that refuses makes `played` panic with its
`#5143` message; the others fail the vertex assertion. `never-mixes` and `mixes-from-the-next-frame` touch only the
linear branch, so the `none` test passes on them.

## Choices where the issue leaves room

- "With linear mixing" is read as the item's `interpolate: linear` (the field the design lists); the `none` test
  holds the floor frame unmixed, as the design's field list gives `none` as the default.
- Times before `start` or past the last frame are not tested: convert's check calls them faults, not frames.
- "Matching convert's own output check" is read as the same frame and mix formula and the same file shape; the
  check itself (Node, Alembic source) is not run.

## Run it

```sh
cargo test -p deep-canvas-scene3d --test acceptance_5143_redraft_5889b_played
```

No GPU, no fixture on disk, no clock, nothing timed. `lane.json` says the folder runs alone as a cargo binary.

## Expected at the base

Both tests should pass at `acee732048`: the base's `fixtures::played` already reads `asset` through
`gltf::sequence` (the asset's `frame_rate` and `start` unless the item sets its own), and `fixtures::sequence`
already floors and mixes linearly. This job could not build or run anything, so that is read from the source, not
observed; the twins were checked only for matching once and for rustfmt, not built.
