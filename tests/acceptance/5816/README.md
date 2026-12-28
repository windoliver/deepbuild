# Acceptance tests for #5816: light-level reads the exposed frame at the precision its 1e-4 bound needs

Written first, blind, from issue #5816 ("light-level can't pass: the exposed frame is half-float pre-tone light times
the exposure, 5 to 8 times past its 1e-4 bound": its Scope, its two acceptance criteria and its Proof line), the design
section it links and base commit `ca92cdb4a4` ("Merge pull request #5770 …"), by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5816, and issue #2217 for what `surface-back` is (it arrives with open PR #5803 and isn't on main at the base).
- `docs/technical-design.md`: How we know version 0 works (Rendering relations; the parity suite's lanes, twins and
  waivers).
- At the base: AGENTS.md; `crates/deep-gpu-layer/src/relation.rs` (the eight relations, `light-level`'s 1e-4 rule and
  its reason, `pixel (x, y) of exposed reads <scaled>, the relation gives <base>`), `full_lane.rs` (the lane's fixtures
  and rows), `view3d_reply.rs` (the `exposed` frame: the half-float pre-tone readback times the exposure on the CPU, and
  `exposure_after_tone_map`'s branch there), `main.rs` (the `--planted` table), `crates/deep-scene3d-render/src/lib.rs`
  (`LINEAR` is `Rgba16Float`; `read_pre_tone` reads half floats); `scripts/parity-suite.json` (the full lane's eight
  relation fixtures, each with its planted twin, and the waiver of `parity/relation/light-level.scene`),
  `scripts/parity-suite.mjs` and `scripts/parity-runner.mjs` (how the full lane runs and how a waiver ends);
  `crates/deep-gpu-layer/fixtures/parity/relation/`; the #458 relations suite (`tests/acceptance/458/relations/`:
  README, helpers.ts, light-level.test.ts, relations.test.ts, BASE-FAILURE.txt), whose helpers these tests import and
  whose light-level file one test runs, both unchanged.

## What the base already does, which these tests don't credit

On this Mac (Apple M5 Max, Metal), at the base:

- `full_lane` answers PASS for the seven relations other than light-level, and FAIL for
  `parity/relation/light-level.scene`: "light-level: pixel (0, 0) of exposed reads 0.0032285850029438734, the relation
  gives 0.00322500872425735", the issue's numbers.
- The `relation` call on #458's light-level fixture returns two `exposed` frames that differ past 1e-4 relative on
  169,419 channels, at 63,807 of 64,000 pixels, the worst 2.2e-2 (bloom on); the base side is lit past 0.01 over 51,241
  pixels.
- `node scripts/parity-suite.mjs run full`: the seven other relations read PASS, each own run passing and its twin
  failing; light-level reads BLOCKED under its waiver, its twin `light_cut_absolute_illuminance` failing.
- `--planted exposure_after_tone_map` turns exposure-doubles' row to FAIL; `--planted light_sum_clamped` moves every
  shown frame of the two fixtures. The shown frames are the same across runs, and `live` and `export` draw the same
  pixels.

So criterion 1's three tests fail at the base, and criterion 2's three pass there, as a criterion that says "keep"
must: its third test is what shows its checks fail on a wrong program (BASE-FAILURE.txt).

## Run them

