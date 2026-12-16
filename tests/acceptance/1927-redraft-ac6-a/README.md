# Acceptance tests for #1927, AC6 (`#1927.25628112`): bevel widths from a point weight, blind redraft a

Written from issue #1927 (its scope and this one criterion), the design sections it links, and base commit
`8b475f2e82` ("Merge pull request #5753 …"), by a job that saw no implementation and no other draft under
`tests/acceptance/1927*`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

What was read:

- Issue #1927: its scope (`limit: weight` with `weight: point attribute name`; "an edge is beveled where the lesser of
  its two points' values is above 0, at the width times that value, a value above 1 counting as 1") and AC6.
- `docs/canvas-primitives.md`: Modifier: bevel (the same rule, and the face-corner rule: a moved corner goes where the
  face's two edges meet once each is moved its own width into the face) and Modifier: store (`store {name, domain,
  type, field, fallback}`, `on` = all by default). `docs/technical-design.md`: Modeling steps.
- `tests/acceptance/1778/` and `tests/acceptance/440/` at the base, for the `deep-show run` scenario, the `geometry`
  call, the builder row (`positions`, `indices`, `attributes` as name → `{domain, type, values}`, one value per
  position) and scenario `planted` values. The helpers here are this folder's own, after 1778's.
- At the base, for call shapes only: `crates/deep-canvas-scene3d/src/field.rs` (a store's `field` is an expression
  over `position`, `x`, `y`, `z`, `height`, `distance` and attributes), `crates/deep-show/src/geometry.rs` (the row).

## Run them

The file builds `deep-show` in the `full` set (`cargo build --locked --bin deep-show --no-default-features --features
full`, honouring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set), once,
copies it out to a temporary folder, and fails each test if the build failed. `lane.json` runs the folder alone.

```sh
npm ci                          # once, if node_modules is missing
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/1927-redraft-ac6-a --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1927-redraft-ac6-a/tsconfig.json
```

Each test writes its scenario's evidence store into its own temporary folder and deletes it. CPU only, no timing.

## The surface under test

- `slab@1 {size: [1, 1, 1]}`, centred on x and z and standing on y = 0 (#440), so its top plane is y = 1, its bottom
  plane y = 0 and its side planes x = ±0.5 and z = ±0.5.
- `mod.store@1 {name: "wear", domain: "point", type: "f32", field}` with `field: "y"` (1 on the top four points, 0 on
  the bottom four) or `field: "0.5 + 0.5 * y"` (1 on top, 0.5 below), then `mod.bevel@1 {width: 0.1, segments: 4,
  limit: "weight", weight: "wear"}`.
- Two unbeveled twins of the stores, `bare_none` and `bare_half`, whose row's `wear` attribute must read 1 at every
  position with y = 1 and 0 or 0.5 at every position with y = 0, within 1e-12, so the fixture's weights are proven,
  not assumed.
- Planted values, each named by the brief this job received: `bevel_weight_larger` (an edge takes the larger of its two
  points' values) and `bevel_weight_unscaled` (an edge whose value is above 0 is beveled at the full width).

## Criterion to tests

| ID | Test (`bevel-weight.test.ts`) | What it asserts |
|---|---|---|
| AC6 `#1927.25628112` | `wear 1 on top and 0 below keeps 0.64 m² …` | The rule, coded in the test, gives the five numbers; the stored weights read as stated; `wear_none` keeps 0.64 m² in y = 1 and 1 m² in y = 0; `wear_half` keeps 0.64 m² in y = 1, 0.81 m² in y = 0 and 0.765 m² in each of x = ±0.5 and z = ±0.5, each within 1e-9 relative |
| AC6 `#1927.25628112` | `the planted bevel_weight_larger …` | The larger-value rule gives 0.68 m² per side plane; the run fails with a failure naming each of `wear_half`'s four side planes (`wear_half: the side plane x = 0.5 keeps …`), and each keeps 0.68 m² within 1e-9 relative |
| AC6 `#1927.25628112` | `the planted bevel_weight_unscaled …` | The unscaled rule gives 0.64 m² below; the run fails with a failure naming `wear_half: the bottom plane y = 0 keeps …`, which keeps 0.64 m² within 1e-9 relative |

## Numbers, derived from the rule

An edge's width is 0.1 × min(1, min(a, b)) where min(a, b) > 0, else 0. On the cube a plane keeps a rectangle whose
sides are 1 m less the widths of its two pairs of bounding edges:

- wear 1/0: top edges 0.1, bottom and vertical edges 0. Top (1 − 0.2)² = 0.64; bottom 1.
- wear 1/0.5: top edges 0.1, bottom edges 0.05, vertical edges min(1, 0.5) × 0.1 = 0.05. Top 0.64; bottom (1 − 0.1)²
  = 0.81; side (1 − 2 × 0.05) × (1 − 0.1 − 0.05) = 0.9 × 0.85 = 0.765.
- Larger: vertical edges max(1, 0.5) → 0.1, so each side is (1 − 0.2) × 0.85 = 0.68.
- Unscaled: every edge above 0 is 0.1, so the bottom is (1 − 0.2)² = 0.64.

## Readings where the issue and design leave a choice

- **A plane's area** is the summed area of the triangles whose three vertices lie in it within 1e-9 m, as #1778's
  AC2 reads it. The bevel's strips and corner patches leave the plane, so the plane keeps only the inset face.
- **"Naming the plane"** is a failure that starts with the item ID and says which plane and its axis value, such as
  `wear_half: the side plane z = -0.5 keeps 0.68 m², not 0.765 m² …`. The criterion's planted numbers are asserted
  too, so a planted program that fails for another reason doesn't pass for it.
- **The weights** come from a store field, since the criterion fixes the values, not how they're made; `y` is
  exactly 0 and 1 on the cube. `segments: 4` follows the issue's other cube fixtures; no area here depends on it.
- The criterion names only the top and bottom planes for wear 1/0, so its side planes aren't asserted.
