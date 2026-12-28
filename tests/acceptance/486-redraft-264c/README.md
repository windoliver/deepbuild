# Blind redraft of #486's AC6 tests under the operator budget (#264)

Written blind at the base `bbd60b896c` ("Merge pull request #5558 …"), from issue #486's body, the design and that
base only. No branch, diff, pull request or other worktree was opened. The folder stands alone: it imports nothing
outside itself but node built-ins and vitest. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## The criterion

AC6 `#486.0887c8cd` (the first 8 hex digits of SHA-256 of the text, trimmed, whitespace collapsed; recomputed here and
equal):

> A material whose operator writes lobe outputs compiles its set at check, and turning that material on in a later
> frame creates 0 pipelines, counted on the noop lane. A white furnace with every lobe at full strength from outputs of
> value 1 stays at or under 1 within 1%, as field-driven lobes do

The later criterion these fixtures must hold under, from #264's scope, as this job was given it:

> A material operator takes up to 32 fetches a pixel in the showpiece and export classes and 16 in every other class;
> its declared cost still sums into the class's GPU time, so the class's budget holds.

## What was read

- Issue #486's body (scope, seven criteria, proof line).
- `docs/technical-design.md#gpu-operator` (`node scripts/design-section.mjs --issue 486` prints nothing, since #486 is
  closed, so the linked section was printed by its anchor); `docs/canvas-primitives.md`: "Operator budgets by class"
  (a showpiece's operator GPU time, 4 ms at full screen, counted toward the class's frame GPU time), the budget class
  table (a showpiece's frame GPU, 10 ms full screen on the reference Mac's display), "The cost model" (the reference
  display's full screen, 3024 × 1964) and the operator cost rule (`cost_understated`; fetches past 16 only in a
  showpiece or an export).
- `AGENTS.md`, `GLOSSARY.md`, `docs/parallel-proof.md` (a suite's own lane file).
- The first draft, `tests/acceptance/486/` (README, `helpers.ts`, `warm-furnace.test.ts`), and
  `tests/acceptance/486-redraft-2142/helpers.ts` (the build through `scripts/lease`), for the surfaces they drive.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/live.rs` (`admit`, the warm-up, `passes_over_budget`,
  the `created` rows, the operator meter's 30-frame step-down), `live/args.rs` (the `input` event),
  `main.rs` (`--planted warms_in_use_at_t0`); `crates/deep-canvas-scene3d/src/gpu.rs` (`OUTPUTS`, the lobe outputs and
  the lobes they need); `crates/deep-canvas-effects/src/module.rs` (`passes_over_budget`), `check/inner.rs` and
  `check.rs` (the estimate a declared cost is held to), `table.rs` and `crates/deep-canvas/src/steps.rs` (`const@1`
  weighs 0); `crates/deep-canvas/src/cost.rs` (the frame estimate over the document's size);
  `tests/acceptance/432/redraft/product.test.ts` (the `warms_in_use_at_t0` plant on the noop lane).

## How the criterion is read

- **The operator budget.** Each material operator declares `cost.ns_per_px` 0.02, charged over the whole frame of the
  view that draws it, and a document's operators sum. The lacquer's one operator: 0.02 ns × 320 × 320 = 0.002 ms, or
  0.12 ms at the reference display's full screen. The furnace's eight: 0.16 ns × 640 × 320 = 0.033 ms, or 0.95 ms at
  full screen. Each is under the showpiece's 4 ms of operator GPU time at either size, and leaves the 10 ms frame most
  of its room. Every step is a `const@1`, which weighs nothing and fetches nothing, so the check's estimate is 0 ns
  (not over 1.25 × 0.02, so not `cost_understated`) and every operator fetches 0 times (under 16 and 32).
- **"Compiles its set at check"; "turning that material on in a later frame creates 0 pipelines".** The material
  `lacquer` has every lobe on at half strength; its operator `lacquer_op` writes each lobe output the issue lists
  (coat, coat_roughness, coat_normal, sheen, sheen_color, sheen_roughness, specular_level, specular_color,
  anisotropy, translucency, transmission, subsurface, iridescence_thickness, diffuse_roughness), each a constant. Its
  plate is hidden until the toggle `show`, bound to its `visible`, turns it on at frame 3 by an `input` event. `live`
  plays it on the noop lane for 6 frames: the session is admitted, frame 3 draws, and no frame from the first drawn on
  lists a created pipeline. The same play under `--planted warms_in_use_at_t0` (#432's warm-up of only the sets in use
  at t = 0) creates the plate's pipeline at frame 3, so the toggle does turn the material on there and its set is not
  one the first frame already needs.
- **"Every lobe at full strength from outputs of value 1".** Each of eight lobes alone on its own white ball (roughness
  0.5): coat, sheen, translucency, transmission, subsurface, specular level, anisotropy `[1, 0]` and diffuse
  roughness. Its material holds the lobe at half strength, so the lobe is on, and its operator writes the lobe's output
  at 1. The furnace is the white one: radiance 1 from every direction, no light, 640 × 320 under a 2 m orthographic
  view. Since `view3d` draws a part with its material's own fields when the check refuses its operator, the same
  document is first admitted by `live` on the noop lane, so the outputs are in effect.
- **"Stays at or under 1 within 1%".** No channel of any ball pixel, 2 px inside the ball in both drawings, reads above
  1.01, and each ball is lit (mean luminance at least 0.5). The fixture holds only where the background reads 1 within
  1%.
- **"As field-driven lobes do".** On 99.9% of those pixels each channel is within 0.01 of the same ball drawn with that
  lobe's field at full strength and no operator: an output read in one term while the half-strength field is read in
  another (its energy compensation, the base it dims) goes over 1 or off that ball.

## Old test, new test, criterion

| First draft (`tests/acceptance/486/warm-furnace.test.ts`) | This folder (`warm-furnace.test.ts`) | Criterion |
|---|---|---|
| 1st `it`: the lacquer's operator compiles at check; turning it on at frame 3 creates no pipeline, nor any frame from the first, on the noop lane | 1st `it`, the same title: the same fixture with each operator's declared cost within the showpiece's operator budget, and the play under `warms_in_use_at_t0` creating the plate's pipeline at frame 3 | AC6 `#486.0887c8cd`, its first sentence |
| 2nd `it`: in a white furnace every lobe at full strength from outputs of value 1 stays at or under 1 within 1%, drawn as the same lobes at full strength by their fields | 2nd `it`, the same title: the same eight balls, their eight operators' declared costs summing within the showpiece's operator budget | AC6 `#486.0887c8cd`, its second sentence |

## Run them

The file builds `deep-gpu` through `scripts/lease` into this checkout's `target/` and copies it out, so the folder runs
alone (`lane.json`). The first test runs on the noop lane anywhere the binary builds; the second draws on macOS's Metal
device and is INCONCLUSIVE elsewhere. Nothing needs the network or a reference Mac.

```sh
scripts/lease npm ci        # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 DEEP_LEASE_WAIT=600 \
  node scripts/throttle.mjs test --wait 600 -- npx vitest run --root tests/acceptance/486-redraft-264c --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/486-redraft-264c/tsconfig.json
```

`BASE-RUN.txt` records the run at the base.
