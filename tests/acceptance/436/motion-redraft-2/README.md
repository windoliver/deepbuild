# Blind acceptance tests for #436, part motion-redraft-2: the budgets, the mesh sequence and the debris

Written blind by a job that saw only issue #436, the design and the base commit `874ba19346` (main at `688ae8c4f2` with
#141's import oracle lane merged in), with its brief. No implementation of #436 and no earlier draft of these tests was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #436: scope, the profile's fields, its criteria and the Proof line.
- `node scripts/design-section.mjs --issue 436`, Engine export profile above all; in `docs/canvas-primitives.md`
  Export: glTF, Mesh sequence and the physics world's bodies and pose outputs.
- `AGENTS.md`, its Proof section and the budget rule above all.
- For surfaces only: `crates/deep-show/src/export.rs` (`parse`, `at`) and `export/gltf.rs`, the document check's
  `requires.modules` rule, `scripts/benchmark.mjs`, `scripts/budget-tasks.mjs`, `benchmarks/asset-jobs.mjs`, the private
  runner's README, and the suites `434/export`, `1938`, `433`, `510`, `529`, `141`, `1914`, `1918`, `1921`, `1990`, `2009`,
  `2387` under `tests/acceptance/`; the fracture job (`packages/jobs/asset-tools/mesh/run-fracture.mjs`) and #437's
  evidence chain (`docs/evidence/437/record.test.ts`).

