# Acceptance tests for #5985, part "grip": the lockup, the slide, the handbrake turn and the ice floor

Written first, blind, from issue #5985 as of December 20, 2026 (its opening, Scope, Fields, criteria 1 to 4, Proof
line), the design sections it links (`node scripts/design-section.mjs --issue 5985`) and base commit `ee0024e7c9`
("Merge pull request #6183 …"), by a job that never saw an implementation; none existed, and no other worktree, branch
or pull request was read. Another blind job writes the rest of the issue's criteria in `../` beside this folder. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| File | Criterion | Tests |
|---|---|---|
| `ac1-lockup.test.ts` | 1 `#5985.ee9c4561` | the 20,000 N lockup; the 4,000 N brake; twin `brake_unlimited_by_tyre` |
| `ac2-slide-and-circle.test.ts` | 2 `#5985.7cce00bd` | the sideways slide; the rear axle's slip angle on the circle; twins `tyre_holds_peak_past_it`, `tyre_grips_at_peak_any_slip` |
| `ac3-handbrake-turn.test.ts` | 3 `#5985.eb22aacf` | the handbrake turn; the same force as `brake` on all four; twin `handbrake_on_every_braking_wheel` |
| `ac4-ice-floor.test.ts` | 4 `#5985.10edfc41` | the lockups on friction 0.1 and on friction 1; twin `tyre_grip_ignores_ground` |

## What was read

- The issue, live (`gh issue view 5985`); criterion IDs as `scripts/proof-change.mjs` computes them.
- The design: Body `body@1`: vehicle; Contact material; World and backend `physics.world@1`; Input track entries;
  Physics output; Physics: behavior kit; technical design's Vehicle body.
