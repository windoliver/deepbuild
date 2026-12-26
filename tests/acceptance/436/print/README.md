# Blind acceptance tests for #436, part "print": 3MF and STL, OBJ and PLY, and Draco

Written blind by a job that saw only issue #436, the design sections it links, the base commit (`688ae8c4f2`, main with
#141's import oracle lane) and the owner's surface brief and note. No implementation of #436 existed or was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Five other parts write the rest of the suite in `../<part>/`.

## What was read

- `gh issue view 436`: scope, fields, the criteria (the three here are the issue's checkboxes 17 to 19), the amendment.
- `node scripts/design-section.mjs --issue 436`; in `docs/canvas-primitives.md` "Export: glTF" (`outputs: {name →
  {profile, file, format, textures, compress}}` and the receipt), "Check input: asset kinds" (`geometry_hash`),
  "Engine export profile" and "Engine export profile: OMI physics"; `AGENTS.md`.
- For surfaces only: `../../434/export/helpers.ts` (the export scenario, the .glb reader, `houseDoc`),
  `../../434-oracle/` (a placed `mesh.asset@1`, the meshopt twin's failure shape), `../../1938/helpers.ts` (the
  `deep-show` build and `run`), `../../1986/` (a real hub, `deep install` of asset-tools and of the private runner's
  plug-in, `deep_job` convert with side files), `crates/deep-show/src/export/gltf.rs` (the base's `outputs`, `PLANTS`,
  the `roundtrip.quantization` issue), `packages/jobs/engine/check/decode.mjs` (the round trip's pinned decoder),
  `packages/jobs/engine/draco/run.mjs`, `packages/jobs/asset-tools/index.ts` and `check/outside.mjs` (`convert`, its
  `convert.glb` check and `formats.mjs`), and outside the repo the private runner's `README.md` and
  `mesh/mesh-import.py`.

## Criteria and tests

Each ID is `#436.` and the first 8 hex digits of the SHA-256 of the checkbox's text, trimmed, white space collapsed.

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC17 | `#436.3453caac` | `ac17-print.test.ts` | (1) a 20 mm `mark.box@1` cube exported with outputs `print_3mf` (`profile: print, format: 3mf`) and `print_stl` (`profile: print, format: stl`): each output's `receipt.outputs.<name>.file` is its written file's SHA-256; the 3MF declares `unit="millimeter"` and, read by this suite's own reader (its build items, components and transforms, in f64), spans 20.000 mm within 0.001 mm on every axis with a signed volume of 8,000 mm³ within 1e-6 relative; the STL is binary (84 + 50 × n bytes) and reads the same; `receipt.outputs.print_stl.unit` is `{file: "not stated", assumed: "mm"}`; then the pinned 3MF reader (below) reads the 3MF with 0 errors and its reading spans 20.000 mm within 0.001 mm on every axis. (2) a placed box with one triangle gone (3 open edges), exported once with only `print_3mf` and once with only `print_stl`: each answers `refused` with code `print.not_watertight`, names `open_edges: 3`, and writes no file. (3) twin `print_in_metres`: the cube's export with both outputs answers `failed`, and its issues name `cube.3mf` and `cube.stl` |
| AC18 | `#436.dba82f27` | `ac18-obj-ply.test.ts` | (1) the house exported with output `house_obj` (`profile: obj`): `house.obj` names an MTL with `mtllib`, written beside it; the MTL names at least one `map_Kd` PNG, written beside it, each equal pixel for pixel to a base color image of the export's own .glb; `house.obj` with its MTL and maps as side files converts through #439's `convert` on `mesh-import@5.3.0` to a .glb whose position, normal, uv0 and color hashes (below) equal the export's .glb's, and which holds a base color map equal to each `map_Kd` pixel for pixel. (2) the house exported with output `house_ply` (`profile: ply`): a `binary_little_endian 1.0` PLY whose vertices carry `red`, `green` and `blue`, converted through `convert` on `mesh-import@5.3.0` to the same four hashes as the export's .glb |
| AC19 | `#436.cfa29719` | `ac19-draco.test.ts` | (1) the house exported with output `packed` (`profile: gltf, compress: draco`): `receipt.outputs.packed.file` is the written file's SHA-256 and its `compress` is `draco`; the file requires KHR_draco_mesh_compression and compresses every primitive; decoded by `plain` of `packages/jobs/engine/check/decode.mjs` (draco3d 1.5.9), each primitive has the uncompressed one's triangle count, every decoded position lies within one step of an uncompressed position of the same primitive and every uncompressed position within one step of a decoded one, the step being the largest extent of the mesh's uncompressed positions over 2^14 − 1. (2) twin `draco_one_step_past`: `failed` with code `asset.roundtrip` and a `roundtrip.quantization` issue whose `mesh` is an index and whose `ids` name its items |

`twins.json` lists the two planted programs by criterion. AC18 names none; each of its tests fails a wrong program by
its own hashes.

## The pinned 3MF reader

The base holds no 3MF validator of its own. This suite pins the private runner's `3mf-convert@1.0.0` run through
#439's `convert` (`deep_job`, `from: 3mf`), whose output check `convert.glb` reads the same file again with
asset-tools' `check/formats.mjs` and holds the two readings' bounds within 1e-4 of the part's size. "Validates it with
0 errors" is that convert answering `done`; its reading is the .glb it writes in metres, scaled here to millimetres.
The volume is read by this suite's own 3MF reader in f64, since the pinned reader's .glb holds f32 metres, whose
rounding alone can pass 1e-6 relative of a cube placed away from the origin. Without the private runner, or when its
plug-in doesn't join `3mf-convert@1.0.0`, the test is BLOCKED, never PASS. lib3mf 2.5.0 from PyPI was considered and
not pinned: running its downloaded library wasn't allowed on this machine.

## The hashes (AC18)

The source is the export's own .glb, written by the same call as the OBJ or PLY. For each file (the source and each
converted .glb) every triangle of every mesh node in the default scene gives three corners: position and normal in
world space (the node's transform composed in f64, normals by the inverse transpose and normalized in f64, then each
rounded to f32), TEXCOORD_0 as stored, and color as 8-bit sRGB RGB and 8-bit alpha of COLOR_0 (white if absent) times
the material's `baseColorFactor` (white if absent). Each triangle is turned so its smallest corner (by position, then
normal, uv0 and color) comes first, and the triangles are sorted by their corners. The position, normal and uv0 hashes
are SHA-256 over those f32 values little-endian in that order, the color hash over the bytes. Welding, splitting,
vertex order, triangle order and corner rotation don't change them; a missing normal or uv0 on any primitive makes that
hash `missing`.

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied
in), with Blender at `/Applications/Blender.app` for `mesh-import`, and:

