# Acceptance tests for #4454: one zune-* codec facade in place of image@0.25, and SIMD linear-light levels in deep-images

Written from issue #4454 (its opening, Scope, four acceptance criteria and Proof line), the design sections it links
(technical design: Numbers version 0 has to hold, with Every task carries its own budgets and The reference Macs;
canvas primitives: Image `image@1`, Material: texture maps' "whatever gamma or ICC profile its image file carries")
and base commit `813bf1947` (origin/main), by a job that never saw an implementation. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-images/src/{lib,level,source}.rs` (`Images::{new, configure, size, wait}`,
`Key`, `Plant::named`, `Store::memory`/`hold`, `reduce`, `level_size`, `Level::sha256`), `crates/deep-codecs/src/maps.rs`
(#423's planted `applies_image_gamma`, applied there), the seven crates' `Cargo.toml`, the workspace `Cargo.toml`,
`tests/acceptance/1486/` (its pictures and `judgeLimit`, imported), `423/`, `4389/`, `2700/` (a probe outside the
workspace), `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs`.

## Run them

```sh
npm ci                         # once, if node_modules is missing
PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4454 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4454/tsconfig.json
```

`probe/` is one small Rust program outside the workspace (its own empty `[workspace]` table) that reaches
deep-images only through its public entry. `helpers.ts` builds it twice in release into `target/acceptance-4454/`:
once against this checkout's `crates/deep-images`, and once against the merge base's (`git merge-base HEAD
origin/main`), whose `crates/deep-images`, `crates/deep-canvas`, the one schema deep-canvas includes and `Cargo.lock` are
unpacked there by `git archive`. The 1,000 grid pictures are #1486's (`helpers.ts`'s `picture`, `jpeg` and `pngRgb`:
1024 × 640, even n a baseline JPEG, odd n an 8-bit RGB PNG), made once into `target/acceptance-4454/pictures`. Each
picture is held in a `Store::memory()`, so no disk read is timed. Nothing needs the GPU. `lane.json` says the folder
runs alone and `speed.test.ts` is timed.

## Criteria to tests

Each criterion's ID is `#4454.<first 8 hex of the SHA-256 of its "- [ ]" text, trimmed, white space collapsed>`. Each
test's name starts with it.

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| AC1 `#4454.7198374d`, the time | `speed.test.ts` | `probe bench`: for each of the 1,000 pictures a fresh `Images::new(BUDGET, ENTRIES)`, `size`, `wait` for level 0 (the decode), then `reduce` to levels 1 … 10 (the full pyramid to 1 × 1); the wall time of all 1,000, ms | One warm-up run of each side, then five rounds, each running the merge base and the change, alternating which goes first. Limit: half the merge base's p50. The change's five runs are judged by #1486's `judgeLimit`: PASS when all five are within the limit, FAIL when all five are over it by more than the margin, otherwise INCONCLUSIVE, and INCONCLUSIVE off a reference Mac, off mains power, or when the load is above the core count (then skipped, with the readings). Wrong programs: the base (1×), a facade no faster, a scalar reduction |
| AC1, the pixels | `parity.test.ts` | `probe levels`: every level 0 … 10 of each picture made by `Images::wait`, with its `Level::sha256` and RGBA | For all 1,000 pictures (11,000 levels), each level is the merge base's size, every channel within 1 LSB of the merge base's, and a level whose bytes equal the merge base's carries the same `Level::sha256`. Wrong programs: a decoder off by more than 1 (JPEG IDCT, chroma upsampling), a reduction that leaves linear light or the f64 sums' bounds, a changed hash form |
| AC2 `#4454.33828eb2` | `planted.test.ts`, the shipped decoder | `probe levels` | A 64 × 64 RGB gradient PNG and the same PNG with a `gAMA` chunk of 1.0 make the same levels within 1 code, and a 64 × 64 black and white checker reduces at every level 1 … 6 to within 1 code of 188, the sRGB code of 0.5 in linear light |
| AC2, the plants | `planted.test.ts`, two tests | `probe levels … applies_image_gamma`, `… skips_linear_light` | The same two checks: `applies_image_gamma` fails naming `gAMA applied`, `skips_linear_light` fails naming `linear light skipped` |
| AC3 `#4454.d6fce886` | `dependencies.test.ts` | `cargo metadata --no-deps --format-version 1 --locked` | No workspace member has a dependency of any kind (normal, dev, build) on any target named `image` |
| AC4 `#4454.1caf73dc` | none here | the existing suites | Proven by running the existing tests of the six crates unchanged and `node scripts/affected.mjs` (the issue's Proof), not by a new test |

## Surfaces the implementation must give

- `deep_images::{Images, Key, Plant, Store, level_size, reduce, BUDGET, ENTRIES}` as at the base: `Images::new`,
  `configure(budget, entries, plant)`, `size(&Store, &hash)`, `wait(&Arc<Store>, Key)`, `Store::memory()`,
  `Store::hold(bytes)`, `Level::{size, rgba, sha256}`, `Key { hash, crop, flip, level, frame }`.
- Two names `Plant::named` takes, each a wrong program reachable only by `configure`:
  - `applies_image_gamma`: the decoder applies a PNG's `gAMA`, as #423's planted name of the same name does in
    deep-codecs (stored^(1 ÷ (gAMA × 2.2))), so a PNG tagged 1.0 decodes brighter.
  - `skips_linear_light`: the 2 × 2 reduction averages the stored sRGB codes, not linear light.

## Readings where the issue leaves a choice (mine)

- **"Fails the #423 and #1486 tests".** #423's gAMA test renders Khronos TextureEncodingTest through deep-gpu, which
  needs the network and Metal and a planted name in deep-gpu-layer's own table; #1486's suites don't test linear light
  ("Not tested, because no criterion asks"). I read the criterion as the checks those suites stand for, made of
  deep-images through its public entry: #423 AC4's "decodes as stored, whatever gamma" and #1486's "a box reduction
  … in linear light". The plants are `Plant` names, as #1485, #1486 and #1488's are, with #423's name reused for the
  gAMA one. Running #423 and #1486 under the plants as well is left to the change's run.
- **"Decodes and builds full mip pyramids"** is level 0 decoded through `Images::wait`, then `reduce` to every level
  down to 1 × 1. `wait` for the levels above 0 would decode each again (no source kept for a whole picture), so the
  time would mostly be decoding.
- **"At least 2x faster p50"** is the change's five runs judged against half the merge base's median of five, as the
  design judges a limit. The merge base side is built from the merge base's own sources and timed in the same rounds.
  The cost of the probe's own memory store is in both sides.
- **"Within 0–1 LSB"** is per channel, on every level. "Where the output is byte-exact" is read per level.
- **"Workspace crate"** is a `cargo metadata` workspace member. At the base that lists nine crates on `image`, not the
  issue's seven: `deep-effects-render` and `deep-groups-render` too. The criterion says "no workspace crate", so all
  nine count. The probe here and the other acceptance probes with
  their own `[workspace]` aren't members, and `vendor/` is excluded.

## Not asserted

The decode alone without levels; `zune-*` and `png` as the crates the facade uses, or the `png` encoder only where
something encodes (no criterion names it); the NEON or AVX2 path by name; an x86_64 run; the `resvg` and gpui copies
(#4375, #4382).

## The base run

`BASE-FAILURE.txt` is this suite run at `813bf1947` on 2026-12-03, in this worktree with only this folder added.
