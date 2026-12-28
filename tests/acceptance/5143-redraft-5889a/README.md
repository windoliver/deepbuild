# Acceptance tests for #5143: `mesh.sequence@1` plays a convert's one-file sequence (redraft 5889a)

Written blind by a job that saw only issue #5143 (verbatim), the design and the repository at base `acee732048`
(main), as a git-less export. No implementation branch, PR or later commit was seen. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5143. It has no `- [ ]` line; its one criterion is its "Done when" sentence: `mesh.sequence@1` takes a
  convert's one-file sequence by its `asset` and plays frame floor((t − start) × rate) with linear mixing, matching
  convert's own output check. Its tag is `#5143`, carried literally in every assertion and panic message.
- `AGENTS.md`; `docs/technical-design.md` (Dogfooding, the effects/mesh sequence lines); `docs/canvas-primitives.md`:
  "Mesh sequence `mesh.sequence@1`" (fields, `interpolate`, the frame rule) and the asset job's `convert … from: abc`
  line. `node scripts/design-section.mjs --issue 5143` printed `BLOCKED` (it needs git, which the export lacks).
- Convert's own output check, `packages/jobs/asset-tools/check/abc.mjs` (`sequenceHolds`, `framePrimitive`): frames
  are `scenes[scene].nodes`, each frame's parts are that root's children named by their Alembic object path, timing
  is `extras.sequence {frame_rate, start}`, a sample at t plays frame f = floor((t − start) × rate + 1e-9) mixed
  toward frame f + 1 by (t − start) × rate − f.
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/scene.rs` (`evaluate_with`, `Assets`, `Solid`,
  `Layer3`, the `mesh.sequence@1` arms), `src/fixtures.rs` (`played`, `sequence`, its unit tests' one-file layout),
  `src/gltf.rs` (`sequence`, `frame`), `src/spec.rs` (`mesh_sequence`), `src/contributed.rs` (`params`),
  `lint/canvas/clippy.toml`, `scripts/canvas-lint.mjs`, and `tests/acceptance/1832/`, `3527/`,
  `3527-redraft-ac1b/` and `1990-redraft-b/` for the house form.

## Criterion → test → twin

| Criterion | File, test | Checks | Twins (`twins/<name>/lines.json`) |
|---|---|---|---|
| `#5143` | `one_file.rs`, `a_converts_one_file_sequence_plays_the_floor_frame_by_the_files_own_rate_and_start` | at each of the file's 5 sample times t = 0.5 s + k ÷ 30 s, `evaluate_with` draws item `cloth` with exactly the vertices of frame k, both parts | `asset-never-drawn`, `first-part-only`, `rate-from-default-not-file`, `start-from-zero-not-file` |
| `#5143` | `one_file.rs`, `a_converts_one_file_sequence_mixes_linearly_between_the_floor_frame_and_the_next` | at t = 0.5 s + (k + w) ÷ 30 s, w ∈ {¼, ½, ¾}, k ∈ 0..3, the drawn vertices are frame k's + w × (frame k+1's − frame k's) | `nearest-frame-not-floor`, `never-mixes`, `mixes-backwards` |

Each twin is one whole-line edit of the base's source:

| Twin | File | Wrong program | Fails |
|---|---|---|---|
| `asset-never-drawn` | `scene.rs` | a `mesh.sequence@1` arm that draws nothing, store or not: the asset is never taken | first test, "drew no mesh" |
| `first-part-only` | `gltf.rs` | `frame` appends only a frame's first part | first test, a flag vertex missing |
| `rate-from-default-not-file` | `fixtures.rs` | the file's `extras.sequence.frame_rate` replaced by the registry default 24 | first test at k = 1 |
| `start-from-zero-not-file` | `fixtures.rs` | the file's `extras.sequence.start` replaced by 0 | first test at k = 0 |
| `nearest-frame-not-floor` | `fixtures.rs` | the frame is (t − start) × rate rounded, not floored | second test at w = ½ or ¾ |
| `never-mixes` | `fixtures.rs` | `interpolate: linear` no longer read, so the floor frame is held | second test at k = 0, w = ¼ |
| `mixes-backwards` | `fixtures.rs` | the mix weight is 1 − w | second test at k = 0, w = ¼ |

## Choices where the issue leaves room

- **The fixture.** Built in the test as GLB bytes in convert's layout: five frame roots in `scenes[0].nodes`, named
  `frame k`, each with two children `/cloth/clothShape` and `/flag/flagShape` (one triangle each, shared u32 indices),
  `extras.sequence {frame_rate: 30, start: 0.5, frames: 5}`. Frame k's x is k², so frames are not evenly spaced and a
  wrong mix or frame can't land on a right value by linearity. 30 fps and 0.5 s differ from the registry's defaults
  (24, 0), so a reader that drops the file's timing fails. No file is kept on disk.
- **Linear mixing.** The issue says "with linear mixing"; the registry's `interpolate` default at the base is `none`
  while canvas-primitives lists `linear`. The tests set `interpolate: "linear"` and leave the default unread.
- **The item's params.** Only `asset`, `interpolate` and a paint: rate and start come from the file. Times are whole
  flicks (705,600,000 a second), so every sample time is exact.
- **What is compared.** The positions of the `cloth` solids' meshes, in the item's space, as an unordered set: every
  expected vertex is drawn and every drawn vertex is expected, within 1e-6 m (squared distances, no square root, for
  the canvas lint). Vertex order, normals and triangle counts are not read.
- **Outside the frames.** Times before `start` or past the last frame are not read: convert's check refuses them and
  the issue names no canvas behavior there.

## Running

`crates/deep-canvas-scene3d/Cargo.toml` holds:

```toml
[[test]]
name = "acceptance_5143_redraft_5889a_one_file"
path = "../../tests/acceptance/5143-redraft-5889a/one_file.rs"
```

```sh
cargo test -p deep-canvas-scene3d --test acceptance_5143_redraft_5889a_one_file
```

It uses only `deep-canvas-scene3d` and `serde_json`, which the crate already depends on. It needs no tool, file or
network; a look that fails to read fails with `BLOCKED: … ; this is not a pass`. No lane.json: the file is plain CPU
work with nothing timed or shared.

## At base

Expected to pass at the base: `fixtures::played` already reads a one-file `asset` through `gltf::sequence` (frames
from the scene's roots, parts by name, timing from `extras.sequence`) and `fixtures::sequence` floors and mixes as
convert's check does. Each twin is the proof that the tests fail on a wrong program. Nothing was compiled or run by
this job: cargo was not allowed, so the base reading and the twins' failures are expected, not observed.
