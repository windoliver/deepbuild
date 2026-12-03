# #1997 redraft: the GPU layer's golden decode and the canvas lint over these crates

Blind acceptance tests for two sentences of issue #1997, written from the issue, the design sections it links (Rules every primitive follows; Numbers version 0 has to hold) and the base commit 762da65bf. "These crates" are the issue's: deep-canvas, deep-canvas-scene3d, deep-scene3d-render, deep-codecs and deep-gpu-layer.

## Run

```
node --test tests/acceptance/1997-redraft-golden-lint/
```

Every cargo build and every canvas lint run goes through `scripts/throttle.mjs build --wait 30`, with `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, rustup's cargo first on PATH and `CARGO_TARGET_DIR` set to this checkout's `target/`. No Cargo.toml needs a `[[test]]` entry. See `lane.json` for why the folder runs alone.

## Tests

### golden-decode.test.mjs: criterion 1 (`#1997.ef6987a4`), for `crates/deep-gpu-layer/src/golden.rs`

"Each sRGB decode in these crates returns the core's value for all 256 codes, bit for bit after rounding to its own return type."

The decode in golden.rs is private (`srgb_to_linear`, called by `filtered_lab` and `features` on each pixel channel `p[c]`), and deep-gpu-layer is a binary with no library target. No cargo test target, `deep-gpu` call or output carries its value for one code: the `golden` call's FLIP numbers are pooled over a whole image. So the test reads the decode as written in golden.rs at test time:

