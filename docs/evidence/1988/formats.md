# #1988: LWO, MDD and VTK convert in through registered tools

Each format has its own pinned tool on the private runner (`~/.deepbuild/private-runner`, this Mac only, outside the repo), joined to `convert` at `run {url}`:

| from | tool | reads |
|---|---|---|
| `lwo` | `lwo-convert@1.0.0` | LWO2 and LWOB: layers as meshes, polygons fanned to triangles, surfaces as materials with their base colour, one UV colour image per surface (PNG or JPEG, from a TXUV vertex map and its per-polygon overrides) |
| `mdd` | `mdd-convert@1.0.0` | an MDD point cache applied onto the job's `onto` .glb (`params.onto` its sha256): one morph target per frame and one clip `mdd` |
| `vtk` | `vtk-convert@1.0.0` | legacy VTK `DATASET POLYDATA`, ASCII or BINARY, version 3 lists or 5.1 OFFSETS/CONNECTIVITY: POINTS, POLYGONS, TRIANGLE_STRIPS, POINT_DATA NORMALS and TEXTURE_COORDINATES; everything else listed in the receipt's `dropped` |

Every output is a .glb in metres with +Y up. LWO and MDD are left-handed with +Y up, so z is negated (and LWO's clockwise polygons are reversed); VTK is right-handed, `up: z` turns it to +Y up, and `unit_scale` (or `units`) scales MDD and VTK. Each receipt carries `contents` rows.

## How it was run

A probe in the session scratchpad wrote each fixture by hand from the format's spec, started `serve.mjs` on a free port, posted each fixture to its route as `{params, inputs}` in base64, and read every .glb three ways: `convertHolds` from `packages/jobs/asset-tools/check/outside.mjs`, the pinned Khronos glTF validator 2.0.0-dev.3.10 (`~/.cache/deepbuild-acceptance/gltf-validator-2.0.0-dev.3.10`), and the probe's own check of each format's geometry. Each planted converter is a copy of the tool's module with one line changed, read by the same own check. Today `convertHolds` checks these outputs only as readable .glb files with their buffers and extensions; it has no per-format line for LWO, MDD or VTK.

The `/report` route listed `lwo-convert@1.0.0 mdd-convert@1.0.0 vtk-convert@1.0.0` beside the earlier tools.

## Results

| format | fixture | vertices | triangles | morph targets | materials | validator | convert.glb | own check |
|---|---|---|---|---|---|---|---|---|
| LWO2 | cube: 8 points, 6 quads, surfaces Red and Blue by PTAG | 8 | 12 | 0 | 2 (1,0,0 and 0,0,1) | 0 errors, 0 warnings | holds | passes: each vertex is its point with z negated, every triangle faces out |
| LWO2 | the same cube with a UV colour image `Images/wood.png` | 8 | 12 | 0 | 2 | 0 errors, 0 warnings | holds | passes; the image is held byte-equal |
| LWOB | one triangle, surface Green | 3 | 1 | 0 | 1 (0,1,0) | 0 errors, 0 warnings | holds | passes |
| MDD | 4 frames of 8 points at 0, 0.5, 1 and 1.5 s, frame f moved by (0.1f, 0.2f, 0.3f), onto the LWO cube's .glb | 8 | 12 | 4 | 2 | 0 errors, 0 warnings | holds | passes: at each frame's time the clip's weights move every vertex to that frame's point within 1e-5 |
| VTK ASCII 3.0 | 12 points, 2 quads, a 6-point strip, a line, point scalars, normals and texture coordinates | 12 | 8 | 0 | 0 | 0 errors, 0 warnings | holds | passes: every triangle faces +Z like its cell; dropped `LINES (1 cells)` and `POINT_DATA SCALARS temperature` |
| VTK BINARY 3.0 | the same sheet in big-endian binary | 12 | 8 | 0 | 0 | 0 errors, 0 warnings | holds | passes; the same indices, positions and normals as ASCII, texture coordinates within 1e-7 |
| VTK ASCII 5.1 | the 2 quads and the strip as OFFSETS/CONNECTIVITY | 12 | 8 | 0 | 0 | 0 errors, 0 warnings | holds | passes |

`up: z` with `unit_scale: 0.001` put the VTK point (0, 3, 0) at (0, 0, -0.003) and the normal (0, 0, 2) at (0, 1, 0).

## Refusals, each naming the file and its sha256

- LWO2 cube naming `Images/wood.png` with no side file: `the file cube.lwo names the image Images/wood.png, which no side file holds (sha256 c1e33f9a…, 532 bytes)`
- LWO2 cut to 60 bytes: `can't read the file cut.lwo: its FORM says 342 bytes and it holds 60 (sha256 365bbad4…, 60 bytes)`
- MDD of 7 points onto the 8-vertex cube: `the file seven.mdd moves 7 points and the onto mesh holds 8 vertices (sha256 3af3dddf…, 360 bytes)`
- MDD whose `params.onto` matches no input: `no onto input has the sha256 0000… that params.onto names (sha256 77318756…, 408 bytes)`
- VTK unstructured grid: `can't read the file grid.vtk: it holds DATASET UNSTRUCTURED_GRID, and this tool reads POLYDATA (sha256 3a789b02…, 76 bytes)`

## Planted converters, each failing

| format | planted change | own check's finding |
|---|---|---|
| LWO | keeps the file's clockwise winding (no reverse after negating z) | `triangle 0 faces inward` … `triangle 11 faces inward` (all 12) |
| MDD | applies frame `frames - 1 - f` as morph target f (frames in reverse) | `frame 0 (t=0 s): vertex 0 is at -0.200,0.100,-0.400, not -0.500,-0.500,0.500`, and likewise at frames 1 to 3 |
| VTK | fans every strip triangle (i, i+1, i+2) without alternating odd ones | `triangle 5 (3,7,4) faces -Z, its cell faces +Z; triangle 7 (4,8,5) faces -Z, its cell faces +Z` |

## VTK files written by VTK itself

VTK 9.7.2's `vtkPolyDataWriter` (the `vtk` wheel from PyPI, in a scratch venv) wrote three polydata, each as legacy 4.2 and 5.1, ASCII and BINARY: a sphere of 320 triangles with normals and texture coordinates (`vtkSphereSource` and `vtkTextureMapToSphere`), the same sphere as 40 triangle strips (`vtkStripper`), and a 3 × 2 plane of quads (`vtkPlaneSource`). Each of the 12 files went through `vtk-convert` and was compared with VTK's own reading of that file (`vtkPolyDataReader`, `vtkTriangleFilter`, `vtkMassProperties`):

| polydata | files | positions | triangles | facing | normals | UVs (v flipped for glTF) | validator | convert.glb |
|---|---|---|---|---|---|---|---|---|
| sphere, triangles | 4 | exact | 320 of 320 are VTK's | 320 of 320 outward | within 3.1e-8 | within 3e-8 | 0 errors, 0 warnings | holds |
| sphere, strips | 4 | exact | 320 of 320 are VTK's | 320 of 320 outward | within 3.1e-8 | within 3e-8 | 0 errors, 0 warnings | holds |
| plane, quads | 4 | exact | 12, each quad split on the other diagonal from VTK's; area equal within 2.2e-16 | 12 of 12 along the normals | exact | exact | 0 errors, 0 warnings | holds |

## Not proven

- Every LWO and MDD fixture was written by hand from the format's spec: no LWO or MDD writer is on this Mac.
- Polygons are fanned, which is right for convex polygons only; a concave LWO or VTK polygon would be fanned wrong.
- LWO surface colours go to `baseColorFactor` as stored; only a COLR image block with UV projection is read; other channels, procedural textures and non-PNG/JPEG images are listed in `dropped`.
