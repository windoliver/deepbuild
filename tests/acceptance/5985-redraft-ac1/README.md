# #5985: criterion 1, and the behavior kit's sentence of criterion 7

Written blind at `fbfbdb79ea` (main at `ee0024e7c9` with this issue's first suite) from the issue as it reads now. No
implementation was read, nor the first suite's tests of these two criteria.

| Criterion | File | What each test asserts |
|---|---|---|
| `#5985.583e5db0` | `ac1-lockup.test.ts` | From 20 m/s a brake of 20,000 N: every wheel's spin rate is 0 from 0.1 s on, and the car stops in 25.48 m, within 3% |
| | | From 20 m/s a brake of 4,000 N: the car stops in 52.2 m, within 3%, and no wheel is locked |
| | | Twin `brake_unlimited_by_tyre`: the first test's judge fails it, naming `kart` and its distance, 10.0 m |
| `#5985.782a9e86`, last sentence only | `ac7-behavior-kit.test.ts` | Each of the twelve fixtures is in the kit's data once, with the issue's answer and tolerance, and Rapier passes it, its measure within them |

Every expected value is worked from the issue's formula, and each test holds that it rounds to the number the issue
prints.

## Surfaces

- `deep-physics`, one JSON call a line: `bake` (a body's states, and `vehicles`, whose wheels carry `spin_rate`),
  `behavior_fixtures` and `behavior_kit`, and `--planted brake_unlimited_by_tyre`.
- The car, its world, its track and the readers come from `../5985/grip/helpers.ts` and `../5985/engine/helpers.ts`.
- The fixtures: `tyre_lockup`, `tyre_brake_under_limit`, `tyre_sideways_slide`, `tyre_circle_slip_angle`,
  `tyre_handbrake_turn`, `tyre_four_wheel_lock`, `tyre_ice_lockup`, `engine_run`, `engine_redline_gear_1`,
  `engine_redline_gear_2`, `differential_open`, `differential_locked`.

## Readings

- Σ I_w is over all four wheels. The fixture car sets no `inertia`, so each has the default of 1 kg·m²: 44.4 kg more to
  stop, and 52.22 m. A module that leaves the wheels' inertia out stops in 50.0 m and fails.
- Wheels are judged while the car moves at 0.5 m/s or more, the speed the issue's slip is read against below: a car
  that has stopped has still wheels under any brake.
- The planted module's 10.0 m is held within 5%; the issue prints no tolerance for it.
- An answer in the kit's data matches when it rounds to the printed number.
- The slip angle and the open differential are answers for the circle the car traces, so their measure is held against
  the answer in the kit's own report, and the data's answer against the printed 2.04 (at 30 m) and 1.174 (at 10 m).
- The issue prints no tolerance for two fixtures, so none is asserted in their data. The handbrake turn's answer is 90
  and its measure must be more than 90. The locked differential's answer is 1 and its measure must read 1.000.
- The four-wheel lock's "within 2°" is an answer of 0 within `{deg: 2}`, as the kit writes a body that must not turn.

## Run

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5985-redraft-ac1 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5985-redraft-ac1/tsconfig.json
```

## Expected at the base

Not run by this job. All four tests should fail there:

- the lockup and the brake under the limit: the bake is refused with `unknown_field`, naming the wheel's `tyre`;
- the twin: `deep-physics` doesn't know `brake_unlimited_by_tyre` and doesn't exit 0;
- the kit: the data and the report hold each of the twelve 0 times.
