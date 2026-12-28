# Acceptance tests for #5196: calibration weights re-fit on the charged reading

Written first, blind, from issue #5196 (its text, Scope, two acceptance criteria and Runs-on line), the design sections
it links and the base, by a job that never saw an implementation; none existed, and no other worktree, branch, PR or
stash was read. The base is main at `80408a1fe0`; this job's worktree started at `b4a7767487`, a merge on top of it
whose diff touches no file this suite or the calibration reads (`scripts/budget-table.mjs`,
`scripts/release-budgets.mjs`, `benchmarks/windows/`, `docs/parallel-proof.md`, `tests/acceptance/5281/`). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- The issue, live. Each test's title starts `AC<n> #5196.<id>`, the first 8 hex digits of SHA-256 of the checkbox's
  text, trimmed, white space collapsed (`scripts/proof-change.mjs`, `criterionId`): AC1 `#5196.e406d556`, AC2
  `#5196.89a03c6e`.
- `node scripts/design-section.mjs --issue 5196`: Operator cost and limits (the calibration run: every shipped operator
  and every fixture graph in its own pass, five runs after warm-up, each estimate within 25% of its measured 95th
  percentile; composed graphs ship only after it passes) and Meter and degrade ladder (each pass charged only the part
  of its interval after every earlier pass's interval ends).
- Closed #2889 and its suite `tests/acceptance/2889/` (the release build under `scripts/lease`, the GPU lease, the rest
  reading and the record, copied here), `tests/acceptance/429/calibration.test.ts` and
  `tests/acceptance/429-redraft-calibration-refmacs/` (the same run and the `noise_weight_halved` plant).
- At the base: `crates/deep-gpu-layer/src/calibrate.rs`, `main.rs` (`Planted::NoiseWeightHalved`), `effects.rs`
  (`operator_plants`), `crates/deep-canvas/src/steps.rs` (the op table, version 1), `crates/deep-canvas-effects/src/check.rs`
  (`NS_PER_UNIT`, `NS_PER_FETCH`) and `table.rs` (`costed`), `shipped.rs` (the graphs costed by measurement),
  `packs/fx-1.0.0/pack.json`, `crates/deep-gpu/src/wait.rs` (`CALL_LIMIT`), `scripts/benchmark.mjs` (`references`,
  `fingerprint`, `idleMark`, `idleSince`, `GPU_OTHERS_LINE`), `scripts/throttle.mjs` (`gpuMark`, `gpuOthersSince`)
  and `docs/evidence/2889/release-calibration.json` (the last release reading, Mac17,10 not at rest: 3.05 cores idle,
  `gpu_others` 0.069).

## What the base does

