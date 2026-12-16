# Acceptance tests for #5531: hard camera cuts stay out of shutter samples and the velocity target

Written first and blind, from issue #5531 as given (its three criteria and its Proof section), the design sections it
links and base commit `2f4303fcdd` ("Merge pull request #5637 …"). No implementation existed, and no other worktree,
branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- The issue: three criteria and its Proof ("Use the existing shot, frame and velocity surfaces … A missing target or
  frame is BLOCKED. No new shutter setting or dependence on the last frame is needed").
- `docs/canvas-primitives.md`: Shot, Motion blur, Motion blur: velocity, Look `look@1`: samples, Camera `camera@1`,
  Transition; `docs/technical-design.md`: Wrong programs, Dogfooding. AGENTS.md and ADR 0001.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/view3d.rs` (`at_time`, the samples branch and its adaptive
  `blur::travel` skip, the velocity branch, the core velocity target under `want.velocity`), `view3d_args.rs` (`class`,
  `from`, `targets`), `view3d_reply.rs` (the `velocity` target as f32 x, y a pixel), `main.rs` (`Planted`),
  `crates/deep-canvas-motion/src/shots.rs` and `shots/pose_fields.rs` (`posed`, `shown`, `joined`, a glide's ease),
  `crates/deep-canvas-scene3d/src/samples.rs` (`plan`: eight centred stratified times); the suites
  `tests/acceptance/419/` (whose helpers this suite imports unchanged), `431/`, `458/`, `493/`, `506/`, `4815/`.

## Run them

```sh
sh scripts/lease npm ci        # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5531 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5531/tsconfig.json
```

Each file builds `sh scripts/lease cargo build --locked --bin deep-gpu` (into `CARGO_TARGET_DIR` or `target/`) and
copies the binary to a temporary folder, so `lane.json` runs the folder alone. Off macOS a test fails `INCONCLUSIVE:`.
A frame missing from a reply, or a frame without the `final` or `velocity` target it asks for, fails `BLOCKED:`, never
passes.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`. Each test's title starts `AC<n> #5531.<id>`.

| Criterion | File (tests) | What it asserts |
|---|---|---|
| AC1 `#5531.a58f20b2` | `cut-samples.test.ts` (1 + twin) | Eight centred samples: frame 23 shows A (red panel, marker at x 212–227); frame 24 shows B (blue panel, marker at x 92–107, no red px) and has the final hash of frame 24 with B held across the whole shutter; moving only A's aim leaves frame 24's hash unchanged. `shutter_samples_outgoing_camera` fails naming the first B frame and the outgoing red panel |
| AC2 `#5531.2501dee0` | `cut-velocity.test.ts` (2 + twin) | Frame 24 by seek, playback and lossless export, under velocity blur and under eight-sample blur: every marker-interior pixel of the core velocity target below 0.01 px in x and in y; the final equal to B held's under the same blur and free of red; the three finals equal and the three velocity targets equal; the target read with no motion blur also below 0.01 px. `velocity_open_outgoing_camera` fails naming the velocity target at the marker |
| AC3 `#5531.e4945ad0` | `continuous.test.ts` (2 + twin) | The marker moving at 480 px/s through a single shot reads \|x\| = 10 ± 0.1 px on every interior pixel, under velocity and under eight-sample blur; a linear 0.25 s glide from A into B starting at 1 s reads (−5, 0) ± 0.1 px on the still marker. `shutter_zeroes_motion` loses the control, naming the moving marker |

`twins.json` maps each criterion to its planted name.

## The surface under test

The issue names no call. These are this job's choices, on surfaces the base already has; the implementer builds
exactly these.

1. **`view3d` draws a 3D document through its timeline `shots`** (the base draws through the camera item's own params,
   and only deep-show and the app pose a document with `deep_canvas_motion::shots::posed`). At each time it evaluates —
   the frame's, each motion-blur sample's and both velocity endpoints, t ± s/2, for velocity blur and for the core
   velocity target alike — the camera is posed as the shots pose it, except across a cut: a time on the other side of
   a cut (`join: cut`, the default) from the frame's own time draws through the frame's own shot, as if that shot held
   across the whole shutter. A glide is no cut: its camera keeps its pose evaluated at each time.
2. **The core velocity target** is `targets: ["velocity"]` on `view3d`, as at the base: two f32 a pixel, the travel over
   the shutter in px, x right and y down.
3. **Seek, playback and lossless export** are three `view3d` calls drawing frame 24: seek opens there (`from: 24`,
   one frame); playback plays the live class from frame 0 through 24; lossless export is `class: "export"` from frame
   0 through 24, its frames written as PNG. Each captures frame 24 only. AC1 draws by seek, and reads frame 23, A's
   last, from a call that opens at 23 and plays 24.
4. **Planted programs**, each reached only as `deep-gpu run --planted <name>`, added to `Planted` in
   `crates/deep-gpu-layer/src/main.rs`:

| Name | The wrong program | Criterion |
|---|---|---|
| `shutter_samples_outgoing_camera` | Motion blur by samples draws each sample through the camera as the shots pose it at that sample's own time, so at a cut the samples before it are the outgoing shot's camera; everything else as shipped | AC1 (Proof) |
| `velocity_open_outgoing_camera` | The evaluation at t − s/2, for velocity blur and the core velocity target alike, draws through the camera as the shots pose it at t − s/2, so at a cut it is the outgoing shot's camera; t + s/2 and everything else as shipped | AC2 (Proof) |
| `shutter_zeroes_motion` | Every motion-blur sample and both velocity endpoints, for blur and the core target, are the frame-time evaluation, items and camera alike, so nothing moves over the shutter | AC3 (Proof) |

## Fixtures

Every document is built in `helpers.ts`, with #419's `sessionDoc`, `ortho`, `box`, `unlit`, `DARK_SKY` and `channel`, and
#419's look: tone map none at the exposure whose scale is 1, one look sample, `motion_blur` off or `{method, 180°,
centred, 8 samples, adaptive: true}`. 320 × 180 at 24 fps, `transport: {span: 2 s, frame_rate: 24}`.

- **The scene:** a black sky; one orthographic `camera@1` `cam`, 16 m across (20 px/m), looking along −Z, its own aim
  the origin; a red unlit panel 4 × 6 m at x = −8.5 m and a blue one at x = +8.5 m, both at z = −1; the marker, a white
  unlit 1 m box at the origin, in front of both.
- **The cut:** hold shots on `cam`, `a` over [0 s, 1 s) aimed at (−3, 0, 0) and `b` over [1 s, 2 s) aimed at (3, 0, 0),
  `join: cut`. A sees x −11 to 5 m: the red panel at x 10–90 px and the marker at 210–230 px. B sees x −5 to 11 m:
  the marker at 90–110 px and the blue panel at 230–310 px. Neither sees the other's panel. Frame 24 is t = 1 s; its
  shutter, 1/96 s each side, holds four samples before the cut and four after.
- **B held across the whole shutter:** the same document with the cut at 0.5 s, so frame 24's shutter lies inside `b`.
- **Only A changed:** the cut with `a` aimed at (−4, 1, 0).
- **The control:** one hold shot `only` over [0, 2 s) aimed as B, the marker keyed linearly from x = −24 m at 0 s to
  24 m at 2 s (24 m/s, 480 px/s), so at t = 1 s it sits where B sees it and travels 10 px over the shutter.
- **The glide:** the cut with `b` joined by `glide: {span: 0.25 s}` and `ease: linear`. At frame 24 the glide starts:
  the camera evaluated at t − s/2 is A's hold, at t + s/2 the glide 1/24 of the way, aimed at x = −2.75 m, so the still
  marker, drawn where A sees it, travels −5 px in x and 0 in y.

## Readings where the issue leaves a choice

- **A and B** are two hold shots of one camera, so "the outgoing camera" is that camera as shot `a` poses it.
- **"Equals"** is the final target's hash (an 8-bit PNG) on this machine, at the look's fixed exposure.
- **"The marker interior"** is the marker's pixels where the frame's view draws it, inset by 2 px: x 92–107 and
  y 82–97 under B, x 212–227 under A. Every such pixel is read; the worst is reported.
- **"No streak or outgoing panel survives"**: the frame equals B held's under the same blur, and no pixel is red-led
  (red ≥ 16 with green and blue each at most a quarter of it).
- **"Read the target independently of the adaptive blur skip"**: the core velocity target is read in every drawing,
  under eight-sample blur (where the adaptive skip decides whether blur draws), under velocity blur, and with no
  motion blur, and is judged on its own numbers, never on whether the picture is sharp.
- **"Seek, playback and lossless export agree for each method"**: for velocity blur and for eight-sample blur, the
  three drawings of frame 24 have one final hash and one velocity-target hash, and each meets the criterion.
- **"Shows A / B"**: every pixel inside the panel (inset 4 px) is its pure color (≥ 250 in its channel, ≤ 5 in the
  others) and every marker-interior pixel is white (≥ 250 in each channel). This keeps the equalities from holding on a
  frame that shows neither view.
- **"The motion of its evaluated camera"** for the glide is the travel the camera's poses at t − s/2 and t + s/2, as
  the shots evaluate them, give the still marker: (−5, 0) px, held to the control's 0.1 px. A linear ease makes it
  nonzero at the glide's first frame, where a cut rule applied to a glide would read B's pose instead.

## What the base does

At the base `view3d` doesn't pose the camera from `shots`: every frame draws through `cam`'s own aim at the origin, the
marker at x 150–170 px between slivers of both panels, so no frame shows A or B and every test fails at its
assertions, and the planted names are unknown (`bad_input`). See `BASE-FAILURE.txt`.
