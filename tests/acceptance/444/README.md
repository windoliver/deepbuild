# Acceptance tests for #444: asset jobs for modeling and render

Written first, blind, from issue #444 (its Scope, Fields, twelve acceptance criteria and Proof line), the design
sections it links (`node scripts/design-section.mjs --issue 444`: Asset job and its "as built" notes for #3035,
#3570, #1910, #1911 and #1915; Asset job: modeling, simulation and render kinds; Export: path-traced finals;
Decided), the technical design's "How we know version 0 works" (planted wrong programs, tests written first,
Dogfooding), `AGENTS.md` and base commit `5aee25592`, by a job that never saw an implementation, a diff of one, or
any other worktree, branch, stash or pull request. #438 was read only for how a level's error is measured. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

Each test name starts `AC<n> #444.<id>`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

## What was read at the base, for surfaces only

`packages/hub/src/jobs.ts` (a run's args, key and cache, `{status: refused, reason}`, `{status: failed, check,
reason}`, `BLOCKED` with one `job.unblock` ask, an off-machine tool's host report and `needs`), `packages/hub/src/
tools.ts`, `packages/extension-host/src/{job-kinds.ts,jobs.ts}` (`run {dir, entry} | {url} | {core: true}`, a
manifest's `job_tools` host), `packages/jobs/asset-tools` (the plug-in these kinds join), `scripts/licenses.mjs` and
`scripts/repo-rules.mjs` (the license scan), `crates/deep-canvas-loop/README.md`, `crates/deep-canvas-scene3d/src/
deviation.rs` (the pinned two-sided measure's sample spacing). Suites copied and adapted, never imported: `1915`
(the hub world, the planted plug-in), `1819` (BLOCKED and its ask in the record), `1935` and `453`
(`geometry.shading` through `deep-show run`), `501` (`export`, the taste call), `1729` (render-back of a scene).

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-boolean.test.ts` | `#444.7950e11e` | the castle wall minus its slits; a non-manifold cutter refused |
| `ac2-rerun.test.ts` | `#444.cdb7ad07` | boolean, remesh and fracture rerun as hits |
| `ac3-fracture.test.ts` | `#444.311c68fb` | the castle wall at 24 sites; the same bytes on a second hub |
| `ac4-runner.test.ts` | `#444.5ec6815e` | render BLOCKED with no runner and with one lacking the tool; the license scan |
| `ac5-document.test.ts` | `#444.e0ddfc07` | the planted document writer; a canvas-core tool refused |
| `ac6-merlons.test.ts` | `#444.0300fc7b` | one cell over two merlons gives two pieces |
| `ac7-overlap.test.ts` | `#444.12d70f7d` | 300 pieces with noise; the planted 3 mm overlap |
| `ac8-export.test.ts` | `#444.433f5643` | a still as a frame refused; the same still as an image exported |
| `ac9-quad.test.ts` | `#444.288d7ba8` | the quad remesh of the bump sphere; the planted isotropic remesher |
| `ac10-error.test.ts` | `#444.5aadc035` | the planted half-error tool |
| `ac11-uv.test.ts` | `#444.25b086e3` | uv0 kept with no flipped triangle |
| `ac12-taste.test.ts` | `#444.3b4dca3f` | the pictures and the taste call |
| `helpers.ts` | | the hub world, `deep_job`, the evidence store, plants, the stand-in runner, `deep-show run`, PNG |
| `castle.ts` | | the fixtures' shapes and params |
| `fracture.ts` | | reading a fracture asset |
| `fixtures/planted/mesh.mjs` (+ `.d.mts`) | | glTF write and read, welding, watertightness, volume, the two-sided distance, convex hulls and their overlap depth, the 3 mm rewrite; used by the tests and by the planted tools |
| `fixtures/planted/tool.mjs.fixture`, `index.ts.fixture` | | the planted tools' entry and plug-in |
| `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt` | | the lane, the type-check, the run at the base |

## Run them

```sh
npm ci --ignore-scripts                  # once
npm run build --workspaces --if-present  # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/444 --no-file-parallelism --testTimeout=3600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/444/tsconfig.json
rm -rf tests/acceptance/444/node_modules/.vite
```

