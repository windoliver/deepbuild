# #437 evidence: the chest's job outputs by hash, their reruns, and the validator and KTX reports

All seven parts of #437 (#1910 to #1916) are closed. This folder records the issue's Proof line in one run on one real hub, with `deepbuild/unwrap`, `deepbuild/bake`, `deepbuild/engine` and `deepbuild/asset-tools` installed the way their blind suites install them. `record.test.ts` runs the chest's chain through `deep_job` and then runs each job a second time. It reads every stored file back from the hub's evidence store and checks it:

- each `.glb` with the Khronos glTF Validator 2.0.0-dev.3.10, the copy #1984's helper fetches and checks against its pinned sha512;
- each `.ktx2` with `ktx validate --gltf-basisu --format json` on our `ktx@4.4.2` WebAssembly build, the build #1914 ran against KTX-Software's CTS.

`chain.json` holds the commit, each output's hash, the reruns, and a summary of each report. `reports/` holds every report in full.

## Outputs by hash, and the reruns

| Job | Tool | Outputs (first 12 hex of each SHA-256; full hashes in `chain.json`) | Second run |
|---|---|---|---|
| unwrap | `xatlas@1.0.0` | mesh `0fb698c13f7f` | cache hit, 0 processes, same hashes |
| bake | `deep-bake@1.0.0` | base_color `b6464754da27`, normal `1620238f6af7`, metallic `701700dee27a`, roughness `1926d5e0b564`, emission `6e58532dc339` | cache hit, 0 processes, same hashes |
| pack | `deep-pack@1.0.0` | orm `62522861bd9b` | cache hit, 0 processes, same hashes |
| texture.encode | `ktx@4.4.2` | base_color `1d085b57b0f0`, emission `73518b8e9845`, normal `1677129d06da`, orm `f39bc1b473b6` | cache hit, 0 processes, same hashes |
| tangents | `mikktspace@1.0.0` | mesh `10fe710ad000` | cache hit, 0 processes, same hashes |
| simplify | `meshoptimizer@1.3.0` | lods `461b24834952` | cache hit, 0 processes, same hashes |
| compress | `gltfpack@1.3.0` | mesh `fbd9fc51dc06` | cache hit, 0 processes, same hashes |

Bake's `curvature` and pack's `mask_map` are empty (`e3b0c44298fc…`) because this chain asks for neither.

## The validator found a defect, fixed in this PR

The first run (`before/`) failed the Khronos validator on three of the four meshes with `MESH_PRIMITIVE_INDEXED_SEMANTIC_CONTINUITY`: unwrap 1 error, tangents 1, the two LODs 2. Unwrap stores uv1 as `TEXCOORD_1`, as #4615 specified. The chest has no uv0, so its meshes carried `TEXCOORD_1` with no `TEXCOORD_0`, and glTF requires the sets to start at 0. Tangents and simplify keep every attribute they're given, so the error carried down the chain.

Unwrap now writes an all-zero `TEXCOORD_0` when an input primitive has none (`packages/jobs/unwrap/{tool,xatlas}/glb.mjs`). Bake reads an all-zero uv0 exactly as it reads a missing one: uv0 (0, 0) and the tangent (1, 0, 0, 1). So every bake map, the ORM map and the four KTX2 files are byte-identical before and after the fix. Only the meshes changed (`before/chain.json` against `chain.json`). Compress's mesh is unchanged too, because gltfpack drops the UV sets (see Open). Its receipt changed only in `bytes_in`. `packages/jobs/test/unwrap-uv-sets.test.ts` failed on both tools before the fix (`before/unwrap-uv-sets.txt`) and passes after.

| File | Errors | Warnings | Infos | Attributes |
|---|---|---|---|---|
| `unwrap.mesh.glb` | 0 (was 1) | 0 | 2 | POSITION, TEXCOORD_0, TEXCOORD_1, _SOURCE |
| `tangents.mesh.glb` | 0 (was 1) | 0 | 3 | NORMAL, POSITION, TANGENT, TEXCOORD_0, TEXCOORD_1, _SOURCE |
| `simplify.lods.glb` | 0 (was 2) | 0 | 6 | NORMAL, POSITION, TANGENT, TEXCOORD_0, TEXCOORD_1, _SOURCE |
| `compress.mesh.glb` | 0 | 0 | 2 | NORMAL, POSITION |

The infos are of three kinds:
- `UNUSED_OBJECT` and `UNUSED_MESH_TANGENT`: the job meshes carry no material yet, so nothing reads their UV sets or tangents. The export adds materials (#434, #436).
- `UNSUPPORTED_EXTENSION`: the validator can't decode `EXT_meshopt_compression`'s payload.
- `UNUSED_OBJECT` on gltfpack's fallback buffer.

| KTX2 | Transfer | Primaries | Size | Levels | `ktx validate --gltf-basisu` |
|---|---|---|---|---|---|
| base_color | srgb | bt709 | 1,024 px | 11 | valid, no messages |
| emission | srgb | bt709 | 1,024 px | 11 | valid, no messages |
| normal | linear | unspecified | 1,024 px | 11 | valid, no messages |
| orm | linear | unspecified | 1,024 px | 11 | valid, no messages |

## Open

- Compress drops the attributes no material reads, so the compressed chest keeps only POSITION and NORMAL. gltfpack runs without `-kv`, and `compress.mesh` doesn't compare attributes. Filed as #5195 and fixed there; this chain re-run on the fix is in `docs/evidence/5195/`.

## To rerun

Build the workspaces and `deep-hook` and `deep-evidence`. If the validator isn't cached at `~/.cache/deepbuild-acceptance/gltf-validator-2.0.0-dev.3.10`, run `tests/acceptance/1984` once to fetch it. Then:

```
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/437 --testTimeout=1800000
```
