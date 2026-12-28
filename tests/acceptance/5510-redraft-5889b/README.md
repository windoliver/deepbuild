# Acceptance tests for #5510: a one-file mesh sequence pairs its objects by path, not by child order (blind redraft b for #5889)

Written blind by a job that saw only issue #5510's text, the design and a git-less export of the base commit
`acee732048` (main). No branch, PR or commit after the base was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #5510: its opening, Scope, the three criteria, Proof and Depends on. Each ID is `#5510.` plus the first 8 hex
  digits of the SHA-256 of the criterion's `- [ ]` text, trimmed, white space collapsed (checked here with `shasum`).
- `AGENTS.md` (Proof), `docs/technical-design.md` ("Tests written first", "Dogfooding"), and in
  `docs/canvas-primitives.md` the sections "Mesh sequence `mesh.sequence@1`" (frame f is the floor of
  (t − start) × frame_rate, mixed with the next when the topology holds, seeking equals playing) and "Asset job"
  (an Alembic convert writes positions in world space, one frame per sample). `node scripts/design-section.mjs
  --issue 5510` printed BLOCKED in the export (no git), so the sections were read by hand.
- At the base: `crates/deep-canvas-scene3d/src/fixtures.rs` (`played`, `Played::pairs`, `Played::load`,
  `sequence`, its unit tests' one-file converter layout), `src/gltf.rs` (`sequence`, `frame`, `mesh`), `src/scene.rs`
  (`Refused`, `evaluate_with`, the `mesh.sequence@1` arm, `Solid`), `src/spec.rs` (`mesh_sequence`), `src/geom.rs`
  (`Mesh`), `packages/jobs/asset-tools/check/abc.mjs` (the convert check), `lint/canvas/clippy.toml`,
  `scripts/canvas-lint.mjs`, and `tests/acceptance/3527/`, `tests/acceptance/1832/README.md` and
  `tests/acceptance/5509/README.md` for the house form and the line twins.

## Criteria, tests and twins

Every test reads the evaluated geometry through `deep_canvas_scene3d::scene::evaluate_with` on a document with one
`mesh.sequence@1` item `seq` (`asset`, `interpolate: linear`), reading the solid `seq`'s mesh, placed by its model
matrix, as one centre per triangle, sorted by x. Each file first checks its fixture with its own .glb decoder
(`glb.rs`, independent of the crate's reader) and prints which case used a modified file.

| Criterion | ID | File, test | Asserts | Twins it must fail on |
|---|---|---|---|---|
| 1 | `#5510.a38dd193` | `stationary.rs`, `reversing_only_the_second_frames_children_keeps_both_stationary_centres_on_seek_and_play` | The copy with frame 1's child list reversed (and nothing else changed, checked) plays centres at x = 0 and 10 m (y = z = 0) within 0.00001 m at 0, 0.25 and 0.5 s, on seek (fresh evaluations at 0.5, 0, 0.25 s) and on play (one `Labels` through 0 to 0.5 s in 1/16 s steps) | `pairs-by-child-position` |
| 1 | `#5510.a38dd193` | `real_conversion.rs`, `a_real_converted_two_part_sequence_plays_the_same_with_its_second_child_list_reversed` | The real converted file from `$DEEP_5510_CONVERTED_GLB`: records frames 0 and 1's child paths (two unique, non-empty, the same set in both, two distinct centres); the copy with frame 1's children reversed differs only there and decodes the same per path; at frame 0's time, halfway and frame 1's time the copy plays the original's triangle centres, and at the endpoints the decoded triangles. With no file: `BLOCKED: ...; this is not a pass` | `pairs-by-child-position` (only when a file is given) |
| 2 | `#5510.bdcdf6da` | `moving.rs`, `reversed_with_right_at_12_m_puts_the_centres_at_0_and_11_m_at_a_quarter_second` | Frame 1 holds `/right` at 12 m and its children reversed; at 0.25 s, on seek and on play, the centres are 0 and 11 m within 0.00001 m | `holds-the-first-sample`, `pairs-by-child-position` |
| 3 | `#5510.c73f62b2` | `ambiguous.rs`, `a_second_frame_naming_one_path_twice_is_refused_naming_the_frame_and_path_and_never_mixed` | Frame 1's second child renamed `/left`, so it names `/left` twice. At 0.25 and 0.5 s evaluation is refused at a path whose words hold `1` and `left`; at 0 s it is refused the same way or presents frame 0 alone (0 and 10 m). Anything presented at 0.25 or 0.5 s fails | `takes-a-doubled-path` |

### The twins (`twins.json`, `twins/<name>/lines.json`)

| Twin | Wrong program | What the test sees |
|---|---|---|
| `pairs-by-child-position` | `gltf::sequence` keeps each frame's children in file order (its sort by path a no-op) and `Played::pairs` compares only how many paths two frames hold: the issue's "player pairing by child position" | At 0.25 s both stationary triangles mix to x = 5 m (`stationary.rs`); the moving case reads 5 and 6 m (`moving.rs`) |
| `holds-the-first-sample` | `sequence` mixes only when the fraction passes 1, so it holds frame f: the issue's "player that holds the first sample" | 0 and 10 m at 0.25 s where 0 and 11 m are due (`moving.rs`) |
| `takes-a-doubled-path` | `played` never refuses a frame that names one path twice | At 0.25 s the file is presented (frame 0 held) instead of refused (`ambiguous.rs`) |

Each `find` was checked to match exactly one whole line of the base file. The twins were not laid or built here
(no cargo allowed in this job); each wrong line is ordinary Rust over the same names.

## Choices where the issue leaves room

1. **Linear playback.** The criteria's 0.25 s values (11 m) need mixing, and the Scope names "linear playback",
   so the item sets `interpolate: linear`. It also sets `frame_rate` and `start` to the file's own (2 and 0 s, or
   the converted file's `extras.sequence`), so no param default can override the file's timing.
2. **The fixture.** Two frames in the base's one-file layout (`fixtures.rs` unit tests): one root node per frame,
   unmeshed, whose meshed children carry the object paths `/left` and `/right` as names; one mesh and POSITION per
   child, one shared u32 index accessor. Each triangle is (x − 1, −1, 0), (x + 1, −1, 0), (x, 2, 0), centred at
   (x, 0, 0). The reversed copy is made from the original by reversing only frame 1's `children` array, and the
   test checks that nothing else differs.
3. **Centres.** With identical triangles the two objects can't be told apart in the drawn mesh, so the centres are
   compared as a set sorted by x; within tolerance means a squared distance of at most 1e-10 m².
4. **Seek and play.** Seek: fresh evaluations out of order. Play: one label cache through increasing times.
5. **Naming the frame and conflicting path** (criterion 3): the refusal's path split on non-alphanumerics holds the
   words `1` (frame 1, 0-based as the base counts) and `left`. A refusal at load or at evaluation both count.
6. **The real conversion.** No converted two-part asset exists at the base, and running the convert job needs the
   private runner, so the comparison reads a .glb the convert job wrote from an Alembic source of the two triangles
   `/left` and `/right`, given as `DEEP_5510_CONVERTED_GLB`. Without it the test fails `BLOCKED:` for that
   comparison, as the Proof says; the synthetic tests don't depend on it. Its decoder reads float VEC3 positions
   and u8/u16/u32 indices of triangle primitives only; a quantized or compressed file fails naming that.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo test -p deep-canvas-scene3d --no-fail-fast \
  --test acceptance_5510_redraft_5889b_stationary --test acceptance_5510_redraft_5889b_moving \
  --test acceptance_5510_redraft_5889b_ambiguous --test acceptance_5510_redraft_5889b_real_conversion
```

For the real comparison add `DEEP_5510_CONVERTED_GLB=<path to the converted .glb>`. `glb.rs` is no target; each
test file includes it as `mod glb;`. Nothing needs the GPU, nothing is timed, nothing waits. `lane.json` runs the
folder alone as cargo binaries.

## What to expect at the base

Not run (this job may not run cargo). From reading the base: `gltf::sequence` already sorts each frame's meshed
children by name, `pairs` compares the paths, and `played` refuses two equal adjacent paths at
`items/seq/params/asset/frames/1/left`. So `stationary.rs`, `moving.rs` and `ambiguous.rs` are expected to pass at
the base, and each to fail at its assertion on its twins above. `real_conversion.rs` is expected to fail `BLOCKED:`
wherever no converted file is given.
