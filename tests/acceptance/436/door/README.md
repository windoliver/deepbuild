# Blind acceptance tests for #436, part "door": deliverables, units, pivot, sockets and the receipt's axes

Written blind by a job that saw only issue #436, the design sections it links and the base commit `874ba19346` (main at
`688ae8c4f2` with #141's import oracle lane merged), with the owner's briefs and the coordinator's surface note shared by
the six parts. No implementation of #436 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Other parts cover the other criteria in their own
folders under `tests/acceptance/436/`.

## What was read

- Issue #436: scope, fields, the criteria, the Amended section and its criteria.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided (game-engine import checks,
  FBX, outside renderers as oracles, oracle lanes); Engine export profile; Engine export profile: OMI physics. In
  `docs/canvas-primitives.md` also Export: glTF, Check input: asset kinds and the paragraph on exports a definition names
  as deliverables (What holds a document to its rules).
- For surfaces only: `tests/acceptance/434/export/` (the export through `deep-show run`, the receipt, `ac6-listed`'s
  warnings for a text label and particles), `tests/acceptance/1938/helpers.ts` (the build and `run`),
  `tests/acceptance/162/claim.test.ts` (a claim whose requirement is `{kind: export, target}`, read through `verdict`),
  `tests/acceptance/510/` (profile rows with sources), `crates/deep-show/src/kinds/replies.rs` (`deep_kinds` `list` with
  `registry` and `cursor`), `crates/deep-show/src/export/gltf.rs`, `scripts/import-lane.mjs`,
  `scripts/import-oracle/runner.gd`, `scripts/parity-suite.json` and `tests/acceptance/141/` (the lane's requests and
  replies), and `packages/jobs/asset-tools/check/outside.mjs`.

Helpers come read only from `../../1938/helpers.ts` and `../../434/export/helpers.ts`. `helpers.ts` here holds the
scenario, the profile listing, the door and its export call, and the lane call.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/door --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/door/tsconfig.json
```

Each file builds `deep-show` through `../../1938/helpers.ts` into `$CARGO_TARGET_DIR` (or `target/`), where the import
lane's runner reads it too. The door files (`ac11`, `ac12`) run the import lane's runner from the shipped
`lanes.import`, with its importer path resolved under your own HOME: without the free headless importer installed, or
for a profile whose import waits for a decision, a test is BLOCKED, never PASS. `ac22` runs `/usr/bin/usdcat` and
`/usr/bin/unzip` to read what the written files declare. No network, account or private runner is needed.

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, white space collapsed).

| AC | ID | File | Tests (twins in `twins.json`) |
|---|---|---|---|
| AC8 | `#436.82f06225` | `ac8-deliverable.test.ts` | (1) a claim whose requirement is the export check holding the `godot` profile's output, on the signpost (a plinth, `label` a `mark.text@1`, `sparks` a `particles@1`): the row is FAIL with issues naming `label` and `sparks`. (2) outside a claim the same export writes the output, `receipt.outputs.engine` names profile `godot` and the written file's SHA-256, and `label` and `sparks` are in the receipt's warnings. No twin named |
| AC11 | `#436.bcd1f969` | `ac11-units.test.ts` | (1) every metre profile among `godot`, `blender`, `unity`, `unreal` whose import is free: the door imports 2.0 units tall within 1e-4 relative and its +Z front lies within 0.1° of the importer's forward axis, each comparison PASS. (2) the same for the centimetre profiles at 200 units. (3) twin `skips_unit_conversion`: the export fails with an issue naming the centimetre profile and the height, or, if it exports, the profile's import fails its `units` comparison naming both |
| AC12 | `#436.1a9a7723` | `ac12-pivot-socket.test.ts` | (1) in every engine profile whose import is free, the door node's origin imports within 1e-4 m of its declared pivot, its base centre. (2) twin `pivot_at_bounds_centre`: the export fails with an issue naming `door`, the pivot and the 1.0 m offset, or each import's `pivot` comparison fails naming the pivot and the offset, its reading within 1e-4 m of 1.0 m. (3) the `handle` socket at (0.4, 1.0, 0.05) m turned 90° about up imports in its profile's `sockets` form within 1e-4 m and 0.01° |
| AC22 | `#436.9c443257` | `ac22-receipt-axes.test.ts` | (1) a 20 mm cube written as glTF (`gltf`), USDA and USDC (`usd`), USDZ (`usdz`), 3MF and STL (`print`), OBJ (`obj`) and PLY (`ply`): each row's `up` and `unit` equal what the file declares (USD layers read by `usdcat`, 3MF's `unit` by its model part), and STL, OBJ and PLY rows say `not stated` with `assumed` equal to the profile's `up` and `units`. (2) twin `receipt_drops_unit`: the export fails, naming `cube.stl` |

