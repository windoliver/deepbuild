# Acceptance tests for #470: CAD in, strict, measured output, exact measures in the probe, assemblies kept

Written blind from issue #470 (Scope, eleven acceptance criteria, Proof), the design sections it links
(`node scripts/design-section.mjs --issue 470 --all`: Asset job; Geometry audit: scenes), the tessellate Fields and
Semantics and "As built (#469)" in `docs/canvas-primitives.md`, `AGENTS.md` and base commit `e3f262d5db`, by a job
that saw no implementation, branch, pull request or other worktree. `tests/acceptance/469/` was read for its
surfaces (hub worlds, `deep_job`, the stub plug-in, the STEP writer) and copied and adapted, never imported;
`tests/acceptance/1832/README.md` for the line form of twins. The implementing agent doesn't edit these files.

Each test name starts `AC<n> #470.<id>`, the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

**Nothing here was run.** This job ran no build, no `npm ci`, no vitest and no tsc, by its brief; no run was queued.
Types and the tests themselves are unchecked until the lane runs.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac3-failed-face.test.ts` | `#470.fc00aa48` | case `f5` reported failed: fails naming case and `f5`, nothing stored; planted `face-hidden@1.0.0` |
| `ac4-false-success.test.ts` | `#470.6a8da1cd` | horn's payload missing, cap of zero volume: each fails on volume naming the body; the clean control is done |
| `ac5-flipped-face.test.ts` | `#470.ce7acad1` | case's bottom `f1` inside out (closed, same volume): fails `geometry.shading` on `flipped_faces` naming case and `f1` |
| `ac6` | `#470.af420880` | BLOCKED, not drafted (see below) |
| `ac11-closed.test.ts` | `#470.a260643d` | hole wall dropped, 0.5 mm seam gap: each fails naming plate and an edge; the clean plate, alone and beside a sheet body, is done |
| `ac9-assembly.test.ts` | `#470.16f44991` | keep: five part nodes within 1e-9 m, bolts share one mesh; flatten: its own key, one node, five named parts; planted `bolt-moved@1.0.0` fails `tessellate.frame` |
| `ac2-fixtures.linux.test.ts` | `#470.d36f8a60` | usd-brep's five fixtures through each tool on Linux within error and the volume bound |
| `ac2-fixtures.mac.test.ts` | `#470.d36f8a60` | the same on the reference Mac |
| `ac7-plate.test.ts` | `#470.d1b8d15f` | the plate's exact.area and exact.volume within exact.accuracy of its dimensions, each tool; a 32-gon hole's area is off past 1e-6 |
| `ac8-agree.test.ts` | `#470.44476422` | the two tools agree on the pinned shapes; the judge flags a 1.4% area |
| `ac1-servo.mac.test.ts` | `#470.9198a8e2` | the pinned servo through occt@8.0.1 at error 0.001 on the reference Mac |
| `ac10-budgets.timed.test.ts` | `#470.04b756f0` | the timed file: under 10 s, under 2 GB, usd-brep under 15 s more |
| `helpers.ts`, `cad.ts`, `real.ts` | | hub worlds and stubs (from 469); the STEP writer, meshes and twists; pinned fixtures and real tools |
| `fixtures/stub/` | | the stub plug-in; its tool answers by the file's hash, and by `hash:flatten` when the params say `flatten` |
| `rss-peak.mjs` | | AC10's sampler: the peak RSS of the hub's process tree every 100 ms, as its own process, stopped by PID |
| `fixtures/pins.json` | | the outside fixtures by repo, commit, path and SHA-256, all unpinned yet |

## Criteria: surface, expected value, wrong program

1. Reference Mac, `deep_job run tessellate occt@8.0.1 {from: step, error: 0.001}` on the pinned MIT servo; each
   body: `error.measured ≤ error.target`, |mesh volume − exact.volume| ≤ exact.accuracy × exact.volume +
   error.measured × exact.area, one named part each. Wrong: a tool or job that trusts its report, or merges bodies.
2. The same measures on usd-brep's box, plate with a hole, cylinder, sphere and torus seams, each tool, Linux and
   the Mac, never bytes. Wrong: a tool past the bound on a seam.
3. A stub reports the case's face `f5` failed and leaves it out of the mesh: `{status: failed}` naming `case` and
   `f5`, none of its outputs in the evidence store. Wrong: a job that keeps the partial mesh.
4. Stubs exiting 0 with `status: success`, horn's node missing or the cap flattened: failed, naming the body and
   `volume`. Wrong: a job that passes on the exit code or success status.
5. A stub turns case's bottom face `f1` inside out, the mesh still closed with its volume: fails `geometry.shading`
   on `flipped_faces` naming `f1`. Wrong: a job that compares defects with its input's (none) and passes.
6. BLOCKED (below).
7. The plate's exact.volume and exact.area within exact.accuracy (≤ 1e-6) of width × depth × thickness less the
   hole, and its faces' areas, each tool. Wrong: a tool measuring at usd-brep's default 1e-3 (1.4% area errors).
