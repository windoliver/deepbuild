# Acceptance tests for #4390: a default-shaded solid takes the cofactor normal under any scale

Written blind from issue #4390 (its finding, Scope, three acceptance criteria and Proof line), the design section it
links (canvas primitives: Builder: shading) and base commit `3a68dae8d` (origin/main), by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-scene3d-render/src/scene3d.wgsl` (`mesh_out`: the cofactor `cof` with its
determinant sign, and the `MATERIAL` branch the issue names; `shade`'s default-shaded path, which lights by
`max(dot(n, frame.light.xyz), 0)`; `ao_normal_fs`, which writes `normalize(in.normal)` to the normal target);
`lib.rs` (`solid_record`, where only a material sets `MIRRORED`; `prepare_core`'s normal frame;
`read_geometry_normal`; the cull choice, none for a solid with no material); `targets.rs` (`Want`, `Core::ensure`,
`normal_pipe`); `module.rs` (`draw_offscreen`); `crates/deep-canvas-scene3d/src/scene.rs` (`at.scale` through
`size3`, `Camera::{unproject, forward}`, `Sun::toward`, a sun shining along its local −Z); `builders/ball.rs` (`ball@1`,
uv tessellation); `surface.rs` (`surface@1` from a formula, its welded seams and poles and its area-weighted smooth
normals); `crates/deep-canvas/src/camera.rs` (the orbit convention); `crates/deep-gpu-layer/src/session3.rs` (how a
view asks for the normal target); and the suites `tests/acceptance/3024/` and `2142/` as conventions.

## Run them

Both files are Rust integration tests of `deep-scene3d-render`, reached through its public entries; `common.rs` is
shared by `mod common;`. **The implementer adds these two entries to `crates/deep-scene3d-render/Cargo.toml`**, after
the last acceptance entry (this job may write only here):

```toml
# Issue #4390: the acceptance tests, written blind in tests/acceptance/4390 (README there).
[[test]]
name = "acceptance_4390_ellipsoid"
path = "../../tests/acceptance/4390/ellipsoid.rs"

[[test]]
name = "acceptance_4390_mirror"
path = "../../tests/acceptance/4390/mirror.rs"
```

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease nice -n 10 \
  cargo test --locked -p deep-scene3d-render --no-fail-fast --test acceptance_4390_ellipsoid --test acceptance_4390_mirror
```

Add `-- --nocapture` to see each test's readings, which every run prints. All four tests draw on this Mac's GPU
(Metal), each scene once, 320 × 160 px, in well under a second. Off a GPU, or where the device gives no pixels or no
normal target, they fail with a message that starts `INCONCLUSIVE:`, never pass. No test reads a timing or a hash, so
they don't depend on the GPU model. `lane.json` says the folder runs alone, as a cargo binary.

## Surfaces

