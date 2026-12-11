# Acceptance test for #5327: isolated coloured pixels on steep, high-frequency terrain

Written first and blind, from issue #5327, its parent #969 for context and base commit `ded4ab3592`, by a job that
never saw an implementation, any other worktree, branch, stash or pull request. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5327: scene3d draws saturated red, green, blue or magenta pixels on a terrain plate's steep faces against a
  sand-coloured material; an expression-only plate with a steep sawtooth height, drawn through `deep-show run` with
  `eval` and `pixels: true`, gives 7,072 of them, and the un-eroded plate of #969's `before.png` gives none. Its one
  checkable criterion: "Add a fast test that draws a steep sawtooth plate and counts pixels outside the material's hue.
  It fails on main."
- Issue #969 (Scope, the seven criteria) and its suite `tests/acceptance/969/` (`ac7-taste.test.ts`: the scene, the
  camera and how a frame is read from the evidence store). #5327 links no design section; `node
  scripts/design-section.mjs --issue 969` is BLOCKED (#969 is closed), so its section Builder plate: terrain was read
  by anchor (`docs/canvas-primitives.md#builder-plate-terrain`).
- At the base, for surfaces only: `crates/deep-show/src/main.rs` (the `eval` call and its `pixels` flag, the
  `planted` names), `crates/deep-show/src/modes.rs` (a snapshot's entry), `crates/deep-canvas-scene3d/src/scene.rs`
  (an item with no material is drawn in the look's `muted` role), `tests/acceptance/2014/helpers.ts` (the scenario, the
  build), `tests/acceptance/4858/` (the build through `scripts/lease`, the PNG reader, `lane.json`, `twins.json`) and
  `tests/acceptance/3433/README.md` (a twin that is main's own code). The terrain shader was not read.

## Run it

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/5327 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5327/tsconfig.json
```

The file first brings `deep-show` up to date through `scripts/lease cargo build --locked --bin deep-show
--no-default-features --features full` and copies it to a temporary folder it deletes afterwards. The test itself is
one `deep-show run` process with two calls and one count over one 640 × 480 frame. Nothing leaves the machine; no
model is called. The folder runs alone (`lane.json`).

## The fixture

The issue's reproduction, as one document: `profile: 'scene'`, `size: [640, 480]`, `camera: 'cam'`, `requires:
{modules: {scene3d: '^1'}}`, and two items.

- `ground`, a `plate@1` with no material, whose terrain is `{height: '20 + 12 * abs(position.x - 2 * floor(position.x /
  2) - 1) + 8 * abs(position.z / 1.5 - floor(position.z / 1.5) - 0.5)', size: [256, 256], spacing: 1, tile: 64,
  lod_levels: 1}`: a sawtooth 12 m high every 2 m along x and 4 m high every 1.5 m along z, so neighbouring samples 1 m
  apart differ by up to 12 m, faces of about 85°.
- `cam`, a `camera@1` with `{projection: 'perspective', target: [0, 20, 0], orbit: {azimuth: 35, elevation: 40,
  distance: 360}, fov: 40, near: 0.5, far: 4000}`, #969's taste camera, which frames the whole plate.

The calls are `deep_show` of the document, then `{call: 'eval', doc, t: 0, pixels: true}`; the frame is the eval's
first snapshot, read from the scenario's `evidence` folder by its SHA-256. The surface is the one the issue measured
on, `deep-show run`, rather than a Rust test in the scene3d crate: the issue's count and its control come from that
path, and the test costs one render of about 3 s once the binary is built.

## The hue rule and the threshold

Each pixel of the 8-bit PNG is read as its R, G and B; its chroma is max − min of the three, and its hue the usual
hexcone hue in degrees (none when the chroma is 0).

- **The material's hue is 220°.** The plate names no material, so scene3d draws it in the look's `muted` role
  (`scene.rs`: "the look's `muted` when it names none"), a cool slate grey. That is the hue of the plate's own pixels:
  drawn at the base, #969's un-eroded ridges plate (the issue's "gives none" control, `RIDGES` in
  `tests/acceptance/969/helpers.ts`, same camera) has no pixel of chroma above 12, its plate's pixels around 220°.
  The issue calls #969's material sand-coloured; in this scene it is the look's slate. Either way the rule reads the
  material's hue, not its name.
- **In the material's hue:** chroma at least 1 and hue within 15° of 220°.
- **Outside the material's hue:** chroma at least 32 and hue more than 15° from 220°. 15° keeps all four colours the
  issue names outside: blue (240°), the nearest, lies 20° away; red (0°), green (120°) and magenta (300°) lie 80° to
  140° away. The floor of 32 levels (an eighth of the range) is the issue's "saturated": it lies well above the
  material's own spread (12 at most on the control), so a near-grey pixel whose hue is only 8-bit rounding counts
  neither way. Pixels of chroma 1 to 31 off the material's hue count neither way either.
- **The threshold is none.** The issue's expected value for a plate drawn right is none ("The un-eroded plate … gives
  none"), and its text gives no allowance, so the test asserts 0 pixels outside the material's hue.
- **The guard:** at least half the frame's pixels (153,600 of 307,200) lie in the material's hue, so a program that
  draws no plate, or draws it in another hue, never passes by counting nothing. #969's taste camera frames the whole
  256 m plate; at the base the sawtooth frame holds 233,993 such pixels and the ridges frame 214,872.

The rule was checked on the base's own frames before the test was written (`BASE-FAILURE.txt`): the sawtooth gives
7,806 pixels outside the material's hue (the issue counted 7,072 by its own rule), and #969's ridges plate gives 0. The
count hardly moves with the floor (8,231 at 16, 7,696 at 32 with a 30° band, 5,390 at 64), so the floor doesn't decide
the result.

## Criterion to test

The ID is `scripts/proof-change.mjs`'s rule over the criterion's text (the issue lists it as a plain bullet, not a
checkbox): the first 8 hex digits of SHA-256 of the text, trimmed, white space collapsed.

| ID | File | Test | What it asserts |
|---|---|---|---|
| `#5327.43879c24` | `sawtooth-hue.test.ts` | `the expression-only plate@1 with a steep sawtooth height, drawn by deep-show run's eval with pixels at t 0, has no pixel outside the material's hue` | The show is presented and the eval evaluated, with a 640 × 480 picture; at least 153,600 of its pixels lie in the material's hue (the plate is drawn), and none lies outside it; a failure lists the count by 30° hue band and the first ten pixels with their place, colour and hue |

## The planted wrong program

`twins.json` names `scene3d-as-main`: the merge base's own renderer, which the issue reports and `BASE-FAILURE.txt`
shows failing this test, counting the coloured pixels. It is proven by the merge base's run, so it needs no switch and
no twin folder; the implementation provides nothing for it. If a later change makes the merge base pass this test, the
twin is written as 3433's `lanes-as-main` is: `twins/scene3d-as-main/lines.json`, the merge base's lines of each file
the fix changes, in the line form (`tests/acceptance/1832/README.md`). No second twin is named.

## Run at the base

`BASE-FAILURE.txt`. The deep-show build ran through the lease; the vitest file did not: two tries waited 55 min in all
for a test grant and none came, so the suite's own run at the base is INCONCLUSIVE. Probes of the same binary on the
same scenario, counted by this rule, read 7,806 pixels outside the material's hue on the sawtooth and 0 on #969's
ridges plate. The suite's run at the base is still owed and replaces that note when it is made.

## Not asserted, because the criterion doesn't say so

Where the coloured pixels came from (normals, lighting terms, the tone map), the eroded plate of #969, the plate's
brightness or shading on the steep faces, pixels' exact colours, and how long the render takes: "fast" is met by the
test's shape (one render, one count), not timed.
