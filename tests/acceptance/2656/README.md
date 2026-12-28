# Acceptance tests for #2656: the rest of the effects chain makes nothing once warm

Written first, from issue #2656 (its scope, six acceptance criteria and Proof line), the three design sections it links
and the base commit, by a job that never saw an implementation; none existed. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #2656: its list of what is left (strokes, sparks, the closed-form kernel, a document's operators, a compute
  output's clear), Scope, the six criteria, Proof.
- `node scripts/design-section.mjs --issue 2656`: canvas primitives, The cost model and Effect; technical design,
  Numbers version 0 has to hold ("no heap allocation per frame after warm-up", GPU memory measured on the device).
- At the base, for surfaces only: `crates/deep-effects-render/src/handoff.rs` (`Effects`, `Settings`, `Sparks`,
  `op_doc`, `op_resolution`), `frame.rs` (`Effects::new`, `Planted`, the `Post` impl: the order strokes, sparks,
  document operators; sparks' half-resolution path), `frame/tests.rs` (how a chain is driven on its own `PostFrame`),
  `strokes.rs` and `strokes.wgsl` (`Dab`, the depth a stroke paints at), `closed.rs`, `mips.rs` (`Fills::fill`),
  `runner.rs` (`LINEAR`, `bind_with`, `rebind`), `docops.rs` and `docops/methods.rs` (`plan`, a resolution of 0 is
  `Drew::Off`), `reference.rs` (`read`, `f32_to_f16`), `deep-canvas-effects`' `particles::{pack, eval::Baked, spec}`
  and `shipped.rs` (`particles.sparks@1`'s params, `MAX_PARTICLES`), `deep-gpu`'s `counted.rs`, `device.rs` and
  `memory.rs`, `crates/deep-scene3d-render/tests/held_memory.rs`, `crates/deep-gpu-layer/src/passes/particles_kernel.rs`
  (a `Spec` built by hand), `tests/acceptance/483/` (a compute operator with a texture output and a pass reading it,
  in JSON), and for form `tests/acceptance/3799/` and `4924/` with their `[[test]]` entries.
- Not seen: any branch, worktree, PR, session or other issue's comments.

The worktree started at `cf269a7496` (main), one merge after the brief's `ae97037c24`; the merge between them changes
only `twins/grid-never-soft-alpha/lines.json`, which none of these tests reads.

## Run them

Four Rust integration tests and one example of `deep-effects-render`, registered in
`crates/deep-effects-render/Cargo.toml` (`acceptance_2656_warm`, `_pixels`, `_planted`, `_memory`, and the example
`acceptance_2656_base_pixels`, each `path = "../../tests/acceptance/2656/<name>.rs"`), the only change outside this
folder. Each file is its own test binary; `common.rs` is shared by `mod common;`.

```sh
scripts/lease cargo test --locked -p deep-effects-render --no-run \
  --test acceptance_2656_warm --test acceptance_2656_pixels --test acceptance_2656_planted --test acceptance_2656_memory
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-effects-render \
  --test acceptance_2656_warm --test acceptance_2656_pixels --test acceptance_2656_planted --test acceptance_2656_memory \
  --no-fail-fast -- --nocapture --test-threads=1
```

`warm.rs` runs on the noop lane; `pixels.rs`, `planted.rs` and `memory.rs` need Metal. Each prints its readings as
lines starting `PROOF #2656`: the counts per pass for every frame, the ten hashes per pass, and the held sizes.

`base-pixels.json` holds the merge base's ten hashes per pass, written at the base by

```sh
cargo run --locked -q -p deep-effects-render --example acceptance_2656_base_pixels
```

Run it only at the base: on any later commit it records that commit's pixels, which proves nothing. It refuses to
write if a pass draws nothing over its input in its ten frames.

Criterion 6 adds no test: it is `tests/acceptance/380/` and `tests/acceptance/418/` run unchanged on Metal, as their
own READMEs say.

## The chains

The counted device counts the whole device, so each pass runs in a chain of its own (`common.rs`: `chain`), an
`Effects` with only that pass on, driven through scene3d's `Post::jobs` on a `PostFrame` of the test's own targets,
as `frame/tests.rs` drives the shipped passes. A failure names the chain's pass:

| Chain | What is on | GPU passes in it |
|---|---|---|
| `strokes` | `Settings.strokes`: six dabs anchored at the origin | 1: the draw |
| `sparks` | one `Sparks` on the shipped graph, 64 particles, `half: true` | 2: `particles.sparks@1`'s dispatch and the draw (half size, then its upsample) |
| `closed-form kernel` | one `Sparks` with `closed`: one uniform block from `pack::uniform` of a hand-built `Spec` (64 particles, ballistic), the tables from `pack::tables` | 2: the kernel and the draw |
| `document operator` | `op_doc`: `paint`, a `gpu.compute@1` storing an 8 × 8 rgba8unorm texture output, and `show`, a `gpu.pass@1` that halves the frame's color (clamped to [0, 64]) and adds that texture (clamped to [0, 1]) | 3: the compute operator, its output's clear and the pass |
| all four together | every one of the above in one chain | 8 |

The view is 128 × 96 (resized to 96 × 64 where a criterion resizes it): a linear rgba16float target holding a
gradient whose blue is the view's width over 256 (so two sizes hold different colors), copied in from a kept texture
at the start of every frame inside the frame's own encoder (no queue write, no buffer), a Depth32Float target cleared
once to the depth the strokes' anchor projects to from every camera of the orbit (so strokes paint), and an empty
R32Uint ID target. The camera orbits the origin at 8 m and 3 m up, `turn` radians round; the frame matrix is
`frame/tests.rs`'s. `Settings.t` is 0.5 s.

## Criteria to tests

IDs are `#2656.` and the first 8 hex digits of SHA-256 of each criterion's text (`scripts/proof-change.mjs`,
`criterionId`). Every test's name starts `ac<n>_<id>`.

| Criterion | File, test | Asserts | Wrong program it fails on |
|---|---|---|---|
| `#2656.e50f6097` noop, 128 × 96, a frame after the first makes 0 buffers and 0 bind groups | `warm.rs` `ac1_e50f6097_…` | four frames with the camera and values held, per chain: the first frame made at least one buffer (the pass ran), and frames 1 to 3 made 0 buffers and 0 bind groups; a failure reads `<pass>: frame n made B buffers and G bind groups` | the base: every pass makes its uniforms and groups each frame |
| `#2656.3a6d1b72` camera turning: 0 buffers, 0 bind groups, at most one queue write a pass; held: 0 writes | `warm.rs` `ac2_3a6d1b72_…` | frames at turns 0, 0.1, 0.2, 0.3, 0.3, 0.3: frames 1 to 3 as criterion 1, each with at most as many queue writes as the chain has GPU passes (table above); frames 4 and 5, the camera held, 0 buffers, 0 bind groups and 0 queue writes | the base (buffers each frame); a chain that writes every uniform every frame, or makes its groups again when only the camera moves |
| `#2656.e2217a13` Metal: ten frames hash as on the base; let go and made again draws as fresh; planted stale bind after a resize fails naming the pass | `pixels.rs` `ac3_e2217a13_ten_frames_…`, `ac3_e2217a13_a_pass_switched_off_and_on_again_…`, `ac3_e2217a13_after_a_resize_and_back_…`; twin `planted.rs` `ac3_e2217a13_a_chain_planted_…` | each pass's chain draws ten frames (turn 0.1k, t 0.5 + k/30 s, so the closed form's words change each frame) whose FNV-1a 64 hashes of the read-back target equal `base-pixels.json`; a chain whose pass is on, on, off, off, on draws at the last frame byte for byte what a fresh chain draws; one at 128 × 96, 128 × 96, 96 × 64, 128 × 96 does at every frame | a kept slot that holds a stale uniform or a stale group (another pixel), a slot not made again after it was let go |
| `#2656.542e03ba` switched off two frames: allocated size within 1 MiB of a chain that never ran it | `memory.rs` `ac4_542e03ba_…` | per pass, the device's allocated size growth (drained, read as `held_memory.rs` reads it, the chain alive) after two frames on and two off is at most 1 MiB over a chain of the same kind that ran two frames with the pass off | the base: sparks and the closed-form kernel keep their 2 MiB instance buffer (`MAX_PARTICLES` × 8 floats) once switched off |
| `#2656.c6cc903c` a planted pass making one uniform buffer a frame fails criterion 1, naming the pass | `warm.rs` `ac5_c6cc903c_…` | the strokes chain wrapped in a `Post` that makes one 80-byte uniform buffer a frame inside its job list fails criterion 1's judge (`warm_failures`), every failure naming `strokes` with its counts | (the plant itself; built in the test, so it needs no new surface and runs at the base, where criterion 1's judge fails the strokes chain too) |
| `#2656.e7ed6833` `tests/acceptance/380/` and `418/` pass on Metal, unchanged | those suites | run as their READMEs say | |

