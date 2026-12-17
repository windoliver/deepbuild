# Acceptance tests for #460, part B: the cross lane, model readings and the oracle's own checks

Written blind, from issue #460 ("The perceptual oracle: the blank guard, passes before the frame, FLIP with its
guards, and the cross lane"), the design sections it links and base commit `850a2d2bf1`, by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

This folder holds part B: criteria 6, 7, 8, 16 and 17. Part A (the oracle lane's perceptual verdicts and baselines:
1, 2, 3, 4, 5, 9, 10) is `tests/acceptance/460/`; part C (the pass trail and the lost device: 11 to 15) is
`tests/acceptance/460-trail/`. Each is written by another blind job.

## What was read

- The issue: Scope, the 17 acceptance criteria, Proof.
- `node scripts/design-section.mjs --issue 460`: How we know version 0 works (The canvas parity suite and the
  paragraphs after it) and canvas primitives: Determinism.
- The owner's surface brief for this job: a perceptual fixture's block, how the lane judges one, the cross lane, model
  readings, the `deep-oracle` command line (`check`, `flip`, `delta-e2000`), the oracle's check before a lane uses it,
  the GPU goldens' FLIP (`flip_map`, `flip_source`), and the planted programs.
- At the base, for surfaces only: `scripts/parity-suite.mjs`, `scripts/oracle-lane.mjs`, `scripts/parity-suite.json`,
  `scripts/fetch-lock.mjs`, `tests/acceptance/459/` (README, `helpers.ts`, `fixtures/stub-runner.mjs`),
  `tests/acceptance/458/suite/helpers.ts` (imported read only: `runLane`, `rowOf`, `none`, `failsNaming` and the JSON
  readers), `crates/deep-gpu-layer/src/golden.rs` (the `golden` and `decide` calls of `deep-gpu run`), and
  `tests/acceptance/380/` (README and `goldens.test.ts`, for how a test drives `deep-gpu run`).
- The first lines of Sharma's CIEDE2000 test data at the pin the brief names, for its column names only.

## Criteria

| Criterion | ID | Tests |
|---|---|---|
| AC6 cross lane: a second machine's pixels are readings, INCONCLUSIVE never PASS, evaluated data compares exactly; a second-machine run with the shadow pass removed goes past the ceiling and FAILs naming the fixture | `#460.02f741eb` | `cross.test.ts` (1 + twin) |
| AC7 a model's reading on a failed comparison leaves it FAIL, on a passing one leaves it PASS | `#460.1bb70b65` | `reading.test.ts` (1 + twin) |
| AC8 the oracle reproduces FLIP's own test mean before a lane uses it; the test image moved one pixel misses it | `#460.6de900ca` | `flip-check.test.ts` (1 + twin, and the lane's twin) |
| AC16 the GPU goldens and the oracle lanes give the same FLIP map bit for bit; a goldens path with its own FLIP fails naming the file | `#460.1773cdfa` | `one-flip.test.ts` (1 + twin) |
| AC17 ΔE2000 reproduces Sharma's published pairs within 1e-3 and is symmetric; a ΔE76 misses them naming a pair | `#460.0c21f35b` | `delta-e.test.ts` (1 + twin) |

