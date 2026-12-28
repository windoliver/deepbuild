# Acceptance tests for #4392: pass fusion folds pixel-wise over, add, multiply and screen blends into one pass

Written first and blind, from issue #4392 (its Scope, four acceptance criteria and Proof line), the two design sections
it links and base commit `2787cb642`, by a job that never saw an implementation, any other worktree, branch, stash or
pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- The issue: `fusion::joins` requires `blend(a) == "replace"`, so a pixel-wise pass writing with `over`, `add`,
  `multiply` or `screen` breaks the fused run; the fix emits the first member's blend as steps against `prev_out` and
  writes `replace` (or the first member's blend when it doesn't read `src`).
- `docs/canvas-primitives.md`: Compile, validate and cache: pass fusion; GPU operator. Operator output, as the job's
  brief quotes it: a pass's `color` is premultiplied, `blend: replace | over | add | multiply | screen`.
- At the base, for surfaces only: `crates/deep-canvas-effects/src/fusion.rs` (`runs`, `fuse`, `joins`, its test
  fixture's pass form), `graph/read.rs` (the five blends), `graph.rs` (`Blend`), `check.rs` (`read_and_check`,
  `Checked.textures`), `values.rs` (`verdict`, `Verdict`), `interp.rs` (`Env`, `inputs`, `pass`, `Image`);
  `crates/deep-effects-render/src/compile.rs` (`compile`: check, `emit::pass`, naga's validation), `runner.rs` (an
  operator pipeline's color target), `docops/methods.rs` (how the renderer fuses runs), `reference.rs`;
  `crates/deep-gpu-layer/src/effects.rs` and `effects/check_operator.rs`; `tests/acceptance/432/` (the pass-fusion
  suite: documents with `gpu.pass@1` items, `fuse: none`, `view3d` with `pre_tone`, `live` with `report: ["passes"]`),
  `tests/acceptance/4858/` and `4924/` (form), `scripts/proof-runs.mjs` (twins), `scripts/proof-change.mjs` (IDs).

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4392 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4392/tsconfig.json
```

Each file brings the debug build up to date through `scripts/lease cargo build --locked --bin deep-gpu
--message-format=json`. `fusion-cpu.test.ts` then compiles `fusion.rs` with `rustc --edition 2021 --test`, linking the
`deep_canvas_effects`, `deep_effects_render` and `serde_json` rlibs that build reported (`-L dependency=<target>/debug/deps`),
and runs each Rust test by its exact name. So `fusion.rs` needs no `[[test]]` entry in any `Cargo.toml`, runs the same
at the base, and the `rustc` on `PATH` must be the one cargo built with. `fusion-gpu.test.ts` copies `deep-gpu` out of
`<target>/debug` and draws on macOS's Metal device; off macOS it fails `INCONCLUSIVE:`, never a pass. Every test writes
into its own temporary folder and deletes it. The lane is in `lane.json`.

## The fixtures

Two pixel-wise passes over the frame's color, each loading `src` at its own pixel (`c`, its rgb `rgb`, its alpha `ca`):

- **tint** (`tint_pass` / `tintPass`), written with the blend under test: alpha `oa = 0.5·ca + 0.25` (so 0.25 to 0.75,
  semi-transparent everywhere) and premultiplied color `(0.8·rgb + 0.1)·oa`.
- **grade** (`grade_pass` / `gradePass`), written with `replace`: color `0.9·rgb² + 0.05`, alpha `ca`; non-linear, so
  reading the tint's output in place of the frame shows.

CPU (`fusion.rs`): a 3 × 2 premultiplied frame with alphas 1, 1, 0.6, 0.3, 0 and 0.85. GPU (`fusion-gpu.test.ts`): a
240 × 120 orthographic view of 32 unlit boxes in seeded colors (30 px squares) over a black sky, `tone_map: none`, the
tint (chain `effects`, order `a0`) and the grade (`a1`) at full resolution; the unfused document sets `fuse: "none"`
on both, the fused one leaves `fuse` at its default.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each vitest name starts `AC<n> #4392.<id>`; each runs one `fusion.rs` test or draws on the GPU.

| ID | Test | What it asserts |
|---|---|---|
| AC1 `#4392.9a2708dd` | `fusion-cpu.test.ts` → `fusion.rs` `ac1_the_chain_over_add_multiply_screen_replace_fuses_into_one_run` | `fusion::runs` over five tints and grades at one resolution in one chain, blends `over`, `add`, `multiply`, `screen`, `replace` in that order, is `[[0, 1, 2, 3, 4]]`; `fusion::fuse` gives a graph that passes the check |
| AC2 `#4392.0cc6bcab` (CPU) | `fusion-cpu.test.ts` → `ac2_each_blend_then_a_second_pass_fused_matches_the_two_passes_unfused_on_the_cpu_reference` | For each of the four blends, tint then grade: `fuse` gives a graph; run on the CPU reference interpreter (`interp::pass`) over the frame and written with its own `outputs.blend` against the frame, every channel of every pixel is within 1 f32 ULP (`f32::EPSILON × max(1, |unfused|)`) of the unfused result: the tint run alone, written with its blend over the frame, then the grade run alone over that |
| AC2 `#4392.0cc6bcab` (GPU) | `fusion-gpu.test.ts` | For each blend, in one `deep-gpu run`: `live` (`report: ["passes"]`) runs the fused document as one pass of `tint` then `grade`; its `pre_tone` (view3d) is within 1/255 of the unfused document's on every channel of every pixel; and the unfused document with that blend differs from the unfused document with `replace` by more than 4/255 on at least half the pixels, so the renderer writes the blend at all |
| AC3 `#4392.906e7a61` | `fusion-cpu.test.ts` → `ac3_every_fused_graph_of_non_replace_passes_is_finite_and_compiles` | For 21 chains (each blend then the grade; each of the 16 ordered pairs of tints with two blends; the AC1 chain), `fuse` gives a graph, `values::verdict` is `Verdict::Proven`, and `deep_effects_render::compile::compile` (check, `emit::pass`, naga with every validation flag) accepts it |
| AC4 `#4392.3f072310` | `fusion-cpu.test.ts` → `ac4_each_non_replace_pass_followed_by_a_pixel_wise_pass_fuses_into_one_run` | The run-count test: for each blend, `fusion::runs` over tint (that blend) then grade is `[[0, 1]]`. Its planted twin must fail it (below) |

## The planted twin

`twins.json` names `joins_replace_only` for AC4: the change's `crates/deep-canvas-effects/src/fusion.rs` with
`joins()` requiring `blend(a) == "replace"` again, as at the base. The twin's lines depend on the implementation's
text, so the implementation adds it as `tests/acceptance/4392/twins/joins_replace_only/lines.json` (the overlay form
`scripts/proof-runs.mjs` lays, `scripts/twins-lint.mjs` keeps), and shows the AC4 and AC1 tests failing under it.
The second half of AC4, every existing `deep-canvas-effects` and `deep-effects-render` test passing unchanged, is
the implementation's run of those crates' tests, not a test here.

## Run at the base

Not run: two waits for the throttle's build grant (30 and 60 minutes) ended with no grant, so nothing was built and
`fusion.rs` has not been compiled. `BASE-FAILURE.txt` gives the failure each test should show at the base, read from
its code, and owes the readings of the first run.

## Readings where the issue leaves a choice

- **The blend equations.** The design names the blends and says a pass's color is premultiplied; the issue says the
  fused steps match "the renderer's hardware blend equations". At the base the renderer writes every pass operator with
  no hardware blend (`runner.rs`, `blend: None`) and the CPU reference applies none, so neither gives the equations.
  The GPU test reads none: it holds the fused pass to the renderer's own unfused output. The CPU test has no unfused
  output of the base's to hold it to, so it writes the unfused result with one fixed-function equation per blend on
  premultiplied color, applied to all four channels (s the pass's output, d what it writes over): `over` s + d(1 − sₐ);
  `add` s + d; `screen` s + d(1 − s); `multiply` s·d + d(1 − sₐ). Over and add are what premultiplied color means;
  screen is its one fixed-function form. Multiply is this job's choice between s·d and s·d + d(1 − sₐ): the latter
  leaves the frame where the pass is transparent, as premultiplied color requires. An implementation that renders
  another multiply disputes it by a redraft.
- **"A chain of four pixel-wise passes using replace, over, add, multiply and screen"** is read as the four non-replace
  passes followed by a replace pass, so each non-replace blend stands as `a` in a `joins(a, b)`.
- **"Within 1 ULP (or 1/255 in 8-bit)"**: 1 f32 ULP at max(1, |value|) on the f64 CPU reference; 1/255 on the GPU's
  `pre_tone` read back as f32, since the renderer's intermediate target's precision isn't named.
- **"Matches the unfused two-pass output on the GPU"** needs the fused document to fuse there and the blend to show:
  the `live` pass report and the 4/255 difference from `replace` guard that the comparison isn't between two
  documents drawn alike for another reason.

## Not asserted, because no criterion says so

Fusing across `blur@1`, across resolutions or across chains; which blend the fused graph writes with (only its
output, written with whatever blend it declares, is compared); the names of the fused graph's steps and inputs.
