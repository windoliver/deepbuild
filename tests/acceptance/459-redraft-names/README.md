# Acceptance tests for #459, blind redraft: the shipped fixtures by name (AC4, AC5, AC7, AC13, AC14, AC15, AC16)

Written blind from issue #459 ("Oracle lanes: outside renderers through private runners, the oracle contract, reference
formulas and seven fixtures"), the design sections it links and the owner's surface brief for this redraft, at base
commit `3d03a6d8da` ("Merge pull request #5397 …"), by a job that saw no implementation of #459 and no other tests for
it. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

Other jobs hold the issue's other criteria (AC1–AC3, AC6, AC8–AC12, AC17).

## What was read

- `gh issue view 459`: its Scope, its 17 criteria and its Proof line.
- `node scripts/design-section.mjs --issue 459`: How we know version 0 works (The canvas parity suite and the
  paragraphs after it: a CPU reference counts as an oracle only once it reproduces a stated fixture and its own twin
  fails; the light fixtures; a runner's direct-light comparison counts only once its version reproduced all three;
  final frames through one tone map of ours; a view transform known by its digest) and What's decided (Outside
  renderers as local test oracles; Oracle lanes).
- At the base, for surfaces only: `scripts/parity-suite.mjs` (`run <lane> | report | promote | list`, `--suite`,
  `--store`, `--commit`, `--now`, `--planted`; a row's `twins`, `verdict`, `reason`, `reading`; the report's entries),
  `scripts/parity-runner.mjs` (the quick runner, which runs the built `deep-show`), `scripts/parity-suite.json`,
  `scripts/fixture-scan.mjs`, and `tests/acceptance/458/suite/` (README, `helpers.ts`, `fixtures/stub-runner.mjs`).
  `helpers.ts` here imports `arr`, `obj`, `isObject`, `show`, `blocked`, `none` and `failsNaming` from
  `../458/suite/helpers.ts`, read only.

At the base there is no `parity/` folder, no oracle or formula fixture in the shipped suite, no `scripts/oracle-lane.mjs`
and no planted program of #459.

## Criteria

| Criterion | ID | File | What the tests hold |
|---|---|---|---|
| AC4 | `#459.0b42435a` | `formulas.test.ts` | The shipped suite lists `parity/formula/<name>.formula` for `exposure`, `agx`, `ltc-edge`, `cascade`, `lod-error`, `cubicspline`, `atmosphere`, `neutral`, lanes `["quick"]`, each with the twin `{"name": "shifted", "shift": true}`; `parity/formulas/<name>.mjs` exports `tolerance`, `source`, `input` and `reference`. A suite of just those fixtures and the shipped quick runner, run with a temporary HOME (no outside tool), reads each PASS with `formula` `{name, tolerance and pinned equal to the file's, inputs 1000, seed, max_error ≤ tolerance, worst}`, `worst.reference` equal to the file's `reference(worst.input)`, `max_error` equal to the worst input's error, and `shifted` FAIL. After that first run, `--planted widens_tolerance` reads each INVALID, reason `tolerance_widened` naming the formula and both tolerances; with the suite's `decisions` naming exposure's tenfold tolerance, exposure is no longer refused and the rest still are. `ltc-edge` BLOCKED (no GPU adapter) makes the test BLOCKED, never a pass. |
| AC5 | `#459.fe53bb18` | `twins.test.ts` | The shipped suite lists the seven by name, `parity/oracle/<slug>.scene` over `parity/oracle/<slug>.json`, lanes holding `oracle`, each with at least one twin `{name, path, value}`. Run with the three light fixtures and a stub `outside-1` that matches ours, each of the seven's own run passes on the tool's side and every one of its twins reads FAIL, so the row reads PASS. |
| AC7 | `#459.c07210fc` | `reference.test.ts` | A `reference` tool flagged for the point-and-sun fixture and the white room: one that reproduces the light fixture (its twins FAIL) counts, and the white room's comparisons read PASS; the planted reference that copies our side's output matches every comparison (score 0) and the white room reads INCONCLUSIVE, `reading: true`, reason `reading…` naming `parity/oracle/light-point-sun.scene`, no comparison PASS, and the light fixture isn't PASS. |
| AC13 | `#459.d3e9d2f0` | `lights.test.ts` | The shipped `parity/oracle/light-point-sun.scene` has probes `point-1m` (1, within 0.01, 1 m), `point-2m` (0.25, 2 m), `sun-1m` and `sun-2m` (100), over a `light.point@1` of 4π lm and a `light.sun@1` of 100 lx; against a matching stub both sides read 1, 0.25, 100, 100 within 1% and the row passes. The inverse-distance stub reads 0.5 at `point-2m`, FAIL, reason naming the light's item ID and the distance 2. |
| AC14 | `#459.39a66bf6` | `lights.test.ts` | `parity/oracle/light-spot.scene`: `spot-1m` (1) and `spot-2m` (0.25), within 0.01, over a `light.spot@1` of 12.566 lm, `inner` and `outer` 30; a stub that counts cone flux (its translation record states 0.8418 lm, factor 2π(1 − cos 30°)/4π) reads 1 and 0.25 within 1% and passes. The planted translation that hands it 12.566 lm as cone flux reads 14.93 at 1 m, FAIL, reason naming the light and the convention `cone_flux`. |
| AC15 | `#459.0d5d1595` | `lights.test.ts` | `parity/oracle/light-rect.scene`: `rect-0.5-1m` (235.1) and `rect-1-1m` (191.6), within 0.02, over a `light.area@1` with `shape` rect and 800 lm; a power-keeping stub reads both within 2% and passes. The planted translation that keeps the 0.5 × 0.5 m emitter's radiance as it grows reads 766.3 at 1 × 1 m, FAIL, reason naming the light and the convention `radiance_kept`. |
| AC16 | `#459.3ee74a7a` | `qualification.test.ts` | Against a stub that fails the spot fixture and matches ours on the white room: the spot row FAILs, the white room reads INCONCLUSIVE, `reading: true`, reason `reading…` naming `parity/oracle/light-spot.scene`, its comparisons score 0 and none reads PASS, and the release report's entry isn't PASS. The same stub reproducing all three light fixtures: all three PASS and the white room PASS, not a reading, with the same comparisons and scores, each PASS. Under `--planted scores_without_light_fixtures` the first test's check fails, naming the white room. |

