# #470's oracle lane: Open CASCADE's and usd-brep's own rules held to our tessellate job's output

Written blind from issue #470 (`gh issue view 470 --repo windoliver/deepbuild`), its design (`node
scripts/design-section.mjs --issue 470 --all`; in `docs/canvas-primitives.md` the tessellate Fields and Semantics and
"As built (#469)"), the oracle map `oracle-tests/issues/470.md` and `cases/470.json` of
`deepbuild-oracle-tests-4bfb6fe.zip`, `AGENTS.md`, and base commit `e3f262d5db`. No implementation of #470 was seen:
no other worktree, branch, stash or pull request. Layout and hub surfaces are copied and adapted from
`tests/acceptance/469/` and `tests/acceptance/3985/oracle/`, never imported.

The map gives upstream tests for criteria 1, 2, 3, 7, 8 and 9. A linked test counts only when it runs against our
output, so every test here feeds our job's outputs (the `mesh` .glb and the `report`, read from the evidence store by
the hashes `deep_job` returns) to a judgement that ports the upstream rule. `vendor/` holds the upstream files
unchanged (`vendor/NOTICE.md`: OCCT `b8f597c677`, LGPL-2.1 with exception; usd-brep `c9c5979f04`, Apache-2.0; no GPL
file). The tests read the `.brep` and `.step` files; the `.cxx`, `.py` and Tcl files are the rules, kept, not run.

Test names start `AC<n> #470.<id>`, the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed (`scripts/proof-change.mjs`, `criterionId`).

## Nothing was run

