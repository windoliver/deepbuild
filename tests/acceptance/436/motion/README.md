# Blind acceptance tests for #436, part "motion": sequences, debris and budgets

Written blind by a job that saw only issue #436, the design and the base commit `688ae8c4f2` (main with #141's import
oracle lane), with the owner's surface brief and the coordinator's surface note. No implementation of #436 was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Five other parts under `../` cover the other criteria.

## What was read

- Issue #436: scope (the `sequences: morph_targets | vertex_texture | none` bullet above all), fields, criteria, Proof.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided; Engine export profile;
  Engine export profile: OMI physics. In `docs/canvas-primitives.md` also Mesh sequence `mesh.sequence@1`, Row
  sequence, Recipe and the reference Mac rows of the tech design.
- For surfaces only: `tests/acceptance/434/export/helpers.ts` (the export scenario, the .glb reader, the house),
  `tests/acceptance/1938/helpers.ts` (the `deep-show` build and `run`), `tests/acceptance/1990/` (a 120-frame cloth
  sequence in the single-file form, `writeGlb`), `tests/acceptance/1729/` (`mesh.sequence@1` items and `assets`),
  `crates/deep-canvas-scene3d/src/spec.rs` (`mesh.sequence@1`'s `asset`, `frame_rate`, `start`, `interpolate`),
  `crates/deep-physics-rapier/src/channels.rs` (`breakables()`: items `<world>.<breakable>.<piece>` with `at/pos`,
  `at/rot` and `visible` channels), `tests/acceptance/132-redraft-ac11a/` (the fracture job and a struck wall),
  `tests/acceptance/444/fixtures/planted/mesh.mjs` (the wall mesh), `tests/acceptance/732/ac10-budgets.test.ts`,
  `tests/acceptance/162/budgets.test.ts`, `tests/acceptance/1916/ac3-budgets.test.ts` and `scripts/benchmark.mjs`
  (`measureOnce`, `judgeLimit` and its `main`, `validateBudgets`, the reference Macs), `tests/acceptance/433/` and
  `packs/familiar-1.0.0` (`familiar.box@1` calls `slab@1`), `tests/acceptance/1914/fixtures.ts` (the chest),
  `tests/acceptance/510/` (the `registries` call), `crates/deep-show/src/export/gltf.rs` (the base's `gltf` fields),
  `~/.deepbuild/private-runner/README.md` and `tools.mjs` (its tools, `mesh-import@5.3.0` running Blender headless) and
  `tests/acceptance/1990/helpers.ts` (starting it).

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed).

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC14 | `#436.f092a58c` | `ac14-cloth-sequence.test.ts` | A 40 × 25 cloth (1,000 vertices) baked to 120 frames at 24 fps, a wave of 0.1 m whose phase moves 45° a frame, built here as a single-file sequence .glb and placed as `mesh.sequence@1` `{asset, frame_rate: 24, start: 0, interpolate: linear}`; exported with clip `wave` `{span: [0, 5], sample: [24, 1]}` and output `cloth` through profile `blender`; the private runner's `gltf-sample@5.3.0` imports the file headless in Blender 5.3 and samples every mesh's world vertices at frames 0, 7, 12, 19, … 115 (20 times, f/24 s): one mesh of 1,000 vertices, landing one to one on the source's vertices, each within 1 mm. Twin `sequence_drops_odd_frames`: the export fails with an issue naming an odd (dropped) frame, or the import's first sampled time off by more than 1 mm is frame 7, the first dropped frame sampled |
| AC14 | `#436.f092a58c` | `ac14-debris.test.ts` | A 2 × 1 × 0.2 m wall fractured by the fracture job (Voronoi, 12 sites, seed 436) as `breakable@1` `wall` of world `lab` (no gravity), struck by a 0.3 m iron ball at 10 m/s; exported with clip `debris` over 0.5 s at 120 a second and output `debris` through profile `blender`, and still at each of 20 steps 20, 22, … 58. `gltf-sample@5.3.0` imports the clip file headless; at each step every debris piece (`lab.wall.<piece>`) in the still export is in the import with every vertex within 1e-4 m of the still's, both ways |
| AC9 | `#436.8637c528` | `ac9-budgets.test.ts` | (1) `benchmarks/tasks` holds one task naming the ID among its `criteria` for each clause, its id naming `house`, `chest` and `familiar`; the house task's limits are at most 2 s and 300 MB, the chest task's 60 s and 2 GB; the budgets pass `validateBudgets` against the merge base's. (2) The house exported through profile `gltf`, (3) the chest exported once per `profile.engine@1` row, and (4) 1,000 `familiar.box@1` against the same 1,000 `slab@1` items, each as whole `deep-show run` processes timed by `measureOnce`: a warm-up, then five runs, judged by `judgeLimit` (time and peak resident memory; the familiar side with the builder's five readings as `main`), and a small `budgetStatus` folds the verdicts; only PASS passes. Each timed test first finds its task |

