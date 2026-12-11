# #429 blind redraft: the release calibration run (`#429.b460869b`)

Criterion: the release preflight's calibration run times every shipped operator and the fixture graphs, each in its own pass over five runs after warm-up on the reference Mac, and passes only when each estimate is within 25% of its measured 95th percentile; a release whose run fails ships no composed graph; a planted op table with the noise octave weight halved fails the run, naming each graph that uses noise.

## Surfaces

- `deep-gpu run` (crates/deep-gpu-layer), one scenario on stdin:
  - `{"call": "operators"}`: the shipped operators, each with its `noise` flag.
  - `{"call": "calibrate"}`: the calibration run. Its reply carries `result` (`PASS` or `FAIL`), `composed` (`ships` or `held`), one row per graph in `graphs` (`name`, `origin`, `costed_by`, `estimate_ns`, `measured_ns`, `p95_ns` per timed run, `own_pass`, `warmup`, `uses_noise`) and `outside`, the graphs past the bound.
  - `{"call": "calibrate", "recorded": [...]}`: the same verdict over recorded pass intervals, with no GPU timing.
  - `--planted noise_weight_halved`: the product's planted op table with the noise octave weight halved.
- `scripts/benchmark.mjs` (`fingerprint`, `idleMark`, `idleSince`, `GPU_OTHERS_LINE`) and `scripts/throttle.mjs` (`gpuMark`, `gpuOthersSince`): the machine, its load and other processes' GPU use over the run.
- `crates/deep-show/reference-macs.json`: the reference Mac models, read at run time.

## Tests

- `calibration.test.ts` (timed): every shipped operator and at least one fixture graph has a row timed in its own pass after warm-up with five p95 readings; the verdict follows the 25% bound on each estimate and composed graphs ship only from a passing run. Off a reference Mac, on battery, in Low Power Mode, at a thermal state other than nominal, with under one core idle or with other GPU use over the line, it fails as INCONCLUSIVE with the reading; on an idle reference Mac it must read PASS and `ships`.
- `recorded.test.ts`: recorded intervals with every estimate within 25% of its p95 (one slow frame in forty does not move a p95) pass and ship; adding one graph at twice its estimate fails, holds composed graphs and names only that graph.
- `planted.test.ts` (timed): the planted twin. Under `--planted noise_weight_halved` the run fails, holds composed graphs and names every graph whose steps use the noise octave (`uses_noise`), the noise fixture graphs among them. Off a reference Mac it reads INCONCLUSIVE, since the estimates are set for reference-Mac timings.

Off macOS on Apple silicon each test is BLOCKED; a build failure or a device without pass timestamps is BLOCKED. Nothing is skipped.

## Run

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/429-redraft-calibration-refmacs --reporter=verbose
```

Each file builds `deep-gpu` (debug) with `node scripts/throttle.mjs build --wait 60 -- cargo build --locked --bin deep-gpu`, using the pinned toolchain from `rust-toolchain.toml` when it is installed.
