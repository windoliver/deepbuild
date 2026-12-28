# Blind redraft of #420's `watertight.test.ts` for #5544

#5544 asks that test output, fixture IDs and local names describe the behavior they check, for #420's "box normals,
cylinder geometry and prism counts". This folder redrafts `tests/acceptance/420/watertight.test.ts`, all of its tests,
with the same inputs, fixture, expected numbers, tolerances, planted cases and surface (`deep-show run` with the
`geometry` call), and with no product name in a title, a name or a failure message.

## Criterion

- AC5 `#420.adbf19b6`: Every builder's declared vertex count equals what it builds, every closed builder is watertight
  (no open edges, Euler characteristic V − E + F = 2 − 2g per closed part on welded positions, with g the genus the
  builder computes from its params: 0 for a box or a sphere, 1 for a torus, a tube on a closed path or an extrude with
  one hole), and areas and volumes match closed forms to 1e-6 relative, on parity fixtures with planted-fault twins,
  among them a torus declared with genus 0 (parity/geometry/watertight-builders.scene)

The ID is the first 8 hex digits of the SHA-256 of that text, trimmed and with white space collapsed, as
`scripts/proof-change.mjs` computes it; each title carries it literally beside the first draft's `AC5` label.

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`, the Dogfooding section of
`docs/technical-design.md` and the Wrong programs bullet above it, the bodies of #5544 and #420, the first draft
`tests/acceptance/420/watertight.test.ts`, that suite's `README.md`, `helpers.ts`, `tsconfig.json`, `BASE-FAILURE.txt`
and `fixtures/parity/geometry/watertight-builders.scene`, `scripts/lanes-lists.mjs`, `scripts/proof-change.mjs`,
the heads of the lint scripts, and the shipped builders at the base (`crates/deep-canvas-scene3d/src/builders.rs`,
`crates/deep-canvas-scene3d/src/builders/ball.rs`, the plant list in `crates/deep-canvas-scene3d/src/lib.rs`). Nothing
else: no comment on #5544, no other redraft for #5544, no branch or pull request for it.

## Tests, first draft to redraft

All seven tests use the fixture `parity/geometry/watertight-builders.scene` unchanged (fifteen cases, four planted
twins), presented as one document titled `Watertight builders` through `deep_show`, then read with `geometry` at
`t: 0s`, `stage: final`, and again with `estimate_only: true`. Helpers are the parent suite's, imported read-only.

| First-draft title (after `AC5 #420.adbf19b6`) | Redraft title (after `AC5 #420.adbf19b6`) | Inputs and expected values |
|---|---|---|
| the parity fixture parity/geometry/watertight-builders.scene holds the issue's cases, its twins (the torus declared genus 0 among them) and closed forms that match their formulas | unchanged | the seven builder kinds; genera box [0], ball_uv [0], torus [1], hoop [1] on the closed curve `loop`, ring_block [1] with one hole; ball_uv declares 561, ball_geodesic 540; a `torus_genus_0` twin on `torus`; every area and volume equal to its formula to 1e-12 |
| every case declares the vertices it builds, before building and after, and every closed part is watertight with V − E + F = 2 − 2g and its closed-form area and volume to 1e-6 | unchanged | `estimate_only` makes 0 builds and no mesh; its count equals the build's; no open, non-manifold or same-way edge on positions welded at 1e-6 m; V − E + F = 2 − 2g; genera as the fixture gives; area and volume to 1e-6 relative |
| ported from Godot's test_primitives.cpp and Unreal's prism counts: a slab box has exactly six face normals, a lathe cylinder's side points sit at its radius and its caps at its ends, and an n-sided prism has between 4n − 4 and 4n triangles | a slab box has exactly six distinct face normals, a 16-sided lathe cylinder and tube of radius 0.5 and length 2 have every point on the side at the radius or on a cap at an end, and each has between 4n − 4 = 60 and 4n = 64 triangles | case `box` (slab 1 × 2 × 3): 6 distinct triangle normals; cases `cylinder` (lathe) and `pipe` (tube): every welded point at r = 0.5 ± 1e-6 or on a cap at ±1 ± 1e-6 along the axis, length 2 ± 1e-6, 60 ≤ T ≤ 64 |
| planted twin torus_genus_0 fails case torus, naming torus and V − E + F | unchanged | `planted: torus_genus_0`; a failure of `torus` names `torus` and `V − E + F` |
| planted twin vertex_count_off_by_one fails case box, naming box and declares | unchanged | `planted: vertex_count_off_by_one`; a failure of `box` names `box` and `declares` |
| planted twin cap_left_open fails case cylinder, naming cylinder and open edges | unchanged | `planted: cap_left_open`; a failure of `cylinder` names `cylinder` and `open edges` |
| planted twin ball_scaled fails case ball_octa, naming ball_octa and area and volume | unchanged | `planted: ball_scaled`; a failure of `ball_octa` names `ball_octa`, `area` and `volume` |

