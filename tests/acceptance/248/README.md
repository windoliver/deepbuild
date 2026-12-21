# Acceptance tests for #248: many lights in ray-traced light, sampled by importance, with reuse kept display-only

Written blind, before any implementation, from issue #248 (its Scope, five acceptance criteria and Proof line), the
design sections it links (`node scripts/design-section.mjs --issue 248`: Cut, or deferred; Ray-traced light; Light:
ray traced; Light and the light policy), its oracle page, its dependency issues #475, #173 and #446, and the base
commit `a98f272d5d` ("Merge pull request #6162 …"). No other branch or worktree was read. The implementer never edits
these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof). `TASTE.json` is the one file anyone adds
here, and only to record the taste call.

## What was read

- Issue #248, live, and its oracle page (`doneright/oracles/issues/248.md` on `DeepBuildAI/deepbuild`, branch
  `doneright`): no upstream test checks any of the five criteria, so nothing is ported. Every expected value here is
  the issue's.
- Issues #475 (rays, the planted verdicts, receipts), #173 (the live view's window, at rest, seeks) and #446 (light
  without history), for what the base already does.
- For patterns only: `tests/acceptance/475/` and `475-redraft-a/` (`deep-gpu run --ray-verdicts`, `--planted`,
  `view3d`, the receipt's `light`, the taste record), `173/` (the live view's window and its rest), `1634/` (the street
  of 512 lamps, the design's falloff), `419/` (the look's samples, PNG reading), `423/` (JSON helpers).
