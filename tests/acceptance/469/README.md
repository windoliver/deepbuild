# Acceptance tests for #469: CAD in, the tessellate job kind, its params, tools and key

Written first, blind, from issue #469 (its Scope, Fields, eight acceptance criteria and Proof line), the design
sections it links (`node scripts/design-section.mjs --issue 469`: Scenes, physics and the canvas core; Asset job;
Asset job: tessellate; Decided), the owner's surface brief and its two clarifications, `AGENTS.md` and base commit
`4746e2084`, by a job that never saw an implementation, a diff of one, or any other worktree, branch or pull request.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

Each test name starts `AC<n> #469.<id>`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

## What was read at the base, for surfaces only

`packages/hub/src/jobs.ts` (a run's args, key, cache, receipt, `{status: failed, check, reason}`, BLOCKED with one
`job.unblock` ask, `deep job export` / `import`), `packages/extension-host/src/{job-kinds.ts,jobs.ts}` (a kind's
qualification fixtures, a tool's `run {dir, entry}`, its build, its stdin and stdout), `packages/jobs/asset-tools`,
`packages/hub/src/plant.ts`, `crates/deep-canvas-marks/looks/clean.json` and `crates/deep-lottie/src/colors.rs` (the
generated look). Suites copied and adapted, never imported: `1910` and `444` (hub worlds, stub plug-ins, `deep_job`),
`417` (`deep-canvas-render check` and its `status_distance` refusal), `1994` (`deep-gpu run --backend noop`'s
`view3d` call and its look).

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-frame.test.ts` | `#469.2337fa48` | the 1 in cube kept as a 0.0254 m mesh, top +Y; planted `inch-as-metre@1.0.0`, `z-up-kept@1.0.0` |
| `ac2-blocked.test.ts` | `#469.eea6b10e` | no tool: BLOCKED twice, one unblock ask |
| `ac3-reuse.test.ts` | `#469.6e3f9a6f` | rerun and spelled-out rerun hit; the other triple takes the outputs by hash; planted hub `job-key-params-text` |
| `ac4-color.test.ts` | `#469.0e367b10` | the fail-colored cube's role `cad_bf232b`, refused where status shows; planted `status-role@1.0.0` |
| `ac5-document.test.ts` | `#469.bade40bf` | a scene naming a STEP file and a `.brep` refused; the judge's twins |
| `ac6-triangles.test.ts` | `#469.43431e2c` | the servo past `max_triangles` fails naming `case`; planted `triangles-lie@1.0.0` |
| `ac7-dependencies.test.ts` | `#469.6872d014` | no tool in `Cargo.lock` or `package-lock.json`; the judge's twins |
| `ac8-keys.test.ts` | `#469.f3554214` | four hubs, four keys; planted hub `job-key-no-build`; planted `bad-volume@1.0.0` |
| `helpers.ts` | | hub worlds, `deep_job`, stub plug-ins, the evidence store, export and import, cargo builds |
| `cad.ts` | | the STEP writer, the `.brep` bytes, the models, each stub's outputs (glTF, report, look) |
| `fixtures/stub/` | | the stub plug-in and its tool |
| `fixtures/look-3d.json` | | the look the `view3d` call draws in |

## Run them

```sh
npm ci --ignore-scripts
npm run build --workspaces --if-present
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/469 --no-file-parallelism --testTimeout=3600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/469/tsconfig.json
```

The hubs need the debug `deep-hook`; `ac4` builds `deep-canvas-render` and `ac5` builds `deep-gpu`, each with
`cargo build --locked --bin <name>` through `scripts/throttle.mjs build` and `scripts/lease`. Every hub runs in a temp
HOME under `/tmp/dh469-*`, without the caller's `DEEP_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process the
suite starts is stopped by its PID; nothing leaves 127.0.0.1; no model is called. Each test's replies go to
`$TMPDIR/deep-469-proof/`. A hub that won't start, a plug-in that won't install or a build that fails reads `BLOCKED:`.

## Surface choices

- **The kind and its tools.** `deep install packages/jobs/asset-tools` registers `tessellate`. Each tool here is a
  stub plug-in (`fixtures/stub`) that calls `deep.registerJobTool('tessellate', {tool, params, run: {dir: 'tool',
  entry: 'tessellate.mjs'}, qualification: {}})` and lists the tool in `job_tools`. Its `params` schema is the kind's
  own, read by importing `packages/jobs/asset-tools/index.ts` with a stand-in `deep` that records `registerJob`, so
  every qualification fixture of the kind runs on it. The stub's tool answers by the SHA-256 of its `file` input from
  `plan.json`: each kind fixture's `expect` as written, and each model's outputs as `cad.ts` makes them. Its build is
  `packageDigest` of its `tool` folder, which holds `build.txt` (`a` or `b`) so two builds differ by one file.
- **A run.** `deep_job {op: run, kind: tessellate, tool, params: <JSON text>, inputs: [{name: file, sha256: null,
  path}]}`, params `{from: step}` unless a test says otherwise. Done is `{status: done, outputs: {mesh, report, look:
  {sha256}}, receipt: {key, triple, build, cache, same_bytes}}`; a failed output check is `{status: failed, check,
  reason}` with no `outputs`, and nothing in the evidence store (`~/.deepbuild/evidence/<2>/<62>`).
- **The models** (`cad.ts`), STEP AP214 files of box B-reps, each body a `MANIFOLD_SOLID_BREP` named in the file:
  the 1 in cube (inches through `CONVERSION_BASED_UNIT('INCH')`, corners (0,0,0) and (1,1,1), so no axis swap leaves
  its vertices in place); the 10 mm cube `Warning Cap` colored the clean look's fail color `#bf232b` by a
  `STYLED_ITEM`; the servo in millimetres, four bodies `case` (split 3 × 3 a face, 108 triangles), `flange`, `cap`
  and `horn` (12 each), 144 triangles. The `.brep` is a one-vertex Open CASCADE text file.
- **The outputs a right stub writes**: the mesh with each B-rep point (x, y, z) at s·(x, z, −y), s the file's unit
  in metres, one node and one primitive per body named by its part ID, the CAD color as a linear `baseColorFactor`;
  the report as the brief gives it (`exact.accuracy` 1e-6, volumes and areas exact); the look, the shipped clean look
  with `palette` and `roles` `cad_rrggbb` for each color.
- **Reuse on another machine** is read as the other hub holding each output by hash after `deep job import` of the
  first hub's export, with no process started there; the export holds the output under its key with the first hub's
  triple and build.
- **The document refusal** is the `view3d` call of `deep-gpu run --backend noop` on a scene whose `mesh.asset@1` names
  the file's bytes by hash: a reply carrying a refusal code whose text names `items/part/params/sha256` and the word
  `tessellate`, no frame in the reply and no PNG written.
- **The status refusal** is `deep-canvas-render check {doc, look, states}` on a figure whose status binding shows fail:
  `{ok: false}` with a `status_distance` error whose `actual` names the role and the state.
- **The dependency tree** is every crate name in `Cargo.lock` and every package in `package-lock.json`; none may name
  Open CASCADE (`occt`, `opencascade`), its OCP bindings or usd-brep.

## Planted programs

| Plant | Criterion | Made how | Must fail |
|---|---|---|---|
| `inch-as-metre@1.0.0` | 1 | the right stub with the unit left as 1 m (report consistent) | `tessellate.frame`, naming a vertex |
| `z-up-kept@1.0.0` | 1 | the right stub with +Z left up | `tessellate.frame`, naming a vertex |
| `DEEP_HUB_PLANT=job-key-params-text` | 3 | the base's planted hub, keying the params' text | the spelled-out rerun misses |
| `status-role@1.0.0` | 4 | the fail color given the role `fail`, no `cad_` role | `tessellate.look` |
| a canvas that draws, or refuses without `tessellate` | 5 | judge twins on written replies | the judge names the draw or the missing pointer |
| `triangles-lie@1.0.0` | 6 | the report counts 12 triangles a body | `tessellate.mesh`, naming `case` |
| a planted crate and package | 7 | `opencascade-sys`, `occt-import-js` added to the lock texts | the judge names both |
| `DEEP_HUB_PLANT=job-key-no-build` | 8 | the brief's planted hub, keying without the build | builds a and b on one triple share a key and hit |
| `bad-volume@1.0.0` | 8 | the report gives `case` 1.5 × its volume | `tessellate.mesh`, naming `case`, nothing stored or exported |

AC2 has no planted hub in the brief; the base itself is its wrong program, answering `refused` where the criterion
asks for BLOCKED.

## Ambiguities

- "Answered once" is read as one ask over every rerun, which both replies carry.
- `max_triangles` is read as the total over the job's parts: 120 is under the case's 108 alone and over the 144 of all.
- "With a larger error as its fix" is read as the failure's text naming `error`.
- The kind's checks may run in any order, so each planted stub breaks only the check its test names, its report
  consistent with its mesh elsewhere.
- No test feeds a usd-brep file: the brief names no bytes that mark one, so criterion 5's B-rep is the `.brep`.
- "The hub never starts a tessellate job on its own" isn't run here.
