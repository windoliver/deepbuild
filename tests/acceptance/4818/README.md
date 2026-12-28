# Acceptance tests for #4818: a pass's time a pixel is measured at the size it is charged at

Written first, from issue #4818 (its title, body, scope, four acceptance criteria and proof line), the design
sections it links (canvas primitives: The cost model; technical design: Numbers version 0 has to hold) and base
commit `2d3d772a4` ("Merge pull request #4831 …"), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

What was read at the base: AGENTS.md; `crates/deep-canvas/src/cost.rs` (`Terms`, `Coefficients::read`, and
`estimate_by`, which charges each pass `ns_per_px * px` at any size); `crates/deep-canvas/costs.json` (the shipped
terms, written on a Mac15,7); `crates/deep-canvas/src/document/check.rs` (`budget_check`: a document over its class
is `over_budget`, its `ids` the top three items by `Estimate::top`, which holds no pass); `crates/deep-show/src/main.rs`
(`deep-show run --costs <path>` reads a coefficients file into the sealed set) and `src/query.rs` (`deep_query` with
`what: 'cost'` returns a row per pass, `{pass, gpu_ms, …}`); `benchmarks/canvas.mjs` (`workloads.costs`: the pass
fit between 256 and 1,024 px square, `PASS_BYTES`, `EFFECT_BYTES`, `--write`); `scripts/benchmark.mjs` (the
reference Macs); `tests/acceptance/4630/`, `1801/` and `1831/` for layout and call shapes.

What the base does and these tests don't credit: a pass has one `ns_per_px`, fitted by a line through 256² and 1,024²
px, both under 17 MB of traffic in a 16-byte format; the estimate multiplies it by the frame's pixels at any size; a
refusal names items only.

## The surface under test

The issue names the bench, its written terms, the traffic between them and the estimate, but no call or field. Every
name below that the issue or design doesn't give is this job's choice; the implementer builds exactly these, or a
dispute goes to a blind redraft.

- `benchmarks/pass-terms.mjs`, the bench's own fit, which `node benchmarks/canvas.mjs costs` uses, exports
  - `PASS_SIZES`: the `[width, height]` sizes the bench times each pass at, the full display among them;
  - `passTerms({pass, rw_bytes_per_px, readings: [{size: [w, h], ns}]})`: the pass's entry as the bench writes it
    into `crates/deep-canvas/costs.json`: `{rw_bytes_per_px, us_per_mb, step_mb, us_per_mb_above}`, where a pass
    moves `w * h * rw_bytes_per_px / 1e6` MB a frame, `us_per_mb` is its time a megabyte under `step_mb` and
    `us_per_mb_above` at and above it.
- The cost model reads those four fields of a pass in a coefficients file and charges the pass the term of the side
  its own traffic falls on: `traffic_mb * us_per_mb` (or `us_per_mb_above`) µs.
- An `over_budget` refusal names a pass among its top three contributors by its pass name, in its `ids` or its
  `what`.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node --test --test-concurrency=1 tests/acceptance/4818/*.test.mjs
```

- `fit.test.mjs` (#4818.b4290028) plants a pass, `scene3d.output` at 16 bytes a pixel read and written, that reads
  0.84 µs a megabyte under 40 MB and 1.70 above, at each of `PASS_SIZES`, and asks `passTerms` for its terms: both
  within 5%, the step above 1,920 × 1,080's 33.2 MB and at most 3,456 × 2,234's 123.5 MB. Pure JavaScript, any machine.
- `estimate.test.mjs` (#4818.7e9b9ba8) writes those fitted terms into a copy of the shipped costs, runs
  `deep-show run --costs <copy>` with a showpiece of four boxes at 1,920 × 1,080 and at 3,456 × 2,234, and reads
  `scene3d.output`'s `gpu_ms` from `deep_query` `cost`: each within 5% of 0.0279 ms and 0.2100 ms. It prints both.
- `refusal.test.mjs` (#4818.f27d7da6) gives `scene3d.output` 60 µs a megabyte under 40 MB and 120 above: 7.4 ms at
  full display by the smaller term, which fits the showpiece's 10 ms, and 14.8 ms by the larger, which doesn't. The
  showpiece at 3,456 × 2,234 is `over_budget` past its GPU cap, naming `scene3d.output`.
- `shipped.test.mjs` (#4818.18da8079) reads `crates/deep-canvas/costs.json`: a reference Mac's fingerprint, and each
  pass the bench measures at the base (`scene3d.geometry`, `scene3d.output` and the five `effects.*` passes) with all
  four fields; it prints the table for the issue. Then, on a reference Mac only (Mac15,7, Mac15,12, Mac17,10, Mac18,1),
  it builds `deep-gpu` and a release `deep-show` through `sh scripts/lease`, runs `node benchmarks/canvas.mjs costs`
  (no `--write`) and requires the same four fields for each of those passes in its report, printing that table too.
  Anywhere else it fails `INCONCLUSIVE: not a reference Mac …; this is not a pass`, never a pass.

`estimate.test.mjs` and `refusal.test.mjs` each build `sh scripts/lease cargo build --locked --bin deep-show` once
(`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, into `target/` or `CARGO_TARGET_DIR`) and copy the binary into a
temporary folder. `lane.json` runs the folder alone.

## Planted twins (twins.json)

The implementer keeps each as `twins/<name>/lines.json` over the change.

- `bench_fits_one_line`: `passTerms` fits one line through every reading and writes one term, no `us_per_mb_above`
  and no `step_mb`. `fit.test.mjs` fails naming `scene3d.output`; `estimate.test.mjs` fails at full display.
- `estimate_charges_term_under_step`: the cost model charges `us_per_mb` at every traffic. `estimate.test.mjs` fails
  at 3,456 × 2,234, under by about half; `refusal.test.mjs` fails, the showpiece fitting at 7.8 ms.
- `ships_one_side`: `costs.json` as the base ships it, one `ns_per_px` a pass. `shipped.test.mjs` fails.

`BASE-FAILURE.txt` is the run at the base. `fit.test.mjs`, `shipped.test.mjs` and `refusal.test.mjs` ran there and
failed for the expected reasons: no `benchmarks/pass-terms.mjs`; a shipped `costs.json` with one `ns_per_px` a pass;
a showpiece presented with no issue. `estimate.test.mjs` was not run at the base. Two tries got no build grant while
the shared sccache server was stalled, and no third try was made. It would fail at the same missing import as
`fit.test.mjs`.