## Surfaces invented here

1. **The profile listing**: `{call: deep_kinds, op: list, registry: profile.engine@1}` through `deep-show run`, its
   `registries` row's `entries` followed through `next` cursors; a row's fields are its `value` (`units`, `up`, `front`,
   `sockets`, `check: {tool, free, decision}`), as the loudness rows carry theirs.
2. **A free import** is a profile whose `check.free` is true and `check.decision` isn't true. The door criteria judge
   those; a unit with none is BLOCKED, naming the profiles that wait.
3. **The door**: one `mark.box@1` `door`, 0.9 × 2.0 × 0.04 m, centred at (0, 1.0, 0), so its front faces +Z and its base
   centre sits at the origin. The export call declares `pivot: base_center` (Export: glTF's field), so the bounds
   centre sits 1.0 m above the declared pivot, and `sockets: {handle: {item: door, pos: [0.4, 1.0, 0.05], rot: [0, 90,
   0]}}` (a socket as a frame in its item's space, its pivot the origin, `rot` in degrees as `at.rot` takes them), with
   one output per profile, `door-<profile>.glb`. At the base a group isn't written as a node, so the door is one item.
4. **The import**: the shipped `lanes.import.runner`, asked directly as #141's suite asks it, one request line per
   fixture, with a suite of its own whose fixtures are `{name: parity/io/door-436--<profile>.scene, lanes: [import],
   gltf: <the output>, profile, comparisons, expect, twins: []}`. `expect` holds the door in the document's frame, in
   metres: `{item, height_m, front, up, pivot_m, sockets: {handle: {pos_m, turn_deg, about: up}}}`. The fixture names no
   sidecar: the lane takes the profile's own import options.
5. **The lane's readings**: each comparison of a reply's `oracle.comparisons` (or its top-level `comparisons`) carries
   `measured`: `units` `{height}` in the importer's units along its up axis, `front` `{angle_deg}`, `pivot` `{offset_m}`
   in metres, `sockets` `{form, offset_m, angle_deg}` with `form` spelled as the profile's `sockets`.
6. **The deliverable** (AC8): the claim's `deliverables` names the document, and its requirement's check is
   `{kind: export, target: gltf, gltf: {outputs: {engine: {profile: godot, file}}}}`; the verdict's row for it.
7. **A receipt row's axes** (AC22): `receipt.outputs.<name>.up` (`X`, `Y` or `Z`, a leading `+` allowed) and `.unit`
   (`m`, `cm` or `mm`), or both `not stated` with `assumed: {up, unit}`; a row also holds `profile` and `file` (AC8).
8. **What a file declares**: glTF declares +Y up and metres by its specification; a USD layer its `upAxis` and
   `metersPerUnit` (Y and 0.01 when left out, USD's own fallbacks); 3MF its model's `unit` (millimetre when left out) and
   Z up by its specification; STL, OBJ and PLY nothing.
9. **Twins** are scenario `planted` names: `skips_unit_conversion`, `pivot_at_bounds_centre`, `receipt_drops_unit` (the
   STL output's unit left out of its row).

## Readings

- "In every profile" (AC12) and "after each headless import" (AC11) are read as every engine profile whose headless
  import is free; `unity` and `unreal` import only after a decision (AC7, another part's), so a unit whose only profiles
  wait for one is BLOCKED, never PASS.
- A twin "fails" wherever the wrong export is first caught: at the export, naming the profile (or the door) with the
  height (or the offset), or at the import's comparison naming them.
- "Naming the offset" and "naming the height": the text holds a number within 1e-3 relative of the value in metres or in
  centimetres (1.0 or 100; 2 or 200), beside the word `pivot` or `height` and, for the height, the profile's name.

## The base run

Not run: no test grant came in about 40 minutes (`BASE-FAILURE.txt`, with what a probe read at the base).
