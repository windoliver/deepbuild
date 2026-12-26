# Acceptance tests for #4014: screen-probe ray-traced indirect lighting

Written blind, before any implementation, from issue #4014 (its Scope, Fields, design line and four acceptance
criteria), the design sections it links (`node scripts/design-section.mjs --issue 4014`: Light: ray traced, Look:
frame history), its oracle page and the base commit `82944da9d0` ("Merge pull request #6338 …"). No other branch,
worktree or pull request was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof).

## What was read

- Issue #4014, live, and its oracle page (`doneright/oracles/issues/4014.md` on `DeepBuildAI/deepbuild`, branch
  `doneright`). The page links upstream tests for criterion 1 only, both to port: an integrator's energy check and a
  render suite's reference pictures. Neither has a lamp passing a red wall, so nothing is ported; criterion 1 names its own
  reference, our path-traced final, and the suite compares with that.
- For surfaces and patterns only: `tests/acceptance/476/` (`--ray-verdicts`, `granted`, `receipt.light`, `passes_ms`),
  `173/` (live views, `seeks`, a view at rest), `4008/` and `1392/` (a path-traced final), `398/` (CIEDE2000).
- At the base, for names and defaults only: the light policy's fields (`crates/deep-canvas-scene3d/src/sets.rs`), the
  ray passes (`crates/deep-scene3d-render/src/rays*`), the final's options (`crates/deep-gpu-layer/src/finals.rs`) and
  how a view rests (`crates/deep-gpu-layer/src/view3d.rs`).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4014 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4014/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`. `lane.json` runs the folder alone. A test that draws needs macOS's Metal device
and reads `INCONCLUSIVE` elsewhere; a GPU without ray-tracing units reads `BLOCKED`, naming what the adapter granted.
Nothing here passes unrun. `BASE-FAILURE.txt` says what the base does.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text. `twins.json` names the planted program.

| AC | ID | File | What it checks, and the wrong programs it fails on |
|---|---|---|---|
| 1 | `#4014.c040477f` | `ac1-corner-bounce.test.ts` | The corner (below) exported at 64 samples from 0 to 2.5 s, read at 1 s and 2.5 s: over the indirectly lit pixels the mean luminance is within 0.25 EV of the path-traced final of the same frame, and ΔE2000 is under 3 on at least 95% of them. Fails on the base (no screen-probe pass) and on a frame without bounce light, which the same comparison must refuse on ΔE2000 |
| 2 | `#4014.22202e9c` | `ac2-ac4-play-and-seek.test.ts` | Frame 25 (2.5 s at 10 fps) played from 0 and sought from frame 50 (5 s): one pixel hash as a render-back while the lamp passes, and one for the frame a live view settles on while the lamp pauses. Fails on the base and on anything carried between frames |
| 3 | `#4014.fdf4043d` | `ac3-gather-time.test.ts` | Frames 10 to 49 of the corner live at 1920 × 1080, 16 px tiles, 16 rays a probe: the gather's GPU time at the 95th percentile, judged against 2.5 ms with the machine's load. A second test holds the judge: slow and quiet reads `FAIL`, slow and loaded `INCONCLUSIVE`, no time or no frames never `PASS` |
| 4 | `#4014.78d85424` | `ac2-ac4-play-and-seek.test.ts` | `render_back_reads_previous_probe_radiance` must fail criterion 2's check on the canonical frame |

## Assumed surfaces

The base lacks each of these. The tests read nothing else it lacks.

1. **The light policy's fields**, as the issue writes them: `light_policy.gi.mode: "screen_probes"`, `gi.tile_px: 16`,
   `gi.rays_per_probe: 16`, beside the base's `gi.bounces` and `gi.history`. The tests write all three, so they don't
   depend on the defaults. (The base ignores unknown keys inside `gi`.)
2. **The gather's pass**: `passes_ms` (`timings: true`) lists the gather under a name that starts with
   `scene3d.screen_probe`, in canonical and in live frames, and only where screen probes ran. Criterion 3 times the sum
   of every pass so named.
3. **The planted name** `render_back_reads_previous_probe_radiance`, given to `deep-gpu run --planted`: a canonical
   frame's gather reads the probe radiance the frame drawn before it left.

## The corner

A white floor (ρ 0.7), a red wall (ρ 0.7, 0.06, 0.06) along it, a white back wall and a white cabinet that shades part
of the floor beside the red wall, all matte and untextured. A 100 lm point lamp at 1.4 m is carried along the red wall,
`passing` from 0 to 5 s without a stop, or `pausing` at the same place from 2 to 4 s. The other sides are open and the
sky is black, so the lamp is the only light and light bounced four times or more is almost nothing.

## Readings

- **Canonical** is a render-back (criteria 2 and 4) or an export (criterion 1). Both have the look's frame history and
  `gi.history` on, so a frame that lets either in is caught.
- **The path-traced final** is the export of the same scene with `export.frames: "path_traced"`, 1,024 samples and its
  default 8 bounces, which is all the light there is. The document's `gi.bounces: 2` and its irradiance probe's
  `bounces: 2` carry the light to three bounces; the open corner leaves little beyond. The final's document holds no
  irradiance probe, since paths need none.
- **Indirectly lit pixels** are those where, in red, green or blue, bounced light is at least a tenth of the path-traced
  final's light, so the lit floor the red wall tints counts beside the cabinet's shadow. The bounced light is the final
  less the real-time frame drawn with ray-traced shadows, no `gi` and no irradiance probe, so the screen probes never
  choose their own pixels. They must cover at least a tenth of the picture.
- **Mean luminance in EV** is log2 of the ratio of the two means over those pixels. **ΔE2000** is taken per pixel
  between the linear targets in CIELAB under D65, linear 1 as white, at an exposure of scale 1 with no tone map.
- **A settled live frame** is one drawn once the view rests: it reports all of the look's export samples drawn,
  `settling: false` and history `none`. A view rests only where nothing moves, so the lamp pauses around 2.5 s for this
  half of criterion 2, and the canonical half keeps it moving.
- **An M3+ reference Mac** is one whose adapter reports ray class `hardware`. **Under load**: a reading over the limit
  while the 1-minute load is at or above the core count is `INCONCLUSIVE`, not a failure. A GPU that other sessions
  share can still slow a reading while the CPU's load is low.
- Criterion 3's first 10 frames are cold and left out.
