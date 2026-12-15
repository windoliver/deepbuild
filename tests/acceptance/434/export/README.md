# Blind acceptance tests for #434, part A: the export, its checks and receipt

Written blind by a job that saw only issue #434, the design and the base commit `1c55869618`, with the owner's surface
brief. No implementation of #434 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Parts B (`../geometry/`) and C (`../motion/`) cover
the other criteria.

## What was read

- Issue #434: scope, fields, the 12 criteria and the Proof line.
- `node scripts/design-section.mjs --issue 434`: Device gate, capture and export; What holds a document to its rules
  (Check input, Check input: asset kinds, Check input: export kinds); Material: texture maps; Asset: morph targets;
  Export: glTF. In `docs/canvas-primitives.md` also Material, Paint (fill and stroke), the 3D marks (`paint`,
  `status`) and Instance `instance@1`.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/468/ac7-shift.test.ts` (#493's scenario: `deep show` then `export` with
  `video: {codec: "gltf"}`), `tests/acceptance/1938/helpers.ts` (the `deep-show` build and `run`), `tests/acceptance/1729/`
  (the evidence store layout and `mesh.asset@1` documents with `assets`), `tests/acceptance/420/building.test.ts` (the
  small house), `tests/acceptance/435/import/` (`deep-gpu run`'s `probe`, the .glb writer), `tests/acceptance/423/helpers.ts`
  (the `deep-gpu` build), `docs/evidence/437/record.test.ts` and `tests/acceptance/1984/helpers.ts` (the pinned Khronos
  glTF Validator 2.0.0-dev.3.10 fetched by hash), `packages/jobs/asset-tools/check/outside.mjs` and
  `packages/jobs/test/outside.test.ts` (`importHolds`); the base's own `export` reply in `crates/deep-show/src/export/gltf.rs`.

Helpers come read only from `../../1938/helpers.ts`, `../../423/helpers.ts` and `../../435/import/` (`helpers.ts`,
`fixtures.ts`). `helpers.ts` here holds the scenario, the receipt readers, a test-side .glb reader, the brief's
geometry hash, the validator fetch and the fixtures' documents.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed); AC
numbers are the checkbox's place in the issue.

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC1 | `#434.f8285f6a` | `ac1-house.test.ts` | the house (#420's walls, door, floor, gable roof and stair, plus a `chimney` box in `brick`) exports `exported`; `receipt.validator` is `gltf-validator@2.0.0-dev.3.10` with 0 errors, its `file` the written file's hash and its stored report from 2.0.0-dev.3.10 with 0 errors; the pinned validator run here reads 0 errors; every drawn (mesh, primitive) has a round-trip row; each row's node draws its mesh and is named by its item; each row's hash is the file's own primitive's geometry hash (this suite's reader); `wa`, `wb`, `floor`, `roof`, `stair` and `chimney` each have a row; the chimney's world corners in the file span the document's box within 1e-5 m; `deep-gpu`'s probe admits the file with the file's triangle count and `importHolds` finds nothing |
| AC2 | `#434.1e707b93` | `ac2-status-color.test.ts` | `crate` and `wall` in `red`, `post` in `teal`: every primitive of each item's nodes has a glTF material whose `baseColorFactor` is its material's `base_color` within 1e-6; `plain`, a box with paint and no material, is written with a material; no material in the file has a status color as base color or emission |
| AC4 | `#434.e9cb8223` | `ac4-counts.test.ts` | the house and `slide` (a box keyed along x over 2 s, exported with clip `slide` at 10 fps): for each, `totalTriangleCount`, `totalVertexCount`, `maxUVs`, `materialCount` and `animationCount` in the stored report and in the pinned validator's run on the written file equal the receipt's `triangles[0]`, `vertices`, `uv_sets`, `materials` and number of `clips`; the stored report is 2.0.0-dev.3.10's; the slide file has one animation |
| AC5 | `#434.cfc1af65` | `ac5-fixture.test.ts` | (1) a hand-written `lid` asset (POSITION, NORMAL, TEXCOORD_0, TEXCOORD_1, COLOR_0; typed extras on its node, mesh and material; a CUBICSPLINE clip of 4 keys) placed as `chest`: exported with no validator errors, its one round-trip row's hash equal to the asset primitive's geometry hash computed here and to the exported primitive's, its extras on a node, a mesh and a material with their JSON types, a node named by `chest` carrying `{id, kind: mesh.asset@1}`, and `importHolds` with `uv_sets: 2, vertex_colors: 1` passing on the exported file. (2) the probe of `lid` reports `meshes[].uv_sets` 2, `vertex_colors` 1 and `curve_tangents` 4; `importHolds` passes those and fails `uv_sets: 3`, `vertex_colors: 2`, `curve_tangents: 5` and a report doctored to 1 UV set, each failure naming the key, the expected and the found value |
| AC6 | `#434.27515aff` | `ac6-listed.test.ts` | `signpost` (a plinth, `label` a `mark.text@1`, `line` a `mark.line@1`, `sparks` a `particles@1`): exported with the pinned validator at 0 errors and `label`, `line` and `sparks` each in `receipt.warnings` by item with a `what`. Twin `drops_unlisted_item`: `failed` `asset.roundtrip` with a `roundtrip.unlisted` issue whose `ids` hold `label`, and no file at `out` |

