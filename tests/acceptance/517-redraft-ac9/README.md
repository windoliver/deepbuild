# Acceptance test for #517, AC9 alone: a blind redraft of the taste call

A fresh blind run of the part M job for AC9 alone, with the same inputs: issue #517, the design sections it links and
base commit `850a2d2bf1` (`850a2d2bf1267211780180b489cc7612e5368b2b`), by a job that never saw an implementation, a
plan, a diff, the first part M folder or any other worktree, branch, stash or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

## What was read

- Issue #517, live (`gh issue view 517 --repo windoliver/deepbuild`), and `AGENTS.md`.
- `node scripts/design-section.mjs --issue 517` (Asset job, Asset: tables), and in `docs/canvas-primitives.md` the
  section `#### Asset job: imports` (its Scenes and Molecules sentences).
- The oracle page `doneright/oracles/issues/517.md`: it names no upstream test for criterion 9.
- The owner's surface brief for #517 (the scene and molecule import contract) and its AC9 redraft brief.
- For the harness only: `tests/acceptance/2388/` and `tests/acceptance/515/` (a real hub in a temp home, `deep install
  packages/jobs/import`, `deep_job` over MCP from a `deep mcp` child, outputs read by SHA-256 from the hub's evidence
  store), `tests/acceptance/1216/` (`ac9-taste.test.ts`: `deep-show run`'s `deep show`, the pictures under
  `docs/evidence/`, the taste record), `tests/acceptance/169/helpers.ts`, how `deep show` takes a payload, not a stored
  document (`tests/acceptance/1173/helpers.ts`, `tests/acceptance/1548/helpers.ts`), and how `eval` with `pixels: true`
  gives a picture (`tests/acceptance/5327/helpers.ts`, `drawnFrame`).
- At the base, only to find the surfaces: `crates/deep-show/src/input.rs` (`fn view`) and
  `crates/deep-canvas-scene3d/src/scene/scattered.rs` (`mesh.asset@1` naming a file's whole scene with `node: {scene:
  0}`, drawn with the file's own materials).

The test imports `../2388/helpers.ts` (the hub world and reading its outputs) and `../169/helpers.ts` (`deep-show run`,
`deep show`, the evidence store) read-only.

## Criteria, files and tests

| AC | ID | File | Test |
| --- | --- | --- | --- |
| AC9 | `#517.092ecc8d` | `ac9-taste.test.ts` | `AC9 #517.092ecc8d the check run imports the three instanced chairs, the XYZ water and the Kekulé benzene SDF on one hub, takes one picture of each from the renderer's own output, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE` |

AC9 names no planted wrong program, so there is no `twins.json`. AC1 to AC8 are the first blind jobs'.

## Run it

```sh
npm ci --ignore-scripts
nice -n 10 sh scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-evidence --bin deep-hook --bin deep-evidence
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/517-redraft-ac9 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/517-redraft-ac9/tsconfig.json
```

The hub won't start without the debug `deep-hook` and `deep-evidence` in `target/debug` (`../2388/helpers.ts`'s
`openWorld` fails `BLOCKED:` without them). The test builds `deep-show` itself (`cargo build --locked --bin deep-show
--no-default-features --features full`, honouring `CARGO_TARGET_DIR`) only once all three imports are done. The 3D
pictures need the renderer's Metal GPU; where `eval` can't draw, its reply is shown in the failure. `lane.json` runs
the folder alone.

## The test

1. One real hub (`deep hub run`) in a temp home, `packages/jobs/import` installed with `deep install`, and a `deep mcp`
   child, as `../2388/helpers.ts`'s `openWorld` makes it.
2. Three runs over MCP, each `deep_job {op: "run", kind: "import", tool, params, inputs: [{name: "file", path}]}`, each
   answered `done`:
   - `scene-import@1.0.0`, `params: {"from": "scene"}`, on `chairs.usda`;
   - `molecule-import@1.0.0`, `params: {"from": "molecule"}`, on `water.xyz` and on `benzene.sdf`.
