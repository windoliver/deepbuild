# Acceptance test for #191's first criterion, redrafted blind (#6069, draft a)

Written blind from issue #191 as saved for this job, the issues whose work added fixtures to the behavior kit since
#191 (#182, #251, #924, #1786, #1931, #2238, #2239, #2240, #2241, #2242, #2243, #2306, #2307, #2308, #2309, #2310,
#2317, #2371, #2717, #4232, #4233, #4234, #4235, #4238, #4292, #4294, #4295, #4352, #4355, #4356, #4777, #5917,
#6008), the design and the base commit a952c234a0 (main). No implementation change, pull request, other draft or
`tests/acceptance/191/` was seen. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job.

## The criterion

> Rapier 0.36.1 passes every fixture on macOS arm64 and in the physics crate's wasm32 build, each within its tolerance,
> and the kit's report lists each fixture's measured value beside its answer

ID `#191.8c7c5edf`, worked as `scripts/proof-change.mjs` `criterionId` works it (from the base folder):

```sh
node -e "const t=require('fs').readFileSync('../inputs/issues/issue-191.md','utf8');const s=t.split('### Acceptance criteria')[1].split(/\n### /)[0];const m=[...s.matchAll(/^\s*- \[[ xX]\] (.+)$/gm)][0][1];console.log('#191.'+require('crypto').createHash('sha256').update(m.trim().replace(/\s+/g,' ')).digest('hex').slice(0,8))"
```

The task adds a rule to the sentence: each fixture is held to the world (gravity, step rate, substeps) that its own
issue sets for it, and #191's fixtures to what #191 sets.

## What was read

- `AGENTS.md`; `docs/canvas-primitives.md`: Physics: behavior kit (and its candidate and reference fixtures), World and
  backend `physics.world@1` (the defaults: 120 Hz, 4 substeps, gravity (0, −9.81, 0)).