8. Each pinned shape through both tools: exact.volume and exact.area within the larger accuracy, mesh volumes within
   the volume bound. Wrong: a tool that measures its mesh in place of the exact surfaces.
9. The bracket and four bolts (placements in mm: bracket at origin, bolts at (5,5,4), (55,5,4), (55,35,4),
   (5,35,4)): keep gives five part nodes at the placements within 1e-9 m and one mesh the bolts share; flatten gives
   one node with five named parts under its own key. Wrong: a job that ignores `assembly` in the key, and a tool
   placing a bolt 1 mm off that the frame check must catch.
10. On the reference Mac: the occt job under 10 s, its process tree under 2 GB, usd-brep under the occt time + 15 s.
    Wrong: a job that tessellates slower or per frame.
11. Hole wall dropped or a 0.5 mm seam gap: failed naming `plate` and an edge; the clean plate, and the plate beside
    an open sheet body, done. Wrong: a job that doesn't check closure, or counts a sheet's boundary.

## Blocked

- **AC6** (`#470.af420880`): the surfaces aren't stated. The design says a driver var may read
  `probe: <asset>#exact.volume` and that its text shows no more precision than its accuracy, and that the geometry
  audit's pair with a tessellated part is INCONCLUSIVE below its measured error, but not which surface shows the
  readout's text (a `deep-show` scenario's text item? a `deep-canvas-render` call?) nor how a document's
  `mesh.asset@1` item links to the tessellate job's probe so the audit reads the part's measured error. Question:
  which command and document shape show a readout of `exact.volume` and run `geometry.audit` on an item placing a
  tessellated part?
- **Pins for 1, 2, 7, 8, 10**: `fixtures/pins.json` holds no repo, commit, path or SHA-256 for the MIT servo, usd-brep's
  five fixtures or Open CASCADE's sample shapes, nor the plate's dimensions; each such test reads `BLOCKED:` naming
  the missing pin. Question: which files, at which commits, with which hashes?
- **Real tools**: this machine has no Open CASCADE/OCP and no usd-brep, and the repo ships no tessellate tool. The
  real-tool tests install the package a person names in `DEEP_470_PACKAGE_OCCT` or `DEEP_470_PACKAGE_USD_BREP`, and
  read `BLOCKED:` naming the tool without it.

## Run them

```sh
npm ci --ignore-scripts
npm run build --workspaces --if-present
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/470 --no-file-parallelism --testTimeout=3600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/470/tsconfig.json
```

The hubs need the debug `deep-hook` (built through `scripts/throttle.mjs build` and `scripts/lease` if missing), each
in a temp HOME under `/tmp/dh470-*` without the caller's `DEEP_*` and agent variables. Every process the suite starts
is stopped by its PID. Replies go to `$TMPDIR/deep-470-proof/`. The real-tool files fetch their pinned fixtures on
first use only, inside the test, into `~/.cache/deepbuild-acceptance/470/<sha256>`, never at import, never committed.

## Surface choices and readings

- The job, its kind and stubs are 469's: `deep install packages/jobs/asset-tools`, stub plug-ins joining
  `tessellate` through `deep.registerJobTool`, `deep_job {op: run}`, `{status: failed, check, reason}` with no
  outputs, the evidence store `~/.deepbuild/evidence/<2>/<62>`. The stub's stdout adds `status: success`.
- The models (`cad.ts`) are STEP AP214 files in mm, planar B-reps only: the servo's four boxes, a 60 × 40 × 5 mm
  plate with a 10 × 10 mm square hole (its four walls are "the hole's wall"), an open sheet `label`
  (`SHELL_BASED_SURFACE_MODEL`), and an assembly by `NEXT_ASSEMBLY_USAGE_OCCURRENCE` and `ITEM_DEFINED_TRANSFORMATION`.
  Exact measures are computed from the planar faces, so they are exact; `error.measured` is 0.
- A report part carries the probe's fields as the design names them: `exact {volume, area, centroid, inertia,
  accuracy, tool}`, `error {target, measured}`, `faces {total, failed}`, `manifold`, and `features` `f<n>` in the
  file's face order, 1-based, each a plane with its origin and normal; a failed face is marked `failed: true`. How a
  tool reports a failed face isn't designed; this is a reading.
- A face is named by its feature ID `f<n>`, an edge by the word "edge" or `e<n>`; the check for 3, 4 and 11 isn't
  pinned, since the design doesn't say which check fails first; 5 must be `geometry.shading`, 9's twin
  `tessellate.frame`.
- The seam gap is a crack between two planar faces (the +x side's top edge lowered 0.5 mm in its own plane), so the
  mesh stays on the exact surfaces and only closure can catch it; the design's "seam" is read as any edge two faces
  share.
- `flatten` is read as one glTF node whose one mesh holds a primitive per body, named in its `extras.part`.
- Twins are planted stub tools and judge twins in the files, not `twins/<name>/lines.json`: a line twin edits the
  implementation's files, which this job has not seen.
- AC10: the 2 GB reading sums RSS of the hub's process tree every 100 ms (a container on macOS runs outside it, a
  gap); "nothing runs per frame" and the merge-base comparison aren't drafted.