`twins.json` lists the one planted switch these criteria name. AC1, AC2, AC4 and AC5 name none; each test fails a
wrong program by its own assertions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/434/export --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/434/export/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts` (`cargo build --locked --bin deep-show
--no-default-features --features full`, the default set); `ac1` and `ac5` also build `deep-gpu` through
`../../423/helpers.ts`; both into the checkout's target folder, or `$CARGO_TARGET_DIR`. The validator these tests run
themselves is fetched by hash on first use into `~/.cache/deepbuild-acceptance/gltf-validator-2.0.0-dev.3.10`, as #1984's
suite does; nothing is committed. No runner, account or network is needed past that fetch. The suite strips `GIT_*`
from its environment.

At the base all 7 tests fail and none passes (`BASE-FAILURE.txt`).

## Surfaces this job invented beyond the brief (mine)

1. **The fixtures' documents**: the house is #420's small house with a `chimney` box (`mark.box@1`, material `brick`);
   an item-level `material` on an `arch.wall@1`; a box whose paint is `{fill: {role: accent}}` with no material; the
   `slide` channel `items/sled/at/pos/0`; the `signpost` kinds' params as #1992's, #226's and #449's fixtures write them.
   Each export call passes `gltf: {keep: {ids: extras}}` explicitly.
2. **A round-trip row's `node`** is the index of a file node that draws `mesh` and is named by `item` (the ID itself
   or `<item>#…`).
3. **Which attributes a row hashes** (AC1): the house's builders' attributes aren't known here, so a row passes when its
   hash equals the file primitive's geometry hash over POSITION and any set of its other attributes. AC5's lid hashes
   exactly its five.
4. **The probe of an exported file**: `probe.mesh.triangles` counts the file's mesh nodes' triangles.
5. **Status colors** are the look palette's (`pass #007429`, `fail #bf232b`, `invalid #8645b0`, `blocked #a44700`,
   `inconclusive #666600`, `running #0063b8`, `needs_you #8a5900`, `stale #326c6f`, `idle #636464`), matched within
   1.5/255 either as sRGB-coded or as linear values; `base_color` and `baseColorFactor` are both linear.
6. **A material-less mark** is written with a glTF material (its paint's color), not with none.
7. **The stored validator report** is the validator's own JSON (`validatorVersion`, `issues.numErrors`, `info`).
8. **An asset's own extras** land on the file's node, mesh and material as delivered, each key with its value and JSON
   type (beside `{id, kind}` on the node); `{id, kind}`'s `id` is the item ID or `<item>#<part>`.
9. **`curve_tangents`** counts the keys of CUBICSPLINE samplers (the lid's 4), not the tangents (8).
10. **"The first item the file can't hold"** is `label`, first in document order and by ID among the three.

## Readings

- "Re-importing it gives the same evaluated geometry hashes": the receipt's rows carry the hash both sides had; this
  suite reads the written file with its own reader and requires each row's hash to be that file primitive's, and holds
  the source side where it can know it independently (the chimney's world box; the lid's hash computed from its own
  bytes).
- "Each part exports with its material's own color": every primitive of every node named by the item.
- "Each export's counts": two exports, a still and one with a clip, so `animationCount` is read at 0 and at 1.

## Not tested here

AC3 and AC7 to AC9 (part B), AC10 to AC12 (part C); `outputs` and meshopt; the receipt's `extensions`.
