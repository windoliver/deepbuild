# Acceptance tests for #4402: a zero-copy GLB loader and packed, meshopt-ordered GPU-ready meshes

Written first, from issue #4402 (its scope, its three acceptance criteria, its proof line and its one comment), the two
design sections it links (canvas primitives: The cost model, its "Cold, warm and while authoring" and `heavy.scene`;
technical design: Scenes, physics and the canvas core), printed by `node scripts/design-section.mjs --issue 4402`, and
base commit `b4a7767487` (main), by a job that never saw an implementation; none existed. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

AGENTS.md; the issue and its comment (at `main` the per-accessor `bin.to_vec()` is gone and `accessor` still returns
`Vec<Vec<f64>>`); at the base: `crates/deep-canvas-scene3d/src/gltf.rs` (`split`, which borrows the GLB's binary
chunk, `provided`'s one `bytes.to_vec()` for a `gen@1` output, `buffer`, `accessor`, `accessor_in`, `numbers_in`,
`accessor_rows` and its normalized scaling, `mesh`), `gltf/probe.rs` (`PLANTED`, `plant`, `planted`: a process-wide
`OnceLock`), `geom.rs` (`Mesh`), `scene/scattered.rs` (`asset_mesh`, which reads the asset on every evaluation and names
its content key `"{sha256}#{node}"`), `frames.rs` (`Frames`, `Reader`); `crates/deep-scene3d-render/src/mesh.rs`
(`FLOATS`, `vertices`, `tangents_derived`, `Mesh::of`, `upload`), `lib.rs` (`built_mesh`, the per-renderer mesh cache,
`Counts::meshes_built`, the re-exports) and its `Cargo.toml` (meshopt is the renderer's, "so scene3d ... links no
C++"); `crates/deep-gpu-layer` (`--planted` reaches `gltf::plant`); `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
`idleSince`, `fingerprint`); `scripts/lanes.mjs`; as conventions `tests/acceptance/2142/` (counting allocator,
`[[test]]` entries), `3016/` (the heavy GLB grid, noop device, `Frames`), `4372/` (heavy.scene, peak resident memory,
`suites.mjs`), `4393/` and `4393-redraft-speed/` (a probe built on the change and on the merge base, timed grants).

## What each test checks

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| AC1 `#4402.ba33b592` | `ac1-heavy-load.test.mjs`, "reading each 50,451-vertex GLB makes at most 64 more fresh heap allocations than reading its 12-vertex twin: none per vertex" | `gltf::mesh`, through `probe/main.rs count` | heavy.scene's eight GLBs (`glb.rs` `grid(k, HEAVY)`, k 0 to 7: 250 × 200 quads, 50,451 vertices, 100,000 triangles each, read as such) and each one's 12-triangle twin (`grid(k, LIGHT)`, 2 × 3 quads, same accessors); a counting global allocator counts fresh allocations on every thread while `gltf::mesh` reads each: the heavy read makes at most 64 more than its twin. |
| AC1 | same file, "reading each GLB makes no allocation the size of the file or of its binary chunk: no full-buffer clone" | same | During each heavy read, no allocation or growth to the file's length or the binary chunk's (2,814,432 bytes), up to 64 bytes over. |
| AC1 | same file, "a cold load of the eight GLBs in a fresh process takes at most a fifth of the merge base's loader's p50 time and at most a quarter of its peak loader resident memory, in each of five runs on the reference Mac" | `probe/main.rs load`, built on this checkout and on the merge base | The change's probe writes the eight GLBs; under a `timed` grant, a warm-up and five runs, each three fresh-process loads a side, alternating; each run's change p50 over base p50 of the load time and of the peak loader resident memory; `judgeLimit` against 1/5 and 1/4. Every load reads 8 files, 403,608 vertices and 800,000 triangles. |
| AC2 `#4402.f426aab9` | `packed.rs`, `ac2_a_second_open_of_the_eight_heavy_meshes_uploads_them_with_no_vertex_packed_on_the_cpu` | `Frames`, `Renderer`, `draw_offscreen` on the noop device, `vertices_packed` (added) | A document of the eight heavy `mesh.asset@1` items opened twice, each time evaluated afresh and drawn by a fresh renderer on a fresh noop device. The second open builds the 8 meshes and uploads at least their f32 positions and u32 indices, and `vertices_packed()` doesn't move during it. |
| AC2 | `packed.rs`, `ac2_the_cached_packed_mesh_holds_the_files_triangles_in_an_order_meshopt_models_with_at_least_10_percent_fewer_vertex_transforms` | `mesh::packed`, `mesh::Packed` (added), `meshopt::analyze_vertex_cache` | After an open draws the document, the cached packed mesh of `"{sha256 of mesh 0}#0"` holds `FLOATS` floats a vertex and the file's 300,000 indices, its triangles equal the file's by their corners' positions and winding, and a 16-entry vertex cache transforms at least 10% fewer vertices for its index order than for the file's. |
| AC3 `#4402.c5b701b9` | `ac3-loader-suites.test.mjs`, one test a folder: 420, 420-redraft-5544, 423, 425, 2142 | git, vitest, `cargo test --test` | Each folder is the merge base's byte for byte, and every vitest file and wired cargo test the lanes run from it passes, none blocked or inconclusive, as `4372/ac5-suites.test.mjs` does. |
| AC3 | same file, "gltf::mesh reads a normalized unsigned-short TEXCOORD_0 as fractions of 65,535 and each TANGENT row with the bitangent sign the file holds" | `gltf::mesh`, through `probe/main.rs check` | `glb.rs` `quad_with_normalized_uv_and_signed_tangents`: uv0 within 1e-6 of `u16 / 65535` (0.5000076 for 32,768), tangents within 1e-6 of the file's, signs +1, −1, +1, −1. |
| AC3 twin | same file, "planted quantized_unnormalized: ..." | `gltf::plant` | The same read under `quantized_unnormalized` (in `gltf::PLANTED`) fails on uv0. |
| AC3 twin | same file, "planted tangent_sign_flipped: ..." | `gltf::plant` (the name added) | The same read under `tangent_sign_flipped` (in `gltf::PLANTED`) fails on the tangents. |

