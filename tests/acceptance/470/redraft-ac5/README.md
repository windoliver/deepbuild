# Blind redraft of #470's criterion 5

Criterion `#470.ce7acad1`: "A stub tool whose output turns one face inside out fails the job on flipped_faces, naming
the face, since a tessellate job's input has no mesh and so no defect".

Written blind at base `e3f262d5db` from issue #470, `AGENTS.md` and the design (`node scripts/design-section.mjs
--issue 470 --all`; in `docs/canvas-primitives.md` the tessellate Fields and Semantics, "As built (#469)", "As built
(#454, #6171)" and "Check input: loop kinds: shading defects"). Surfaces copied and adapted, never imported, from
`tests/acceptance/469` (hub world, stub plug-in, STEP writer); the face ID form from
`crates/deep-shading-job/src/lib.rs` and `crates/deep-canvas-loop/src/count.rs` at the base.

## Surface, expected value, wrong program

- **Surface:** `deep_job {op: run, kind: tessellate, tool, params: {from: step}, inputs: [file]}` through `deep mcp` on a
  real hub with `packages/jobs/asset-tools` and a stub plug-in installed. The file is a STEP box `Block`, 10 × 20 × 30
  mm. The stub writes one part `block`: 12 triangles, each with its own three corners, POSITION and NORMAL, every normal
  outward, except that `inside-out@1.0.0` points the three corner normals of triangle 7 inward.
- **Expected:** `{status: failed}`, `check` `tessellate.shading` or `geometry.shading`, a reason naming
  `flipped_faces`, the counts `0 → 1` and the face `0:7`; no `outputs`; the mesh not in the evidence store. The twin
  `outward@1.0.0` (same mesh, triangle 7 outward) is `done` and its mesh is stored.
- **Wrong program:** a tessellate job that doesn't run geometry.shading on its output (the base: "`tessellate` isn't
  held to geometry.shading"), or one that fails on another check or names another face. The twin fails a program
  that fails the block for any reason but the flipped face.

## Readings where the design is silent

- "Turns one face inside out" is read by the design's definition of `flipped_faces`: one mesh face (triangle) whose
  corner normals point against its own vector area. Only the normals are turned, so the winding stays consistent,
  positions, volume and closure are unchanged, and `flipped_faces` is the only defect added.
- "Naming the face" is read as geometry.shading's face ID `<primitive>:<triangle>`, here `0:7`.
- The check is read as `tessellate.shading` by #454's `<kind>.shading`, or `geometry.shading` as the Semantics say.
- The counts are read as #454's `<in> → <out>` in the reason.
- The stub's report also carries `exact.centroid`, `exact.inertia`, `error`, `faces` and `manifold`, so the clean twin
  has what #470's probe adds; centroid and inertia are in the +Y-up frame, inertia about the centroid per unit density.

## Run

Nothing was run: this job ran no build, test or type-check. To run it, after `npm ci --ignore-scripts`, `npm run build
--workspaces --if-present` and `scripts/lease cargo build --locked -p deep-hook`:

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/470/redraft-ac5 --no-file-parallelism --testTimeout=3600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/470/redraft-ac5/tsconfig.json
```

Without the CLI or `target/debug/deep-hook`, or a hub that won't start, the test reads `BLOCKED:`. Replies go to
`$TMPDIR/deep-470-redraft-ac5-proof/`; every process started is stopped by its PID.
