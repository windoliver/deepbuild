# Blind redraft of #3016's Metal criteria: what the third scene holds, and a view inset's frames

A fresh blind draft of two of #3016's criteria, written at the base `dfaa950f2a` (main) from the issue, the design and
the code at the base alone. The job read no other draft of #3016's tests (`tests/acceptance/3016/`,
`tests/acceptance/3016-redraft-*`), no plan and no notes. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The criteria

- AC3 `#3016.127ccb4d`: "On Metal, the third scene holds at most what the plain one holds plus each extra view's own
  targets, stored samples, cull and cascades, within 4 MiB (drafted), read as
  `crates/deep-scene3d-render/tests/held_memory.rs` reads it. On the merge base it holds five more copies of the
  meshes, the maps and the cubes". The three scenes are AC1's: "a scene of four meshes of 100,000 triangles, each with
  a 2,048 px base color map, under a sun and an environment, is opened three ways: plain, with a mirror, and with a
  mirror and two view insets that keep every item".
- AC5 `#3016.548510a3`, its view-inset part only: a view inset's frame hashes the same as on the merge base, on Metal,
  and "A planted renderer that hands a view inset the view's cascades fails, naming the frame". The four suites the
  criterion names and its mirror half are not in this folder.

## What was read

- Issue #3016 and its comments (`gh issue view 3016 --comments`). It is closed, so
  `node scripts/design-section.mjs --issue 3016` answers BLOCKED; each section it links was printed by anchor instead:
  `docs/canvas-primitives.md` Material: mirror, Inset, Look `look@1`: regions and edges, Material: texture maps, The
  cost model, GPU surface; `docs/technical-design.md` Numbers version 0 has to hold. `AGENTS.md`.
