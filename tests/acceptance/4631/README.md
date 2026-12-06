# Acceptance tests for #4631: a pass is priced for what it costs before its first pixel

Written first, from issue #4631 (its scope, five acceptance criteria and proof line), the design sections it links
(`docs/canvas-primitives.md#the-cost-model`, `docs/technical-design.md#document-check`) and the base commit
`9ed09eace` ("Merge pull request #4801 …"), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

`AGENTS.md`; `benchmarks/canvas.mjs` (the `costs` workload: the two sizes, the slope with its 0.0001 ns floor, the
passes it measures and the ones it declares); `crates/deep-canvas/costs.json`; `crates/deep-canvas/src/cost.rs`
(`Terms`, `Coefficients::read`, the per-pass charge `ns_per_px × px` in `estimate_by`);
`crates/deep-canvas/src/budget.rs` (`core_view`, 1 ms of GPU); `crates/deep-canvas/src/document/check.rs` (the
`over_budget` issue, whose `ids` are the estimate's top three); `crates/deep-show/src/main.rs` (`run --costs <path>`,
the `costs_refused` and `seal_refused` startup lines); `crates/deep-show/src/query.rs` (`deep_query` `what: cost`,
its `pass` rows and `totals`); `scripts/benchmark.mjs` (`references`); `tests/acceptance/1801/` (the scenario and the
cost query) and `tests/acceptance/3617/` and `855/` (README, `lane.json`).

The base prices a pass by `ns_per_px` alone, reads no `ns_per_pass`, has no way to fit given readings without a GPU,
and seals any coefficients file whose build is optimized.

## The surfaces these tests drive

- **The bench's fit:** `node benchmarks/canvas.mjs costs-fit --readings <file> --out <path> [--planted
  keeps_slope_alone]`. `<file>` is `{"<pass>": {"256": <ns at 256 × 256>, "1024": <ns at 1,024 × 1,024>}}`. It runs no
  build and no GPU: each pass named is fitted from its two readings by the same fit the `costs` workload uses on the
  reference Mac, and written as `{ns_per_px, ns_per_pass}` (with the pass's `bytes_per_px` kept), every other term
  taken from the shipped `crates/deep-canvas/costs.json`, as a whole coefficients file at `<path>`.
  `ns_per_px` is the slope between the two sizes, the floor 0.0001 when under it; `ns_per_pass` is what is left at
  the small size. `--planted keeps_slope_alone` is today's fit: the slope alone, no `ns_per_pass`.
- **The seal of a coefficients file:** `deep-show run --costs <path>`. A file with a pass priced at nothing (a
  `ns_per_px` at the floor, no other GPU term, no `ns_per_pass`) answers one line `{"ok": false, "code":
  "seal_refused" | "costs_refused", …}` naming the pass, and exits non-zero; any other file answers the scenario.
- **The estimate:** a pass's `ns_per_pass` in the coefficients file is charged once per frame for each pass the
  document turns on, beside its pixels, in `deep_query` `what: cost` (its `totals.gpu_ms` and the pass's own row,
  `{pass, gpu_ms}`) and in the check's `over_budget` refusal, whose `ids` (its top three) can name a pass.
- **The planted estimate:** the scenario field `planted: "prices_pixels_alone"`, an estimate that leaves
  `ns_per_pass` out.

The planted pass of AC1 is `effects.glow`; AC2's is `scene3d.output`; the four passes of AC3 and AC4 are
`scene3d.geometry`, `scene3d.object_id`, `scene3d.output` and `scene3d.shadow`, turned on by a scene with a camera,
two boxes and a sun that casts a shadow. AC1's and AC2's written files, and AC5's, take every term they don't set
from the shipped file, so they seal only once the shipped file does (AC5).

## Criteria and tests

| Criterion | Test | Its planted twin |
|---|---|---|
| AC1 | `ac1-flat.test.ts`: 30 µs at both sizes gives an `ns_per_pass` of 30,000 within 1% and `ns_per_px` 0.0001, and the file seals | `--planted keeps_slope_alone` writes no fixed part; the seal refuses its file naming `effects.glow` |
| AC2 | `ac2-sloped.test.ts`: 40 and 100 µs give the slope and 36,000 ns within 1%; the estimate of the pass at 256 × 256 and 1,024 × 1,024 is within 1% of 40 and 100 µs | `--planted keeps_slope_alone` estimates 4 µs at 256 × 256 and fails |
| AC3 | `ac3-estimate.test.ts`: four passes of 25,000 ns estimate 0.1 ms more GPU at 256 × 256 and 1,920 × 1,080 than the same terms without, and each pass's cost row 0.025 ms more | `prices_pixels_alone`, and the base, give equal estimates |
| AC4 | `ac4-refusal.test.ts`: a core view scene whose four passes carry 0.4 ms each before their first pixel is refused with `over_budget`, a pass among its top three | `prices_pixels_alone` presents it |
| AC5 | `tests/acceptance/4631-redraft-ac5/fixed-parts.test.ts`, the blind redraft that replaced `ac5-shipped.test.ts` on the owner's word in #4902: the shipped file comes from a reference Mac's release build, gives each of the 7 measured passes an `ns_per_pass` above 0, and seals with those fixed parts | its twin drops `scene3d.geometry`'s `ns_per_pass` and fails naming it |

AC5's table of both parts on the issue is the implementer's, from the reference Mac's bench run; no test reads it.

## Run them

```sh
npm ci --ignore-scripts         # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH npx vitest run --root tests/acceptance/4631 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4631/tsconfig.json
```

Each file builds `cargo build --locked --bin deep-show --no-default-features --features full` (debug, with
`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0` and `CARGO_TARGET_DIR` defaulting to this checkout's `target/`),
copies the binary to a temporary folder, and fails each test with cargo's error if the build failed. Nothing reads a
GPU or a clock: every check runs on any Mac. Every test writes into its own temporary folder and HOME, and deletes
them; processes stop by their own timeout. `BASE-FAILURE.txt` is the run at the base.