Local names renamed: `parityDoc` to `parityDocument`, `built` to `buildEveryCaseAndEstimate`, `formOf` to
`closedFormOf`, `cylinderProblems` to `pointsOffSideAndCaps`, and the box's normal count moved into
`distinctFaceNormals`. The failure messages are the first draft's; none named a product. Fixture IDs (`box`,
`cylinder`, `pipe`, `torus`, `ball_octa` …) already describe their shapes and are unchanged, so the document, the
lookups and the messages agree.

## Attribution

The third test ports checks from upstream tests the first draft cites, through #420's oracle page
`doneright/oracles/issues/420.md` in `DeepBuildAI/deepbuild`, branch `doneright` (upstream tests, pinned by commit
there, for 3 of 9 criteria). The first draft names no commit, test function or license beyond these, vendors nothing
(no vendor path, no NOTICE) and copies no upstream code; only the checks' ideas are ported, re-expressed on our
builders:

- Godot's `tests/scene/test_primitives.cpp`: a box has exactly six distinct face normals; a cylinder's side points
  lie at its radius and its cap points at its two ends.
- Unreal's MeshDescriptionTests prism counts: 4n − 2 triangles for n sides there, per the oracle page, a number that
  depends on how its caps are triangulated; so the first draft, and this redraft, hold our n-sided lathe and tube
  prisms to 2n side triangles plus two caps of n − 2 to n triangles each: 4n − 4 ≤ T ≤ 4n.
- Blender's modifier stack, split-faces and primitive goldens are not ported (no runner for them).

## Required literals

- `parity/geometry/watertight-builders.scene`: the fixture path the issue names (through the parent's `PARITY_SCENE`).
- The planted names `torus_genus_0`, `vertex_count_off_by_one`, `cap_left_open`, `ball_scaled`: inputs `deep-show
  run` reads, from the fixture.
- The kinds `slab@1`, `lathe@1`, `extrude@1`, `tube@1`, `ball@1`, `coil@1`, `plate@1`, and the case IDs and texts the
  fixture's twins must name (`V − E + F`, `declares`, `open edges`, `area`, `volume`).

None of these is a product name.

## Wrong programs

`twins.json` maps `#420.adbf19b6` to seven twins, each an edit to shipped source in `crates/deep-canvas-scene3d`:

| Twin | The change | Redraft tests it fails, and why | The first-draft test it fails too |
|---|---|---|---|
| `box-top-warped` | the slab lifts its top level by 0.1 · x · z | the box test: the top face is no longer planar, so its two triangles face two directions and the box has 7 normals; the every-case test: box and plank areas and volumes leave their closed forms | the ported test and the every-case test |
| `lathe-ring-wide` | a lathe ring point sits at 1.01 × its radius | the box, cylinder and tube test: cylinder points at r = 0.505 are off the side and caps; the every-case test: cylinder, cone and torus areas and volumes | the ported test and the every-case test |
| `lathe-top-cap-dropped` | the lathe leaves its top flat cap out unless planted | the box, cylinder and tube test: the cylinder has under 60 triangles; the every-case test: open edges on cylinder and cone | the ported test and the every-case test |
| `torus-plant-inert` | the lathe's genus ignores `torus_genus_0` | planted twin `torus_genus_0`: the torus stays genus 1, so nothing fails for it | the same twin test |
| `slab-count-plant-inert` | the slab's count ignores `vertex_count_off_by_one` | planted twin `vertex_count_off_by_one`: the box declares what it builds | the same twin test |
| `cap-plant-inert` | the lathe keeps its top cap under `cap_left_open` | planted twin `cap_left_open`: the cylinder stays closed | the same twin test |
| `ball-plant-inert` | the geodesic ball ignores `ball_scaled` | planted twin `ball_scaled`: ball_octa keeps its closed form | the same twin test |

The fixture test reads only the fixture and the parent's closed forms, as the first draft's does (it passes at the
first draft's base too, per `BASE-FAILURE.txt`); no edit to shipped source reaches it, so it has no twin here.

## Run them

They build `deep-show` with cargo (the parent's `useBins`), so the folder runs alone (`lane.json`).

```sh
npm ci --no-audit --no-fund --ignore-scripts
node node_modules/typescript/bin/tsc -p tests/acceptance/420-redraft-5544/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/420-redraft-5544 --no-file-parallelism
```

## Not run here

Only `tsc`, the twins lint, the comment and wait ratchets, the glossary lint and a check that each twin's `find`
lines match once were run. The tests themselves, the cargo build and every twin are not run; the parent session runs
them under the machine's queue.
