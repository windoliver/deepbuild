# Acceptance tests for #517, Oracle lane: upstream scene-import tests, pinned by commit, run against our import

Written blind by a job that saw only issue #517, the design (`node scripts/design-section.mjs --issue 517`), the base commit
`e922b52486` (`850a2d2bf1` plus the issue's two blind suites) and the owner's surface brief. No implementation of #517 existed or
was read, and no other worktree, branch, stash or PR was looked at. #136's rule applies: a linked test counts only when run against
our output, so every test here runs an upstream case through our scene import (a real hub, `deep_job` with `scene-import@1.0.0`)
and asserts upstream's own expectation, with upstream's numbers, on what we answer. Each test a planted twin of its criterion bears
on also runs that twin and requires the same upstream assertion to reject what it delivers. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Scope: criteria 1 (`#517.4d63eb8b`) and 7 (`#517.7b2dab30`), the two the Oracle page links upstream tests to. The other seven stay
with `../517/`.

## What was read

- `gh issue view 517 --repo windoliver/deepbuild`; the design sections it links; `AGENTS.md`.
- The Oracle page and cases (`doneright/oracles/issues/517.md`, `doneright/oracles/cases/517.json`, branch `doneright` of
  `DeepBuildAI/deepbuild`), and once, to port setups and numbers, the files its table links: the upstream 3D suite's
  `tests/python/bl_usd_import_test.py` (`test_import_unit_scale`, `test_import_native_instancing`, `test_import_animation` and its
  `round_vector`), `tests/files/usd/usd_shapes_test.usda`, and the upstream asset generator's `Output/Positive/Instancing` folder
  (`README.md`, `Instancing_06` and `_07` with their `.bin` and `ValidatorResults`), read from the public upstream at the pinned
  commits. Nothing is read from the private repo at run time.
- The harness: `../517/scene/` (README, `helpers.ts`, `gltf.ts`, `fixtures.ts`), imported read only; `../1984/helpers.ts` and
  `../434-oracle/` (the fetch-by-hash pattern and the shape of an Oracle suite).

## Sources

Every upstream data file a test uses is fetched at run time from the public upstream at its pinned commit
(`https://raw.githubusercontent.com/<repo>/<commit>/<path>`), checked against the SHA-256 and size written in the test, and cached
at `~/.cache/deepbuild-acceptance/upstream/<sha256>`; a fetch that fails or doesn't hash to its pin is `BLOCKED`, naming the URL.
Nothing upstream is committed and no upstream code is copied; each setup and assertion is re-expressed here.

| Criterion | Upstream, pinned commit | File, and what was ported from it | Use | Planted program it rejects | License |
|---|---|---|---|---|---|
| 1 | the upstream 3D suite at `0a185570987c77ae54d4f77fa7888f08609e2b96` | `tests/python/bl_usd_import_test.py`, `test_import_unit_scale`: its case (import `usd_shapes_test.usda`, at 0.01 metres per unit) and expectation (the root scaled by 0.01), at `round_vector`'s 5 places; `tests/files/usd/usd_shapes_test.usda` (6,238 bytes) as the input, its eleven Xforms' translations as the positions | run on our code | none bears: the stage has no instance | the script is GPL-2.0-or-later, so none of it is ported, only the case's values; the stage is read at run time |
| 1 | the same commit | `test_import_native_instancing`: its numbers, 1 real mesh and 6 instances. Its case is a stage the upstream application exports from its own `nested_instancing_test.blend`, so it is re-expressed as a stage the test writes: 2 instanceable rows of one prototype, each holding 3 instanceable leaves of one prototype mesh | port | `copies-mesh-per-instance` | as above; the .blend is not read |
| 1 | the upstream asset generator at `3d99767e9a67fbfe109f0d298c1e8d909bcac9db` | `Output/Positive/Instancing/Instancing_06.gltf` and `Instancing_07.gltf`, their `.bin` and `ValidatorResults/*.json`: two nodes using one mesh at translations (−0.6, 0, 0) and (0.6, 0, 0), 07's first node scaled (1, −1, 1); the quad's 4 positions and 6 indices; `numErrors` 0. The test writes a stage from those values read at run time (one prototype mesh, two instanceable prims with the nodes' translate and scale), so the import is held to the generator's own file | run on our code | `copies-mesh-per-instance` | MIT; the files are read at run time |
| 7 | the upstream 3D suite at `0a185570987c77ae54d4f77fa7888f08609e2b96` | `tests/python/bl_usd_import_test.py:760-812`, `test_import_animation`: its second armature's numbers (bones `side_a` and `side_b`; at frame 1 each side's dimensions [0.5, 0, 0.5] and turn 0 about z; at frame 5 `side_a` [0.25, 0, 0.25], `side_b` [1, 0, 1], each turned 1.5708 about z), re-expressed as a skinned stage of 2 joints at 24 time codes a second whose animation reaches those values at frames 1 and 5 | port | `drops-animation` | GPL-2.0-or-later: only the case's values; its source `usd_anim_test.blend` is not read |
| 7 | the same lines | `test_import_animation`'s transform case: `cube_anim_xform` at [0, −2, 0] then [3, −2, 0], its child `cube_anim_child_mesh` at [0, −2, 1] then [3, −2, 1] and turned [0, 0, 0] then [0, 1.5708, 0] (XYZ euler), at frames 1 and 5, re-expressed as a stage with those translate and rotateXYZ samples | port | `drops-animation` | as above |

**Not ported**, each with why:

- `test_import_unit_scale`'s second half (scale 1 with the conversion off): our import has no switch to turn the conversion off.
- `test_import_native_instancing`'s point cloud: a points prim is not a node of our import's output (the brief's node list).
- `test_import_animation`'s column armature (`column_anim_armature`, [0.4, 0.4, 3.0] bending to [1.65545, 0.4, 2.38953]): its bones
  and weights exist only in the upstream's .blend, and no stage written from the test's numbers alone reproduces them; its
  blend-shape cube: our scene import carries no blend shapes; its constraint counts and the action's name `ArmatureAction_001`:
  our import names its one clip by the stage's default prim, so the stage's SkelAnimation keeps that name but no assertion reads it.
- The generator's other Instancing models (textures, samplers, skins and animation samplers shared): criterion 1 is two nodes
  sharing one mesh; its sample images: no criterion here reads a picture.
- The Oracle page's range `:760-881` also spans `test_import_volumes` and `test_import_point_instancer`: neither is criterion 7's.

## Criteria to tests

| ID | File (tests) | Upstream assertion, on our import | Rejects |
|---|---|---|---|
| AC1 #517.4d63eb8b | `ac1-instancing.test.ts` (3) | (1) `usd_shapes_test.usda` imports, and each of its eleven Xforms' world translation, in the file's Z-up axes, is its file translation × 0.01 at 5 places. (2) the nested-instancing stage imports to a .glb holding 1 mesh and 6 nodes drawing it. (3) the stages of Instancing_06 and _07: our validator error count is the report's `numErrors` (0); the two quad nodes share one mesh as upstream's do, and each draws upstream's two triangles, front-facing in the same corner order, at the node's world transform within 1e-6 | (2) and (3): `copies-mesh-per-instance`, as `failed` `import.scene` naming `6` (resp. `2`), or a delivered .glb the same assertion fails |
| AC7 #517.7b2dab30 | `ac7-animation.test.ts` (2) | (1) the armature stage imports to one skin whose joints are `side_a` and `side_b` and one animation; at frames 1 and 5 (seconds = frame ÷ 24, sampled at that − `extras.start`) each side's plane, skinned by glTF's formula, has upstream's dimensions at 5 places and its turn about the up axis within upstream's 5 places. (2) the transform stage: at frames 1 and 5 `cube_anim_xform`'s and its child's world translations, in the file's Z-up axes, are upstream's at 5 places, and the child's world rotation is the matrix of upstream's XYZ euler, entry by entry at 5 places | both: `drops-animation`, as `failed` `import.scene` naming the clip (`Armature_001`, `usd_anim_test`), or a delivered .glb the same assertion fails |

Test count: 5. `twins.json` maps each criterion ID to the planted names its tests run.

## Files

| File | What |
|---|---|
| `ac1-instancing.test.ts`, `ac7-animation.test.ts` | the tests above, with each upstream pin and number |
| `stages.ts` | the stages the tests write, as text from code |
| `geometry.ts` | node worlds in the file's Z-up axes, front-facing triangles, skinning of a plane's corners at a time, rounding at upstream's 5 places; reads the .glb through `../517/scene/gltf.ts` |
| `helpers.ts` | the upstream fetch by hash, placing a stage in a hub's input folder, the planted hub and its rejection; the hub, install and `deep_job` are `../517/scene/helpers.ts`'s |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's planted names; the folder runs alone; the typecheck |
| `BASE-FAILURE.txt` | the run at the base |

## Run

```sh
npm ci --ignore-scripts
nice -n 10 sh scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/517-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/517-oracle/tsconfig.json
```

The hub needs the debug `deep-hook` and `deep-evidence` in `target/debug`, as `../517/scene/` does. Each file starts one hub and, for
its planted runs, one hub with `DEEP_517_PLANT`, each in a temp home stopped and removed by `../517/scene/helpers.ts`. The first run
needs the network for the upstream files of `ac1`; a fetch that fails or doesn't hash to its pin is `BLOCKED`, never a pass. No model,
no GPU, no app. The suite strips `GIT_*` from its environment. `lane.json` runs it alone.

## Surfaces this job invented beyond the brief (mine)

1. **Re-expressed stages**: the nested-instancing stage (`/World/Row_1..2`, each `/Leaf_1..3` holding Mesh `Cube`), the generator
   stage (`/World/Node_<i>/Quad`), the armature stage (SkelRoot `Armature_001`, Skeleton `Skel`, joints `side_a` at (−1, 0, 0) and
   `side_b` at (1, 0, 0), a 0.5 × 0.5 plane Mesh of each name bound wholly to its joint, samples at time codes 1 and 5 only) and the
   transform stage (default prim `usd_anim_test`): their names, layout and every value upstream doesn't give are mine.
2. **Upstream's root scale read as node worlds**: since the brief bakes units into node transforms, "the root scaled by 0.01" is
   read as each Xform's world translation being its file translation × 0.01; the gprims (capsules, cones, cubes) are not nodes and
   are not read.
3. **Upstream's object dimensions and turn read from the skinned plane**: the plane's corners skinned by glTF's formula, brought back
   to the file's Z-up axes; dimensions are the lengths of its two rest edges and its spread along the normal, the turn the angle of
   its first rest edge about z.
4. **"Draws alike" for the generator's nodes**: each triangle's world corners, reversed when the world matrix mirrors (glTF's
   front-face rule), matched to upstream's as a set, any rotation of the corner order; upstream's mesh-sharing pattern compared
   by mesh index.
5. **A rejected planted run**: `failed` with `check: "import.scene"`, a reason naming the subject (the node count as a whole word,
   the clip's name), no outputs and the evidence store unchanged; or `done` with a mesh output the same upstream assertion fails.
6. **The upstream-file cache** `~/.cache/deepbuild-acceptance/upstream/<sha256>`, shared with `../434-oracle/`.
