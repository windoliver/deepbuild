# Acceptance tests for #1914: simplify, tangents, pack and KTX2 encode on the treasure chest, as one chain that stops at a failed job

These tests were written first and blind, by a job that saw only the issue, its design sections and the base commit (`974eb6fc0`). No implementation of #1914 exists there: `packages/jobs/engine` is missing, so every test fails at the base (BASE-FAILURE.txt). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1914: scope, fields, its four criteria and its Proof line. The IDs below are the first 8 hex characters of each checkbox text's SHA-256 (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `node scripts/design-section.mjs --issue 1914`: Asset job and its as-built notes (#1910, #1911, #4595, #1912, #4615, #1913, #3035, #3570).
- The owner's surface brief for #1914: the extension `packages/jobs/engine` (`deepbuild/engine`) with the kinds `simplify` (`meshoptimizer@1.3.0`), `tangents` (`mikktspace@1.0.0`), `pack` (`deep-pack@1.0.0`) and `texture.encode` (`ktx@4.4.2`), their params, outputs, output checks and plants under `DEEP_1914_PLANT`; the hub's chained input `{name, job: {kind, tool, params, inputs}, output}`, the BLOCKED answer `{status, on: {kind, tool, key, status, reason, check}, cause}`, the spawn log (`process.starting` with `{run, cwd}`), the hub plants `job-chain-last-output` and `job-reencode-no-ask`, and a tool's `terms: {identifiers: "keep"}` with the `reencode` input; the instrument `packages/jobs/engine/check/ktx.cjs`. A correction to the brief, given mid-draft: the terms rule goes by the file's bytes however they are given, so a file made by a tool with those terms and given by path is held too.
- At the base, for surfaces only: the suites `1912` (the world, `deep_job` runs, stored outputs, kept nothing, plants that wrap a tool folder), `1911-redraft-4615` (the .glb reader and writer, the chart measures; copied, since suites don't import each other) and `509/helpers.ts` (answering an ask with `deep inbox answer`); `packages/hub/src/jobs.ts` (held and refused replies, the authority ask's options), `packages/extension-host/src/jobs.ts` and `job-kinds.ts` (a tool's `{params, inputs}` on stdin, its folder as `cwd`, a kind's qualification fixtures), and `packages/jobs/unwrap` and `packages/jobs/bake`, whose tools were run on their own once to fit the chest (below).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1914.44bd94e7` | `ac1-chest-jobs.test.ts` | the chest (two boxes, each side cut 9 × 9, 1,944 triangles) unwrapped by `planar-unwrap@1.0.0` at 256 px/m into 1,024 px with padding 32: no flipped triangle and no two charts overlapping; baked in atlas mode at 1,024 (base_color, normal, metallic, roughness, emission, padding 16); packed into an ORM `{r: 1, g: roughness, b: metallic}`: 1,024 px, every texel (255, roughness red, metallic red, 255); simplified with levels of 1,600 and 500 triangles: roots `lod1`, `lod2`, each within 90% to 100% of its target, the receipt's counts those, and every LOD vertex an unwrapped vertex with every attribute (`TEXCOORD_1` too) byte for byte; tangents on uv1: every corner's TANGENT unit, orthogonal to a NORMAL that is its flat face's, w ±1 with one handedness, and along its flat chart's ∂position/∂u within 0.1°; each of the five jobs rerun is a cache hit on the same hashes. Twins: plant `drops-uv1` fails `simplify.levels` naming a level and `TEXCOORD_1`; `tangent-sign` fails `tangents.frame`; `orm-swapped` fails `pack.channels` naming `orm`; each keeps nothing |
| AC2 | `#1914.7b609d40` | `ac2-generated-terms.test.ts` | a PNG made by the suite's own kind `test.generated` on `generated-terms@1.0.0`, which declares `terms: {identifiers: "keep"}`, given by path to `texture.encode`: held on one authority ask naming its hash and that tool, no encode process before the answer; deny, then the same call is refused with no encode process; the same file by hash under other params is held, and after allow it is done with an encode process. The same PNG made by `generated-plain@1.0.0` (no terms) in a fresh hub, and a PNG of the suite's own, are each done with no ask. Twin: under a hub planted with `job-reencode-no-ask` the held test fails (it rejects on the `held` assertion) |
| AC3 | `#1914.b34c61ab` | `ac3-ktx2-color.test.ts` | the chest's bake and ORM encoded as UASTC: base_color and emission declare sRGB with BT.709, normal and ORM linear with unspecified primaries, read from each file's data format descriptor; each passes `ktx validate --gltf-basisu` (exit 0); the baked normal PNG carries no colour tag, and its level 0, decoded with `ktx extract --transcode rgba8`, is no more than 0.01 dB under the receipt's `psnr` against that PNG, measured over BT.709 luma of the 8-bit codes. Twins: plants `normal-srgb` and `tool-defaults` each fail a `texture.encode.*` check naming `normal`, keeping nothing |
| AC4 | `#1914.88a0dbc9` | `ac4-failed-chain.test.ts` | the chest's unwrap on the planted `flip-one@1.0.0` (planar-unwrap behind an entry that mirrors one triangle's uv1) chained under a bake, and that bake chained under an encode: both BLOCKED with no ask, `on` the unwrap on `flip-one@1.0.0`, failed on `unwrap.charts`, the same `on` for both, the cause naming the unwrap, its tool, the chart (read from the tool's own receipt) and the flipped triangle (found by the suite's own measure); the spawn log since the first call holds unwrap processes and 0 bake and 0 encode processes. Twin: under a hub planted with `job-chain-last-output`, after `flip-one` stored a mesh under an earlier key, the chained bake runs and fails `job.chain` naming the input `mesh` and that mesh's hash, keeping nothing |

