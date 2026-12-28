# #3016 criteria 3 and 5 (view insets) on Metal: what a second view holds, and a view inset's frames

Blind redraft of two criteria of #3016, written at the base commit `dfaa950f2a` ("Merge pull request #6066"), a
commit on main. #3016's change (PR #3046) is already on that base: a scene's views draw from what the renderer of the
scene holds (`crates/deep-scene3d-render/src/lend.rs`), so these tests pass there. What proves them is the planted
renderer the criterion names and a mutant of that base, both below. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft.

> On Metal, the third scene holds at most what the plain one holds plus each extra view's own targets, stored samples, cull and cascades, within 4 MiB (drafted), read as `crates/deep-scene3d-render/tests/held_memory.rs` reads it. On the merge base it holds five more copies of the meshes, the maps and the cubes

`#3016.127ccb4d`. Its scenes are criterion 1's: "a scene of four meshes of 100,000 triangles, each with a 2,048 px base
color map, under a sun and an environment, is opened three ways: plain, with a mirror, and with a mirror and two view
insets that keep every item".

> On Metal, every frame of `tests/acceptance/465/`, `tests/acceptance/506/`, `tests/acceptance/462/` and `tests/acceptance/166/` hashes the same as on the merge base. A planted renderer that hands a mirror the view's culled lists drops an item only the mirror sees and fails, naming the item. A planted renderer that hands a view inset the view's cascades fails, naming the frame

`#3016.548510a3`. Only its view-inset part is drafted here, as the brief asks: a view inset's frames hash the same on
Metal as on the merge base, and the planted renderer that hands a view inset the view's cascades fails, naming the
frame. The four named suites and the mirror's planted renderer are left to the other draft. Each ID is the first eight
hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed.

## What was read

