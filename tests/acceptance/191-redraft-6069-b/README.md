# Blind redraft (b) of #191's first criterion, for #6069

Written by a blind drafting job from the issues, the design and the base commit only (main at a952c234a0, exported
without git). No implementation change, pull request or other draft was read.

## The criterion

> Rapier 0.36.1 passes every fixture on macOS arm64 and in the physics crate's wasm32 build, each within its
> tolerance, and the kit's report lists each fixture's measured value beside its answer

ID `#191.8c7c5edf`, computed as `scripts/proof-change.mjs` (`criterionId`) does, from `base/`:

```
node -e 'const {createHash}=require("crypto");const t=require("fs").readFileSync("../inputs/issues/issue-191.md","utf8");const s=t.split("### Acceptance criteria")[1].split(/\n### /)[0];const m=[...s.matchAll(/^\s*- \[[ xX]\] (.+)$/gm)][0][1];console.log("#191."+createHash("sha256").update(m.trim().replace(/\s+/g," ")).digest("hex").slice(0,8))'
```

## What I read

- `AGENTS.md`; `docs/technical-design.md` (Behavior kit); `docs/canvas-primitives.md` (Physics: behavior kit, and
  Behavior kit: candidate and reference fixtures).
- Issue #191, and the issues whose work added fixtures since: #182, #251, #924, #1786, #1931, #2238, #2239, #2240,
  #2241, #2242, #2243, #2306, #2307, #2308, #2309, #2310, #2317, #2371, #2717, #4232, #4233, #4234, #4235, #4238,
  #4292, #4294, #4295, #4352, #4355, #4356, #4777, #5917, #6008.
- For surfaces only: `crates/deep-canvas-physics/src/kit.rs` and `kit/*.rs` (fixture names, the fixture and report
  JSON, which world keys a fixture carries), `crates/deep-physics-rapier/src/runner/kit.rs` and `runner.rs` (the
  `runtime`, `backend`, `behavior_fixtures` and `behavior_kit` calls), `crates/deep-physics-rapier/Cargo.toml`,
  `crates/deep-canvas-physics/src/doc.rs` (the defaults of `step_rate`, `substeps`, `gravity`), `scripts/physics-wasm32.mjs`,
  and the suites `tests/acceptance/2009`, `2010`, `2012`, `2242`, `2308` (how deep-physics and the wasm32 module are
  built and called), `1832/README.md` and `scripts/twins-lint.mjs` (the line twin form), `scripts/lanes.mjs` (lane.json).

I read the kit's source to learn the fixtures' names and how the kit writes its worlds. That source also shows the
worlds the kit uses, so my readings below may lean toward them; each says which issue sentence it rests on.

## Files

| File | What |
|---|---|
| `criteria.ts` | the criterion's ID and text |
| `worlds.ts` | the world held for each fixture of the kit, with its issue and the sentence it comes from |
| `judge.ts` | the judges: the world rule, #191's own answers and tolerances, the report's rows; no process |
| `helpers.ts` | builds `deep-physics` (`cargo build --locked --bin deep-physics`, debug, default features), runs it, and runs `node scripts/physics-wasm32.mjs` |
| `mac-arm64.test.ts` | the kit on the debug binary on macOS arm64 |
| `wasm32.test.ts` | the kit in the physics crate's wasm32 build |
| `twins.json`, `twins/*/lines.json` | the planted twins, line form |
| `lane.json` | runs alone: both files start cargo |

## What each test asserts

Each test sends four calls to one program, `runtime`, `backend`, `behavior_fixtures` and `behavior_kit`, and fails
with the list of every failure it finds:

1. `runtime` names the build's backend `rapier3d` at version `0.36.1`; `backend` names `rapier3d` as the reference.
2. The world rule (below) over every fixture `behavior_fixtures` hands over; every fixture name the table lists is in
   the kit, none twice, and a fixture the table doesn't list fails (no issue read here holds its world).
