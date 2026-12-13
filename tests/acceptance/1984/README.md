# Acceptance tests for #1984: convert-in, FBX, OBJ, STL, PLY and glTF files become a .glb in metres with +Y up, compressed meshes decoded

These tests were written first and blind, by a job that saw only the issue, its design sections and the base commit (`5e6b5d89b`). No implementation of #1984 exists there: `convert` takes no `side` param or input, its output check `convert.glb` reads neither the source nor `extensionsRequired`, a job's outputs are kept under the license `job output` whatever their inputs carry, and the canvas probe has no `extension_required` refusal. So every test is expected to fail at the base (BASE-FAILURE.txt). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1984: scope, its two criteria and its Proof line. The IDs below are the first 8 hex characters of each checkbox text's SHA-256 (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `node scripts/design-section.mjs --issue 1984` (Device gate, capture and export), and in `docs/canvas-primitives.md` "Asset job" (the inbound convert sentences and #1916's as-built note), "Asset: meshes" (`extension_required`) and "Asset: licences through jobs".
- The owner's surface brief for #1984: the `convert` kind's new param `side` and input `side` (many), the output check `convert.glb`'s new failures (`extension_required`, a source image or buffer no side input holds, a source image with no byte-equal image in the output), licences through jobs in `packages/hub/src/jobs.ts` (each output entry's `license: {name, allows}` and its evidence record's license), the probe's `extension_required` with the lists of read and unread extensions, and the delivered file staying the asset's. A later correction dropped the `derived_from` sentence; nothing here reads `derived_from`.
- At the base, for surfaces only: `packages/jobs/asset-tools/index.ts` and `check/outside.mjs` (`convert`, `runner: true`, and `convert.glb`), `packages/hub/src/jobs.ts` (a runner tool's inputs by hash only, a pinned tool no runner holds BLOCKED with one `job.unblock` ask, output checks before anything is kept, the `failed` reply with `check` and `reason`, `done`'s output entries), `packages/hub/src/core.ts` (job outputs kept with the license `job output`), `packages/evidence/src/index.ts` (a put's license, `get`), `packages/extension-host/src/job-kinds.ts` (a many input sent as a list of base64), suites `1916` and `1916-redraft-a` (the hub world, files seeded in the evidence store as yours, the runner stand-in at `run {url}`), and suite `1994` (a `mesh.asset@1` item's refusal read through `deep-gpu run --backend noop`).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1984.72736549` | `ac1-formats.test.ts` | an OBJ with its MTL and PNG texture (as `side` files, `side: ["chest.mtl", "textures/wood.png"]`), an STL in millimetres with +Z up and an ASCII PLY scan each convert on a runner stand-in's tool to a .glb that the Khronos validator passes with no errors, whose world bounds equal the source's in metres with +Y up within 1e-6 of the box's diagonal, whose deep_job output entry and evidence record carry the source's license (three different licenses, so each output must carry its own source's); the OBJ's .glb holds the texture byte for byte. The FBX sentence (cm, Z up; and the truncated FBX) reads the lane: BLOCKED |
| AC1 | `#1984.72736549` | `ac1-images.test.ts` | a .gltf given its buffer and base color image converts to a .glb holding that image byte for byte; **twins:** the same .gltf without its image file, on a lenient converter that writes the .glb anyway, and a planted converter that drops the texture, each fail with `check: "convert.glb"` naming `textures/wood.png`, name no output, and the .glb the converter wrote isn't in the evidence store |
| AC1 | `#1984.72736549` | `ac1-draco.test.ts` | through `deep-gpu`, a .glb that requires `KHR_draco_mesh_compression` is refused with `extension_required` at `items/asset/params/sha256`, naming the extension and the convert; the same file listing it only in `extensionsUsed` isn't refused with that code. **Twin:** a planted convert-in that copies the Draco .glb through fails `convert.glb` naming the extension and `extension_required`, names no output, and its file is refused by the probe naming the extension. The decoded convert-in (positions bit for bit) reads the lane: BLOCKED |
| AC2 | `#1984.74b0551c` | `ac2-working-copy.test.ts` | through `deep-gpu`, .glb files that require `EXT_meshopt_compression`, `KHR_meshopt_compression` or an unknown vendor extension are each refused at probe with `extension_required` naming it; **twins:** one requiring only extensions the import reads (`KHR_mesh_quantization`, `KHR_texture_transform`, `KHR_materials_unlit`, `KHR_materials_emissive_strength`, `KHR_materials_sheen`) and one listing meshopt only in `extensionsUsed` aren't. The Draco and meshopt + KTX2 working copies read the lane: BLOCKED, after checking the delivered file's bytes in the store are unchanged |

