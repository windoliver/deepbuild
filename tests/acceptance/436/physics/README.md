# Acceptance tests for #436, part "physics": OMI physics shapes and the headless import checks

Written blind from issue #436 ("Engine export profiles: a file per importer, headless import checks and OMI physics
shapes"), the design sections it links and the base commit, by a job that never saw an implementation; none existed.
The base is main at `688ae8c4f2` with #141's import oracle lane (PR #6173 at `d0c655c531`) merged in. Five other blind
parts write the rest of the suite in `../<part>/`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue: Scope, Fields, every criterion, Proof and Depends on. This part's criteria are AC1, AC2, AC3 and AC13.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; the Decided rows on game-engine
  import checks, outside renderers as oracles and oracle lanes; Engine export profile; Engine export profile: OMI
  physics. In `docs/canvas-primitives.md` also Export: glTF, Check input: asset kinds and Level of detail.
- The owner's surface note for the six parts: the profile names (`godot` is the free headless importer's), outputs as
  `gltf.outputs.<name>: {profile, file}`, and one receipt row per output under `receipt.outputs.<name>`.
- For surfaces only: #141's lane (`scripts/import-lane.mjs`, `scripts/import-oracle/runner.gd`,
  `scripts/parity-suite.mjs`, `scripts/parity-suite.json`, `tests/acceptance/141/`), the glTF export
  (`crates/deep-show/src/export/gltf.rs`, `tests/acceptance/434/export/helpers.ts`), `deep_kinds` (`crates/deep-show/src/kinds/replies.rs`,
  `tests/acceptance/510/helpers.ts`), a physics world in a document (`crates/deep-canvas-physics/src/doc.rs`,
  `tests/acceptance/1918/fixtures/parity/physics/channel-targets.scene`), and an asset clip (`docs/evidence/527/record.test.ts`,
  `tests/acceptance/1988/glb.ts`).

Every expected value comes from the issue or from this folder's own documents; none from an implementation.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/physics --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/physics/tsconfig.json
```

Each file builds `deep-show` once with `scripts/lease cargo build --locked -p deep-show` into `$CARGO_TARGET_DIR` or
`target/`, where the import lane also finds it. AC1, AC3 and AC13 import through the free headless importer installed at
`~/.deepbuild/import-oracle/importer`, with your own HOME and a temporary store; without it they are BLOCKED, never
PASS. AC2 uses a stub importer (`fixtures/stub-importer.cjs`) in a temporary HOME. No GPU and no network.

## Criteria to tests

| Criterion | ID | Test | Planted twin (`twins.json`) |
|---|---|---|---|
| AC1 an export with `collision: omi_physics` keeps body types, shape kinds and sizes through the headless import; a box's half extents doubled fails (`parity/io/gltf-omi-physics.scene`) | `#436.342bfa53` | `ac1-omi-physics.test.ts`: the shipped fixture is in the import lane with a `physics` comparison, exports a document through a profile whose `collision` is `omi_physics`, PASSes with the installed importer; the imported body types equal the document world's body kinds and every shape imports with the world's kind and size within 1e-5 (box size = 2 × half, capsule full height = 2 × (half_height + radius), cylinder height = 2 × half_height) | `box-half-extents-doubled`: FAIL, reason starting `physics` |
| AC2 each headless import check writes the name and node-type suffix options and the bake rate before the import and reads them back; a stub writing back another value or dropping one is INCONCLUSIVE naming it | `#436.b5a2929b` | `ac2-options.test.ts` (2): every shipped import fixture, `parity/io/gltf-omi-physics.scene` among them, is sent `name_suffixes`, `node_type_suffixes` and `bake_fps` with each import and records them read back; then six stub runs | `writes-back-another-value` and `drops-an-option`, each on each of the three options: every row INCONCLUSIVE, its reason naming the option |
| AC3 through a profile writing OMI physics, capsule 0.3 / mid 1.2 → 0.3 / full 1.8 and cylinder 0.3 / 1.2 → 0.3 / 1.2; `radiusBottom`/`radiusTop` only imports at 0.5 and fails | `#436.668760e1` | `ac3-capsule-cylinder.test.ts`: the `godot` row of `profile.engine@1` has `collision: omi_physics`; this folder's document through it, imported by the installed importer | `radius-bottom-top-only` (export plant `omi_radius_bottom_top_only`): both import at radius 0.5 and `physics` FAILs |
| AC13 collision bound to its render mesh by the profile's rule, same pivot, no material; LOD levels in the level group with the receipt's triangle counts; `in_place` root travel under 1e-4 m | `#436.87096b9a` | `ac13-binding.test.ts` (2): crate, pillar and drum each import one shape on or around their render mesh node, at its origin and the body's pose within 1e-4 m, with no material; a rock's levels import as one level group whose triangle counts equal the receipt's; every joint of a walk that strides 1 m, exported `in_place`, moves under 1e-4 m in the ground plane from its first key to its last | `material-on-collision-node` (export plant `material_on_collision_node`): `collision` FAILs, its reason naming a body's node |

## This folder's documents

