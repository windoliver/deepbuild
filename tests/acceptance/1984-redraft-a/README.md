# Blind redraft A of #1984: convert-in on the private runner, BLOCKED when its tool isn't held

Written blind by a job that saw only issue #1984, its design sections, the owner's surface brief and the base commit (`5e6b5d89b`). The first draft, `tests/acceptance/1984/`, was not read. Its runner tests could never pass: they ran the convert on a pinned tool that no runner in their world held. This redraft runs the same sentences on the private runner on this Mac when it holds the tool, and ends `BLOCKED` with the reason when the runner or the tool is missing, never `PASS`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers three sentences. The other sentences of both criteria (OBJ, STL and PLY, the missing image, the planted converter, the probe refusals and the planted copy-through) are not tested here.

## What was read

- Issue #1984 (`gh issue view 1984`): scope, the two criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1984` (Device gate, capture and export: outside tools run only as your own installs, through private runners kept outside the public repo); `docs/canvas-primitives.md` "Asset: meshes" (a required extension the probe can't read is refused with `extension_required` and comes in only through an inbound convert; the probe reads `KHR_texture_basisu`) and "Asset job" (convert's inbound params, units and up axis from the file, FBX through the FBX writer's own tool; as built for #1916: `convert` is `runner: true`, a tool joins at `run {url}`, a tool no installed runner holds is BLOCKED with one `job.unblock` ask).
- The owner's surface brief: `convert`'s params, inputs `file` and `side`, outputs `mesh` and `receipt`, the output check `convert.glb`; a done answer's output entries carry `sha256`, `made_by` and `license`; a tool's own failure answers `failed` with its message and keeps nothing; the private runner's contract (`serve.mjs`, `plugin.mjs`, `GET /report`, the tools `gltf-decode@1.0.0` and `fbx-convert@2020.3.7`, its `draco3d` 1.5.9 and `meshoptimizer` 1.3.0); the delivered file is never rewritten.
- At the base, for surfaces only: `tests/acceptance/1916` and `tests/acceptance/1916-redraft-a` (the hub world, `deep_job`, your file seeded in the evidence store with a license, `deep install`), `packages/jobs/asset-tools/index.ts` (convert's registration), `packages/evidence/src/index.ts` (the license shape), `packages/jobs/engine/ktx` (the KTX2 maker). Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs` and `tools.mjs` for its contract, not its `decode.mjs`.

## Criteria and files

| AC | ID | Sentence | File | Test |
|---|---|---|---|---|
| AC1 | `#1984.72736549` | "An FBX in centimetres with Z up … convert[s] to a .glb that the Khronos validator passes with no errors, whose bounds equal the source's in metres with +Y up within 1e-6 relative, with the source's license on the asset; and a truncated FBX fails, naming the file, and writes no asset" | `ac1-convert-in.test.ts` | a binary FBX 7.4 box from (−10, 20, 5) to (30, 60, 125) cm, Z up, converts on `fbx-convert@2020.3.7`: done; the validator finds no error; the .glb's world bounds equal (x, z, −y) ÷ 100 of the source's within 1e-6 of the largest coordinate; `outputs.mesh.license` is the source's. The same file cut in half fails, its reason naming `crate-cut.fbx` or its sha256, with no mesh answered and no new .glb in the evidence store. **BLOCKED today**: the runner doesn't hold `fbx-convert@2020.3.7` |
| AC1 | `#1984.72736549` | "a .glb whose meshes require KHR_draco_mesh_compression … converts in to a .glb that requires no extension, whose decoded positions equal the source's decoded positions bit for bit" | `ac1-convert-in.test.ts` | a Draco .glb (11-bit positions) converts on `gltf-decode@1.0.0`: done; the copy's `extensionsRequired` is empty; its positions are 32-bit floats, and each triangle corner's position equals, byte for byte, the source decoded by draco3d |
| AC2 | `#1984.74b0551c` | "A Draco .glb, and a meshopt .glb with KTX2 images, each convert into a working copy that the validator passes, with positions equal to the source's within its quantization step, while the delivered file stays as it came" | `ac2-working-copies.test.ts` | two tests, one per file, each on `gltf-decode@1.0.0`: done; the validator finds no error in the working copy; every triangle corner's world position is the source's modeled position within the quantization step; the working copy's hash isn't the source's, and the evidence store still holds the delivered file byte for byte |

None of the three sentences names a planted twin. Each test fails on a wrong program by its own assertions: a wrong unit or up axis moves the bounds, a lost license fails the license, a decoder that drops or moves a vertex fails the corner comparison, a working copy that still requires the extension or rewrites the delivered file fails.

| File | Holds |
|---|---|
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools and the private runner's plug-in), your files seeded in the evidence store with a license, the private runner started and stopped by its PID, `deep_job` convert runs, stored outputs, and the BLOCKED reasons |
| `fixtures.ts` | the fixtures: a binary FBX writer, a Draco .glb by draco3d's encoder, a meshopt .glb by meshoptimizer's encoder with `KHR_mesh_quantization` and a UASTC KTX2 image under `KHR_texture_basisu`, a wavy grid, and draco3d's decode of the source |
| `gltf.ts` | a .glb reader (accessors, node transforms, triangle corners, bounds) and the Khronos glTF Validator, fetched from npm on first use |
| `ac1-convert-in.test.ts`, `ac2-working-copies.test.ts` | the tests above |

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied in), and:

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1984-redraft-a --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1984-redraft-a/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub and the private runner. Every folder is under `/tmp/dh1984a-*` and removed after the file; every process it starts (the hub, `deep mcp`, the runner, the installs) is stopped by its PID. The only call that leaves the machine is the validator's first fetch: `gltf-validator` 2.0.0-dev.3.10 from the npm registry, checked against `sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==` and kept in `~/.cache/deepbuild-acceptance/`. No model is called.

