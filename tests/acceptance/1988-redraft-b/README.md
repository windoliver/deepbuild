# Blind redraft B of #1988: the two planted converts

Written blind by a job that saw only issue #1988, its design, the owner's surface brief and the base commit (`658b8cd641`). No other draft of #1988, no implementation of it and no git history were read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers one sentence of each criterion, each a planted twin. The criteria's other sentences (the right BVH convert and its retarget, the right FBX convert against the pinned tool's own reading) are covered elsewhere and not tested here.

## What was read

- Issue #1988: scope, both criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [x] ` dropped), computed here: `e6b479f7`, `d5a8beb9`.
- `AGENTS.md`, its Proof section above all.
- `docs/technical-design.md`: "Device gate, capture and export" (the convert job that brings FBX and BVH files in as glTF; outside tools only as your own installs) and Dogfooding.
- At the base, for surfaces only: `packages/jobs/asset-tools/index.ts` (`convert`: params, inputs, outputs, `convert.side`, `convert.glb`, `convert.units`, `runner: true`, `CONVERT_FIXTURES` with `bvh-walk` and `fbx-crate` and their `rows`), its `fixtures/convert/walk.bvh` and `crate.fbx`, and its `check/outside.mjs`, `check/bvh.mjs`, `check/fbx-time.mjs` and `check/formats.mjs` (what `convert.glb` reads, so each plant is wrong in only the one way its sentence names); `packages/extension-host/src/jobs.ts` (`qualify`: a fixture runs on a tool whose own params take it, its `expect` and `rows` are compared, a runner kind's tool must be at `run {url}`) and `job-kinds.ts` (`toolOf`, `takes`, `encodedInputs`); `packages/hub/src/jobs.ts` (a run's answer: `status`, `check`, `reason`, `outputs`; outputs held until every output check passes; a file you put in the evidence store goes to a tool's host with no ask); `packages/evidence/src/index.ts` (where a stored file lives). `tests/acceptance/1989-redraft-a` and `tests/acceptance/1986-redraft-planted` for how a world, a planted tool's server and its plug-in are set up.

## Criteria and files

| AC | ID | Sentence | File | Test |
|---|---|---|---|---|
| AC1 | `#1988.e6b479f7` | "a planted convert that multiplies the hips' rotations in X, Y, Z order (Rx · Ry · Rz) instead of the listed Z, X, Y order (Rz · Rx · Ry) points the spine along −X and fails, naming the joint and the frame" | `ac1-planted-order.test.ts` | the planted `planted-bvh-xyz-order@1.0.0` qualifies on convert's BVH fixture and joins `convert` at `deep install`, and `deep_job list` names it; `humanoid.bvh` (19 joints, the hips listing `Zrotation Xrotation Yrotation`, keyed Z 90° and X 90° in all 4 frames, every other joint at rest, the spine offset along +Y) converts on it with `{from: bvh, to: glb}`; in the plant's own .glb the spine (Hips to Spine, in world space) points along −X within 1e-6 in every frame; the convert answers `failed`, its text names the joint (`Hips` or `Spine`) and a frame (`frame <n>`), it answers no mesh, and the evidence store holds no copy of the plant's .glb |
| AC2 | `#1988.d5a8beb9` | "A planted convert that bakes the clip at 24 fps from a 30 fps source fails, naming the clip" | `ac2-planted-24fps.test.ts` | the planted `planted-fbx-24-fps@1.0.0` qualifies on convert's FBX fixture and joins `convert`; `character.fbx` (ASCII FBX 7.4 at `TimeMode` 6, 30 fps: a 12-vertex body skinned to three joints, one blend shape `Smile`, one clip `Wave` of 1 s keyed every frame on the spine's Z rotation and the blend shape's weight) converts on it with `{from: fbx, to: glb}`; the plant's own .glb keeps 3 joints and 1 blend shape and keys `Wave` at k/24 s, lasting 1 s; the convert answers `failed`, its text names `Wave`, it answers no mesh, and the evidence store holds no copy of the plant's .glb |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools), your files seeded in the evidence store with a licence, the plant's HTTP server on 127.0.0.1, its plug-in written and installed, `deep_job` list and convert runs, and the BLOCKED reasons |
| `plant.ts` | the two planted converts: `bvhRotationsInXyzOrder` (a BVH reader and .glb writer that composes each joint's rotation as Rx · Ry · Rz whatever order the file lists) and `fbxBakedAt24` (an ASCII FBX reader and .glb writer for meshes, UVs by control point, materials and side-file images, skins, blend shapes and clips, baking every clip at 24 frames a second whatever the file's rate) |
| `fixtures.ts` | the humanoid BVH and the skinned FBX character |
| `glb.ts` | a .glb writer and reader, quaternions, a node's world position at a time of the clip, and a clip's key times |

## The planted converts

Each plant is served by the test process on 127.0.0.1 and joins `convert` through its own plug-in: `index.ts` calls `deep.registerJobTool('convert', tool)` with the descriptor in `tool.json`, `{tool, params: {type: object, properties: {from: {enum: [<format>]}}, required: [from]}, run: {url: http://127.0.0.1:<port>/convert}, needs: [], outputs: [mesh, receipt], qualification: {}}`, and `deepbuild.json` declares `job_tools: [{kind: convert, tool, host: 127.0.0.1:<port>}]` with its package digest. `deep install` qualifies each on the one fixture of `CONVERT_FIXTURES` its params take (`bvh-walk`, `fbx-crate`): each writes a .glb and a receipt whose `contents` hold that fixture's `rows`, so it joins.

Each plant is a whole convert, wrong in one way only. Run through the base's own `convert.glb` and contents checks in plain node, the humanoid .glb fails only on the hips' rotation at frame 0, and the character .glb only on `Wave`'s key times; the same plants with the listed order and the file's frame rate pass those checks on both test files and both fixtures. That run is not part of the suite.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1988-redraft-b --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1988-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub. Every folder is under `/tmp/dh1988b-*` and removed after the file; every process the file starts (the hub, `deep mcp`, each `deep install`) is stopped by its PID, and the plant's server is closed. Nothing leaves the machine and no model is called. Neither plant needs the private runner: each is the test's own server, so its absence doesn't block these tests. A missing CLI build or `deep-hook`/`deep-evidence` binary, a hub that doesn't start, a refused `deep mcp` initialize, an asset-tools install that fails, or a convert that answers `BLOCKED` or `held` instead of a verdict ends the test with an error that starts `BLOCKED:` and says "this is not a pass".

The suite was not run here (the drafting machine runs no hub); `tsc` passes and the comment and wait ratchets find nothing in it.

## Twins

`twins.json` names, for each tag, wrong programs of the base's own `convert.glb` check path, each kept as its wrong lines in `twins/<twin>/lines.json` (the line form of `tests/acceptance/1832/README.md`). Each `find` is one whole line that matches once in its file at the base. On each twin the plant's .glb passes every output check, so the convert answers `done` and the test fails at its assertion `the convert fails` (the plant-output assertions before it don't read the check, so they still hold).

| Tag | Twin | File | Wrong line |
|---|---|---|---|
| `#1988.e6b479f7` | `composes-rotations-reversed` | `packages/jobs/asset-tools/check/bvh.mjs` | the expected rotation folds the listed channels with `reduceRight`, so `Zrotation Xrotation Yrotation` is read as Ry · Rx · Rz, which equals the plant's Rx · Ry · Rz when Y is 0 |
| `#1988.e6b479f7` | `premultiplies-each-rotation` | same | each channel's rotation is multiplied on the left (`quatMul(about(…), q)`), the same reversed order |
| `#1988.d5a8beb9` | `time-mode-6-reads-24` | `packages/jobs/asset-tools/check/fbx-time.mjs` | `MODE_RATES` reads `TimeMode` 6 as 24 fps, not 30 |
| `#1988.d5a8beb9` | `keys-even-not-at-rate` | same | a clip's keys are checked to be evenly spaced (k × its own second key time), not at the source's rate |

Checked in plain node, not part of the suite: each twin's edits laid on a temporary copy of `packages/jobs/asset-tools`, every `find` matching exactly once and each edited file passing `node --check`. The base's checks return one finding for each plant (the hips at frame 0; `Wave` keyed at 0.0417 s for frame 1). Every twin returns none on its tag's plant.

## Choices where the brief left room

1. **The humanoid.** Hips (6 channels) with Spine, Chest, Neck, Head, both arms (shoulder, arm, forearm, hand) and both legs (up leg, leg, foot), every joint listing `Zrotation Xrotation Yrotation`; the spine's offset is (0, 0.1, 0). The hips sit at (0, 1, 0) and turn Z 90°, X 90°, Y 0° in every frame. No `up` or `unit_scale` is sent, so the file reads Y up, as BVH is.
2. **"Points the spine along −X"** is read from the plant's own .glb: in every frame, the world position of the Spine node less that of Hips, normalised, is (−1, 0, 0) within 1e-6 on each axis.
3. **"Naming the joint"**: the answer names `Hips` (the joint whose rotations are composed wrong) or `Spine` (the joint whose direction they turn). **"The frame"**: the answer holds `frame <n>`; every frame is wrong, so no one frame is required.
4. **The character.** ASCII FBX, as convert's own FBX fixture is; Y up, metres (`UnitScaleFactor` 100); `TimeMode` 6, 30 fps; joints Hips, Spine, Head; the blend shape moves the top four vertices up 5 cm; the clip `Wave` runs 0 to 1 s, keyed at every 30 fps frame with linear keys.
5. **"Bakes at 24 fps"**: the plant samples each curve at k/24 s from the stack's start to its stop, so its clip lasts the source's 1 s and only its rate differs. The test checks this on the plant's own .glb, so the failure can only be the rate.
6. **"Fails"** is the job's `status` `failed`, by whatever check finds it; **"naming the clip"** is `Wave` in the answer's text. A failed convert answers no `mesh` and stores no copy of the plant's .glb.
7. **Licence.** Each source is put in the evidence store by you (`{role: you, via: drop}`) under `CC-BY-4.0` allowing export and report, so its send to the plant needs no ask.