`deep-gpu run` with `{"call": "calibrate"}` times 91 graphs on the GPU (12 shipped, 9 fixture, 70 of fx@1's), one
warm-up and five timed runs each, and answers `result` (`PASS`/`FAIL`), `composed` (`ships`/`held`), `outside` (each
graph past the bound) and one row per graph with `name`, `origin`, `uses_noise`, `estimate_ns`, `costed_by`,
`p95_charged_ns` (five runs' charged 95th percentiles, ns per px or per element), `p95_added_ns` and `p95_ns` (the
charged ones). It judges `estimate_ns` against the largest of the five charged p95s; a graph costed by measurement
(three film effects, the blur's two passes, every fx@1 graph) is listed outside but doesn't fail the run. The op table
still carries the weights read on added intervals (`noise@1` and `fbm@1` 180 a octave, `NS_PER_UNIT` 0.0002,
`NS_PER_FETCH` 0.003). At the last reading the run is `FAIL`, `held`, and 18 of the 21 shipped and fixture graphs are
outside the bound (all but `fixture.fbm4@1`, `fixture.fbm8@1` and `fixture.fbm_elements@1`).

`--planted noise_weight_halved` halves `noise@1`'s and `fbm@1`'s weight in `table.rs` `costed`, but only while no
override op table (`CheckOptions.table`) is set: with one, the plant changes nothing.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/5196 --configLoader runner --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5196/tsconfig.json   # type-check (exits 0)
```

`release.test.ts` builds `deep-gpu` once in `beforeAll` through `scripts/lease`
(`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, the pinned 1.99.1 toolchain first on PATH,
`CARGO_TARGET_DIR` honoured) and copies it out of the target folder. Its four tests share one GPU lease
(`~/.cache/deepbuild-gpu/lease`, not taken within 10 minutes is `BLOCKED:`) and two processes under it:
`deep-gpu run` with `operators` and `calibrate`, then `deep-gpu run --planted noise_weight_halved` with `calibrate`.
Off an Apple silicon Mac, or on a device that writes no pass timestamps, it is `BLOCKED:`. `lane.json` runs the folder
alone and lists the file as timed.

The record goes to `$DEEPBUILD_EVIDENCE_DIR/release-calibration.json` (else `<tmp>/deep-5196-evidence/`):
`{model, rest, record, planted: {noise_weight_halved}}`, the two `calibrate` replies as they came, for the PR.

## Surfaces

Nothing new is needed from the implementer: the `calibrate` and `operators` calls, `--planted noise_weight_halved`, and
the reply fields above (`result`, `composed`, `outside[].name`, and each row's `name`, `origin`, `uses_noise`,
`estimate_ns`, `p95_charged_ns`).

## Criteria to tests

| Criterion | Test (`release.test.ts`) | What fails it |
|---|---|---|
| AC1 | "on the reference Mac at rest, … passes on the charged reading: every shipped operator's and every fixture graph's estimate is within 25% of the largest of its five runs' charged 95th percentiles, and composed graphs ship" | `result` not `PASS`; `composed` not `ships`; a shipped operator from `operators` or one of the base's nine fixture graphs without a row; a shipped or fixture row without an estimate or five charged p95s; one whose estimate is more than 25% from its largest charged p95. When none of that holds and the Mac isn't the reference Mac at rest, `INCONCLUSIVE:` with the reading |
| AC1 twin | "… under the planted op table with the noise octave weight halved does not pass the charged-reading check, which names a graph that uses noise outside the bound" | AC1's check finding no graph that uses noise outside the bound on the planted run, as when the plant leaves the estimates unchanged |
| AC2 | "the planted op table with the noise octave weight halved … still fails the release calibration, holds composed graphs and names each graph that uses noise" | no fixture graph using noise; the planted run's `result` not `FAIL`; `composed` not `held`; a row with `uses_noise` whose name isn't in `outside` (the message says whether its estimate sits within the bound). Otherwise, off the reference Mac at rest, `INCONCLUSIVE:` with the reading |
| AC2 twin | "a plant that leaves the noise octave weight whole, which runs as the unplanted calibration does, does not pass the halved-noise check" | AC2's check passing the unplanted run: `FAIL`, `held` and every noise graph named with the weight whole |

## Readings where the issue is silent

- **"Its charged 95th percentile over five runs"** is the largest of the row's five `p95_charged_ns`, as the base's
  judge reads it; the 25% bound is out of scope and unchanged.
- **"Every shipped operator's"** is every row of origin `shipped`, those the base costs by measurement
  (`wave_field@1`, `arc@1`, `plume.haze@1`, `blur.x@1`, `blur.y@1`) included: the criterion names every shipped
  operator, and the issue counts the 21 shipped and fixture graphs as one set. Every operator the `operators` call lists
  as shipped must have a row.
- **"Every fixture graph"** is at least the nine the base times (`fixture.math@1`, `taps`, `hash`, `noise`,
  `noise_period`, `fbm2`, `fbm4`, `fbm8`, `fbm_elements`): a run that drops one doesn't pass; one that adds more is held
  to the bound on each.
- **fx@1's graphs** are not held to the bound by AC1, which names shipped and fixture graphs. fx@1's declared costs
  (Scope) have no criterion, so no test reads `declared_ns` or `pack.json`.
- **"Each graph that uses noise"** is every row the run marks `uses_noise`, of any origin, fx@1's included, as #429's
  two suites read it; named means its name is in `outside`. "Fails the run" is `result` `FAIL` with `composed` `held`.
- **Where AC2 counts.** The criterion names no machine; the issue's Runs-on line holds for it too, so it counts only on
  the reference Mac at rest and elsewhere gives a reading.
- **At rest** is #2889's reading over both runs together: at least one core idle (`idleMark`/`idleSince`) and
  `gpu_others` under `GPU_OTHERS_LINE` (0.05), on a model in `scripts/benchmark.mjs`'s `references`. Under load (the
  owner's ruling on #2889) a test still fails on anything wrong in the run; only a reading that would pass is
  `INCONCLUSIVE:`, with the result, composed and every graph outside the bound with its estimate and charged p95.
- **The twins** need no new plant. AC1's wrong program is the shipped `noise_weight_halved` op table, a wrong weight
  the AC1 check must refuse. AC2's wrong program is a plant that leaves the weight whole, which runs exactly as the
  unplanted calibration does; it is how the base's `costed` behaves once weights move into an override table. The
  twins judge the checks, not the machine, so they don't read `INCONCLUSIVE`.
- **The call's limit.** A `calibrate` call longer than the render thread's 300 s `CALL_LIMIT` answers refused, which
  fails the tests as any refused call does.
- **Not tested**: how the run reads its timestamps (#2889) and the 25% bound (both out of scope), the weights' values
  themselves, `p95_added_ns`.

## At the base

`BASE-FAILURE.txt` holds the one run at the base. Predicted: AC1 fails on `result` `FAIL`, `composed` `held` and the
shipped and fixture graphs outside the bound (`glow@1` estimated 0.334 ns a px against a charged 0.093 at the last
reading). AC1's twin passes: the planted run fails the check with noise fixtures outside. AC2 either fails, naming a
noise graph the halving brings within the bound (`fixture.noise_period@1` and `fx.roughen_edges@1` sit near it at the
last reading, both estimated above their charges), or, with every one named, reads `INCONCLUSIVE:` because the Mac
isn't at rest; the base already fails the run unplanted, so AC2 guards the re-weighting rather than showing a gap.
AC2's twin passes: the unplanted run leaves `fixture.fbm4@1`, `fbm8` and `fbm_elements` unnamed.
