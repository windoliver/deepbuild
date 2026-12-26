# Blind acceptance tests for #436, part print-ac18-redraft: the house as OBJ and PLY, converted back in

Written blind by a job that saw only issue #436, the design sections it links and the base commit `874ba19346` (main
at `688ae8c4f2` with #141's import oracle lane merged), with the owner's brief for this part. No implementation of
#436 and no earlier draft of this criterion was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #436 (`gh issue view 436`): scope, fields, the criteria and the Amended section. The ID is `#436.` and the
  first 8 hex digits of the SHA-256 of the checkbox's text, trimmed and white space collapsed.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided (game-engine import checks,
  outside renderers as local test oracles, asset jobs that run an outside modeling tool, oracle lanes); Engine export
  profile; Engine export profile: OMI physics. In `docs/canvas-primitives.md`, Export: glTF (`outputs: {name →
  {profile, file, format, textures, compress}}`, the receipt's `files`).
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/434/export/helpers.ts` (`houseDoc`, the export scenario, the receipt readers,
  the .glb reader), `tests/acceptance/1938/helpers.ts` (the `deep-show` build and `run`), `tests/acceptance/1986/`
  (the world: a real hub, `deep mcp`, `deep install` of asset-tools and of the private runner's plug-in, `convert`
  through `deep_job`, `side` files, the PNG reader), `tests/acceptance/1990/helpers.ts`, `tests/acceptance/1988/README.md`,
  `packages/jobs/asset-tools/index.ts` (#439's `convert`: params `from`, `to`, `up`, `units`, `side`) and
  `check/outside.mjs` (`convert.glb`), `crates/deep-show/src/export/gltf.rs` and `gltf/plan.rs` (what the base writes).
  Outside the repo, the private runner's `README.md`, `serve.mjs`, `plugin.mjs`, `tools.mjs`, `contents.mjs` and
  `mesh/mesh-import.py`.

## What the house holds at the base

Read from the base's own glTF export of `houseDoc()` (`deep-show run`, `gltf: {keep: {ids: extras}}`), before the
hashes were fixed:

- 7 mesh nodes, one per item: `wa`, `wb`, `door`, `floor`, `roof`, `stair`, `chimney`, placed by translation only;
  228 triangles, none degenerate, no two on the same three corners.
- Every primitive has `POSITION` and `NORMAL`. Only `door` and `chimney` have `TEXCOORD_0` (`door` also
  `TEXCOORD_1`). No primitive has `COLOR_0`, and the file holds no image.
- One material per item: six share the linear base color (0.2582, 0.2747, 0.3095), sRGB 139, 143, 151; the chimney's
  `brick` is (0.55, 0.22, 0.15).

So the house has no base color map to carry over and no uv0 on five of its seven items. The OBJ's map and the PLY's
vertex colors carry the materials' base colors, and the uv0 hash reads a corner without `TEXCOORD_0` as (0, 0), as the
base's own writer fills `TEXCOORD_0` with zeros where a mesh has only uv1 (`gltf/plan.rs`).

## Criterion and tests

| AC | ID | File | Tests |
|---|---|---|---|
| AC18 | `#436.dba82f27` | `ac18-house-files.test.ts` | (1) One export of the house writes `house.glb` and, through the `print` profile, `house.obj` and `house.ply`. `house.obj` names one MTL in a `mtllib` line and the MTL names at least one base color map in `map_Kd` lines, each written beside it. #439's `convert` runs `mesh-import@5.3.0` on the private runner with the MTL and maps as side files, `up` and `units` as the receipt assumes them for the output: done, and the converted .glb's position, normal, uv0 and color hashes equal `house.glb`'s. (2) `house.ply`'s header is `ply` then `format binary_little_endian 1.0`, and its vertex element has `red`, `green` and `blue`; converted the same way, without side files, its four hashes equal `house.glb`'s. |

`twins.json` lists none: AC18 names no planted program. Each test fails a wrong program by its own assertions. While
drafting, files written by a scratch writer from the base's `house.glb` were posted straight to the private runner's
`mesh-import@5.3.0` (not through the hub) and hashed with `hashes.ts`: a writer that put each base color in `Kd` beside
a white `map_Kd` and wrote no `vt` for items without uv0 came back with white walls and failed the color hash, while a
writer with `Kd 1 1 1`, a 1 × 1 PNG of each base color and `vt` (0, 0) where the source has no uv0 passed all four
hashes, for the OBJ and the PLY, in metres +Y up and in millimetres +Z up.

## The hashes

`hashes.ts` reads both .glb files the same way: every triangle (mode 4) of every mesh node in the default scene, in
world space, each corner as

- position: world x, y, z in metres, each rounded to 1e-4 m;
- normal: the normal turned by the node's world matrix (its inverse transpose) and normalized, each component rounded
  to 0.01; a primitive without `NORMAL` reads `none`;
- uv0: `TEXCOORD_0` rounded to 1e-5, or (0, 0) where the primitive has none;
- color: the glTF base color, `baseColorFactor` (1 when absent) × the base color map sampled nearest at its texture
  coordinate set (repeat; sRGB-decoded) × `COLOR_0` (1 when absent), as 8-bit sRGB RGB and 8-bit alpha.

The position hash is over the triangles' rounded positions; each other hash is over triangles whose corners pair the
rounded position with that attribute, so an attribute must come back at the same corner. A triangle is written from
the corner whose text sorts first, keeping its winding, and the hash is the SHA-256 of the triangles' texts in byte
order, one a line. The hashes don't depend on vertex order, node or mesh split, names or materials' order.

The steps were set from the house's own values: at 1e-4 m its positions lie at least 1.5e-5 m from a rounding edge,
its normals at 0.01 at least 1.0e-3, its uv0 values at 1e-5 on the grid. A conversion through the private runner moved
positions by under 1e-6 m and normals by about 1e-4, so neither crosses an edge.

## Surfaces invented here

1. **The export call**: one `export` of the house (`video: {codec: gltf}`, `out` the source `house.glb`) with
   `gltf: {keep: {ids: extras}, outputs: {obj: {profile: print, file: <dir>/house.obj, format: obj}, ply: {profile:
   print, file: <dir>/house.ply, format: ply}}}`. The issue lists OBJ with its MTL and PLY with vertex colors in the
   `print` profile's scope line, "for tools that read nothing else"; this suite reads "refused when not watertight" as
   applying to its 3MF and STL, not to them.
2. **The MTL and maps** are found as OBJ and MTL name them: the one `mtllib` line, the `map_Kd` lines, each relative to
   the OBJ's folder.
3. **The frame a convert reads**: `receipt.outputs.<name>.up.assumed` (`+y` or `+z`) and
   `receipt.outputs.<name>.unit.assumed` (`m`, `cm`, `mm` or `in`), from the Amended scope's "the profile's assumed
   values"; they become the convert's `up` (`y`, `z`) and `units`.
4. **The source** is `house.glb`, written by the same export call at `out`.
5. **The four hashes** as above.

## Run them

Needs the private runner in `$DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner` (outside the repo, never copied
in), with `mesh-import@5.3.0` held, and:

```sh
npm ci
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook -p deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/print-ac18-redraft --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/print-ac18-redraft/tsconfig.json
```

The file builds `deep-show` through `../../1938/helpers.ts` into the checkout's target folder, or `$CARGO_TARGET_DIR`,
exports into a folder under the system temp folder, and opens one world through `../../1986/helpers.ts` for both tests:
a hub in a temp home under `/tmp/dh1986-*` with the export's files seeded as your files, `deep install` of asset-tools
and of the plug-in the private runner's `plugin.mjs` writes, and the runner on 127.0.0.1. Every folder is removed after
the file and every process it starts is stopped by its PID. Without the private runner, or with a runner that doesn't
hold `mesh-import@5.3.0`, a test is BLOCKED, never PASS. No network call and no model call.

At the base the run got no test grant in its 60-minute wait, so neither test has a base result (`BASE-FAILURE.txt`).
Read outside the test runner, the base takes this export call, ignores `profile` and `format` and writes the .glb's
bytes as `house.obj` and `house.ply`, so each test is expected to fail at its first file check, before any convert.

## Not tested here

Every other criterion of #436, the receipt's stated up axis and unit (the Amended criterion), and 3MF and STL.