`physicsDoc` in `helpers.ts`: a camera, a material `wood`, and three items each driven by the body of the same ID in
the world `phys` (`physics.world@1`): `crate`, a `mark.box@1` 1 × 0.5 × 2 m at (0, 0.25, 0) with a dynamic body
whose box has half extents (0.5, 0.25, 1); `pillar`, a `mark.cylinder@1` 0.6 × 1.8 m at (2, 0.9, 0) with a static
body whose capsule has radius 0.3 and half height 0.6 (mid height 1.2 m); `drum`, a `mark.cylinder@1` 0.6 × 1.2 m at
(−2, 0.6, 0) with a static body whose cylinder has radius 0.3 and half height 0.6 (height 1.2 m). Each body's pose is
its item's position. AC13's second document adds `rock` (a `mark.sphere@1` with two proxy level bands, ratios 0.5
and 0.25) and `strider` (a `mesh.asset@1` of a two-joint rig whose `walk` moves its hips 1 m along +Z in 1 s).

## Surfaces invented here

1. **The engine profile registry** is `profile.engine@1`, read with `{call: "deep_kinds", op: "list", registry}`
   (paged by `next`); a row's `collision` is the design's field.
2. **The export's collision source** is `gltf.collision: {from: "phys"}`, the design's `from: world handle` naming the
   document's world by its ID; a body binds to the item of the same ID, whose position is its pose.
3. **The export's levels and clip**: `gltf.lods: {from: "lod_bands", per: "item"}` reads each item's `lod.bands`;
   `gltf.clips.walk: {from_asset: {asset, animation}, root_motion: "in_place"}`. The output's receipt row
   `receipt.outputs.godot.lods.<item>` lists that item's triangle count per level.
4. **The planted export programs**, selected by the `deep-show run` scenario's `planted`, as the glTF export's own
   `PLANTS` are: `omi_radius_bottom_top_only` (writes a capsule's and a cylinder's radius only as `radiusBottom` and
   `radiusTop`) and `material_on_collision_node` (a material on a collision node). How the shipped fixture's
   `box-half-extents-doubled` twin plants its fault is the implementation's.
5. **A document-sourced import fixture**: beside #141's `gltf` fixtures, an import-lane fixture may name `document`
   (a scene document, a repo path or absolute) and `export: {profile, gltf}` (the export call's `gltf` field without
   `outputs`); the lane exports the document with one output through `profile` and imports it, with the sidecar
   `<document name without extension>.import.json` beside the document. `assets: {sha256: path}` puts an asset in
   the export's evidence store, as the oracle lane's fixtures do. A twin may name `planted`, the export's planted
   program for that twin. `parity/io/gltf-omi-physics.scene` is read as such a fixture (`document`, `export.profile`).
   This folder's own fixtures use #141's settings sidecar (`parity/io/import-settings.import.json`).
6. **What the document-sourced comparisons judge**: `physics` compares the import with the document's world (body
   kinds as types; shapes by kind and size in the importer's terms, above), not with the written file, and a FAIL's
   reason starts `physics`; `collision` judges each body's shape against its item's render mesh (bound, same pivot,
   no material) and a FAIL's reason starts `collision` and names the node; `lods` and `root_motion` judge the level
   groups and the clips' root travel. The direct lane call is #141's (`askLane`); `root_motion` and `lods` are read
   from a single reply, so they need no twin there.
7. **The importer reply's new fields**: `nodes[].origin` and `shapes[].origin` (world positions in metres),
   `shapes[].material` (the collision node's material name, or null), and `lods: [{node, triangles: [u32]}]` (each
   level group's node and the triangles per level). Joint worlds per clip key are #141's.
8. **A node of an item** is named by the item's ID, alone or followed by `#`, `_`, `-` or `.`.
9. **The AC2 stub** wraps #141's stub importer (`tests/acceptance/141/fixtures/stub-importer.cjs`), which reads the
   glTF faithfully, and rewrites its `applied` values: plan `other: [option]` writes back another value (a number
   doubled plus one, a switch flipped) and `drops: [option]` leaves the option out. "Each headless import check" is
   read as each fixture of the shipped import lane.

## The base run

Started once at the base with only this folder added, under `node scripts/throttle.mjs test --wait 60`; after 30
minutes the throttle had granted it nothing, with every test grant held by other sessions, so the suite has not run at
the base and there is no `BASE-FAILURE.txt` yet. It was not run without a grant. `deep-show` was built at the base
under `scripts/lease`, and probes of it there (not the suite) showed: this folder's physics document is presented with
no issue; an export naming `gltf.collision` is refused `bad_gltf` ("gltf.collision isn't a field this export writes:
clips, outputs and keep"); `deep_kinds` lists no `profile.engine@1`; and `scripts/parity-suite.json` has no
`parity/io/gltf-omi-physics.scene`. So each test should fail at its first step for the expected reason: AC1 and AC2 at
`shippedFixture` (no such import fixture), AC3 at `engineProfiles` (no such registry), AC13's first test at its
`collision` comparison (the lane answers a fixture with no `gltf` BLOCKED `no_gltf`), and AC13's second at
`exportThrough` (the export refuses `lods` and `root_motion` as `bad_gltf`).
