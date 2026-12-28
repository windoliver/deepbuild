# Blind redraft of #5196 AC2, `#5196.c6bbcf65`

Written blind, for the criterion as the owner amended it on 2026-12-15 (was `#5196.89a03c6e`). This job saw three
inputs only: the body of issue #5196 (no comments, PRs or other issues), the design sections it links and the code at
its base, main at `73e882a791` (`73e882a7917178a3ee0021aa1e373d9456aac299`). The one other input is the first blind
draft's own commit `a33d42f8a5`, which holds only `tests/acceptance/5196/` written blind at main `80408a1fe0` and no
implementation: its release build, GPU lease, rest reading and record are copied here and narrowed. No other worktree,
branch, PR or stash was read, nor `docs/evidence/5196/`. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The criterion, word for word

> The planted op table with the noise octave weight halved still fails the run, naming each graph that uses two or more
> noise octaves: `fixture.fbm2@1`, `fixture.fbm4@1`, `fixture.fbm8@1`, `fixture.fbm_elements@1`, `plume.haze@1` and
> `fx.turbulent_displace@1`

Its id is the first 8 hex digits of SHA-256 of the checkbox's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`), computed here from the live issue: `#5196.c6bbcf65`. AC1
(`#5196.e406d556`) is not this job's.

## What was read

