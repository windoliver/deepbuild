# Acceptance tests for #4387: area-conserving mips on odd sizes

Written blind from issue #4387's body, the design section it links (`docs/canvas-primitives.md#operator-output`, via `node scripts/design-section.mjs --issue 4387`), AGENTS.md's Proof section, technical-design's Dogfooding and wrong-programs rules, and the base commit `f3425feb3` (origin/main). No implementation, branch, PR or comment was read.

At the base:

- `crates/deep-effects-render/src/mips.rs`: `levels([w, h])`, `Mips::new(&deep_gpu::counted::Wgpu)`, `Mips::chain(&d, &tex)`, `Chain::record(&mut encoder)`; level sizes `(w >> k).max(1)`.
- `crates/deep-effects-render/src/mips.wgsl`: a fixed 2x2 box at `p = g.xy * 2`, clamped to the last texel, `s * 0.25`.
- `crates/deep-canvas-effects/src/interp.rs`: `Image { w, h, px }`, `Image::new`, `Image::half` (the same clamped 2x2 box, in f64) and `Image::mips`.

The design text still says "each level a 2 x 2 box of the one above"; the issue changes that for odd axes, and these tests follow the issue.

## Surface

`tool/mips.rs` is a small Rust binary that `helpers.ts` builds with its own manifest and a copy of the tree's `Cargo.lock` under `target/acceptance/4387/mips/` (`node scripts/throttle.mjs build -- cargo build --release --bins`). It depends on `deep-effects-render`, `deep-canvas-effects` and `deep-gpu` by path, so a twin laid over the change reaches it. It takes one JSON request on stdin (`format`, `w`, `h`, optional `texels` as `[r, g, b, a]` per texel, rows top-down, else a fixed hashed pattern; `gpu: false` skips the GPU) and prints:

- `level0`: the texels as stored in the format (bytes and decoded values);
- `gpu`: the adapter, then every level of a texture with `levels([w, h])` mips and STORAGE_BINDING, TEXTURE_BINDING, COPY_SRC and COPY_DST usage, level 0 uploaded, `Mips::new` / `chain` / `record` run, every level copied back (bytes and decoded values); `adapter: null` when there is none;
- `cpu`: `Image::mips` of the stored level-0 values.

A GPU test on a machine with no adapter throws `BLOCKED: needs a GPU adapter (the Mac)`, never passes. The CPU tests (AC2 and AC3 on `Image::mips`) need no GPU, as the issue's Runs on line asks for weight-math tests.

Format choice: AC1, AC2 and AC3 use rgba16float. rgba8unorm cannot hold 5/9 within 1e-3 (the nearest code, 142/255, is 1.3e-3 off), nor most values within 1e-4. In f16, 5/9 rounds within 2.5e-4, 0.3 is stored as 0.30004883 (c is that stored value), and 1/135 sits where the f16 step is 3.8e-6.

## Criteria

| Criterion | ID | Tests | Base result | Proof of a wrong program |
|---|---|---|---|---|
| AC1: 3x3 border fixture, level 1 reads 5/9 within 1e-3; a 2x2-box shader reads 0.0 | `#4387.97d72929` | `ac1-border.test.ts` (GPU) | FAIL: reads 0.0000 | the merge base is the planted 2x2 box |
| AC2: 5x3 constant c, every level reads c within 1e-4 | `#4387.45521b09` | `ac2-constant.test.ts`: GPU chain; CPU reference chain | PASS both (a clamped 2x2 box keeps a constant) | twins `loads-scaled` (GPU), `cpu-weights-short` (CPU) |
| AC3: 15x9 unit impulse at (14, 8): 1x1 reads 1/135 within 1e-4; energy of 7x4, 3x2, 1x1 equals 1.0 within 1e-3 | `#4387.b1016d93` | `ac3-impulse.test.ts`: GPU 1x1; GPU energy; CPU 1x1; CPU energy | FAIL all four: 1x1 reads 0, every energy 0 | the merge base |
| AC4: 64x64 and 16x8: every level's bytes equal the merge base's | `#4387.14fbf528` | `ac4-pow2.test.ts`: 64x64; 16x8 (each in rgba8unorm and rgba16float) | PASS by construction | twin `loads-scaled` |
| AC5: GPU and CPU reference agree within format quantization on 15x9, 3x3 and 16x16 | `#4387.44821037` | `ac5-parity.test.ts`: 15x9 pattern; 3x3 border fixture; 16x16 pattern (each in rgba16float and rgba8unorm) | PASS (both are the same clamped box at the base) | twins `loads-scaled`, `cpu-box-clamped` |