None new: `Renderer::new`, its public `core.want` (`targets::Want { normal: true }`, as the parity view asks for the
normal target), `draw_offscreen`, `Renderer::read_geometry_normal`, `Planted::default()`, and scene3d's `evaluate`,
`Scene::{camera, sun, layers}`, `Camera::{unproject, forward}`. The scenes use `ball@1`, `mark.box@1`, `surface@1`,
`light.sun@1` and `camera@1` with `at.scale`, as documents write them.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`. Each failure message starts with the ID.

| ID | Criterion | Test | What it reads and asserts | Wrong programs it fails |
|---|---|---|---|---|
| `#4390.d4686d26` | AC1, the ellipsoid | `ellipsoid.rs`, `ac1_a_default_shaded_ball_scaled_4_1_1_has_the_normals_of_the_ellipsoid_it_draws` | A painted `ball@1` (radius 1, 128 segments, no material) at `scale: [4, 1, 1]`, and its twin, a painted `surface@1` that builds the ellipsoid x²/16 + y² + z² = 1 explicitly at scale 1, each under a sun at `rot: [-90, 0, 0]` (guard: `toward` is +Y) and the same perspective camera. Over the pixels where both cover the pixel and its four neighbours: the twin's normals are within 1° of the ellipsoid's gradient on average (a guard that the twin is right, ray-cast through each pixel with the scene's camera), and the ball's normal-pass normals are under 1° from the twin's and from the gradient on average | the base, the issue's planted `M · n` (45.4° on average, 61.96° at worst, BASE-FAILURE.txt); a normal target or shader that ignores the scale |
| `#4390.d4686d26` | AC1, the shading | `ellipsoid.rs`, `ac1_a_default_shaded_ball_scaled_4_1_1_lit_from_plus_y_shades_as_the_explicit_ellipsoid` | The same two scenes' BGRA8 frames: over the same pixels, the mean of each channel's difference is at most 3 of 255 levels | the base (5.3 levels); a fix that writes the normal target right but shades from another normal |
| `#4390.9a1e0fc8` | AC2, mirrored | `mirror.rs`, two tests, the box and the ball | A painted `mark.box@1` (2 m) and a painted `ball@1` (radius 1.2), each drawn as it stands and at `scale: [-1, 1, 1]` (guard: the determinant's sign), under a sun at `rot: [0, 90, 0]` (guard: `toward` is +X). Over the pixels both cover: under 1% of the mirrored one's normals face away from the eye; its normals are under 1° from the unmirrored one's on average; its pixels whose normal faces +X are brighter by over 20 levels than those facing +Z (or +Y); and its frame is within 3 levels a channel of the unmirrored one's | a fix that moves every solid onto `cof` but loses its determinant sign (the probe in BASE-FAILURE.txt: every pixel inward, 180°); a renderer that turns a mirrored default-shaded solid's normals inward |
| `#4390.968321e0` | AC3, goldens and tests unchanged | none | Run the suites below unchanged | — |

## AC3: the existing suites

This criterion needs no new test. Run, unchanged, on this Mac:

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease nice -n 10 cargo test --locked -p deep-scene3d-render --lib
scripts/lease nice -n 10 cargo test --locked -p deep-scene3d-render --tests   # tests/*.rs and every acceptance [[test]] entry
npm ci   # once, if node_modules is missing
cargo build --locked --bin deep-gpu --bin deep-show
node --test tests/acceptance/152/ac1-goldens.test.mjs
scripts/lease nice -n 10 npx vitest run --root tests/acceptance/463 ac1-goldens.test.ts --no-file-parallelism --testTimeout=600000
```

`tests/acceptance/152/` (print@1) and `463/` (art@1) hold the goldens of 3D scenes whose solids are all default-shaded
(their fixtures name no material and no `at.scale`: 10 and 8 solids). `tests/goldens/422` (the castle,
`npx vitest run --root tests/acceptance/422 castle.test.ts --no-file-parallelism`) is a 3D golden too, but every solid
in it has a material, whose path the issue leaves alone. This job ran none of these at the base.

## Readings where the issue leaves a choice

- **"An explicitly elongated ellipsoid geometry with [1, 1, 1] scale"** is a `surface@1` from the formula
  (4 sin v cos u, cos v, sin v sin u) over u in [0, 2π], v in [0, π], up to 512 × 256 knots, whose smooth normals are the
  mesh's own (area-weighted), so it has the true ellipsoid's normals by construction and no scale. The test checks that
  by ray-casting the analytic ellipsoid through each pixel (0.007° on average at the base).
- **"Within 1° (mean normal error under 1°)"** is read on the normal pass (`read_geometry_normal`, the world normal),
  over interior pixels both scenes cover, both against the twin and against the gradient. **"Shaded pixels matching"**
  is read as a mean channel difference of at most 3 of 255 levels: the base differs by 5.3 and the fixed shader by
  0.004, so the limit parts them with room each way.
- **"Lit from +Y"** is a `light.sun@1` turned to shine straight down, the scene's only light, with no sky.
- **"The face toward the light"** in AC2 is lit by a sun from +X, so the lit side of the mirrored solid is the one its
  world normals say faces +X; it is compared with a face across the light (+Z, or +Y where no +Z pixel shows).
- **The box and the sphere**: the criterion takes either; both are tested, one test each.

## AC2 at the base

The issue says a default-shaded solid at `scale: [-1, 1, 1]` has its normals "inverted along the mirrored axis" today.
At this base it doesn't: diag(−1, 1, 1) is its own inverse transpose, so `M · n` is already the mirrored surface's
outward normal, and both AC2 tests pass at the base (BASE-FAILURE.txt, Run 1). The base is AC1's planted wrong program,
not AC2's. AC2's planted twin is the probe in BASE-FAILURE.txt, Run 2: the cofactor for every solid with its
determinant sign dropped. Both AC2 tests fail on it, naming inward normals and the unlit face. AC2 checks that the
change keeps the mirror right. It can't show a defect the base doesn't have.

## Not tested

The zero-scale guard of Scope's second line (no NaN where an axis's scale is 0: no criterion names it); material
solids; "within 1 ULP" for uniform scale, which AC3's goldens hold by pixel; scales that mix a mirror and a stretch.

## Base runs

`BASE-FAILURE.txt` holds them, at `3a68dae8d` with the two `[[test]]` entries above added for the run and removed
after. Run 1, the base: AC1's two tests fail (normals 45.4° off, shading 5.3 levels apart), and AC2's two pass. Run 2, a
probe (`out.normal = cof` for every solid, its sign dropped; reverted after): AC1 passes and AC2's two tests fail.
Run 3, the issue's fix as Scope reads (`out.normal = cof` for every solid, the sign kept; reverted after): all four
pass.
