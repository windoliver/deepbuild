# Acceptance tests for #936: `asset.game@1`, a recipe to a game-ready prop or character, and the `asset.game` check

Written blind: from the issue, its design sections (`node scripts/design-section.mjs --issue 936`), the owner's surface
contract in the brief and the base commit `fe5c2e690b`, with no implementation.

## What was read

- The issue body and its six criteria.
- `AGENTS.md` (Proof), the design sections the issue links (Generation job, Asset job, Asset: meshes, Asset: skinned
  playback, Check input: asset kinds, Blocks for plug-ins that do real work).
- The owner's contract: the plug-in `packages/jobs/game` (`deepbuild/game` 1.0.0) registering `asset.game` on
  `asset-game@1.0.0`, the check `asset.game` and the job `atlas` on `game-atlas@1.0.0`; the recipe, its expansion, the
  answer and receipt, the budget classes, the judgments and the three named plants.
- At the base: `tests/acceptance/1914` (a real hub, `deep install`, `deep mcp`'s `deep_job`, chained inputs), whose
  world code `helpers.ts` adapts; `tests/acceptance/405/helpers.ts` (`deep-show run`, claims, the geometry audit's
  row), imported read-only for AC6's sweep; `crates/deep-show/src/geometry_audit.rs` and `evidence.rs` (how the audit
  reads a `mesh.asset@1` item from the scenario's evidence folder); `tests/acceptance/1935` (geometry.shading's face
  IDs, `<primitive>:<triangle>`); `tests/acceptance/927` (`physics.agree`'s 20,480 rays).

## Criteria

| AC | ID | File | Passes when | Twin |
| --- | --- | --- | --- | --- |
| AC1 | `#936.0d6d4a53` | `ac1-crate.test.ts` | the 48,000-triangle crate given as `mesh` is `done`: the set's budget is 2,000/800/200 over 3 LODs at 1,024 px; `lod<i>_triangles` within it and equal to the triangles under node 0, `_LOD1` and `_LOD2` of the delivered GLB; `lod<i>_error` rising strictly; `agree_rays` 20,480; the chain names `remesh` and `unwrap` for `lod0` and `simplify` for `lods`, each with its key and hash | plant `game-skips-remesh`: fails `budget.triangles`, `lod0_triangles` 48,000, the finding naming LOD 0, 48,000 and 2,000 |
| AC2 | `#936.032a9db4` | `ac2-capsule.test.ts` | the 1.80 m T-pose character is `done`: `ground_m` within 1 cm of 0, `height_m` within 2% of 1.80, `capsule_radius_m` ≤ 0.30 and within 1 cm of the torso-and-legs fit computed here from the fixture (0.207 m), the set's capsule the same | plant `game-capsule-from-bounds`: fails `capsule.fit`, naming a radius about 0.9 m, `hand_l` or `hand_r`, and the fit |
| AC3 | `#936.16dcd3db` | `ac3-facing.test.ts` | the character facing −X with `forward: "-x"` is `done`: node 0's rotation turns −X to +Z, a mesh under node 0 holds the `lod0` input's POSITION bytes byte for byte, and all 17 joints hang under node 0 | plant `game-rotates-vertices`: fails `facing`, naming `asset`, the `lod0` input's hash and another hash |
| AC4 | `#936.69c64043` | `ac4-materials-uv-hidden.test.ts` | the 3-material crate fails `materials_max` naming 3 and an atlas; with `bake: "atlas"` it is `done` with `materials` 1 and `atlas` on `game-atlas@1.0.0` in LOD 0's chain; the 0.35-fill crate given as `lod0` fails `uv_fill_min` naming 0.35, `unwrap` and `lod0`; the crate with a sealed 400-triangle box, given as `lod0`, fails `hidden_max` naming an interior face (`<prim>:1360`–`<prim>:1759`) and the share 400/1,760 | inputs: the same crate baked, and the failing fixtures themselves |
| AC5 | `#936.6083e883` | `ac5-proportion.test.ts` | the 6.2-head character declared realistic fails `character.proportion` naming 6.2, 7.5 and 8; declared stylized it is `done` with `heads` 6.2 | input: `style` |
| AC6 | `#936.a3b54a3c` | `ac6-pivot-kit.test.ts` | the centre-origin door with `pivot: "hinge"` fails `pivot` naming `hinge` and 0.45 m; the hinge-origin door is `done`, and its set's asset drawn as `mesh.asset@1` at the origin in a frame, a slider driving its Y rotation over [−90°, 90°], passes `geometry.audit` with `sweeps: {swing: 5}` with nothing raised; the 0.13 m `kit_part` bracket fails `kit_part` naming 0.13 | input: the centre-origin door drawn the same way fails the audit with an issue naming `door` |

Each test's title starts with `AC<n> #936.<id>`. `twins.json` maps each criterion to its plants; AC4, AC5 and AC6's
twins are inputs, so they list none.

## Fixtures (`gltf.ts`, built in code)

Every shape is a superellipsoid over a cube grid: curved everywhere, so each simplification loses surface and the LOD
errors can rise. The crates also carry 2 mm of relief.

- `generatedCrate`: a 0.9 m crate, welded, 60 × 60 × 70 grid, exactly 48,000 triangles, no UV sets.
- `threeMaterialCrate`: the same crate at 1,360 triangles, three primitives (the ±X, ±Y and ±Z sides), three materials.
- `lowFillCrate`: 1,360 triangles, one material, uv0 and uv1 six square islands whose area is 0.35 of the square.
- `crateWithSealedBox`: that crate (triangles 0–1,359) and a closed 0.2 m box inside it (1,360–1,759), one primitive.
- `door('hinge' | 'centre')`: 0.9 × 2.0 × 0.04 m, 1,440 triangles, the origin at the bounds' (−X, −Z) vertical edge or
  at the centre of the bottom.
- `bracket`: 0.13 × 0.10 × 0.05 m, origin at the bottom face's centre.
- `character({heads, facing})`: 1.80 m T-pose, 16 parts, 12,288 triangles, 17 joints (`hips`, `spine`, `chest`, `neck`,
  `head`, `upperarm_*`, `lowerarm_*`, `hand_*`, `thigh_*`, `shin_*`, `foot_*`), one weight per vertex, inverse bind
  matrices at the joints, so the bind pose is the mesh. The head part spans 1.80 / `heads` m (7.75 by default, 6.2 for
  AC5). `facing: '-x'` turns every vertex and joint −90° about Y.

## How to run

```
npm ci   # or a cp -cR of a node_modules whose package-lock.json matches
scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/936 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`ac6-pivot-kit.test.ts` builds `deep-show --features full` with cargo before its tests (`CARGO_INCREMENTAL=0
CARGO_PROFILE_DEV_DEBUG=0`). Each test's reply is written under `$TMPDIR/deep-936-proof/`.

## Surfaces invented beyond the brief

1. The readings sit under `receipt.readings`, a flat object of numbers keyed by the brief's names.
2. A character's tests give the one fixture file as `mesh`, `rigged` and `lod0`, so no unwrap runs on it, and its recipe
   overrides the fields its criterion doesn't judge: `{uv_fill_min: 0, islands_max: 1000, hidden_max: 1, texel: [0,
   1000000]}`. A 16-part body laid out one island per side can't meet the character class's islands and texel at once.
3. The set's `budget` holds the resolved class fields under the class's own names (`lods`, `triangles`, `texture`);
   `set.lods[i].triangles` equals the reading; `set.capsule.radius` equals `capsule_radius_m`.
4. The asset's `_LOD<i>` nodes are among the scene's top-level nodes; LOD 0 is everything under node 0.
5. A finding is the line of `reason` that starts with its code when `reason` has several lines, else `reason` from its
   code on; numbers in it may carry thousands separators.
6. A finding for a part that a `lod0` stand-in made names `unwrap` (the job it stands in for) and `lod0`.
7. A hidden-face finding names faces by geometry.shading's IDs on the delivered LOD 0, `<primitive>:<triangle>`, in
   the `lod0` input's triangle order.
8. The pivot offset is the origin's XZ distance to the nearest of the bounds' vertical edges (0.4504 m for the
   centre-origin door), named as a number within 1 cm of 0.45.
9. AC6's sweep: `mesh.asset@1` `{sha256, node: 0}` at the origin with `at.rot` in degrees, the driver
   `items/door/at/rot/1 = s` from a document slider over [−90, 90]; the audit reads the GLB from the scenario's
   evidence folder by its hash, `<2 hex>/<62 hex>`, as `crates/deep-show/src/evidence.rs` lays it out. The frame:
   a floor 2 mm under the door, jambs 5 cm beside its swing and a header 5 cm above it; the floor and the door may
   float.

No new plant beyond the brief's three.
