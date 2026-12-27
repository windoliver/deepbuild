# Acceptance tests for #5985, part "engine": the engine through gears, the differential, unchanged hashes, the lap and the taste call

Written first, blind, from issue #5985 as of December 20, 2026 (its Scope, Fields, eight acceptance criteria and Proof
line), the design sections it links (`node scripts/design-section.mjs --issue 5985`) and base commit `ee0024e7c9`
("Merge pull request #6183 …"), by a job that never saw an implementation; none existed, and no other worktree, branch
or pull request was read. This part covers the issue's last four criteria; a second blind job writes the first four in
`tests/acceptance/5985/<its part>/`. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

## What was read

- The issue, live (`gh issue view 5985 --repo windoliver/deepbuild`).
- The design sections it links: Body `body@1`: vehicle; Contact material; World and backend `physics.world@1`; Input
  track entries; Physics output; Physics: behavior kit; technical-design Vehicle body.
- At the base, for spelling only: `tests/acceptance/251/` (README, helpers, `twins.json`, ac5-lap, ac7-behavior-kit,
  ac10-taste), `2306/helpers.ts`, `2307/` (README, helpers, `twins.json`), `4295/` (helpers, ac6, ac7, `lane.json`),
  `191/helpers.ts`, `2012/` (helpers, ac1), `2132/` (its `hashes.json` recorded at the base), `524/helpers.ts`;
  `crates/deep-physics-rapier/src/runner/vehicle.rs` (the planted list, the `vehicles` reply), `runner/kit.rs`,
  `crates/deep-canvas-physics/src/kit/vehicles.rs` (the behavior kit's car), `kit.rs` (a fixture's data),
  `doc/vehicle.rs` (the fields a wheel takes today), `doc/pairs.rs` (a `contact_pairs` row).

## Run them

```sh
npm ci                                   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5985/engine \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5985/engine/tsconfig.json
```

