# #125 acceptance tests, part C: the checks, as functions

Blind acceptance tests for windoliver/deepbuild#125 ("Generated meshes: a hosted provider's API and open models as
runner jobs, kept by hash with license and provenance"), part C of three (P: provider jobs on a real hub, C: the
checks as functions, V: probe parity and pictures). Written at base `1c55869618` from the issue, the design and the
base commit alone; no implementation was seen.

## What was read

- The issue's body (18 checkboxes, as edited on Dec 10) and its one comment (`gh issue view 125`), and
  `node scripts/design-section.mjs --issue 125`: Generation job, Asset: meshes, Asset: licences through jobs, Check
  input: loop kinds, Check input: asset kinds: painted light, Blocks for extensions that do real work.
- `AGENTS.md` (Proof), `docs/technical-design.md`'s Wrong programs paragraph.
- For surfaces only: `tests/acceptance/435/materials/` (folder shape, problems-list tests and their planted twins),
  `tests/acceptance/1984-redraft-a/fixtures.ts` (a GLB writer), `packages/jobs/asset-tools/mesh/gltf.mjs` and
  `png.mjs` (the glTF and PNG shapes the base reads).
- The owner's surface brief for this job, and the coordinator's correction that asset.lighting's module is
  `packages/jobs/meshgen/check/lighting.mjs`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped),
recomputed from the issue as it reads now; they match the brief's.

| AC | ID | Test (file: title) | Planted twin |
|---|---|---|---|
| AC6 | `#125.bfd0536f` | `lighting.test.ts`: `AC6 #125.bfd0536f a one-hue sphere lit 0.2 + 0.3 x (1 + n.up) fails with explained over 0.9 and a direction within 5 degrees of up, naming the map, while the flat, noise and red cap over white gills spheres pass` | `AC6 #125.bfd0536f planted lighting-ungrouped fits the red cap over white gills as one group and the criterion catches it` |
| AC11 | `#125.d9e9a608` | `fringe.test.ts`: `AC11 #125.d9e9a608 a walk keyed with a hard threshold on magenta fails, naming each frame and its share of fringe pixels, and the same frames keyed with spill removed pass` | `AC11 #125.d9e9a608 planted fringe-ignored passes the hard-keyed walk and the criterion catches it` |
| AC12 | `#125.458d3f50` | `reference.test.ts`: `AC12 #125.458d3f50 an 8-frame walk fails naming frame 5 and its olive cloak, another fails naming frame 3 at 1.5 times the reference area, and the walk inside the bounds passes` | `AC12 #125.458d3f50 planted reference-area-only lets the olive cloak through and the criterion catches it`; `AC12 #125.458d3f50 planted reference-colour-only lets the grown frame through and the criterion catches it` |
| AC13 | `#125.0e395d7f` | `coverage.test.ts`: `AC13 #125.0e395d7f a result whose underside no view saw fails at the fill colour and unwritten, naming the underside's faces and share, and the same mesh with that area filled passes` | `AC13 #125.0e395d7f planted coverage-alpha-only passes the underside left at the fill colour and the criterion catches it` |
| AC14 | `#125.ba28ddad` | `seams.test.ts`: `AC14 #125.ba28ddad a strip whose views wrote their own colours into their own charts unpadded fails at each seam between them, naming the edge and the map, and the same strip padded and blended passes` | `AC14 #125.ba28ddad planted seams-unbaselined fails the blended strip whose every edge changes as much as its seams, and the criterion catches it` |
| AC16 | `#125.e6b13777` | `weights.test.ts`: `AC16 #125.e6b13777 a rig weighting the left hand's vertices 0.3 to the right shin fails, naming each vertex, the bone and the distance, and the same rig without that weight passes` | `AC16 #125.e6b13777 planted weights-unchecked passes the rig with the far weight and the criterion catches it` |

`twins.json` maps each criterion ID to its `DEEP_125_PLANT` switches. The criteria's own planted fixtures (the
hard-keyed walk, the olive and grown frames, the unseen underside, the unpadded views, the rig with the far weight)
are built in the test's own process. Parts P and V hold the other twelve criteria; AC15's `texture.edit` is part P's.

## What each test holds

Each file builds its fixtures, calls the check, and lists every way the result breaks the criterion; the main test
needs that list empty, and a twin's test needs it to name what the plant let through. A `{blocked}` answer, or an
answer that isn't `{found: string[], readings}`, is a problem, never a pass.

- **AC6** (`spheres.ts`): a 0.5 m UV sphere (64 x 32 segments, NORMAL given) with a 256 x 256 base colour map in
  equirectangular UVs, sampler clamp. Lit: linear luminance 0.5 + 0.3 n.y in one warm off-white hue (OKLab a, b stay
  under 0.02, one 0.03 cell); it must fail with `explained` > 0.9, `direction` within 5 degrees of +Y, `map` equal to
  the texture's name `lit_sphere_base`, and that name in a `found` line. Flat (luminance 0.5), painted noise (16 x 8
  bilinear value noise, luminance 0.5 +- 0.25, unrelated to shape) and a flat red cap (sRGB 200, 40, 40) over flat
  white gills (235, 230, 220), split at the equator on a 64 x 64 mip boundary, must each pass. Under
  `lighting-ungrouped` the cap fits as one group (R2 near 0.75) and fails.