## The world

One hub per file. Before it starts, the file's sources are put in its evidence store by a writer connected as you (`{role: "you", via: "drop"}`) with a license, so their sends to the runner need no ask. Then `deep install packages/jobs/asset-tools`; the private runner starts (`node serve.mjs`, its `listening <url>` line read); `node plugin.mjs <url> <folder>` writes its plug-in and `deep install <folder>` installs it; `deep_job {op: "list"}` must list `convert` from `deepbuild/asset-tools`. The tools it holds are read from `GET <url>/report`. A test whose tool isn't there throws `BLOCKED: the private runner … doesn't hold <tool>`, and a missing runner folder or decoder throws `BLOCKED` before the hub starts.

## Choices where the brief left room

1. **BLOCKED by the runner's report.** A test checks the runner's report before it runs a convert; a tool not in it ends the test `BLOCKED` with the tools it does hold, so the FBX sentence reads `BLOCKED` today, never `PASS`. The hub's own BLOCKED answer for an unheld tool is #1916's sentence, not checked here.
2. **The FBX fixture** is written by the test: a binary FBX 7.4 box with `UpAxis` 2 (Z), `FrontAxis` −Y and `UnitScaleFactor` 1 (centimetres). Z up to +Y up is (x, y, z) → (x, z, −y), the rotation the design states for STEP's +Z. The truncated FBX is its first half.
3. **Bounds** are the axis-aligned box of every triangle corner under its node's world matrix, so a convert that keeps centimetres with a scale on a root node reads the same as one that bakes the scale. "Within 1e-6 relative" is read as within 1e-6 × the largest absolute coordinate of the expected box.
4. **"Names the file"**: its name as you brought it, or its sha256.
5. **"Writes no asset"**: no `mesh` in the answer and no new .glb anywhere in the evidence store.
6. **Bit for bit** compares 32-bit floats at each triangle corner, in triangle order, so the comparison holds whatever index layout the copy uses but no value or triangle may change.
7. **"The source's positions within its quantization step"**: the positions the fixture was modeled with, before quantization. The step is the Draco quantization step (largest extent ÷ (2¹⁴ − 1)) and, for meshopt, the `KHR_mesh_quantization` node scale (largest extent ÷ 65535). Positions are compared in world space, so a copy that keeps the quantized accessors and node scale passes, as one that dequantizes them does.
8. **Params** are `{from, to: "glb"}` alone: `fbx` (units and up axis come from the file) and `gltf`. No `side` is passed: neither fixture names a side file.
9. **The validator passes** means no error; its warnings (an extension it can't validate, such as `KHR_texture_basisu`, or the `image/ktx2` MIME type) are not failures.
10. **The meshopt file** uses `EXT_meshopt_compression` with a fallback buffer that holds no bytes, `KHR_mesh_quantization` 16-bit positions and an 8 × 8 UASTC KTX2 image from the repo's `ktx` tool under `KHR_texture_basisu`, all three required.

## What wasn't used

The OBJ, STL and PLY converts; the `.gltf` with a missing image and the planted converter; the probe's `extension_required` refusals and the planted copy-through convert; `side` files; the receipt's `contents`; `made_by`; the first draft's files.
