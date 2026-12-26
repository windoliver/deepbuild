# Acceptance tests for #141: the headless import oracle lane

Written blind, from issue #141 ("Headless import oracle lane: glTF import checks through a runner script"), the design
sections it links, its oracle page and base commit `a98f272d5d`, by a job that never saw an implementation; none
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- The issue: its opening, Scope, the nine acceptance criteria, Proof and Depends on.
- `node scripts/design-section.mjs --issue 141`: How we know version 0 works (The canvas parity suite, Dogfooding,
  Wrong programs), What's decided, and what would reopen it (its Oracle lanes row), Engine export profile: OMI physics
  (the lane checks body types, shape kinds and sizes after import), and Asset: skinned playback (the
  samplers: STEP holds, LINEAR lerps and slerps on the shorter arc, CUBICSPLINE is the Hermite form with tangents scaled
  by the key interval and rotations normalized after; a clip's span is its longest channel's).
- The oracle page `doneright/oracles/issues/141.md`: which criteria the importer's own tests cover (criteria 1, 4, 5, 7
  and 9 have none there).
- The owner's surface brief for this job: the `import` lane, a fixture entry, the sidecar, the importer's JSON-lines
  protocol, what the lane judges, a fixture's reply and row, and the two shipped fixtures. Its key-time rule (k ÷
  bake_fps for k = 0 … ⌊length × bake_fps⌋, then a last key at the clip's length when that isn't on the grid) gives the
  issue's 1.25 s clip at 30 fps keys 0 … 1.2333 s and 1.25 s.
- At the base, for surfaces only: `scripts/parity-suite.mjs` and `scripts/parity-suite.json` (lanes, `run`, `promote`,
  twins with a `comparison`, the store), `scripts/oracle-lane.mjs` (a missing runner's one remembered ask, the cache key,
  `asks` on the first reply), `tests/acceptance/459/` (stub runner laid as an executable with a
  node shebang), `tests/acceptance/458/suite/helpers.ts` (imported read only: `arr`, `obj`, `isObject`, `show`, `rowOf`,
  `blocked`, `inconclusive`), `tests/acceptance/526/import/reference.ts` and
  `crates/deep-canvas-scene3d/src/gltf/skinned.rs` (glTF sampling), `scripts/benchmark.mjs` (`fingerprint`,
  `judgeMachine`, `idleMark`, `idleSince`), `scripts/proof-change.mjs` (`readIssue`, for the criterion IDs) and
  `tests/acceptance/3890/budget.test.ts` (a budget judged into a status).

