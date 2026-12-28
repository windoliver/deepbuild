# Acceptance tests for #2142: the 3D scene module's seven defects

Written first, from issue #2142 (its scope, its seven acceptance criteria, its "What goes wrong today" and its proof
line), the three design sections it links (canvas primitives: Look `look@1`: print finishes; Level of detail: proxies;
Material: texture maps, printed by `node scripts/design-section.mjs --issue 2142`) and base commit `6f374693a` (main),
by a job that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The issue's line numbers are from an older branch. What was read at the base instead:
`crates/deep-canvas-scene3d/src/frames.rs` (`Frames::new`, `with_program`, `at`, the private `fast_path` and the unit test
`each_frame_on_the_fast_path_is_the_whole_evaluation`, whose document `fast_path_print.rs` copies), `look.rs`
(`Look3::read`, its `print`, the definition AC7 searches for and the one `ops::` use inside it), `scene.rs` (where the
whole evaluation sets `print` from `deep_canvas_marks::print::frame`, `evaluate`, `evaluate_with`, `Assets`, `Shape`),
`crates/deep-canvas-marks/src/print.rs` (`read`, `Grain`, `Frame`, `step`), `sets.rs` (`read_light`: the `from_file`
rescale that runs only when `range` is absent), `light.rs` (`light`: `at("range", auto)`, `auto_range`), `ies.rs`
(`parse`, the LM-63 type C format, `lumens`), `lod.rs` (`Lod`, `Proxy`, `Level`, `levels`), `scene/scattered.rs`
(`lod_of`, which sets `proxy_source`), `gltf.rs` (`split`, `buffer`, which already returns a `Cow`, `numbers_in`,
`mesh`), `geom.rs` (`Mesh`); `crates/deep-scene3d-render/src/proxy.rs` (`proxy_of`, its store `PROXIES`, a `Kept` under
`PROXY_GAUGE` bounded at 1,024 entries and 64 MB, and the public `made` and `resolve`), `mesh.rs` (`geometry`, `push`,
`vertices` and the 15-float vertex layout), `lib.rs`'s re-exports; `crates/deep-canvas/src/gauge.rs` (`Gauge`, `all`,
`Kept`); the suites `tests/acceptance/2657/` and `3024/` (README, BASE-FAILURE, `Cargo.toml` entries) as conventions.

## What each test checks

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| AC1 the fast path moves what reads t | `fast_path_print.rs`, `ac1_each_frame_under_a_stepping_grain_equals_the_whole_evaluation` | `Frames::new`, `Frames::at`, `scene::evaluate` | The fast path test's document (with and without its orbit channel) under a look whose finish has `grain: {amount: 4%, rate: 24}`; at frames 17, 600, 1800, 3000 and 3599 of 60 fps, all past one grain step, `Frames::at`'s scene equals the whole evaluation's: first its `print` (naming both grain steps), then the whole scene. |
| AC2 a proxy's hash reads its ratio | `proxy_hash.rs`, `ac2_one_mesh_and_hash_proxied_at_two_ratios_gives_two_level_hashes` | `scene::evaluate`, `deep_scene3d_render::proxy::made` | Two equal `ball@1` items (one mesh, one source hash, checked) under proxy bands of ratio 0.5 and 0.25; after `made` the two proxy levels keep different triangle counts and have different hashes (both printed). |
| AC3 one bitangent sign | `tangent_sign.rs`, `ac3_every_mesh_gives_the_bitangent_one_sign_against_dp_dv` | `deep_scene3d_render::{geometry, vertices}` (a hook, below) | Over every triangle of the unit box, cylinder and sphere and of a mesh with no tangents (two patches, one with its u mirrored) whose tangents `vertices` makes, the sign of `dot(cross(n, t) * w, dP/dv)` at each corner, dP/dv from the triangle's positions and uv0; it fails when two signs occur, listing each part's counts (box faces, cylinder side, top cap, bottom cap, sphere, generated). Either sign passes, since the issue leaves the side to the owner. |
| AC4 range auto takes the file's lumens | `range_auto.rs`, `ac4_from_file_with_range_auto_takes_the_files_lumens_as_no_range_does` | `scene::evaluate_with` with an asset reader, `ies::parse` | `fixtures/uniform-4000lm.ies` states 4,000 lm (checked); a `light.point@1` with `power: from_file` and that distribution, read with `range: "auto"` and with no `range`, gets equal ranges; the no-range one equals a `power: 4000` lamp's (so a fix that drops the rescale fails). |
| AC5 the proxy store is bounded | `proxy_store.rs`, `ac5_a_hundred_proxies_of_a_hundred_hashes_leave_at_most_64_in_the_store` | `proxy::made`, `deep_canvas::gauge::all()` | One ball's proxy source given 100 different hashes, `made` once per hash (each makes a proxy); the store's own gauge, `PROXIES` (#1431: every long-lived store keeps a gauge of its entries), then reads between 1 and 64 entries. |
| AC6 an accessor read borrows | `glb_borrow.rs`, `ac6_reading_a_binary_files_thirty_primitives_copies_its_binary_chunk_zero_times` | `gltf::mesh` | A GLB of 30 quad primitives (120 accessors) whose binary chunk ends in 4 MiB nothing reads; a counting global allocator counts, on this thread, the allocations at least the chunk's length while `mesh` reads it once: zero. The mesh equals the file's positions, uv0 and indices and the mesh read from the same data as a data URI. |
| AC7 no function nothing calls | `dead_export.rs`, `ac7_the_word_is_nowhere_in_the_tree_and_the_crate_builds_with_no_unused_import` | `git grep -w`, `cargo check` | The word is found in no tracked file under `crates`, `packages`, `scripts`, `docs`, nor in any code file (`.rs`, `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`) under `tests`; then `cargo check --locked -p deep-canvas-scene3d --lib` in `target/acceptance-2142` succeeds and prints no `unused import` warning in that crate. |

AC6 counts every copy of the chunk while `mesh` runs, wherever it is made: at the base `buffer` already borrows it,
and the one copy left is `split`'s `body.to_vec()`, so the test fails at the base on one copy, not 120.

AC7's search leaves out `reports/` (the audit that found the function) and the non-code files under `tests/` (issue
snapshots such as `tests/acceptance/2063/fixtures/open-issues-2026-11-14.json` and this README): they quote the
issue, they don't call anything. `dead_export.rs` spells the word in two halves so it doesn't find itself.

