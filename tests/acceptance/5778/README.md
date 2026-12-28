# Acceptance tests for #5778: fbm@1's octaves stay linear in cost

Written first, blind, from issue #5778 (its text, Scope and three acceptance criteria) and the base, by a job that
never saw an implementation; none existed, and no other worktree, branch, PR or stash was read. The base is main at
`dd5bb7de3a`. `node scripts/design-section.mjs --issue 5778` links no section. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live. Each test's title starts `AC<n> #5778.<id>`, the first 8 hex digits of SHA-256 of the checkbox's
  text, trimmed, white space collapsed (`scripts/proof-change.mjs`, `criterionId`): AC1 `#5778.b6303245`, AC2
  `#5778.8b52ccc2`, AC3 `#5778.7a3a694e`.
- `tests/acceptance/5196/` (the release build under `scripts/lease`, the GPU lease, the rest reading and the record,
  copied here) and `tests/acceptance/431/periodic-noise.test.ts` with its helpers (the operator frame through
  `check_operator` with `reference: true`, and the `period_first_octave` plant).
- At the base: `crates/deep-canvas-effects/src/check.rs` (`FBM_OCTAVES_AT_FULL_SPEED` 2, `FBM_LATER_OCTAVE_FACTOR` 3.6,
  `NS_PER_UNIT`, fbm's weight counted per octave), `check/layers.rs` (`costed`: an fbm of more than two octaves weighs
  3.6 times as much in every octave), `emit.rs` (fbm@1 written out one octave after another), `interp.rs`,
  `crates/deep-canvas/src/steps.rs` (`fbm@1` 4590 a octave; `noise2`, `fbm2`, `hash1`), `crates/deep-gpu-layer/src/calibrate.rs`
  (the fixtures `fixture.fbm2@1`, `fbm4`, `fbm8` differ only in octaves; `fbm_elements` is six octaves per element),
  `opframe.rs` (the frame's f64 reference), `main.rs` (`period_first_octave`), `packs/chrome-fx-1.0.0/pack.json` (seven
  fbm@1 steps, three and four octaves), `docs/evidence/5196/readings.json` and every golden in the tree
  (`tests/goldens/422` is the castle; no blessed image golden draws fbm@1).

## What the base does

fbm@1 is emitted as one WGSL sum of `deep_noise2` calls, one term per octave. The checker counts fbm's weight per
octave and, past two octaves, multiplies it by `FBM_LATER_OCTAVE_FACTOR`, so `fixture.fbm4@1` and `fbm8` estimate 3.6
times as much per octave as `fbm2`. The issue measured the charged readings at fbm2 0.023–0.024 and fbm8 0.280–0.348 ns
a pixel: fbm8 is twelve to fifteen times fbm2, past the six times AC1 allows.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/5778 --configLoader runner --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5778/tsconfig.json   # type-check
```

Each file builds `deep-gpu` once in `beforeAll` through `scripts/lease`
(`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, the pinned 1.99.1 toolchain first on PATH,
`CARGO_TARGET_DIR` honoured). `timing.test.ts` runs `deep-gpu run` with `{"call": "calibrate"}` once, under the GPU lease
(`~/.cache/deepbuild-gpu/lease`, not taken within 10 minutes is `BLOCKED:`), shared by AC1 and AC3, and writes the record
to `$DEEPBUILD_EVIDENCE_DIR/release-calibration.json` (else `<tmp>/deep-5778-evidence/`). `goldens.test.ts` runs one
operator frame through `check_operator`, then the same under `--planted period_first_octave`. Off an Apple silicon Mac,
or on a device without pass timestamps, a GPU test is `BLOCKED:`. `lane.json` runs the folder alone and lists
`timing.test.ts` as timed.

## Surfaces

Nothing new is needed from the implementer: the `calibrate` call and its rows' `name`, `estimate_ns` and
`p95_charged_ns`; `check_operator` with `operators`, `data`, `read` and `reference: true`, its `outcome`, `issues` and
`dispatches[0].read` / `.reference`; and `--planted period_first_octave`. The fixtures keep their names and shapes.

## Criteria to tests

