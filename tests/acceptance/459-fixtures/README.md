# Acceptance tests for #459, part B: fixtures, formulas, lights and the scan

Written blind from issue #459 ("Oracle lanes: outside renderers through private runners, the oracle contract,
reference formulas and seven fixtures"), the design sections it links, the owner's surface brief and base commit
`fe5c2e690b`, by a job that never saw an implementation; none existed. Part A (the lane and its runners, criteria 1,
3, 6, 8, 9, 10, 11, 12 and 17) is in `tests/acceptance/459/`, written by another blind job. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- `gh issue view 459`: Scope, the 17 criteria, Proof, the oracle page link (one criterion of 17 has upstream tests;
  none of this part's).
- `node scripts/design-section.mjs --issue 459`: How we know version 0 works (The canvas parity suite and the
  paragraphs after it: a CPU reference counts as an oracle only once it reproduces a stated fixture; the translation
  record's light units, factor and convention; the three light fixtures; final frames through one tone map of ours;
  a view transform known by its digest), and What's decided (Outside renderers as local test oracles, Oracle lanes).
- For surfaces only: `scripts/parity-suite.mjs`, `scripts/parity-runner.mjs`, `scripts/parity-suite.json`,
  `scripts/fixture-scan.mjs`, `scripts/studied-names.mjs`, `scripts/lanes.mjs` (the `parity suite quick` check) and
  `tests/acceptance/458/suite/` (README, `helpers.ts`, `fixtures/stub-runner.mjs`). Its generic helpers (`REPO`,
  `list`, `rowOf`, `obj`, `arr`, `none`, `failsNaming`, `blocked`) are imported read only.

## Criteria

| ID | Criterion (short) | File | Tests | Planted twins |
|---|---|---|---|---|
| AC2 #459.1ebe9402 | the preflight finds no outside code, content, test file, image or GPL code in the parity folder | `scan.test.ts` | the `parity suite quick` check runs `scripts/parity-scan.mjs` and the shipped `parity/` scans clean; a copy with five planted files fails, naming each | `render-scene.py` (code), `baked-floor.json` (binary), `floor-texture.png` (image), `light-test.json` (test file), `licensed.mjs` (GPL notice) |
| AC4 #459.0b42435a | each reference formula matches ours within its file's tolerance on 1,000 seeded inputs in the quick lane; a widening run is refused | `formulas.test.ts` | the eight formula fixtures pass with `formula` = {name, tolerance = file's, pinned = file's, inputs 1000, seed, max_error ≤ tolerance, worst whose reference is the file's `reference(input)`}, the `shifted` twin fails, no outside tool (an empty HOME); `--planted widens_tolerance` is INVALID `tolerance_widened` naming the formula and both tolerances, unless `decisions` names the wider one | `widens_tolerance`, `shifted` |
| AC5 #459.fe53bb18 | each of the seven oracle fixtures has a planted twin that fails | `twins.test.ts` | against a qualified stub that renders as ours does, each of the seven shipped fixtures passes its own run and a twin fails | each shipped twin of the seven |
| AC7 #459.c07210fc | a CPU reference counts only once it reproduces a stated fixture with its twin failing; a copying reference is a reading | `reference.test.ts` | a `reference` stub copying our output scores 0 on every white-room comparison and the row is INCONCLUSIVE, `reading: true`, reason `reading` naming `light-point-sun`; a faithful reference reproducing the point and sun fixture (twin failing) makes the white room PASS | `copies-ours` |
| AC13 #459.d3e9d2f0 | point 1 lx at 1 m, 0.25 lx at 2 m; sun 100 lx at both, within 1%; inverse-distance falloff fails naming the light and distance | `lights.test.ts` | the shipped fixture carries those values; the stub's probes read them on both sides and the row passes; inverse distance reads 0.5 lx and fails naming `bulb` and 2 | `inverse-distance` |
| AC14 #459.39a66bf6 | spot 1 lx and 0.25 lx within 1%; a cone-flux tool is handed 0.8418 lm; 12.566 lm as cone flux reads 14.93 lx and fails naming the light and convention | `lights.test.ts` | as above, through a stub tool that counts cone flux; the unconverted translation reads 14.93 lx and fails naming `downlight` and `power inside the cone` | `cone-flux-unconverted` |
| AC15 #459.0d5d1595 | rect 235.1 lx at 0.5 × 0.5 m, 191.6 lx at 1 × 1 m, within 2%; radiance kept reads 766.3 lx and fails naming the light and convention | `lights.test.ts` | as above, through a stub tool that takes radiance; keeping the 0.5 m radiance reads 766.3 lx and fails naming `panel` and `radiance kept as its size changes` | `radiance-kept` |
| AC16 #459.3ee74a7a | a stub that fails the spot fixture and matches on the white room is a reading naming that fixture; with all three reproduced it compares; a planted lane that skips qualification fails this test | `qualification.test.ts` | the white room scores 0 and reads INCONCLUSIVE, `reading: true`, reason naming `light-spot`, and the release report leaves it open; `--planted scores_without_light_fixtures` fails the same check, naming the white room; the stub reproducing all three passes the white room | `scores_without_light_fixtures` |

`twins.json` maps each criterion tag to the planted names above.

## How to run

```
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/459-fixtures --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Tests that run the formulas or a shipped non-light fixture build deep-show first with
`scripts/lease cargo build --locked -p deep-show` (the tree's own `CARGO_TARGET_DIR`, `target/` when unset); a failed
build reads BLOCKED, never a pass. Each test makes its own temporary world (suite file, store, an empty HOME, stub
runners) and removes it; nothing is written into the checkout. `lane.json` says why the folder runs alone.

## Surfaces invented here (this job's, beyond the brief)

- **The stub renderer** `fixtures/stub-renderer.mjs`, run as `ours` (`[node, stub, <config>]`) and, through a
  `#!/bin/sh` wrapper per tool, as each tool's private runner. It speaks the brief's protocol: reads `request.json`,
  writes `result.json` and frame files (`<pass>.json`) into `out`, `describe` without frames or `samples.completed`.
  Its config (`Stub` in `helpers.ts`): `tool`, `version`, `runner_version`, `falloff`
  (`inverse-square` | `inverse-distance`), `spot` (`sphere` | `cone`), `spot_translation` (`converted` |
  `unconverted`), `area` (`power` | `radiance`), `radiance_size`, `copies_ours`.
- **Its frames**: every pass but `direct` and `object_id` is drawn from a PRNG seeded by the document's SHA-256 and
  the pass (scene-linear 0 or 100 per channel, display, base color and shadow 0 or 1, normals up or forward, depth
  1 or 2 m), so two sides rendering one document match exactly and any document change differs on about half the
  pixels. `object_id` cycles through the request's `ids`.
- **The light model**: a document with an item `probe-floor` gets a physical `direct` pass: the floor is the plane at
  `probe-floor`'s `at.pos[1]` (Y up), pixel (i, j) of a `[w, h]` frame is the floor point
  ((i − (w − 1)/2) × 0.25 m, (j − (h − 1)/2) × 0.25 m), and lights point straight down: point and spot
  I = Φ ÷ 4π (or, for a cone-flux tool, the translated flux ÷ 2π(1 − cos outer)), sun E = illuminance, rect the
  Lambertian rectangle's corner formula with radiance Φ ÷ (π a b).
- **The translation record's lights**: units `lm`, `lx` and `cd/m2`, and the convention strings
  `power over the whole sphere`, `power inside the cone`, `power kept as its size changes`,
  `radiance kept as its size changes` and `illuminance at normal incidence`.
- **This folder's light fixtures** (`pointSunFixture`, `spotFixture`, `rectFixture` in `helpers.ts`), named as the
  shipped ones but with documents of this job's (items keyed by ID: `white`, `probe-floor`, and the lights `bulb`,
  `sky-sun`, `downlight`, `panel`), probes named and valued as the brief states, `set` pointers that move the floor
  (`/items/probe-floor/at/pos`) or switch the other light off, `pixel` [4, 4] of a 9 × 9 frame, and one twin each
  that doubles the light's power. The shipped light fixtures are checked only for their values (probe names,
  expected, within, distance, and the light's kind and parameters in their documents), since the stub can't know
  their geometry.
- **Tool names** `outside-1` (kind `outside`) and `cpu-ref` (kind `reference`); the copying reference reads
  `<its out>/../../ours/out/result.json` and copies the frames it names.
- **A decision** is written as the brief states, `{formula, tolerance}`, with `formula` the `name` the widened row's
  `formula` field reports and `tolerance` its reported tolerance.
- **The planted scan files** above, and the reading of "names a tolerance" as containing `String(number)` of the
  pinned and the widened tolerance as the row's `formula` field reports them.