`twins.json` lists the one planted switch these criteria name. AC9 names none; off a reference Mac in a fit state,
or under load, it reads INCONCLUSIVE and fails, never passes.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/motion --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/motion/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts` (`cargo build --locked --bin deep-show
--no-default-features --features full`) into the checkout's target folder or `$CARGO_TARGET_DIR`. The AC14 files
import through the private runner (`~/.deepbuild/private-runner`, or `$DEEP_PRIVATE_RUNNER`), outside the public repo,
since the importer's script names what public text can't: each starts its `serve.mjs`, reads `/report`, and fails as
BLOCKED, never passes, when the runner or its `gltf-sample@5.3.0` is missing. `ac14-debris` runs the fracture job's own
program (`packages/jobs/asset-tools/mesh/run-fracture.mjs`). Nothing is fetched. `lane.json` runs the suite alone:
`ac9-budgets` is timed.

The base run got no test grant in 30 minutes and was stopped, so it is not run; `BASE-FAILURE.txt` says what the
base is expected to answer, read from its code.

## Surfaces invented here

1. **The `blender` profile reads sequences as morph targets** with a cap of at least 120 frames, so the cloth
   exports to it as morph-target animation, which Blender's importer replays as shape keys.
2. **The private runner's `gltf-sample@5.3.0`** (held while Blender 5.3 is installed): `POST /gltf-sample` with
   `{params: {times: [s], rate: frames a second}, inputs: {glb: base64}}` imports the .glb headless with Blender's own
   glTF importer at that scene rate, and at each time answers every mesh object's evaluated world vertices in glTF
   axes (+Y up, metres), by object name: `{outputs: {samples: base64 of {samples: [{t, objects: [{name, points}]}]}}}`;
   `/report`'s `capabilities` lists it.
3. **A receipt's output row names its profile**: `receipt.outputs.<output>.profile` is the profile it was written
   through, beside `file`, the written file's SHA-256.
4. **The sequence and the debris export with a clip** in the base's `gltf.clips` form, `{span, sample, loop}`.
5. **Debris piece nodes keep their item IDs** (`lab.wall.<piece>`, or `<item>#…` for a child), in the still exports
   and in the `blender` profile's file, so the import names its objects by them.
6. **The planted twin** is the scenario's `planted: "sequence_drops_odd_frames"`: the export writes only the even
   stored frames (0, 2, … 118), each keyed at its own time.
7. **The budget tasks** are found by `criteria` holding `#436.8637c528` and an id naming `house`, `chest` or
   `familiar`; their limits are `elapsedMs` and `peakBytes`, as the perf lane spells them.
8. **The shipped profiles** are the entries of registry `profile.engine@1` in the `registries` call's reply; the
   chest's export names one output per entry, named after it, its file `chest-<profile>` with extension `usdz`,
   `usda`, `3mf`, `obj` or `ply` for those profiles and the row's `format` (else `glb`) for the rest.
9. **The chest scene** is #1914's chest mesh placed as `mesh.asset@1` with its procedural `wood` (`grain`) material,
   so the export's asset jobs bake it; the jobs run inside the measured `deep-show run` process tree.

## Readings

- "After import": a free headless importer's import, Blender's, through the private runner as its other Blender tool
  runs, whose evaluated meshes are read at each sampled time by Blender's own animation evaluation, not from the
  receipt and not by this suite's reader.
- "The source" of the cloth is the stored frames as `mesh.sequence@1` reads them: frame ⌊t × 24⌋ mixed linearly with
  the next. The sampled times are whole frames, so either interpolation the export writes replays them; half are odd
  frames, which the twin drops.
- "The physics bake" of the debris is the document as its bake leaves it, read at each sampled step through a still
  export, whose transforms #434's round trip holds to the document: the pieces' `at/pos` and `at/rot` channels.
- "Exporting takes under 2 s and under 300 MB": the whole `deep-show run` that presents and exports, its wall time and
  its peak resident set as `measureOnce` reads them, so the reading bounds the export from above.
- "Expands within the cost of the builder it calls": presenting 1,000 familiar boxes costs no more than presenting the
  1,000 `slab@1` items they expand to, by `judgeLimit`'s "no more than main" rule on five readings a side.
- "Compared with the merge base": the perf lane's tasks, which its validator holds against the merge base's budgets.

## Not tested here

Every other criterion of #436 (the other five parts).
