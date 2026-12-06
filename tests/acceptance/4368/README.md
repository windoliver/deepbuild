# Acceptance tests for #4368: a unified wgpu 30 2D renderer in deep-gpu, replacing vello_gpu, with alpha, luminance and feathered masks

These tests were written first and blind. The job saw only issue #4368, its epic #4366, the design sections the issue
links and base commit `d26dfa8e4` ("Merge pull request #4637 …"). It never saw an implementation. The implementing agent
doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- Issue #4368: its scope, five acceptance criteria and proof line, and the evidence-status note that its numbers are
  estimates until reproduced on `main`. Epic #4366's Phase 1 entry.
- `AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`.
- `node scripts/design-section.mjs --issue 4368`: Decided, "The 2D renderer". Also 2D marks and paint, and Canvas
  conventions: 2D writer layers composite in sRGB-encoded space, gradients interpolate in OKLab, and Vello's
  approximation stops at 0.01 ΔEOK against the core's 0.001.
- `docs/canvas-primitives.md`: "Mask `mask@1`" (alpha and luminance take their coverage from the mask's own paint,
  luminance in linear light, `feather`) and "Frame and group: blend modes".
- Suites `tests/acceptance/385/` (README, helpers, gate, deps, spike), `1485/` and `373/` (the masks and the
  `mask_encoded_luma` twin).
- At the base:
  - `crates/deep-gpu-layer/src/calls.rs` and `marks2d.rs`: the `layers`, `vello_gpu` and `spike2d` calls. The
    `--planted` list is in `main.rs`, and `test-meter` with its `allocs` counter (`deep_gpu::alloc`) is in `live.rs`.
  - `crates/deep-marks-render/src/gpu.rs`: `MASK_LAYERS = false`, and `refusal` naming the mask `module_missing`.
  - `crates/deep-marks-vello`: Vello CPU, the goldens.
  - `deep-canvas-render raster`.
  - `Cargo.lock` and `cargo tree`.

## What the base does (measured on this Mac, Mac17,10 M5 Max, load average about 60–68 on 18 cores)

- `deep-gpu run` with `{"call": "vello_gpu"}` answers `mask_layers: false`. A `layers` call with `by: ["gpu_layer"]` on
  each of this suite's alpha, luminance and feathered fixtures refuses it as
  `{"ok": false, "code": "module_missing", "path": "items/cut"}`. The live view's `path` is the same refusal.
- `raster` draws all four fixtures (`maskDoc`) as Vello CPU goldens (f32, scalar). It also draws the 10,000-mark view
  (`tenThousandMarksDoc`).
- Vello CPU's three-stop ramp is within 0.0004 ΔEOK of the exact OKLab ramp, past 8-bit rounding. That's what
  `rampExcess` measures. Vello GPU at the base draws the same ramp on the GPU layer (the shipped spike record passes,
  so it's on), and `masks.test.ts`'s ramp test passes at the base. That test guards against the new renderer
  regressing on the ramp; it isn't new behavior that has to fail first.
- The planted names `mask_skips_feather`, `mask_luminance_as_alpha` and `allocates_each_frame` are answered `bad_input`,
  exit 2. There is no `renderer2d` call and no `frames2d` call.
- Vello GPU's frame cost at the base. `spike2d` was run on the 10,000-mark view at 1600 × 1000: one warm-up run, then
  five runs of 300 frames. The p50 `handoff_ms` per run was 0.0499, 0.0748, 0.0443, 0.0738 and 0.0443 ms. The p95 was
  0.73, 0.70, 0.59, 0.70 and 0.66 ms. These were read under load average 67, on a reference Mac per
  `scripts/benchmark.mjs`. `budget.test.ts` holds these p50s as the merge base's Vello GPU p50 (`BASE_VELLO_GPU_P50_MS`,
  median 0.0499 ms). Criterion 3's "beating the merge base's vello_gpu p50 by at least 2×" therefore asks for a frame
  p50 at or under about 0.025 ms. That reading was taken under heavy load. A quiet rerun of the base may move it; a
  redraft should retake it.
