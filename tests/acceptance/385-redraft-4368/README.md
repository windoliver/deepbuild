# Blind redraft of three #385 tests, after #4368

Written blind, from issues #385 and #4368, the design's Decided row "The 2D renderer" and its Dogfooding bullet, `AGENTS.md`, and at base commit `d26dfa8e4`: `tests/acceptance/385/` (README, `helpers.ts`, `gate.test.ts`, `deps.test.ts`, `spike.test.ts`, `fixtures/`, `BASE-FAILURE.txt`), `crates/deep-marks-render/src/gpu.rs`, `crates/deep-marks-render/spike/vello_gpu_2d.json`, `crates/deep-gpu-layer/src/marks2d.rs`'s `vello_gpu` call and `scripts/lanes-lists.mjs`. No working-tree source under `crates/`, diff or transcript was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Why

#4368 replaces Vello GPU 0.3.0 with one wgpu 2D strip renderer on the GPU layer that draws alpha, luminance and feathered masks natively, and the design's Decided row now says so. Three #385 tests pin the old renderer: `gate.test.ts` wants `vello_gpu` at its locked version and `mask_layers: false` with masks refused; `deps.test.ts` wants `deep-gpu-layer` to link `vello_gpu` 0.3; `spike.test.ts` wants `spike2d` to name `vello_gpu`. The owner approved redrafting them. #385's other tests are untouched.

## The contract these hold

- `deep-gpu run`'s `{"call": "renderer2d"}` answers `{"renderer": {"name", "version"}, "mask_layers": true, "shaders": [repo-relative .wgsl paths]}`. The name is neither `vello_gpu`, `vello_gpu_shaders` nor `vello`; when Cargo.lock holds a package of that name, the version is one it holds.
- The `vello_gpu` call keeps #385's shape (`renderer`, `spike`, `enabled`, `mask_layers`) and names the same renderer, with `mask_layers: true`.
- `spike2d`, `layers`, `snapshot`, `--spike-record` (feature `test-spike`) and `--planted ignores_spike` are #385's.
- Every record in `crates/deep-marks-render/spike/*.json` names that renderer, has five or more runs of at least 300 frames, each run's p95 `handoff_ms` within its `budget_ms` (at most 1), and the record in force is one of them. The gate is on exactly when that record passes, judged here from its frames.

## Criteria to tests

| Criterion | Test |
| --- | --- |
| #385 C5, as #4368 changes it | `gate.test.ts`: the shipped record judged here and the gate following it; rounded, opacity, multistop and alpha, luminance and feathered masks take `gpu_layer` and draw, not blank. Over-budget (1.4 × budget) and under-budget (0.6 ×) test records switch it off (every case refused `module_missing` naming its item) and on; the planted twin `ignores_spike` fails naming `rounded` and `feather`. Goldens name Vello CPU f32 scalar, and #140's headless snapshot is Vello CPU's pixels under both records. |
| #385 C5, the spike | `spike.test.ts`: on a quiet reference Mac, a warm-up and five `spike2d` runs of 600 frames at 1936 × 1584, each naming the renderer `renderer2d` names, each p95 within 1 ms; elsewhere `INCONCLUSIVE`. |
| #385 C7 and #4368's dependency criterion | `deps.test.ts`: `cargo tree -e normal,build` of `deep-app`, `deep-show`, `deep-marks-render`, `deep-gpu-layer` and `deep-groups-render` holds no `vello_gpu` or `vello_gpu_shaders` (the check is shown to find them in a tree that has them); the workspace links no `vello`, `vello_encoding` or `vello_shaders`; Cargo.lock holds none of the five. `renderer2d`, the `vello_gpu` call, the record in force and every shipped record name the same renderer, with mask layers and WGSL shaders in the checkout. |

Whether masks match Vello CPU goldens within one code is #4368's first criterion, not #385's C5, so it isn't asserted here.

## Run them

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/385-redraft-4368 --no-file-parallelism
npx tsc -p tests/acceptance/385-redraft-4368/tsconfig.json
```

The tests import `tests/acceptance/385/helpers.ts` and its fixtures. GPU parts need macOS with Metal, else `INCONCLUSIVE`. The folder runs alone (`lane.json`); `spike.test.ts` is timed.