Every expected value comes from the issue, the design, the oracle page or the brief; none from an implementation.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/141 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/141/tsconfig.json
```

Every file but the fixture checks builds `deep-show` once with `scripts/lease cargo build --locked -p deep-show`
(`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`), where the lane reads our side, under `CARGO_TARGET_DIR` or
`target/`. Each test writes into its own temporary world (a suite file, a store, a HOME and a stub importer) and deletes
it. No GPU, no network. `ac9-budget.test.ts` alone runs with your own HOME, so the lane uses the importer installed at
`~/.deepbuild/import-oracle/importer`; with none there it is BLOCKED.

## The base run: not run

The run above, at `a98f272d5d` with only this folder added, got no test grant: the throttle ended it with
`INCONCLUSIVE no grant: no test grant came within 60 min` while two other sessions held both of the Mac's test grants.
It was not run again and not run without a grant, so there is no `BASE-FAILURE.txt`; the first run that gets a grant
records it. Read, not run: at the base `scripts/parity-suite.json` has the lanes `quick`, `full` and `oracle`, no
fixture in an `import` lane and none under `parity/io/`, and there is no `scripts/import-lane.mjs`. Each test's first
step reads the shipped suite (`shippedLane`, `shippedImportFixtures` or `shippedFixture` in `helpers.ts`), so each
should fail there, at an assertion naming the missing lane or fixture, before any cargo build or lane run.

## The surfaces under test

From the brief, used as it names them:

- `node scripts/parity-suite.mjs run import [--suite <file>] [--store <dir>] [--commit <id>]`, its record
  `{lane, commit, rows, ended, asks}`; `promote <fixture>` refused with `oracle_never_must_pass`.
- `lanes.import.runner` (`["node", "scripts/import-lane.mjs"]`) and `lanes.import.importer`
  (`~/.deepbuild/import-oracle/importer`) in `scripts/parity-suite.json`; the fixtures
  `parity/io/skin-import-hierarchy.scene` and `parity/io/import-settings.scene`, their `gltf`, `comparisons` and twins,
  read from the shipped suite.
- The sidecar `<glTF name without its extension>.import.json` beside each glTF, with the brief's eleven options.
- The importer protocol: `describe`, `reset`, `import` and their replies, one JSON object a line.
- A row's `oracle`: `key`, `cache`, `settings`, `applied`, `reply_sha256`, `evidence`, `comparisons` and `clips`
  (`name`, `times`, `compared`, `verdict`, `reason`); reasons starting `importer_missing`, `settings_differ: <option>`,
  `new_option: <option>`, `off_grid: <clip>`, or the comparison's name for a FAIL; the ask `import:importer_missing`.

This job's choices beyond the brief, each marked † so a dispute can name it:

1. † **The stub importer** is `fixtures/stub-importer.cjs` (CommonJS), laid as an executable named `importer` with a
   node shebang. It reads its plan from `<importer>.plan.json` beside it and appends a `{op: "start", argv}` line, then
   every request it is sent, to `<importer>.log`. Plan fields: `name`, `version`, `runner` (what `describe` reports;
   `stub importer`, `1.0`, `1.0`), `force` (applied values over the request's settings), `extra_options` (more names in
   `describe`), `off_grid` (seconds added to every key but a last key at the clip's end), `interpolation` (sampling every
   sampler by it) and `ignores_reset`.
2. † **Its own option names** in `describe` (`animation/fps`, `animation/trimming`, `animation/remove_unchanging`,
   `nodes/root_scale`, `nodes/apply_root_scale`, `skins/bones_as_nodes`, `nodes/name_suffixes`,
   `nodes/node_type_suffixes`, `meshes/generate_lods`, `animation/optimizer`, `animation/compression`) and **its own
   defaults** for any option the request's settings leave out, each differing from the sidecar where the option is a
   switch: bake rate 15, trimming, removal of unchanging tracks, generated levels of detail, optimizer and compression on,
   root scale 1 not applied, bones not kept as nodes, suffixes not read.
3. † **What it answers.** Key times exactly k ÷ bake_fps for k = 0 … ⌊length × bake_fps⌋, then the clip's length when
   that isn't on the grid; the clip's length is its longest channel's last key. Worlds by an f64 evaluation of the file:
   accessors read from the base64 buffers, the samplers as the design pins them, node TRS (rotations normalized)
   composed parent × child from the scene's roots, the root a uniform root_scale when apply_root_scale is on. `bind` is
   each joint's world with no clip; `worlds` hold every joint of every skin. With the optimizer on it keeps every other
   key (the first and last kept); with compression on it rounds matrix entries to 1e-3.
4. † **Its OMI reading.** Shapes from the document's `extensions.OMI_physics_shape.shapes[i]`, `type` and its block (a
   box's `size`, defaults as the OMI spec's: box size [1, 1, 1], sphere radius 0.5, capsule and cylinder radius 0.5 and
   height 2); a node whose `OMI_physics_body` has `motion` is a body of `motion.type`; one with only `collider` or
   `trigger` and no moving ancestor is a `static` or `trigger` body; each `collider.shape` and `trigger.shape` is a shape
   on its node. The box twin is found the same way, by `shapes[i].box.size`.
5. † **Its state.** As an importer's scene keeps what it imported, the stub keeps the last import's nodes until a reset
   and lists them after the file's own (indices after them, names with `2`), so an import with no reset before it
   answers otherwise. `ignores_reset` keeps them through resets.
6. † **The direct lane call** (AC2) sends `lanes.import.runner`, from the checkout, the request lines parity-suite
   sends: `{lane: "import", fixture, twin, suite, store, commit, planted: null, base: null}`, and reads one reply a line.
7. † **Worlds and runs.** Each lane run gets a fresh random commit ID and the world's own HOME (`<tmp>/home`), so the
   shipped importer path resolves inside the world (AC1 installs the stub there for its twin); the world's suite copies
   the shipped `lanes.import` with `importer` set to the world's stub, and the shipped fixture entries. AC6 copies the
   skin fixture's glTF into the world with its own sidecar and names it by absolute path.
8. † **Reasons are matched by prefix**: `importer_missing`; `settings_differ: bake_fps`; `settings_differ: ` then
   `key_optimization`; `new_option: import/extra_cameras`; `off_grid: <clip>` on a clip and `off_grid: ` on the clips
   comparison; `hierarchy`, `physics` and `clips` for a FAIL.
9. † **A time is on the 1/fps grid** when `Math.round(t × fps) ÷ fps === t`, as a time reported "exactly as k ÷
   bake_fps" is; the ten compared times are distinct and ascending.
10. † **AC6's twin** is the importer's version moving from 1.0 to 1.1, which must miss the cache.
11. † **AC9's reading.** One run of the shipped suite's import fixtures in a fresh store, with `deep-show` built first and
    the importer kept warm through the run; local evidence is everything that run wrote into its store; 500 MB is
    500,000,000 bytes. Judged in `judged`: BLOCKED with no importer installed or a row that didn't run; FAIL at 500 MB
    anywhere; INCONCLUSIVE off the reference Macs (`judgeMachine`) or when the run left under one core idle (`idleSince`),
    never PASS there; then FAIL at 10 minutes or more, else PASS. The reading is printed with the load. "Compared with the
    merge base": the merge base has no import lane, so the limits are the criterion's own. "With no GPU" isn't observed
    by this test.

## Criteria to tests

| Criterion | ID | Tests | Planted twins (`twins.json`) |
|---|---|---|---|
| AC1 importer missing: every comparison BLOCKED, one ask, never must-pass | `#141.502aba90` | `ac1-blocked.test.ts` (2) | `importer-absent`: the shipped lane with no importer at its path, against a stub installed there |
| AC2 each comparison's planted-mismatch twin fails: a joint under the wrong parent, a box with doubled half extents | `#141.18f4164e` | `ac2-twins.test.ts` (2) | `joint-under-wrong-parent`, `box-half-extents-doubled` (the shipped fixtures' twins) |
| AC3 joint worlds at bind and at 10 grid times within 1e-5 for STEP, LINEAR and vector CUBICSPLINE | `#141.b5cc0543` | `ac3-matrices.test.ts` (2) | `samples-every-clip-linearly` |
| AC4 the reset leaves no state: first or last, the same JSON | `#141.c3e8b7b7` | `ac4-reset.test.ts` (1) | `ignores-reset` |
| AC5 every gated option from the sidecar; applied values recorded; differing or new option INCONCLUSIVE naming it | `#141.c06eb4a4` | `ac5-settings.test.ts` (3) | `bake-rate-15`, `new-option` |
| AC6 bake rate 24 moves the compared times to 1/24 s and misses the cache; the same sidecar and version hit it | `#141.b1f07482` | `ac6-cache.test.ts` (1) | `importer-version-bumped` |
| AC7 key optimization and compression pinned off and read back; optimizer on makes clips INCONCLUSIVE naming it | `#141.a22fa43d` | `ac7-per-animation.test.ts` (2) | `optimizer-on` |
| AC8 1.25 s at 30 fps: grid keys to 1.2333 s and a last key at 1.25 s, only the grid's compared; keys 1e-4 s off INCONCLUSIVE naming the clip | `#141.08bb963d` | `ac8-grid.test.ts` (2) | `keys-off-grid` |
| AC9 warm lane under 10 minutes, under 500 MB of evidence a run, on the reference Mac | `#141.2c69bd27` | `ac9-budget.test.ts` (1) | none: the base, and a reading over a limit, are its wrong programs |

The planted twins are stub importers (plan fields above) or the shipped fixtures' own twins, not folders under
`twins/`: each test is written to fail on the base at an assertion (The base run, above).