- The issue, live: its text, Scope, both criteria, the Runs-on line ("The reference Mac at rest, under the GPU lease
  and in a release build. Anywhere else it gives a reading.") and the Amendments section.
- `node scripts/design-section.mjs --issue 5196`: Operator cost and limits (the calibration run: every shipped operator
  and every fixture graph in its own pass, five runs after warm-up, each estimate within 25% of its measured 95th
  percentile; the run lists any graph outside the bound; composed graphs ship only after it passes) and Meter and
  degrade ladder (each pass charged only the part of its interval after every earlier pass's interval ends).
- AGENTS.md, and as conventions `tests/acceptance/965-redraft-5d7d9dbf/` (an amended criterion's redraft) and
  `tests/acceptance/2889/` (the release build under `scripts/lease`, the GPU lease, the rest reading and the record).
- At the base, to find where to enter (never for an expected value): `crates/deep-gpu-layer/src/calibrate.rs`
  (`calibrate`, `Outside::read`, `verdict`, `uses_noise`, `Readings::judged`), `main.rs` (`Planted::NoiseWeightHalved`,
  `--planted noise_weight_halved`), `effects.rs` (`operator_plants`), `crates/deep-canvas-effects/src/table.rs`
  (`costed`), `shipped.rs` (`EFFECT_MEASURED_NS_PER_PX`), `crates/deep-gpu/src/wait.rs` (`CALL_LIMIT`, 300 s),
  `scripts/benchmark.mjs` (`references`, `fingerprint`, `idleMark`, `idleSince`, `GPU_OTHERS_LINE`) and
  `scripts/throttle.mjs` (`gpuMark`, `gpuOthersSince`).

## What the base does

`deep-gpu run` with `{"call": "calibrate"}` times 92 graphs on the GPU (13 shipped, `ink.edges@1` among them since
the first draft's base, 9 fixture, 70 of fx@1's), one
warm-up and five timed runs each, and answers `result` (`PASS`/`FAIL`), `composed` (`ships`/`held`), `outside` (each
graph whose estimate is more than 25% from the largest of its five charged 95th percentiles, as
`{name, steps, estimate_ns, measured_ns}`) and one row a graph with `name`, `origin`, `uses_noise`, `estimate_ns`,
`costed_by` and `p95_charged_ns`. A graph costed by measurement (`wave_field@1`, `arc@1`, `plume.haze@1`, the blur's
two passes and every fx@1 graph) is listed in `outside` when it is off the bound but doesn't fail the run; every other
graph off the bound fails it, and then composed graphs are held. Every row's `estimate_ns` comes from the op table,
whichever way the graph is costed, so the plant moves the estimates of `plume.haze@1` and `fx.turbulent_displace@1` as
it moves the fixtures'.

`deep-gpu run --planted noise_weight_halved` runs the same calibration with `noise@1`'s and `fbm@1`'s weight halved in
`table.rs` `costed`, while no override op table is set. With one set, `costed` reads the override's weights and the
plant changes nothing: the planted run then reads as the run with no plant.

The base needs nothing new for this criterion: the call, the plant and every field read here exist. What it lacks is
the weights. On the one base run (`BASE-FAILURE.txt`, at rest), the op table estimates `fixture.fbm2@1`,
`plume.haze@1` and `fx.turbulent_displace@1` at about twice their charges and the deeper fbm graphs 27% to 38% under
theirs. Halving the noise weight brings the first three onto their charges, so the planted run leaves them unnamed:
the base doesn't meet the amended AC2. With weights re-fit to the charges (AC1), each multi-octave graph's estimate
starts near its charge, so halving its octaves' weight should take it more than a quarter under.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/5196-redraft-c6bbcf65 --configLoader runner --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5196-redraft-c6bbcf65/tsconfig.json   # type-check (exits 0)
```

`release.test.ts` builds `deep-gpu` once in `beforeAll` through `scripts/lease`
(`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, the pinned 1.99.1 toolchain first on PATH,
`CARGO_TARGET_DIR` honoured, else the checkout's own `target/`) and copies it out of the target folder. Its two tests
share one GPU lease (`~/.cache/deepbuild-gpu/lease`; not taken within 10 minutes is `BLOCKED:`) and two processes
under it, one `calibrate` call each: first `deep-gpu run --planted noise_weight_halved`, then `deep-gpu run` with no
plant. Each call is one calibration, inside the render thread's 300 s limit; a process that doesn't answer within 15
minutes fails. Off an Apple silicon Mac, or on a device that writes no pass timestamps (`no_timestamps`,
`unsupported_platform`), it is `BLOCKED:`. `lane.json` runs the folder alone and lists the file as timed and slow.

The record goes to `$DEEPBUILD_EVIDENCE_DIR/noise-weight-halved-calibration.json` (else
`<tmp>/deep-5196-c6bbcf65-evidence/`): `{model, rest, planted: {noise_weight_halved}, unplanted}`, both `calibrate`
replies as they came (or the error a process gave), for the PR to attach.

## Criterion to tests

| Criterion | Test (`release.test.ts`) | What fails it |
|---|---|---|
| AC2 | "on the reference Mac at rest, under the GPU lease and in a release build, the release calibration under the planted op table with the noise octave weight halved (--planted noise_weight_halved) still fails, holding composed graphs, and names each graph that uses two or more noise octaves: …" | the planted process not answering, or its call refused; `result` not `FAIL`; `composed` not `held`; one of the six graphs without a row; one of the six whose name isn't in `outside` (the message says whether its estimate sits within 25% of its charged p95). When none of that holds and the Mac isn't a reference Mac at rest, `INCONCLUSIVE:` with the reading |
| AC2 wrong program | "(wrong program): a plant that leaves the noise octave weight whole, which runs as the release calibration with no plant does, fails the halved-noise check" | the run with no plant not answering, refused, or missing an estimate or charged p95s for one of the six (so an empty reply can't pass it); AC2's check passing that run: `FAIL`, `held` and all six named with the weight whole |

The wrong program is the plant that halves nothing, as `costed` behaves at the base once an override op table is set:
its run is the run with no plant, which this suite takes under the same lease. AC2's check must refuse it, or naming
the six proves nothing about the halved weight. It can only once the weights follow the charges: once AC1's weights
hold, the run with no plant passes or leaves some of the six within the bound. At the base, with the weight whole, all
six sit outside the bound in both directions, so this test fails there too (`BASE-FAILURE.txt`). The wrong program
judges the check, not the machine, so it reads no `INCONCLUSIVE`.

## Readings where the issue is silent

- **"Fails the run"** is the planted run's `result` `FAIL` with `composed` `held`: the design ships composed graphs
  only after the run passes, so a failed run that still ships them hasn't failed.
- **"Naming"** a graph is its name in the run's `outside` list, the design's "the run lists any graph outside the
  bound". The six names are the criterion's; the test doesn't count octaves itself, and doesn't ask that a
  one-octave graph be named or not (the amendment narrowed the criterion to these six).
- **"Its charged 95th percentile"**, shown in messages, is the largest of the row's five `p95_charged_ns`, as the
  base's judge reads it; the 25% bound is out of scope and unchanged.
- **Where AC2 counts.** The criterion names no machine. "The run" is AC1's release calibration, and the issue's
  Runs-on line holds for it, so it counts on a reference Mac (`scripts/benchmark.mjs` `references`) at rest and
  elsewhere gives a reading.
- **At rest** is #2889's reading, taken over the planted run alone: at least one core idle (`idleMark`/`idleSince`)
  and `gpu_others` under `GPU_OTHERS_LINE` (0.05). Under load (the owner's ruling on #2889) the test still reads the
  whole run and fails on anything wrong in it: a missing graph, a refused call, one of the six left unnamed. Only a
  reading that would pass is `INCONCLUSIVE:`, with the result, composed, and each of the six graphs with its estimate,
  its charged p95 and whether it is named.
- **Not tested**: AC1; the weights' values; fx@1's declared costs; how the run reads its timestamps and the 25% bound
  (out of scope); the one-octave graphs the amendment dropped (`arc@1`, `fixture.noise@1`, `fixture.noise_period@1`,
  `fx.roughen_edges@1`).

## At the base

`BASE-FAILURE.txt` holds the one run at the base. Both tests failed: the AC2 test on the one path the prediction below
allowed and didn't expect (three of the six within the bound), the wrong program's test against it. The paragraph is
kept as it was written before the run; the sections above now say what the base run read. Predicted before the run,
from the first blind draft's base run at `80408a1fe0`
(since then `calibrate.rs`, `table.rs`, `steps.rs` and `check.rs` are unchanged, and no line of `shipped.rs` that
names noise, fbm or the haze changed): the AC2 test shows no gap, because the criterion guards the
re-weighting. At the base the planted run reads `FAIL`, `held`, with all six graphs named, so the test passes if the
reference Mac was at rest over the planted run and reads `INCONCLUSIVE:` with the reading if it wasn't. It fails only
if one of the six sits within the bound on this reading. The wrong program's test passes: with the weight whole, the
base leaves `fixture.fbm8@1` and `fixture.fbm_elements@1` within the bound, so they are not named.
