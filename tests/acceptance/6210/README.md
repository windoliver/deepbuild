# Acceptance tests for #6210: a vehicle's wheel rays pass through sensors, and the sensors still report the chassis

Written first, blind, from issue #6210 (its opening, What happens, Why, Expected and two acceptance criteria), the
design sections it leads to and the base commit `19e3a414dd` (main, which holds `c2a595b074`), by a job that never saw
an implementation; no other branch, worktree, pull request, stash or session note was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean:
one file, two tests, both on the first criterion.

## What was read

- The issue, as the job was handed it (`gh issue view 6210 --json body`).
- `docs/canvas-primitives.md`: World and backend `physics.world@1` (the step order, the occurrence list), Shape (a
  shape use's `sensor: bool`), Body `body@1`, Body `body@1`: character (its controller leaves sensors out), Body
  `body@1`: vehicle (a wheel "whose ray meets a shape touches it"). `docs/technical-design.md`: Dogfooding, Proof.
  AGENTS.md.
- At the base, for call shapes and fixtures only: `tests/acceptance/923/{README.md,fixtures.ts,helpers.ts,programs.ts,
  twins.json,lane.json,tsconfig.json}` (the kart on its oval), `tests/acceptance/251/{README.md,helpers.ts,
  ac5-lap.test.ts}` (the kart, its inputs, `bake`), `tests/acceptance/{2009,2010,1918,522}/helpers.ts` (`deep-physics`,
  `statesOf`, `rowsOf`); `crates/deep-canvas-physics/src/occurrence.rs` (the kinds `sensor_enter`, `sensor_exit`),
  `crates/deep-physics-rapier/src/{vehicle.rs,character.rs,occurrences.rs,runner.rs}` (the wheel ray's filter the
  issue quotes, the bake's reply); `scripts/lanes.mjs` (a lane file's reason), `scripts/wait-ratchet.mjs`.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/6210 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6210/tsconfig.json
```

The file builds `deep-physics` once (`cargo build --locked --bin deep-physics`, #2009's helper, through
`../251/helpers.ts`) and asks it for two bakes in one process. `lane.json` sets the folder alone: it reads `target/`.
No cargo is `BLOCKED:`, never a pass. Nothing waits real time and nothing depends on the machine.

## The surface under test

`deep-physics` as #2009, #1918, #522 and #251 left it: a `bake` call `{call: "bake", world, track, steps, frame_rate:
"120/1", read: ["kart"]}` (#251's `bakeRun`) answers `bodies.kart`, the chassis's state after each step, and
`occurrences`, the world's occurrence list, each row `{step, kind, a, b, a_use, b_use}` naming bodies by ID. No name
here is this job's invention: the issue names the sensor (`sensor: true` on a shape use), the gates (static bodies of
one box each), the kart and oval (#923's), the 11 s bake on one track of inputs, and the comparison with no gates.

### The world

- **The oval with no gates**: #923's `trackWorld` at its start (the kart settled at (0, 0, −0.1), heading +Z, rolling
  at 10 m/s, sleep off; level ground; #923's walls), its inputs `drive`, `steer` and `brake` on `kart` taken from the
  track (#251's `vehicleInputs()`, with no `on`, so a bake plays the track's entries).
- **The oval with sensor gates down to the road**: the same world plus six static bodies `gate_g1` to `gate_g6`, each
  with one shape use, a box with `sensor: true`, over the footprint (x and z) of #923's gate of that name, from the
  road (y = 0) to 3 m: `g1`, `g2` and `g3` across the first straight, `g4`, `g5` and `g6` on the top bend. The wheels'
  mounts lie inside each box, so every wheel ray starts inside a sensor, as the issue's third row has it.
- **The track**, the same for both: one entry, `steer` −7.125° (atan(2.5 ÷ 20), the kart's wheelbase over the bend's
  20 m radius, to the right) at step 600, when the kart, coasting at 10 m/s, reaches the top bend at z ≈ 50. Baked
  1,320 steps (11 s at 120 Hz).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text.

| # | ID | File (tests) | What it holds |
|---|---|---|---|
| 1 | `#6210.4956997f` | `ac1-sensor-gates` (2) | (a) the no-gates path's centre passes over every gate's footprint and leaves it 40 steps before the end, and stays under 1 m high; the gated path's pose (`pos`, `rot`) equals the no-gates path's at every one of the 1,321 states, bit for bit; each gate reports a `sensor_enter` naming `kart` and itself. (b) each gate reports exactly one `sensor_enter` and one `sensor_exit` naming `kart`, the enter within 40 steps before (or 1 after) the no-gates centre first lies over the gate, the exit from the step it last does to 41 after |
| 2 | `#6210.c1d7fdf8` | not tested by this suite | the players that hold `physics` rebuilt: a build and release step, not a behavior a test here can show |

## Readings where the issue leaves a choice

- "Equal step for step": every component of the chassis's position and rotation, compared with `Object.is`, after
  each step; a sensor pushes nothing, so nothing may move it by a bit.
- "Reach the road": the sensor box's underside at y = 0, the road's top, 3 m high (the issue's third row).
- "Each gate's occurrence is reported": the gate's `sensor_enter` naming the kart; "reports the chassis entering and
  leaving it" (Expected): one `sensor_enter` and one `sensor_exit` a gate, placed where the no-gates path enters and
  leaves its footprint. 40 steps (3.3 m at 10 m/s) covers the chassis's reach beyond its centre (1.7 m at a corner).
- The issue's exact input track isn't given; this suite's track is its own, so it holds none of the issue's printed
  positions, only the comparison the criterion names.

## At the base

The base's wheel ray (`meets` in `crates/deep-physics-rapier/src/vehicle.rs`) excludes only the chassis, so each wheel
ray starting inside `gate_g1` meets it at once, its spring at full compression, and the kart rides up onto the gate
as the issue's table shows (2.803 m, upside down near z = 20.77, inside `g2`). Expected failures:

- (a): `the path with sensor gates first differs from the no-gates path at step <k>`, k near where the kart reaches
  `g1` (the chassis's front at z = 10, about step 90), naming both centres, the gated path's highest centre (well above 1 m) and both ends.
- (b): `gate_g3 reports 0 sensor_enter rows naming the kart, not 1` (and the same for `g4` to `g6`, and `gate_g2`'s
  missing `sensor_exit`), since the flipped kart never leaves `g2`.

No planted twin: the wrong program the criterion names is `c2a595b074` itself, which the base holds, so the base's
run is the failing reading. The session that started this job writes `BASE-FAILURE.txt` from that run.

## Not covered, because no criterion of this suite reaches it

- Criterion 2 (`#6210.c1d7fdf8`), the rebuilt players.
- The design line the issue's Expected adds to Body `body@1`: vehicle: a docs change, read in review.
- Sensors held above the wheels' mounts (the issue's second row), which pass at the base already.