## The one public hook the implementer adds (AC3)

The unit meshes and the generated tangents are reachable from no test target at the base: `mod mesh` is private and
`geometry` is `pub(crate)`. AC3 needs, in `crates/deep-scene3d-render`:

- `mesh.rs`: `pub fn geometry(shape: deep_canvas_scene3d::scene::Shape) -> (Vec<f32>, Vec<u32>)` (today
  `pub(crate)`), unchanged in meaning: the unit mesh's interleaved vertices and its triangle indices.
- `lib.rs`: `pub use crate::mesh::{geometry, vertices};` beside the existing `pub use crate::mesh::tangents_derived;`.

`tangent_sign.rs` reads each vertex as the base's layout has it, 15 floats: position at 0, normal at 3, the packed
color at 6, uv0 at 7, uv1 at 9 and the tangent (xyz, handedness in w) at 11.

## Run them

**The implementer adds these entries** (this job may write only here):

To `crates/deep-canvas-scene3d/Cargo.toml`:

```toml
# Issue #2142: the acceptance tests, written blind in tests/acceptance/2142 (README there).
[[test]]
name = "acceptance_2142_fast_path_print"
path = "../../tests/acceptance/2142/fast_path_print.rs"

[[test]]
name = "acceptance_2142_range_auto"
path = "../../tests/acceptance/2142/range_auto.rs"

[[test]]
name = "acceptance_2142_glb_borrow"
path = "../../tests/acceptance/2142/glb_borrow.rs"

[[test]]
name = "acceptance_2142_dead_export"
path = "../../tests/acceptance/2142/dead_export.rs"
```

To `crates/deep-scene3d-render/Cargo.toml`, after #3256's:

```toml
# Issue #2142: the acceptance tests, written blind in tests/acceptance/2142 (README there).
[[test]]
name = "acceptance_2142_proxy_hash"
path = "../../tests/acceptance/2142/proxy_hash.rs"

[[test]]
name = "acceptance_2142_tangent_sign"
path = "../../tests/acceptance/2142/tangent_sign.rs"

[[test]]
name = "acceptance_2142_proxy_store"
path = "../../tests/acceptance/2142/proxy_store.rs"
```

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
  cargo test --locked -p deep-canvas-scene3d --no-fail-fast \
  --test acceptance_2142_fast_path_print --test acceptance_2142_range_auto \
  --test acceptance_2142_glb_borrow --test acceptance_2142_dead_export
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
  cargo test --locked -p deep-scene3d-render --no-fail-fast \
  --test acceptance_2142_proxy_hash --test acceptance_2142_tangent_sign --test acceptance_2142_proxy_store
```

Each file is its own test binary holding one test, so no other test shares its process: the allocation count of
`glb_borrow.rs` is per thread anyway, and the `PROXIES` gauge `proxy_store.rs` reads sums only that binary's calls.
Nothing needs the GPU, a timing or `--test-threads=1`. `dead_export.rs` starts `cargo check` itself, in its own target
folder (`target/acceptance-2142`), since the running `cargo test` holds the shared one; its first run there checks the
crate's dependencies, a few minutes under load. `lane.json` says the folder runs alone; it holds no vitest file.

`BASE-FAILURE.txt` holds the runs at the base.
