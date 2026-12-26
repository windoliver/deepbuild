# #286 blind acceptance tests, part eyelid

Written blind from issue #286, the design sections it links (`node scripts/design-section.mjs --issue 286`: GPU operator, Operator output, Operator output: vertex steps before skinning, Asset: skinned playback, Asset: meshes), its oracle page, the owner's blind brief for this part, `AGENTS.md`, and the base commit `31ee05376bc179bf1228b105e3093f2c4a4bd951`. No implementation of #286 was read.

## What was read

- Issue #286: criteria AC1, AC3 and AC9, their expected values, and the planted programs AC1 and AC3 name.
- The oracle page for #286: no criterion has an upstream test, so every comparison here is ours.
- At the base, for surfaces only: how an operator's `inputs` are parsed (`crates/deep-canvas-effects/src/graph.rs`: `{from, type}`, `attribute: {name, domain}`), the step names and their argument names (`crates/deep-canvas/src/steps.rs`), how a mesh asset reads `COLOR_0`, and the helpers of the suites `tests/acceptance/487`, `526/gpu`, `526-redraft-b`, `526/evaluation`, `528/bounds`, `419`, `428`, `1988` and `125/probe-redraft-b`, which this suite imports or copies from.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC1 the eyelid closes in the ball's normalized space | `#286.fdcd2a05` | `ac1-eyelid.test.ts`: `AC1 #286.fdcd2a05 at closures 0, 0.5 and 1, with the head turned 40° and tilted 20°, every lid vertex read back from the pre-skin lies at radius 1.1 within 1e-5 in the posed ball's normalized space, where the f64 reference puts it, and each moved normal equals the f64 reference within 1e-4`; one test for each twin | `lid_unscaled_space`, `lid_object_space_after_skin`, `lid_normals_unturned` |
| AC3 the forearm disc stays on its vertices | `#286.30c8f7b6` | `ac3-forearm-disc.test.ts`: `AC3 #286.30c8f7b6 the pixel graph's disc covers the forearm vertices within 2 cm of its centre in bind space, and none beyond, with the elbow bent 0°, 45° and 90°`; one test for the twin | `disc_posed_position` |
| AC9 the taste call | `#286.eac24c4e` | `ac9-taste.test.ts`: `AC9 #286.eac24c4e the run writes the eyelid at closures 0, 0.5 and 1 with the head turned and the forearm disc at elbow 0°, 45° and 90°, with a recording of the eyelid closing, from the renderer's own output, and the owner's recorded call on exactly those says they look right` | none |

`twins.json` lists the planted twins. Each runs as `deep-gpu run --planted <name>` on the same fixture and document as its criterion's first test, and must fail that test's own check as the criterion says:

