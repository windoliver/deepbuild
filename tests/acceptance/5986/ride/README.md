# Acceptance tests for #5986, part "ride": the steady circle, the poke, the fall and the stand, the two lifts

Written first, blind, from issue #5986 as of December 24, 2026, the design sections it links
(`node scripts/design-section.mjs --issue 5986 --all`) and base commit `d1986341d0`, by a job that never saw an
implementation. Another blind job writes criteria 5, 6 and 7 in `../laps/`. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

| File | Criterion | Tests |
|---|---|---|
| `ac1-steady-circle.test.ts` | 1 `#5986.e78e07f9` | the circle at 10 m/s with steer 4°, its lean, and the front wheel's first turn; twin `balance_locks_roll` |
| `ac2-poke.test.ts` | 2 `#5986.5f8c2829` | the poke of 40 N·s at 8 m/s and the recovery; twin `balance_holds_asked_steer` |
| `ac3-fall-and-stand.test.ts` | 3 `#5986.4aade2a5` | the fall from 1° without a stand; the stand from 1°; twin `balance_stands_without_stand` |
| `ac4-wheel-lifts.test.ts` | 4 `#5986.58c1fb12` | the front wheel's lift under the drive; the rear wheel's under the front brake; twin `balance_holds_pitch` |

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo build --locked -p deep-physics-rapier --bin deep-physics
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5986/ride \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5986/ride/tsconfig.json
```

Each test bakes one or two worlds of at most 1,200 steps through `deep-physics` (#191's `shipped` build). Nothing is
timed, so no reading depends on the machine's load, and the suite needs no `lane.json`.

## At the base

Not run at `d1986341d0`: `balance` is an unknown field of `vehicle` there and `lean` an unknown read, so every world
here would be refused. No test here has been run at all; the files are type-checked.

## Names

The issue gives these: `balance: {speed, stand, lean_max}` with its defaults (a world here writes `balance: {}`, or
`stand` alone), and the output `read: lean`, in degrees, positive to the bike's left. The design and the base give the
rest: `vehicle`, `drive`, `steer`, `brake`, `launch`, `poke {address, impulse}`, a wheel's address `<body>#<wheel>` with
`pose`, and the `contact_end` row. The tests read no field of the balance's own state.

`lean` is read as `{"from": "bike", "read": "lean"}`, one sample a step in `outputs.series.lean` (a number, or one
number in an array), as the base gives `slip_angle`.

The planted names are *ours*. Each is `deep-physics --planted <name>` on the `shipped` build, and changes nothing but
what it says:

| Name *(ours)* | Criterion | The wrong program | What the judge's failure names |
|---|---|---|---|
| `balance_locks_roll` | 1 | the balance holds the chassis's roll at 0, as `locks` do today, and turns the front wheel by the asked steer | `bike: its lean reads 0° at step …` |
| `balance_holds_asked_steer` | 2 | no balance: the front wheel is held at the asked steer | `bike passes 45° at step …` |
| `balance_stands_without_stand` | 3 | below `balance.speed` the bike is held upright with `stand: false` too | `bike, set at a lean of 1° at rest without a stand, never passes 10° …` |
| `balance_holds_pitch` | 4 | the balance also holds the chassis's pitch | `wheel bike#front writes no contact_end …` and `wheel bike#rear writes no contact_end …` |

## The fixture bike

The issue's: body `bike`, 200 kg, wheels `front` (steers) and `rear` (drives) at x = 0, 1.4 m apart, each of radius
0.3 m on a 3 Hz spring, `grip: 1`, no `tyre`; its centre of mass 0.7 m behind the front wheel and 0.9 m above the floor
once settled; 12 kg·m² of roll inertia; 120 Hz and 4 substeps. It heads +Z, so its left is +X. It is built at its
settled height, with sleep off.

The issue leaves these open, and the values are *ours*:

- The chassis is a box of half extents 0.1 × 0.25 × 0.6 m centred on the centre of mass, so no `centre_of_mass` is
  written and no corner is under 0.38 m from the floor at 45° of lean.
- `inertia` is [30, 25, 12] kg·m² (pitch, yaw, roll), the first two close to that box's own.
- The mounts are at y = −0.25 m, `rest` is 0.9 − 0.25 − 0.3 + g ÷ (2π × 3)² = 0.3776 m, `travel` 0.2 m, and the damping
  ratio is the default 0.3.
- The seat is the anchor `seat`, level with the centre of mass and 0.2 m behind it.

A moving run launches the bike at 0.5 s (step 60) and stamps its steer, its poke or the start of its ramp at 1 s
(step 120).

## The readings, where the issue leaves them open *(ours)*

- **The circle (1)** is the one the rear wheel's contact traces from 4 s to 8 s after the steer, since the design says
  the middle of the other axle circles at L ÷ tan δ. The contact is the hub's `pose` less 0.3 m down the chassis.
- **The lean (1)** is held, at every step of that window, within 0.5° of atan(v² ÷ (g R)) for the speed v and the radius
  R of the centre of mass over the window, and v must be within 3% of 10 m/s. The issue's 26.98° is that formula at
  exactly 10 m/s and 20.02 m, which one bike can't show at one point: leaning in adds about 0.1 m/s, and a centre of mass
  0.9 m up at 27° circles 0.41 m inside the wheels, which alone moves the angle by about 0.46°. What holds a leaning body
  steady is the force at its centre of mass, so the formula is taken there. The 0.5° is unchanged.
- **First turned away (1)**: the first time after the steer that the front wheel's axle is more than 0.1° from the rear
  wheel's, it is turned to the right, the turn asked being to the left.
- **The poke (2)** is 40 N·s toward the bike's left. The bike is back when it is within 1° of upright at every step from
  2 s to 4 s after the poke, so a bike that only swings through upright isn't. "Leans it" is a lean of more than 0.1°.
- **The fall and the stand (3)** both start from the built pose at a lean of 1° to the left, at rest. The crossing of 10°
  is interpolated between steps, and is to the side it was set.
- **The lifts (4)**: the force at a lift is the one held in the step that writes the wheel's first `contact_end` after
  the ramp starts. The ramps are one entry a step and stop at 1.1 × 1,526 N. For the brake, the rear wheel has
  `brakes: false`.
- **Every lean read (1 to 3)** is the output `lean`, which must also agree within 0.05° with the roll about the heading
  worked out from the chassis's rotation, at each step the chassis is within 45°.

## What the issue's own numbers say

Worked by hand or in a small side-view model of springs and pushes, not by the physics module; for whoever judges a
dispute:

- As a wheel goes light, the chassis pitches by 2.26° on its springs, which moves the loaded contact 0.035 m toward the
  centre of mass. The lifts then come at about 1,467 N of drive and 1,483 N of brake, 3.9% and 2.8% under 1,526 N,
  inside the issue's 5% but not in its middle. Pitch inertia from 15 to 60 kg·m² moves neither by more than 1%.
- The base applies a wheel's sideways push nine tenths of the way up to the centre of mass. A bike pushed there leans
  little for the force on it, so neither the lean in criterion 1 nor the fall in criterion 3 can read the issue's value
  unless a balanced body's sideways push acts at the contact.