- In normal and build dependencies, `vello_gpu` 0.3.0 and `vello_gpu_shaders` are linked by `deep-show`,
  `deep-marks-render`, `deep-gpu-layer` and `deep-groups-render`. `deep-app` doesn't link them. `Cargo.lock` holds
  both, and holds no `lyon_tessellation` (only `lyon_path` and `lyon_geom`, through the vendored GPUI).

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/4368 --no-file-parallelism
npx tsc -p tests/acceptance/4368/tsconfig.json
```

Each file builds what it uses once (`cargo build --locked --bin deep-canvas-render`, `--bin deep-gpu`, or
`--bin deep-gpu --features test-meter`). It copies the binary out of `target/debug` into a temporary folder, and fails
each test that uses a build that failed. `lane.json` puts the folder in `alone` (it shares the GPU) and lists
`budget.test.ts` as `timed`. `BASE-FAILURE.txt` is the run at the base. A run with `--root` may leave Vitest's cache in
`tests/acceptance/4368/node_modules/.vite`; delete it.

Everything is headless. The GPU parts need macOS with Metal; anywhere else they fail `INCONCLUSIVE:`, never passing.
`deps.test.ts` and the fork checks run anywhere.

### Criterion 2: the existing suites, unchanged

Criterion 2 is proven by running these existing suites unchanged on the implementation and getting the same results as
at the merge base. A file that also fails at the merge base is main's: list it, don't count it as proven.

```sh
for s in 385 390 391 1485 1485-redraft-ac2 1485-redraft-ac3; do
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/$s --no-file-parallelism
done
```

#1478 has no acceptance folder at the base, so criterion 2's #1478 part has nothing to run. Name that in the PR.

#385's `gate.test.ts` and `deps.test.ts` pin `vello_gpu` 0.3.0 being linked and `mask_layers: false`. Criterion 4
retires that and criterion 1 turns it on, so those tests can't pass unchanged. Those two files need an approved
proposal (AGENTS.md); they aren't to be edited in this PR without one. The criterion's own words ("every … 2D marks,
gradients, text atlas, blend mode and image-atlas test") cover the drawing tests: #385's blend, parity, oklab, goldens,
linear and seams. `masks.test.ts`'s first test checks the GPU path no longer refuses masks `module_missing`.

## The surface under test

The issue names `MASK_LAYERS = true`, Vello CPU goldens, planted compositors, frame budgets and the dependency tree.
It names no binary, call or field. These tests use the base's `deep-gpu run` and `deep-canvas-render raster` and add
the fewest fields they need.

### Calls these tests rely on at the base

- `layers` (#385's README, as at the base), `by: ["gpu_layer"]`. Each layer's `path` is `"gpu_layer"`, or a refusal.
  `drawn.gpu_layer` is `{"png": sha256}` (straight alpha, as #385's), or a refusal.
- `raster`: Vello CPU goldens, `renderer: {name: "vello_cpu", pipeline: "f32", simd: "scalar"}`.

### New calls on `deep-gpu run`

- **`{"call": "renderer2d"}`** → `{"renderer": {"name": string, "version": string}, "mask_layers": bool, "shaders":
  [path]}`. The unified renderer drawing the live 2D path. `renderer.name` must not start with `vello_gpu`.
  `mask_layers` is `MASK_LAYERS`. `shaders` lists every WGSL source its pipelines are built from, as paths relative to
  the checkout root.
- **`{"call": "frames2d", "doc", "look", "warmup": n, "frames": m}`** (needs a `test-meter` build for `allocs`). The
  document's 2D writer layer is drawn by the unified renderer offscreen on the GPU layer's device, at the document's
  size. It draws `warmup` frames first, then `m` timed frames, redrawn each frame as the live view does. The reply is
  `{"renderer": {"name", "version"}, "size": [w, h], "frames": [{"frame": i, "gpu_ms", "cpu_ms", "allocs"}]}`, one
  entry per timed frame:
  - `gpu_ms`: the frame's GPU time from its pass timestamps.
  - `cpu_ms`: the host time spent encoding and submitting the frame.
  - `allocs`: the heap allocations `deep_gpu::alloc` counted during that frame.

### Planted programs (`deep-gpu run --planted <name>`)

| Name | The wrong program | Criterion |
|---|---|---|
| `mask_skips_feather` | The GPU compositor draws a mask with `feather > 0` as if `feather` were 0, a hard edge. | 1 (issue-named) |
| `mask_luminance_as_alpha` | The GPU compositor takes a `mode: luminance` mask's coverage from its paint's alpha, not its luminance. | 1 (issue-named) |
| `allocates_each_frame` | The renderer makes at least one heap allocation in every frame after warm-up. | 3 |

## Criterion → test

| Criterion | Test |
|---|---|
| C1: masks native on the GPU (`MASK_LAYERS = true`), within 1/255 per channel of the Vello CPU goldens (0.001 ΔEOK on OKLab ramps); planted feather-skip and luminance-as-alpha fail | `masks.test.ts`. `renderer2d` reports `mask_layers: true` from a renderer that isn't Vello GPU. For the alpha mask (a white gradient from opacity 0 to 1), the luminance mask (black to white) and the feathered mask (`feather: 8`), each over an accent rect on a panel, at 240 × 160: the live view's `path` is `gpu_layer`, and the GPU layer's picture is within 1 code of the `raster` golden at every pixel and channel. A three-stop ramp drawn by the GPU layer is within 1 code of its golden, and within 0.001 ΔEOK of the exact OKLab ramp (sRGB curve, no dither) past 8-bit rounding. Planted twins: `mask_skips_feather` and `mask_luminance_as_alpha` each draw, and each is more than 1 code off its golden. From the base's goldens: at the feathered box's edge (x = 40) the golden reads red 109, so a hard edge (accent, red 26) is about 83 codes off. The luminance paint is opaque, so reading its alpha covers the whole box with accent, about 188 codes off the golden's dark end (red 214 at x = 44). |
| C2: the existing suites pass with zero regressions | Run instructions above. The `module_missing` refusal being gone is in `masks.test.ts`. |
| C3: 10,000 marks within 0.5 ms GPU and 0.5 ms CPU (p95, 300+ frames, 5 runs after warm-up), zero per-frame heap allocations after warm-up, p50 ≥ 2× better than the base's Vello GPU | `budget.test.ts` (timed). A `marks@1` set of 10,000 rect marks at 1600 × 1000, drawn by `frames2d`: one warm-up run, then five runs of 60 warm-up and 300 timed frames. `allocs` must be 0 in every timed frame. GPU p95 and CPU p95 are judged against 0.5 ms, and frame p50 (`gpu_ms + cpu_ms`) against half the base's Vello GPU p50 above, by the design's judge. A miss off a reference Mac, under load, or within the margin is `INCONCLUSIVE`, with every reading and the load printed. Planted twin: `allocates_each_frame` counts an allocation in every frame. The 1,000-row chrome list isn't drawn: the shell that draws it is #4382's. |
| C4: `vello_gpu` removed from production dependencies | `deps.test.ts`. `cargo tree -p <pkg> -e normal,build` holds neither `vello_gpu` nor `vello_gpu_shaders` for `deep-app`, `deep-show`, `deep-marks-render`, `deep-gpu-layer` and `deep-groups-render`, and `Cargo.lock` holds neither. The check is shown to find both in a tree that holds them. |
| C5: the same WGSL on Metal, Vulkan and DX12, with no platform-specific shader forks | `shaders.test.ts`. Every path `renderer2d` lists in `shaders` exists, is `.wgsl`, and has no platform in its name (metal, msl, vulkan, vk, spirv, dx12, d3d12, hlsl, macos, apple, linux, windows, win). No Rust file under `crates/` that names one of them includes a WGSL source under a `cfg(target_os …)`, `target_vendor`, `target_family`, `windows` or `unix` gate, on the line or the four lines above it, or in a file-level `#![cfg]`. The check is shown to catch a forked pair and pass an unforked one. |