- `lid_unscaled_space` rotates the lid in the ball's unscaled space. It must carry the lid's top vertex (11 mm above the ball's centre) to 11 mm forward, onto the ball, so a failure names `closure 1: lid vertex 738 lies at radius 1.0000`. The test also asserts the fixture's top vertex lies 11 mm up.
- `lid_object_space_after_skin` applies the rotation in object space after skinning. With the head turned, a failure names a lid vertex at closure 1 and a lid vertex that leaves radius 1.1.
- `lid_normals_unturned` doesn't turn normals. A failure names a lid vertex at closure 1 whose normal differs from the f64 reference.
- `disc_posed_position` reads the posed position in place of `bind_position`. A failure names a forearm vertex inside the disc in bind space that shows no disc at elbow 45° or 90°.

## The fixtures

Both are built in code by `rigs.ts` with `tests/acceptance/1988/glb.ts`'s writer and were checked while writing with the pinned Khronos glTF Validator 2.0.0-dev.3.10 (the release `tests/acceptance/125/probe-redraft-b` loads): 0 errors, 0 warnings, 0 infos; the only messages are the `BUFFER_VIEW_TARGET_MISSING` hints every glb from that writer carries.

- **The eyelid** (`eyelid()`): one primitive of 1,059 vertices skinned to two joints, `head` (at (0, -0.03, -0.02)) and its child `lid_ctl` (at the ball's centre, (0.03, 0.05, 0.06)), which no vertex is weighted to. Vertices 0 to 737 are an ellipsoid eyeball with radii 12 mm across (x), 10 mm up (y) and 11 mm forward (z), each normal the ellipsoid's exact normal; vertices 738 to 1,058 are a lid cap reaching 55° down from the top, on the ball scaled by 1.1 about its centre, vertex 738 its top. Every vertex is weighted to `head` alone. An application-specific attribute `_lid` (f32) is 1 on the lid and 0 on the ball; `COLOR_0` paints the sclera, iris, pupil, lid and lashes. One clip, `blink`, keys over 0 to 4 s: the head turned 40° about y then tilted 20° about z at every key, and `lid_ctl` turned about x by closure × 90°, the closure 0, 0.5, 1, 0.5, 0 at 0, 1, 2, 3, 4 s.
- **The forearm** (`forearm()`): one primitive of 733 vertices skinned to `upper` (at the origin) and its child `fore` (the elbow, at (0.3, 0, 0)). An upper-arm box from x = 0 to 0.3 is weighted to `upper`; a forearm box from x = 0.3 to 0.56, 6 cm tall and 5 cm deep, is weighted to `fore`, its front face (z = 0.025) a grid of 689 vertices 5 mm apart. One clip, `bend`, turns `fore` about z by 0°, 45° and 90° at 0, 1 and 2 s.

## How each test reads its criterion

- **AC1.** One `view3d` of 5 frames at 2 fps (0, 0.5, 1, 1.5 and 2 s) with `preskin: ["eye"]`, over a document that plays `blink` on the eye and gives it a `material@1` whose `op` is the lid operator. The lid operator (`lidOperator()` in `helpers.ts`) has `vertex_space: bind` and `offset_max: 0.02`. It reads `bind_position`, `bind_normal`, the `_lid` attribute and `bone: {of: "eye#lid_ctl", what: "rest_relative"}` as a `mat4x4`. It maps the bind position into the ball's normalized space by `(p - centre) / radii`, turns it by that matrix (a vec4 with w = 0, so only the bone's turn applies), and maps it back. It writes the difference times `_lid` as `vertex_offset`. It turns the normal the same way, multiplying by the radii before the turn and dividing after, and writes it mixed with the bind normal by `_lid` as `vertex_normal`. At frames 0, 2 and 4 (closures 0, 0.5 and 1) each lid vertex the pre-skin wrote is mapped into the posed ball's normalized space by the inverse of the head's palette matrix (computed in f64 from the glb's clip) and the ball's affine map. It must lie at radius 1.1 within 1e-5, and at the f64 reference's point in that space within 1e-5. Its normal must equal the f64 reference's within 1e-4, the reference being the same map in f64 followed by the palette.
- **AC3.** One `view3d` of 5 frames at 2 fps over a document that plays `bend` on the arm under an orthographic camera looking along −z. The arm's `material@1` names the disc operator (`discOperator()`), whose pixel steps read `bind_position` and write `base_color`: yellow within 2 cm of (0.45, 0, 0.025), a point on the forearm's front face, and blue elsewhere. Frames 0, 2 and 4 (elbow 0°, 45° and 90°) are captured as `final`. The test takes each front-face vertex with x from 0.35 to 0.55 and |y| ≤ 0.025 that lies under 1.6 cm or over 2.4 cm from the disc's centre in bind space (319 vertices, 37 of them inside). It projects the vertex's posed position, from the f64 palette of the glb's clip, to its pixel, and that pixel must show the disc inside and the arm outside at every bend.
- **AC9.** One `deep-gpu run` of two `view3d` calls at 960 × 720 with `targets: ["final"]` under a filmic look and a daylight sky: the eyelid over 0 to 2 s at 20 fps (41 frames, `capture: "every"`) from a camera fixed in the world, looking at the turned eye three-quarters on, and the forearm at frames 0, 2 and 4 at 2 fps. The pictures go to `docs/evidence/286/` (ignored by git) under the names below, and the test then reads `TASTE.json` beside it: without it the test fails INCONCLUSIVE, never PASS; a call made on other pictures is INCONCLUSIVE; `looks_wrong` fails. The three eyelid pictures must be three different pictures, and so must the three forearm pictures.
  - `eyelid-closure-0.png` (frame 0), `eyelid-closure-0.5.png` (frame 20), `eyelid-closure-1.png` (frame 40), `forearm-disc-elbow-0.png`, `forearm-disc-elbow-45.png`, `forearm-disc-elbow-90.png`, `eyelid-closing.apng` (all 41 eyelid frames).
  - `TASTE.json` holds `{issue: 286, criterion: "#286.eac24c4e", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<name>: <sha256>}}`, as `tests/acceptance/526/gpu/TASTE.json` does. It is not written here: the owner's call fills it.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/286/eyelid --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and draws on the machine's Metal device, so `lane.json` runs the suite alone with every file slow. `BASE-FAILURE.txt` records the run of AC1 and AC3 at the base and says for each test whether it failed for the reason its criterion names.

## Surfaces invented here

The brief names the surfaces; this suite picks these where it leaves them open.

- The closure reaches the graph as `lid_ctl`'s turn about x (closure × 90°), keyed in the glb's own clip and played by a placement, and read through `bone: {of: "eye#lid_ctl", what: "rest_relative"}`. The head's pose is keyed in the same clip: "turned 40° and tilted 20°" is read as 40° about y, then 20° about z.
- The bone input's type is spelled `mat4x4`; the `bind` inputs are written `{from: {bind: "position" | "normal"}, type: "vec3"}`, as the brief writes them; `_lid` is an f32 SCALAR accessor read as `{from: {attribute: {name: "_lid", domain: "point"}}, type: "f32"}`.
- The steps the graphs use: `sub@1`, `add@1`, `mul@1` and `div@1` on vec3s component by component and on a vec3 and an f32; `mul@1` of the `mat4x4` and a vec4 made by `compose@1 {x, y, z, w}` from `split@1 {x, pick}`'s components; `compose@1` with no `w` makes a vec3; `mix@1 {a, b, t}` of two vec3s by an f32; `distance@1`, `lt@1` against a literal, and `select@1 {f, t, cond}` of two vec3s.
- The operators reach the mesh asset through a `material@1` with `op` that the item names with `material`, and the disc operator's `base_color` output colours the forearm; the document requires the `effects` module and the `showpiece` budget class, as #487's documents do.
- `frames[i].preskin.eye` holds one entry, for the eye's one primitive, its rows in the order of the primitive's POSITION accessor; a vertex is named by that index.
- The failures name a vertex as `closure <c>: lid vertex <index> …` and `elbow <deg>°: forearm vertex <index>, <d> cm from the disc's centre in bind space, shows <paint> (rgb …), <paint> wanted`.
- AC1 also compares each lid vertex's point in the posed ball's normalized space with the f64 reference within 1e-5, beyond its radius, so a program that never moves the lid can't pass on radius alone.
- AC3 reads a vertex's pixel as the pixel its posed position falls in under the orthographic camera (`tests/acceptance/487`'s `orthoPixel`), and judges paint by colour: disc where green and red each exceed blue by 48 or more of 255, arm where blue exceeds green by 24 or more. Vertices between 1.6 and 2.4 cm from the disc's centre and those the bent elbow may hide aren't judged.
- The planted programs' names, the picture names, the stage (cameras, a grey sky for AC1 and AC3 and the show sky of `tests/acceptance/428/helpers.ts` for AC9, a sun), and the fixtures' sizes and placement are this suite's.