## The surfaces the implementer adds

In `crates/deep-canvas-scene3d`:

- `gltf::PLANTED` lists `"tangent_sign_flipped"`. With `gltf::plant("tangent_sign_flipped")`, `gltf::mesh` returns each
  TANGENT row with its w, the bitangent sign, negated.

In `crates/deep-scene3d-render` (meshopt is this crate's; the scene crate links no C++):

- `pub fn vertices_packed() -> u64`, re-exported at the crate root beside `tangents_derived`
  (`pub use crate::mesh::{geometry, tangents_derived, vertices, vertices_packed};`): how many vertices this process
  packed on the CPU into the GPU vertex layout. Each call of `vertices` adds its mesh's vertex count, and so does any
  other CPU packing for an upload, the making of a cached packed mesh included. A mesh uploaded from its cached packed
  buffer adds none.
- `pub struct mesh::Packed { pub vertices: Vec<f32>, pub indices: Vec<u32> }`: a mesh as the renderer uploads it,
  `mesh::FLOATS` floats a vertex in the layout `vertices` writes (position at 0), its indices in the order meshopt's
  vertex-cache optimization left them.
- `pub fn mesh::packed(source: &str) -> Option<std::sync::Arc<mesh::Packed>>`: the cached packed mesh of the
  `mesh.asset@1` whose content key is `source`, `"{sha256}#{node}"` as `scene/scattered.rs` `asset_mesh` names it
  (`node` as JSON prints it: `0`), once a renderer has uploaded it; `None` before.

## Planted twins

- `quantized_unnormalized`, at the base already: drops normalized integer scaling. Must fail the uv0 read.
- `tangent_sign_flipped`, added: flips each tangent's bitangent sign. Must fail the tangent read.

The suites' runners can't plant the loader: `gltf::plant` is chosen once a process, by `deep-gpu --planted` or the mesh
probe. So the twins run this folder's normalized-integer accessor and tangent-sign read, in the probe, under each plant.

## Readings where the issue leaves a choice

- **heavy.scene's GLBs.** The design's `heavy.scene` places 8 mesh assets of 100,000 triangles; `3016/fixture.rs`
  makes each as a GLB grid of 250 × 200 quads with positions, normals, uv0 and u32 indices, rippled by `k`. `glb.rs`
  makes the same. The light twin swaps each for 12 triangles, as the design's twin swaps each for a 12-triangle box.
- **"inside gltf.rs".** The loader's public entry, `gltf::mesh`, whole: the `geom::Mesh` it returns is counted with it.
- **"0 per-vertex heap allocations".** Fresh allocations (`alloc`, `alloc_zeroed`) on any thread; a buffer's regrowth
  (`realloc`) isn't one, so output buffers grown by pushing cost nothing. A loader allocating per vertex makes about
  50,000 more for a heavy GLB than for its twin; 64 leaves room for chunked or threaded decoding, and the proof line's
  "O(primitives)".
- **"0 full-buffer clones".** An allocation within 64 bytes over the file's length or its binary chunk's (an
  `Arc<[u8]>` adds 16). Not "at least the chunk's length", as `2142/glb_borrow.rs` counts (it still runs, in AC3): a
  15-float packed buffer of a heavy grid, 3,027,060 bytes, outgrows its 2,814,432-byte chunk.
- **Cold load.** A fresh process reads the eight files and loads each with `gltf::mesh`, keeping every mesh, as the
  scene keeps all eight; timed inside the process from before the first read to after the last mesh. The files sit in
  the OS cache: cold is the process, as the cost model's cold timing starts in a fresh one.
- **Peak loader RSS.** The process's peak resident set (`getrusage`'s `ru_maxrss`) after the loads less before them.
- **"by >= 5x p50" and "by >= 4x".** Each run's change p50 over the base p50 of three fresh-process loads a side, judged
  by `judgeLimit` against 1/5 and 1/4 on five runs after a warm-up. Off a reference Mac, or loaded, it's INCONCLUSIVE.
  A run's idle cores add the probe's own CPU back, so a threaded loader doesn't read as load.
