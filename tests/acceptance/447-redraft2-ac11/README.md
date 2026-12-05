# Second blind redraft of #447.376d1342: zenith transmittance and the probe grid

Written blind from issue #447's body, its design sections (Light without history; Light and the light policy; Material,
with Sky `sky@1`: atmosphere and Light probe `light.probe@1` as `node scripts/design-section.mjs --issue 447` prints
them), its oracle page, `AGENTS.md` and the checkout at `328477c46` (the base `4746e2084` plus the first blind suite in
`tests/acceptance/447/`). The job that wrote it saw no pull request, comment, other branch or implementation of #447, and
of the first suite read only `tests/acceptance/447/helpers.ts`, whose surfaces it imports. The implementing agent never
edits these files (AGENTS.md, Proof).

## What was read

- `AGENTS.md`, the issue body, the design sections and the oracle page for #447.
- `tests/acceptance/447/helpers.ts`: the `deep-gpu run` call shapes (`view3d`, `light_inputs`, `--planted`), the rooms
  fixture with its ten lit and five dark floor points, the light job runner, the grid reader and its CPU evaluation.
- `scripts/proof-change.mjs` (`readIssue`, for the criterion's ID), `packages/jobs/asset-tools/mesh/light.mjs` (what the
  light job writes into a grid) and the conventions of `tests/acceptance/446/` and `tests/acceptance/1018-redraft-ac5b/`.

## Criterion

| Tag | Criterion | Test (`zenith-and-grid.test.ts`) |
| --- | --- | --- |
| `#447.376d1342` | At the default atmosphere, the key sun's transmittance from the ground at the zenith is exp(−τ) per channel, about (0.936, 0.864, 0.759), within 1%, and the probe grid matches its CPU reference within 3% at 10 floor points with under 1% of the lit room's irradiance behind the wall; a planted ozone of half that width gives about (0.931, 0.851, 0.758) and fails, naming the channel | both tests below |

## What each test judges

- `… the key sun's zenith transmittance is exp(−τ) per channel within 1%, and the baked grid as shaded matches its CPU
  reference …`: one `deep-gpu run` of two `view3d` calls.
  - A document with `sky@1` at `atmosphere: physical` and every other atmosphere field at its default, its `sun` a
    `light.sun@1` straight overhead (`toward(90)`), the camera 1.7 m above flat ground. The frame's
    `atmosphere.sun.transmittance` must name the light `sun` and be within 1% of (0.936, 0.864, 0.759) in each channel.
  - The rooms fixture: two rooms split by a 0.2 m wall at x = 0 to 0.2, a 2,000 W point lamp in the west room, a dark
    sky, one irradiance probe `grid` over both rooms (spacing 0.5 m, 2 bounces, 256 rays, the static items). Its
    `light_inputs` go through the light job (`run-light.mjs`) to a grid named by its SHA-256, which the second `view3d`
    call reads through `bakes`. The probe row must be ready and name that grid. At the pixel of each floor point, the
    frame's `probe_points` reading must lie within 0.1 m of the point, face up within 1°, and give an irradiance. At the
    ten lit points each channel is within 3% of the CPU reference at the reading's position and normal; at the five
    points behind the wall each channel is under 1% of the ten lit points' mean in that channel.
- `… a planted ozone of half the width (ozone_half_width) fails …`: the zenith document alone under
  `deep-gpu run --planted ozone_half_width`. The same 1% check must fail, its failures naming the green channel and no
  other.

## Readings where the issue leaves a choice

- **exp(−τ).** The expected values are the issue's (0.936, 0.864, 0.759). The upstream reference's test of transmittance
  to the top of the atmosphere integrates vertical rays over exponential profiles and an ozone tent; held on our output,
  that is τ = σ_R·H_R·(1 − e^(−top/H_R)) + (σ_M,s + σ_M,a)·H_M·(1 − e^(−top/H_M)) + σ_O·width/2 at the design's defaults,
  which gives (0.93594, 0.86354, 0.75881), the issue's values to three places. So the test checks the issue's numbers.
- **From the ground at the zenith.** The sun straight overhead and the camera on the ground; the reading is the frame's
  report of the key sun's transmittance, the value that tints it.
- **The CPU reference.** The design calls the probe grid "spherical harmonics with a visibility term" that the light job
  bakes; the light job is itself the CPU tracer, so the reference the shaded grid is held to is the CPU evaluation of the
  very grid the job wrote: trilinear over cell centres, L1 spherical harmonics turned to irradiance about the normal
  (`gridIrradiance`). For 0.5 m cells over the probe's box the ten lit floor points lie on cell centres in x and
  z, so a visibility term leaves the reference unchanged there. A ground-truth irradiance at the floor is not the reference: the lowest cells sit 0.25 m
  above the floor, which alone moves a point lamp's irradiance by far more than 3%.
- **Where it is read.** At the floor's own pixels, through the frame's `probe_points` (the shaded grid's irradiance at
  that surface), with the CPU reference taken at the position and normal the reading reports.
- **Behind the wall.** Per channel, each of the five dark-room floor points under 1% of the ten lit points' mean, read
  from the same frame.
- **The planted ozone of half that width.** The tent at `width: 15,000` with the same centre and absorption. The issue's
  (0.931, 0.851, 0.758) does not follow from it: a narrower tent holds half the ozone column, so its closed form is
  (0.94052, 0.87581, 0.75929), above the default; the issue's numbers sit the same distance below. Either way red moves
  about 0.5%, green about 1.4% and blue about 0.1%, so only green leaves the 1% band. The test therefore holds what both
  readings share: the check fails and names the green channel alone. It does not pin the planted's absolute values.

## How to run

```sh
npm ci --ignore-scripts
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH DEEP_LEASE_WAIT=120 CARGO_TARGET_DIR=<own target> \
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/447-redraft2-ac11 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/447-redraft2-ac11/tsconfig.json
```

Both tests need macOS's Metal device; elsewhere they end `INCONCLUSIVE`, never a pass.

## Expected at the base

Both fail at the criterion's surfaces, not at an import or a build: the first because the base's `deep-gpu` refuses
`light_inputs` (`{"code":"bad_input","reason":"unknown call"}`), so the grid is never baked; the second because it
refuses `--planted ozone_half_width` (`{"ok":false,"code":"bad_input"}`, exit 2). `BASE-FAILURE.txt` holds the run.
