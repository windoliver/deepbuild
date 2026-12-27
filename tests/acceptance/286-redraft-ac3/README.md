# #286 blind redraft of AC3 and AC9

Written blind from issue #286, the design sections it links (`node scripts/design-section.mjs --issue 286`), its oracle page, the owner's blind brief and the base commit `31ee05376bc179bf1228b105e3093f2c4a4bd951`. No implementation of #286 and no other `tests/acceptance/286*` folder was read.

## Why a redraft

The first draft keyed the elbow in the glb's own clip at 0, 1 and 2 s, played it with a placement from 0 s with no `repeat` or `extend`, and read elbow 90° at 2 s. A placement is active on [start, start + span), and a glTF clip's span is its last key's time, so at 2 s no clip plays and the arm stands at rest. Here both clips are keyed to 3 s, with their last pose held from 2 s, so every pose read (0, 1 and 2 s, and the recording's 0 to 2.45 s) falls inside its placement's active span.

## What was read

- Issue #286: criteria AC3 and AC9 with their expected values, the scope and the fields; AC1 for the eyelid fixture AC9 pictures.
- Design: GPU operator; Operator output; Operator output: vertex steps before skinning; Asset: skinned playback; Asset: meshes.
- The oracle page for #286: criteria 3 and 9 have no upstream test, so every comparison here is ours.
- At the base, for surfaces only: the step list and its typing (`crates/deep-canvas/src/steps.rs`, `crates/deep-canvas-effects/src/check.rs`, `graph.rs`), and the helpers of `tests/acceptance/419`, `428`, `487`, `526/gpu`, `526/evaluation`, `526-redraft-b`, `528/bounds` and `1988`, which this suite imports or follows.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC3 the disc on the forearm | `#286.30c8f7b6` | `ac3-forearm-disc.test.ts`: `AC3 #286.30c8f7b6 a disc painted where bind_position lies within 2 cm of a point on the forearm shows on the same forearm vertices, and on no others, with the elbow bent 0°, 45° and 90°`; `AC3 #286.30c8f7b6 the planted pixel steps that read the posed position, disc_posed_position, move the disc off those vertices, and the check fails naming the vertex at the disc's centre with the elbow at 45° and at 90°` | `disc_posed_position` |
| AC9 the taste call | `#286.eac24c4e` | `ac9-taste.test.ts`: `AC9 #286.eac24c4e the run writes the eyelid at closures 0, 0.5 and 1 with the head turned, the forearm disc at elbow 0, 45 and 90 degrees and a recording of the eyelid closing from the renderer's own output, and the owner's recorded call on exactly those says they look right` | none |

`disc_posed_position` is the first draft's name: its pixel steps read the posed position in place of `bind_position`.

## The fixtures

`fixtures.ts` builds both glbs and both operators in code.

- **The arm** (`armGlb`): one primitive of 6,528 vertices skinned to `upper_arm` and its child `forearm`, whose joint is the elbow at (0, 1.12, 0). The clip `bend` turns the forearm about the axis that faces the camera: 0° at 0 s, 45° at 1 s, 90° at 2 s and 90° at 3 s. The disc's centre is vertex 4032, on the forearm's front 12 cm below the elbow; the graph paints where `distance@1` from `bind_position` to that point is under 0.02 m.
- **The eyelid** (`eyelidGlb`), as AC1 describes it: an eyeball with radii 12, 10 and 11 mm, an upper lid patch on the ball scaled by 1.1 with an `_lid` weight on every vertex (0 at its back edge, 1 from the top of the ball forward) and a still lower lid on the same scaled ball with `_lid` 0. All of it is skinned to `head`, which the clip `close` holds turned 40° about the vertical and tilted 20° about the forward axis. The bone `lid_control` has no weighted vertex; the clip moves it 0, 0.5 and 1 m along x at 0, 1 and 2 s (1 m still at 3 s), and the graph reads that as the closure from its `rest_relative` matrix. The graph turns each lid vertex and its normal by 90° × closure × `_lid` in the ball's normalized space, and paints the white, the iris, the pupil, the skin and the lash line from `bind_position`.

## How each test reads its criterion

- AC3: one `deep-gpu run` of two `view3d` calls. The first draws no operator and evaluates `items/arm#forearm/world` at 0, 1 and 2 s: the elbow must stand at 0°, 45° and 90° within 0.01°, and the run prints the angles. The second paints the disc red on a green, unlit arm, evaluates the same bone and reads the `linear` target through an orthographic camera at 0.75 mm a pixel. Each judged forearm vertex is posed by the evaluated bone and its pixel read: a vertex under 2 cm from the disc's centre in bind space must show the disc, any other the skin, at all three bends. Judged vertices are bound to the forearm alone, lie between the elbow and the wrist, face the camera (normal z at least 0.5) and lie more than 1 mm from the disc's edge, which leaves 646, 45 of them in the disc. No picture is judged by eye here: the reading is numbers from the linear target.
- AC3's twin: the same painted call under `--planted disc_posed_position` must fail that check, naming vertex 4032 with the elbow at 45° and at 90°.
- AC9: one `deep-gpu run` of three `view3d` calls at 960 × 720 and 20 fps: the eye with no operator (poses only), the eyelid closing over 50 frames, and the bending arm. Before a picture is kept, the evaluated `head` and `lid_control` bones must give the turned head within 1e-5 and closures 0, 0.5 and 1 within 1e-5 at 0, 1 and 2 s, and the forearm bone the three elbow angles. The seven files must differ. They go to `docs/evidence/286/redraft-ac3/` (ignored by git), printed with their SHA-256: `eyelid-closure-0.png`, `eyelid-closure-0.5.png`, `eyelid-closure-1.png`, `forearm-elbow-0.png`, `forearm-elbow-45.png`, `forearm-elbow-90.png` and `eyelid-closing.apng`. The test then reads `TASTE.json` beside it: `{issue: 286, criterion: "#286.eac24c4e", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<name>: <sha256>}}`. Without it, or on other pictures, the test reads INCONCLUSIVE, never PASS; `looks_wrong` fails. The owner's call fills it; it is not written here.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/286-redraft-ac3 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and draws on the machine's Metal device, so `lane.json` runs the suite alone with both files slow. `BASE-FAILURE.txt` records the suite's run at the base and says for each test whether it failed for the reason its criterion names.

## Surfaces invented here

The issue, the design and the brief name the surfaces; this suite picks these where they leave them open.

- The bones `upper_arm`, `forearm`, `head` and `lid_control`, the clips `bend` and `close`, and the items `arm`, `eye`, `graph` (the operator) and `paint` (its material).
- A `lid_control` keyed by the glb's own clip, not by a bone channel: both reach the bone's evaluated local transform, which `rest_relative` reads.
- The head's tilt taken about the forward axis, after the turn about the vertical.
- The still lower lid, and the lash line, the iris and the pupil painted by the graph.
- Failure lines that name a vertex as `elbow <degrees>°: forearm vertex <index> lies <mm> mm from the disc's centre in bind space`; the index is its place in the primitive's POSITION accessor.
- The tolerances: 0.01° on the elbow, 1e-5 on the closure and the head's matrix, 1 mm around the disc's edge.
- The picture names, the cameras, the sun and the show sky of `tests/acceptance/428/helpers.ts`.
