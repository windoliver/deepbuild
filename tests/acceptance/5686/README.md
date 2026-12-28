# Acceptance tests for #5686: the status-distance check runs a look's pinned color transform

Written blind, from issue #5686 (scope and four acceptance criteria), the design and base commit `b140150ddc`, by a
job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

What was read:

- `docs/canvas-primitives.md`: Look `look@1` (the grade, `color_transform`), the status-color rule, Status binding,
  Status guard. The issue links no section, so `scripts/design-section.mjs` prints none.
- At the base, for call shapes and the surfaces' facts: `tests/acceptance/3968/`, `464/`, `418/`, `1719/` and `169/`;
  `crates/deep-gpu-layer/src/status.rs`, `crates/deep-show/src/scene3d/look.rs`,
  `crates/deep-canvas-marks/src/{look,finish,color_transform}.rs`.

## Run them

```sh
scripts/lease npm ci                         # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5686 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5686/tsconfig.json
```

`view3d.test.ts` builds `deep-gpu` and `still.test.ts` `deep-show` (#464's `useBins`). Off macOS a test fails
`INCONCLUSIVE:`; a missing call, status report, legend, frame, still or planted program fails `BLOCKED:`.

## The surface under test

| Surface | What this suite sends | What it reads back | Criteria |
|---|---|---|---|
| `deep-gpu run`, `view3d` | #3968's call: the film, the look pinning a LUT, `assets`, `states`, `targets: ["final"]`, `capture: [0]` | the refusal's `code`, `role`, `state` and `graded`; or `frames[0].final`, and `status.legend[].label` | AC1, AC3, AC4 |
| `deep-show run`, `deep_show` | a scene that binds status to a verdict in the scenario's `record`, its look by asset, look and LUT in the evidence store, `include: ["issues", "pixels"]` | every `code` in the reply, and `snapshots` | AC2 |

Planted program: `status_check_skips_transform` (`deep-gpu run --planted`), whose check runs the grade alone. It draws
the look AC1 refuses. Without it built `deep-gpu` exits 2 on the name and the twin test reads `BLOCKED:`.

## Fixtures (`helpers.ts`)

Each LUT is a 33³ cube, and the suite first runs it through #3968's f64 tetrahedral reference at every role the scene
uses, so it does what its test needs and nothing else:

- **Moves one role** (`movesOnto`): identity, but within 0.12 (linear RGB) of one role's color it is the `running`
  color. That role lands on `running` exactly; every other role stays more than 0.12 in OKLab from every status color.
  The verdict in the record is `fail`, so the state named can only come from the check.
- **Keeps every role clear** (`SLIGHT`): `0.012 + 0.97x`, every role more than 0.12 from every status color.
- **Lifts the ground** (`LIFTED`): `0.8 + 0.15x`, a near-black ground drawn near white, every role clear.
- **The grade** (`gradeOnto`): the CDL slope that takes `sand` onto `running`, the same move the LUT makes.

`view3d` draws #464's `film3d` under #3968's `filmLook`. `deep-show` draws a lamp and a block on a floor under a look on a
paper ground, on which every status color keeps its own contrast.

## Criteria to tests

| Criterion | Test (file) | What it asserts |
|---|---|---|
| AC1 `#5686.e36a3f8b` | `view3d.test.ts`, first | the bound film under the LUT that moves the lamp answers `status_distance`, `role: "lamp"`, `state: "running"`, `graded` within 1 code value of `#0063b8`; the unbound film draws in the same look; the bound film draws under `SLIGHT` |
| AC2 `#5686.c719700d` | `still.test.ts` | three bound documents in one run: under `SLIGHT` a still and no `status_distance`; under the LUT, and under the grade, that moves `sand` onto `running`, `status_distance` and no still |
| AC3 `#5686.ed986887` | `view3d.test.ts`, second | under `LIFTED`, the most common color around each legend label is the ground as drawn, and is light; the label's best-contrasting pixel keeps 4.5:1 against it |
| AC4 `#5686.0b50d860` | `view3d.test.ts`, third | AC1's check under the planted program fails because `view3d` draws the film |

## Readings where the issue leaves a choice

- **Where `deep_show` says it**: the issue gives no field, so the code counts anywhere in the reply, with no snapshot
  beside it. The role and state are asked of `view3d` alone, as the Scope does.
- **"Moves a role the same distance"**: the grade and the LUT take the same role onto the same color. The grade moves
  other roles too, so the test doesn't say which role is named.
- **"The words keep 4.5:1"** is read from pixels: letter edges blend, so the pixel of most contrast stands for the
  words' ink. It can only understate the ink's contrast.

Not tested, because no criterion asks: the app's live canvas, which the Scope names as running the same check; named
looks in regions; and a role an adjustment moves.
