# #1997 criterion 3, first sentence, blind redraft (ac3-b): the edge-case table hashes the same on three architectures

`#1997.8a4b28f2`: "The table's results hash the same on arm64, x86_64 and wasm32." Only this sentence is drafted
here. The canvas lint parts of the criterion are not.

Written by a fresh run of the blind acceptance job. It read only the issue, `node scripts/design-section.mjs --issue
1997` (Rules every primitive follows; Numbers version 0 has to hold), `AGENTS.md`, the oracle page (no upstream test
for this criterion) and the repo at base `762da65bf`.

## Run

```
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
node --test tests/acceptance/1997-redraft-ac3-b/ac3-table-hash.test.mjs
```

The test needs an arm64 Mac with Rosetta 2, plus the pinned toolchain's `aarch64-apple-darwin`, `x86_64-apple-darwin`
and `wasm32-unknown-unknown` targets. Without them it fails as `INCONCLUSIVE`. It never passes in that case.

## Test

`ac3-table-hash.test.mjs`: "the edge-case table's results hash the same on arm64, x86_64 under Rosetta 2 and wasm32 in
Node's engine".

- Surface: `probe/`, a Rust crate outside the workspace (empty `[workspace]`). It calls only public functions of the
  crates under test:
  - `deep_canvas::color::{srgb_decode, srgb_encode}`
  - `deep_canvas_marks::finish::{srgb_decode, srgb_encode}`
  - `deep_canvas_motion::quat::{normalized, slerp, dot, IDENTITY}`
  - `deep_canvas_scene3d::geom::unit`
- Build: `lib.mjs` copies the probe to `target/acceptance-1997-redraft-ac3-b/probe`, with paths rewritten and the
  workspace `Cargo.lock` as its lockfile. It then runs one `cargo build --release` for all three targets through
  `node scripts/throttle.mjs build --wait 60 --`, with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`. "No grant" is
  reported as `INCONCLUSIVE`, and a failed build as `BLOCKED`.
- Run:
  - arm64: the native binary.
  - x86_64: the same binary built for x86_64, run with `arch -x86_64` under Rosetta 2. It counts as emulated, as the
    design's Platforms section allows.
  - wasm32: the cdylib, instantiated in Node's WebAssembly engine with no imports. Its exports `table_ptr` and
    `table_len` give the table's text.
- Assertions:
  - The arm64 table has 276 rows, including the named rows for zero vectors, q and −q, the 179° rotation, 0.04045 and
    code 255.
  - The SHA-256 of the x86_64 table and of the wasm32 table each equal the arm64 one. On a mismatch the message names
    the first differing row.

## Readings chosen

- **The table** is this job's own, since no unified edge-case table exists at the base. It has one row per input, in
  order, and each row is a name followed by its result values:
  - normalize of the zero vector (`quat::normalized`, `geom::unit`)
  - slerp of q to −q at t = 0, 0.25, 0.5 and 1, for two rotations
  - slerp between rotations 179° apart at t = 0.25, 0.5 and 0.75, for three pairs. Each row carries the result and its
    length.
  - decode of 0.04045 through both public decodes, with 0.04045 ÷ 12.92
  - for each of the 256 codes: the core's decode and the marks finish's decode, then encode of each
- **What the hash covers:** the table's results, meaning the values its rows produce. It does not cover pass or fail
  verdicts.
  - Each finite value is written as its exact 64-bit pattern in hex, so the hash checks bit-for-bit sameness.
  - A non-finite value is written by class: `nan`, `+inf` or `-inf`. NaN's sign and payload bits are never hashed.
    Measured here, `0.0/0.0` gives `7ff8000000000000` on arm64 and `fff8000000000000` on x86_64, so raw bits would
    make a NaN row differ by machine. Whether a row should be non-finite at all is criterion 2's check, not this
    one's.
- **Definitions reached:** only the public ones listed above. The other copies are private or out of reach: the
  shadow fit's `normalize`, `deep-codecs` `maps.rs` `to_linear` (f32 `powf`), `deep-gpu-layer`'s `srgb_to_linear`
  (that crate has no lib target), and the normalizes in `scene.rs` and `camera.rs`. A probe can't call any of them, so
  this test does not prove them. The work can add rows for them once they are public or folded (#1908).
- **x86_64 is Rosetta 2 on the reference Mac**, recorded as emulated.

## Planted wrong program

`twins.json` maps `#1997.8a4b28f2` to `core-decode-platform-power`, a `lines.json` twin. It changes the core's
`srgb_decode` in `crates/deep-canvas/src/color.rs` to the platform's `powf`. Run at the base, the test fails: wasm32's
hash differs from arm64's, and the message names the first differing row, `srgb code=17` (output in
`BASE-FAILURE.txt`).

An unguarded `quat::normalized`, which divides by a zero length, still hashes the same on all three. Its row reads
`nan` everywhere, which is what the chosen NaN encoding does. Criterion 2's twin catches that program.

## Probe dependencies

These are for `scripts/repo-rules.json` `deps`, under `tests/acceptance/1997-redraft-ac3-b/probe/Cargo.toml`. All are
test-only path dependencies, and the probe adds no registry crate:

- `deep-canvas` (`* path=../../../../crates/deep-canvas`): the core's sRGB curve and pinned ops
- `deep-canvas-marks` (`* path=../../../../crates/deep-canvas-marks`): `finish::srgb_decode` and `srgb_encode`
- `deep-canvas-motion` (`* path=../../../../crates/deep-canvas-motion`): `quat::normalized` and `slerp`
- `deep-canvas-scene3d` (`* path=../../../../crates/deep-canvas-scene3d`): `geom::unit`

`node scripts/repo-rules.mjs` at the base names no finding in this folder.