- **The merge base's loader.** `git archive` of the merge base's tree (all but `docs/`) under
  `target/acceptance-4402/`; the probe is its own workspace with that side's `Cargo.lock` and `[patch.crates-io]`,
  release at `opt-level = 3` without LTO, alike on both sides.
- **"second open".** In one process: the document evaluated afresh and drawn by a fresh renderer on a fresh device
  after a first open drew it. A second process reading the content store isn't tested.
- **"measurably lower vertex-shader transform time".** The vertices a 16-entry vertex cache transforms, as meshopt's
  `analyze_vertex_cache` models it, for the cached mesh's index order against the file's: at least 10% fewer. A
  row-major grid transforms about one vertex a triangle; meshopt's order, fewer. No GPU timing.
- **AC3's suites.** The folders the issue names, whole, as the lanes run them, with `420-redraft-5544`, #420's
  redraft folder. The issue's "glTF/GLB, tangent-sign, normalized-integer accessor, external-buffer and LOD" reads as
  what those suites cover, not a filter.

## Not tested

The content store across processes (the cache's `(sha256, node, meshopt_version)` key beyond the in-process one);
overdraw optimization; a mmap'd `Arc<[u8]>`; the loader's other entries (`import`, `primitives`, `frame`, `uv_sets`,
`probe`); the crate's own unit tests under `src/gltf/`; a GPU timing of the vertex stage; `deep-gpu-layer`'s view3d.

## Run them

This job's commit adds this entry to `crates/deep-scene3d-render/Cargo.toml`, at the coordinator's request; it builds
only once the surfaces above exist:

```toml
# Issue #4402: the acceptance tests, written blind in tests/acceptance/4402 (README there).
[[test]]
name = "acceptance_4402_packed"
path = "../../tests/acceptance/4402/packed.rs"
```

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4402/ac1-heavy-load.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  cargo test --locked -p deep-scene3d-render --no-run --test acceptance_4402_packed
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked -p deep-scene3d-render --test acceptance_4402_packed
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4402/ac3-loader-suites.test.mjs
```

The node files build `probe/main.rs` with `glb.rs` beside it, in release, under `target/acceptance-4402/` (or
`CARGO_TARGET_DIR`), through `scripts/lease` under a build grant, `--wait 60`; ac1's timing builds the merge base's
probe too and takes its readings under a `timed` grant through `measure.mjs`. A grant that doesn't come fails the test
with `INCONCLUSIVE: no … grant`, never a pass. `packed.rs` holds two tests that take turns, since the counter is
process-wide. `lane.json` runs the folder alone.

`BASE-FAILURE.txt` holds the runs at the base.
