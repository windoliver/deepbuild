# Acceptance tests for #460, part A: the oracle lane's perceptual verdicts and baselines

Written blind, from issue #460 ("The perceptual oracle: the blank guard, passes before the frame, FLIP with its guards,
and the cross lane"), the design sections it links and base commit `850a2d2bf1`, by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

This folder holds part A: criteria 1, 2, 3, 4, 5, 9 and 10. Part B (the cross lane, model readings and the oracle's own
checks: 6, 7, 8, 16, 17) is `tests/acceptance/460-oracle/`; part C (the pass trail and the lost device: 11 to 15) is
`tests/acceptance/460-trail/`.

## What was read

- The issue: Scope, the 17 acceptance criteria, Proof.
- `node scripts/design-section.mjs --issue 460`: How we know version 0 works (The canvas parity suite and the
  paragraphs after it) and Canvas primitives: Determinism.
- The owner's surface brief for this job: a perceptual fixture's block, the order the lane judges it in (blank guard,
  passes before the final frame, the final frame's guards, the verdict, baselines and asks, which baseline judges, the
  `baseline` command), frame twins, model readings, the perceptual oracle's command line, the oracle's check before
  use, and the planted programs `asks_on_final_alone` and `review_decides`.
- At the base, for surfaces only: `scripts/parity-suite.mjs`, `scripts/oracle-lane.mjs`, `scripts/parity-suite.json`,
  `scripts/fetch-lock.mjs`, `parity/oracle/white-room.json`, `tests/acceptance/459/` (README, `helpers.ts`,
  `fixtures/stub-runner.mjs`) and `tests/acceptance/458/suite/helpers.ts`. These tests import both helpers read only
  (`at`, `lightFixtures`, `toolPlan`, `oursPlan`, `rowOf`, `list`, `report`, `entryOf`, `none`, `failsNaming`, …) and
  hand every light-fixture request to #459's stub runner.

## Criteria

| Criterion | ID | Tests |
|---|---|---|
| AC1 a black frame from a stub oracle runner: BLOCKED, every other number voided, the report names the blank guard | `#460.03768d76` | `blank.test.ts` (1) |
| AC2 a planted twin with a wrong base color fails on the base-color pass, named first | `#460.36cd1fe1` | `passes.test.ts` (1) |
| AC3 each guard's planted twin on the white-room fixture fails on it, named, structure among them | `#460.3601ec2d` | `guards.test.ts` (2) |
| AC4 p95 for a full scene, the subject's mean for a studio fixture, no RMS gate, a non-square frame without a sensor fit refused before it runs | `#460.fe21987e` | `pooling.test.ts` (2) |
| AC5 only your decision moves a baseline; a run that beats it leaves it; an agent's attempt refused | `#460.18317793` | `baseline.test.ts` (1) |
| AC9 a first baseline asked for only when every pass passes and FLIP is under the ceiling, showing three frames, keyed by the fixture's hash, once; shadow pass differs: no ask, named; planted `asks_on_final_alone` | `#460.0c979c83` | `first-ask.test.ts` (1 + twin) |
| AC10 between baseline and ceiling stays FAIL with "acceptable" attached (planted `review_decides`); a change that edits a document and replaces its baseline is judged on the merge base's, fails and raises one move ask | `#460.31094da6` | `borderline.test.ts` (2 + twin) |