- It finds every per-channel decode of a pixel (`.map(|c| …)` whose expression reads `p[c]`), names the functions it sits in, and copies in the golden.rs functions that expression calls (and what they call), plus golden.rs's `use` lines for std, core and deep_canvas.
- It builds a scratch binary beside the real `crates/deep-canvas` (offline, against this checkout's Cargo.lock) that runs each such expression for codes 0 to 255 with `p = [code; 4]`, and compares the value with `deep_canvas::color::srgb_decode(code / 255)`. The comparison is bit for bit after rounding the core's f64 to the decode's own return type (f64 here; f32 when a decode returns f32).
- It fails naming the function, the expression and each code that differs, the first one first. It is BLOCKED, never PASS, when golden.rs holds no such decode or the copied decode does not build beside deep-canvas, for example after a fix that makes golden.rs call a core function the harness can't reach.

What the copy proves: the expression the file holds computes this value, with the same helper functions. What it does not prove: that the binary's build calls the expression the same way. The decode has no other surface at base.

Base: **FAIL**. 34 of 256 codes differ in their last bit. The first is code 17: golden.rs gives 0.005605391624202723 and the core gives 0.005605391624202722 (golden.rs calls std's `powf`, the core calls `ops::pow` on pinned libm).

Twin `golden-decodes-by-plain-2-2` sets `srgb_to_linear` to `v.powf(2.2)`. The test fails with 254 of 256 codes differing. The first is `filtered_lab and features (srgb_to_linear(…)) … at code 1: 5.077051900661759e-6, the core's 0.0003035269835488375`.

### lint-findings.test.mjs: criterion 3 (`#1997.8a4b28f2`), the lint sentence

"The lint's findings for these crates are zero or each is listed in `scripts/known-failures.json` with an issue."

- The test runs `node scripts/canvas-lint.mjs --root <this checkout>` once. It keeps each `FAIL canvas-lint:` line whose finding belongs to one of the five crates: the line names a `crates/<crate>/` path, or it starts with the crate's name (for example "deep-canvas-scene3d compiles …").
- Findings in other crates don't count. The sentence speaks of "the lint's findings for these crates" only. At base the lint also fails on `deep-canvas-marks depends on unicase 2.10.0, which lint/canvas/crates.json doesn't list`, and the test neither requires nor forbids that line.
- "Listed with an issue" is read as the lint lane reads the baseline (`scripts/affected.mjs` `lintFindings` and `classify`). A finding's key is `canvas-lint: <message>` with each `file.rs:line:col` cut to `file.rs`. The key must be listed under `lint` in `scripts/known-failures.json` as many times as it occurs, and its `lintIssues` note must end `(#<issue>, added <YYYY-MM-DD>)`, as `scripts/known-failures-check.mjs` requires. Whether that issue is open and dated within 14 days is the known-failures check's job, not this test's.
- It is BLOCKED when the lint prints a BLOCKED or INVALID line, or prints nothing.

Base: **FAIL**. 6 findings in deep-canvas-scene3d are not listed:
- two `std::collections::HashMap` uses at `crates/deep-canvas-scene3d/src/builders.rs:429`;
- four "compiles ../../tests/acceptance/2142/<file>.rs as a target's root" lines.

None of these is a color path. The sentence still counts them as findings for these crates, so a fix that leaves them has to list each one with an issue.

Twin `sky-decodes-by-platform-power` puts the platform-power curve back into `crates/deep-canvas-scene3d/src/sky.rs`'s `srgb_decode`. The test fails with 7 findings, among them `crates/deep-canvas-scene3d/src/sky.rs:125:31 use of a disallowed method f64::powf`. That finding stays unlisted even once the base's six are listed.

### lint-reach.test.mjs: criterion 3 (`#1997.8a4b28f2`), with the Scope line

"The canvas lint reaches the color paths in these crates: a platform power in one is a finding."

- The test copies the checkout (no `.git`, `target` or `node_modules`) to a temporary folder.
- For each crate in turn, it appends `pub fn planted_platform_decode(c: f64) -> f64 { ((c + 0.055) / 1.055).powf(2.4) }` to one file of that crate's color code, runs the canvas lint with `--root <copy>`, and then restores the file. The files are:
  - `crates/deep-canvas/src/color.rs`
  - `crates/deep-canvas-scene3d/src/sky.rs`
  - `crates/deep-scene3d-render/src/backdrop.rs`
  - `crates/deep-codecs/src/maps.rs`
  - `crates/deep-gpu-layer/src/golden.rs`
- It passes when every plant gives a FAIL line at the planted `file:line` that names `powf`. It fails naming each crate where the lint was silent, with the lint's lines for that file.
- It is BLOCKED when the lint can't run.

One plant per run, so a finding in one crate can't hide another crate's: the lint's clippy findings are compile errors, and they stop dependents from being checked.

Base: **FAIL**. The lint finds the plants in deep-canvas (`color.rs:370:27`) and deep-canvas-scene3d (`sky.rs:442:27`). It is silent on deep-scene3d-render (`backdrop.rs:350`), deep-codecs (`maps.rs:391`) and deep-gpu-layer (`golden.rs:647`), which are outside its scope at base (the canvas prefix, plus the closure of crates that register a check kind).

Twin `lint-skips-disallowed-methods` makes `scripts/canvas-lint.mjs` blind to a platform power in two places: it drops `clippy::disallowed_methods` from the lint's forced lints, and it removes the `scanColor(colored);` call, so the lint no longer scans the color crates for sRGB curves. At base, where only the first edit applied, the test failed and named all five crates with "no line names the file".

## Twins

`twins.json` maps each criterion to its twins, and each `twins/<name>/lines.json` holds the twin's wrong lines (find/wrong over one source file):

| Criterion | Twin | File | Test it fails |
|---|---|---|---|
| `#1997.ef6987a4` | `golden-decodes-by-plain-2-2` | `crates/deep-gpu-layer/src/golden.rs` | golden-decode.test.mjs |
| `#1997.8a4b28f2` | `lint-skips-disallowed-methods` | `scripts/canvas-lint.mjs` | lint-reach.test.mjs |
| `#1997.8a4b28f2` | `sky-decodes-by-platform-power` | `crates/deep-canvas-scene3d/src/sky.rs` | lint-findings.test.mjs |

Each twin was laid over a copy of the base and run once. `BASE-FAILURE.txt` holds each test's output from one run at base, and each twin's failure.

## Not covered here

The rest of criterion 1 (the 0.04045 branch values, the encode round trip, and the other crates' decodes), the table hash on three architectures, and the planted scene-source decode "naming the file and line" belong to other drafts.
