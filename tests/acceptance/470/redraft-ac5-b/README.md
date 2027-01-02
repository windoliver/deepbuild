# Second blind redraft of #470's criterion 5

Criterion `#470.ce7acad1`: "A stub tool whose output turns one face inside out fails the job on flipped_faces, naming
the face, since a tessellate job's input has no mesh and so no defect".

Written blind at base commit `e3f262d5db` from issue #470, the design (`node scripts/design-section.mjs --issue 470
--all`; in `docs/canvas-primitives.md` the tessellate Fields and Semantics, "As built (#469)", "As built (#454,
#6171)" and "Check input: loop kinds: shading defects") and `AGENTS.md`. Surfaces were copied and adapted, never
imported, from `tests/acceptance/469/` (hub world, stub plug-in and tool, STEP writer, glTF writer); the face-ID
form was read from the base's `crates/deep-shading-job` and the definition of a flipped face from
`crates/deep-canvas-loop/src/count.rs`. No other draft, worktree, branch or pull request was seen.

## Surface, expected value, wrong program

- **Surface:** `deep_job {op: run, kind: tessellate, tool, params: {from: step}, inputs: [{name: file, path}]}`
  through `deep mcp` on a real hub with `packages/jobs/asset-tools` installed, the tool a stub plug-in joined through
  `deep.registerJobTool`, on a STEP file of one 10 mm cube `Cube`.
- **Expected:** the stub `inside-out@1.0.0` writes the cube as 12 triangles, each with its own three vertices and
  corner normals, triangle 7's normals negated against its winding, so geometry.shading's `flipped_faces` counts
  exactly that face and no other defect rises (the winding, the positions, the volume and the closed shell are
  untouched). Its reply is `{status: failed}` whose `reason` names `flipped_faces` and the face `0:7`, with no
  `outputs`. The planted twin, the same stub with every normal outward (`occt@8.0.1`), is `done`.
- **Wrong program:** the base, where "`tessellate` isn't held to geometry.shading", answers `done` for the inside-out
  cube; a hub that fails every tessellate output fails the twin; one that judges the mesh by one winding sum or
  compares against a defect count it invents for the B-rep input passes the inside-out cube.

## Readings where the design is silent

- "Turns one face inside out" is read as one triangle whose corner normals point against its own vector area, the
  design's own definition of a flipped face. Its winding is kept, since reversing it would also raise
  `inconsistent_edges` and make the failure's defect ambiguous.
- "Naming the face" is read as geometry.shading's face ID, `<primitive>:<face>`, as the base's counter names items
  and #454's as-built text says ("by geometry.shading's IDs"): the cube's one primitive, face 7, is `0:7`.
- The check's name isn't pinned; only the defect and the face are, in `reason` (or the reply's text when it has none).
- The stub's report carries the #469 fields plus the per-part probe fields #470's design lists (`exact.centroid`,
  `exact.inertia`, `exact.tool`, `error`, `faces`, `manifold`), exact for a cube, so no other check fails the twin.
- "Since a tessellate job's input has no mesh and so no defect" is read as the input's counts being zero; the test
  doesn't read the reason's count text.

## Run it

Nothing was built or run for this draft (no cargo, no `npm ci`, no vitest, no tsc); only
`node scripts/wait-ratchet.mjs`, a static lint, which passes. To run it:

```sh
npm ci --ignore-scripts
npm run build --workspaces --if-present
node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/470/redraft-ac5-b --no-file-parallelism --testTimeout=3600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/470/redraft-ac5-b/tsconfig.json
```

The hub needs the debug `deep-hook` (built through `scripts/throttle.mjs build` and `scripts/lease` when missing). It
runs in a temp HOME under `/tmp/dh470-*` without the caller's `DEEP_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every
process the suite starts is stopped by its PID; replies go to `$TMPDIR/deep-470-ac5-b-proof/`. A hub that won't start
or a plug-in that won't install reads `BLOCKED:`.