The hub needs the debug `deep-hook` (built through `scripts/throttle.mjs build` and `scripts/lease` when
`target/debug` lacks it). `ac8`, `ac9`, `ac11` and `ac12` build `deep-show` once with
`cargo build --locked --bin deep-show --no-default-features --features full` through the same throttle and lease,
and copy it to a temp folder. Each file starts its own hub in a temp HOME under `/tmp/dh444-*` (`ac3` starts a
second) and stops every process it started by PID. `ac12` draws on the Metal GPU through render-back; a machine that
can't draw it is INCONCLUSIVE. Each run's replies and readings go to `$TMPDIR/deep-444-proof/`. Nothing missing
passes: a hub that doesn't start, a plug-in that doesn't install or a build that fails is `BLOCKED:`.

## Surface choices

The issue names the kinds, their params, `error` and `max_error`, `geometry.shading`, `uv_flipped` and quad ratio.
**Every name marked *(chosen)* is this job's choice**; the implementer builds exactly these, or a dispute goes to a
blind redraft.

### The kinds and their tools

- `packages/jobs/asset-tools` registers the kinds `boolean`, `remesh`, `fracture`, `simulate`, `render` and `light`
  through `deep.registerJob`, installed with `deep install packages/jobs/asset-tools` and listed by
  `deep_job {op: list}`. Its `deepbuild.json` `job_tools` lists exactly one tool for each of `boolean`, `remesh` and
  `fracture` *(chosen)*, each run as its own files (`run {dir, entry}`); the tests read the tool's name from there.
  No tool of `render` is in the public tree.
- A run is `deep_job {op: "run", kind, tool, params: <JSON text>, inputs: [{name, sha256: null, path}]}`, or
  `{name, sha256}` for a file the evidence store holds. A done reply is `{status: "done", outputs: {<name>:
  {sha256}}, receipt: {cache: "miss" | "hit", …}}`, every output held in the evidence store under its SHA-256.

### boolean

- Inputs *(chosen)*: `base`, one .glb, and `with`, one .glb per op in op order (declared `many`). Params:
  `{base: <SHA-256 of base>, ops: [{op, with: <SHA-256 of that op's file>}]}`, the rest at the Fields' defaults.
- Output `mesh` *(chosen)*: a .glb whose named parts are its nodes, one node per part named by the input node whose
  faces made it *(chosen)*: the wall's faces stay in node `wall`, the faces the cut leaves on the slit's surface go to
  node `slit`.
- A non-manifold input: `{status: "refused", reason}`, nothing kept, the reason naming that input by its SHA-256 and
  the word `remesh` *(chosen)*.

### remesh

- Input `mesh` *(chosen)*, a .glb. Params as the Fields: `{mode, faces | target_edge | voxel, keep, sharp}` plus
  `max_error` (default 0.005).
- Outputs *(chosen)*: `mesh` (.glb; a quad mesh is written as triangles, each quad two triangles) and `report`, the
  tool's own JSON `{error, …}`, its word, never read as evidence.
- The done reply's `receipt.error` *(chosen)*: the job's own measure, the two-sided sampled distance between the
  output's and the source's surfaces, its largest sample either way, as a fraction of the source's bounding-box
  diagonal *(chosen reading of "a fraction of the bounds")*.
- Output checks *(chosen names)*: `remesh.quad_ratio`, in `mode: quad`, fails an output whose quad ratio by
  `geometry.shading` is under 0.95, its reason naming `quad_ratio`; `remesh.error` fails an output whose measured
  error passes `max_error`, its reason naming `max_error`.

### fracture

- Input `mesh` *(chosen)*, a .glb. Params as the Fields; `sites` also takes a list of points `[[x, y, z], …]`
  *(chosen)*, one cell per point in that order, where a count draws them from `seed`.
- Outputs *(chosen)*: `pieces`, a .glb with one node per piece named by the piece's name; `fracture`, JSON
  `{source: <SHA-256 of the input mesh>, pieces: [{name, cell, hull: [[x, y, z], …]}], bonds: [{a, b}]}`, where
  `cell` is the index of the site whose cell the piece came from and `a`, `b` are piece names; and `source`, the
  input mesh byte for byte.
