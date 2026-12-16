# Blind acceptance tests for #434, part B: geometry and materials

Written blind by a job that saw only issue #434, the design and the base commit `1c55869618`, with the owner's surface
brief. No implementation of #434 was read; none existed. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Parts A (`../export/`) and C (`../motion/`)
cover the other criteria.

## What was read

- Issue #434 (`gh issue view 434`): scope, fields, the twelve criteria and the Proof line.
- `node scripts/design-section.mjs --issue 434`: Device gate, capture and export; What holds a document to its rules
  (Check input, Check input: asset kinds); Material: texture maps; Asset: morph targets; Export: glTF. In
  `docs/canvas-primitives.md` also Material (`absorption` maps to KHR_materials_volume, `specular_level` at half glTF's
  specular strength, a level above 0.5 listed by the export), Asset and Asset: meshes.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/468/ac7-shift.test.ts` (the glTF export through deep-show's `export` call in
  #493's scenario), `tests/acceptance/1729/` (the evidence store layout, documents with `assets` and `mesh.asset@1`
  items), `tests/acceptance/435/import/` (`deep-gpu run`'s `probe`, the hand-written .glb writer),
  `tests/acceptance/428/helpers.ts` (`view3d`'s `imports` report), `tests/acceptance/1984-redraft-a/` (the .glb reader
  and the pinned Khronos glTF Validator 2.0.0-dev.3.10 fetched by hash), `docs/evidence/437/record.test.ts`; at the
  base, `crates/deep-show/src/export/gltf.rs` (#468's export of boxes and built meshes), `crates/deep-gpu-layer/src/
  mesh_probe.rs` and `crates/deep-canvas-scene3d/src/spec.rs` (material@1's `absorption`, mesh.asset@1's `node`).

Helpers come read only from `../../1729/helpers.ts` (build, folders, evidence store, `deep-show run`),
`../../435/import/` (the .glb writer, `probe`, `view3d` with `imports`), `../../428/helpers.ts` (the `imports` reader)
and `../../1984-redraft-a/` (the .glb reader, the wavy grid, the validator).

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed); AC numbers
are the checkbox's place in the issue. `twins.json` maps each ID to its planted program.

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC3 | `#434.140453bf` | `ac3-meshopt.test.ts` | a 12 × 8 wavy grid `ridge` (a mesh asset) exported with `outputs: {packed: {compress: meshopt}}`: exported; the receipt's validator is `gltf-validator@2.0.0-dev.3.10` with 0 errors and its `file` is the uncompressed `out`; `outputs.packed.file` is the written file's SHA-256, it requires EXT_meshopt_compression, and decoded by meshoptimizer 1.3.0 its triangle corners are the uncompressed file's within `steps[<mesh>]`. Twin `meshopt_one_step_off`: `failed` `asset.roundtrip` with a `roundtrip.quantization` issue whose `ids` hold `ridge`, with a `mesh` and `output` naming `packed`; no file at `out` or `packed` |
| AC7 | `#434.25910af4` | `ac7-teeth.test.ts` | one mesh `face` with three primitives: face (40 vertices, 52 targets of POSITION and NORMAL deltas), brows (12 vertices, 52 POSITION targets) and teeth (8 vertices, no targets), `extras.targetNames` of 52 names: the exported file passes the pinned validator with no errors; the teeth carry 52 targets that all read one accessor with neither a buffer view nor sparse data, counting 8; every face and brow target delta equals the asset's bit for bit. Twin `teeth_without_targets`: `failed` `asset.validate` with an issue `MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT` whose `ids` hold `character` |
| AC8 | `#434.cfa6c007` | `ac8-pairs.test.ts` | ten one-triangle mesh assets, five pairs sharing positions and indices and differing only in TEXCOORD_0 (`[0,0, 1,0, 0,1]` against `[0.25,0.25, 0.75,0.25, 0.25,0.75]`), NORMAL, COLOR_0, JOINTS_0 and WEIGHTS_0 (skinned to two joints) or one morph target: each item is one mesh node with one primitive, on ten distinct meshes; each primitive's geometry_hash (computed here over its source's attributes) equals its source's, as does its `receipt.roundtrip.primitives` row; the re-import probe admits the file with 10 primitives; the meshopt output, decoded by meshoptimizer 1.3.0, gives every hashed attribute and target at each triangle corner within that mesh's `steps` entry. Twin `shares_matching_mesh`: `failed` `asset.roundtrip` with a `roundtrip.geometry` issue naming an item of a pair and the attribute that pair differs in |
| AC9 | `#434.cc40c07c` | `ac9-lobes.test.ts` | material `glass` (absorption thickness 0.02 m, attenuation color [0.5, 0.8, 1] and distance 0.02 m, transmission 1, dispersion 1, iridescence weight 1, ior 1.3, thickness 400 nm, specular_color [1, 0, 0]) on box `lens`, and `polish` (specular_level 0.7) on box `plate`: the file passes the pinned validator with no errors; the receipt's `extensions` and the file's `extensionsUsed` list KHR_materials_volume, dispersion, iridescence and specular; lens's material holds thicknessFactor, attenuationDistance, attenuationColor, transmissionFactor, dispersion, iridescenceFactor, iridescenceIor, iridescenceThicknessMaximum and specularColorFactor at those values within f32 rounding (specularFactor 1 where written); the receipt's warnings list polish's specular level; the re-import probe drops nothing and `view3d`'s `imports` gives the same material@1 values within f32 rounding. Twin `drops_volume`: `failed` `asset.roundtrip` with a `roundtrip.material` issue naming `glass` and a volume field |

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/434/geometry --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/434/geometry/tsconfig.json
```

Each file builds `deep-show` and `deep-gpu` by one call (`cargo build --locked --bin deep-show --bin deep-gpu`, through
`../../1729/helpers.ts`) into `$CARGO_TARGET_DIR` or the checkout's `target/`. The Khronos glTF Validator
2.0.0-dev.3.10 and meshoptimizer 1.3.0 are fetched from the npm registry on first use, checked against their pinned
sha512, into `~/.cache/deepbuild-acceptance/`; a fetch that fails or doesn't match throws `BLOCKED`, never passes.
AC9's re-import draws through `view3d` on macOS's Metal device. Every test writes into its own temporary folder (the
evidence store, the export's files, the re-import's files) and deletes it. The suite strips `GIT_*` from its
environment.

At the base every test fails and none passes (`BASE-FAILURE.txt`).

## Surfaces this job invented beyond the brief (mine)

1. **Who an issue names.** A `roundtrip.quantization` issue's `ids` hold the mesh asset's item (`ridge`) and its
   `output` holds the output's name (`packed`, or a path holding it); a `roundtrip.geometry` issue's `ids` hold an item
   of the pair and its `attribute` is the glTF name (`TEXCOORD_0`, `NORMAL`, `COLOR_0`, `JOINTS_0` or `WEIGHTS_0`, or a
   name holding `target` for the morph target); a `roundtrip.material` issue names the material item `glass` in `ids`
   or `material`, and its `field` holds `absorption`, `volume`, `thickness` or `attenuation`; the asset.validate issue
   for the teeth holds the mesh asset's item `character` in `ids`.
2. **The specular level's warning** is `{item: polish | plate, what}` with `what` saying `specular`.
3. **`outputs.<name>.steps`** is keyed by the mesh's index in that output's own file.
4. **A mesh asset's mesh node** is named by its item (`<item>` or `<item>#<part>`), as the brief says of every item; the
   tests find the one that carries a mesh, and find the face's primitives by their vertex counts.
5. **The re-imported material values** are read from `view3d`'s `imports: true` report (#423, #428, existing at the
   base) on the exported file placed as a `mesh.asset@1`, by the glTF material index the lens's primitive names; the
   probe reports a material count only.
6. **A document's `assets`** are keyed by the item ID, as #1729's suite writes them, each licensed CC0.

## Readings

- "Within f32 rounding": 2.4e-7 of the value (two f32 roundings).
- "Adds no buffer bytes": the teeth's target accessor has neither a buffer view nor sparse data.
- "Ten primitives": ten mesh nodes, one primitive each, on ten distinct meshes, and the probe counting 10.
- "Gives each within its quantization step": every component of every attribute and target the source carries, at each
  triangle corner, within the step the receipt gives that mesh; positions compared at triangle corners so a reindexed
  vertex order still reads the same triangles.
- "The validator also runs on each file before compression": the receipt's `validator.file` is the SHA-256 of the
  uncompressed `out`, with 0 errors.

## Not tested here

AC1, AC2, AC4 to AC6 (part A) and AC10 to AC12 (part C).
