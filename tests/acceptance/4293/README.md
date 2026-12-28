# Acceptance tests for #4293: an inertia out of scale with its body raises `physics.inertia_scale`

Written first, blind, from issue #4293 (title, opening paragraph, Runs on line, Scope, five acceptance criteria and
Proof line), the design sections it links (The physics module; Body `body@1`) and base commit `f5141b71d`
(`f5141b71d`, origin/main on 2026-12-03), by a job that never saw an implementation, a diff of one, or any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule, and `node scripts/design-section.mjs --issue 4293`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/doc/dims.rs` (`inertia`), `check.rs`
  (`mass_ratios`, `MASS_RATIO`), `small.rs` (a lint's warning form), `doc.rs` (shapes, shape uses, materials),
  `crates/deep-physics-rapier/src/runner.rs` (the `check` and `bake` calls, `--planted`), `planted.rs`,
  `crates/deep-urdf/src/lib.rs`, `convert.rs`, `README.md`, `packages/jobs/import/urdf/urdf.mjs`.
- Suites for their forms: `tests/acceptance/191/helpers.ts` (the runner's builds), `2308` and `523` (a lint's
  planted names in the runner), `4290` (`importUrdf`, `twins.json`, `tsconfig.json`), `4401` (README, BASE-FAILURE).

## The surface under test

- The physics runner `deep-physics` (debug, #191's `shipped` build), its `check` call: the reply's `issues`, each
  with `code` `physics.inertia_scale`. `bake` with 240 steps: its `step_hashes` and `bodies`.
- `deep-physics --planted <name>` for the issue's two planted checks *(ours: `inertia_scale_above_zero_only` and
  `inertia_scale_own_centre`, as `lint_reads_first_shape` was #2308's)*.
- `importUrdf({from: 'urdf'}, file)` from `packages/jobs/import/urdf/urdf.mjs`, the urdf-import tool's entry, which
  loads the committed `urdf.wasm`: the report's `issues`.

How a warning is read *(ours, where the issue says only "names the body, the axis, both moments and their ratio")*:

- it names the body when its `body` is the body's ID, its `ids` hold it, or its `path` has it as a segment;
- it names the axis by `axis`: `"x"`, `"y"` or `"z"` (or 0, 1, 2), the order of `inertia: [Ixx, Iyy, Izz]`;
- `ratio` is the written moment over its shapes' moment, so 1,000 for 0.001 over 1.00 × 10⁻⁶ and 0.001 for 0.000004
  over 0.004;
- both moments are numbers among the warning's fields (or one level down), each within 1%;
- `severity` is `"warning"`. Any issue of another severity in a reply is read as a refusal of the world and fails.

## Readings where the issue leaves a choice

- The cylinder (criterion 1) is `{kind: cylinder, radius: 0.02, half_height: 0.005}`, its own axis y, as Rapier's
  cylinder; mass 0.005. Its shapes give 1.00 × 10⁻⁶ about y and 5.42 × 10⁻⁷ about x and z, so the ratios are
  1,000 on y and 1,846 on x and z, each within 1%. Exactly three warnings name the body.
- The ball (criteria 2, 3, 5) is the issue's probe: a 1 kg sphere of radius 0.1 m resting on a static box tilted 10°
  about z, friction 0.8. "Raises it with a ratio of 870" is read as three warnings, one per axis, each at 870 (and
  at 0.001), since its three moments are equal.
- Criterion 3's disc is a 1 kg cylinder of radius 0.1 m and height 10 mm, written as a ring of that height:
  `m r²` about its axis (twice the disc's `½ m r²`) and `½ m r² + m h²/12` about the others. The box is half
  `[0.1, 0.2, 0.3]`, 1 kg, written `[0.0433, 0.0333, 0.0167]`, each within 1% of its own.
- Criterion 4's compound body is a sphere of radius 0.1 m and a needle box of half `[0.001, 0.5, 0.001]`, both at the
  body's origin, 1 kg shared by volume (design: Body), with `centre_of_mass: [0, 0.49, 0]`, inside its shapes'
  bounds. It writes its shapes' moments about that point, worked in `helpers.ts` from the closed forms and the
  parallel-axis shift (about 0.2442, 0.0040, 0.2442). About their own centre the shapes give about 0.0041 on x and z,
  some 60 times less, so a check that reads them there raises the warning.
- Criterion 5's file `fixtures/puck.urdf` is one 5 g link `puck` with `ixx="0.001" iyy="0.001" izz="0.001"` over a
  collision cylinder of radius 0.02 and length 0.01; the import names its body `puck`. "Returns the warning ... naming
  the link's body": the report's `issues` hold at least one `physics.inertia_scale`, and every one names `puck`.
- "A world with no written inertia gives the same issues and bake bytes as on the merge base": two worlds, the ball
  on the slope with no `inertia` and the world `importUrdf` makes of `fixtures/plain-puck.urdf` (the puck with no
  `<inertia>`). Their `check` issues, their 240-step bake's `step_hashes` and the SHA-256 of the bake's `bodies` JSON
  equal `fixtures/base-unchanged.json`, recorded by the debug `deep-physics` built at `f5141b71d` on the base run
  (BASE-FAILURE.txt). The import of the plain puck reports no `physics.inertia_scale`. If main moves these bytes
  before the merge, that is a dispute for a redraft, not an edit here.
- The issue names a planted twin for criteria 1 and 4 only. Criterion 2 reuses the first (`twins.json`). Criteria 3
  and 5 have none named: criterion 3 and the unchanged half of criterion 5 pass on the base, as they should.

## Criteria → tests

| Criterion | File | Tests |
|---|---|---|
| AC1 `#4293.d8c7d379` cylinder: three warnings, 1.00e-6 and 5.42e-7, ratios 1,000 and 1,846 | `ac1-cylinder.test.ts` | the cylinder raises three warnings…; planted `inertia_scale_above_zero_only` raises nothing and fails the same judge |
| AC2 `#4293.268e7de0` ball: 870 and 0.001; its own raises nothing | `ac2-ball.test.ts` | the ball written with [3.48…]…; planted `inertia_scale_above_zero_only` fails the same judge |
| AC3 `#4293.10dc670f` within the factor: shell, ring, box | `ac3-within.test.ts` | the ball as a thin shell, a disc written as a ring and a box… raise nothing |
| AC4 `#4293.fb76422b` compound body read about its written centre | `ac4-compound.test.ts` | a ball and a needle with centre_of_mass [0, 0.49, 0]… raises nothing; planted `inertia_scale_own_centre` raises the warning and fails |
| AC5 `#4293.7d7c9ce3` urdf-import's report; unchanged issues and bake bytes | `ac5-import.test.ts` | urdf-import on the 5 g link… returns the warning naming `puck`; a world with no written inertia gives the merge base's issues and bake bytes |

`helpers.ts` holds the worlds, the runner call and the judges, over `../191/helpers.ts` (imported read only).
`fixtures/` holds the two URDF files and the base record. `twins.json` maps each criterion to its planted names.

## Run it

```sh
npm ci
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4293 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4293/tsconfig.json
```

Each file's prebuild runs the same `cargo build` and copies the binary out of the target folder (`CARGO_TARGET_DIR`
when set), so the folder runs alone (`lane.json`, binary). No hub, network, model, GPU or timing.

## What the implementer adds outside this folder

- `physics.inertia_scale` in the check, a warning in the `check` reply's `issues`, read as above.
- The two planted names in `deep-physics --planted`: `inertia_scale_above_zero_only` (the check reads `inertia` only
  for being above 0, so raises no `physics.inertia_scale`) and `inertia_scale_own_centre` (the shapes' moments are
  taken about their own centre, not a written `centre_of_mass`).
- The import report's `issues` holding the warning, and `packages/jobs/import/urdf/urdf.wasm` rebuilt
  (`node scripts/urdf-wasm.mjs`), since the suite loads the committed module.

No child-module wiring in any crate is needed: every test is a vitest file in this folder.