`twins.json` lists the planted programs (`--planted <name>` on `run oracle`), the white-room's five frame twins, AC2's
document twin, AC4's non-square fixture and AC9's fixture whose shadow pass differs.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/460 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/460/tsconfig.json
```

Every test but AC3's first builds `deep-show` and `deep-oracle` with `scripts/lease cargo build --locked -p deep-show
-p deep-oracle`, then fetches FLIP's `images/reference.png` and `images/test.png` at NVlabs/flip
`330a18fa7a487c3de9b86abb960309fdf9e646b6` with `DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch <the two
URLs>` (the network once; the fetcher skips files it already holds), so the lane's check of the oracle can pass. Either
failing is reported as BLOCKED. Every world is a temporary folder (a suite file, a store, documents and stub runners)
deleted when its test ends; AC10's third test makes a git repository in it with `git init`, and every `GIT_*` variable
is dropped before anything runs. `BASE-FAILURE.txt` is the run at the base.

## Surfaces this job chose (beyond the brief)

All of these are this job's, marked here so a dispute can name them:

1. **The stub runner** (`fixtures/perceptual-runner.mjs`, laid as an executable per side). It reads
   `<runner>.plan.json`: #459's plan plus `delegate` (#459's `stub-runner.mjs`, which answers every fixture the plan
   has no picture for: the light fixtures) and `pictures: {<fixture>: Picture}`. A `Picture` may set `background`
   (`{from, to, item}`: a gray gradient left to right, its pixels the item's object ID or 0), `subject` (`{item, box,
   colors, cell}`: a checker of two linear colors in a pixel box, its pixels the item's object ID), `patches` (boxes of
   one linear color drawn over both), `black` (every `scene_linear` pixel 0), `passes` (a number added to that pass)
   and `variants` (a `Picture` merged over it when the request's `variant` is that name). It writes `scene_linear`,
   `base_color` (the subject item's material `base_color` from the request's document on the subject, 0.5 elsewhere),
   `normal` (0, 0, 1), `depth` (2 on the subject, 4 elsewhere), `direct` (10), `shadow` (0) and `object_id`; no
   `display` pass and no real-time renderer; every parameter translated exactly and every `light.*` item listed. It
   appends `{fixture, variant, mode, settings}` to `<plan>.log`.
2. **The stub model** (`fixtures/model.mjs`) writes `{"says": "acceptable: …", "observations": [{"category":
   "color_cast", "number": 1}]}`.
3. **Worlds** hold #459 part A's three light fixtures (`lightFixtures()`) so the tool qualifies in the same run, except
   AC1's world and AC4's non-square worlds. Fixtures are `parity/oracle/<slug>`, a 64 x 64 studio document (`room`,
   `subject`, their materials, a point light), listing all five passes before the final frame at `max` 0.01; the subject
   is the box 16..48 with 8 px cells.
4. **AC3's world** takes the shipped `parity/oracle/white-room.scene` row from `parity-suite.mjs list` (its document,
   settings, perceptual block and its five frame twins; its document twins are left out, since the stub draws the
   same picture for any document) and adds, as your blessing, the baseline `{fixture_hash, flip: 0, gmsd: 0, delta_e:
   0}` of two identical frames. Both sides draw a 256 px checker subject (box 128..384, 32 px cells, orange and blue)
   over a gray gradient. The test asks that the fixture itself read PASS, each twin FAIL with its guard in `guards`,
   and `guards` named in the guards' order.
5. **AC4's pooling** is checked against the FLIP map of the frames the lane compared: the test runs `deep-oracle flip
   <shows.oracle> <shows.ours> --map` on the first-baseline ask's PNGs, taking those PNGs to be the 8-bit frames FLIP
   compared, the oracle's frame as the reference. A 95th percentile is accepted between the 94.9th and 95.1st ranks
   of the sorted map; the subject's mean within 1e-4. "No gate reads RMS": every comparison's pass is one of the five
   passes, every guard's name one of the six, and no key of the row holds "rms".
6. **AC1** checks the blank guard's reason by its pattern, not the side's name or the share's format; "every other
   number voided" means no non-null key named `score`, `flip`, `gmsd`, `delta_e`, `iou` or `crushed` anywhere in the
   tool's result.
7. **AC5** passes `--now` to `baseline` as to every other command, and compares its printed objects exactly to the
   brief's.
8. **AC9's fixtures**: `clean` differs from the oracle by a small patch inside the subject (FLIP under its ceiling);
   `shadow-differs` adds 0.2 to our shadow pass; `past-ceiling` has `ceiling` 0.01 and must FAIL with `ceiling` in
   `perceptual.failed` and no ask. A second run raises no ask for the same hash.
9. **AC10**: the borderline frame's subject differs on its left half; its baseline is all zeros. The move ask's ID and
   `fixture_hash` are the working tree's fixture hash (the edited document's); `perceptual.baseline` reports the
   baseline that judged. The change is a commit on a branch, and the run gets `--base <the merge base's commit>`.
10. **The oracle's binary** is found at `<CARGO_TARGET_DIR or target>/debug/deep-oracle`, resolved against the checkout.
