# #1997: the GPU layer's golden decode, and the canvas lint over these crates (redraft b)

Blind acceptance tests for two sentences of issue #1997, written from the issue, the design sections it links and the source at base `762da65bf`. "These crates" are the issue's five: deep-canvas, deep-canvas-scene3d, deep-scene3d-render, deep-codecs and deep-gpu-layer. No upstream oracle test covers criteria 1 or 3 (the oracle page says "no upstream test" for both).

## Run

```
node --test tests/acceptance/1997-redraft-golden-lint-b/golden-decode.test.mjs
node --test tests/acceptance/1997-redraft-golden-lint-b/lint-findings.test.mjs
node --test tests/acceptance/1997-redraft-golden-lint-b/lint-reach.test.mjs
```

Every cargo step runs under `scripts/throttle.mjs build --wait 30` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`. If no grant comes within 30 minutes, a test fails with `INCONCLUSIVE`. If cargo or the throttle can't run, it fails with `BLOCKED`. Neither case is ever a pass. No Cargo manifest needs an edit: the tests are node files.

## Criterion 1 (`#1997.ef6987a4`), applied to `crates/deep-gpu-layer/src/golden.rs`

Sentence: "Each sRGB decode in these crates returns the core's value for all 256 codes, bit for bit after rounding to its own return type."

**The surface.** golden.rs decodes each pixel's code through a private `fn srgb_to_linear(v: f64) -> f64`, which feeds the FLIP oracle. That function is private to the `deep-gpu` binary, and no call of the binary prints its value. A `golden` call returns only the pooled FLIP numbers, and it needs a hardware GPU, a blessed golden and a matching fingerprint. So the smallest real surface is the function's own source:

- The test finds, in golden.rs with comments and strings blanked, the one function applied to a pixel code (`<f>(f64::from(p[c]) / 255.0)`).
- If `<f>` is defined in golden.rs, the test takes its text exactly as written there. If the code calls the core or another crate's function instead, it calls that path directly, with golden.rs's own `use deep_canvas…` lines.
- It builds that text in a scratch crate that depends on this checkout's `crates/deep-canvas`, with the workspace's `Cargo.lock` and toolchain.
- For each code 0–255 the harness prints `<f>(c / 255)` and `deep_canvas::color::srgb_decode(c / 255) as <its return type>` as raw bits.

**Read as:** all 256 bit patterns equal. The failure names the function, the first differing code with both bit patterns, and every code that differs.

**Base:** fails. `srgb_to_linear` differs from the core at 34 codes, first at code 17 (`3f76f5addb50c915` against `3f76f5addb50c914`), because golden.rs uses `f64::powf` and the core uses its pinned `ops::pow`.

**Twin `golden-plain-gamma`:** golden.rs's decode becomes `v.powf(2.2)`. The test fails at code 1 (`3ed54b71665fd808` against `3f33e45677c176f7`, 254 of 256 codes differ), naming `srgb_to_linear` and the code, as the criterion's own planted program says.

## Criterion 3 (`#1997.8a4b28f2`): the lint's sentence and the Scope's reach line

Sentences:

- "the lint's findings for these crates are zero or each is listed in `scripts/known-failures.json` with an issue"
- (Scope) "The canvas lint reaches the color paths in these crates: a platform power in one is a finding"

### `lint-findings.test.mjs`

Runs `node scripts/canvas-lint.mjs --root <this checkout>` once and reads its `FAIL`/`INVALID`/`BLOCKED`/`PASS` lines.

- **Which findings count.** A finding is a crate's when its path is under `crates/<crate>/`, or when the message names the crate first (as in `deep-canvas-scene3d compiles …`). Other crates' findings are not "for these crates", and the sentence says nothing about them. They don't fail this test: at base, `deep-canvas-marks depends on unicase …` and `crates/deep-canvas-effects/src/fx.rs …` are left out.
- **One exception.** A clippy finding is a compile error, and the lint itself says such an error "hides its dependents' [findings] until it's fixed". So an other-crate clippy finding in a path crate that one of these crates depends on means the lint never read these crates past that point. That case fails as `INCONCLUSIVE`, naming the crate, and never passes. A `BLOCKED` or `INVALID` line from the lint fails the same way.
- **"Listed with an issue".** The finding's key is the one `scripts/affected.mjs` `lintFindings` writes (`canvas-lint: <message>` with `:line:col` dropped). It counts as listed when `known-failures.json`'s `lint` holds that key at a count at least as high as the occurrences, and `lintIssues[key]` ends in `(#<n>, added <date>)`, the form `scripts/known-failures-check.mjs` reads.

**Base:** fails. Six findings in deep-canvas-scene3d are unlisted: two `HashMap` uses in `builders.rs:429`, and four `[[test]]` roots under `tests/acceptance/2142/`.

**Twin `sky-platform-power`:** `deep-canvas-scene3d/src/sky.rs`'s decode becomes the inline curve through `f64::powf`. A seventh unlisted finding appears, `crates/deep-canvas-scene3d/src/sky.rs:125:31 … f64::powf`, and the failure names it.

### `lint-reach.test.mjs`

Reads the Scope line. It makes a copy of the checkout without `target`, `.git` or `node_modules`. For each of the five crates in turn, it appends a function decoding through `((v + 0.055) / 1.055).powf(2.4)` to that crate's color file:

| Crate | Color file |
|---|---|
| deep-gpu-layer | `src/golden.rs` |
| deep-scene3d-render | `src/backdrop.rs` |
| deep-codecs | `src/maps.rs` |
| deep-canvas-scene3d | `src/light.rs` |
| deep-canvas | `src/color.rs` |

It runs the lint on the copy and restores the file. Each plant must come back as a `FAIL` naming that file and the plant's line with `powf`.

**Base:** fails for deep-gpu-layer, deep-scene3d-render and deep-codecs. The lint's scope is the `deep-canvas*` crates plus those with `check_kinds`, and none of those three is in it, so their color paths are not reached. deep-canvas and deep-canvas-scene3d are reached.

**Twin `lint-skips-scene3d`:** `scripts/canvas-lint.mjs` skips deep-canvas-scene3d in its sRGB curve scan (`scanColor`) and drops clippy findings under `crates/deep-canvas-scene3d/`. deep-canvas-scene3d then joins the list of unreached crates.

## Files

- `helpers.mjs`: the throttled runner, the lint's line parser and the finding key.
- `twins.json` and `twins/<name>/lines.json`: each twin's wrong lines over one source file.
- `BASE-FAILURE.txt`: one run of each test at base, and one run of each twin.

## Left open

- The plant in `lint-reach` is appended to the end of each file. That does not test the files' existing decodes; `lint-findings` sees those.
- These tests do not check the lint's output on wasm32 or x86_64.