## Readings where the issue leaves a choice

- **"The same frame"**: each pass in its own chain, plus the four together, since the device's counts can't be split
  by pass. The closed-form kernel's chain holds the draw its kernel writes for, so a failure there may be the draw's.
- **"While its values and views hold"**: the test keeps the chain's `Settings` (the same `Arc` of dabs, the same
  closed-form words) and the same three target views. With the camera turning only `PostFrame.clip` and `eye`
  change: the strokes' dabs stay where they were laid (a host relays them as the camera moves; that is a change of
  values, not counted here).
- **"At most one queue write per pass"**: per chain, queue writes at most the GPU passes it records (the table). The
  document operator's chain counts its output's clear as a pass, as the issue lists it beside the operators.
- **"Ten frames of each of those passes"**: per pass chain, the camera turning 0.1 rad a frame and t advancing a
  thirtieth of a second, so values change too. The hash is FNV-1a 64 over the read-back target's bytes
  (`reference::read`, 8 bytes a pixel).
- **"Let go of a pass's slot and made it again"**: the pass switched off for two frames and on again. Off is what
  the handoff offers: no `strokes`, no `Sparks`, or `op_resolution` 0 for both operator items (`Drew::Off`).
- **Criterion 4's chain that never ran the pass**: the same chain (for the document operator, with its document
  built) whose pass is off from its first frame. Both are read alive, with the chain's own targets and views made
  before the first reading.
