# Acceptance tests for #4632: a frame's counts take in the textures and samplers it makes and its waits on the GPU

Written first, blind, from issue #4632 (its findings, Scope, five acceptance criteria and Proof), its parent #2679,
#1903 and #4576, the design sections it links (canvas-primitives Frame budget and GPU surface; technical-design
Numbers version 0 has to hold) and base commit `c14ec6f57`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

At the base: `crates/deep-gpu/src/counted.rs` (`Wgpu`, `Counts`, `Reading`, `Queue::submit`), `wait.rs` (`poll`,
`poll_until`, the `plant_*` functions), `device.rs` (`Gpu::open(Backend::Noop)`, `Device { device, queue }`),
`crates/deep-gpu-layer/src/envelope.rs` (`envelope_counts`, `--planted`), `crates/deep-app/src/scene_view.rs`
(`View::wait_done`), `crates/deep-gpu-layer/src/live.rs` (`UI_THREAD = "main"`), `scripts/bounded-wait-lint.mjs`
(`--root`), `scripts/lanes.mjs` (the lint lane), and the suites `tests/acceptance/1903/` (whose helpers these tests
import: the `test-meter` build, `run`, `countsCall`, `separateItemsDoc`, `sceneDoc`) and `4428/` for conventions.

## Criteria and tests

| Criterion (from #4632) | Tests |
| --- | --- |
| 1. Over the 60 s orbit of `separate-items` on the noop lane every frame after the first makes 0 textures and 0 samplers; a planted renderer making one texture a frame makes 1 in the second frame and fails, naming the count and the frame | `frames.test.ts`: the 3,600-frame orbit reads 0 `textures` and 0 `samplers` after frame 0; planted `texture_per_frame` reads 1 in frame 1 and the check names `frame 1 … makes 1 textures` |
| 2. A planted module making a sampler every frame fails the same way; one making a view of a kept texture every frame passes, with its views in each frame's reading | `frames.test.ts`: planted `sampler_per_frame` reads 1 sampler in frame 1 and the check names it; planted `view_per_frame` passes the check and reads at least 1 `texture_views` in every frame after the first |
| 3. A frame waiting twice reads 2 waits, one waiting on nothing 0; a UI-thread wait is counted apart; a planted count kept in `wait::poll` alone misses a `poll_until` wait and fails | `waits.rs`: one `wait::poll` and one `wait::poll_until` read `waits == 2`; a submit alone reads 0; one wait on the thread named `main` reads `ui_waits == 1`, two off it read 0. `waits_planted.rs`: under `plant_counts_in_poll_alone()` the same frame reads 1 and the check names `reads 1 waits` |
| 4. A call making a texture on wgpu's own device, around the count, doesn't compile or fails the lint lane, naming the file and the line | `around-the-count.test.ts`: a scratch crate calling `create_texture` on a `&wgpu::Device` taken from the app's `Wgpu` is named at its line by a lint-lane script (run with `--root`) or fails `cargo check` naming `src/lib.rs` and the line; its twin, the same texture through `device.device.create_texture`, compiles and no lint names it |
| 5. The app's 3D layer drawing #1903's every-pass scene for 300 frames on the noop lane has each frame's textures, samplers, views and waits; a frame making a texture or sampler is fixed or filed | `every-pass.test.ts`: #1903's every-pass stand-in (`sceneDoc` with two `test.burn@1` passes) over 300 frames reads all five keys in every frame, 0 textures and 0 samplers after the first, kept at `$TMPDIR/deep-4632-proof/every-pass-300.json`; planted `texture_per_frame` on it fails naming frame 1 |

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names, chosen from the issue's own words:

- `deep_gpu::counted::Reading` gains `textures`, `samplers`, `texture_views`, `waits` and `ui_waits` (u64), and
  `Reading::since` subtracts them. `waits` counts every blocking wait made through `wait::poll` and
  `wait::poll_until` on that device; `ui_waits` counts those made on the UI thread, the thread named `main` as
  `live.rs`'s `UI_THREAD` names it. The tests never assume whether `waits` includes the UI-thread ones.
  `wait::poll(&device.device, …)` must still accept the app's `Wgpu` (a `&Wgpu` argument, or `&wgpu::Device` by
  `Deref`).
- `deep_gpu::wait::plant_counts_in_poll_alone()`: the planted count, kept in `wait::poll` alone, as
  `plant_polls_never_finish` is planted. It runs in its own test binary, so it never reaches the honest tests.
- `envelope_counts` frame rows gain `textures`, `samplers`, `texture_views`, `waits` and `ui_waits` beside #1903's
  `bind_groups`, `buffers`, `pipelines` and `uploaded_bytes`.
- `deep-gpu run --planted` names: `texture_per_frame` (a renderer that makes one texture a frame),
  `sampler_per_frame` (a render module that makes a sampler every frame) and `view_per_frame` (a render module that
  makes a view of a texture it keeps every frame).
- The texture lint, if the lint holds it rather than the type: a node script in `scripts/lanes.mjs`'s lint lane whose
  source names `create_texture` or `create_sampler`, that takes `--root <checkout>` as `bounded-wait-lint.mjs` does,
  scans `crates/*/src`, exits non-zero and prints `crates/<crate>/src/<file>.rs:<line>` for a texture made around
  the count.

## Deviation, disclosed

Criterion 5 names the app's own 3D layer (`crates/deep-app/src/scene_view.rs`). At the base that layer draws only in
the macOS app window and has no noop lane, so this suite reads the same scene through `envelope_counts`, the noop
lane surface #1903 counts the envelope through. The app's readings the criterion asks to be on the issue, and any
frame "filed with its count", stay the implementer's report and a reviewer's check; this test fails if a texture or
sampler is made after the first frame, so a filed frame shows here as a failure to cite.

## How it runs

```sh
cargo test --locked -p deep-gpu --test acceptance_4632 --test acceptance_4632_planted -- --test-threads 1
npx vitest run --root tests/acceptance/4632 --no-file-parallelism
```

`waits.rs` and `waits_planted.rs` are `[[test]] acceptance_4632` and `acceptance_4632_planted` in
`crates/deep-gpu/Cargo.toml`; `wait_count.rs` is their shared module. The vitest files build `deep-gpu` with
`test-meter` through #1903's helper, and `around-the-count.test.ts` runs `cargo check --offline` on a scratch crate
under `$TMPDIR` with the checkout's `Cargo.lock` (its target is `CARGO_TARGET_DIR`, else `target/acceptance-4632`).
`lane.json` runs the folder alone: it builds, and plays a 3,600-frame orbit.