Planted twins (`twins.json`): `widens_tolerance` and `scores_without_light_fixtures` are the lane's planted programs
the brief names; `copy_ours`, `inverse_distance`, `sphere_flux_as_cone_flux` and `radiance_kept` are behaviours of
this folder's stub runner (`fixtures/stub-renderer.mjs`), as the brief leaves those stubs to this job. AC5's twins are
the shipped fixtures' own, read from `parity-suite.mjs list`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/459-redraft-names \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/459-redraft-names/tsconfig.json
```

Every test first reads the shipped suite (`node scripts/parity-suite.mjs list`) and the fixtures it needs by name,
then builds `deep-show` once per file (`scripts/lease cargo build --locked -p deep-show`, into this checkout's
`target/`), since the quick lane and our tone map run in it. Each run goes through
`node scripts/parity-suite.mjs run oracle|quick | report` with `--suite`, `--store`, `--commit`, `--now` and, for the
planted programs, `--planted`, in a temporary folder holding the suite file, the store, a temporary HOME and the stubs,
removed when the test ends. Git's `GIT_*` variables are stripped from every process the tests start. The oracle-lane
suite file keeps the shipped `lanes.oracle.runner`, sets `ours` to this folder's stub and points each tool's `runner`
at the stub, and holds the shipped fixtures as listed, with `tools` set to the one stub tool. `BASE-FAILURE.txt` is
the run at the base.

## Surfaces this job invented beyond the brief (mine)

- **The stub runner** (`fixtures/stub-renderer.mjs`), laid as an executable `<world>/stubs/<side>.mjs` with its plan
  in `<that path>.plan.json`: it speaks the brief's protocol (reads the request, writes `result.json` and, in
  `render`, the eight frames at `settings.resolution`), states every `params/<key>` of every item `exact`, states each
  light, and reports no startup file, no add-ons, one colour-config digest, view transform `agx` with one digest on
  both sides, effective settings equal to the request's, no time limit and the samples requested, completed, with no
  real-time renderer. Its frames are a column pattern (lit and dark columns) and an object-ID band per item, the
  same on both sides for the clean document.
- **How the stub tells a probe and a planted fault**: it is given each fixture's clean document and probes (from
  `list`); a document equal to the clean one with a probe's `set` applied is that probe, and its `direct` frame is
  the probe light's illuminance at the probe's `distance`, uniform. Any other document is one it wasn't calibrated
  for: our side then inverts its frame pattern, and a probe reading gains 1000 lx, so a planted fault on the side
  under test changes what that side draws. The tools' side keeps its frames.
- **The stub's physics and conventions**, which the lane must name from the translation record: point and spot
  `Φ/4π` over `d²` (`inverse_distance`: over `d`), sun its illuminance, rect `π L · 4 F(w/2d, h/2d)` with
  `L = Φ/(π w h)`; convention strings `sphere_flux` (point, our spot), `cone_flux` (a tool counting cone flux:
  handed `Φ · Ω/4π`, or under `sphere_flux_as_cone_flux` handed `Φ`), `illuminance` (sun), `power_kept` and
  `radiance_kept` (radiance of a 0.5 × 0.5 m emitter kept as it grows).
- **The copying reference** (`copy_ours`) copies `<out>/../../ours/out/`'s frames, as the brief allows; it exits 1 if
  our side hasn't written there.
- **Tool names** `outside-1` (shipped) and `cpu-reference` (mine, kind `reference`); stub tool names `<tool>-stub`,
  version `1.0`, runner version `1.0`.
- **Readings of the output contract**: a probe's `light` is the light's item `id` in the document's `items` (an array
  or a map); a probe's reason names the distance as a number; the white room's comparisons under an unqualified tool
  read no PASS (the criterion: "that comparison reported as a reading, never PASS"); a formula row's `twins` hold
  `{name: "shifted", verdict: "FAIL"}` as the parity suite's rows do; a `decisions` entry names the formula by its
  `formula.name` (`{"formula": "exposure", "tolerance": …}`); a `tolerance_widened` reason names both tolerances as
  numbers in any notation; a decided run reports the decided tolerance in `formula.tolerance`.
- AC14's "its translation record states 0.8418 lm inside the cone" is a statement of the private runner: the stub
  states it, and the lane's record as the brief gives it carries no translation record, so no test reads it back.