- **AC11** (`drawings.ts`): four 96 x 128 frames of a teal walker drawn anti-aliased (4 x 4 supersampled, then a 3 x 3
  soft edge) on #ff00ff and keyed with a hard threshold (coverage under 0.5 to alpha 0). Every frame must fail with a
  line naming `frame <i>` and a share of fringe pixels between 25% and 80% (about 53% of edge pixels lean to magenta);
  a walk whose frame 2 alone keeps its spill names frame 2 and no other; the same frames with spill removed (edge
  colour the teal it covers, same alpha) pass. Params `{key: "#ff00ff"}`.
- **AC12** (`drawings.ts`): hard-edged 96 x 128 frames of a walker with a teal cloak (32, 128, 128), skin head and
  dark boots; the reference image is the standing pose. Walk A: frame 5's cloak is olive (128, 128, 0); the check must
  fail with a line naming `frame 5` and a `#rrggbb` within 1 per channel of #808000, and name no other frame. Walk B:
  frame 3 is scaled until its opaque count is 1.5 times the reference's; a line names `frame 3` and a number within
  0.05 of 1.5, and no other frame. The clean walk (areas 0.88 to 1.01 of the reference, colours exact) passes.
- **AC13** (`coverage.test.ts`): a 0.5 m UV sphere (32 x 16) with a 256 x 256 map in equirectangular UVs, nearest
  texels clamped. The views painted every texel above v = 0.75; below it (the underside, latitudes under -45 degrees,
  14.6% of the area) is #808080 at alpha 255, or alpha 0. Each must fail, naming a share within 3 points of the
  underside's area share, 1 to 16 faces as `globe/0/<triangle>` (or `0/0/<triangle>`), every one an underside
  triangle. The same mesh painted everywhere passes. Params `{fill: "#808080"}`.
- **AC14** (`strip.ts`): a flat strip of 24 equilateral triangles (0.2 m sides) cut into four UV charts of six, laid
  apart in a 256 x 128 atlas at 80 texels a metre, so its three seams are the edges (0.6, 0, 0)-(0.7, 0.1732, 0),
  (1.2, 0, 0)-(1.3, 0.1732, 0) and (1.8, 0, 0)-(1.9, 0.1732, 0). Views: each chart one flat view colour (OKLab L 0.72,
  chroma 0.09, hues 0, 180, 90, 270 degrees), texels outside the charts left grey; each seam must be named by a line
  holding both its welded endpoints (three consecutive numbers each, within 0.006 m) and the map `views_base`.
  Blended: every texel of a chart and 6 texels of padding painted from its 3D x as a hue sweep (OKLab L 0.72, chroma
  0.07, 36 radians a metre); every edge, seam or not, changes about dEOK 0.06, so the check passes it, and a check with
  no baseline fails it.
- **AC16** (`rig.ts`): a 17-joint humanoid facing +Z (its left at +X) built of boxes, each box's 8 vertices weighted
  1.0 to its own joint; the skinned mesh node carries a translation of (2, 0, 0) that glTF says skinning ignores.
  Planted: the left hand's 8 vertices weighted 0.7 to `left_hand` and 0.3 to `right_shin`; the check must fail with a
  line for each of them naming `body/0/<vertex>` (or `0/0/<vertex>`), `right_shin` and the vertex's distance to the
  right shin's rest segment (1.186 to 1.299 m) within 0.0006, and no other vertex. Without that weight it passes.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/125/checks \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/125/checks/tsconfig.json
```

Node built-ins and vitest only: no hub, no network, no GPU, no build. The check modules are imported by file URL at
call time, so the folder typechecks before they exist.

## Surfaces this job invented (mine, beyond the brief)

- The `<mesh>` part of `<mesh>/<primitive>/<triangle>` and `<mesh>/<primitive>/<vertex>` is read as the mesh's name
  or its index.
- A seam's two welded vertex positions are read as three consecutive numbers per position, in any format, within
  0.006 m.
- A share is read as the first number followed by `%` in a `found` line; a ratio, a distance and a colour as any
  number or `#rrggbb` in the frame's or vertex's line, within the tolerances above.
- A map is named by its texture's `name` (the images carry the same name).
- Each check is called with `{}` for its defaults, except `fringe` with `{key: "#ff00ff"}` and `coverage` with
  `{fill: "#808080"}`.
- Up is +Y, and a character facing +Z has its left at +X.
- The fixtures, their sizes, colours and the walk, sphere, strip and rig shapes are this job's; the AC14 blended
  strip's hue sweep is how this job makes every edge change as much as its seams.
- `lane.json` keeps the folder alone because each twin sets `DEEP_125_PLANT` in the test process.