- The 34 issues above, for the fixtures each adds and the world each gives them.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/kit.rs` (the `Fixture::json` and `Report::json`
  shapes, the row's fields), the fixture names in `kit/*.rs`, `crates/deep-physics-rapier/src/runner/kit.rs` (the
  `backend`, `behavior_fixtures` and `behavior_kit` calls), `runner.rs` (the `runtime` call),
  `crates/deep-physics-rapier/src/lib.rs` (the backend's ID), `scripts/physics-wasm32.mjs`, `scripts/proof-change.mjs`,
  `scripts/proof-runs.mjs` (`twinsOf`), `scripts/twins-lint.mjs`, `tests/acceptance/1832/README.md` (the line form), and
  the helpers of `tests/acceptance/2009`, `2012`, `2242` and `5917` for how the binary and wasm32 runner are built and
  called. The kit's fixture lines were read again only to write the twins' `find` lines.

## The surface under test

`deep-physics` (debug: `cargo build --locked -p deep-physics-rapier --bin deep-physics`, copied out of the target
folder), JSON lines, one reply a line: `runtime` (`backend: {name, version}`), `backend` (`backend`, `reference`),
`behavior_fixtures` (`fixtures: [{name, world, steps, track, measure, answer, tolerance, caps}]`) and `behavior_kit`
(`{ok, backend, admitted, results: [{backend, fixture, measure, answer, tolerance, caps, measured, result, what}],
verdict, target}`). wasm32: the same four calls through `node scripts/physics-wasm32.mjs`.

## The tests (`kit.test.ts`, all named `#191.8c7c5edf …`)

1. **macOS arm64.** Any other host throws `BLOCKED: …` (never a pass). The debug binary answers: `runtime` names
   `rapier3d` at `0.36.1` (`=0.36.1` accepted); `backend` is `rapier3d`, the reference; the report is `ok`, names
   `rapier3d`, runs on target `aarch64-apple-darwin`, admits it and reads verdict `pass`. Every fixture
   `behavior_fixtures` holds has exactly one row and no row names another; each row names `rapier3d`, reads `pass`,
   lists a finite `measured` beside a finite `answer`, and carries the fixture's own tolerance (relative, m, deg or
   steps). #191's own fixtures are also judged against the issue's numbers (`judge.ts` `OWN`): the answers 4.905,
   10.19, 2.010, the five bounces and five slides, 1.314 m; the slope hold within 1 mm; the hinge never past 30.5° and
   the slider never past 0.505 m; the motor within 1% of 90°/s; first contact at √(2/g) within one step and 4.429 m/s
   within 2%; the sensor entry at 0.3193 s within one step; no query probe differing; the ccd wall at 0.04975 s within
   one step; the sensor cells' enter at step 75 within one step, the placed character at step 300 and the body inside
   from the start at step 1. The world rule below is applied to the fixtures too.
2. **wasm32.** The same calls and judgments through `node scripts/physics-wasm32.mjs`, target
   `wasm32-unknown-unknown`, on any host.
3. **The world rule.** `behavior_fixtures` from the debug binary, each fixture's world held to its rule (any host).

## Which world each fixture is held to (`worlds.ts`)

A field a world leaves out reads the design's default (120 Hz, 4 substeps, (0, −9.81, 0)). "down" is (0, −9.81, 0);
"either" accepts (0, −9.81, 0) or (0, 0, 0).

| Fixtures | Issue | Gravity | Hz | Substeps | From |
|---|---|---|---|---|---|
| free_fall … ccd_wall (#191's rigid set, queries, sleep) | #191 | down | 120 | 4 | "Fixtures at g = 9.81 m/s², 120 Hz and 4 substeps"; fast body "at 120 Hz and 4 substeps" |
| `sensor/*/*` | #191 | either | 120 | 4 | "The sensor matrix at 120 Hz … with gravity_scale 0" |
| `character/slope, step, snap, jump, sliding_*, grounded_*` | #182 | down | 120 | 4 | "a 1 m jump at 120 Hz", "with gravity 9.81 m/s²"; joins #191's kit |
| `character/head_on, into_standing` | #2243 | down | 120 | 4 | "In a new fixture at 120 Hz" |
| `character/carry, rise, leave` | #924 | down | 120 | 4 | "at 120 Hz", "√(2 × 9.81 × 1)" |
| `vehicle_sag, brake, drive, turn, contacts` | #251 | down | 120 | 4 | "at 120 Hz", "√(2 × 1 ÷ 9.81)" |
| `vehicle_weight, beam, slab, platform` | #2306 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `vehicle_slope, weak_brake, sleeping_drive` | #2307 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `small_*` | #2308 | down | 480 | 4 | "at `step_rate: 480`, 4 substeps" |
| `small_stack_beside_friction_static` / `_contact_pairs` | #4233 / #4232 | down | 480 | 4 | "stacked at `step_rate: 480` … (#2308)" |
| `resting_stack` | #2309 | down | 120 | 4 | "at 120 Hz and 4 substeps" |
| `inverse_square_orbit`, `lennard_jones_rest` | #1931 | either | 120 | 1 | "at 120 Hz with gravity_scale 0"; "runs at `substeps: 1`" |
| `magnetic_gyration` | #1931 | either | 120 | 4 | "at 120 Hz with gravity_scale 0" (substeps: reading 3) |
| `curl` / `float` | #6008 | either / down | 120 | 4 | "at 120 Hz and 4 substeps"; curl "gravity_scale 0", float "With gravity on" |
| `articulated/loaded_chain, pendulum_period, hinge_limit, hinge_motor` | #2310 | down | 120 | 4 | "at 120 Hz and 4 substeps"; "hold as they do on separate ones" |
| `articulated/swing` | #2310 | 9.81 along x or z | 120 | 4 | "gravity turned square to it" |
| `frames/hinge`, `frames/slider`, `articulated/frames/hinge` | #4352 | zero | 120 | 4 | "In zero gravity"; probe "120 Hz, 4 substeps, zero gravity" |
| other `frames/*` (articulated slider, robot) | #4352 | either | 120 | 4 | reading 2 |
| `tilted_cross_coupling` | #4355 | either | 120 | 4 | "for one step at 120 Hz"; probe "zero gravity" |
| `stall_motor_*` / `stall_lift_*` | #4292 | zero / down | 120 | 4 | "With no gravity"; the lift reads m g |
| `spin_up` / `hinge_speed_crossing` / the rest | #4356 | zero / either / down | 120 | 4 | design: "with no gravity"; "turned the same way" |
| `spin_*` / `roll_*`, `sensor_rest` | #2242 | either / down | 120 | 4 | "with gravity_scale 0"; rolls under g |
| `spring_to_point`, `balloon_volume` / other soft and force | #1786 | either / down | 120 | 4 | "with gravity_scale 0"; reading 1 |
| `box_slope_*`, `bar_period*` | #2240 | down | 120 | 4 | reading 1 |
| `belt_*` | #2241 | down | 120 | 4 | reading 1 |
| `turntable` | #2317 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `coupled/*` | #5917 | down | 120 | 4 | "at 120 Hz and 4 substeps" |
| `friction_static_*` | #4233 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `contact_pair_*` | #4232 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `contact_force/*` | #4234 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `contact_friction/*` | #4294 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| `seam_*` | #2238 | down | 120 | 4 | "In a new fixture at 120 Hz and 4 substeps" |
| any other | #191 | down | 120 | 4 | the design's "Fixtures, with g = 9.81 m/s² at 120 Hz and 4 substeps" |

## Readings taken

1. **Unstated means #191's world.** Where an issue gives no gravity, rate or substeps for its fixture, the fixture is
   held to #191's (g = 9.81 m/s², 120 Hz, 4 substeps): every later fixture "joins the physics behavior kit (#191)",
   whose Fields and the design open the list with "Fixtures, with g = 9.81 m/s² at 120 Hz and 4 substeps", and #1786's
   seven are items of that same list in #191's Fields. This holds #1786's rope and tear at 4 substeps, and #4356's
   hinge and slider motor speeds and rolling ball under g.
2. **Gravity a fixture's bodies never feel.** Where the issue sets `gravity_scale 0` on its bodies (the sensor cells,
   the force laws, the curl, the free spins, the spring and the balloon) or says nothing of gravity for a joint held at
   rest (#4352's articulated slider and robot, #4355's one-step poke, #4356's crossing), the world's gravity may be
   (0, −9.81, 0) or none. Where the issue or the design says "no gravity" or "zero gravity" (#4292's spins, #4352's
   hinge, slider and compound hinge, #4356's spin-up per the design), it must be (0, 0, 0).
3. **#1931's magnetic law at 4 substeps.** #1931 requires one substep of the two position laws only, and the design
   places only the orbit "at 1 substep".
4. **Rates.** #4238's runs at 60, 240 and 480 Hz are its own criterion's (`behavior_kit` with `rates`); this test calls
   `behavior_kit` without `rates`, so its `ccd_bounce` fixture, held only at those rates, is not read here. #2239,
   #2371, #2717, #4235, #4295 and #4777 name no kit fixture; any fixture none of the rules names falls to the last row.
5. **Fixture names** are the base kit's (the issues name few of them); #191's own named fixtures must be in the report.
6. The world rule is applied in all three tests, so a twin fails each of them on the host it can run on.

## Twins (`twins.json`, line form)

| Twin | Wrong program | Fails at |
|---|---|---|
| `free-fall-gravity-980` | `free_fall`'s world gets gravity (0, −9.8, 0); its 4.90 m still passes 1% of 4.905 m | the world rule's `expect(failures, …).toEqual([])`: "free_fall, held to the world #191 sets: gravity is [0,-9.8,0], not (0, −9.81, 0)" (test 3; the same line in tests 1 and 2's lists) |
| `small-things-at-240-hz` | the small world steps at 240 Hz, not #2308's 480 | test 3: "small_stack, held to the world #2308 sets: step_rate is 240, not 480 Hz" (and each small fixture); tests 1 and 2 also list it, and any small row its refusal or slower step fails |
| `resting-stack-8-substeps` | `resting_stack` at 8 substeps | test 3: "resting_stack, held to the world #2309 sets: substeps is 8, not 4" (and in tests 1 and 2) |

Each builds (the edits keep `json!` and `HZ` in use) and fails at an assertion, not at setup.

## How to run

From the checkout root, on the reference Mac for test 1 (on another host test 1 reads BLOCKED):

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/191-redraft-6069-a --no-file-parallelism --testTimeout=3600000
```

## What was not run

Only `tsc -p tests/acceptance/191-redraft-6069-a/tsconfig.json` (clean) and the twins' JSON parse. No cargo build,
no vitest, no kit run, no wasm32 build, no twin laid; whether the base passes is for the job that runs these.