3. Every output of each run read by its SHA-256 from the hub's evidence store.
4. Three `deep-show run` scenarios, each `deep show` of one document (from your shell) then `eval {doc, t: 0, pixels:
   true}`, answered `evaluated`; each picture is the `eval` reply's first snapshot (`snapshots[0].sha256`), read from
   the scenario's own evidence store. `eval` with pixels, not `view`, because at the base `view`'s picture leaves out
   `instance@1` elements and `mesh.asset@1` meshes, and `eval` draws them on the Metal GPU, as
   `tests/acceptance/5327/helpers.ts`'s `drawnFrame` takes its pictures (a fact of the base the coordinator gave):
   - `chairs.png`: a document of this test's own (`chairsDocument` in `fixtures.ts`): a perspective `camera@1`, a
     `light.sun@1` and one `mesh.asset@1` item whose `params` are `{sha256: <the mesh output's SHA-256>, node: {scene:
     0}}`, so the .glb's whole scene draws, each node at its world transform with the file's own materials. The
     scenario's evidence store holds the mesh.
   - `water.png` and `benzene.png`: each import's `fragment` output as it comes, with `layers` and every item's `layer`
     removed (a payload, not a stored document) and its `id` set to the scenario's document ID. The scenario's evidence
     store holds every output of that import (the look among them).
5. The three pictures written to `docs/evidence/517/chairs.png`, `water.png` and `benzene.png` (ignored by git;
   `scripts/evidence-media.mjs` puts them on `refs/evidence/517`), their SHA-256 listed.
6. The taste record read (below). The test judges no picture.

## The fixtures (`fixtures.ts`, written at test time, the same bytes every run)

| File | Bytes | SHA-256 | What it is |
| --- | --- | --- | --- |
| `chairs.usda` | 2,912 | `106626dfca24159c66e85a86d59ffa53e6d8e6935b8568f33e8d10bc5d3d2727` | `metersPerUnit = 0.01`, `upAxis = "Z"`, default prim `World`. A class `ChairPrototype` holds one Mesh `Body` (seat, back and four legs as six boxes, 44 × 44 × 92 cm) bound to its own Material `Looks/Oak`, a UsdPreviewSurface (`diffuseColor (0.6, 0.36, 0.18)`, `metallic 0`, `roughness 0.55`). `World/Chair_1` … `Chair_3` are `instanceable = true` references to `</ChairPrototype>`, translated to x = −80, 0 and 80 cm. `usdcat --flatten` composes it into one prototype with three instances. |
| `water.xyz` | 96 | `2a93cf6f95335e7a90e8e29e7834be88a64865e1a2852dcc375fa496006ac6ee` | O at the origin, H at 0.9572 Å along x, H at 0.9572 Å and 104.52° from it (6 decimals). |
| `benzene.sdf` | 1,178 | `0aba357debb89ca2cbe31c594f736fa30802f2507b4030ecdc91971f5c67838f` | V2000, one record: six C on a 1.39 Å ring and six H at 2.47 Å; the ring's bonds 1–2, 2–3, 3–4, 4–5, 5–6, 6–1 with orders 2, 1, 2, 1, 2, 1 (Kekulé) and six C–H single bonds. |

The chairs document is 1280 × 720, camera at (1.7, 1.5, 2.8) m looking at (0, 0.4, 0) with a 40° field of view, so the
three chairs, at x = −0.8, 0 and 0.8 m with +Y up once imported, are in frame.

## The taste call

`TASTE.json` in this folder, in #1216's form: `{issue: 517, criterion: "#517.092ecc8d", verdict: "looks_right" |
"looks_wrong", who, when, screenshots: {"chairs.png": <sha256>, "water.png": <sha256>, "benzene.png": <sha256>},
note}`. No record, or a record on other pictures than this run's (its `screenshots` not exactly this run's three names
and hashes), is INCONCLUSIVE, never PASS; `looks_wrong` fails; `looks_right` on exactly this run's three pictures
passes. AC9 is a taste criterion, delegated as AGENTS.md says: the implementing agent judges the run's pictures,
records the call as the owner's delegation and attaches them to the PR; the owner overrules by reopening.

## Surfaces this job invented (mine; an implementation that needs others disputes them by blind redraft)

- The chairs scene: the prim names (`ChairPrototype`, `Body`, `Looks/Oak`, `World/Chair_1…3`), its geometry, spacing
  and material values.
- The water and benzene files' exact bytes (comment lines `water` and `benzene`/`  acceptance`, decimals, atom order).
- The chairs document: one `mesh.asset@1` item naming the .glb's whole scene (`node: {scene: 0}`), its camera, sun,
  size and document ID `01JB0517D00000000000000001`; the molecules' document IDs `01JB0517D00000000000000002` and
  `…03`.
- The input file names in the hub's work folder (`chairs.usda`, `water.xyz`, `benzene.sdf`); a tool reads only bytes.
- The picture names `chairs.png`, `water.png`, `benzene.png` and the record's `screenshots` keys.
- `deep-show` is built with the `full` feature set, as #1216's taste test builds it.
- The scenario's panel is `../169/helpers.ts`'s default 1280 × 720, and each picture is `eval` at `t: 0`.
