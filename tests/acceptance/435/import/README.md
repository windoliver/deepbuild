# Blind acceptance tests for #435, part I: import and probe

Written blind by a job that saw only issue #435 (its body and its one comment), the design and the base commit
`f982cff48a`, with the owner's surface brief. No implementation of #435 was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Parts M
(`../materials/`) and U (`../updates/`) cover the other criteria.

## What was read

- Issue #435: scope, the 24 criteria, the Proof line and the owner's comment of the ClearCoatTest finding.
- `node scripts/design-section.mjs --issue 435`: What holds a document to its rules (Check input, Check input: asset
  kinds) and Material: texture maps. In `docs/canvas-primitives.md`: Asset, Asset: meshes, Asset: skinned playback (its
  Pointers line), Material, Operator output, Check input: asset kinds; the Gaussian splats entry names the splat kind
  `splat@1`.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/423/` and `423/redraft/` (`view3d` with `imports` and `receipt`, the Khronos
  fetch by hash), `tests/acceptance/428/` (`helpers.ts`: its Khronos samples in `~/.cache/deepbuild-acceptance/`),
  `tests/acceptance/1729/`, `tests/acceptance/1984-redraft-a/` (the convert job on the private runner) and
  `tests/acceptance/2044/`; `packages/jobs/asset-tools/check/outside.mjs` and `packages/jobs/test/outside.test.ts`
  (`importHolds`); `crates/deep-gpu-layer/src/view3d_reply.rs` (the frame's `draws` rows under `counts: true`).

Helpers come read only from `../../423/helpers.ts` (build, documents, `view3d`), `../../428/helpers.ts` (Khronos
samples), `../../1984-redraft-a/` (the .glb writer, the .glb reader and the private runner's world).

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped); AC numbers are the checkbox's place in the issue.

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC2 | `#435.4f12ccfa` | `ac2-required-extension.test.ts` | a .glb requiring `EXT_made_up_435` on its one material: the probe refuses it `extension_required` at `/extensionsRequired/0`, naming it, and a `view3d` item naming it is refused `extension_required`; the same file with the extension in `extensionsUsed` alone: admitted, `dropped` is exactly `{material: 0, input: EXT_made_up_435}`, `importHolds` passes it, and `receipt.warnings` holds one `{item: crate, material: 0}` naming it. Twin `admits_required_extension`: the report admits, and `importHolds` fails naming the extension |
| AC4 | `#435.353694b6` | `ac4-instancing.test.ts` | node `grove`, scale 2, `EXT_mesh_gpu_instancing` with 1,000 rows on a two-primitive tree: the probe's one `instances` entry has 1,000 rows, each row's world = node world × row TRS within 1e-4, row 7 (moved (3, 0, 0) m) at (6, 0, 0) m within 1e-6; `view3d` with `counts: true` draws the item in exactly one color-pass row per (mesh, material), 2 pairs, each 1,000 instances. Twins `instancing_ignored` (fails on the count) and `instancing_outside_node` (fails naming `forest#grove.7`) |
| AC6 | `#435.5f606fd3` | `ac6-animation-pointers.test.ts` | one clip `pulse` with the six pointers of the criterion: the probe lists 6 channels and `dropped` exactly the light's and the camera's pointers; `receipt.warnings` holds exactly two `animation_pointer` warnings naming item `leafy`, the clip and each pointer. Twins `pointers_ignored` (fails naming the light's pointer, the first one owed) and `pointers_all_dropped` (fails naming `/materials/0/pbrMetallicRoughness/baseColorFactor`, the clip's first pointer) |
| AC7 | `#435.c9b0b6ff` | `ac7-matrix.test.ts` | node `turn` with the column-major matrix `[0,0,-1,0, 0,1,0,0, 1,0,0,0, 1,2,3,1]`, child `arm` at (1, 0, 0) m: the probe's `ids` entry for node 1 has its world translation at (1, 2, 2) m within 1e-9. Twin `matrix_row_major`: fails naming `turn/arm` |
| AC8 | `#435.80a4c3f8` | `ac8-probe.test.ts` | three hand-written .glbs refused `out_of_range` at the accessor (`/accessors/1` the index, `/accessors/0` the overrun, `/accessors/0` the NaN); 10,000 seeded (seed 435) truncations and 1 to 8 bit flips of AttenuationTest, AnisotropyStrengthTest and SpecularTest, probed 100 a call and 500 a run: each entry admitted (`probe.mesh`, no errors) or refused with a `code`, a JSON pointer `path` and `what`; every call in a run answered by the same decode worker, not deep-gpu's own process; the clean sample probed last in each run is admitted and the run exits 0. Twin `trusts_count`: the out-of-range index is admitted and fails |
| AC9 | `#435.6ab2701e` | `ac9-import-ids.test.ts` | `gate` with children `door`, `door` and an unnamed node: IDs `gate/door~0`, `gate/door~1`, `gate/~0`, distinct, the same on two probes in one run and one in another; the corpus diff: `record` of the real program and of `renames_segment`, the changes worked out by node index; `diff` of the real program exits 0; `diff --planted renames_segment` exits 1 with one stdout line per change naming the asset's sha256 and the old ID; with a break file listing exactly those changes it exits 0, and with one change left out exits 1. Twin `duplicate_names_joined`: fails naming `gate/door~0` |
| AC13 | `#435.fb1cb9df` | `ac13-quantization.test.ts` | a .glb requiring `KHR_mesh_quantization`, int16 normalized positions (stride 8), node scale 2.5: admitted, `probe.mesh.bounds` equal to the dequantized positions `2.5 × max(s / 32767, −1)` within 2.4e-7 relative. Twin `quantized_unnormalized`: fails naming the bounds |
| AC14 | `#435.ea06c87c` | `ac14-meshopt.test.ts` | a 9 × 6 grid compressed by the private runner's meshoptimizer under `KHR_meshopt_compression` with `KHR_mesh_quantization` uint16 positions, both required: the probe refuses it `extension_required` at `/extensionsRequired/0` naming `KHR_meshopt_compression`; #1984's `convert` on `gltf-decode@1.0.0` is done, the copy's world triangle corners are the source grid's within its quantization step (largest extent ÷ 65,535), and the probe admits the copy. No private runner, or one that doesn't hold the tool: `BLOCKED`, naming it |
| AC15 | `#435.e65d94e4` | `ac15-bump-splat.test.ts` | a material with `EXT_materials_bump`: admitted, `dropped` exactly `{material: 0, input: EXT_materials_bump}`, one warning on item `wall`; a mesh whose points primitive carries `KHR_gaussian_splatting`: refused `splat_kind` at `/meshes/0/primitives/0`, `what` naming `KHR_gaussian_splatting` and `splat@1`, and a `view3d` item naming it is refused `splat_kind` |

