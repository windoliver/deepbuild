# Acceptance tests for #1660: ambient occlusion leaves open surfaces alone

Written blind, before any implementation, from issue #1660 (its Scope, three acceptance criteria and Proof line), the
design sections it links (`node scripts/design-section.mjs --issue 1660`: How we know version 0 works, Decided, Light
and the light policy) and the base commit `a98f272d5d` ("Merge pull request #6162 …"). No other branch, worktree, pull
request or session was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof).

## What was read

- Issue #1660, live, and for context only the issues it links: #418 (the look's ambient occlusion), #475 (ray-traced
  light and its ambient occlusion), #458 (the parity suite's planted twins), #310 and #136.
- The design sections above: Wrong programs (a criterion is proved only by a test that fails on a wrong program), the
  canvas parity suite (pixel numbers hold on one machine) and the Ray-traced light row of Decided.
- For surfaces and patterns only: `tests/acceptance/418/` (look@1 `ao` and its fields, `view3d`, the `linear` and `ids`
  targets, a `sky@1` giving only ambient light), `tests/acceptance/475/` (`light_policy` with `effects: ["ao"]` and
  `ao.length`, the test seam build, `--ray-verdicts`, `rays: "off"` on a call, `receipt.light`, the `adapter` call and
  BLOCKED without ray queries, `lane.json`, this README's shape), `tests/acceptance/423/` and `419/` (JSON and PNG
  helpers, the sampled look) and `crates/deep-gpu-layer/src/main.rs` (the `--planted` table).