3. #191's own fixtures carry #191's answers and tolerances, to the digits #191 prints: free fall 4.905 m within 1%,
   projectile 10.19 m within 1%, pendulum 2.010 s within 1%, the five bounces and five slides within 3%, the slope's
   hold (0 within 1 mm) and slide (1.314 m within 3%), the hinge limit never past 30.5° and the slider never past
   0.505 m (answer plus tolerance), the hinge motor 90°/s within 1%, first contact 0.4515 s within one step at 4.429 m/s
   within 2%, the sensor entry 0.3193 s within one step, sleep within the world's sleep time plus 2 steps, sleep off
   never (0 exactly), queries exactly the scan (0 differing), the fast body's contact 0.04975 s within one step, and
   each sensor cell's enter at step 75 within one step, the placed character's at step 300 and the body inside's at
   step 1, exactly.
4. The report: `ok`, backend `rapier3d`, admitted, verdict `pass`, the target (`aarch64-apple-darwin` or
   `wasm32-unknown-unknown`), one row per fixture; each row `pass` (an `excluded_by_caps` row fails), names
   `rapier3d`, lists a finite `measured` and a finite `answer`, the answer is the fixture's (see `tear` below), the
   tolerance and measure are the fixture's; and the suite checks the measured value against the answer and tolerance
   itself: two-sided, except the bounds the issues word as bounds (`hinge_limit`, `slider_limit`,
   `articulated/hinge_limit`, `sleep`, `small_edge`: never past; `box_slope_33`: past). A tolerance in steps on a
   time (a measure the kit names in seconds, ending `, s`) is that many steps of the fixture's own rate.

Each row is printed as `target: fixture: result, measured X beside answer Y within {tolerance}`, the report's list.

The macOS arm64 test throws `BLOCKED: ...` on any host but macOS arm64, so it fails there and never passes
(invariant 2). The wasm32 test runs on any host. A build that fails, a program that exits non-zero or answers fewer
lines than calls fails at the `run.problem` assertion; a run past 55 minutes throws `INCONCLUSIVE`. The two tests share
nothing; either can run first or alone.

## The worlds held

Each fixture is held to gravity, `step_rate` and `substeps` as its own issue sets them. A field the world leaves out is
read at the document's default (120 Hz, 4 substeps, (0, −9.81, 0), `doc.rs`). Gravity is held one of three ways:
**down** is exactly (0, −9.81, 0); **off** is no gravity on the fixture's bodies, either a world gravity of zero, or
(0, −9.81, 0) with every dynamic body at `gravity_scale: 0` and no soft body (an issue writing "gravity_scale 0" and one
writing "no gravity" both mean nothing pulls the body); **size** is 9.81 m/s² in any direction.

