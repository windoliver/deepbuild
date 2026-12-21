# Blind acceptance tests for #436, part "motion-redraft": budgets, cloth sequences and debris

Written blind, as a redraft, by a job that saw only issue #436, the design and the base commit `874ba19346` (main at
`688ae8c4f2` with #141's import oracle lane merged in). No implementation of #436 was read, nor any other branch,
worktree, pull request or session. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding). Other parts of the suite live beside this folder.

## What was read

- Issue #436: scope, fields, every criterion, the amendment and the Proof line.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided; Engine export profile;
  Engine export profile: OMI physics. In `docs/canvas-primitives.md` also Export: glTF, Mesh sequence
  `mesh.sequence@1`, Breakable `breakable@1`, the asset job kinds (fracture, simulate, and their As built notes) and
  the pack and familiar-names rows.
- `AGENTS.md`, its Proof section above all.
- Base surfaces, for spelling only: `crates/deep-show/src/export.rs` (`parse` and `at`: an export's `range` is
  `"whole"`, `"stages"`, `[a, b]` or `{still: {t | marker | asset}}`, and a number in it is whole flicks, so these
  tests write `range: {still: {t: 0}}`), `crates/deep-show/src/export/gltf.rs` (the export, its `clips {span, sample}`
  and `outputs {file, compress}`, `bad_gltf` for other `gltf` fields), `crates/deep-canvas/src/document/check.rs`
  (`requires.modules` must name the module of every item kind: `scene3d` for `mesh.sequence@1`, `mark.box@1`,
  `slab@1` and `mesh.asset@1`; a pack's derived items are covered by the pack), `crates/deep-canvas-scene3d/src/
  fixtures.rs` (the per-frame glTF form of `mesh.sequence@1`), `crates/deep-show/src/physics.rs` (a world's output
  `to` path becomes a channel keyed from the bake); `tests/acceptance/434/{export,motion}/`, `1938/`, `2009/`,
  `1918/` (the `deep-physics` `bake` of a scene's world), `1914/fixtures.ts` (the chest), `433/` and
  `packs/familiar-1.1.0` (`familiar.box@1` expands to `slab@1` with `at {pos, rot, scale, pivot}`),
  `194-redraft-ac11/` and `4368-redraft-c3/` (budget tests), `scripts/benchmark.mjs` (`fingerprint`, `idleMark`,
  `idleSince`, `judgeLimit`, `measureOnce`, `validateBudgets`), `scripts/budget-tasks.mjs`, `benchmarks/tasks/`.

Helpers come read only from `../../1938/helpers.ts` (deep-show build, `run`, evidence store, `none`,
`inconclusive`), `../../434/motion/helpers.ts` (.glb reader, tracks, world matrices), `../../434/export/helpers.ts`
(`houseDoc`), `../../2009/helpers.ts` (deep-physics build and `bake`) and `../../1914/fixtures.ts` (the chest).

## Criteria and tests

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC9 | `#436.8637c528` | `ac9-budgets.test.ts` | One test. Part 1 runs anywhere and gathers every gap into one list, asserted before any timing: `benchmarks/tasks` holds a task whose `criteria` name `#436.8637c528` with `targets` `house_export_ms: 2000`, `house_peak_bytes: 300000000`, `chest_export_ms: 60000`, `chest_peak_bytes: 2000000000`, and the lane's `validateBudgets` accepts the whole set; the house (#434's `houseDoc`) exports with `receipt.timing.wall`; `profile.engine@1` lists at least two profiles; the chest exports one file per shipped profile (format not `fbx`), each named in `receipt.files`, with `receipt.timing.wall`; 1,000 `familiar.box@1` and the same 1,000 `slab@1` written as the recipe expands them are each presented and their `geometry` isn't refused. Part 2, on a reference Mac at rest only (the lane's `judgeLimit` on five zero readings first, else `INCONCLUSIVE` before anything builds): release `deep-show`, a warm-up and five readings each, every reading one `deep-show run` under the lane's `measureOnce` whose export answers `exported`; the house's `timing.wall` against 2 s and its process peak against 300 MB, the chest's against 60 s and 2 GB, and the familiar boxes' process time against the builder boxes' five as `main`. A `FAIL` fails, anything else but `PASS` is `INCONCLUSIVE`, five `PASS`es pass |
| AC14 | `#436.f092a58c` | `ac14-sequences.test.ts` | (1) `cloth`, a `mesh.sequence@1` of 120 per-frame meshes at 24 fps (a 17 × 17 banner pinned at x = 0, its free edge waving 0.1 m at 1.5 Hz), exported through the `gltf` profile with clip `flutter {span: [0, 5], sample: [24, 1]}`: read back, the morph-targeted mesh under its weights at frames 3, 9, …, 117 (20 times) holds every source vertex within 1 mm and no vertex farther than 1 mm from the source. (2) twin `sequence_drops_odd_frames`: `failed`, an issue whose `ids` hold `cloth` and whose `frame` is an odd frame under 120, and no file written. (3) `rubble`, a world of four box pieces thrown up over a ground, each output `to: items/<piece>/at`, exported with clip `tumble {span: [0, 2], sample: [60, 1]}`: each piece is one mesh node with keyed translation or rotation, and at frames 3, 9, …, 117 of 60 fps (20 times) every corner of the body's box at `deep-physics`' bake of the same scene (step 2f) is within 1e-4 m of a vertex of the file's piece and no vertex lies more than 1e-4 m outside it |

`twins.json` lists the one planted switch these criteria name. AC9 names none.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/motion-redraft --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/motion-redraft/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`) through
`../../1938/helpers.ts`; `ac14` also builds `deep-physics` through `../../2009/helpers.ts`; AC9's part 2 builds
`deep-show` in release only on a reference Mac at rest. All honour `$CARGO_TARGET_DIR`. Nothing is fetched and no
runner is needed. Each test writes into temporary folders and deletes them. The suite strips `GIT_*`.

## Surfaces invented here

1. **The plain glTF profile** is named `gltf`, declares `sequences: morph_targets` and carries a 120-frame sequence
   (its cap is at least 120). An export names it as `gltf.outputs.<name>: {profile: "gltf", file}`.
2. **The shipped profiles** are listed by `{call: "registries"}` as the registry `profile.engine@1`, one entry per
   profile with `name` and `format`.
3. **A mesh sequence's morph-target animation** is a `weights` channel on the node named by the item (or
   `<item>#…`), in any animation of the file; the test reads POSITION plus each target's POSITION under the sampled
   weights (LINEAR or STEP, accessors sparse or not) and the node's world matrix.
4. **Debris** is a world's bodies, each drawn by a `mark.box@1` its output moves (`to: items/<id>/at`); each piece is
   one mesh node named by its item with keyed `translation` or `rotation`.
5. **The twin `sequence_drops_odd_frames`**, a scenario `planted` value: the export keeps frames 0, 2, 4, … of a mesh
   sequence and drops 1, 3, 5, …; the export is `failed` with an issue `{ids: [item], frame: <dropped frame>}` and
   writes nothing.
6. **`receipt.timing.wall`** (seconds) on a glTF export, as the Lottie, page, sheet and pptx receipts carry it; for
   the chest it spans the asset jobs the profiles need, which the export runs itself (the call names none).
7. **The budget task**: any id, command and margin, `criteria` naming `#436.8637c528`, and the four `targets` above.

## Readings

- "After import" for AC14 is the profile's file read back by this suite's own reader, independent of the writer;
  no headless importer samples morph-target vertices or keyed transforms at given times today.
- The 20 cloth times are odd frames (3 to 117) so a sequence missing every other frame can't pass on the frames it
  kept: a file holding only the even frames, blended straight between them, was measured over 1 mm off at all 20 (7.1 mm
  at worst), and one holding all 120 at 0.
- "Debris pieces match the physics bake" compares each piece's whole box, so a turn and a shift both count in metres.
- AC9's memory readings are the `deep-show` process's peak resident set (what `/usr/bin/time -l` reports), the
  lane's own measure; an asset job's tool that runs as a child process of its own isn't in it.
- Each reading takes its idle cores over at least the lane's 100 ms floor (`idleSince`): `measureOnce` reads none for a
  shorter run, and the lane counts a run with no idle reading as `INCONCLUSIVE`, so a fast export could never pass.
- "Within the cost of the builder it calls" is the familiar boxes' run judged against the builder boxes' as `main`
  (no more than the builder's own five readings allow, by the lane's rule).

## At the base

`BASE-FAILURE.txt` holds what the base printed.