- At the base, for names only: `crates/deep-gpu-layer/src/view3d_args.rs` (`rays` on a call, the target names),
  `crates/deep-gpu-layer/src/timing.rs` and `seam.rs` (the `adapter` reply's `name`, `granted`, `ray_class`),
  `crates/deep-gpu/src/seam.rs` (the ray verdicts: the shipped ones say no to both classes),
  `crates/deep-canvas/src/camera.rs` (+Y up, an orbit's eye, the field of view across the wider side) and
  `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy`'s fields; rays are not drawn in the figure class and below).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1660 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1660/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`, into this checkout's `target/`. `lane.json` says the lane runs this folder alone.
Every drawing test needs macOS's Metal device and reads `INCONCLUSIVE` elsewhere. A ray-traced test on an adapter that
grants no ray queries reads `BLOCKED`, naming the adapter. Nothing here passes unrun.

## At the base

`BASE-FAILURE.txt`: the type check passes; the suite's one run at the base is INCONCLUSIVE, not run. Its test grant
came, but the cold leased build of `deep-gpu` had not finished when the hour for testing was up, so it was stopped by
PID before any test drew. Read from the base's source, each twin test would fail at its `deep-gpu run`, which answers
the unknown `--planted` name with `bad_input`; every surface the right-program tests reach exists at the base, so they
would draw and judge, with an outcome not observed.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped. Each test's title starts `AC<n> #1660.<id>`. `twins.json` maps each criterion to its planted programs.

| AC | ID | File | Tests and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#1660.7e3dfc90` | `ac1-plane.test.ts` | The 100 m plane at 10°, 45° and 80° from grazing, each drawn with occlusion off and through look@1 `ao` at 8 and 16 samples, half and full resolution, in one process: every plane pixel farther than the occlusion radius in screen space from the frame's edge keeps its linear R, G and B within 1% of occlusion off. Twin `ao_without_normal_offset` fails with a failure that names the view (`at 10° from grazing`, …) and says the plane reads darker |
| 2 | `#1660.fac980db` | `ac2-sphere.test.ts` | The unit sphere alone, drawn with occlusion off and through the same four look@1 `ao` settings: every pixel more than 2 px inside its silhouette in the occlusion-off frame's object-ID target keeps its linear R, G and B within 1% of occlusion off. Twin `ao_counts_behind_silhouette` fails, saying the sphere reads darker |
| 3 | `#1660.8e61d607` | `ac3-rays.test.ts` | On this Mac's adapter with ray queries, the plane at the three views and the sphere, each drawn with occlusion off and with ray-traced occlusion (the receipt names `rays`), meet AC1's and AC2's bounds on the same pixels. Without ray queries the test fails `BLOCKED: the adapter "<name>" grants no ray queries …`. Twin `ao_rays_without_offset` fails on the plane, naming the view, and on the sphere, each reading darker |

## Assumed surfaces

The issue and design name the fixtures, look@1 `ao` with its samples and resolution, ray-traced occlusion, linear
targets and the object-ID pass, but not the calls, fields and replies a test reaches them through. Every item below
but the last already exists at the base, from #418's and #475's suites; this suite reuses it as those suites do.

1. **`deep-gpu run` with `view3d` calls**: one scenario `{out, calls}` on stdin and one answer line, all of a
   comparison's frames drawn in one process, so they come from one machine. Each call is `{call: "view3d", doc, look,
   size, frames: 1, capture: [0], targets: ["linear", "ids"]}`; frame 0's reply names `linear` (little-endian f32
   RGBA, rows top down, named by its SHA-256 with extension `f32`), `ids` (an RGBA PNG whose pixel holds pick ID r +
   2⁸ g + 2¹⁶ b + 2²⁴ a) and `picks` (pick ID to item ID).
2. **look@1 `ao`**: `"none"` for occlusion off, else `{radius: 0.5, strength: 1, samples: 8 | 16, resolution: "half" |
   "full", multi_bounce: true, specular: true}`, every field but the issue's two at #418's defaults. The rest of the
   look is #419's plain look at one sample a pixel.
3. **The documents** (`helpers.ts`): `sky@1` with `ambient_top` equal to `ambient_low` ([1, 1, 1]) for the uniform
   ambient, and no light item; `material@1` (base colour 0.8, roughness 1, `specular_level` 0) named by an item's
   `material`; `mark.box@1` and `mark.sphere@1`; `camera@1` in perspective with `orbit {azimuth, elevation, distance}`
   and `fov`; budget class `showpiece`, since rays are not drawn in the figure class and below.
4. **`light_policy: {rays: "auto", effects: ["ao"], ao: {length: 0.5}}`** on every document, so ray-traced occlusion
   reaches as far as the look's radius. **`rays: "off"` on a `view3d` call** draws that call with today's light: the
   occlusion-off reference (with `ao: "none"`) and every screen-space draw. A ray-traced draw leaves `rays` out and
   takes the look's `ao` at 8 samples, half resolution, as #475's occlusion fixture draws with the look's `ao` on.
5. **`receipt: true`** on a ray-traced draw, whose `receipt.light` must be `"rays"`, so a draw that fell back to
   today's light can't pass for ray-traced occlusion.
6. **The ray test seam** (#475's): `deep-gpu run --ray-verdicts <file>` with `{"hardware": "yes", "emulated": "no"}`,
   and the `adapter` call first in the same process. Its `granted` must hold `ray_query`; otherwise the ray-traced test
   is BLOCKED, naming the reply's `name`, `granted` and `ray_class`. The shipped verdicts at the base say no to both
   classes, so without the seam no Mac would grant ray queries.
7. **Planted programs** (new), each reachable only through `deep-gpu run --planted <name>`, each wrong in every
   configuration its criterion draws:

| Name | The wrong program | Criterion |
|---|---|---|
| `ao_without_normal_offset` | Screen-space occlusion samples its hemisphere from the surface point itself, with no offset along the normal, so samples that barely leave a flat surface read as behind it and darken it at grazing views | AC1 |
| `ao_counts_behind_silhouette` | Screen-space occlusion counts a depth sample that lands outside the silhouette, where the depth target holds what lies behind it or the background, as an occluder, so the limb darkens | AC2 |
| `ao_rays_without_offset` | Occlusion rays leave from the surface point itself, with no offset along the normal, and count a hit at any distance from 0, so a ray can hit the surface it leaves | AC3 |

### Why AC3 has a twin of its own

AC3 is judged by AC1's and AC2's measures, but its pixels come from another program: occlusion rays, not depth
samples. Neither AC1's nor AC2's twin reaches that program, and #475's `ao_rays_unbounded` changes nothing here, since
an open plane or a lone convex sphere has nothing in reach to hit at any distance. Without a twin, a ray-traced draw
whose occlusion never darkened anything would pass AC3 unchallenged. `ao_rays_without_offset` is the ray-traced form of
AC1's wrong program, the self-hit a missing offset gives, and it must fail both fixtures: the plane naming a view, the
sphere reading darker.

## Fixtures

None on disk: every document is built in `helpers.ts`. +Y is up.

- **The plane**: a `mark.box@1` 100 × 0.1 × 100 m whose top face is the plane y = 0, matte 0.8, alone under the
  uniform ambient. A perspective camera, field of view 40° across the frame's 640 px width, frame 640 × 480, orbits the
  origin at azimuth 0, distance 6 m and elevation 10°, 45° or 80°.
- **The sphere**: a `mark.sphere@1` of size [2, 2, 2], radius 1 m, at the origin, matte 0.8, alone under the uniform
  ambient with no ground. The same camera at elevation 20° and distance 6 m, frame 512 × 512, so its silhouette, about
  119 px in radius, stays farther than its occlusion radius in screen space from the frame's edge.

## Readings where the issue leaves a choice

- **A unit sphere** has radius 1 m. **A 100 m ground plane** is 100 m on a side.
- **Seen at N° from grazing** is the orbit's elevation N°: the view axis meets the plane at N° at the frame's centre.
- **The occlusion radius** is the look's `radius`, 0.5 m, #418's default, and `ao.length` is 0.5 m in the ray-traced
  half, so both halves have one radius. **In screen space** it is that radius projected at the plane's view depth z at
  the pixel, 0.5 × f ÷ z with f = 320 ÷ tan 20° px, computed from the camera; a pixel is judged when its centre is
  farther than that from every edge of the frame.
- **The plane's pixels** are those whose object ID is the plane in the occlusion-off frame.
- **More than 2 px inside its silhouette** is a sphere pixel of the occlusion-off frame's object-ID target with no
  pixel of another item or of nothing within 2 px, centre to centre.
- **Within 1%** is each of the linear R, G and B within 1% of the same pixel's channel with occlusion off; a value
  that is not finite fails. A check that judges fewer than 10,000 pixels, or whose occlusion-off pixels average a linear
  luminance of 0.01 or less, fails, so an empty or black frame can't pass.
- **Darkens** is said by the failure: each failing draw counts its pixels darker and brighter apart, and a twin must
  fail with pixels darker.
- **Occlusion off** is the same document drawn in the same process with the look's `ao: "none"` and `rays: "off"`.
- **On the reference Mac**: nothing here gates on the Mac's model, as #475's suite doesn't; the run on the reference Mac
  is the proof, and each frame is compared only with frames from its own process.
- The draws are live, one sample a pixel and no frame history: where nothing occludes, occlusion is 1 however many rays
  or samples a pixel takes.

## Not covered here

Other `ao` settings (radius, strength, `multi_bounce` or `specular` off); render-back and export draws; the live view's
frame history; other views of the sphere; the cross lane on other machines; Macs older than macOS 15.