- **The document's pixels at the base**: `paint`'s `store@1` step reaches no WGSL at the base. `compile_planted`
  checks a plain operator again in its canonical form (`source::canonical_op`), which keeps only steps the outputs
  name and steps in `source::EFFECTS`, and `store@1` is not one of them, so `paint`'s texture holds only its
  clear's zeros. `show` halves the frame so the pass draws either way, and `base-pixels.json` records those pixels.
  A change that keeps the store changes them; that is outside #2656. The clamps are there because the check refuses
  an `add@1` of an unranged target sample that can overflow.
- **Criterion 5's plant**: built in the test. "A planted pass" is read as the strokes pass with one more uniform buffer
  made each frame; the judge is the one criterion 1 uses, so the twin proves the judge catches a single buffer.

## At the base

`BASE-FAILURE.txt` holds the run at `cf269a7496`:

- Criterion 1 fails on every chain, frames 1 to 3 each making: strokes 2 buffers and 1 bind group, sparks 3 and 5,
  the closed-form kernel 3 and 2, the document operator 5 and 5, all four together 13 and 13. Queue writes are 0.
- Criterion 2 fails the same way, and with the camera held frames 4 and 5 still make them.
- Criterion 3's three tests pass: the base draws what it drew, and a fresh chain matches a kept one when nothing is
  kept. Its twin, `planted.rs`, does not build: `Planted` has no field `kept_after_resize`.
- Criterion 4 fails for sparks (2.047 MiB held after two frames off, 0 never on) and the closed-form kernel
  (2.000 MiB); strokes (0) and the document operator (0.109 MiB) are within 1 MiB.
- Criterion 5's twin passes: the strokes chain with one more uniform buffer a frame fails criterion 1's judge with
  `strokes: frame n made 3 buffers and 1 bind groups`.

## Planted names to add

| Surface | Used by | What it must do |
|---|---|---|
| `deep_effects_render::frame::Planted { kept_after_resize: bool }`, off in every real build | `planted.rs` (criterion 3's twin) | Every pass that keeps a slot keeps the bind groups it made before the view's size changed: after a resize it binds last frame's targets. For `show`, the document's pass, that is the color target it read at the last size, so at 96 × 64 it samples the 128 × 96 frame. The twin needs the resize check to fail naming `document operator`. |

At the base `planted.rs` does not build (no such field); that is its expected base failure. Every other file builds
at the base.