- Issue #3016, its body and comments, and this job's brief.
- `AGENTS.md`; the sections the issue links, each printed with `node scripts/design-section.mjs <doc>#<anchor>`
  (`--issue 3016` is BLOCKED: the issue is closed, so it isn't among the open issues the script reads): Material:
  mirror, Inset, Look `look@1`: regions and edges, Material: texture maps, The cost model, GPU surface, and Numbers
  version 0 has to hold.
- At the base: `crates/deep-scene3d-render/tests/held_memory.rs` (the reading), `src/held.rs`, `src/lend.rs`,
  `src/inset_views.rs`, `src/cascades.rs`, `src/planted.rs`, `src/renderer.rs`, `src/maps.rs` (the formats a map is
  made in), `src/env.rs` (`bytes`), `src/module.rs` (`draw_offscreen`) and `Cargo.toml`; in `crates/deep-canvas-scene3d`,
  `views.rs`, `inset.rs` (how `inset@1`'s `view` is evaluated), `sky.rs` (the environment), `builders.rs` and
  `builders/ball.rs` (how many triangles a plate and a ball make), `scene.rs` (`Solid`, `Shape`, `cascaded`) and
  `light.rs` (`Texels`); `crates/deep-gpu/src/memory.rs` and `device.rs`.
- For form: `tests/acceptance/3024/` (`pixels.rs`, `common.rs`, its hash fixture), `tests/acceptance/2657/`
  (`README.md`, `maps_lookup.rs`), `tests/acceptance/506/helpers.ts` (how a view inset is written),
  `tests/acceptance/1297-redraft-5931-b/` (README and run records), `tests/acceptance/1832/README.md` (The line form)
  and `scripts/proof-change.mjs` (how a criterion's ID is made).

Nothing in `tests/acceptance/3016/` or in another `3016-redraft-` folder was read, nor `scripts/known-failures.json`.

## How each criterion is read

### Criterion 3: `c3_on_metal_a_mirror_and_two_view_insets_hold_only_their_own_targets_samples_cull_and_cascades_beside_the_plain_scene`

**The scenes.** Four meshes of exactly 100,000 triangles: four `plate@1` panels 2 × 2 m with grids 250 × 200, 200 × 250,
400 × 125 and 125 × 400 (a grid plate makes 2 × nx × ny triangles; four grids, so four meshes, not one drawn four
times), stood upright in a row. Each wears a material of its own whose base color map is a 2,048 × 2,048 px image in
`rgba8unorm-srgb` with all 12 mips (22.4 MB on the device, 89.5 MB for the four), handed to the scene as the host's
decode worker would (`scene.texels`), each under its own hash. A cascaded sun (`shadow: true`, the solids have
materials), and a `sky@1` whose environment is the shipped studio at its default 256 px cube. A 40 × 40 m floor plate
and two `display@1` stands. The plain scene has nothing more. The third adds a mirror on the floor's material
(`mirror: {plane: floor}`) and two `inset@1` view insets on the two displays' screens, 0.76 × 0.46 m at 200 px a metre,
each from a camera of its own with no `include` or `exclude`, so each keeps every item. The main view is 256 × 192 px.
A guard fails the test first if a scene isn't this: the triangle counts, the maps, the cascades, the environment, the
mirror, the two insets and what they keep.

**What the extra views' own take.** The criterion allows the third scene each extra view's own targets, stored samples,
cull and cascades. The test reads them on the device too, from a light twin: the same two scenes, the same cameras,
sizes, sun, mirror and insets, with each heavy mesh swapped for a 2-triangle plate, each map for a 4 × 4 px one and the
environment's cube at 8 px. What the twin's third scene holds past its plain one is what its five extra views (the
mirror, each inset and each inset's mirror) hold of their own, since the twin has almost nothing of the scene to hold
again. So the test reads no formula of the renderer's, and the estimate (`held.rs`) plays no part.

**The reading.** As `held_memory.rs` reads it: the device's allocated size (`deep_gpu::memory::allocated`, after
`deep_gpu::memory::drain`) before a fresh `Renderer` is made and after it drew the scene offscreen twice, the renderer
still held. One renderer first draws all four scenes once and is dropped, so pipelines and the device's own first
buffers are made before any reading. Then the heavy plain, the heavy third, the light plain and the light third are
read in that order, one renderer each, on one device, and the test holds when

    third ≤ plain + (light third − light plain) + 4 MiB

A failure names the bytes: what each scene holds, the extra views' own, and how far past the bound it is. At
`dfaa950f2a` the third scene holds 168.2 MiB past the plain one's 159.2 MiB, and the light twin's extra views hold the
same 168.2 MiB to the byte (`BASE-RUN.txt`). Where each extra view holds the scene again, as on the merge base the
criterion names, the five extra views add five copies of the meshes, the maps and the cubes, which the light twin
doesn't: the mutant below holds 612.6 MiB past the bound, about five times the plain scene's 122.5 MiB of them.

### Criterion 5, the view inset: `c5_on_metal_every_frame_with_a_view_inset_under_a_cascaded_sun_hashes_as_on_the_merge_base`

**The scene.** A main camera 1.5 m in front of a `display@1` looks straight at it; its screen is a view inset (0.76 ×
0.46 m at 400 px a metre, 304 × 184 texels) from the camera `yard`, which looks at a yard 40 m behind the main camera:
a 20 × 20 m ground plate and a 1 × 2 × 1 m post, under a sun that casts through cascades. A channel slides the post
from x = −3 m at 0 s to +3 m at 2 s, so its shadow moves across the ground. The main camera never sees the yard, so
cascades fitted to its frustum don't reach it; only the inset's own cascades, fitted to the yard camera, shadow it.

**The frames.** One renderer draws the scene offscreen (`draw_offscreen`, BGRA8, 320 × 240) at 0 s, 1 s and 2 s.
Each frame's FNV-1a 64 hash equals the merge base's, which `fixtures/inset-hashes.json` holds: drawn by this test at
`dfaa950f2a` on this machine, a 16-inch MacBook Pro Mac17,10 with an Apple M5 Max (adapter `Apple M5 Max`). A failure
names each frame that differs, with both hashes, and prints the run's hashes. On another GPU the test fails with a
message that starts `INCONCLUSIVE:`, never passes; off macOS it is ignored as INCONCLUSIVE.

### Criterion 5's planted renderer: `c5_on_metal_a_renderer_that_hands_a_view_inset_the_views_cascades_fails_naming_the_frame`

The same frames drawn by a renderer made with `Planted { inset_takes_view_cascades: true, .. }`, the base's own planted
program for this sentence (`planted.rs`: "a view inset's cascades are fitted to the view's camera, not its own"). The
test holds when the hash check's problems name a frame (`frame <n> (t = …) hashes …, the merge base's …`); it prints
them.

## Proof on a wrong program

- Criterion 5: the planted renderer above, at the base. It fails naming all three frames, `frame 1 (t = 0 s) hashes
  0abd36b02c044bda, the merge base's 0b42f63fc337f7ad` among them, and its test passes (`BASE-RUN.txt`).
- Criterion 3: the merge base the criterion names is behind `dfaa950f2a`, which already holds #3016's change, so the
  base can't show it. In its place a mutant of the base was run once and never committed: `Renderer::lend` in
  `crates/deep-scene3d-render/src/lend.rs` returns at once for another view of the scene, so the mirror's view, each
  view inset's and each inset's mirror's keep and fill their own meshes, maps, cubes and tables, as every renderer did
  before #3016. The test fails, naming the bytes: "holds 940.1 MiB, 780.9 MiB more than the plain one's 159.2 MiB,
  where the extra views' own … take 168.3 MiB …: 612.6 MiB past them and the 4 MiB allowed" (`TWINS-RUN.txt`, with the
  diff).

## What can't be held

- Pixels are bound to a machine: the hashes hold on an Apple M5 Max under the macOS build they were drawn on. On another
  GPU the hash test fails `INCONCLUSIVE:`; on this one an OS or driver update can move them, and a moved hash fails as a
  wrong program would. Either way the hashes are drawn again at the merge base on that machine before the test is read.
- The light twin's extra views hold a little of their own that the criterion doesn't name (each view's records, its
  frame uniforms), and so do the heavy scene's; the 4 MiB covers what differs.
- The device's allocated size counts every renderer the process holds, so the three tests take turns on one lock.

## Run it

Add the target to `crates/deep-scene3d-render/Cargo.toml` (adding it for good is the implementer's):

```toml
[[test]]
name = "acceptance_3016_redraft_metal_b"
path = "../../tests/acceptance/3016-redraft-metal-b/metal.rs"
```

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo test --locked -p deep-scene3d-render --test acceptance_3016_redraft_metal_b --no-run
node scripts/throttle.mjs test --wait 120 -- <the executable the build names> --nocapture
```

The three tests need Metal and take turns on one lock; together they run in about 2 s once built. No `lane.json`: the
suite needn't run alone. `BASE-RUN.txt` is the suite's run at the base, with the earlier run that drew the hashes, and
`TWINS-RUN.txt` the mutant's, both on 18 December 2026.
