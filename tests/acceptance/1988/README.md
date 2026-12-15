# Acceptance tests for #1988: BVH mocap becomes a clip that retargets onto a skin, and a skinned FBX keeps its joints, clip and blend shape

Written blind by a job that saw only issue #1988, its design, the base commit (`1dd40ad06a`) and the coordinator's surface brief; no implementation of #1988. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #1988 (`gh issue view 1988`): scope, both criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1988` (Device gate, capture and export: convert brings BVH files in as glTF; outside tools only through private runners kept outside the public repo), and in `docs/canvas-primitives.md` "Asset job": a BVH file converts to a .glb of its joints as nodes, its offsets as their rest pose and its frames as one clip, each joint's rotation composed in the channel order the file lists; a retarget job maps those joints as it maps a skin's; the as-built notes of #1915 (`bone_map`, `retarget`), #1916 (`convert` on a private runner, `convert.glb`) and #1984 (licences on outputs, FBX only through the FBX writer's own tool).
- The coordinator's surface brief: the `convert` call and the tools `bvh-convert@1.0.0` and `fbx-convert@2020.3.7`; the structure each .glb holds; the `convert.glb` check reading a BVH source and failing naming the joint and the frame; `bone_map` and `retarget` and the call reading the retargeted clip from `run-retarget.mjs`; the pinned tool's own reading `fbx-convert --read`; the private runner's contract (`README.md`, `serve.mjs`, `plugin.mjs`, the only files read in that folder); the planted twins as runners of our own.
- At the base, for surfaces only: `tests/acceptance/1984-redraft-b` and `tests/acceptance/1916-redraft-a` (the world, copied and adapted into `helpers.ts`), `packages/jobs/asset-tools/index.ts` (the `convert`, `bone_map` and `retarget` schemas), `mesh/humanoid.mjs` (the humanoid names and required bones), `mesh/serve.mjs`, `mesh/bones.mjs` and `mesh/retarget.mjs` (the retarget's stdin and stdout, the bone map's `asset` and the hip-height rule).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1988.e6b479f7` | `ac1-bvh-motion.test.ts` | **1.** `walk.bvh`, a 17-joint humanoid whose every joint lists `Zrotation Xrotation Yrotation` (the hips with `Xposition Yposition Zposition` first), 4 frames at 0.04 s, the hips keyed Z 90°, X 90°, Y 0° in every frame and every other joint at 0, converts by `deep_job convert {from: bvh, to: glb}` on `bvh-convert@1.0.0` through the private runner; in the animation `motion`, at each frame's time, the direction from the node `Hips` to the node `Spine` (offset (0, 0.125, 0)) in world space is (0, 0, 1) within 1e-6 on each component. **2.** `bone_map` jobs (`humanoid-map@1.0.0`, `require` the profile's required bones) map the converted .glb and `test-skin.glb`, a skin with the same joints and rest pose under another spelling the humanoid profile reads (`mixamorig:Hips`, `mixamorig:Spine1` for the chest, ...); `run-retarget.mjs` retargets `motion` onto the skin; in the clip it writes, the skin's spine points along +Z within 1e-6 at each frame. **Twin:** `bvh-hips-xyz-order@1.0.0`, a runner of our own that writes the same .glb but multiplies the hips' rotations as Rx · Ry · Rz: the .glb it answered points the spine along −X in every frame, and the run is `failed`, its reason naming `Hips` and a frame number of the 4, with no outputs and no new .glb in the evidence store |
| AC2 | `#1988.d5a8beb9` | `ac2-skinned-fbx.test.ts` | **1.** `character.fbx`, an ASCII FBX 7.4 in metres with +Y up: 4 joints (`Hips`, `Spine`, `Head`, `LeftArm`), a 12-point mesh `Body` skinned to all four, one stack `Wave` of 1 s at 30 fps, one blend shape channel `Smile`, converts on `fbx-convert@2020.3.7`: the .glb holds one skin whose joints are the 4 joints by name; an animation named `Wave` whose last key is within 1/30 s of 1 s; and, at 10 seeded times, each joint's world matrix (the animation evaluated LINEAR, rotations by slerp) within 1e-5 on all 16 entries of `fbx-convert --read`'s world matrix. **2.** The mesh naming `Smile` in `extras.targetNames`: every vertex is a control point of the source (within 1e-6), all 12 are reached, and each vertex's `Smile` POSITION delta is the source's within f32 rounding. **Twin:** `fbx-bake-24fps@1.0.0`, a runner of our own whose .glb is the same character baked at 24 fps (25 keys): the run is `failed`, its reason naming `Wave`, with no outputs and no new .glb |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install`), your files seeded in the evidence store, `deep_job` runs, the private runner started and joined through its own `plugin.mjs`, the planted runner (an HTTP server of the test process) and its plug-in written as `plugin.mjs` writes one, the retarget run and the pinned tool's `--read` |
| `glb.ts` | the .glb reader and writer, animation sampling and world matrices |
| `bvh.ts` | the humanoid BVH, a BVH reader and the planted converter, and the test skin |
| `fbx.ts` | the ASCII FBX writer for the character, its curves, and the planted 24 fps .glb |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1988 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1988/tsconfig.json
```

The first two tests of each file need the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, holding the file's tool, and AC2's first test also its `fbx/fbx-convert --read`; where one is missing they end with an error starting `BLOCKED:` naming it, never PASS. The twins need no private runner. `lane.json` runs the folder alone: each file starts a real hub and the private runner. Every folder is under `/tmp/dh1988-*` and removed after the file; every process is stopped by its PID; the planted runner listens on 127.0.0.1 and closes after the file. Nothing leaves the machine and no model is called.

## Choices where the brief left room

1. **"The spine points along +Z".** The direction from the hips' world position to the spine's, so the spine's offset (0, 0.125, 0) seen in world space; each component within 1e-6 of (0, 0, 1). "In every frame" is each frame's time i × 0.04 s, sampled from the clip as glTF LINEAR (slerp for rotations).
2. **The BVH.** Every joint has rotation channels in the order `Z X Y`; the hips also have position channels, all frames `0 1 0`, equal to the hips' offset, so reading position channels as absolute or as added to the offset leaves the spine's direction alone. The hips' rest height is 1 m, so the retarget's hip-height ratio is 1. Units are metres (`unit_scale` 1, the default); `up` is left at its default.
3. **The test skin** is ours, written in `bvh.ts`: the same joints and offsets under another spelling of their names, a skin over all of them and a 4-vertex mesh, so the retarget maps two spellings of one skeleton. Both bone maps come from real `bone_map` jobs; the retarget runs as the job runs it (`node run-retarget.mjs`, one JSON on stdin), since a `retarget` job at the base answers `failed` for its unregistered output checks (coordinator's call).
4. **"Naming the joint and the frame".** The reason holds `Hips` and `frame` followed (within 3 characters) by a number from 0 to 4, so frame numbering from 0 or from 1 both count.
5. **The planted twins** are runners of ours, joined by a plug-in with a digest, as `plugin.mjs` joins the private runner's tools. Each test first checks that the hub sent the file to the twin once and that the twin's .glb is wrong as planted (the spine along −X; 25 keys for 1 s), so the failure it then expects is the hub's verdict on a .glb we know is wrong. The 24 fps twin writes the character from the fixture's own model (`fbx.ts`), not from the bytes it is sent: its joints, skin, mesh and blend shape match the source's, and only the key rate differs.
6. **The FBX fixture** is already in metres with +Y up and front +Z, the frame the tool converts to, so the twin's .glb needs no change of frame to match the source. Every curve is linear between keys on frames 0, 7, 19 and 30, and each joint turns about one axis, so a LINEAR .glb keyed at every 30 fps frame equals the source between frames too, and 7 and 19 aren't 24 fps frames.
7. **The 10 seeded times** are drawn by mulberry32 from seed 1988 in [0, 1) s, written to 6 decimals, and the same strings go to `--read` and to the .glb sampler. Each joint is found in the .glb by its FBX name.
8. **"Within f32 rounding".** For each component, |got − want| ≤ 2⁻²³ × max(|base|, |base + delta|), the base the control point's position; vertices are matched to control points by position within 1e-6. The source's deltas are the fixture's own, which the pinned tool's reading reports unchanged (see BASE-FAILURE.txt).
9. **The clip's duration** is the largest key time in the animation named `Wave`, compared with the stack's 1 s within 1/30 s.

## What wasn't used

LWO, MDD, VTK, TGA and TIFF (scope lines with no criterion); the clip's `weights` channel and the key times of the honest FBX convert (not in the criterion's numbers); `up`, `unit_scale` and `End Site` naming beyond what the twin writes; the `retarget` job's own answer; any file of the private runner other than `README.md`, `serve.mjs` and `plugin.mjs`.
