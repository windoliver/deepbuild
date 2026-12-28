# #936 acceptance tests, redraft a: asset.game@1 and the asset.game check

Blind tests for windoliver/deepbuild#936 (a recipe that carries one prompt to a game-ready prop or character, and a
check that judges the set on evaluated data), written from the issue, its design sections, the owner's contract in
the brief and the base commit `fe5c2e690b` only. No implementation existed.

## What was read

- The issue's body: its scope, six acceptance criteria and proof.
- The design sections `node scripts/design-section.mjs --issue 936` prints: Generation job, Asset job, Asset: meshes,
  Asset: skinned playback, Check input: asset kinds, and Blocks for plug-ins that do real work.
- The owner's contract for the plug-in `deepbuild/game`, the `deep_job` call, the recipe, the expansion, the set, the
  receipt's readings and chain, the finding codes, the budget classes, the judgments and the three named plants.
- At the base: the manifests of `packages/jobs/asset-tools`, `engine` and `unwrap`; the suites `1914` and `125/jobs`
  (how a world starts a hub, installs plug-ins with `deep install` and runs `deep_job` through `deep mcp`), `1923`
  (the MCP client) and `405` (deep-show's `run` scenarios, the verdict's row and the control sweep), reused read-only;
  `crates/deep-show/src/geometry_audit.rs` and `evidence.rs` (a `mesh.asset@1` item reads `params.sha256` from the
  scenario's evidence folder), `crates/deep-canvas-loop` (islands count welded geometry, hidden faces see out from
  neither side).

## Criteria

| AC | ID | Tests | Twins |
| --- | --- | --- | --- |
| AC1 | #936.0d6d4a53 | `ac1-crate.test.ts` | plant `game-skips-remesh` |
| AC2 | #936.032a9db4 | `ac2-capsule.test.ts` | plant `game-capsule-from-bounds` |
| AC3 | #936.16dcd3db | `ac3-facing.test.ts` | plant `game-rotates-vertices` |
| AC4 | #936.69c64043 | `ac4-surface.test.ts` | inputs: the 3-material crate (before and after `bake: "atlas"`), the 0.35-fill crate, the sealed-box crate |
| AC5 | #936.6083e883 | `ac5-proportion.test.ts` | input: the same 6.2-head mesh declared realistic and stylized |
| AC6 | #936.a3b54a3c | `ac6-pivot.test.ts` | inputs: the centre-origin door declared `hinge`, the 0.13 m bracket, the centre-origin door swept on the same hinge |

Every test's name starts `AC<n> #936.<id>`. `twins.json` maps each ID to its plants; the empty lists are criteria whose
twin is an input.

## The fixtures

All are built in code (`gltf.ts`, `fixtures.ts`), deterministic, with no generation provider: each enters as the
`mesh` input (and for a character `rigged`), by path, standing in for the generation and rig jobs. Surfaces bulge
gently (a pillow of `sin(πu)·sin(πv)` on a box face, a barrel along a tube) so every LOD loses some shape and the
errors can rise strictly.

- The crate: a 1 m pillow box, 0.02 m bulge, 48,000 triangles (60 × 70 × 60 cells); recipe height 1.04 m.
- The 3-material crate: the same box at 1,728 triangles, top and bottom, ±X and ±Z sides each their own primitive and
  material.
- The 0.35-fill crate: a 0.8 m pillow box (1,200 triangles), given as `lod0` with its six faces laid out on uv1 as
  squares filling 0.35 of the square, and as `mesh` without uv1.
- The sealed-box crate: the 0.8 m box with a closed 0.2 × 0.3 × 0.4 m box of 400 triangles inside it as primitive 1
  (face IDs `1:0` to `1:399`), 1,600 triangles in all, given as `lod0` (uv1 shelf-packed) and `mesh`.
