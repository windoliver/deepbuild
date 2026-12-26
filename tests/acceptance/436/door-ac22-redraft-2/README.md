# Blind redraft for #436, part "door-ac22-redraft-2": each receipt's up axis and unit

Written blind by a job that saw only issue #436, the design sections it links, the base commit `874ba19346` and the
coordinator's briefs. No implementation and no earlier draft of this criterion was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## The criterion

AC22, `#436.9c443257` (the ID is the first 8 hex digits of the SHA-256 of its text, as `scripts/proof-change.mjs`
computes it):

> Each output's receipt names its up axis and unit, or "not stated" with the assumed values, for glTF, USD, USDZ, 3MF, STL, OBJ and PLY. A receipt missing either fails, naming the file.

| Test (`ac22-stated.test.ts`) | What it holds |
|---|---|
| the receipts name what the files declare, or "not stated" with the assumed values | one export of a 0.2 x 0.5 x 0.3 m block writes all eight files; every row passes the judge below |
| twin `receipt_omits_up_axis` | the receipt's rows leave out `up`: the judge fails, naming `block.glb` and `block.stl` and the up axis |
| twin `receipt_omits_unit` | the receipt's rows leave out `unit`: the judge fails, naming `block.glb` and `block.stl` and the unit |

## Where each expected value comes from

| File | Can it declare them? | Expected |
|---|---|---|
| `.glb` | yes, by its specification (glTF 2.0, "Coordinate System and Units": +Y up, metres) | `up` Y, `unit` m |
| `.usda`, `.usdc`, `.usdz` | yes, in the stage's `upAxis` and `metersPerUnit` | what macOS's `/usr/bin/usdcat` prints from the written file |
| `.3mf` | yes: the unit in the model's `unit` attribute (millimeter when left out), the axis by its specification (3MF Core, "Coordinate Space": z to the top of the output field) | `up` Z, `unit` as the written model says |
| `.stl`, `.obj`, `.ply` | no (the issue names these three) | both fields `{file: "not stated", assumed}`, where the assumed axis and unit, applied to the vertices in the written file, stand the block 0.5 m tall within 1e-4 relative |

The block's three sides differ, and no two are a power of ten apart, so a wrong assumed axis or unit gives another height.

## Surfaces invented here

1. **The profile outputs' call**: `gltf.outputs.<name>: {profile, format?, file}` with `format: usda | usdc` for the `usd`
   profile and `format: 3mf | stl` for `print`; `usdz`, `obj` and `ply` take no format. Output names (`plain`,
   `stage_text`, `slicer`, ...) are the caller's.
2. **The twins' names**, `receipt_omits_up_axis` and `receipt_omits_unit`, selected by the scenario's `planted` as #434's
   are. Each leaves its field out of every output's row.
3. From the coordinator's briefs, not invented here: the profile names, and a row's `up` and `unit` as words or as
   `{file: "not stated", assumed: <word>}`.

## Readings

- **Axis and unit words** are compared without case, with or without a leading `+` on the axis, and with a unit's long
  and short names (m, meter, metre; cm; mm; plurals).
- **"A receipt missing either fails"** doesn't say who fails it. The twin tests take either: the export answers `failed`
  with an issue for each file, or it answers `exported` and this suite's judge fails the receipt. Both must name each
  file and the missing field. A build that doesn't know the twin, or that writes a full receipt under it, fails the test.
- **The assumed values are the profile's.** They are held to the written vertices, not to the profile's row in
  `deep_kinds`, since a value that is wrong for the file is the defect the issue describes.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/436/door-ac22-redraft-2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/436/door-ac22-redraft-2/tsconfig.json
```

It builds `deep-show` through `../../1938/helpers.ts` and takes the export call, scene and receipt readers from
`../../434/export/helpers.ts`, both read only. It needs macOS's `usdcat` and `unzip`; without one the test says `BLOCKED`.

The suite has not run yet, at the base or anywhere: no test grant came within 60 minutes (`BASE-FAILURE.txt`). It
type-checks. Run it at the base before citing it; all 3 tests must fail there.