- The overlap check `fracture.hulls` *(chosen)*: bonded hulls that overlap by more than 1 mm fail the job,
  `{status: "failed", check: "fracture.hulls", reason}`, the reason naming both pieces by name and the depth as a
  number in `mm` or `m`.

### render, the runner and the canvas core

- `render`'s input `scene` *(chosen)*, a .glb by SHA-256; params as the Fields (`{t, camera, size, samples, seed,
  denoise: "none", device: "cpu"}`); output `still`, a PNG *(chosen)*.
- The private runner reaches the hub as a plug-in installed from outside the public repo whose manifest names the
  runner's host and whose render tool runs there, `run {url}`, with `needs: [<tool>]` *(chosen)*; its host's
  `GET /report` lists the tools it holds in `capabilities`. The tests' stand-in is such a plug-in with the tool
  `path-tracer@1.0.0` *(chosen)* and a local HTTP server; render's qualification asks no bytes of a runner's tool.
- With no runner installed, a render on `path-tracer@1.0.0` is `{status: "BLOCKED", cause, ask}`, its text naming
  `runner`; with the stand-in whose report lacks the tool, the same, naming the tool and sending nothing. Called twice,
  each raises one unblock ask in the record (an `ask.created` event of kind `unblock`), the same one both replies name.
- A plug-in that registers a `render` tool as files on this machine (`run {dir, entry}`) is refused at install,
  naming the runner. One that registers a `boolean` tool with `run {core: true}` is refused at install, naming the
  core and `boolean`.

### Reading outputs

- `geometry.shading` is run by this suite through `deep-show run` on a scene document holding the output as one
  `mesh.asset@1` (`node: 0`), as #1935 drives it: `triangles`, `unpaired`, `quad_ratio`, and with
  `uv_when: "always"`, `uv.uv0.uv_flipped`. Faces of a remesh = pairs + unpaired triangles =
  (triangles − unpaired) ÷ 2 + unpaired.
- Watertight: every edge of the welded mesh (positions within 1e-5 m) has exactly two faces, one each way. Volume:
  the signed volume of the welded triangles. Overlap depth of two hulls: the smallest overlap of their projections
  over every face normal of either hull and every cross product of an edge of one with an edge of the other, the
  hulls built by this suite from the points. The error: samples on a barycentric grid at 1/128 of the source's
  diagonal, the largest distance either way, over the diagonal.

### export (criterion 8)

- `deep-show run`'s `export` call (#501) takes `range: {still: {asset: <SHA-256>}}` *(chosen)*, the export's one
  frame named as an asset. A document's `assets` entry records a render job's still as `{sha256, kind: "image",
  license, job: {kind: "render", tool, key}}` *(chosen)*. An export naming such an asset as its frame is
  `{outcome: "refused", code: "render_still_not_a_frame"}` *(chosen)*, its reply naming the job's `key`, and writes
  nothing. An `image@1` item showing the same still exports as any image does.

### Planted programs and where each fails

| Plant | Criterion | Made how | Must fail |
|---|---|---|---|
| the bow-tie cutter | 1 | two boxes sharing one edge, as the `with` input | `refused`, naming its hash and `remesh` |
| `overlap-hulls@1.0.0` | 7 | the right fracture tool's answer with the first bond's `b` hull replaced by `a`'s hull moved along its narrowest direction to overlap it by exactly 3 mm | `failed`, `fracture.hulls`, naming both pieces and 3 mm |
| `isotropic-as-quad@1.0.0` | 9 | the right remesh tool asked `mode: isotropic, target_edge: 0.085` in place of the quad params | `failed`, `remesh.quad_ratio`, naming `quad_ratio` |
| `half-error@1.0.0` | 10 | the right remesh tool's answer with `report.error` set to half this suite's measure | `receipt.error` the measured value; `failed`, `remesh.error`, naming `max_error` at `max_error` = 0.7 × measured |
| `document-writer@1.0.0` | 5 | the right boolean tool, which first writes over and appends to the castle's document file | the document unchanged byte for byte |
| `core-boolean@1.0.0` | 5 | a boolean tool declared `run {core: true}` | refused at install, naming the core |
| a render export frame | 8 | the export's `range` names the render still | `refused`, `render_still_not_a_frame`, naming the job's key |

Each plant is a temp plug-in whose descriptor is the right tool's own with a new name and the entry
`deep-444-tool.mjs`, laid beside the right tool's files with `deep-444-mesh.mjs` and `deep-444-plan.json`. The test
checks each wrong output with its own judge first where it can (the 3 mm, the isotropic quad ratio under 0.95).

## The fixtures

- The castle wall: a crenellated wall 6 m long, 2 m high and 0.5 m thick with three 1 m merlons 0.6 m high, 1.5 m
  apart, 6.9 m³. The arrow slits: one mesh `slit` of two 0.2 × 1.0 m boxes through the wall; the cut wall is 6.7 m³.
- The two-merlon wall: 3 m long, 2 m high, two 1 m merlons 1 m high; sites at (1.5, 2.9, 0.25) and (1.5, 1.3, 0.25),
  whose cells meet at y = 2.1 m, so cell 0 holds both merlon tops and nothing between them.
- The 300-piece wall: a 6 × 3 × 0.5 m box at 300 sites, seed 11, noise amplitude 0.02 m, frequency 4 per m.
- The bump sphere: 100 segments by 101 rings, exactly 20,000 triangles, radius 1 + 0.04 sin 5φ cos 4θ.
- The charted cube: a 1 m cube whose six faces are six uv0 charts in a 3 × 2 grid, counter-clockwise from outside.
- Fracture params at 24 sites: `{method: voronoi, sites: 24, seed: 7, hulls: {max_points: 32}}`.

## The taste call

`ac12` runs the boolean and the fracture, draws each output through `deep-show`'s render-back (`deep_show` with
`include: [pixels]`), and writes `docs/evidence/444/arrow-slits.png` and `docs/evidence/444/fractured-wall.png`. The
call is recorded in `tests/acceptance/444/TASTE.json`: `{issue: 444, criterion: "#444.3b4dca3f", verdict:
"looks_right" | "looks_wrong", who, when (ISO 8601), screenshots: {<name>: sha256}, note?}`. No file, or a call on
other pictures, is INCONCLUSIVE. This job writes no TASTE.json.

## Ambiguities

- "Named parts come from the faces that made them": read as one output node per input part, holding exactly the
  faces that lie on that part's surface.
- A fracture "of a wall … the same for the same seed and inputs": read as the same output hashes from a fresh hub
  with no cache, beyond criterion 2's cache hit.
- Criterion 6 needs a cell that spans two merlons; seeded sites can't name one, so `sites` takes points.
- "300-piece wall": read as 300 cells; noise may split a cell, and the count of pieces isn't asserted.
- "The tool or the runner is missing": a render with no runner plug-in, and one whose runner's report lacks the tool.
  A runner that has the tool isn't run here: its still is the runner's, and no criterion judges it.
- "Runs only through the private runner": a render tool on this machine is refused at install.
- "The preflight finds no GPL code": the release preflight's license scan (`scripts/repo-rules.mjs`, its
  `licenses:` lines) passes, `scripts/repo-rules.json` allows and excepts no GPL-family license, and no tracked file
  declares a GPL-family SPDX identifier.
- "No job changes a document": read on a document file in the project that a planted tool tries to write.
- "Runs in the canvas core": a tool of these kinds declared `run {core: true}`.
- Criterion 8's export is #501's `deep-show` export; how a document knows a still came from a render job is its
  asset entry's `job`.
- The error's "fraction of the bounds" is read as the source's bounding-box diagonal; the receipt's value must be
  within 25% of this suite's sampled measure.
- Criterion 9's faces are read from `geometry.shading`'s pairing, never from the tool's count.
- Criterion 11 uses an isotropic remesh of a charted cube: a closed mesh whose uv0 has no flipped triangle and whose
  chart seams lie on sharp edges.
- No criterion runs `simulate` or a `light` bake (Scope); the six kinds' registration is read only where a test needs
  the kind listed.
