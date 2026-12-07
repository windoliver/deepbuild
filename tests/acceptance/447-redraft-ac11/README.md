# Blind redraft of #447.376d1342: zenith transmittance and the probe grid

Written blind from issue #447's title and body, its design sections (`node scripts/design-section.mjs --issue 447`:
Light without history; Light and the light policy; Material; Sky `sky@1`: atmosphere; Light probe `light.probe@1`
and its capture set; Sky `sky@1`: light shafts), its oracle page, `AGENTS.md` and the base checkout at `328477c46`
(`4746e2084` plus the earlier blind suite in `tests/acceptance/447/`). The job that wrote it saw no pull request,
comment, other branch or implementation of #447. The implementing agent never edits these files (AGENTS.md, Proof).

## What was read

- `AGENTS.md`, the issue body, the design sections and the oracle page.
- From the earlier suite, `tests/acceptance/447/helpers.ts` only (imported here), and its `lane.json` and
  `tsconfig.json` for the folder's conventions. Not its README, run record, twins or tests.
- `packages/jobs/asset-tools/mesh/light.mjs` and `run-light.mjs` (the light job, #444, already at the base: it bakes
  an `irradiance-grid@1` of SH L1 radiance per cell on the CPU), `crates/deep-gpu-layer/src/view3d/parse.rs` (how a
  `view3d` call names its document, by path) and `scripts/proof-change.mjs` (the criterion ID).

## Criterion

> At the default atmosphere, the key sun's transmittance from the ground at the zenith is exp(−τ) per channel, about
> (0.936, 0.864, 0.759), within 1%, and the probe grid matches its CPU reference within 3% at 10 floor points with
> under 1% of the lit room's irradiance behind the wall; a planted ozone of half that width gives about (0.931, 0.851,
> 0.758) and fails, naming the channel

Its ID, by `proof-change.mjs`'s rule (SHA-256 of the trimmed, white-space-collapsed text, first eight hex digits), is
`#447.376d1342`; both titles start `AC11 #447.376d1342`.

| Test (`zenith-and-grid.test.ts`) | Judges |
| --- | --- |
| `… the zenith sun's transmittance is exp(−τ) per channel within 1%, and the baked grid as shaded matches its CPU evaluation within 3% at 10 lit floor points with under 1% of the lit room's irradiance behind the wall` | the right program |
| `… a planted ozone of half the width (ozone_half_width) gives about (0.931, 0.851, 0.758) and fails the zenith judgement, naming the green channel` | the planted twin |

## What each test judges

**Zenith transmittance.** A scene document with `sky@1` at `atmosphere: physical` and every other atmosphere field at
its default, the camera on the ground at 1.7 m, and `light.sun@1` `sun` pointed straight down (`at.rot` `[-90, 0, 0]`)
as the sky's sun. One `view3d` frame with `atmosphere: true`; the reading is that frame's `atmosphere.sun.transmittance`
(linear RGB). The judgement: each channel within 1% of exp(−τ), τ the vertical optical depth from 0 to `top` (60 km)
of Rayleigh (β·e^(−h/8 km)), Mie extinction ((3.996 + 4.40)·10⁻⁶·e^(−h/1.2 km)) and the ozone tent (absorption ×
max(0, 1 − |h − 25 km| / 15 km)), integrated numerically by `zenithTransmittance()` in the earlier suite's helpers.
That is (0.9359, 0.8635, 0.7588), the issue's (0.936, 0.864, 0.759). A channel outside 1% is a failure that names it
("the green channel reads …").

**The probe grid.** The earlier suite's two rooms (`roomsDoc()`: a lit room with a 2,000 lm point lamp and a red crate,
a dark room beyond a full-height wall at x 0 to 0.2, a dark sky, and the irradiance probe `grid` over both, spacing
0.5 m, 2 bounces, 256 rays). The grid is baked as the design says: `deep-gpu`'s `light_inputs` call for probe `grid`
gives the job's inputs and their key, the light job's tool (`run-light.mjs`) bakes the grid on the CPU, and the grid is
written into the run's folder named by its SHA-256. A `view3d` frame with `probes: true`, the bake handed in as
`bakes: { grid: { inputs: <key>, grid: <sha> } }`, and `probe_points` at the screen positions of the earlier suite's
10 lit floor points (`FLOOR_LIT`) and 5 floor points behind the wall (`FLOOR_DARK`), projected through the rooms'
camera. Each reported point must lie on the floor within 0.1 m of the one asked (so the judgement reads the place
it means) and have a grid irradiance.