| Fixtures | Issue | Gravity, Hz, substeps | Sentence |
|---|---|---|---|
| free_fall … ccd_wall (25), the 15 `sensor/*/*` cells | #191 | down, 120, 4 | "Fixtures, with g = 9.81 m/s² at 120 Hz and 4 substeps"; "The sensor matrix at 120 Hz" |
| resting_stack | #2309 | down, 120, 4 | "Five 1 m cubes stacked at 120 Hz and 4 substeps" |
| belt_level, belt_turned, belt_reversed, belt_tilted | #2241 | down, 120, 4 | reading A |
| small_stack, small_bounce, small_slide, small_edge, small_dominoes | #2308 | down, 480, 4 | "at `step_rate: 480`, 4 substeps" |
| small_stack_beside_friction_static / friction_static_rest, _launch, _slope_30, _slope_33 | #4233 | down, 480, 4 / down, 120, 4 | "stacked at `step_rate: 480` … (#2308)" / "In a new fixture at 120 Hz and 4 substeps" |
| small_stack_beside_contact_pairs / contact_pair_slide_{a,b,c}_f, _bounce_a_f, _no_bounce_a_f | #4232 | down, 480, 4 / down, 120, 4 | as #4233 |
| turntable | #2317 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps" |
| roll_sphere, roll_cylinder, roll_hoop_inertia, sensor_rest / spin_long_axis, spin_tumble_size, spin_tumble_turn | #2242 | down, 120, 4 / off, 120, 4 | reading A / "Free spin: with gravity_scale 0" |
| character/slope, step, snap, jump, grounded_0.04, grounded_0.07, sliding_30, sliding_50 | #182 | down, 120, 4 | "at 120 Hz", "with gravity 9.81 m/s²"; substeps reading A |
| character/head_on, into_standing | #2243 | down, 120, 4 | "In a new fixture at 120 Hz"; reading A |
| character/carry, rise, leave | #924 | down, 120, 4 | "at 120 Hz", "√(2 × 9.81 × 1)"; reading A |
| vehicle_sag, brake, drive, turn, contacts | #251 | down, 120, 4 | "set down on level ground at 120 Hz"; reading A |
| vehicle_weight, beam, slab, platform | #2306 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps" |
| vehicle_slope, weak_brake, sleeping_drive | #2307 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps with sleep off" |
| box_slope_20, _33, _33_centre, _45_centre, bar_period, bar_period_centre | #2240 | down, 120, 4 | reading A |
| tilted_cross_coupling | #4355 | off, 120, 4 | "(120 Hz, zero gravity)"; substeps reading A |
| articulated/loaded_chain; articulated/pendulum_period, hinge_limit, hinge_motor | #2310 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps"; "the kit's fixtures hold as they do on separate ones" |
| articulated/swing | #2310 | size, 120, 4 | "gravity turned square to it", √(2 × 9.81 × 1.05) |
| coupled/pulley_2_1, _5_1, _20_1, gear_pair_2_1, rack_pinion | #5917 | down, 120, 4 | "at 120 Hz and 4 substeps" |
| frames/hinge, frames/slider, articulated/frames/hinge, /slider, /robot | #4352 | down, 120, 4 | reading B |
| inverse_square_orbit | #1931 | off, 120, 1 | "at 120 Hz and 1 substep", "with gravity_scale 0" |
| magnetic_gyration | #1931 | off, 120, 4 | "at 120 Hz with gravity_scale 0"; reading C |
| lennard_jones_rest | #1931 | off, 120, 1 | "the two laws that depend on position require one substep" |
| curl / float | #6008 | off / down, 120, 4 | "at 120 Hz and 4 substeps", "gravity_scale 0" / "With gravity on" |
| contact_force/* (9) | #4234 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps" |
| contact_friction/* (15), articulated/contact_friction/linked | #4294 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps" |
| spin_up, hinge_speed_crossing | #4356 | off, 120, 4 | reading D |
| rolling_without_slipping, hinge_motor_speed, slider_motor_speed, their articulated twins | #4356 | down, 120, 4 | reading A |
| stall_motor_spin_up, _no_load, _heavy_spin_up, _heavy_no_load / stall_lift_{1,2,3}kg | #4292 | off / down, 120, 4 | "With no gravity" / "2 × (1 − m g ÷ 40)" |
| rope_sag | #1786 | down, 120, not held | reading E |
| spring_to_point | #1786 | off, 120, not held | "with gravity_scale 0"; reading E |
| balloon_volume | #1786 | off, 120, 4 | "Balloon: … gravity_scale 0" |
| linear_drag, buoyancy, soft_volume, tear | #1786 | down, 120, 4 | reading E |
| seam_slide_tiles, _mesh, _heightfield, seam_raised_tile | #2238 | down, 120, 4 | "In a new fixture at 120 Hz and 4 substeps" |
| ccd/bounce_min (only if the plain kit holds it) | #4238 | down, 120, 4 | "the kit's worlds run at 120 Hz and 4 substeps" |

#2239, #2371, #2717, #4235, #4295 and #4777 add no fixture to the kit's list (#2239's "new fixture" is a bake and
an expansion, not a kit fixture; #4295's readings are bakes).

## Readings I took

- **A. An issue silent on a field.** The kit's fixtures sit under #191's "Fixtures, with g = 9.81 m/s² at 120 Hz and 4
  substeps", and the design keeps every later fixture under that same heading, naming its exceptions (small things at
  480 Hz, force laws with gravity_scale 0, the orbit at 1 substep, speeds and stall motors with no gravity, the swing's
  gravity square to it). So a field an issue doesn't set is #191's: 9.81 down, 120 Hz, 4 substeps.
- **B. #4352.** Its criteria are bakes "in zero gravity" with 0.01° bounds over 1 s; its kit fixtures (0.1° over 2 s,
  and a slider that falls to its 0.5 m limit) aren't those bakes, and its scope line gives them no world. Reading A:
  9.81 down. This is the reading I'm least sure of after E.
- **C. The gyration's substeps.** #1931 requires one substep only of "the two laws that depend on position"; the
  magnetic law isn't one, so 4 (reading A).
- **D. #4356's spin and crossing.** The issue sets no world; the design's line for them says "with no gravity" and
  "that ball on a hinge through its centre, turned the same way", so off.
- **E. #1786's substeps.** #1786 sets the bodies, laws and read times and no rate, gravity or substeps; its fixtures are
  #191's own first-candidate items, listed under #191's heading, so 120 Hz and 9.81 down (off where #1786 writes
  gravity_scale 0). For the substeps I hold 4 except on the rope and the spring, which I leave unheld: the rope is "at
  high stretch stiffness", and a stiffness bounds the substeps (a soft body's stiffness above (rate × substeps) ÷ 4 is
  refused at check, #2309's rule), so its issue leaves them to the stiffness; and the spring's position law, held over
  the substeps as #1931 sets every force, gains energy at 4 (#1786's fifth criterion), so its issue's world can't be read
  as fixing 4. Both are still held to 120 Hz and their gravity.
- **F. Which kit.** "Every fixture" is the kit as `behavior_kit` runs it, at each fixture's own world. #4238's rate runs
  (`{rates}`, which add `ccd/bounce_min`) are #4238's own criteria, which let a fixture miss at a declared rate, so they
  aren't run here; `ccd/bounce_min` is held only if the plain kit ever lists it.
- **G. The tear's answer.** #1786 defines it as the step the kit measures an edge past 1.25 × its rest length, which the
  kit writes into the row; the row's answer is held to be a finite number and the measured step within one step of it,
  not to the fixture data's placeholder.
- **H. Rapier 0.36.1.** Held through the program's own `runtime` reply (`backend {name, version}`), on a `--locked`
  build.
- **I. Fixtures no issue adds.** A fixture the table doesn't name fails, rather than passing unheld; a later issue that
  adds one needs a row here.

## Planted twins

Each is a line twin of the kit's Rust source; each builds, and each should fail both tests at the
`expect(failures, ...).toEqual([])` assertion (on a host that isn't macOS arm64 the macOS test fails at `BLOCKED`
before it, so the wasm32 test carries the twin there).

| Twin | Change | Failure lines it should print |
|---|---|---|
| `small_rate_240` | `kit/small.rs`: `const HZ: f64 = 480.0;` → `240.0` | `small_stack (#2308; ...): step_rate 240, where its issue sets 480 Hz`, the same for the other six small fixtures; and, as `contact_hz: 240` is past (240 × 4) ÷ 6 = 160 at 240 Hz, the kit's rows read `fail` (`...: reads fail, not pass: ...`) |
| `tilted_falls` | `kit/tilted.rs`: `"gravity": [0, 0, 0],` → `[0, -9.81, 0]` | `tilted_cross_coupling (#4355; ...): gravity [0,-9.81,0] pulls its bodies, where its issue sets none on them (no gravity, or gravity_scale 0)`; the kit itself likely still passes it, as one step's spin doesn't feel gravity |
| `free_fall_8_substeps` | `kit/fixtures.rs`: the free fall's world gains `"substeps": 8` | `free_fall (#191; ...): substeps 8, where its issue sets 4`; the kit itself likely still passes it within 1% |

## How to run

From the checkout root:

```
node node_modules/vitest/vitest.mjs run --root tests/acceptance/191-redraft-6069-b --no-file-parallelism --testTimeout=3600000
```

The macOS test needs a macOS arm64 host with cargo; the wasm32 test needs cargo with the `wasm32-unknown-unknown`
target the checkout's `rust-toolchain.toml` pins. Both build (debug), so they run alone (`lane.json`).

## What I did not run

Nothing but `node node_modules/typescript/bin/tsc -p tests/acceptance/191-redraft-6069-b/tsconfig.json` (clean), the
ID's hash, a node check that each twin's `find` lines match exactly once at the base, and the judges in `judge.ts` on
made-up fixture lists (no vitest, no program). No cargo, no build, no vitest, no kit run on either target, no twin run:
whether the base passes, and whether each twin fails as said, is for the job that runs this on the Mac and on Linux.