This job ran no build and no test (the machine's rule for it). Every file here is unrun: `twins.test.ts` is pure and
runs anywhere; `tools.test.ts` needs real tools; `mac.test.ts` needs the reference Mac.

## Run

```sh
npm ci --ignore-scripts
npm run build --workspaces --if-present
DEEP_470_TOOLS=<occt tool package>:<usd-brep tool package> NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/470/oracle --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/470/oracle/tsconfig.json
```

The hub needs the debug `deep-hook` (`target/debug/deep-hook`). It runs in a temp HOME under `/tmp/dh470o-*` without
the caller's `DEEP_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process is stopped by its PID; nothing leaves
127.0.0.1. Replies and reports go to `$TMPDIR/deep-470-oracle-proof/`.

**BLOCKED, not skipped.** This repo ships no tessellate tool (#469: you install them). Without `DEEP_470_TOOLS`, or when
the hub answers `BLOCKED` for a tool, every test of `tools.test.ts` and `mac.test.ts` fails with a message that starts
`BLOCKED:` and carries one ask: install the tool packages that register `occt@8.0.1` (Open CASCADE through its OCP
wheels) and `usd-brep@1.0.0` with `deep.registerJobTool`, and name their folders in `DEEP_470_TOOLS`. `mac.test.ts`
off macOS fails `BLOCKED:` naming the reference Mac.

## Files

| File | Criteria | What |
|---|---|---|
| `tools.test.ts` | 2 (this machine's OS), 3, 7, 8, 9 | real jobs through each tool on a hub, judged below |
| `mac.test.ts` | 1, 2 (macOS) | the reference Mac's half; criterion 1 reads `BLOCKED` (question below) |
| `twins.test.ts` | 1, 2, 3, 7, 8, 9 | each judgement given a right output passes and its planted wrong output fails |
| `judge.ts` | | the ported rules: glb reader with node placements, mesh volume and area, the fixtures' exact surfaces and closed forms |
| `world.ts` | | the hub, `deep mcp`'s `deep_job`, the evidence store, the BLOCKED ask |
| `assembly.ts` | | the STEP AP214 assembly: a bracket and four bolts, one turned 90° |

## Criterion, upstream rule, surface, expected value, wrong program

| AC | Upstream rule | Our surface | Expected value | Wrong program (twin) |
|---|---|---|---|---|
| 1 | `BRepMesh_IncrementalMesh_Test` (mesh within deflection), `tests/mesh/end` (no face without triangles), usd-brep `test_matches_brep_mass_properties_for_curved_solid` (mesh volume near exact) | the servo's mesh and report through `occt@8.0.1` on macOS | each body one named part; `error.measured` ≤ `error.target`; \|mesh volume − exact.volume\| ≤ exact.accuracy × exact.volume + error.measured × exact.area | report with exact.volume 1% high fails the bound |
| 2 | `BRepMesh_IncrementalMesh_Test` `TrimmedCylinder_RespectsUVRangeAndDeflection`: every node on the exact surface, every triangle within the deflection; torus and closed-cylinder seam cases | usd-brep's box, plate_with_hole, cylinder, sphere, torus and their u/v seam files through each tool, `{from: brep, error: 0.001}` | every mesh vertex within 1e-7 mm plus float32 rounding of the exact surface; every centroid and edge midpoint within 0.001 × bounds diagonal; report `error.measured` within that target and not below what the mesh shows; solids within the volume bound | box with one vertex 10 µm off; an 8 × 4 sphere whose centroids pass the target |
| 3 | `tests/mesh/end` ("face N has no triangulation" is an error); usd-brep `test_partial_tessellation_requires_diagnostics` (no partial mesh) | usd-brep's box with its top plane moved to z = 100 mm, 96 mm off its edges | `status: failed`, the reason names a body and a face (`#f<n>`, `f<n>` or `face <n>`), no `outputs`, no new glTF in the evidence store | a done reply with a mesh; a failure naming no face; a failure that wrote a mesh |
| 7 | usd-brep's closed-form area and volume tests (areas within 1e-3 at accuracy 1e-4; a closed form within 1e-5 at 1e-8) | plate_with_hole's report through each tool | exact.accuracy ≤ 1e-6; exact.area within accuracy × (24 − π) mm² = 2.0858e-5 m²; exact.volume 0 within accuracy × area^1.5 | area 1e-3 high, as at usd-brep's default accuracy |
| 8 | the two corpora (usd-brep `TestFiles/occt_breps`, OCCT `data/occ`, `data/step`); the agreement is ours | six usd-brep files, five OCCT `.brep` samples and `screw.step`, each through both tools | same part IDs; exact.area (and exact.volume of solids) within the larger accuracy × the larger value; mesh volumes within the sum of the two jobs' volume bounds | the second tool's exact.area 1.4% high |
| 9 | `BRepGraph_Assembly_Test` `DAGSharing_MultipleOccurrencesSamePart`, `GlobalPlacement_DeepNesting`, `GlobalPlacement_DAGSharing_DistinctPathsGiveDistinctPlacements` | `assembly.ts`'s STEP through each tool, `assembly: keep`, the default, and `flatten` | keep: five part nodes, one named bracket and four bolt, unique names; the four bolts share one mesh the bracket doesn't; each bolt's placement relative to the first is the file's within 1e-9 m; the placed corners match; flatten: one mesh node holding five primitives, five distinct report part IDs | four bolt meshes; the fourth bolt unturned; flatten written as five nodes |

## Readings where the inputs leave a choice

1. **The probe is the report.** The design's probe fields (`exact`, `error: {target, measured}`, `faces`, `manifold`)
   are read from each part of the `report` output, whose #469 shape already holds `exact`.
2. **Units and frame.** A `.brep` is millimetres and +Z up (#469 as built); the mesh is metres and +Y up, (x, y, z) →
   (x, z, −y). The fixtures' surfaces are stated in the file's frame and each mesh point is turned back.
3. **On the surface** is read at OCCT's `Precision::Confusion()` (1e-7 in file units) plus float32 rounding of a
   glb position (2 × 2⁻²³ × the bounds diagonal), since glb positions are float32.
4. **Seam sheets** (the u and v seam files) are held to their unbounded surface; their target uses the mesh's own bounds.
5. **A face the tool can't tessellate** is a face whose plane lies 96 mm off its edges; a tool that meshes it anyway
   fails criterion 3 here.
6. **"Within exact.accuracy"** is relative; for the plate's zero volume it is accuracy × area^1.5.
7. **"The job's volume bound" between two tools** is the sum of the two jobs' bounds.
8. **Placements within 1e-9 m** are compared as each bolt's node placement relative to the first bolt's (glTF node
   matrices are float64), since a shared mesh's own frame is the tool's choice; absolute corners are held to float32.
9. **Flatten's "one node with a named part per body"** is one mesh node with one primitive a body, the report naming
   five parts.
10. **Fetched on first use** (criterion 8) is met here by the vendored copies at the pinned commits; the tests don't
    fetch.

## Twins, and why not the line form

The wrong program for each criterion is a tool's wrong output, not lines of ours: the tools are installed packages
this repo doesn't hold, and the implementation wasn't seen, so no `find` line could be written against it. Each twin
is a planted output fed to the same judgement in `twins.test.ts`, and must fail it with the reason named in the table.

## BLOCKED

- **Criterion 1**: which MIT-licensed STEP servo (URL, SHA-256, license file) does the job fetch by hash on first use,
  and through what surface does a test get it? Neither the issue nor the design names it. `mac.test.ts`'s criterion 1
  test fails `BLOCKED:` with that question; its judgement (`servoFailures`) and twin are drafted.
- **Every real-tool test**: one ask, above: install `occt@8.0.1` and `usd-brep@1.0.0` and name them in `DEEP_470_TOOLS`.