## Readings where the issue leaves a choice

- **"Dropping ≥ 150 transitive crates from production builds"** isn't reachable as written. At the base, removing
  `vello_gpu` from `deep-show`'s tree drops only 2 crates (`vello_gpu` and `vello_gpu_shaders`), since everything else it
  pulls (wgpu 30, `vello_common`, peniko, kurbo) is shared with the GPU layer and Vello CPU. `deep-app` doesn't link
  `vello_gpu` at all. The issue's 211 is an unmeasured estimate (its evidence note). So C4 asserts what the criterion
  still names unambiguously, `vello_gpu` gone from production, and not the count. `lyon_tessellation` isn't in
  `Cargo.lock` at the base, so retiring it has nothing to test.
- **"Match `vello_cpu` reference goldens within ≤ 1/255 per channel"** is read as every pixel and every channel, alpha
  included. The GPU layer's layer is drawn alone and compared with the `raster` golden of the same document; both are
  opaque here.
- **"≤ 0.001 ΔEOK on OKLab ramps"** is measured against the exact OKLab ramp. Since 8-bit output can't hold every OKLab
  value, each column's allowance is its own 8-bit rounding error plus 0.001.
- **"Draws in ≤ 0.5 ms GPU and ≤ 0.5 ms CPU"**: GPU time is the frame's pass timestamps. CPU time is the host's time to
  build, encode and submit the frame, not the test's process time. Each p95 is taken over a run's 300 timed frames.
  Under AGENTS.md this criterion is best effort under load: one reading, recorded with the load.
- **"Same WGSL pipelines render identically on macOS, Linux and Windows"**: only macOS was available. The identical
  rendering half needs Linux and Windows runs and isn't tested here. The "zero platform-specific shader forks" half is
  checked statically. The PR should say the cross-platform half is open.