`twins.json` lists each criterion's planted switches. AC14 and AC15 name no twin; each test fails a wrong program by its
own assertions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435/import --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/435/import/tsconfig.json
```

Each file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, through `../../423/helpers.ts`) into the checkout's
target folder, or `$CARGO_TARGET_DIR`. AC14 also needs what `../../1984-redraft-a/` needs: the private runner in
`$DEEP_PRIVATE_RUNNER` or `~/.deepbuild/private-runner`, `scripts/lease npm run build --workspaces` and
`scripts/lease cargo build --locked -p deep-hook -p deep-evidence`. The Khronos samples are fetched by hash on first use
into `~/.cache/deepbuild-acceptance/khronos` and checked never committed; nothing is committed. A test that draws
(`view3d`) needs macOS's Metal device and reads INCONCLUSIVE elsewhere; the probe tests run anywhere. The suite strips
`GIT_*` from its environment before it runs git or anything else.

At the base all 22 tests fail and none passes (`BASE-FAILURE.txt`): deep-gpu answers `probe` with `bad_input`
("unknown call"), refuses each planted name this suite adds, and `scripts/import-ids.mjs` doesn't exist.

## Surfaces this job invented beyond the brief (mine)

1. **A `view3d` item naming a refused asset** refuses the call with the probe's code: `extension_required` (AC2, "no
   item can name it") and `splat_kind` (AC15, "never drawn as points").
2. **The `draws` rows of a mesh asset** (`view3d` with `counts: true`, existing) name the item in `of`, as the item's
   ID or `<item>#…`; the tests count the `pass: "color"` rows.
3. **`probe.mesh.bounds`** are the asset's scene bounds in metres: each primitive's positions under its node's world
   matrix, so AC13's bounds carry the node scale.
4. **`import-ids.mjs record`'s file** is `{assets: [<the probe's entry for each corpus file>]}`, each with its
   `probe.mesh.ids`; the tests match an old ID to its new one by `node`.
5. **`import-ids.mjs diff`** prints its change lines on stdout and nothing else there.
6. **The made-up extension** is `EXT_made_up_435`; a `splat_kind` refusal's `what` names the splat kind as `splat@1`,
   the design's name for it.
7. **A refused file's `path`** may be `""` (the whole document) where the file's JSON can't be read at all; any other
   path is a JSON pointer starting `/`.

## Readings

- "Draws 1,000 trees in one instanced draw per (mesh, material)": the tree mesh has two primitives (bark and leaves),
  so the item draws in exactly two color-pass rows, each with 1,000 instances; the camera frames every tree.
- "Naming the row": the instance's address `forest#grove.7` (`<item>#<node ID>.<row>`).
- "Naming the first pointer": for the importer that lists none, the first pointer the clip owes in `dropped` (the
  light's); for the one that drops the four it maps, the clip's first pointer (base color).
- "The decode worker and the app still running": every probe call in a run is answered by one worker pid that isn't
  deep-gpu's, deep-gpu answers every call and exits 0, and the clean sample probed after the mutations is admitted.
- "The same on every import": two probes in one run and one in a second run.
- "Within f32 rounding": 2.4e-7 of the value (two f32 roundings).
- "Converts in through #439 with positions within its quantization step": #1984's `convert` job (its world, from
  `../../1984-redraft-a/`), positions compared at each triangle corner in world space, as that suite compares them.

## Not tested here

The validator's report on the made-up extension (the criterion holds "whatever it reports"); #529's playing of the
four mapped pointers (the criterion's checks are the probe's `dropped` and the warnings); EXT_meshopt_compression
beside the Khronos name.
