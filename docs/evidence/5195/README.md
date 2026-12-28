# #5195 evidence: compress keeps the chest's vertex attributes

## On a real hub

Both runs below ran on this change at `83c6fe6e1a` (main merged), under one test grant on Dec 9, 2026.

- **The blind suite `tests/acceptance/5195`: 5 of 5 pass**, 2 of 2 files (`suite-on-change.txt`). At the base, all 5 failed for the expected reasons (`tests/acceptance/5195/BASE-FAILURE.txt`).
- **#437's record of the chest's chain:** `docs/evidence/437/record.test.ts` passes. Its compress output now holds NORMAL, POSITION, TANGENT, TEXCOORD_0 and TEXCOORD_1, where #437's run held only NORMAL and POSITION. The Khronos glTF Validator 2.0.0-dev.3.10 reports 0 errors, 0 warnings and 5 infos (`compress.mesh.glb.gltf-validator.json`):
  - `UNSUPPORTED_EXTENSION`: the validator can't decode `EXT_meshopt_compression`;
  - `UNUSED_MESH_TANGENT`, and `UNUSED_OBJECT` on TEXCOORD_0 and TEXCOORD_1: the job mesh carries no material yet to read them;
  - `UNUSED_OBJECT` on gltfpack's fallback buffer.
  
  The run's whole chain is in `chain-437-on-this-change.json`. Every rerun is a cache hit with the same hashes.
- **Seen on the way, outside this change:** in this run, the bake's base_color, normal and roughness files, and pack's orm, hash differently from #437's two recorded runs. The tools, the chest document and the unwrap mesh (`0fb698c13f7f`) are the same, and every KTX2 file encoded from those maps is byte-identical. The constant maps (metallic, emission) match. Run directly, the bake tool repeats byte for byte, so the variation is between hub runs. Its cause isn't known. #437's `chain.json` is left as #437 recorded it.

## Pictures

The chest from #1914's fixture: unwrapped on `xatlas@1.0.0` into uv1, given tangents on `mikktspace@1.0.0` over uv1, then compressed on `gltfpack@1.3.0` with `mesh: meshopt`. Each tool was run directly from its folder, with the same `{params, inputs}` a hub gives it. The "merge base" tool is `gltfpack/run.mjs` at `e612e94c46`, and its wasm is unchanged. Each compressed output was decoded back to floats with gltfpack, then drawn by a plain software rasterizer from one camera. The jobs have no canvas or app surface, so these are renders of their outputs, not screenshots of the app. The base colour is `deep-bake@1.0.0`'s atlas bake of the chest document into uv1, sampled through each mesh's `TEXCOORD_1`.

![Before and after](https://github.com/windoliver/deepbuild/blob/79d9e6f9b5417ee3f34dfa26ed11c57e799565d9/docs/evidence/5195/compress-before-after.png?raw=true)

| Output | Stored attributes | Base-colour picture against the input's (420 × 340 px) | TANGENT picture against the input's |
|---|---|---|---|
| compress at the merge base | POSITION, NORMAL | 68,442 px differ: drawn grey, with no uv1 to read the map through | 68,442 px differ: no tangents |
| compress on this change, `quantize: false` | POSITION, NORMAL, TANGENT, TEXCOORD_0, TEXCOORD_1 | 0 px differ | 3 px differ, by 1 level, where gltfpack's new triangle order resolves equal-depth edge ties the other way |
| compress on this change, `quantize: true` | the same five | 13,060 px differ by 1–2 levels; 11 by 3–8; 35 silhouette pixels by up to 46, where the position step moves an anti-aliased edge by under a pixel | 46 px differ, on silhouette edges |

Every output keeps the input's 1,944 triangles and its bounds. With `quantize: true`, the bounds are within 1.6e-5 of the input's, under the 6.7e-5 position step. `_SOURCE` is dropped by design: gltfpack doesn't keep application-specific attributes.

A turntable of the base colour, for the input, the merge base and this change ([mp4](https://github.com/windoliver/deepbuild/blob/79d9e6f9b5417ee3f34dfa26ed11c57e799565d9/docs/evidence/5195/compress-turntable.mp4?raw=true)):

![Turntable](https://github.com/windoliver/deepbuild/blob/79d9e6f9b5417ee3f34dfa26ed11c57e799565d9/docs/evidence/5195/compress-turntable.apng?raw=true)