Helpers come read only from `../../1938/helpers.ts`, `../../2009/helpers.ts`, `../../434/export/helpers.ts` and
`../../1914/fixtures.ts`.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed); AC
numbers are the checkbox's place in the issue.

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC9 | `#436.8637c528` | `ac9-budgets.test.ts` | the registries serve shipped engine export profiles and a task under `benchmarks/tasks` names the criterion, which is how the local preflight compares with the merge base; then one reading on a release `deep-show`: 180 familiar recipe instances (#433's 18 geometry cases, ten times) against the builder items they expand to, written directly; the house's export (the process that presents and exports it less the one that only presents it) under 2 s with the process's peak under 300 MB; the treasure chest's asset jobs (unwrap, bake, pack, texture encode, tangents, simplify, compress, each its own tool process) and one export with an output per shipped profile, under 60 s in all with the highest process peak under 2 GB. `judged` turns the reading into `PASS`, `FAIL` or `INCONCLUSIVE` (off the reference Macs, or under one core idle) and the test asserts `PASS` |
| AC14 | `#436.f092a58c` | `ac14-sequence.test.ts` | a 120-frame, 117-vertex cloth flag at 30 fps, a `mesh.sequence@1`, exported through a shipped `sequences: morph_targets` profile; the private runner's import sampler imports the written file and reads its vertices at 20 times, 12 on stored frames and 8 between them; every vertex is within 1 mm of the bake's. **Twin** `sequence_drops_odd_frames` (frames 0, 2, 4 and so on alone, each at its own time) fails the same check, naming dropped frames and no kept one |
| AC14 | `#436.f092a58c` | `ac14-debris.test.ts` | a 1 × 1 × 0.2 m block, cut into 8 pieces by the fracture job and hit by a 20 kg ball, exported through the same profile; each piece is imported as one mesh object, and every vertex is within 1e-4 m of `deep-physics`' own bake of the same document at 20 times |

`twins.json` lists the one planted program these criteria name. AC9 and the debris test name none.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/motion-redraft-2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/motion-redraft-2/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts`; `ac14-debris` also builds `deep-physics` through
`../../2009/helpers.ts`; `ac9-budgets` builds `deep-show`'s release under `scripts/lease` once its surfaces are there.
AC14 needs the private runner (`~/.deepbuild/private-runner`, or `$DEEP_PRIVATE_RUNNER`) with `gltf-sample@5.3.0`:
without it the tests stop with `BLOCKED: …; this is not a pass`. The suite strips `GIT_*` from its environment.

**Not run at the base yet.** Two requests for a test grant (`--wait 60`, then `--wait 120`) got none, so nothing here has
run against a binary, and no test ran bare (`BASE-FAILURE.txt` holds the throttle's answer). By reading, all four tests should fail at
the base: the three AC14 tests after their document is presented, since no registry entry has `sequences`, and AC9's on
that and on the missing budget task. That is a reading, not a result.

## What is known of the fixtures

Not shown on a base binary yet, for the reason above: that the base presents the cloth, the debris, the familiar
recipes and builders, the house and the chest as written here, and takes their export calls. Each AC14 test presents its
document before it looks for a profile, so the base run will show those two; AC9's documents are only presented once
its surfaces are there.

Checked without a binary:

- The fixtures module writes the cloth (120 frames of 117 vertices) and gets 8 named pieces of 8 to 12 hull points from
  the fracture job.
- Mixing over a dropped frame puts a vertex up to 19.0 mm from the bake's.
- The suite typechecks, and the two criterion IDs match the issue's text.
- Read against the base's source: `range: {still: {t: 0}}` is what `parse` takes; only an item kind from a module needs
  `requires.modules`, and `worlds` isn't one; a convex shape takes 4 to 64 points; `mesh.sequence@1` reads `asset` with
  the file's `extras.sequence`; the bake's first pose is step 0.

## Surfaces given

- **The twin's name**: the scenario's `planted: "sequence_drops_odd_frames"`, given by the coordinator after the first
  commit of this folder, in place of a name this job had made up. No expected value, limit or judgement changed with it.

## Surfaces invented here

1. **Where the profiles are listed**: `deep-show run`'s `registries` call, as every sealed registry is. A shipped engine
   export profile is any registry entry whose value has both `format` and `sequences`; its registry's name is left open.
2. **Which profile AC14 exports through**: the first with `sequences: morph_targets`, `format: glb` and `units: m`. The
   design doesn't name one; at least one shipped profile must be so. Its cap must hold 120 stored frames.
3. **The export call's profile output**: `gltf.outputs.<name>: {profile, file}`, the design's `outputs` field, with
   `file` an absolute path; the receipt's `outputs.<name>.file` is the written file's SHA-256, as at the base.
4. **A twin the export refuses itself** (`outcome: failed`): its issues are the check, and must name a dropped frame as
   `frame <n>` and no kept one.
5. **Names in the exported file**: a mesh object is the item's when its name is the item ID or `<item>#…`, the base's rule.
6. **The clip**: `clips: {flutter: {span: [0, 4], sample: [30, 1]}}` and `clips: {burst: {span: [0, 2], sample: [60, 1]}}`,
   the bakes' own rates, so a stored frame is a target or a key.
7. **The merge base's comparison**: a task under `benchmarks/tasks` whose `criteria` holds `#436.8637c528`, as #2387's.
8. **The chest's outputs**: one export with `outputs.<profile>: {profile, file: <profile>.<format>}` for each.

## Readings

- "The source" between stored frames is the linear mix of the two frames beside the time, `mesh.sequence@1`'s
  `interpolate: linear`. Imported vertices are matched to the bake's by place at time 0, so a reordered or split vertex
  passes, and a missing one fails.
- "Debris pieces": the pieces are `mesh.asset@1` items, one node of the fracture job's file each, moved by pose outputs of
  their own convex bodies. A world's `breakables` aren't used: the base's `deep-show` doesn't draw them.
- The debris is sampled on frames only: the bake holds a pose per frame, and a rotation mixed between two of them is the
  importer's own.
- "Within the cost of the builder it calls": the recipes' run less the builders' is no more than the builders' run less
  the empty scene's, each a whole process with the same calls.
- "Its asset jobs included" is the chain #437's evidence runs on the chest. Its levels and compressed files aren't fed
  back into the exported document: which job outputs a profile takes, and through which field, is open. A profile whose
  `format` is `fbx` is left out, since the design makes that file by a convert job after a decision.
- Memory over a limit fails anywhere; a time counts only on a reference Mac with a core idle.
