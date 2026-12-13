# Blind redraft A of #1988's planted twins: a BVH convert that multiplies the hips' rotations in the wrong order, and an FBX convert that bakes the clip at 24 fps

Written blind by a job that saw only issue #1988, the design, the base commit (`28dcac2bbc`) and the owner's surface brief; no implementation of #1988 and no earlier draft. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers one sentence of each criterion, each a planted twin. The criteria's other sentences (the honest BVH's spine along +Z, the retarget, the FBX's joint count, duration, world matrices and blend-shape deltas) are covered elsewhere and not tested here.

## What was read

- Issue #1988 (`gh issue view 1988`): scope, both criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [x] ` dropped).
- `AGENTS.md`, its Proof section above all. `node scripts/design-section.mjs --issue 1988` printed no section (the issue is closed, so not among the open issues it reads); the issue's design link is "Device gate, capture and export".
- The owner's surface brief: `convert` in `packages/jobs/asset-tools/index.ts` (`runner: true`, params `from`/`to`, inputs `file` and `side`, outputs `mesh` and `receipt`, output check `convert.glb`, input check `convert.side`, its `CONVERT_FIXTURES`); `qualify` in `packages/extension-host/src/jobs.ts` (a fixture runs on a tool whose descriptor `params` take it, and its `rows` must appear in the tool's receipt `contents`; a tool that takes none of the fixtures is refused); `packages/hub/src/jobs.ts` for the answer's shape (`status`, `check`, `reason`; a failed answer has no `outputs`).
- At the base, for surfaces only: `tests/acceptance/1985/helpers.ts` (the world, a planted tool joined by a plug-in at `run {url}` behind a proxy of the test process) and `tests/acceptance/1984-redraft-b/` (the .glb reader, the "no .glb added" reading). Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs` and `tools.mjs` for its contract.

## Criteria and files

| AC | ID | File | Test |
|---|---|---|---|
| AC1 | `#1988.e6b479f7` | `ac1-bvh-hips-order.test.ts` | `humanoid.bvh` (17 joints; the hips list `Xposition Yposition Zposition Zrotation Xrotation Yrotation`, keyed Z 90° and X 90° in each of 4 frames; every other joint at rest; the spine's offset (0, 10, 0)) is converted on the planted `bvh-hips-xyz@1.0.0`, which joins `convert` with params taking `from: bvh` only. The planted .glb's spine (Spine's world position less Hips') points along −X within 1e-6 at each of the 4 keys; the run answers `failed`, its reason holding `Hips` and a frame number (`frame 2`, `frames 0`, …); it keeps no output and adds no .glb to the evidence store |
| AC2 | `#1988.d5a8beb9` | `ac2-fbx-clip-rate.test.ts` | `character.fbx` (an ASCII FBX 7.4 in centimetres, +Y up, 30 fps: joints Hips and Spine, a box mesh skinned to both, one blend shape `Smile`, one clip `Wave` keying Spine's Z rotation at each of 31 frames over 1 s) is converted on the planted `fbx-at-24fps@1.0.0`, which joins `convert` with params taking `from: fbx` only. The planted .glb's clip `Wave` is keyed at k/24 s, 25 keys over 1 s; the run answers `failed`, its reason holding `Wave`; it keeps no output and adds no .glb to the evidence store |

| File | Holds |
|---|---|
| `fixtures.ts` | the humanoid BVH writer and its rewrite listing the hips as `Xrotation Yrotation Zrotation` with each frame's values moved to match; the skinned ASCII FBX writer |
| `glb.ts` | a .glb reader and writer, an animated node's world matrix at a time, a bone's direction at each key, and the resampling of every clip at a frame rate |
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools), your files seeded in the evidence store with a license, the private runner started and stopped by its PID behind a proxy on 127.0.0.1, a planted tool's plug-in and route, `deep_job` convert runs and the BLOCKED reasons |

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), holding `bvh-convert@1.0.0` and `fbx-convert@2020.3.7`, and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1988-redraft-a --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1988-redraft-a/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub, installs asset-tools and its planted tool's plug-in, and starts the private runner. Every folder is under `/tmp/dh1988a-*` and removed after the file; every process it starts is stopped by its PID; the proxy is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called. A missing runner, a runner whose `GET /report` doesn't list the tool, a missing CLI build or `deep-hook` ends the test with an error starting `BLOCKED:`, never PASS.

## The planted tools

Each is a plug-in written as the private runner's `plugin.mjs` writes one (descriptor `params: {type: object, properties: {from: {enum: [<format>]}}, required: [from]}`, `run {url}` at the proxy, outputs `mesh` and `receipt`), so qualification runs it only on its format's fixtures. The proxy forwards a call to the real runner tool and changes exactly one thing, and only for the test's own source (a call carrying any other file, such as a qualification fixture, reaches the real tool unchanged, so the planted tool answers fixtures like a real converter, receipt `contents` included):

| Planted tool | Forwards to | Changes |
|---|---|---|
| `bvh-hips-xyz@1.0.0` | `bvh-convert@1.0.0` | lists the hips' rotation channels as `Xrotation Yrotation Zrotation` with the frame values moved along, so the real tool, composing in the listed order, multiplies Rx · Ry · Rz with the source's angles |
| `fbx-at-24fps@1.0.0` | `fbx-convert@2020.3.7` | resamples every channel of the .glb's clips at k/24 s from 0 to the clip's end (linear; rotations normalized), so the clip keeps its 1 s but is baked at 24 fps |

## Choices where the brief left room

1. **"Points the spine along −X"**: Spine's world position less Hips' (the bone the spine's +Y offset draws), normalized, at each key of the hips' rotation channel, within 1e-6 per component. Rz(90°)·Rx(90°) takes +Y to +Z; Rx(90°)·Rz(90°) takes it to −X.
2. **"Naming the joint and the frame"**: the reason holds `Hips` and matches `/\bframes?\s*#?\s*\d+/i`.
3. **The skinned FBX** is written as ASCII, which the runner's tool reads. Spine's Z rotation alternates 0° and 20° on each 30 fps frame, so a 24 fps bake can't match the source between its keys. The skeleton has only the joints the skin uses, and the blend shape's weight is 0.
4. **"Bakes the clip at 24 fps"**: the clip's duration is kept and its keys are k/24 s; the planted .glb is checked for exactly that.
5. **"Fails"**: `status: failed` (not `refused`), no `outputs`, and the set of .glb files in the evidence store (first four bytes the binary glTF magic) unchanged by the run.

## What wasn't used

The honest conversions, the retarget, the bone map, the FBX joint count, duration, world matrices and blend-shape deltas; the `side` input; the runner's own plug-in.
