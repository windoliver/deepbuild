# Blind acceptance tests for #436, part "chest-redraft-2": the chest's files, what each importer refuses, and the manifest

Written blind by a job that saw only issue #436, the design and base commit `874ba19346` (main with #141's import
oracle lane merged), with the coordinator's surface briefs. No implementation of #436 and no earlier draft of this part
was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding). Other parts cover the other criteria.

## What was read

- Issue #436: scope, fields, criteria and the Proof line.
- `node scripts/design-section.mjs --issue 436`; in `docs/canvas-primitives.md` "Export: glTF", "Asset job" (its fields
  and the as-built notes of #1916 and #936), "Engine export profile" and "Engine export profile: OMI physics", "Check
  input: asset kinds"; in `docs/technical-design.md` the parity suite's paragraph on acceptance manifests.
- At the base, for surfaces only: `crates/deep-show/src/export/gltf.rs`, `crates/deep-show/src/kinds/replies.rs`
  (`deep_kinds`' operations), `crates/deep-canvas-media/src/profiles.rs`, `scripts/import-lane.mjs`,
  `scripts/import-oracle/runner.gd`, `scripts/parity-suite.mjs` and its JSON, `packages/jobs/` (the job schemas), and the
  suites `434/export`, `434-oracle`, `1914`, `1916`, `141`, `1938`, `435/import`; `docs/evidence/437/`.
- The private runner's `README.md`, outside the repo, for its `blender-import` tool.

Helpers come read only from `../../1938/helpers.ts`, `../../434/export/helpers.ts`, `../../435/import/fixtures.ts` and
`../../1914/` (`fixtures.ts`, `images.ts`).

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed); AC numbers
are the checkbox's place in the issue.

| AC | ID | File | Tests |
|---|---|---|---|
| AC4 | `#436.304bfece` | `ac4-chest.test.ts` | One export of the chest (1,944 triangles, material `wood` with a procedural look, a static box body) writes a file for each shipped importer profile. **1.** For each: the file before compression and KTX2 encoding, named by hash in the receipt and read from the evidence store, has textures and 0 errors both in the receipt and in the pinned validator run here; every KTX2 image in the written files passes `ktx validate --gltf-basisu`, and the `gltf` output, asked for `ktx2` and `meshopt`, holds only KTX2 images. **2.** The free headless importer, run here on the `godot` profile's file in a fresh project with its default options, reads LOD0 to LOD2 at 1,944, at most 1,600 and at most 500 triangles, `wood` with a base color map, a collision shape of 1.1 × 0.75 × 0.6 m within 1e-3, and no error line in its log. **3.** The same through the private runner's `blender-import` on the `blender` profile's file; BLOCKED without the runner |
| AC5 | `#436.f6b46e1f` | `ac5-profiles.test.ts` | **1.** An instancer of 24 crates exported for each importer profile: no file names an extension its row's `geometry.refuses` lists; where the row refuses `EXT_mesh_gpu_instancing`, nodes sharing one mesh stand at the instancer's 24 places (pairwise distances, over the largest, within 1e-5; the source crate, which the base also writes, stands on the first), else one node carries the instances. At least one shipped profile refuses it. **2.** For each shipped profile with a triangle cap, a wavy sheet of 1.1 times the cap exports with every mesh at or under the cap and, in glTF, the sheet's proportions within 1%; for each with `textures.orm: separate`, the chest gets two maps, whose texel at the centre of every LOD0 face is the chest's roughness, 0.6 + 0.2 sin(2π · 2.9 (x − z) + 0.7), and its metalness, 0.25, within 0.03 |
| AC10 | `#436.b4fb0565` | `ac10-manifest.test.ts` | `manifest.json` names the private runner for AC4 and AC6 and nothing else. With `DEEP_PRIVATE_RUNNER` at an empty folder, the import lane run with that manifest gives BLOCKED on both rows of AC4 and AC6 and raises one ask, naming the private runner, while the free headless importer's row for AC1 reads PASS; and an export still carries a validator verdict of 0 errors, which the pinned validator run here agrees with |

These criteria name no planted program, so there is no `twins.json`: each test fails a wrong program by its own
assertions (a file with one LOD, a look left out, an instancer flattened to 24 meshes, one packed map named twice, a
lane that blocks every row, or none).

**This suite's acceptance manifest is `manifest.json`** in this folder: `runners` names each private runner's folder and
the environment variable that moves it, `criteria` the runner each criterion needs. AC4's third test reads the same
file to find its runner.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/chest-redraft-2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/chest-redraft-2/tsconfig.json
```

Each file builds `deep-show` with its `full` features through `../../1938/helpers.ts`. AC4's second test and AC10 need the
free headless importer linked at `~/.deepbuild/import-oracle/importer`, AC4's third the private runner in
`$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`; where one is missing they end with an error starting
`BLOCKED:` naming it, never PASS. The private runner is stopped by its PID. The validator run here is fetched by hash on
first use into `~/.cache/deepbuild-acceptance/`.

At the base all 6 tests fail and none passes (`BASE-FAILURE.txt`). The base presents every document used here (the
same file lists each reply).

## Surfaces invented here (beyond the coordinator's briefs)

1. **A profile's row** is the `value` of its entry in `deep_kinds {op: list, registry: "profile.engine@1"}`, as the
   base lists `profile.caption@1`'s rows, in the design's shape. A triangle cap is `geometry.max_triangles: u32`.
2. **The export's `jobs`** are the design's asset jobs, `{kind, tool, input, out, params}`, whose `input` is a key of the
   document's `assets` or another job's `out`; the chest gives `cut` (unwrap), `look` (bake) and `levels` (simplify), with
   #437's recorded params. Packing, tangents, encoding and compression follow from each profile. `lods: {from: jobs,
   levels: [{triangles}]}` gives each level's most triangles, LOD0 first; `collision: {from, body}` names a key of `worlds`
   and a body in it.
3. **`receipt.outputs.<name>.file`** is the written file's SHA-256, and **`.validator`** the design's `{tool, errors,
   warnings, report}` with the `file` the base's receipt already adds to it: here the SHA-256 of that output's bytes
   before compression and KTX2 encoding, which the evidence store holds.
4. **`receipt.outputs.<name>.maps: {roughness, metallic}`**, for a profile with `orm: separate`, names each map's file
   beside the output or inside its package.
5. **LOD nodes** carry `LOD<k>` in their node's name or an ancestor's; for the `blender` profile the mesh objects are named
   `<name>_LOD<k>` and the body is in the node's extras, as the private runner's README reads them.
6. **An output's file** is `asset.glb` for a profile whose `format` is glb or gltf (asked with `format: glb`), else
   `asset.<format>`, each in its own folder.
7. **The import lane's fixtures** take `profile`, whose importer reads them, and `criterion`, the ID they prove, and
   `parity-suite.mjs run import` takes `--manifest <file>`. The lane finds the private runner as the manifest says.

## Readings

- "Each free headless import": the shipped profiles whose `check` is `free: true, decision: false`, besides `gltf`, whose
  check is the validator. They are `blender` and `godot`.
- "A file per importer profile": each shipped profile whose format is glTF. The others (USDZ, USD, 3MF and STL, OBJ,
  PLY) have their own criteria, in other parts.
- "A profile with a triangle cap" and "one that needs separate roughness and metalness maps" are said of profiles the list
  holds, so it must hold at least one of each, in any format; this suite doesn't name which. OBJ is read as text and
  USD through the platform's `usdcat` to count a mesh's triangles.
- "With no errors in its log": no line holding `Error`, `ERROR` or `Traceback`, as `asset.import` reads a log.
- That the free headless importer can't read instances was checked with the installed one: a node with three
  `EXT_mesh_gpu_instancing` rows imports as one mesh.
- AC10's rows are the shipped import fixtures with their twins, renamed, since only their runner matters there. At the
  base, without `--manifest`, the lane passes all three through the free headless importer, so the free row's PASS is
  within reach and the other two are BLOCKED only by the manifest.
- The chest's material is found by its item's ID, `wood`, as the base names an exported material.
- That the `lods`, material and body readings here work was checked with a hand-written file of the chest with three LODs,
  a textured `wood` and a box body: both the free headless importer and the private runner's import read it with no failure.