Every file builds `deep-physics` once through #191's helper (`cargo build --locked -p deep-physics-rapier --bin
deep-physics`) and runs it with JSON calls on stdin, one reply a line. `ac7-lap`'s golden test also runs #2012's legs:
`node scripts/physics-wasm32.mjs` and the #1983 lane's pinned image as linux/amd64 (Docker, `--pull never`); it is
`BLOCKED:` off an arm64 Mac or without that image. `ac8-taste` also builds `deep-gpu` (#524's helper) and draws on
macOS's Metal device; it is `INCONCLUSIVE:` elsewhere and without your recorded call. `lane.json` runs the folder alone.

## The tests

| Criterion | File | Test | What fails it |
|---|---|---|---|
| AC5 `#5985.8f6b84e1` | `ac5-engine` | the run | in gear 1 from 4 m/s at throttle 1: the time from 5 to 10 m/s not 1.506 s within 3%; the top forward speed not 15.71 m/s within 1%; in gear 2 the same from 4 m/s, top not 23.56 m/s within 1%; at a step of either run where the rear wheels' mean spin × G is at or above idle, `engine_speed` not that in rpm within 1% |
| | | twin `engine_without_inertia` | not refused by the judge, or no failure naming `kart` and its time from 5 to 10 m/s (it takes 1.31 s) |
| | | twin `engine_without_redline` | not refused by the judge, or no failure naming `kart` and its top speed (it passes 15.71 m/s) |
| AC6 `#5985.ecd8b03b` | `ac6-differential` | open | over seconds 3 to 6 on the circle, the outer rear wheel's (`rr`) mean spin over the inner's (`rl`) not (R + w ÷ 2) ÷ (R − w ÷ 2) within 0.5%, for the R of a least-squares circle through the middle of the rear axle over those steps (1.174 at 10 m) |
| | | locked | the same ratio not 1 within 0.5% |
| | | twin `open_differential_held_equal` | its ratio not 1.000 within 0.0005, or no failure naming both `kart#rr` and `kart#rl` |
| AC7 `#5985.782a9e86` | `ac7-unchanged` | hashes | a world in `base-hashes.json` not baking, or its step hashes not the merge base's (SHA-256 of all of them, and every 60th named); or the lap's car, which sets every new field, refused by `check` |
| | `ac7-lap` | seek | a restore from a checkpoint (60 to 1,140) whose step hash or vehicle state differs from the straight run's at a step to 1,200, naming the first step and the fields that differ |
| | | golden | not recorded on macOS; the wasm32 or linux/amd64 replay not PASS, `machines: different`, step for step equal (#2012's `matchFailures`) |
| | | twin `checkpoint_drops_spin_rate` | no failure naming a step and `wheels.<name>.spin_rate` |
| | | twin `checkpoint_drops_engine_speed` | no failure naming a step and `engine_speed` |
| | `ac7-behavior-kit` | kit | one of the twelve fixtures below not once in `behavior_fixtures`, its world with no vehicle body whose wheels set `tyre`, off its printed answer or tolerance, or not `pass` in `behavior_kit` on Rapier |
| AC8 `#5985.6ed24aab` | `ac8-taste` | taste | a scene's world refused; a recording frame not drawn; no recorded call on these recordings (INCONCLUSIVE); `looks_wrong` |

Test count: 3 + 3 + 1 + 4 + 1 + 1 = 13. `twins.json` maps each criterion to its twins; `scripts/proof-runs.mjs` reads
`tests/acceptance/5985/twins.json`, so whoever joins the two parts' folders merges this file's entries into that one.

## The fixture car (helpers.ts)

The issue's: the vehicle body `kart`, 1,000 kg, the behavior kit's chassis box (half extents 0.9 × 0.25 × 2.0 m,
centred on its origin, material `shell`); wheels `fl` (+0.8, y, +1.25), `fr` (−0.8, y, +1.25), `rl` (+0.8, y, −1.25),
`rr` (−0.8, y, −1.25), a 2.5 m wheelbase and a 1.6 m track, each of radius 0.3 m, suspension rest 0.3 m, travel 0.2 m,
2 Hz, damping ratio 0.3, `grip: 1`, `tyre: {slide: 0.8, inertia: 1}`, `contact_material: "tyre"`; front wheels `steers`,
rear wheels `drives` and `handbrake`. The mounts' y, 0.6 − 0.0621 − 0.5 = 0.0379 m, sets the centre of mass 0.5 m above
the floor once settled; it is built there, each spring 0.0621 m short, so nothing bounces. Heading +Z: a positive
steer turns left, toward +X, so `rl` is the inner rear wheel. Materials `tyre` (friction 0.9), `floor` (0.6) and
`shell` (0.3), and the row `{between: ["tyre", "floor"], friction: 1}` (0.1 for the ice floor), so only the row gives
the tyres' friction. A static floor 400 m square, top at y = 0. 120 Hz, 4 substeps, sleep off, checkpoints every 60
steps. With `engine`: `{torque: [[1000, 100], [6000, 100]], redline: 6000, inertia: 0.1}` (idle left to its 900),
`gearbox: {ratios: [3, 2], reverse: 3, final: 4}`, `differential: "open"` unless written.

- **AC5**: built at (0, 0.5, −180) rolling at 4 m/s along +Z, `shift {to: 1}` (or 2) and `throttle {share: 1}` at
  step 0, baked 6 s in gear 1 and 12 s in gear 2.
- **AC6**: built at the origin rolling at 5 m/s, `shift {to: 1}`, `throttle {share: 0.05}` and `steer {angle: 14.04}`
  at step 0, baked 6 s; read over seconds 3 to 6.
- **AC7 lap**: built at rest at the origin, its inputs declared `on: {logic: "driver"}`, and the 1,200 steps of entries
  that logic item fires, given as the track a bake keeps (#251's form): gear 1 and throttle 0.6 at 0; steer 12° at
  240; gear 2 at 300; steer 0 at 420; throttle 0 and brake 6,000 N at 480; brake 0, gear 1, throttle 0.7 at 570; steer
  −10° at 660; throttle 0 and handbrake 12,000 N at 780; handbrake 0, steer 0, neutral and throttle 0.3 at 840; gear 1
  and throttle 0.8 at 960; throttle 0 and brake 20,000 N at 1,080.
- **AC8**: the car without `engine`, `gearbox` or `differential`: the handbrake turn (from 20 m/s, steer 5° and
  handbrake 20,000 N at step 60, 4 s), the lockup (from 20 m/s, brake 20,000 N at step 60, 4 s) and the lockup on the
  ice floor (from 10 m/s, brake 20,000 N at step 60, 14 s), each in a scene listing its world as `lab`, the chassis a
  box and each wheel a cylinder on its hub, moved by the world's pose outputs (#251's ac10 form).

## The merge base's hashes (AC7)

`base-hashes.json` is recorded here at the base, `ee0024e7c9`, on this arm64 Mac, by the base's own `deep-physics`
(the debug build #191's helper makes), and kept beside the suite as #2132 keeps its `hashes.json`. It holds every
fixture of the base's `behavior_fixtures` whose world holds a vehicle body (named `kit:<fixture>`: #251's, #2306's and
#2307's), each with its own track and steps, and `plain-lap`, the kit's drive world with its drive, steer and brake
declared `on: {logic: "driver"}` and #251's 1,200-step lap entries. For each it keeps the world, the track, the steps,
the SHA-256 of the step hashes joined by newlines, and every 60th step hash. The test bakes each recorded world with
the same call, `{"call": "bake", world, track, steps}`, and compares. The test also checks the lap's car, which sets
every new field: the claim is about the build that admits them, and at the base it fails there.

## Surfaces invented here

- **Planted names** (`deep-physics --planted <name>`): `engine_without_inertia` (the engine's inertia left out of the
  driven wheels'), `engine_without_redline` (the curve keeps its last row's torque past the redline),
  `open_differential_held_equal` (an open differential that holds the driven wheels to one spin),
  `checkpoint_drops_spin_rate` (a checkpoint leaves out each tyre wheel's spin rate; a restore holds 0),
  `checkpoint_drops_engine_speed` (a checkpoint leaves out the engine's speed; a restore holds 0).
- **A wheel's spin rate** is its `vehicles.kart[k].wheels[i].spin_rate`, as the design's State names it: the turn the
  wheel made in its last step, in degrees, so rad/s is |spin_rate| × π ÷ 180 × 120.
- **The engine in the vehicle state**: `vehicles.kart[k]` holds `engine_speed` (rpm) beside the base's fields, and the
  held throttle, gear and handbrake under names of the implementer's choosing; the seek judge compares every field of
  the vehicle state and of each wheel by name, and names the ones that differ.
- **`engine_speed` as a physics output**: `{"from": "kart", "read": "engine_speed"}`, sampled into
  `outputs.series.<id>` at `frame_rate: "120/1"` (index k after step k) as the base's body reads are.
- **`gearbox.reverse`** is a ratio's size, 3, positive; gear −1 turns it backwards.
- **Fixture names** in `behavior_fixtures` and `behavior_kit`: `tyre_lockup` (25.48 m, `{"relative": 0.03}`),
  `tyre_brake_under_limit` (50.0 m, 0.03), `tyre_sideways_slide` (6.371 m, 0.03), `tyre_circle_slip_angle` (2.04°,
  0.05), `tyre_handbrake_turn`, `tyre_four_wheel_lock`, `tyre_ice_lockup` (63.71 m, 0.03), `engine_run` (1.506 s,
  0.03), `engine_redline_gear_1` (15.71 m/s, 0.01), `engine_redline_gear_2` (23.56 m/s, 0.01), `differential_open`
  (1.174, 0.005) and `differential_locked`; an answer is read within half a unit of its last printed digit. The
  handbrake turn, the four-wheel lock and the locked differential have no single printed answer, so their measure and
  answer are the implementer's; each must be there once and pass.
- **The taste record**: a file named by **`DEEPBUILD_TASTE_5985`**: `{"criterion": "#5985.6ed24aab", "by": "you",
  "recordings": [sha256 × 3], "call": "looks_right" | "looks_wrong"}`; the recordings are kept in
  `DEEPBUILD_EVIDENCE_DIR` (else `deep-5985-taste` in the temporary folder) and their paths printed.

## Readings where the issue leaves a choice

- **"From 5 to 10 m/s"** is the time between the first upward crossings of 5 and 10 m/s of the chassis's speed along
  its heading, each found between two steps by a straight line. The car starts at 4 m/s, above the 2.36 m/s where the
  rear wheels turn the engine at idle in gear 1, so the clutch holds before 5 m/s; from rest at throttle 1 the slipping
  clutch would run the engine at idle + 1 × (redline − idle), where the curve gives 0.
- **"Tops out at the redline"** is the run's top speed along its heading, within 1% either way: a car that never reaches
  it fails, and so does one that passes it. Gear 2 is its own run from 4 m/s, so no shift's jolt lands in a reading.
- **"`engine_speed` … at every step in gear"**: every step of both runs whose rear wheels' mean spin × G is at or above
  idle (below it the clutch slips by the issue's rule), within 1%, since a wheel's spin rate is its turn over the last
  step and the engine's speed is read at the step's end.
- **"About 5 m/s … under light throttle"** is a start at 5 m/s with a share of 0.05 in gear 1; the ratio is read over
  seconds 3 to 6, after the turn settles, against the R the rear axle's middle traces then.
- **"Fired by a logic item"** follows #251's lap: inputs declared `on: {logic: "driver"}` and the entries the item
  fires as the kept track.
- **"Naming the step and the field"**: the judge names the first step at which a seek's step hash or vehicle state
  differs, and there every field that differs.

## Not tested, because another part or no criterion here reaches it

The first four criteria (the other part's); `deep_kinds` listing the new fields (a Scope line); the answers at 60 and
240 Hz (a Scope line); reverse gear and `drive` refused on a body with an engine (Fields lines no criterion here
names); the golden on Linux run from a machine other than the arm64 Mac.