Both files build `deep-gpu` (`cargo build --locked --bin deep-gpu`, into this checkout's `target/`, as #458's helpers
do) and draw on Metal, so the folder runs alone (`lane.json`). `keeps.test.ts` runs `node scripts/parity-suite.mjs run
full` with a store of its own, whose runner reads `target/debug/deep-gpu`: leave `CARGO_TARGET_DIR` unset or relative.
`light-level.test.ts` runs #458's light-level file in a child Vitest, which builds `deep-gpu` again (a no-op when it is
current).

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
npm ci                          # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5816 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5816/tsconfig.json
```

Off macOS every test fails with a message starting `INCONCLUSIVE:`. The frame-hash checks compare with readings taken
at the base on one adapter (`BASE_FRAMES` in helpers.ts, keyed by the adapter's name); on another adapter they fail
with a message starting `INCONCLUSIVE:`, never a pass. Each test writes into its own temporary folder and deletes it.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed and with white space collapsed
(`scripts/proof-change.mjs`).

| AC | ID | File | Tests |
|---|---|---|---|
| 1 | `#5816.17d688a6` | light-level.test.ts | (1) one `deep-gpu run`: `full_lane`'s row `parity/relation/light-level.scene` reads PASS, and the `relation` call on #458's light-level fixture answers PASS with two `exposed` frames that this file reads within 1e-4 relative on every R, G and B (the base side lit over at least 5,000 pixels). (2) `tests/acceptance/458/relations/light-level.test.ts`, run in a child Vitest, passes both its tests. (3) the planted twin, `--planted exposed_half_before_exposure`: the `relation` call answers FAIL naming light-level, this file's own reading of the frames it returns finds a channel past 1e-4, `first.target` is `exposed`, the pixel `first.pixel` names is past 1e-4, and the reason names that pixel as `(x, y)` and both sides' values there (each within 1e-6 relative of the value in the frames returned); `full_lane`'s light-level row reads FAIL with a reason naming the relation, the pixel and both values |
| 2 | `#5816.fab85d87` | keeps.test.ts | (1) `node scripts/parity-suite.mjs run full`: every fixture of the full lane but light-level reads PASS, its own run passing and its planted twin failing: the seven relations the base lists keep the base's PASS, and `surface-back`, or any relation the lane holds that the base doesn't, reads PASS where the lane lists it. (2) the frames the app shows (`view3d`, class `live`, the `final` target) of #458's light-level fixture (both sides) and exposure-doubles fixture (both sides) keep the pixel hash (SHA-256 of the decoded 8-bit RGBA pixels) the base gives on this adapter. (3) the twins of those two checks: under `--planted exposure_after_tone_map` the full lane's rows fail the first check, naming exposure-doubles; under `--planted light_sum_clamped` the light-level base side's shown frame fails the second |

## The planted program

| Name | The wrong program | Criterion |
|---|---|---|
| `exposed_half_before_exposure` | The `exposed` frame a relation reads is rounded to half float (IEEE binary16, round to nearest even) before the exposure multiplies it: the base's readback, kept behind the planted name, so each side carries its own half-float rounding | 1 (issue-named) |

The issue names the program but not its name; this job chose it, in the `--planted` table's style. It is reachable only
through `deep-gpu run --planted exposed_half_before_exposure`; at the base it is an unknown planted name (`{"ok":
false, "code": "bad_input"}`, exit 2). Criterion 2 names no wrong program; its twin test uses two the base already has,
`exposure_after_tone_map` (#458: exposure applied after the tone map, so the `exposed` frame doesn't move with it) and
`light_sum_clamped` (#458: the summed light clamped to 1.0 before the tone map).

## Readings where the issue leaves a choice

- **"The full lane"** is read both ways the repo runs it: the `full_lane` call of `deep-gpu run` (its row per fixture)
  for criterion 1, and `node scripts/parity-suite.mjs run full` (each fixture's own run and its planted twins, under
  the suite's waivers) for criterion 2's "keep their results". A waiver of light-level that its PASS ends is no
  finding of these tests.
- **"Keep their results"**: the base's result for each relation it holds, all seven PASS on this Mac (BASE-FAILURE.txt),
  a PASS in the parity suite's full lane needing the relation's twin to fail. `surface-back` isn't on main at the
  base; it is held to PASS only where the lane lists it, as a relation that enters the lane passing.
- **"With every channel within 1e-4 relative"** is #458's own reading: |a − b| ≤ 1e-4 × max(|a|, |b|) on R, G and B
  of every pixel, with no absolute floor.
- **"Naming the pixel and both values"**: the pixel as `(x, y)`, the form the base's relation reasons use, and both
  values as numbers in the reason, each within 1e-6 relative of the value in the frame returned, so any print with
  seven significant digits names it.
- **"A frame the app shows"**: `view3d`'s `final` target drawn as the live view draws it (`class: "live"`), the 8-bit
  frame after the tone map, for the two relations that read `exposed`; its pixel hash is the SHA-256 of its decoded
  RGBA pixels, which moves exactly when a pixel does. The base's hashes are the expected values; they hold on the
  adapter they were read on (GPU rasterized targets are same machine), so another adapter reads `INCONCLUSIVE`.

## Not covered, and why

- `surface-back`'s own fixture and twin when it isn't on main: nothing here needs it, and the test holds it only where
  the lane lists it.
- How frames the app shows are stored (the issue's Scope: not in this task), beyond their pixel hash.