| Criterion | Test | What fails it |
|---|---|---|
| AC1 | `timing.test.ts` "on the reference Mac at rest, … fixture.fbm8@1's charged reading is at most 1.5 × four times fixture.fbm2@1's" | a missing fbm2 or fbm8 row, one without five charged p95s, or fbm8's largest charged p95 over six times fbm2's. When none of that holds and the Mac isn't the reference Mac at rest, `INCONCLUSIVE:` with the reading |
| AC1 twin | "fbm@1 written out octave by octave, charged as the issue measured it …" | the check passing fbm2 0.024 and fbm8 0.280 ns, the issue's readings of the written-out emission at their most favourable |
| AC2 | `goldens.test.ts` "fbm@1 drawn on the GPU at one to eight octaves, with a period and with its own lacunarity and gain, matches the base's fbm@1 …" | the frame refused; any of ten fbm@1 operators (one to eight octaves at lacunarity 2 and gain 0.5, the fixtures' and chrome-fx's seeds and counts; six octaves on period [8, 8]; five at lacunarity 2.5 and gain 0.55) more than one 10-bit code from the base's fbm@1 at one of 1,000 seeded points; the frame's f64 reference leaving the base's fbm@1; an output spreading less than 0.1 |
| AC2 twin | "a planted fbm@1 that wraps only its first octave … leaves the golden, naming the periodic fbm" | the check finding nothing wrong with the periodic fbm under `--planted period_first_octave` |
| AC3 | `timing.test.ts` "on the reference Mac at rest, the release calibration estimates fbm@1 linearly in octaves … and fixture.fbm4@1, fixture.fbm8@1 and fixture.fbm_elements@1 within 25% …" | a missing row or estimate; estimates not linear in octaves (fbm8 − fbm4 more than 5% from twice fbm4 − fbm2, or fbm4 not above fbm2); fbm4, fbm8 or fbm_elements estimated more than 25% from the largest of its five charged p95s. When none of that holds and the Mac isn't the reference Mac at rest, `INCONCLUSIVE:` with the reading |
| AC3 twin | "estimates that still carry the base's later-octave factor fail the check even when every charge sits on its estimate" | the check passing estimates built from the base's weight (4590 × 0.000002 ns a octave) and factor (3.6 past two octaves), each charge equal to its estimate |

## Readings where the issue is silent

- **"Charged reading"** is the largest of the row's five `p95_charged_ns`, as #5196's judge reads it and
  `docs/evidence/5196/readings.json` records it; AC1 reads it for both fixtures.
- **"With the factor removed"** is read as behaviour: the estimates of the three pass fixtures, which differ only in
  octaves, grow linearly in octaves (fbm8 − fbm4 = 2 × (fbm4 − fbm2), within 5% for rounding). A factor at any octave
  count from three to eight breaks that; at the base, fbm8 − fbm4 is 1.16 times fbm4 − fbm2. The test reads no source,
  so renaming the constant passes nothing and deleting it while keeping the multiplier fails.
- **"Every golden that draws fbm@1"**: no blessed image golden in the tree draws fbm@1, so the golden is fbm@1's own
  values: the base's `fbm2` (`crates/deep-canvas/src/steps.rs`), ported into `helpers.ts` (`fbmAtTheBase`) so an
  implementation that changes the CPU reference too can't move it. The GPU must match it within one 10-bit code, the
  bound #431 holds fbm to its reference by, and so must the frame's f64 reference. "Or its change is reviewed and
  recorded": a reviewed change of fbm@1's values fails this test and goes to a blind redraft carrying the recorded
  values; the issue's Scope expects pixels unchanged.
- **Where AC3 counts.** The 25% bound is a timing reading, so it counts only on the reference Mac at rest; the
  linearity of the estimates fails on any machine.
- **At rest** is #2889's reading over the run: at least one core idle and `gpu_others` under `GPU_OTHERS_LINE`, on a
  model in `scripts/benchmark.mjs`'s `references`. Under load a test still fails on anything wrong in the run; only a
  reading that would pass is `INCONCLUSIVE:`.
- **The twins** judge the checks, not the machine. AC1's and AC3's are the base's own behaviour fed to the check (the
  issue's readings; the base's estimate rule), since the base has no plant that emits fbm@1 written out beside a loop.
  AC2's is the base's shipped `period_first_octave` plant.
- **Not tested**: the op table's other weights, the fx@1 or chrome-fx operators' timings, the calibration's overall
  `result`.

## At the base

The base run is owed on the reference Mac: this job ran on a shared Linux machine with no GPU grant and no
`node_modules`, so neither the suite nor its type-check ran, and there is no `BASE-FAILURE.txt`. Predicted: AC1 fails
(fbm8 about twelve times fbm2's charge); its twin passes. AC2 passes at the base (the written-out emission matches the
reference, as #431's AC8 shows for six octaves); its twin passes. AC3 fails on linearity (fbm8 − fbm4 is 1.16 times
fbm4 − fbm2 at the base's estimates); its twin passes.
