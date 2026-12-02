# Acceptance tests for #1997: one sRGB curve and a guarded normalize across the canvas, renderer, codec and GPU-layer crates

Written blind from issue #1997 as `gh issue view` returned it on 2026-12-01 (opening paragraph, Scope, five
acceptance criteria, Proof, Oracle), the design sections it links ("Rules every primitive follows", "Numbers
version 0 has to hold"), the oracle file `doneright/oracles/issues/1997.md` and the three.js Quaternion tests it
pins (`three.js-65c4864bb3`, `test/unit/src/math/Quaternion.tests.js`, `slerp` and `normalize/length/lengthSq`), at
base `762da65bf`. No other branch, worktree, pull request or session was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | File (tests) | Planted twin |
|---|---|---|---|
| AC1 | `#1997.ef6987a4` | `ac1-decode.test.mjs` (6): the scene3d sites against the core per code; both branches at 0.04045; the round trip; the codec maps' mip against the core's; golden.rs | `planted_decode_by_plain_2_2_power` in `table/src/lib.rs`, failed at code 1 by name |
| AC2 | `#1997.e253822b` | `ac2-table.test.mjs` (4): the normalize rows; the slerp rows with the three.js cases | `planted_normalize_dividing_by_length`, `planted_slerp_without_sign_alignment` in `table/src/lib.rs` |
| AC3 | `#1997.8a4b28f2` | `ac3-arch-lint.test.mjs` (3): the table's hash on arm64, x86_64 (Rosetta) and wasm32; the lint over these crates against `scripts/known-failures.json` | a `.powf(2.4)` decode appended to `crates/deep-canvas-scene3d/src/sky.rs` in a copy of the tree |
| AC4 | `#1997.027a3102` | `ac4-shadow.test.mjs` (3): the refusal at check; the axis fits; `ac5-picture.test.mjs` (1): no non-finite pixel in the castle's linear target | `planted_fit_with_unguarded_normalize` in `shadow/src/main.rs` |
| AC5 | `#1997.0b9a1ccc` | `ac5-picture.test.mjs` (2): the castle against the merge base | the base castle re-encoded through a plain 2.2 power (`plantedPlainPowerPicture`) |

IDs are `scripts/proof-change.mjs`'s `criterionId` over each criterion's text. `judges.mjs` decides a criterion from
what a probe printed; `drive.mjs` runs cargo, the probes, the lint and `deep-gpu`. Node built-ins only.

## The probes

Three small Rust programs, test tooling only, each outside the workspace (an empty `[workspace]` table):
`table/` (the decode sites, the edge-case table and the AC1/AC2 twins; also a `cdylib` exporting `table_ptr` and
`table_len` for wasm32), `shadow/` (the axis fits, the zero-toward fit, the check refusal, the AC4 twin) and
`codecs/` (`deep_codecs::maps::ready` on 2 × 1 PNGs). `drive.mjs` lays a copy of each under
`target/acceptance-1997/<name>` with its paths pointed at this checkout's crates and the checkout's `Cargo.lock` as
its first lockfile, and builds into `target/acceptance-1997/out` through `scripts/throttle.mjs build --wait 20`.
No crate manifest is edited: no `[[test]]` entry is needed.

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH    # when cargo isn't on PATH
node --test tests/acceptance/1997/ac1-decode.test.mjs
node --test tests/acceptance/1997/ac2-table.test.mjs
node --test tests/acceptance/1997/ac3-arch-lint.test.mjs
node --test tests/acceptance/1997/ac4-shadow.test.mjs
node --test tests/acceptance/1997/ac5-picture.test.mjs
```

`ac3` needs the `x86_64-apple-darwin` and `wasm32-unknown-unknown` targets and Rosetta; `ac5` needs a Mac with a GPU
and builds `deep-gpu` twice (this checkout, and the merge base laid by `git archive` under
`target/acceptance-1997/base-*`). When HEAD is the merge base, ac5 compares the picture with itself.

## Readings

- **R1, which decode sites are reachable.** At the base only the core's `srgb_decode` is public. The scene3d sites are
  read through public entries that decode a code: `sky::parse` (`top: "#cccccc"`, with no `exposure`, so the value
  is divided by the look's exposure, 1) and `light::material` (a `base_color` role). `light.rs`'s and `sky.rs`'s
  private `srgb_decode` already call the core at the base, so these pass there; they hold the fold to that.
  `view3d.rs:559` calls the core inline (the cutaway) and no public call returns its value per code, so it is
  covered by AC5's picture only.
- **R2, golden.rs.** `deep-gpu-layer` is a binary; `golden.rs`'s `srgb_to_linear` feeds the golden call's ΔE
  numbers, not a per-code value. Its test reports BLOCKED, never PASS. Unblock: a public, per-code reach of that
  function (or its fold into the core, #1908).
- **R3, the codec maps.** `maps.rs`'s `to_linear`/`from_linear` are private and f32. They are read through
  `maps::ready(png, Role::BaseColor, None, Blocks::None, false)`: a 2 × 1 PNG's second mip level is
  `from_linear(avg(to_linear))` of its texels, judged against the same average through the core's decode and
  encode rounded to u8 ("after rounding to its own return type"). Codes `[c, c]` and `[c, 255 − c]` for every c.
- **R4, "within 1e-12 from both branches".** Read as: the decode at 0.04045 (the linear branch) and at the next f64
  above it (the power branch) are each within 1e-12 of 0.04045 ÷ 12.92. With the IEC constants the power branch
  gives about 0.0031308073, 2.3e-9 away, so this fails at the base. A fix that makes the branches meet (for example,
  constants that make the curve continuous) passes.
- **R5, the round trip** runs for the core and for each reachable decode site, through the core's `srgb_encode`.
- **R6, "each definition".** The public normalizes at the base: `deep_canvas_scene3d::geom::unit` (3D; returns +Y for
  zero, so it fails at the base), `deep_canvas_drawn::geometry::unit` (2D) and
  `deep_canvas_motion::quat::normalized` (a quaternion). For a quaternion the zero row expects the identity, as
  three.js's normalize does for (0, 0, 0, 0), and `normalized(2, 3, 4, 5)` has length 1 within 1e-15; a quaternion has
  no zero rotation. The slerps are `quat::slerp` and `quat::blend(Arc::Short)`. The private normalizes (`scene.rs`,
  `camera.rs`, `shadow.rs` and others) can't be named from outside; `shadow.rs`'s is read through `light_clip`
  (AC4).
- **R7, q and −q.** q is three.js's (2, 3, 4, 5) normalized. "Returns q within 1e-15" is per component.
  "179° apart" is the identity and a 179° turn about +Y, at t = 0, 0.25, 0.5, 0.75 and 1. The three.js slerp cases
  are judged at three.js's eps, 0.0001.
- **R8, the hash** is SHA-256 over the table probe's whole JSON line (the decode results and every row, each f64 as
  its bit pattern). arm64 is the native `aarch64-apple-darwin` build, x86_64 the `x86_64-apple-darwin` build under
  Rosetta, wasm32 the `cdylib` in Node's WebAssembly with no imports.
- **R9, the lint's reach.** "Reaches the color paths in these crates" is read as: the canvas lint's PASS line names
  each of `deep-canvas`, `deep-canvas-scene3d`, `deep-scene3d-render`, `deep-codecs` and `deep-gpu-layer` as in
  scope, or a finding names a file in it. At the base the last three are outside the scope (no `deep-canvas` prefix,
  and only `deep-canvas` declares `check_kinds`), so this fails there. A finding counts as listed when
  `scripts/known-failures.json` has it under `lint` and an issue under `lintIssues`, keyed as `affected.mjs`'s
  `lintFindings` writes it.
- **R10, the planted lint twin** is a copy of `Cargo.toml`, `Cargo.lock`, `.cargo`, `lint`, `crates`, `vendor` and
  `rust-toolchain.toml` under the system temp folder with a `.powf(2.4)` decode appended to `sky.rs` (its own
  `//!` docs must stay first), linted with `--root`. It must FAIL naming `crates/deep-canvas-scene3d/src/sky.rs:<n>:`,
  n the planted `powf` line.
- **R11, the refusal at check.** No zero-length direction refusal exists at the base, and the issue names no code.
  The direction is made zero at t = 1s by keying the sun's `at/scale/2` 1 → 0 → 1 over 2 s (its −Z turned to zero
  length). The judge accepts any error-severity issue that names the light by `ids` or path and names the time
  `1s` in its path, `what` or `actual`. The check runs in the core sealed with motion and scene3d. If the change
  refuses scale 0 outright, that also names the light, but the time must still be named.
- **R12, the axis fits.** A shadow-casting `light.sun@1` (`shadow: true`) above a box, turned with `at.rot` to shine
  straight down and along +X, −X, +Y, +Z and −Z (down is −Y), fitted with `shadow::light_clip(scene, sun.toward,
  0)`. Each matrix must exist and be finite. `light_clip` with a zero toward must not return a non-finite matrix
  (`None` passes). The twin is a fit with unguarded normalizes and a fixed +Y helper, which is non-finite for the
  sun shining along ±Y, and the judge must name it.
- **R13, "no frame of the fixture".** Read as the castle's frame 0 linear target, each f32 finite. Drawing every
  frame of a 24 s orbit is out of the 30-minute budget; the base suite `422` covers the other sampled frames.
- **R14, the picture.** The castle's frame 0 `final` PNG at its own size, from this checkout's `deep-gpu` and the
  merge base's, compared per RGB channel; alpha is skipped. Listing each changed fixture's hash on the PR is the
  PR's job, not a test's. The planted twin re-encodes the base picture as `encode(c^2.2)`, which moves dark codes by
  more than 1, and the judge must name a pixel.

## At the base

`BASE-FAILURE.txt` holds each file's output from one run at `762da65bf`, home folders written as `~`.