- At the base, for names only: `crates/deep-gpu-layer/src/view3d_args.rs` (`class`, `from`, `frames`, `capture`,
  `targets`, `receipt`), `view3d_reply.rs` (each frame's `samples: {drawn, settling}`, `pixel_hash`, `final`,
  `linear`), `crates/deep-canvas-scene3d/src/samples.rs` (the look's `samples.export` is 1 to 256, sample 0 sits at the
  pixel's centre), `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy.rays`), and
  `crates/deep-scene3d-render/src/rays.rs` (rays today replace up to four shadowed lights' maps; direct light is still
  the light policy's cut of 32 key lights).

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/248 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/248/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`, in this checkout's `target/`, and plants the spike's verdicts `{"hardware": "yes",
"emulated": "no"}` with `deep-gpu run --ray-verdicts`, as every ray test of #475 does. `lane.json` runs the folder
alone. Every test needs macOS's Metal device and reads `INCONCLUSIVE` elsewhere; on an adapter that grants no ray
queries it reads `BLOCKED`, naming what the adapter granted; a build that gets no grant reads `INCONCLUSIVE`. Nothing
here passes unrun.

## At the base

`BASE-FAILURE.txt`: the type check passes; the suite's run at the base got no test grant in its 60-minute wait, so it
is INCONCLUSIVE, not run. What the base's source says each file would read is below (At the base, by reading).

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped. Each test's title starts `AC<n> #248.<id>`. `twins.json` maps each criterion to its planted programs.

| AC | ID | File | Tests and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#248.7d02c9e0` | `ac1-street.test.ts` | The street of 512 lamps (range 4 m) through the strip view, a render-back at one sample per pixel and the same call at `samples: 4096`: at the pixel over the foot of each of 20 lamps (`lamp_225` to `lamp_282`, every third, of the 64 in view) the reference is lit (at least half what that lamp alone gives by the design's falloff) and the one-sample frame's luminance is within 1% of it. Twin `uniform_light_pick` fails, more than 10 of the 20 pixels reading 0 at one sample, each named |
| 2 | `#248.912604db` | `ac2-seek-play.test.ts` | The coloured street (range 12 m, `lamp_256` ramping), a render-back at 4 samples: frame 15 played from frame 0 in one process and drawn after frame 40 in another has one `pixel_hash`. Twin `reuse_previous_frame_samples` fails, naming frame 15 |
| 3 | `#248.b43b4b62` | `ac3-live-rest.test.ts` | The coloured street with `lamp_256`'s power stepping from 200 to 1,600 lm at frame 19 (20 fps), live with frame history (window 8) and 4 export samples: the view rests from frame 20, and at frames 28 and 40 the live view's final target is within one code value, every channel, of the render-back of that frame at 99% of pixels. Twin `window_reuse_at_rest` fails, naming up to ten of the pixels off |
| 4 | `#248.5c45e146` | `ac4-power-ramp.test.ts` | The street (range 4 m) through the strip view with `lamp_227` ramping linearly from 400 to 1,600 lm over 60 frames (0 to 3 s at 20 fps), exported at the look's 16 samples: the mean luminance of the linear target over the pixels within 2.6 m of its foot rises in every frame. Twin `unstable_split_order` fails, naming the frames that don't rise |
| 5 | `#248.ba353073` | `ac5-taste.test.ts` | Draws the street (range 4 m) from above its side at one sample per pixel and at `samples: 4096`, writes both final targets byte for byte to `docs/evidence/248/` and prints their SHA-256s; reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## Assumed surfaces

The issue and design name the behaviour (every light sampled by contribution from a light tree built each frame,
canonical renders seeded per frame and pixel, the live view's reuse display-only, the cut where rays are off) but no
call or report a test reads it through. Each item below is this job's choice, the most natural extension of the base's
`deep-gpu run` and `view3d`. The implementer provides exactly these.

1. **Direct light with rays.** Where rays draw (`receipt.light: "rays"`, the base's receipt), the direct light of
   every light in the document is sampled from the light tree, with no cut; `light_policy: {rays: "auto"}` asks for it
   as it asks for rays today, and no new field turns it on. With rays off the light policy's cut stays as it is.
2. **`samples: n` on a `view3d` call** of class `export` or `render_back`, n from 1 to 4,096: each frame of the call
   draws n samples per frame in place of the look's `samples.export` (which the design caps at 256), and reports
   `samples.drawn: n` (the base's per-frame report). This is how a 4,096-sample reference of the same frame is drawn.
3. **A channel targeting `items/<light>/params/power`** animates a point light's power in lm at t, as the base's
   channels animate a sun's `params/illuminance`.
4. **Planted programs**, each reachable only through `deep-gpu run --planted <name>`:

| Name | The wrong program | Criterion |
|---|---|---|
| `uniform_light_pick` | Direct light picks one light uniformly among all the document's lights, weighted by their count, in place of by contribution | AC1 |
| `reuse_previous_frame_samples` | A canonical render reuses the light samples of the frame the process drew before it | AC2 |
| `window_reuse_at_rest` | The live view keeps reusing its window's samples once the view rests, in place of converging to the canonical frame | AC3 |
| `unstable_split_order` | The light tree's split order comes from an unstable sort, not from the stable light ID, so a change of power reorders it | AC4 |

## Fixtures

None on disk: every document is built in `street.ts`. The street follows #475's measuring convention: a matte road
(albedo 0.8, no specular lobe) 5,200 m long and 20 m wide whose top is the plane z = 0, seen by orthographic cameras
looking straight down −Z (image right +X, image up +Y), under a black sky.

- **The street** (AC1, AC4, AC5): 512 white `light.point@1` lamps `lamp_000` … `lamp_511` of 800 lm, 3 m above the
  road's centre line at x = 10 k − 2,555 m, each with range 4 m and the defaults otherwise (radius 0.05 m, no shadow, no
  `fill`). A lamp reaches the road within √7 ≈ 2.65 m of its foot and its neighbours stand 10 m off, so every lit road
  point lies in the range of one lamp alone.
- **The coloured street** (AC2, AC3): the same lamps with range 12 m, so each road point lies within reach of two or
  three, coloured red, green and blue in turn (`lamp_000` red). One sample of direct light shows one lamp's colour, so
  the frame depends on which samples drew it, and a program that draws it with another frame's samples shows it.
- **The strip view** (AC1, AC4): 640 m by 6.4 m about (0.1, 0.1) at 3,200 × 32 px, 0.2 m a pixel, so the pools of the
  64 lamps `lamp_224` … `lamp_287` lie whole in the frame and each lamp's foot falls on a pixel's centre (sample 0 sits
  there). With 64 key lights in view, the light policy's cut (rays off, and the base) shades 32 of them, so a pixel
  under a lamp it drops reads 0.
- **The close view** (AC2, AC3): 30 m by 15 m about the origin at 480 × 240 px, inside the road, so no edge is in
  frame; `lamp_255` and `lamp_256` stand in it.
- **The taste view** (AC5): a perspective eye at (0, −45, 35) looking at (0, 4, 0), 60° across, at 960 × 540, so the
  street runs across the picture with its pools of light; the eye stays in the YZ plane, so the picture's up is the
  road's far side.

## The taste call

`ac5-taste.test.ts` draws, with rays on and the hardware class's verdict planted, in one `deep-gpu run`, the street
through the taste view at one sample per pixel and at `samples: 4096`, and writes the two final targets byte for byte to
`docs/evidence/248/street-canonical.png` and `street-reference.png`, printing each SHA-256. They go on
`refs/evidence/248` with `node scripts/evidence-media.mjs push 248 <file>…`, never into main's tree
(`docs/evidence/**/*.png` is ignored). The owner's call goes in `tests/acceptance/248/TASTE.json`: `{"issue": 248,
"criterion": "#248.ba353073", "verdict": "looks_right" | "looks_wrong", "who", "when", "screenshots":
{"street-canonical.png": <sha256>, "street-reference.png": <sha256>}}`. No other test reads a picture to judge it.

## Readings where the issue leaves a choice

- **"A canonical frame"** is a `render_back` call (AC1 to AC3) or an `export` call (AC4); **"one sample per pixel"** is
  the look's `samples.export: 1`; **"a 4,096-sample reference of the same frame"** is the same call with `samples:
  4096`.
- **"20 sampled lit road pixels"** are the pixels over the feet of 20 lamps spread across the 64 in view, every third
  from `lamp_225`; a pixel is **lit** when the reference reads at least half of what its lamp alone gives there (lm ÷ 4π
  cd, the cosine, the inverse square and the window (1 − (d ÷ range)⁴)²; ρ E ÷ π), so a frame that draws nothing there
  fails rather than matching an empty reference. **"Within 1%"** is on the linear target's luminance (Rec. 709
  weights), relative to the reference.
- **"Reads 0 at most of those pixels"** is more than 10 of the 20 reading exactly 0 at one sample.
- **"Reached by play or by a seek"**: played is frames 0 to 15 of one call in a fresh process; sought is frame 40 and
  then frame 15 in another fresh process. The render-back takes the look's 4 samples per frame.
- **"The live view at rest"** is a live call whose document stops changing: `lamp_256` steps from 200 lm (to 0.9 s) to
  1,600 lm (from 0.95 s) at 20 fps, so frame 20 draws as frame 19 does and the view rests from frame 20. **"After its
  window"** is the window's 8 frames on, frame 28; frame 40 is held too. **"The canonical frame"** is the render-back
  of that frame at the look's export samples (4). **"Within one code value"** is every channel of the final 8-bit
  target; **"at 99% of pixels"** allows at most 1% of the frame's pixels off.
- **"Ramps linearly over 60 frames"** is a linear channel from 400 lm at 0 s to 1,600 lm at 3 s, frames 0 to 59 at
  20 fps; **"its lit region"** is the pixels whose centre lies within 2.6 m of its foot, inside its 2.65 m reach on the
  road; **"rises monotonically"** is each frame's mean above the one before; **"the export's samples"** is the look's
  `samples.export: 16`. The ramping lamp is `lamp_227`, at the strip's left end.
- **"Naming them"**, **"naming the frame"**, **"naming the pixels"**, **"naming the frames"**: each failure names its
  pixel (and the lamp over it) or its frame.

## At the base, by reading

The base draws direct light through the light policy's cut whatever the rays, and knows neither `samples` on a call
nor the four planted names. So AC1's and AC5's first tests fail on the reference's `samples.drawn` (1, not 4,096),
AC4's fails because `lamp_227` lies outside the cut and its region reads 0 in every frame, and every twin fails at
`deep-gpu run --planted <name>`, which the base answers `bad_input`. AC2's and AC3's first tests hold properties the
base already has (a canonical frame seeded by nothing earlier; a live view at rest settling to the render-back, #173)
and may pass there; their twins are what prove those tests can fail.

## Not covered here

The light tree's cost and its budgets; spot, area and sun lights in the tree; the live view's reuse while it moves
(display only, never compared); the cut with rays off beyond what AC1's strip shows of the base; shadowed lights among
the sampled ones.
