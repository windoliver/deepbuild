# Acceptance tests for #1927, AC6 (`#1927.25628112`): bevel widths from a stored point weight

A blind redraft of one criterion, written from issue #1927, the design and base commit `8b475f2e82` ("Merge pull
request #5753 …") by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- Issue #1927: its scope (`limit: … | weight` with `weight: point attribute name`; an edge beveled where the lesser
  of its two points' values is above 0, at the width times that value, a value above 1 counting as 1) and AC6.
- `docs/canvas-primitives.md`: Modifier: bevel, Modifier: store, Attribute and field, Modifier;
  `docs/technical-design.md`: Modeling steps.
- `tests/acceptance/1778/` and `tests/acceptance/440/` at the base: the `deep-show run` scenario, the `geometry`
  call and its rows, scenario `planted` values, and #1778's plane-area reading (AC2).
- At the base, for call shapes only: `crates/deep-show/src/{geometry,main}.rs` and
  `crates/deep-canvas-scene3d/src/{stack,field,builders}.rs` (`mod.store@1 {name, domain, type, field}`, whose field
  reads `y`, a point's height in item metres, and takes arithmetic such as `0.5 + 0.5 * y`).

## Run it

The file builds `deep-show` in the `full` set (`cargo build --locked --bin deep-show --no-default-features
--features full`, honouring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless
set) once, copies it into a temporary folder and fails each test if the build failed. So the folder runs alone;
`lane.json` says so.

```sh
npm ci                          # once, if node_modules is missing
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/1927-redraft-ac6-b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1927-redraft-ac6-b/tsconfig.json
```

CPU only, no GPU and no time budget. Node built-ins and vitest only; nothing is imported from another folder.

## The surface under test

- Two `slab@1 {size: [1, 1, 1]}` items (centred on x and z, standing on y = 0, #440), each with
  `mod.store@1 {name: "wear", domain: "point", type: "f32", field}` then `mod.bevel@1 {width: 0.1, limit: "weight",
  weight: "wear"}`. `wear_top` stores `field: "y"` (1 on the top four points, 0 on the bottom four); `wear_half`
  stores `field: "0.5 + 0.5 * y"` (1 on top, 0.5 below). `segments` and `shape` take their defaults; the criterion
  names neither.
- One `deep_show` call (presented, no error issue) and one `geometry` call reading both rows' `positions` and
  `indices`.
- Planted values (the issue's implementation names them): `bevel_weight_larger` (an edge takes the larger of its
  two points' values) and `bevel_weight_unscaled` (an edge whose value is above 0 bevels at the full width).

## Criterion to tests

`bevel-weight.test.ts`, three tests, each named `AC6 #1927.25628112 …`:

| Test | Asserts |
|---|---|
| the weighted bevels | `wear_top`: 0.64 m² in the top plane y = 1, 1 m² in the bottom plane y = 0; `wear_half`: 0.64 m² top, 0.81 m² bottom, 0.765 m² in each side plane x = ±0.5, z = ±0.5; each within 1e-9 relative |
| `bevel_weight_larger` | the reference gives 0.68 m² per side plane; the run fails naming `wear_half: the side plane x = 0.5 keeps` (and x = -0.5, z = 0.5, z = -0.5) and `not 0.765 m²` |
| `bevel_weight_unscaled` | the reference gives 0.64 m² below; the run fails naming `wear_half: the bottom plane y = 0 keeps` and `not 0.81 m²` |

Each expected area comes from the rule in the test, not typed in: the cube's 12 edges each take
0.1 × min(value, 1) of the lesser (or, planted, larger) of their two points' wear, 0 where that is not above 0, and a
face keeps (1 − its two edges along one axis' widths) × (1 − the other two's). So wear 1/0 gives (1 − 0.2)² = 0.64
on top and 1 below; wear 1/0.5 gives top 0.64, bottom (1 − 0.1)² = 0.81 and sides (1 − 0.1 − 0.05) × (1 − 0.05 −
0.05) = 0.765; larger makes the vertical edges 0.1 wide, so sides (0.85) × (0.8) = 0.68; unscaled makes every edge
0.1 wide, so the bottom keeps 0.64. The test asserts each against the criterion's number before it builds.

## Readings where the issue leaves a choice

- **A plane keeps** the summed area of the triangles whose three vertices lie within 1e-9 m of it (#1778's AC2
  reading). Bevel strips and corner patches are round or slanted and lie in no plane.
- **The side planes** are x = ±0.5 and z = ±0.5. The criterion states side areas only for wear 1/0.5, so the
  wear 1/0 cube's sides are not asserted.
- **The planted runs** carry both cubes; with wear 1/0 neither wrong program changes the top or bottom plane (an
  edge with a 0 end keeps a larger value of 1 only on the vertical edges, which bound no top or bottom face), so each
  fails on `wear_half`'s planes, as the criterion's numbers say.
- **"Naming the plane"** is a failure that names the item, the plane, its axis value, the area it keeps and the
  area it should.
