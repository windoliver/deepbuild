# Acceptance tests for #4429: a zero-allocation light clip, a cached key-light shadow map, and fusion of seeded-noise and depth-reading passes

Written first and blind, from issue #4429, the issues it names and the design sections it links, at base commit
`d80cb4477` (origin/main), by a job that never saw an implementation, another worktree, branch or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #4429: its three findings, Scope, four acceptance criteria and Proof, and its evidence-status banner: the
  figures in it (3.84 MB a frame, 10,000 draws, 5 passes) are claims from a code read, so the tests hold the criteria's
  own numbers and never the traces'. Epic #4424; #4392 (non-`replace` blend fusion, merged at the base: `fusion.rs`
  joins `over`, `add`, `multiply` and `screen` passes); #2888 (16-bit shadow maps), #380 (scene3d's renderer and the key
  light's shadow map), #432 (pass fusion), #4366, #4377, #3974.
- The design (`node scripts/design-section.mjs --issue 4429`): Decided: Caches ("a cascade by the sun, its snapped
  projection (which follows the camera) and the casters inside it ... A cached output always equals a clean rebuild")
  and canvas primitives: Compile, validate and cache (pass fusion).
- At the base, for surfaces only: `crates/deep-scene3d-render/src/shadow.rs` (`light_clip`, its `Vec` of points),
  `lib.rs` (`prepare` sets `self.shadow.clip` from `light_clip` for a sun that shadows a scene of painted solids,
  `shadow_job` draws the key light's map whenever that clip is set; `prepare_cascades` keys each cascade and reports
  `cascades_drawn`), `module.rs` (`Counts`, `draw_offscreen`), `planted.rs` (`Planted`,
  `cascade_cache_keeps_stale`); `crates/deep-canvas-effects/src/fusion.rs` (`pixel_wise` refuses `noise`, `fbm` and
  `cells` steps and every texture but the frame's color; `runs`, `fuse`), `check.rs` (`noise@1` takes `p` and a u32
  `seed`; `seed@1`), `graph.rs` (a `depth` input), `crates/deep-effects-render/src/docops` (a pass item's seed is
  `item_seed(doc seed, item ID)`); `tests/acceptance/4392/` (its helpers, which these files import), `4426/` (TLA+ and
  AC4 form), `4372/suites.mjs`, `3016/` and `3024/` (noop renderer and counting allocator form), `432/` (`live`'s pass
  report with GPU timestamps), `2888/` and `2033/helpers.ts` (`notReference`).

## Criteria and tests

| Criterion (quoted from #4429) | Tests |
| --- | --- |
| 1 `#4429.9ce8c62e`: "`RenderShadowAndFusionCost.tla` passes with **0 violations** (`ZeroShadowClipHeapAllocs == 0`, `StaticShadowCachedOnCameraOnly == 0`, `FusedPostChain <= 2`)" | `tla.test.mjs`: the cfg lists the three invariants and the model defines each at the issue's bound (`= 0`, `= 0`, `<= 2`); TLC finds no error over at least 2 distinct states; every planted `RenderShadowAndFusionCost.<plant>.cfg` beside the model is violated, and together they violate all three. Twin: a model of the base's ledger (3,840,000 B of light-clip heap, 10,000 static shadow draws, 5 post passes per orbit frame) fails TLC |
| 2 `#4429.a86b9a87`: "`shadow::light_clip()` over 10,000 solids performs **0 heap allocations** (verified by counting allocator) and returns bit-identical matrices to the merge base; a camera orbit over a static 10,000-solid scene executes **0 shadow-pass draws** after frame 0 while immediately invalidating on any sun or caster change" | `light_clip.rs`: a 100 × 100 grid of painted boxes of varied sizes, heights and turns under a shadowed sun; `shadow::light_clip` toward five suns (high, low, near the zenith, grazing, from below) makes 0 heap allocations on a counting global allocator, and toward those five over grounds 0, −0.25 and 0.4 returns matrices equal bit for bit (`f64::to_bits`) to the merge base's function, copied into the file; an empty scene gives `None`. Twins in the file: the merge base's function allocates at every sun; a fit that leaves out where the shadows land fails the bit check. `static_orbit.rs`: on the noop device, one renderer draws that scene (frame 0 draws the key light's map), then 12 frames orbiting the camera around it draw 0 shadow-pass draws each; the frame the sun turns 0.2 rad draws at once, the next orbit frame draws none; the frame one caster moves 0.37 m draws at once, the next draws none. Twin: under `Planted::key_shadow_keeps_stale` the sun's turn and the caster's move each draw 0 and are named |
| 3 `#4429.9ed70f0e`: "A 5-operator post-processing chain (`grade` + `film_grain(noise)` + `vignette` + `bloom_composite(add)` + `depth_ink_outline(depth@pixel)`) compiles into `<= 2` full-screen GPU passes (down from 5), cutting post-chain GPU frame time by >= 40% p50 on the reference Mac with pixel parity <= 1/255 against unfused execution; a planted fusion pass that drops a member's seed or misreads `depth` fails" | The chain is `chain.json` (below). `fusion-cpu.test.ts` → `fusion.rs`: each of the five graphs alone passes the check and compiles; `fusion::runs` over them is at most 2 runs, and each run of more than one fuses through `fusion::fuse` into a graph that passes `read_and_check` and `deep_effects_render::compile::compile` (emit.rs and naga). `fusion-gpu.test.ts`: in one `deep-gpu run` on Metal, `live` (`report: ["passes"]`) runs the fused document as 1 or 2 operator passes holding the five operators once each in order, and the unfused one (`fuse: "none"` on each) as five passes of one; `view3d`'s `pre_tone` of the fused document is within 1/255 of the unfused one's on every channel of every pixel. `fusion-timing.test.ts`: at 1920 × 1080 on a reference Mac, `live` for 46 frames each, the per-frame sum of the session's operator passes' GPU spans (`end_ns − start_ns`) after 6 warm-up frames, fused p50 at least 40% under unfused p50. Twins (`twins.json`): `fused_seed_dropped` and `fused_depth_misread`, below |
| 4 `#4429.83590bb0`: "All `#380`, `#432`, `#4392` and `#2888` tests pass unchanged" | `ac4-suites.test.mjs`: each `tests/acceptance/380*`, `432*`, `4392*` and `2888*` folder at the merge base (with `2888-redraft-ac1-ac2-ac4` and `2888-redraft-ac3-bias`) is byte for byte unchanged, and every test the lanes run from it passes (through `tests/acceptance/4372/suites.mjs`); a folder with no test file (`2888-redraft-ac3-bias`) is held to the unchanged check alone. Twin: `tests/acceptance/4392` read against the commit before its last edit fails the unchanged check |

### The post chain (`chain.json`)

Five pixel-wise passes over the frame's color at full resolution, chain `effects`, orders `a0` to `a4`, each 0.1 ns a
px. Each loads `src` at `pixel@1` (rgb `rgb`, alpha `ca`) and writes `res` with alpha `oa`:

- `grade` (`replace`): 0.9·rgb² + 0.05.
- `film_grain` (`replace`): rgb + 0.08·`noise@1`(p = 173·`screen_uv` + 37·`t`, seed = `seed@1`), the item's own seed,
  so the grain moves with time and each frame of a `live` run draws.
- `vignette` (`replace`): rgb·(1 − 0.8·|uv − ½|²).
- `bloom_composite` (`add`): 0.7·max(rgb − 0.45, 0), alpha 0, added to what it writes over.
- `depth_ink_outline` (`replace`): a second input `depth` (`type: "depth"`, the core target `depth`) loaded at the
  same `pixel@1`; rgb·(0.3 + 0.7·fract(23·depth)).

The GPU documents draw 32 unlit boxes in seeded colors at eleven depths (z from 0 to −3.7 m) under an orthographic
camera over a black sky, with document seed 4429; `film_grain` is the second member, so a fused pass that hands it the
fused item's or the first member's seed draws other grain.

### The planted twins

`fused_seed_dropped` (a fused pass whose `film_grain` member draws its noise with a seed other than its own item's:
the fused pass's, or none) and `fused_depth_misread` (a fused pass whose `depth_ink_outline` member reads `depth` other
than at its own pixel of the core depth target: the color target, or another texel) each must fail
`fusion-gpu.test.ts`'s parity. Their lines depend on the implementation's text, so the implementation adds them as
`tests/acceptance/4429/twins/<name>/lines.json` (the overlay form `scripts/proof-runs.mjs` lays) and shows the test
failing under each, as #4392's `joins_replace_only` did.

## Readings where the issue leaves a choice

- **"0 shadow-pass draws"** is read on the key light's single fitted map, the 2048 px map `light_clip` fits for a sun
  over painted solids (the issue's finding 2): the scene has no material, so no cascades. A cascade follows the camera
  by design (Caches), so it isn't held to this.
- **"bit-identical matrices to the merge base"**: all 16 entries equal as `f64` bits, at five suns and three grounds.
- **"down from 5"**: the unfused document (`fuse: "none"`) runs five passes; at the base the fused document runs four
  (`vignette` and `bloom_composite` join after #4392).
- **"post-chain GPU frame time"**: the GPU timestamps of the session's operator passes in `live`'s pass report, summed
  per frame, as #432's meter reports them. The timing is a budget criterion: one reading, recorded with the one-minute
  load. Under the 40% line with the load below half the cores is a FAIL; at or above that load the test fails with a
  message starting `INCONCLUSIVE:`, never a pass. Off a reference Mac it is skipped `INCONCLUSIVE:`.
- **"pixel parity <= 1/255"**: every channel of every pixel of `pre_tone` (f32), fused against unfused, as #4392's GPU
  test reads it.

## How it runs

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<this tree's own> node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-scene3d-render --test acceptance_4429_light_clip --test acceptance_4429_static_orbit
node --test tests/acceptance/4429/tla.test.mjs
node --test tests/acceptance/4429/ac4-suites.test.mjs
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4429 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4429/tsconfig.json
```

`light_clip.rs` and `static_orbit.rs` are registered as `[[test]]` `acceptance_4429_light_clip` and
`acceptance_4429_static_orbit` in `crates/deep-scene3d-render/Cargo.toml`; both build their scene from a document
through `deep_canvas_scene3d::frames::Frames` (`fixture.rs`). The vitest files import #4392's helpers: each brings the
debug `deep-gpu` build up to date through `scripts/lease cargo build --locked --bin deep-gpu --message-format=json`;
`fusion-cpu.test.ts` then compiles `fusion.rs` with `rustc --edition 2021 --test` against the built
`deep_canvas_effects`, `deep_effects_render` and `serde_json` rlibs, so it needs no `[[test]]` entry and the `rustc` on
`PATH` must be the one cargo built with. `fusion-gpu.test.ts` and `fusion-timing.test.ts` draw on Metal; off macOS
the first fails `INCONCLUSIVE:`. TLC is found from `TLA2TOOLS` or `/private/tmp/tla/tla2tools.jar`, and Java from
`JAVA`, `JAVA_HOME`, `/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` or `java` on PATH; a missing TLC
fails `INCONCLUSIVE:`. `lane.json` runs the folder alone (timing): `fusion-timing.test.ts` is timed; the AC4 file and
the two build-and-draw files are slow.

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names.

- `formal/tla-perf/RenderShadowAndFusionCost.tla` and `formal/tla-perf/RenderShadowAndFusionCost.cfg`: the cfg's
  `INVARIANT`/`INVARIANTS` lists `ZeroShadowClipHeapAllocs`, `StaticShadowCachedOnCameraOnly` and `FusedPostChain`;
  the model defines each as `Name ==`, with `= 0`, `= 0` and `<= 2` in their definitions. TLC runs as `java -cp
  tla2tools.jar tlc2.TLC -deadlock -workers 1 -config RenderShadowAndFusionCost.cfg RenderShadowAndFusionCost.tla`
  from `formal/tla-perf/` and must print `No error has been found` over at least 2 distinct states.
- At least one planted `formal/tla-perf/RenderShadowAndFusionCost.<plant>.cfg`, run against the same model: TLC prints
  `Invariant <Name> is violated` for each, and the plants together violate all three invariants.
- `deep_scene3d_render::Counts::key_shadow_draws: u32` (the `Counts` that `Renderer::counts()` returns after
  `draw_offscreen`): the draws the key light's shadow pass (`SHADOW_PASS`, `scene3d.shadow`) records this frame, its
  casters' draws and its culled rows' draws; 0 when the frame keeps the map an earlier frame drew. Kept by
  `(sun direction, the light clip, the casters' content)` as the issue's Scope says.
- `deep_scene3d_render::Planted::key_shadow_keeps_stale: bool`: the wrong program that keeps the key light's map
  while the scene's solid count holds, as `cascade_cache_keeps_stale` does for cascades.
- `tests/acceptance/4429/twins/fused_seed_dropped/lines.json` and `tests/acceptance/4429/twins/fused_depth_misread/lines.json`.
- Unchanged from the base and read as they are: `shadow::light_clip(&Scene, [f64; 3], f64) -> Option<[f64; 16]>`,
  `Renderer::new`, `Renderer::counts`, `draw_offscreen`, `Planted: Default`, `fusion::{runs, fuse}`,
  `check::read_and_check`, `deep_effects_render::compile::compile`, and `deep-gpu run`'s `view3d` (`pre_tone`) and
  `live` (`report: ["passes"]`, each pass's `session`, `operators[].operator`, `start_ns`, `end_ns`).

## Base run

`BASE-FAILURE.txt` holds the runs at `d80cb4477` that finished (`light_clip.rs`, `static_orbit.rs` with stub checks,
`tla.test.mjs`, the AC4 twin) and, for the three vitest files the throttle never granted, the failure each should show
there, read from the base's code.
