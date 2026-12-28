# Blind redraft B of #1984 criterion 1's FBX sentence: an FBX in centimetres with Z up converts in, and a truncated FBX fails

Written blind by a job that saw only issue #1984, its design sections, the base commit (`5e6b5d89b`) and the owner's surface brief; no implementation of #1984 and no earlier draft. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This redraft exists because an earlier draft's hand-written FBX fixture was refused by the FBX writer's own SDK as a corrupted file: it had no top-level `FileId` and `CreationTime` records matching its footer id. This fixture has both, and the SDK reads it.

This folder covers one sentence of criterion 1 (`#1984.72736549`): "An FBX in centimetres with Z up … convert[s] to a .glb that the Khronos validator passes with no errors, whose bounds equal the source's in metres with +Y up within 1e-6 relative, with the source's license on the asset; and a truncated FBX fails, naming the file, and writes no asset". The criterion's OBJ, STL, PLY, .gltf and Draco sentences, and criterion 2, are covered elsewhere and not tested here.

## What was read

- Issue #1984 (`gh issue view 1984`): scope, both criteria and the Proof line. The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md`, its Proof section above all.
- The design: `node scripts/design-section.mjs --issue 1984` (the convert job that brings FBX and other files in as glTF; outside tools only as your own installs, through private runners kept outside the public repo), and in `docs/canvas-primitives.md` "Asset job" (an inbound convert's `{from, to: glb}`, units and the up axis from the file, FBX through the FBX writer's own tool with no other FBX library; the .glb in metres with +Y up keeps the input's license and made_by; a file the tool can't read fails the job, naming it, and nothing is written; #1916's as-built note on `convert`, `runner: true`, its BLOCKED `job.unblock` ask and `convert.glb`) and "Asset: meshes" (glTF frame, license and made_by never lost).
- The owner's surface brief for this redraft: `convert` in `deepbuild/asset-tools` with params `from: fbx`, `to: glb`, inputs `file` and `side`, outputs `mesh` and `receipt`, output check `convert.glb`; a done answer's output entries carrying `sha256`, `made_by` and `license` (`{name, allows}`, the licence the input files share in the evidence store); a tool's own failure answering `failed` with a `reason` holding its message and keeping nothing; the private runner's contract (`serve.mjs`, `plugin.mjs`, `GET /report`, the tool `fbx-convert@2020.3.7` on the FBX writer's own SDK, its failure message naming the input's sha256); the binary FBX layout the SDK reads; Z up to +Y up as (x, y, z) → (x, z, −y); the pinned validator.
- At the base, for surfaces only: `tests/acceptance/1916` and `tests/acceptance/1916-redraft-a` (the world: a hub in a temp home, `deep mcp`, `deep install`, `deep_job` runs, a file seeded in the evidence store as yours with a licence, a runner tool at `run {url}` that takes files only by hash), `packages/evidence/src/index.ts` (`License` is `{name, allows}` with `allows` among `export`, `report` and `post`), `packages/jobs/asset-tools/index.ts` (the `convert` registration and its params schema).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1984.72736549` | `ac1-fbx-convert.test.ts` | **The right program:** `crate.fbx`, a binary FBX 7400 in centimetres (`UnitScaleFactor` 1) with Z up and front −Y, holding one box mesh from (−12.5, −30, 2.5) to (40, 7.5, 25) cm, is put in the evidence store as yours under `CC-BY-4.0` and converted by `deep_job` `convert {from: fbx, to: glb}` on `fbx-convert@2020.3.7` through the private runner: the run is done; the evidence store holds the .glb under `outputs.mesh.sha256`; the Khronos glTF Validator 2.0.0-dev.3.10 reports 0 errors; the .glb's world bounds (every POSITION through its node's world transform) equal (−0.125, 0.025, −0.075) to (0.4, 0.25, 0.3) m within 1e-6 relative on each of the six numbers; and `outputs.mesh.license` is the source's `{name: "CC-BY-4.0", allows: ["export", "report"]}`. **The twin:** `crate-cut.fbx`, the first 60% of the same bytes, is converted the same way: the run is `failed`, its reason names the file (its sha256 or its name), it keeps no output, and the evidence store holds no .glb it didn't hold before the run |

| File | Holds |
|---|---|
| `fbx.ts` | the binary FBX writer: header, 32-bit node records, `FBXHeaderExtension`, `FileId`, `CreationTime`, `Creator`, `GlobalSettings`, `Documents`, `Definitions`, `Objects`, `Connections` and the footer |
| `glb.ts` | the pinned Khronos validator fetch and run, and the .glb world-bounds reader |
| `helpers.ts` | the world (a real hub in a temp home, `deep mcp`, `deep install`), your files seeded in the evidence store, `deep_job` runs, stored outputs, and the private runner started and joined through its own plug-in |
| `ac1-fbx-convert.test.ts` | the two tests above |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1984-redraft-b --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1984-redraft-b/tsconfig.json
```

It needs the private runner on this Mac in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, holding `fbx-convert@2020.3.7`. Without the folder, or when `GET /report` doesn't list that tool, both tests end with an error that starts `BLOCKED:` and names the cause, never PASS. `lane.json` runs the folder alone: its file starts a real hub that loads asset-tools and the runner's plug-in, and starts the private runner. Every folder is under `/tmp/dh1984b-*` and removed after the file; every process it starts (the hub, `deep mcp`, `deep install`, the runner and its `plugin.mjs`) is stopped by its PID. Nothing leaves the machine except the first fetch of the validator from npm, pinned by sha512 and cached in `~/.cache/deepbuild-acceptance/gltf-validator-2.0.0-dev.3.10`; no model is called.

At the base the first test fails because the done answer's `outputs.mesh` carries no `license`, though the conversion, validator and bounds hold. The second test passes there. See BASE-FAILURE.txt.

## The world

One hub for the file, opened by the first test and reused by the second. Before the hub starts, `crate.fbx` and `crate-cut.fbx` are put in its evidence store by a writer connected as you (`{role: "you", via: "drop"}`), each with the license `{name: "CC-BY-4.0", allows: ["export", "report"]}`, so their send to the runner needs no ask. Then `deep install packages/jobs/asset-tools`; `deep_job {op: "list"}` must list `convert` from `deepbuild/asset-tools`; `node <runner>/serve.mjs` starts and prints `listening <url>`; `GET <url>/report` must list `fbx-convert@2020.3.7`; `node <runner>/plugin.mjs <url> <folder>` writes the runner's plug-in in the test's temp folder, and `deep install` installs it.

## Choices where the brief left room

1. **The surface.** The sentence is tested through `deep_job` runs of `convert`, the smallest real surface the brief names, on the real private runner and the FBX writer's own tool, not a stand-in: the sentence is about what that tool makes of a real FBX.
2. **The fixture.** One box mesh, so its bounds are its eight corners and the expected bounds follow from the source alone: each corner (x, y, z) cm becomes (x, z, −y) / 100 m. Every expected coordinate is non-zero, so "1e-6 relative" is `|got − want| ≤ 1e-6 × |want|` for each of the six numbers. The frame is `UpAxis` 2, `UpAxisSign` 1, `FrontAxis` 1, `FrontAxisSign` −1, `CoordAxis` 0, `CoordAxisSign` 1 (right-handed, Z up, front −Y), with the same `Original…` values. Faces are quads, so the tool's triangulation is exercised too.
3. **Bounds.** Read from the .glb's POSITION data through each node's world transform (matrix or TRS) from the default scene, not from the accessors' `min`/`max`, so a tool that leaves the change of frame on a root node still counts, and a wrong `min`/`max` doesn't hide wrong data. A POSITION that isn't a plain float VEC3 in the binary chunk fails the reader, naming the accessor.
4. **"With the source's license on the asset."** Read from the done answer's `outputs.mesh.license`, which the brief says carries the licence the inputs share; the evidence store's own record isn't opened beside the running hub.
5. **"Truncated".** The first 60% of the same file's bytes, cut in the middle of its records.
6. **"Naming the file".** The runner sees the file only by hash, and its failure message names the input's sha256, so the reason must hold the truncated file's sha256 or its name `crate-cut.fbx`.
7. **"Writes no asset".** The answer has no `outputs`, and the set of .glb files in the evidence store (files whose first four bytes are the binary glTF magic) is the same after the run as before it.
8. **No `side` input** is sent: the FBX names no texture or other file.
9. **BLOCKED.** A missing runner folder, a runner that doesn't print its line, a `GET /report` that fails or doesn't list the tool, a `plugin.mjs` that fails, a validator that can't be fetched or doesn't match its sha512, a missing CLI build or missing `deep-hook`/`deep-evidence` binaries each throw an error starting `BLOCKED:` that names the cause, so the test fails and never passes.

## What wasn't used

The OBJ, STL, PLY, .gltf and Draco sentences of criterion 1, and criterion 2; the `side` input; the `receipt` output and `made_by`; the `job.unblock` ask of a tool no runner holds; any runner stand-in; any FBX library other than the FBX writer's own tool, which the runner holds.