- At the 10 lit points, each channel of the shaded irradiance is within 3% of the CPU reference at the reported
  position and normal.
- At the 5 points behind the wall, each channel is under 1% of the lit points' mean for that channel.

**The planted twin.** `deep-gpu run --planted ozone_half_width` on the zenith scene. Its transmittance must be about
(0.931, 0.851, 0.758), read as within 1% per channel, and the zenith judgement above must fail on it naming the green
channel and neither other one. With 1% bands, red (0.931 against 0.936, 0.5% off) and blue (0.758 against 0.759) stay
inside; green (0.851 against 0.864, 1.5% off) is the channel the criterion's failure names.

## Readings where the issue leaves a choice

- **"The key sun's transmittance from the ground at the zenith"**: the sun item named as the physical sky's `sun`,
  pointed straight down, read from the frame's `atmosphere.sun.transmittance`, a per-channel factor in 0..1.
- **"exp(−τ)"**: τ from the design's default fields over the full 60 km column, with the ozone `width` read as the
  tent's full base (±15 km about 25 km, a 15 km column, as the oracle page's upstream reference test has it). The
  issue's figures follow only from that reading.
- **"Its CPU reference"**: the baked grid's own bytes evaluated on the CPU, the way the renderer should read them:
  SH L1 irradiance (π·Y₀ term plus 2π/3 times the band-1 terms) trilinearly interpolated between cell centres, as
  `gridIrradiance()` in the earlier suite's helpers does. The grid itself comes from the light job, which already runs
  on the CPU at the base; what this criterion holds is that the renderer's reading of it (the GPU's) matches. An
  independent path-traced ground truth is not the reference: a 0.5 m L1 grid cannot meet 3% against one, and the
  criterion says the grid's reference, not the scene's.
- **"10 floor points"**: the earlier suite's `FLOOR_LIT`, all in the lit room on cell centres in x and z.
- **"Under 1% of the lit room's irradiance behind the wall"**: per channel, every point behind the wall reads under 1%
  of the mean over the 10 lit points of the same reading (the grid's irradiance as shaded). The dark room has no light
  of its own and the sky is black, so any reading there is leak.
- **"A planted ozone of half that width"**: a planted program named `ozone_half_width`, reached only through
  `deep-gpu --planted`. The issue fixes what it gives, about (0.931, 0.851, 0.758), and that is what the twin holds.
  Those figures mean an ozone column of about 22.5 km, 1.5 times the default's 15 km (for example a tent whose one
  flank reads the width as its half-width); a tent of literally half the base (7.5 km column) would give about
  (0.9405, 0.8758, 0.7593) instead. Both fail the zenith judgement on green alone, but only the first is "about" the
  issue's figures, so the twin holds the issue's numbers within 1%. If the implementation plants the literal half
  width, this is the disagreement to settle by the issue's owner.
- **The bake handed to `view3d`**: keyed by the probe's ID, with the light inputs' key and the grid's SHA-256 (the
  file lies in the call's `out` folder as `<sha>.grid`), the shape the earlier suite's `View3d.bakes` type declares.

## How to run

```sh
npm ci --ignore-scripts
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH DEEP_LEASE_WAIT=120 CARGO_TARGET_DIR=<own target> \
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/447-redraft-ac11 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/447-redraft-ac11/tsconfig.json
```

The helpers build `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` once per run. Every test draws
on macOS's Metal device; elsewhere it reads `INCONCLUSIVE`. The folder runs alone (`lane.json`).

## Expected at the base

Both tests fail at the criterion's own surfaces, after `deep-gpu` builds: the first because the zenith frame reports
no `atmosphere` (so the grid half never runs), the second because `deep-gpu run --planted ozone_half_width` answers
`{"ok":false,"code":"bad_input"}` and exits 2, the base knowing no such plant. `BASE-FAILURE.txt` holds the run.