`twins.json` lists the planted names: `review_decides`, `flip_test_shifted` (`--planted` on `parity-suite.mjs run`),
`test_shifted` and `delta_e76` (`--planted` on `deep-oracle`), `goldens_own_flip` (`--planted` on `deep-gpu run`), and
`there_drops_shadow`, AC6's second-machine run with the shadow pass removed, which is this suite's stub `there` runner
(its plan's `drops_shadow`), not a planted program.

## Run them

```sh
npm ci
DEEP_FETCH_NETWORK=1 node scripts/fetch-lock.mjs fetch \
  https://raw.githubusercontent.com/NVlabs/flip/330a18fa7a487c3de9b86abb960309fdf9e646b6/images/reference.png \
  https://raw.githubusercontent.com/NVlabs/flip/330a18fa7a487c3de9b86abb960309fdf9e646b6/images/test.png
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target DEEP_FETCH_NETWORK=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/460-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/460-oracle/tsconfig.json
```

Each file builds what it uses under `scripts/lease` (`cargo build --locked -p deep-oracle`, `-p deep-show`,
`--bin deep-gpu`) and reads the binaries from `<CARGO_TARGET_DIR or target>/debug/`, resolved against the checkout;
keep `CARGO_TARGET_DIR` relative, since the lane at the base joins it onto the checkout root. FLIP's two images are
read from the fetch cache after `scripts/fetch-lock.mjs fetch` checks them (the lock rows are the implementation's),
and checked again here against the sha256 the brief names. `delta-e.test.ts` fetches Sharma's data on first use
(below) and reaches the network only with `DEEP_FETCH_NETWORK=1`. `one-flip.test.ts` needs macOS: `deep-gpu` opens
the Mac's GPU; elsewhere it fails as `INCONCLUSIVE`, never passing. Every lane test writes into its own temporary
folder (a suite file, a store, documents and stub runners) and deletes it. `BASE-FAILURE.txt` is the run at the base.

## The worlds

A world is a temporary folder: `suite.json`, `store/`, `docs/` and `runners/`, driven through
`node scripts/parity-suite.mjs run oracle | run cross` with `--suite`, `--store`, `--commit`, `--now` and `--planted`.

- The cross world: `lanes.cross = {runner: ["node", "scripts/oracle-lane.mjs", "cross"], ours: [node, runners/ours.mjs],
  there: [node, runners/there.mjs]}`, its fixtures `parity/oracle/<slug>.scene` with `lanes: ["cross"]`, square
  512 × 512 frames, `perceptual: {pooling: "subject", subject: "subject"}`, `comparisons: []` and no twins.
- The oracle world (AC7): `lanes.oracle = {runner: ["node", "scripts/oracle-lane.mjs"], ours, tools: {"outside-1":
  {runner: runners/outside-1.mjs, kind: "outside"}}, review: [node, runners/model.mjs]}`, one light fixture
  (`light-sun`: a sun of 100 lx over a floor, probe `sun-1m` at 100 lx, twin `sun-doubled`) that qualifies `outside-1`
  in the same run as at the base, and two studio fixtures, `studio-passing` (twin `red-subject`) and `studio-failing`,
  each with a baseline `{fixture_hash, flip: 0, gmsd: 0, delta_e: 0}`, `fixture_hash` computed here as the brief
  defines it. The suite file lies outside any git work tree, so the suite file as it is holds the baseline.

## Surfaces this job chose (beyond the brief)

All of these are this job's, marked here so a dispute can name them:

1. **The stub renderer** (`fixtures/stub-renderer.mjs`, laid per side as an executable) reads `<side>.plan.json`:
   `{tool, runner, default, fixtures: {<fixture name>: Look}}`, a `Look` holding `gain`, `subject_gain`, `shadow`,
   `drops_shadow` and `evaluated`. It answers the files-in-and-out protocol as #459's stub does (an exact translation of
   every field, every light stated, effective settings as asked, no time limit) and writes, in render mode, the
   passes `scene_linear`, `base_color`, `normal`, `depth`, `direct`, `shadow` and `object_id` as JSON frames. The
   item `subject` is the centered square half the frame's width (256 px of 512); every other pixel is the first other
   `mark.box@1`. `scene_linear` is the item's material `base_color` × 2 × `gain`, the subject's also × `subject_gain`
   × (1 − `shadow`); `shadow` is the subject's `shadow`; `direct` the suns' illuminance; `object_id` the request's
   `ids`. `drops_shadow` draws no shadow at all. `evaluated` is written byte for byte as `evaluated.json` and named in
   `result.json`.
2. **The stub model** (`fixtures/stub-model.mjs`) reads `model.plan.json`, `{says: {PASS, FAIL}, observations}`, and
   answers the request's `verdict` with that text and both observations: `exposure_tone`, in the closed list, and
   `mood`, outside it, so the attached reading keeps one and counts one `dropped`.
3. **The scenes.** The studio's subject is green (`[0, 1, 0]`) on gray walls under one sun. In AC6 the subject lies
   in full shadow on both machines (`shadow: 1`, so ours draws it black), the second machine's pixels are 1.02 × ours
   over the whole frame, and the planted second machine also draws the subject lit: green against black, which this
   job expects FLIP to put past 0.95 over the subject. In AC7 the failing fixture's oracle is 0.6 × ours over the whole
   frame, and the passing fixture's two sides are equal. The worlds keep every frame's first values apart (wall grays
   0.18 and 0.2, the whole-frame gains), since the base's tone-map memo keys a frame by its first 64 values and size.
4. **`there` reports ours' tool with another runner version** (`0 on the second machine`), so its renders never share
   an oracle cache key with ours'.
5. **Where verdicts are read.** AC6: the row's `verdict`, `reason`, `reading` and `oracle.perceptual` (`flip`, `gmsd`,
   `delta_e`, `guards[].name`, `reading`, `ceiling`) and `oracle.evaluated` as exactly `{verdict, here, there}`. AC7:
   the row's verdict, `oracle.tools.outside-1.verdict` and its `perceptual.verdict` must all read PASS or FAIL, and
   `perceptual.reading` must be `{says, observations: [the kept one], dropped: 1}`. AC8's lane test reads the cross
   row's `verdict` and `reason`.
6. **AC8.** "At the version the crate builds" is read as `Cargo.lock` holding nv-flip 0.1.2 and the check reporting
   `flip_commit` 330a18fa…; the planted check's reason must hold `0.159691` and the measured mean as printed or at six
   decimals; the lane's own twin runs in the cross lane, where no tool needs qualifying.
7. **AC16.** FLIP's `reference.png` is blessed as the golden and `test.png` judged against it, so both programs take
   reference then test. A relative `flip_map` is read under the scenario's `out`. The oracle's map must hold
   width × height f32 values whose mean is within 1e-5 of 0.159691, and both programs' `source` must be the same
   string; the planted path's `flip_source` must be a file of the checkout other than the oracle's.
8. **AC17's data** is fetched on first use under this suite's own pin (`helpers.ts`, `SHARMA`: the URL at palette
   commit 71011dee…, sha256 2ae10bfe…, 1,879 bytes) into `~/.deepbuild/fetched/palette/<commit>/…`, read by its header
   names `lab1_l … delta_e`. Symmetry holds when each pair and its swap differ by at most 1e-9.
9. **Commits and clock.** Each run gets its own commit ID and a `--now` from 2026-12-01 on, an hour apart.
