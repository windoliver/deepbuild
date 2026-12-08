# #1914 evidence: the treasure chest's engine jobs

Every picture below is drawn from the bytes a real hub stored when it ran the chest's chain: `deep_job` through the supervisor, the plug-ins `deepbuild/unwrap`, `deepbuild/bake` and `deepbuild/engine` installed as the blind suite installs them. `chain.json` holds each output's hash, the KTX2 readings, the reruns and the BLOCKED replies. The jobs have no canvas or app surface of their own, so these are renders of their outputs, made with a plain software rasterizer, not screenshots of the app.

## The chain's outputs

| Picture | What it shows |
|---|---|
| ![uv1 atlas](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/uv1-atlas.png?raw=true) | `unwrap` on `planar-unwrap@1.0.0`: the chest's 1,944 triangles in uv1, 12 charts, none flipped or overlapping, over the 1,024 px base colour the bake wrote into them (dimmed), padding visible as the colour bleeding past each chart |
| ![KTX2 base colour on the chest](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/chest-ktx2-base-color.png?raw=true) | The chest textured through uv1 with `base_color.ktx2` decoded back to RGBA8 (`ktx extract --transcode rgba8 --raw`): the bake's waves continue across chart seams |
| ![LOD0](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/lod0-wire.png?raw=true) ![LOD1](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/lod1-wire.png?raw=true) ![LOD2](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/lod2-wire.png?raw=true) | `simplify` on `meshoptimizer@1.3.0`: the input at 1,944 triangles, `lod1` at 1,600 and `lod2` at 500. Every LOD triangle lies on one of the chest's 13 planes and each plane keeps its input area to 1e-4; the receipt's errors are 6.4e-6 and 1.9e-4 of the mesh's extent |
| ![tangents](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/chest-tangents.png?raw=true) | `tangents` on `mikktspace@1.0.0` over uv1, each corner's TANGENT as colour: one direction per flat face, as each face's chart is a straight plane in uv1 |
| ![flip-one](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/1914/pictures/uv1-flip-one.png?raw=true) | AC4's planted `flip-one@1.0.0` unwrap: face 16 of chart 0 mirrored in uv1 (red). The chained bake and encode both answer BLOCKED: "waits on unwrap on flip-one@1.0.0 … which failed: … unwrap.charts (failed: chart 0 (item chest): face 16 is flipped) …; nothing ran" |

The four KTX2 files, read back from each file's data format descriptor, each 1,024 px with 11 levels:

| Map | Transfer | Primaries | `ktx validate --gltf-basisu` |
|---|---|---|---|
| base_color | srgb | bt709 | 0 |
| emission | srgb | bt709 | 0 |
| normal | linear | unspecified | 0 |
| orm | linear | unspecified | 0 |

The reruns of `pack`, `simplify` and `tangents` with the same inputs are each `hit` with the same output hashes.

## The blind suite

- On the merged tree (main merged at `1ac374f95`, the `ktx` build below): 9 of 9 pass (`suite-merged.txt`).
- At its base `974eb6fc0`: 9 of 9 fail, each because `packages/jobs/engine` doesn't exist there (`base-974eb6fc0.txt`).

## The issue's upstream oracle tests

The issue's Oracle line pins three upstream suites for criteria 1 and 3. Each was run against our builds:

| Criterion | Upstream | How it ran | Result |
|---|---|---|---|
| 1 | meshoptimizer `9e1f07b159` demo/tests.cpp: simplifySeam, simplifySeamAttr, simplifySeamFake, simplifyAttr (both weightings) | `oracle/meshopt/upstream-simplify-tests.mjs` calls our `simplify/meshopt.wasm` with upstream's inputs and asserts upstream's index buffers and error bounds | 5 of 5 PASS |
| 1 | The pinned Rust MikkTSpace port's sample_data test at `9de78a281b`: 7 OBJ meshes, every corner equal to the reference C MikkTSpace (`mikktspace-sys` 0.1.1) | `oracle/mikktspace`: the same test with `deep_tangents::tangents_of` in the port's place | 7 of 7 exact (154,773 corners, max difference 0) with the C reference built `-ffp-contract=off` (`ours-vs-c-no-fma.txt`). With Apple clang's default flags the C reference fuses multiply-adds and the pinned port itself fails against it on all 7 files, exactly where ours does (`ours-vs-c-default-flags.txt`); ours equals the port on every corner |
| 3 | KTX-Software-CTS `82b418abe5` (the CTS pinned by KTX-Software v4.4.2): create colorspaces_png, assign_tf_linear, assign_tf_srgb, assign_primaries_png; validate 6304, 3101, 3102 with `--gltf-basisu` | `oracle/ktx/run-cts.mjs` expands each case as `clitest.py` does and runs it on our `ktx.wasm` | 306 of 306 subcases PASS (`result-after.txt`) |

The KTX run first failed 65 of the 104 `validate` subcases (`result-before.txt`): our WebAssembly `ktx` was built without exception catching, so a failed validation aborted with status 1 where the tool returns 3, and output with no closing newline (`--format mini-json`) was never flushed. `scripts/ktx-wasm.mjs` now builds with `-fexceptions` and exports `fflush`, which `ktx/run.mjs` and `check/textures.mjs` call after each run.

To rerun the MikkTSpace oracle: copy `oracle/mikktspace/oracle.Cargo.toml` to `Cargo.toml` beside `tests/`, set `OBJ_DIR` to the oracle's copy of the upstream sample data and `CFLAGS=-ffp-contract=off`, and run `cargo test --release` under `node scripts/throttle.mjs test`.