### Readings and ambiguities

- AC3 energy. The issue says "energy summed across every intermediate level (7 x 4, 3 x 2, 1 x 1) equals 1.0". Read literally, a sum over three levels of an area-conserving chain is 3.0, so the reading taken is the one that holds for an exact area-conserving reduction: for each of those levels, the sum of its texels times the level-0 area each texel stands for, `sum(values) * 135 / (w * h)`, equals 1.0 within 1e-3, per channel. With the issue's weights the impulse lands at 28/135 (7x4), 6/135 (3x2) and 1/135 (1x1), each of energy 1.
- AC5 "within format quantization". The GPU stores each level in the format and reduces the stored level, while the CPU reference stays in f64, so the allowed difference at level k is k quantization steps: k * 2^-11 for rgba16float (one f16 step at [0.5, 1)) and k / 255 for rgba8unorm, plus 1e-6. A half-step bound (k * 2^-12) failed at the base on 16x16 (level 2 off by 6.1e-4 against 4.9e-4): this Mac's Metal stores rgba16float with up to one step of error, consistently low, so a half-step bound would test the store's rounding, not the reduction.
- AC4's "the merge base's" bytes are `fixtures/base-<w>x<h>-<format>.bin`, every level of the base's chain end to end, written by this tool at the base commit on an Apple M3 (Metal) from the tool's fixed pattern (rgba8unorm: a hashed byte; rgba16float: a hashed k/1024, exact in f16). They are bytes of this GPU: another adapter could round a level differently and fail AC4 at the base too; then regenerate at the merge base on that machine, never against the change. A second and third run at the base matched them bit for bit.
- AC5's 3x3 case uses AC1's border fixture.

## Twins

Kept as lines (`twins/<name>/lines.json`), each a `find` of a line the base holds once, which the change is expected to keep since the issue's scope names neither line:

- `loads-scaled`: in `mips.rs`, the line that reads `mips.wgsl` also replaces `textureLoad(` with `0.99 * textureLoad(`, whatever the shader's weights: the weights then sum to 0.99. AC2's GPU test, both AC4 tests and every AC5 test fail on it once laid over the fixed change (the 3x3 case because the fixed GPU reads 0.99 * 5/9 while the CPU reads 5/9).
- `cpu-box-clamped`: in `interp.rs`, `Image::mips` takes each level as the base's clamped 2x2 box instead of `Image::half`. Over the fixed change the CPU reads 0 on the 3x3 border and drops the last column and row of 15x9, so AC5's odd cases fail.
- `cpu-weights-short`: in `interp.rs`, `Image::mips` scales each `Image::half` level by 0.99, so AC2's CPU test fails.

Twin runs: `loads-scaled` was laid over a copy of `crates/deep-effects-render` at the base, under `target/acceptance/4387/twin-check/` (not over the change, which doesn't exist yet). AC2's GPU check read 0.2969 and 0.2937 against c = 0.3000; AC4 differed in every level below level 0 (e.g. 64x64 rgba16float level 1: 4,343 of 8,192 bytes); AC5 15x9 and 16x16 were off by 0.0088 to 0.022 against 0.0005 to 0.016 allowed; AC5 3x3 still agreed at the base, where both sides read 0. The two `interp.rs` twins were not run: a copy of `deep-canvas-effects` would mean a second copy of every crate that depends on it. Their `find` line `                .map(Image::half)` is at `interp.rs` line 100 at the base.

## Running

```
npx vitest run tests/acceptance/4387/ac1-border.test.ts tests/acceptance/4387/ac2-constant.test.ts tests/acceptance/4387/ac3-impulse.test.ts tests/acceptance/4387/ac4-pow2.test.ts tests/acceptance/4387/ac5-parity.test.ts
```

Node 24, with an arm64 Rust toolchain first on PATH. The first build is cold, tens of minutes under load; later runs take seconds. `lane.json` keeps the suite alone, sharing the GPU.