- At the base, for spelling only: `tests/acceptance/251/`, `2306/`, `2307/` and `4295/` (READMEs, helpers, twins);
  `191/helpers.ts`; `crates/deep-physics-rapier/src/runner/vehicle.rs` (the planted list, a bake's `vehicles`),
  `inputs.rs` (`launch`), `vehicle.rs` (a wheel's contact rows); `crates/deep-canvas-physics/src/kit/vehicles.rs` (the
  kit's car), `doc/vehicle.rs`, `backend.rs` (`VehicleState`, `WheelState`).

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo build --locked -p deep-physics-rapier --bin deep-physics
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5985/grip \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5985/grip/tsconfig.json
```

Each file brings #191's `shipped` build (`cargo build --locked -p deep-physics-rapier --bin deep-physics`) up to date
once and runs a copy of it; the build above makes that a copy. Each test bakes one or two worlds of at most 1,920 steps.
Nothing is timed, so no reading depends on the machine's load.

## The fixture car

The issue's: the behavior kit's chassis (a box of half extents 0.9 × 0.25 × 2.0 m, 1,000 kg, sleep off) on four wheels
`fl`, `fr`, `rl`, `rr` at (±0.8, 0, ±1.25) in its frame, the corners of a 2.5 m wheelbase and a 1.6 m track centred
under its centre of mass, heading +Z, axle X (left is +X). Each wheel: radius 0.3 m, suspension `{rest, travel: 0.2,
hz: 2, damping_ratio: 0.3}`, `grip: 1`, `tyre: {slide: 0.8}`, `contact_material: tyre`; the front pair steers, the rear
pair drives, all brake (the default). `rest` is 0.5 − 0.3 + g ÷ (2π × 2)² = 0.2621 m, so with the mounts at the
chassis's centre its centre of mass, the box's centre, is 0.5 m above the floor once settled; it is set down there. At
120 Hz and 4 substeps (#2009's world defaults).

The floor is the static body `ground`, one box shape (half extents 200 × 0.5 × 200 m, top at y = 0): shape `road` of
material `tarmac`, with the world's `contact_pairs` row `{between: [tyre, tarmac], friction: 1}`; or, for criterion 4,
shape `ice_sheet` of material `ice` with the row `{between: [tyre, ice], friction: 0.1}`. The materials' own
frictions (tyre 0.5, tarmac 0.5, ice 0.05) combine to neither, so only the row gives the floor's friction.

Every run sets the car down at rest and launches it at step 60 (0.5 s). A run along the heading launches it again, at
the same speed, at step 120 (1 s), and stamps its brake, handbrake or steer at that step: whatever a launch does to a
wheel's spin, on friction 1 the wheels have had 0.5 s to spin up by then, so the car is at the criterion's speed with
its wheels rolling. On friction 0.1 they may still be spinning up, which a lockup doesn't read. Distances are measured on the ground plane from the state after step 120 (step 60 for the sideways launch)
to the farthest the car's centre gets.

## Surfaces invented here *(ours)*

- **A wheel's spin rate** is the bake's `vehicles.kart[j].wheels[]` entry `spin_rate`, the base's field (#251's
  README), kept for a wheel with `tyre`. A wheel is locked when its spin rate reads 0 (under 1e-6 in magnitude, in
  whatever unit) and rolling otherwise.
- **`slip_angle`** is read through outputs `{"from": "kart#<wheel>", "read": "slip_angle"}`, one sample a step in
  `outputs.series.<output>` (a number, or one number in an array), in degrees, signed; the tests take its size.
- **`handbrake`** is declared as the world's input `{"kind": "handbrake", "targets": ["kart"]}` and stamped as
  `{"step", "kind": "handbrake", "target": "kart", "data": {"force": 20000}}`; the rear wheels carry `handbrake: true`.
- **The shape a wheel's ray meets** is read from the wheel's `contact_begin` row as the base writes it: `kart#<wheel>`
  on one side, the floor's body and its shape use (`b_use`) on the other, looked up in the world's `shapes` list.
- **Planted names**, each `deep-physics --planted <name>` on the `shipped` build, changing nothing but what it says:

| Name | Criterion | The wrong program | What the judge's failure names |
|---|---|---|---|
| `brake_unlimited_by_tyre` | 1 | a wheel's brake isn't limited by its tyre, as on the merge base: the car stops from 20 m/s under 20,000 N in m v² ÷ 2F = 10.0 m | `kart stops <distance> m on …` |
| `tyre_holds_peak_past_it` | 2 | μ(σ) holds `peak` past σ = 1 and never falls to `slide` × peak: the sideways slide stops in v² ÷ 2g = 5.097 m | `wheel kart#<wheel> slides at a slip angle of …` |
| `tyre_grips_at_peak_any_slip` | 2 | μ(σ) is `peak` for any slip: the rear axle's slip angle on the circle reads under 0.5° | `wheels kart#rl and kart#rr: the middle of the rear axle reads …` |
| `handbrake_on_every_braking_wheel` | 3 | `handbrake` is shared by every braking wheel, not only those marked: all four lock and the heading stays | `kart: its heading turns at most <angle>° …` |
| `tyre_grip_ignores_ground` | 4 | each wheel's peak is its `grip`, whatever its ray met: the lockup on friction 0.1 stops in 6.371 m | `wheel kart#<wheel>, its ray on shape ice_sheet (body ground): …` |

## The readings, where the issue leaves them open *(ours)*

- Criterion 1: "spin rate 0 within 0.1 s" is every wheel locked from the state after step 132 until the car is slower
  than 0.05 m/s (the world's sleep speed); "no wheel locked" is no wheel locked from step 121 while the car is faster
  than 0.5 m/s (the issue's slip floor). The car must also be slower than 0.05 m/s at the run's end.
- Criterion 2: a sliding wheel is one whose `slip_angle` reads more than twice its `slip_angle` field (12°) the step
  after the launch; the slide's failure names each. The circle is the one the middle of the rear axle, (0, 0, −1.25)
  in the chassis's frame, traces from 1 s to 3 s after the steer, fitted by least squares; its speed is its path's
  length over those 2 s, a = v² ÷ R, and the reading is the mean over those steps of the two rear wheels' slip angles'
  mean size.
- Criterion 3: steer and handbrake (or brake) are stamped on the same step. The rear pair is locked and the front pair
  rolling at every step from 0.1 s to 0.5 s after the handbrake; the heading's angle from the velocity is between the
  chassis's +Z and its linear velocity, both on the ground plane. Under `brake` all four are locked from 0.1 s after
  it, and the angle stays within 2° at every step until the car is slower than 0.5 m/s.
- Criterion 4: the lockup is a brake of 20,000 N from 10 m/s; the same lockup on the friction-1 floor reads 6.371 m.

## What the issue's own numbers say

Not probed (no implementation exists); for whoever judges a dispute:

- The 4,000 N brake: with the tyre's default `inertia` of 1 kg·m² and the brake a torque on the wheel (Scope), the
  four rolling wheels' inertia joins the car's mass, so the issue's own model gives (m + 4 I ÷ r²) v² ÷ 2F = 52.2 m, 4.4%
  past 50.0 m. The test holds the issue's 50.0 m within 3%.
- The four-wheel brake with steer 5° on the same step: the front wheels push sideways for the step or two before they
  lock, which may turn the heading by a few degrees, against the issue's drafted 2°.

## At the base

INCONCLUSIVE: the one base run got no test grant in 59 minutes and never started, so no test here has been seen to
fail at `ee0024e7c9` (`BASE-FAILURE.txt`).