- At the base, only to find the surfaces: `crates/deep-scene3d-render/tests/held_memory.rs` (how a renderer's device
  bytes are read: `deep_gpu::memory::drain` then `allocated`, before and after a renderer draws, one test at a time),
  `src/planted.rs` (`Planted::inset_takes_view_cascades`), `src/inset_views.rs`, `src/cascades.rs`, `src/lend.rs`
  (`Renderer::second_views`), `src/renderer.rs`, `src/env_frame.rs`, `src/maps.rs`, `src/held.rs`, `src/cull.rs`,
  `src/module.rs` (`draw_offscreen`); `crates/deep-canvas-scene3d/src/inset.rs` (a view inset's fields and `View`),
  `views.rs`, `sky.rs` (`environment`), `builders.rs` (`plate@1`'s grid: 2 × nx × ny triangles a side), `light.rs`
  (`Texels`, `maps`), `scene.rs` (`Scene::cascaded`, `views`, `mirror`, `texels`); `crates/deep-gpu/src/memory.rs`.
- For form only: `tests/acceptance/2657/maps_lookup.rs` (a scene's map texels handed over as a host's decode worker
  would), `tests/acceptance/2658/` (a planted program run by its own test), `tests/acceptance/4390/`,
  `tests/acceptance/4429-redraft-ac2-orbit/`, `tests/acceptance/506/README.md`, `crates/deep-scene3d-render/tests/evaluate_alloc.rs`.

## The scenes

One document, opened as AC1 says (`document` and `opened` in `held_and_frames.rs`), 256 × 192 px:

- Four `plate@1` meshes, each a two-sided 250 × 100 grid standing upright: 100,000 triangles each (checked on the
  evaluated solids). Each wears its own material whose base color map is a 2,048 px RGBA8 sRGB checker with its whole
  mip chain (12 levels, 22.4 MB a map, 89.5 MB the four), handed to the scene as `texels` by hash.
- A shadowed `light.sun@1`, so the scene is cascaded (`Scene::cascaded`, checked), and a `sky@1` whose environment is
  `studio`.
- A light 60 m floor plate, two boards (`mark.box@1`) and a post (a 2 m `mark.box@1` 9 m behind the main camera) in
  all three ways: the mirror needs a planar part, an inset a face, and the post casts a shadow only a view inset sees.
- Plain: the above. With a mirror: the floor's material carries `mirror` (strength 0.35, so its shadows still show).
  The third: the mirror and two view insets, `inset_a` on `board_a#front` from camera `eye_a`, close on the meshes,
  and `inset_b` on `board_b#front` from `eye_b`, on the post behind the main camera, both 2.2 × 1.6 m at 64 px a
  metre, with no `include` or `exclude`, so each keeps every item (checked: `View::keep` is none). A view inset's
  scene keeps the mirror, so the third scene draws five views beside its own: the mirror, each inset and each inset's
  mirror (checked through `Renderer::second_views`).

## How each test reads its criterion

The folder is one `[[test]]` target, `acceptance_3016_redraft_metal_a`, file `held_and_frames.rs`, with the fixture
`base-frames.json`. Each test takes one turn of a lock, since the device's size counts every renderer in the process.

| Test | Reads | Fails when |
|---|---|---|
| `ac3_127ccb4d_the_third_scene_holds_on_metal_at_most_the_plain_one_and_its_extra_views_own_targets_samples_cull_and_cascades` | As `held_memory.rs` reads it: drain, Metal's `currentAllocatedSize`, one renderer drawing the scene twice, drain, the size again; after a warm-up of every scene, so pipelines the device keeps aren't counted. Four readings: the plain and the third scene, and the same two without the meshes' triangles (2-triangle plates), the maps and the environment. Their difference is each extra view's own targets, stored samples, cull and cascades, read on the device, not from a formula: a view's own resources don't depend on the scene's triangles, its maps or the environment's cubes. Guard: the plain scene holds at least the four maps' 89.5 MB more than its bare twin, so the assets are on the device | the third scene holds more than 4 MiB past the plain one plus its extra views' own, naming the bytes |
| `ac3_127ccb4d_five_more_copies_of_the_meshes_maps_and_cubes_as_the_merge_base_held_fail_naming_the_bytes` | The same reading with the merge base's copies laid over it: five more renderers held beside the third scene's, each drawing only the four meshes, their maps and the environment (8 × 8 px, no shadow) | it does not fail naming the bytes |
| `ac5_548510a3_each_frame_of_the_third_scene_with_its_two_view_insets_hashes_as_on_the_merge_base` | One renderer draws the third scene twice; each frame's BGRA8 pixels are hashed (SHA-256) and compared with the hash the merge base drew for it, in `base-frames.json`. The first frame makes each inset's scene, the second reuses it. On another Mac model it is `INCONCLUSIVE`, naming both | a frame hashes otherwise, naming it |
| `ac5_548510a3_a_renderer_that_hands_a_view_inset_the_views_cascades_fails_naming_the_frame` | The same frames under `Planted { inset_takes_view_cascades: true }` | the planted renderer does not fail naming a frame |

Both second tests print the failure they caught, after `caught:`.

`base-frames.json` holds the hashes the merge base `dfaa950f2a` drew on this machine, a Mac17,10 (Apple M5 Max) on
macOS, through the third test at the base: a run with no hash failed `BLOCKED`, printing each frame's hash; the hashes were
written in and the next run passed. A frame drawn on another device or by another driver may hash otherwise, so the test
reads `INCONCLUSIVE` on another model.

## Readings where the issue leaves a choice

- **"Each extra view's own targets, stored samples, cull and cascades"** is read on the device as the third scene's
  bytes past the plain one's when neither has the heavy meshes, the maps or the environment. The environment is left
  out of that pair because its cubes aren't a view's own: a program that filters the cubes again for each view is held
  to the 4 MiB as one that copies the maps is.
- **"Five more copies"** has no plant at the base: the base already shares the scene's resources between views, so it
  can't show the copies. The second AC3 test lays them over the reading as five standalone renderers that hold the
  meshes, the maps and the cubes, which is what each extra view held before #3016.
- **"Naming the frame"** names `third-first` or `third-second`, the scene, its size and its two insets.
- **Where the view's cascades show.** The view's cascades are fitted along its own eye and axis, so they don't reach
  the post 9 m behind it, and they are coarser than an inset's close up. The job's first fixture, a near-black mirror
  floor with both insets on ground the view's cascades also cover, hashed the same under the planted renderer, so it
  was changed to this one before any hash was kept: under the plant 134 of the frame's 49,152 pixels change.
- **The map's format**: RGBA8 sRGB with a whole mip chain, as a decode worker hands a PNG over (Material: texture maps).

## Run them

Add the entry to `crates/deep-scene3d-render/Cargo.toml` (this job may write only here; adding it for good is the
implementer's):

```toml
[[test]]
name = "acceptance_3016_redraft_metal_a"
path = "../../tests/acceptance/3016-redraft-metal-a/held_and_frames.rs"
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 PATH=/opt/homebrew/opt/rustup/bin:$PATH \
  scripts/lease cargo test --locked -p deep-scene3d-render --test acceptance_3016_redraft_metal_a --no-run
node scripts/throttle.mjs test --wait 120 -- <the binary it prints> --nocapture --test-threads=1
```

Off macOS every test is ignored as `INCONCLUSIVE (platform)`.

## Not in this folder

AC5's four suites (`tests/acceptance/465/`, `506/`, `462/`, `166/`) and its mirror half (a renderer that hands a
mirror the view's culled lists); the second of AC1's three ways, the scene with a mirror alone, which neither criterion
here reads; the other seven criteria.

## Base run

`BASE-RUN.txt`. At the base all four pass. #3016's sharing has already landed there, so AC3 holds: the third scene
holds 315.9 MiB, the plain one 147.0 MiB, and its five extra views' own bytes, read on the bare pair, are 168.8 MiB,
0 bytes past them. Laid over it, five more copies of the meshes, the maps and the cubes come to 552.8 MiB past, and
the check fails naming the bytes. Both frames hash as `base-frames.json` holds, and under the planted renderer the
frames hash otherwise and the check fails naming frame `third-first`.