| File | Holds |
|---|---|
| `helpers.ts` | the world (hub, `deep mcp`, cli socket), installs, job runs with chained inputs, stored outputs, kept nothing, the spawn log by tool folder, asks and answers, the plants, the generated-asset plug-in, the chest's unwrap and bake, the proof |
| `glb.ts`, `measures.ts` | the .glb reader and writer, charts, flips and overlaps in uv1 (copied from `1911-redraft-4615`) |
| `meshes.ts` | LOD roots and triangle counts, LOD vertices against the input's, the tangent frame reader |
| `images.ts` | PNG reading and writing, luma PSNR, the KTX2 data format descriptor, `ktx validate` and `ktx extract` through `ktx.cjs` |
| `fixtures.ts` | the chest and its bake document (waves of position in base colour, roughness and a tangent-space relief; metallic 0.25) |
| `plant/` | the wrapper that runs a tool with `DEEP_1914_PLANT` (`env.mjs.fixture`), the `flip-one` unwrap (`flip-one.mjs.fixture`) and the planted plug-in (`index.ts.fixture`) |
| `generated/` | the generated-asset plug-in: its kind, its two tools and the tool that writes a 64 px PNG |

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1914 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1914/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor.
- **Safety:** every hub folder is under `/tmp/dh1914-*` and removed after its file; the hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process this suite starts is stopped by its PID; nothing leaves 127.0.0.1 and no model is called.
- **The proof** is written to `$TMPDIR/deep-1914-proof/`, one JSON file per test: each job's outputs by hash, the reruns with their `cache`, the KTX2 descriptors and validator reports, the PSNR, the BLOCKED and failed replies and the spawn counts.

## Choices where the brief left room

- **The chest** is suite 1911-redraft-4615's two boxes with each side cut 9 × 9 and welded within each box, 1,944 triangles, counter-clockwise from outside. At the base, `planar-unwrap` run on its own put it in 12 charts at 256 px/m into 1,024 px with padding 32 (extent 784 px) and `unwrap.charts` passed; `deep-bake` run on its own baked all five maps at 1,024 px in about 15 s, every map an untagged PNG (BASE-FAILURE.txt).
- **Each job runs on its own** with its inputs by hash from the store, so each rerun's `receipt.cache` is read step by step; chained inputs are exercised by AC4.
- **The ORM's occlusion** is the number 1, since the bake makes no occlusion map yet; a channel that names a map not given is refused, and the default `orm` names occlusion.
- **LODs at 1,600 and 500 triangles** are held to between 90% and 100% of each target: the simplifier stops at or under its target, and the chest's flat sides let it reach both.
- **MikkTSpace** is judged where it is exact on this mesh: at a vertex all of whose faces share one tangent (a flat chart's inside and edges), the tangent must lie along that face's ∂position/∂u within 0.1°. The sign of w depends on which way v runs, which neither the issue nor the brief fixes, so the test holds every corner to one handedness (w against ∂position/∂v), which an unwrap with no mirrored chart gives; `tangent-sign` is caught by `tangents.frame`, as the brief says.
- **AC2's two asks:** the deny is answered on the first held call and the same call is made again; the allow is shown on a second key (the file by hash with `mips: false`), so a deny's refusal and an allow's run are each read on a fresh ask.
- **AC2's no-ask cases** run in a fresh hub, where no tool with those terms made the bytes; the suite's own PNG differs from the generated one.
- **AC3's PSNR** is held one-sided, as the criterion says ("within the encoder's error"): the measured PSNR may be no more than 0.01 dB under the receipt's. The plants are run with the normal map alone, so the failure has one map to name.
- **AC4's flipped triangle** is found by running the planted tool on its own on the same chest and params and measuring its uv1 (the one face whose winding is against its item's majority); the chart is the tool's own receipt's chart holding that face. At the base, the same wrapper around planar-unwrap flipped face 16 of chart 0, and `unwrap.charts` reported it. `flip-one` flips only when `rotate_charts` holds, so the planted runner's earlier stored mesh comes from the same tool under `rotate_charts: false`.
- **A tool's spawns** are the `process.starting` events whose `cwd`, walked up to the nearest `deepbuild.json`, is that package (by id) and the tool's `run.dir` within it.

## Not used as written

- The issue's oracle (upstream tests pinned by commit for 2 of 4 criteria) lives in another repository this job wasn't given; no oracle test is run here.
- `compress` (`gltfpack@1.3.0`) is named by no criterion, so no test reads it.
