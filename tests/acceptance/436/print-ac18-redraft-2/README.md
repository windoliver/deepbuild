# Blind acceptance tests for #436, part "print-ac18-redraft-2": OBJ and PLY converted back in

Written blind by a job that saw only issue #436, its design sections, the owner's surface brief and the base commit `874ba19346` (main at `688ae8c4f2` with #141's import lane merged). No implementation of #436 and no earlier draft of this criterion was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #436: scope, fields, the criteria. The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed).
- `node scripts/design-section.mjs --issue 436`; `docs/canvas-primitives.md` "Export: glTF" and "Asset job" (`convert`'s inbound params, the units and up axis it takes when a file states none, and the as-built notes of #1984, #1985 and #1986).
- At the base, for surfaces only: `tests/acceptance/434/export/`, `tests/acceptance/1938/helpers.ts`, `tests/acceptance/1985/`, `tests/acceptance/1986/images.ts`, `tests/acceptance/1990/helpers.ts`, `crates/deep-show/src/export/gltf.rs` and its `plan.rs`, `packages/jobs/asset-tools/check/outside.mjs`. Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs`, `tools.mjs`, `contents.mjs` and `mesh/mesh-import.py`.

## What the house holds

`houseDoc` exported as glTF at the base: 7 mesh nodes, 228 triangles, every one with position and normal.

| Item | Triangles | `TEXCOORD_0` | Base color factor (linear) |
|---|---|---|---|
| `wa` | 28 | none | 0.2582, 0.2747, 0.3095 |
| `wb` | 12 | none | the same |
| `door` | 12 | yes, −0.45 to 2.1 (it repeats) | the same |
| `floor` | 32 | none | the same |
| `roof` | 8 | none | the same |
| `stair` | 124 | none | the same |
| `chimney` | 12 | yes, 0 to 1 | 0.55, 0.22, 0.15 (`brick`) |

It holds no texture and no `COLOR_0`. So:

- **The source's color** is each material's base color factor. An OBJ carries it in its MTL, the PLY in its vertex colors.
- **The source's uv0** exists on 24 triangles, the door's and the chimney's. The uv0 hash is taken over those. A PLY has one vertex layout, so its other vertices need some filler uv; an OBJ may leave theirs out or add its own. Neither is judged.
- **The base color map** can only be drawn where a face has a uv. The door's and the chimney's uv0 overlap and the door's repeats, so one shared atlas can't keep both; how many maps the MTL names is left open, at least one.

## Criterion and tests

| AC | ID | File | Tests |
|---|---|---|---|
| AC18 | `#436.dba82f27` | `ac18-converts-back.test.ts` | (1) the house's export writes `house.obj`, which names one material library written beside it, which names at least one `map_Kd` written beside it; the OBJ converts on `mesh-import@5.3.0` with the MTL and maps as side files, answers `done`, and the stored .glb's position, normal, uv0 and color hashes equal the house's |
| AC18 | `#436.dba82f27` | `ac18-converts-back.test.ts` | (2) the house's export writes `house.ply`, whose header reads `format binary_little_endian 1.0` and has `red`, `green` and `blue`; it converts the same way, with the four hashes equal |

AC18 names no planted program, so there is no `twins.json`.

| File | Holds |
|---|---|
| `house.ts` | the export call, the files it wrote, and the convert through a real hub (`../../1985/helpers.ts`) |
| `surface.ts` | a .glb's triangles in world space with each corner's position, normal, uv0 and color, and the four hashes |

## The hashes

Every value goes through text (OBJ), 8-bit color or the importer's 16-bit packed normals, and the importer reorders vertices, so a hash of the raw buffers can't survive a right convert. Each hash is the SHA-256 of one attribute at every corner of every triangle, in world space, each triangle turned to start at its lowest corner with its winding kept, triangles sorted by position. Before hashing, a value within a fixed distance of one of the house's own values for that attribute becomes that value: 1e-5 m for position, 1e-3 for normal, 1e-5 for uv0, one 8-bit sRGB step for color. A value further away stays as it is and changes the hash. In the house, any two values that differ by more than float rounding are at least 0.0033 m apart in position, 0.13 in normal, 0.02 in uv0 and 4 sRGB steps in color, so no two are confused.

A corner's color is the material's base color factor × its base color map at the middle of the triangle's uv0 × `COLOR_0`, written as sRGB.

The house's hashes come from the glTF file the same export call writes at `out`, which #434's suite holds to the document.

## Checked with a hand-written writer

Before delivery, a scratch writer kept outside the repo turned the base's `house.glb` into both files by the rules above. A scratch script posted them straight to the private runner's `/mesh-import` and hashed what came back with `surface.ts`. Both came back with all four hashes equal, and so did a PLY with float colors. This skipped the hub: `deep_job` and `convert`'s own checks (`convert.side`, `convert.glb`, `convert.units`) have not been run on these files, and neither has this suite (`BASE-FAILURE.txt`). Each wrong writer changed the hash it should:

| Wrong writer | Hash that changed |
|---|---|
| OBJ or PLY with v not flipped to a bottom-left origin | uv0 |
| PLY without uv | uv0 |
| OBJ or PLY with every normal the same | normal |
| OBJ whose `Kd` is sRGB, or whose map is white | color |
| PLY whose colors are linear instead of sRGB | color |
| OBJ or PLY in millimetres | position |
| OBJ rounded to 2 decimals, wound backwards, or missing an item | position |

An OBJ without `vn` comes back equal, because the importer makes the same flat normals for a house of flat faces.

## Surfaces invented here

1. **The outputs**: `gltf.outputs.obj` is `{profile: "obj", format: "obj", file}` and `gltf.outputs.ply` is `{profile: "ply", format: "ply", file}`, on the export call `{call: "export", video: {codec: "gltf"}, …}`. The fields are the design's; the names `obj` and `ply` follow the issue's `usdz` and `usd`, whose profile is named after its format.
2. **The files beside the OBJ**: the MTL and the maps are written in the OBJ's folder or below it, named in `mtllib` and `map_Kd` by their path from the OBJ's folder, without spaces or map options. The maps are PNG.
3. **The plain file**: `out` still gets the glTF export, uncompressed, as at the base.

## Readings

- "Convert back in through #439": `deep_job {op: run, kind: convert, tool: mesh-import@5.3.0, params: {from, to: glb, side}}` with no `up`, `units` or `unit_scale`, so an OBJ and a PLY are read as `convert` reads them by default: metres, +Y up.
- `mesh-import@5.3.0` reads `Kd` as linear, a PLY's `red`, `green` and `blue` as sRGB, and a PLY's uv from `s` and `t`.
- Without the private runner, or when it doesn't hold `mesh-import@5.3.0`, the test fails with `BLOCKED: …`, never passes.

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/print-ac18-redraft-2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/print-ac18-redraft-2/tsconfig.json
```

The file builds `deep-show` through `../../1938/helpers.ts`. Each test that gets both files starts its own hub in a temp home. No model is called and nothing leaves the machine.

**Not run at the base yet:** no test grant came in two waits, of 60 and 120 minutes, so neither test has a result (`BASE-FAILURE.txt`). Run the command above at `874ba19346` and see both fail before this suite counts as proof.
