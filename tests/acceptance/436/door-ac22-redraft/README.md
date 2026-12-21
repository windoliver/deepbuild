# Blind acceptance tests for #436, part "door-ac22-redraft": AC22, up axis and unit in every output's receipt

Written blind by a job that saw only issue #436, the design sections it links and the base commit `874ba19346` (main
with #141's import oracle lane merged). No implementation of #436 was read, nor any other part of this suite or an
earlier draft of this criterion. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #436: scope, fields, the 19 criteria, the Nov 8 amendment and its three added criteria.
- `node scripts/design-section.mjs --issue 436`: Device gate, capture and export; Decided; Engine export profile;
  Engine export profile: OMI physics. In `docs/canvas-primitives.md` also "Export: glTF" and "Check input: asset kinds".
- For surfaces only: `tests/acceptance/434/export/` (the export scenario, `receiptOf`, the fixtures' kinds),
  `tests/acceptance/1938/helpers.ts` (the `deep-show` build and `run`), and the base's export reply and plant list in
  `crates/deep-show/src/export/gltf.rs`.

## Criterion and tests

The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, white space collapsed). AC22 is the
third criterion the amendment adds, the 22nd checkbox of the issue.

| AC | ID | File | Tests (twins marked) |
|---|---|---|---|
| AC22 | `#436.9c443257` | `ac22-receipt-axes.test.ts` | (1) a 2.0 m door (`mark.box@1`, 0.9 × 2.0 × 0.04 m, standing on y = 0, front +Z) exports once with eight outputs: glTF (.glb), USD (.usda and .usdc), USDZ, 3MF, STL, OBJ and PLY. Each output's receipt row carries the written file's SHA-256 and names its `up` and `unit`. For glTF, USD, USDZ and 3MF the names equal what the file declares, read here: glTF's +Y and metres by its spec; the stage's `upAxis` and `metersPerUnit` through `/usr/bin/usdcat`; the 3MF model's `unit` (millimetre when absent) and 3MF's +Z. For STL, OBJ and PLY `declared: {up, unit}` reads `not stated` and `up` and `unit` hold the assumed values; read with them, the file's vertices span the door's 0 to 2.0 m along up within 2e-4 m, and the STL's assumed unit is mm. (2) twin `usdc_receipt_without_up`: `failed`, with a `receipt.no_up` issue naming `door.usdc`. (3) twin `stl_receipt_without_unit`: `failed`, with a `receipt.no_unit` issue naming `door.stl` |

`twins.json` lists both twins by the criterion's ID. "A receipt missing either" names two wrong programs, one missing
the up axis and one missing the unit; each drops it on a different kind of output, one whose file states it and one
whose file can't.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/door-ac22-redraft --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/door-ac22-redraft/tsconfig.json
```

The file builds `deep-show` through `../../1938/helpers.ts` into the checkout's target folder, or `$CARGO_TARGET_DIR`.
It reads USD files back with macOS's `/usr/bin/usdcat` and 3MF packages with `/usr/bin/unzip`; no runner, account or
network is needed. The suite strips `GIT_*` from its environment.

At the base all 3 tests fail and none passes (`BASE-FAILURE.txt`).

## Surfaces invented here

1. **The export call for profile outputs**: the glTF export as #434 calls it (`video: {codec: gltf}`), with
   `gltf.outputs: {name → {profile, file, format}}` as "Export: glTF" spells its `outputs`. The profiles and formats
   used: `gltf` / `glb`; `usd` / `usda` and `usdc`; `usdz` / `usdz`; `print` / `3mf` and `stl`; `obj` / `obj`;
   `ply` / `ply`. The output names are `gltf`, `usda`, `usdc`, `usdz`, `3mf`, `stl`, `obj` and `ply`.
2. **The receipt row**: `receipt.outputs.<name>` (the base's per-output row) carries `file` (the written file's
   SHA-256, as at the base), `up` (an axis, `+y`; read case-blind, a missing sign as `+`) and `unit` (a unit name:
   `m`, `cm`, `mm`, also spelled out, and 3MF's `micron`, `inch` and `foot`). For a format that declares them, both are
   the file's own. For one that can't (STL, OBJ, PLY), `up` and `unit` are the profile's assumed values, and
   `declared: {up: "not stated", unit: "not stated"}` says so beside them. So the STL's row reads `unit: "mm"` with
   `declared.unit: "not stated"`, which keeps #436's print criterion ("the STL's receipt states its unit as mm") and
   AC22 true of one row.
3. **The twins' failure**: the export reply is `outcome: "failed"` with an issue whose `code` is `receipt.no_up` or
   `receipt.no_unit` and which names the file (`door.usdc`, `door.stl`) anywhere in it. The reply's own `code` isn't
   read.
4. **The twins' names and scope**: `usdc_receipt_without_up` leaves `up` (and any `declared.up`) out of the
   USDC output's row only; `stl_receipt_without_unit` leaves `unit` and `declared.unit` out of the STL output's row
   only. Both are selected as the scenario's `planted`, like the export's own plants.
5. **The fixture**: `door-436`, a `mark.box@1` door in an `oak` material, with #434's camera.

## Readings

- "Names its up axis and unit": for a format that declares them, the receipt's names must equal the file's own
  declaration, read here independently of the writer. A USD stage with no authored `upAxis` or `metersPerUnit` is read
  at USD's fallbacks, Y and 0.01.
- "With the assumed values": the assumed values must be ones under which the file reads right, so this suite reads the
  door's height from the STL, OBJ and PLY vertices along the assumed up axis in the assumed unit. The door stands on the
  document's origin, so it spans 0 to 2.0 m there under any pivot but its bounds centre, which isn't the default.
- "Fails, naming the file": the export itself fails, as #434's export fails its round trip, rather than a later check.

## Not tested here

The other criteria of #436, among them the print criterion's own STL unit, the USD criterion's stage reading and the
door's measured height and front per profile.
