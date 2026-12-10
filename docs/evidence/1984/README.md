# #1984 evidence: every format converts in on the private runner, and the canvas draws the result

Recorded on this Mac (Mac17,10, M5 Max) at this PR's head, under the owner's delegation. The jobs have no screen of their own. So each picture shows the converted .glb that a real hub stored, drawn by `deep-gpu run` (`view3d`, the canvas's own renderer, on this Mac's GPU), next to what the hub, the validator and the canvas answered.

![All six](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/all.png?raw=true)

[orbit.mp4](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/orbit.mp4?raw=true): all six, the camera orbiting each for 4 s at 30 fps.

| Picture | Source | Tool on the private runner | What it shows |
|---|---|---|---|
| [fbx.png](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/fbx.png?raw=true) | binary FBX, centimetres, Z up: an L of 60 × 40 × 90 cm | `fbx-convert@2020.3.7`, built on the FBX writer's own SDK | bounds [−0.3, 0, −0.2] .. [0.3, 0.9, 0.2] m: the 90 cm side is now +Y |
| [obj.png](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/obj.png?raw=true) | OBJ + `chest.mtl` + `textures/wood.png` as side files | `mesh-import@5.3.0`, an upstream modeling suite run headless | the texture is in the .glb (1 image), drawn on the chest |
| [stl.png](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/stl.png?raw=true) | STL, millimetres, Z up: 240 × 160 × 45 mm | `mesh-import@5.3.0` | bounds 0.24 × 0.045 × 0.16 m, lying flat |
| [ply.png](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/ply.png?raw=true) | ASCII PLY scan | `mesh-import@5.3.0` | the scan as it came, in metres with +Y up |
| [draco.png](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/draco.png?raw=true) | .glb requiring `KHR_draco_mesh_compression` | `gltf-decode@1.0.0` (draco3d 1.5.9) | the output requires no extension |
| [meshopt.png](https://github.com/windoliver/deepbuild/blob/1dd40ad06a66033116e361d65cf9477624fc6047/docs/evidence/1984/pictures/meshopt.png?raw=true) | .glb requiring `EXT_meshopt_compression`, `KHR_mesh_quantization`, `KHR_texture_basisu` | `gltf-decode@1.0.0` (meshoptimizer 1.3.0) | the output keeps only what the probe reads (quantization, the KTX2 image), which is drawn |

Each card's facts are the run's (`record.json`):
- Every convert answered `done`.
- The Khronos glTF Validator 2.0.0-dev.3.10 finds 0 errors in every output. The meshopt copy has 2 warnings, both for the KTX2 image the validator can't read.
- Each output carries the source's licence.
- Given the raw sources, the canvas refuses each one before the convert: `out_of_range` for FBX, OBJ, STL and PLY, which aren't glTF, and `extension_required` for the Draco and meshopt files.

## The oracle's upstream import tests, run on our tools

The issue's oracle pins an upstream modeling suite's import tests: 98 FBX, 54 OBJ, 5 STL and 33 PLY files, each with a reference dump of what that suite built. `oracle-fbx.mjs` and `oracle-mesh.mjs` run each file through the private runner's tool. Per file they compare:
- whether the import fails as the reference does;
- the triangle count against the reference's mesh objects (the sum of loops − 2 × faces);
- whether the Khronos validator passes our .glb.

Each row is keyed by the file's sha256 (`oracle-fbx.json`, `oracle-mesh.json`).

| Format | Agrees | Differs | Why it differs |
|---|---|---|---|
| FBX | 96 | 2 | `5cc1ba8a9dd33fdb` names a texture that no file in the oracle holds: ours fails, naming it, as the issue says a missing image must; upstream puts in a placeholder. `480d3b65e638bcca` holds a NURBS surface: ours tessellates it (18 triangles) and upstream drops it |
| OBJ | 44 | 10 | each names an MTL or image that no file in the oracle holds: ours fails, naming it. With stand-in files for those names, all 54 agree |
| STL | 5 | 0 | |
| PLY | 33 | 0 | |

What the oracle run found and this PR's tools now do:
- **FBX:**
  - read a file whose only flaw is a warning on one optional layer (tangents, smoothing, crease) instead of refusing it;
  - read an ASCII FBX that lacks its header comment;
  - find textures by their Windows path or by file name under the source's folder;
  - turn TGA and other images into PNG;
  - drop a texture from a mesh with no UVs;
  - drop a polygon that repeats another's vertices, as upstream does.
- **OBJ:**
  - read a quoted `mtllib`, and a bare `mtllib` line with no name;
  - drop a texture from a mesh with no UVs, which would otherwise be written with `texCoord: -1`.

## To rerun

The tools live in the private runner, outside the repo (`$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`). First build the workspaces and `deep-gpu` as `tests/acceptance/1984-redraft-a/README.md` says. Then:

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/1984 --testTimeout=3600000
node docs/evidence/1984/shoot.mjs
node docs/evidence/1984/oracle-fbx.mjs <oracle vendor tests folder> ~/.deepbuild/private-runner <out>
node docs/evidence/1984/oracle-mesh.mjs <oracle vendor tests folder> ~/.deepbuild/private-runner <out>
```

The recording writes its frames to the temp folder's `deep-1984-evidence`. `shoot.mjs` composes the pictures with headless Chrome, through the repo's playwright, and the video with ffmpeg.

My call on the pictures: every model stands the right way up at its real size. The OBJ's checker texture and the meshopt file's KTX2 colours are drawn. Shadows fall on the ground. Nothing is missing or inside out.
