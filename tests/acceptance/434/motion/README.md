# Blind acceptance tests for #434, part C: transforms and clips

Written blind by a job that saw only issue #434, the design and the base commit `1c55869618`, with the owner's surface
brief. No implementation of #434 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Parts A (`../export/`) and B (`../geometry/`) cover
the other criteria.

## What was read

- Issue #434: scope, fields, the 12 criteria and the Proof line.
- `node scripts/design-section.mjs --issue 434`: Device gate, capture and export; What holds a document to its rules;
  Check input: asset kinds; Material: texture maps; Asset: morph targets; Export: glTF. In `docs/canvas-primitives.md`
  also Instance `instance@1`, Constraint, Clip, Channel and key, Asset, Asset: meshes and Units and axes (Euler order
  R = Rz·Ry·Rx; "subtract the pivot, scale, shear, rotate, add the position").
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/468/ac7-shift.test.ts` (the export call in #493's scenario),
  `tests/acceptance/1938/helpers.ts` (deep-show's build and `run`), `tests/acceptance/1729/` (the evidence store and
  `mesh.asset@1` items with `assets`), `tests/acceptance/435/import/` (the probe call and the matrix fixture),
  `tests/acceptance/423/helpers.ts` (deep-gpu's build), `tests/acceptance/1801/` and `489/` (look_at and channel
  documents); at the base `crates/deep-canvas-motion/src/constraint.rs` (look_at turns the owner's +X axis at its
  target, yaw about Z and pitch about Y) and `crates/deep-canvas/src/document/transform.rs` (shear as
  `Sh = [[1, tan s], [0, 1]]`).

Helpers come read only from `../../1938/helpers.ts` (deep-show build, `run`, evidence store), `../../423/helpers.ts`
(deep-gpu build, folders), `../../435/import/helpers.ts` (probe) and `../../435/import/fixtures.ts` (the matrix
fixture). `helpers.ts` here holds the scene documents, the export scenario and a test-side .glb reader (accessors,
node TRS and matrix, LINEAR and STEP samplers with slerp, parent chains).

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed).

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC10 | `#434.81f19798` | `ac10-matrix-round-trip.test.ts` | #435's `matrixTurnGlb` placed as `mesh.asset@1` item `matrixed` (in `assets`, kept in the evidence store), exported, then probed by `deep-gpu run`: the one node with a mesh re-imports at (1, 2, 2) m within 1e-6. Twin `quaternion_wxyz`: the export is `failed` with a `roundtrip.transform` issue naming the `turn` node |
| AC11 | `#434.8a6af780` | `ac11-look-at-sweep.test.ts` | `vane` at (0, 1, 0) m held by `look_at` on `ball`, keyed linearly every 0.05 s round a 2 m circle in the plane z = 0 through 350°; clip `sweep` `{span: [0, 2], sample: [30, 1], loop: false}`: read from the file, vane's world at each of the 61 frames k/30 s equals the evaluated item, T(0, 1, 0)·Rz(atan2 of the ball's lerped offset), within 1e-5, and every consecutive pair of quaternions in each rotation channel of `sweep` has a dot product ≥ 0. Twin `alternates_sign`: `failed` with a `roundtrip.continuity` issue naming `vane` and carrying a `frame` |
| AC12 | `#434.f8e0a0c7` | `ac12-instances-clips-shear.test.ts` | (1) `forest`, an `instance@1` at (10, 0, 5) m of prototype `tree` with 1,000 `pos` rows, row 7 at (3, 0.5, −2) m: exactly one node carries EXT_mesh_gpu_instancing with a mesh; the probe lists one instanced node with 1,000 rows and row 7's world the identity turn at (13, 0.5, 3) m within 1e-5. (2) `bob` keyed 0 → 1 → 0 m over 2 s; clip `ntsc` `{sample: [30000, 1001], loop: false}` gives each of bob's channels exactly 60 keys at k × 1001/30000 s within one f32 step; clip `cycle` `{sample: [30, 1], loop: true}` exactly 60 keys at k/30 s, none at 2 s; bob has no `matrix`; `leaning`, a 1 × 2 × 1 m box at (−5, 1, 0) m with `shear: 20`, has no `matrix`, and its mesh under its node's world hits exactly the eight corners (−5 + x + tan 20°·y, 1 + y, z) within 1e-5. Twins `instances_as_meshes` (`roundtrip.instances` naming `meshes: 1000`), `samples_at_30` (`roundtrip.keys` naming `ntsc` and 61 keys or 1/30 s), `closing_key_on_loop` (`roundtrip.keys` naming `cycle` and 61 keys or 2 s), `matrix_on_animated` (an issue whose code or text says matrix, naming `bob`) |

`twins.json` lists each criterion's planted switches.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/434/motion --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/434/motion/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`, through
`../../1938/helpers.ts`); AC10 and AC12 also build `deep-gpu` (`cargo build --locked --bin deep-gpu`, through
`../../423/helpers.ts`). Nothing draws, so no test needs the GPU; nothing is fetched. Each test writes into its own
temporary folders and deletes them. The suite strips `GIT_*` from its environment.

## At the base

`BASE-FAILURE.txt`: all 10 tests fail, none passes. The base's `export` with `video: {codec: "gltf"}` already answers
`exported` and writes a .glb, but it holds only the camera: no mesh asset node (AC10), no animation for a clip (AC11,
AC12) and no EXT_mesh_gpu_instancing (AC12). `deep-show run` refuses each planted name with `bad_input`. Nothing here
credits the base's export.

## Surfaces this job invented beyond the brief (mine)

- The glTF animation an export writes for a clip is named by the clip's name (`sweep`, `ntsc`, `cycle`).
- A `mark.box@1` item writes one node named by its ID, carrying its mesh (`vane`, `bob`, `leaning`).
- The `gltf` object may be empty (`{}`) when an export names no clip or output.
- The evaluated look_at pose: with no `up` written, the base's look_at (the owner's +X at its target, yaw about Z), so
  a target circling in the owner's z plane turns it by Rz(atan2(dy, dx)) alone. `axis: [1, 0, 0]` is written as #489's
  tests write it.
- An `instance@1` element is the instancer's world × its row, without the prototype's own `at`, as Instance
  `instance@1` says; the prototype item also stays in the document.
- A planted twin's export reply is `failed` with the brief's issue codes, and an issue names a node or item by its ID
  (`turn`, `vane`, `bob`) or a clip by its name, in any of its fields (`node`, `ids`, `clip`, `what`).
- `matrix_on_animated` may fail as `asset.validate` (the validator's matrix code) or `asset.roundtrip`; either passes
  if an issue says matrix and names `bob`.