```sh
npm ci
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/436/print --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/print/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts` into the checkout's target folder, or `$CARGO_TARGET_DIR`.
AC17's first test and both AC18 tests each start a real hub in a temp home under `/tmp/dh1986-*` through
`../../1986/helpers.ts`, which stops every process it started by its PID and removes the folder. `lane.json` runs the
folder alone. Nothing leaves the machine and no model is called.

The base run got no test grant in about 40 minutes and was stopped, so no test has run at the base yet; `BASE-FAILURE.txt`
says what each of the 7 tests is expected to fail on there. The helpers' readers, hashes and Draco comparison have
not been run either.

## Surfaces invented here

1. **Output names and files**: `print_3mf` and `print_stl` (`profile: print` with `format: 3mf` or `stl`),
   `house_obj` (`profile: obj`), `house_ply` (`profile: ply`), `packed` (`profile: gltf, compress: draco`), each
   beside the export's own .glb at `out`; every export call passes `gltf.keep: {ids: extras}`.
2. **The STL's receipt unit**: `receipt.outputs.<name>.unit` is `{file: "not stated", assumed: "mm"}`.
3. **The open-edge refusal**: `outcome: refused`, `code: print.not_watertight`, and `open_edges: <count>` anywhere in
   the reply; nothing is written.
4. **The print twin's failure**: `outcome: failed`, with issues whose JSON holds each file's name.
5. **The Draco twin's failure**: as the base's meshopt twin: `failed`, `asset.roundtrip`, a `roundtrip.quantization`
   issue with `mesh` (an index) and `ids`.
6. **The OBJ's side files**: written beside the OBJ under the names its `mtllib` and the MTL's `map_Kd` lines give.
7. **The fixtures**: the cube `cube`, a `mark.box@1` of 0.02 m at (0, 0.01, 0); the open part `part`, a placed
   `mesh.asset@1` of eight shared corners and eleven of a box's twelve triangles, licensed CC0-1.0.
8. **The hashes and the pinned 3MF reader**, as the two sections above say.

## Readings

- "Each read back" covers the 3MF and the STL; both are held to the axes and the volume.
- "Refused for both" is two exports of the open part, one per format, each refused.
- "Within its quantization step" is at most one step from the nearest position of the other file; Draco may reorder
  vertices and triangles, so positions are matched by distance, both ways.
- "The source's" hashes (AC18) are those of the export's own .glb of the same call.

## Not tested here

AC1 to AC16 and the amendment's criteria (other parts); the 3MF's receipt unit; the OBJ's and PLY's up axis.