| File | Holds |
|---|---|
| `helpers.ts` | the world (a hub in a temp home with your files seeded in its evidence store under their licenses, `deep mcp`, `deep install`), `deep_job` convert runs by hash, stored outputs and their evidence records, the runner stand-in and its plug-in, the pinned Khronos validator, `deep-gpu` built under the lease and its view3d call, the refusal readers, the lane reader |
| `formats.ts` | the fixtures (an OBJ chest with MTL and PNG, a binary STL bracket in mm with +Z up, an ASCII PLY scan, a .gltf chest with its .bin and PNG, Draco, meshopt + KTX2 and extension-requiring .glb files, a truncated binary FBX) and a .glb writer and reader (world bounds through node transforms, embedded images) |
| `stand-in.ts` | the runner stand-in's converters: OBJ + MTL + texture, STL (mm, +Z up to m, +Y up), PLY, a lenient .gltf converter that skips files it isn't given, and the planted ones (drops images, copies through) |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1984 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1984/tsconfig.json
```

- **One at a time** (`lane.json`): each file starts a hub that runs plug-ins through the supervisor; `ac1-draco` and `ac2-working-copy` build `deep-gpu` (default features) under `scripts/throttle.mjs build` and `scripts/lease` into this worktree's `target/` and copy it out.
- **Safety:** every hub folder is under `/tmp/dh1984-*`, removed after its file; the hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process is stopped by its PID; the runner stand-in listens on 127.0.0.1 only. Nothing is sent off the machine and no model is called. The one fetch is the Khronos glTF Validator, below.
- **The validator** is `gltf-validator` 2.0.0-dev.3.10 from the npm registry, fetched on first use, checked against its pinned sha512 and unpacked into `~/.cache/deepbuild-acceptance/` (never the repo).

## Choices where the brief left room

- **The converters are the runner stand-in's, in test code** (suite 1916's way): OBJ, STL, PLY and .gltf are converted honestly by reading the file and its side files and writing a .glb. The stand-in reads STL as millimetres with +Z up, as the design's defaults say, and maps (x, y, z) to (x, z, −y) / 1000. The tests then judge the stored .glb, its license and the check, which are the product's.
- **Not done in test code:** FBX (only the FBX writer's own tool may read or write it), Draco decoding and meshopt + KTX2 decoding (no decoder for either is in the repo, and none is bundled or downloaded). Those tests run the convert on `outside-convert@1.0.0`, a pinned tool no installed runner holds, require the hub's BLOCKED reply with one `job.unblock` ask, and then fail as `BLOCKED: … unproven here, never PASS`. They pass on no machine without the private runner, by design: the issue's Proof says the lane is BLOCKED without one.
- **"Within 1e-6 relative"** is read against the source box's diagonal: every min and max coordinate of the .glb's world bounds is within 1e-6 × diagonal of the source's.
- **"The source's license on the asset"** is the `license` of the `mesh` entry in deep_job's answer and the license of that hash's evidence record, each equal to the license the source files were seeded under. The OBJ's MTL and texture carry the OBJ's license, so the outputs carry that one license.
- **"Writes no asset"** is a `failed` reply with no `outputs`, and the .glb the converter wrote absent from the evidence store (for the copy-through twin, whose bytes are the source's own file already in the store, only the first).
- **The missing-image case** runs on a lenient converter that writes the .glb without the image it wasn't given, so the job's check, not the converter, must find it.
- **The probe's message** must name the extension, carry `items/asset/params/sha256`, and say `convert`.
- **Fixtures for refusal** carry little real compressed data: the probe refuses on `extensionsRequired` before decoding, and the copy-through twin only needs the check to read that list.

## Not used as written

- The issue's oracle lives in another repository this job wasn't given; no oracle test runs here.
- The licence rules for differing licences and for inputs read by path aren't in the criteria's words (runner tools take files only by hash), so no test reads them.
- No real FBX fixture is written: no FBX writer is available to the test, and the FBX test reads only the lane.