- The character: 1.80 m, T-pose, 15 bones (Hips, Spine, Head, Left/Right Arm, ForeArm, Hand, UpLeg, Leg, Foot), six
  closed barrel tubes (torso, head, two legs, two arms) with gaps between them, 12,608 triangles, one bone per vertex.
  It stands with its hips near the origin (lowest vertex y = −0.90), so the root node has to lift it. The arms reach
  x = ±0.90. Its torso and legs fit a capsule of 0.213 m; every vertex fits 0.902 m, at the hands. Its head tube is
  0.24 m tall (7.5 heads). It is given as `mesh`, `rigged` (skinned, inverse bind matrices from the joints) and `lod0`
  (rigged with uv1 shelf-packed at 996 px/m on 2,048 px, fill 0.67).
- The −X character: the same, turned −90° about Y so its front faces −X; the recipe says `forward: "-x"`.
- The 6.2-head character: the same body with a 0.290 m head (1.80 / 6.2).
- The doors: a 0.9 × 2.0 × 0.04 m pillow slab (1,040 triangles, 4 mm bulge), its origin on the bounds' vertical edge
  at (min x, max z), or at its bounds' centre in XZ; both with their bottom at y ≈ 0. The centre door's offset from
  its nearest vertical edge is 0.455 m.
- The bracket: a flat 0.13 × 0.10 × 0.05 m box, origin at its bottom face's centre, class `kit_part`.

## The planted twins

- `game-skips-remesh` (AC1): the plan never remeshes, so LOD 0 keeps the crate's 48,000 triangles.
- `game-capsule-from-bounds` (AC2): the tool fits the capsule to every vertex's horizontal extent (about 0.90 m).
- `game-rotates-vertices` (AC3): the tool turns LOD vertices in place of a root node.

No plant beyond the brief's three is needed: AC4, AC5 and AC6 each pair a passing and a failing input.

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  CARGO_TARGET_DIR=<a target folder of this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/936-redraft-a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`lane.json` runs the folder alone: each test starts a real hub, installs four plug-ins and runs their tools in the
platform sandbox, and AC6's sweep builds `deep-show` (`--features full`, 405's `buildInto`) once the two door sets
pass. Every file is slow; none is timed.

On the base every test fails before a hub starts: `packages/jobs/game` holds no `deepbuild.json`
(`BASE-FAILURE.txt`).

## Surfaces invented beyond the brief

- Inputs are given by absolute path (`{name, path}`), which the hub hashes and stores as by hash.
- The findings in `reason` are separated by a newline or `; `, each starting with its code; a test reads the text from
  its code to the next finding's code.
- Numbers in a finding may carry thousands separators (`48,000`); a share may be a fraction or a percent.
- LOD 0 is named `LOD 0`, `LOD0` or `lod0` in the budget.triangles finding.
- The capsule.fit finding names the hand bones by their node names (`LeftHand`, `RightHand`), as bones are named in
  the skin.
- The facing finding names the lod0 input by its file's sha256 or by the sha256 of its POSITION bytes, and names the
  delivered LOD 0's differing hash; it says `asset`.
- The uv_fill_min finding names the stand-in as `lod0` when `lod0` was given by hash.
- The set's `budget.triangles` is the class's list, and `set.capsule.bones` lists bones by name.
- `set.capsule.radius` and `capsule_radius_m` are the radius the tool wrote.
- The receipt's chain marks a job inside an input's chain by that input's name as the first path segment (`lod0`,
  `lod0/mesh`), and the LODs' simplify under `lods`.
- The LOD 0 mesh node of the asset is the first mesh node in node 0's subtree; AC6 draws it as `mesh.asset@1
  {sha256, node: <its index>}` at `(0, 0.01, 0)`, its `at.rot[1]` driven from a document slider `swing` over
  [−90°, 90°], in a frame of two jambs (inner faces at x = −0.06 m and 0.93 m) and a header on a floor, judged by
  `{kind: geometry.audit, scope: scene, sweeps: {swing: 5}, support: {floating: [floor, door]}}`.
