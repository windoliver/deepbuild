# 0095: scalar float instructions in the fuel

Status: accepted (#5335). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): a scalar float instruction whose result the rewrite canonicalizes charges 6, 7, 11 or 15 units by its class, so a step's fuel bounds its time against the metering record. The decisions below are the ones written nowhere else.

## Why units, not a slower record

- **A step ceiling divides a frame by the metering record's ns per fuel unit, 0.25 in the app on the reference Mac.** At one unit an instruction, a dependent chain of scalar float arithmetic ran slower than that. Written as statements, `x = f32.add(x, y)` ran at 0.38 ns a unit and `x = f64.sqrt(x)` at 1.13. Nested as tightly as a program can write them, they ran at 0.67 and 2.61. So a step within its ceiling could take ten times the frame CPU the ceiling allows.
- **Two ways close it: charge those instructions more, or make the record the slowest chain.** A record of the slowest chain, 2.61 ns a unit, would cut every step ceiling to under a tenth, for programs without float arithmetic too. Charging the instructions that run slow keeps every other program's ceiling and fuel as they were.

## Which instructions, and how many units

- **Each scalar instruction whose result the rewrite canonicalizes:** `add`, `sub`, `mul`, `div`, `sqrt`, `min`, `max`, `ceil`, `floor`, `trunc`, `nearest`, `abs`, `neg` and `copysign` of `f32` and `f64`, plus `f32.demote_f64` and `f64.promote_f32`. The rewrite adds a canonicalization after each, uncharged: a `local.tee`, a `const`, two `local.get`, an `eq` and a `select`. Its cost is part of each instruction's time, which is why `abs`, `neg` and `copysign` run nearly as slow as an add.
- **Four classes, each charged at its slowest measured member:**

  | Class | Units |
  | --- | --- |
  | `add`, `sub`, `mul`, `min`, `max`, `copysign`, `abs`, `neg` | 6 |
  | `ceil`, `floor`, `trunc`, `nearest`, `f32.demote_f64`, `f64.promote_f32` | 7 |
  | `div` | 11 |
  | `sqrt` | 15 |

- **Every other scalar instruction keeps one unit**, so a program without one of these instructions rewrites to the same bytes and spends the same fuel. Some of them still run slower than the record in a dependent chain:
  - integer divide and remainder: nested `i64.rem_u` reads 1.06 ns a unit;
  - `i32.mul`: 0.29;
  - conversions between integers and floats: an `i32.trunc_sat_f32_s` and `f32.convert_i32_s` pair reads 1.16.

  Charging them would change programs without float arithmetic, which #5335 keeps as they were: #5367.

## How it was measured

- **Each chain is nested, the tightest a program can write.** One statement is 16 instructions deep: `x = op(…op(op(x, y), y)…, y)` for a binary instruction and `x = op(…op(x)…)` for a unary one, so each instruction adds itself and at most one `local.get`. A chain of statements `x = op(x, y)` adds a `local.get` and a `local.set` to each instruction. Those run nearly free, so a statement chain sets the units lower than a nested chain needs.
- **Each program is rewritten as a logic item's and run on wasmtime 49.0.5 on Mac17,10 (Apple M5 Max).** Each reading is the best of 15 runs of 400,000 iterations, with the run's fuel read from the rewrite's own counter. A class's units u are the least whole number with u ≥ 1 + (t ÷ 0.25 − f) ÷ 16k, for every instruction in the class:
  - t is an iteration's time in ns;
  - f is its fuel when every instruction charges one unit;
  - k is the instructions of the class in each of its 16 steps (2 for the `demote`/`promote` pair).

  The machine's 1-minute load was 12.7 at the start and 12.1 at the end.

  | Nested chain | ns an instruction | ns a unit at one unit | Least units | Units | ns a unit now |
  | --- | --- | --- | --- | --- | --- |
  | `f32.add`, `f32.sub`, `f32.mul` | 1.640 to 1.642 | 0.673 to 0.674 | 6 | 6 | 0.221 |
  | `f64.add`, `f64.sub`, `f64.mul` | 1.639 to 1.641 | 0.673 | 6 | 6 | 0.221 |
  | `min`, `max`, `copysign` of `f32` and `f64` | 1.380 to 1.413 | 0.566 to 0.580 | 5 | 6 | 0.190 |
  | `abs`, `neg` of `f32` and `f64` | 1.406 to 1.410 | 0.978 to 0.981 | 6 | 6 | 0.219 |
  | `ceil`, `floor`, `trunc`, `nearest` of `f32` and `f64` | 1.626 to 1.644 | 1.131 to 1.143 | 7 | 7 | 0.221 |
  | `f64.promote_f32` after `f32.demote_f64` | 3.287 a pair | 1.348 | 7 | 7 | 0.228 |
  | `f32.div` | 2.579 | 1.058 | 9 | 11 | 0.207 |
  | `f64.div` | 3.049 | 1.251 | 11 | 11 | 0.245 |
  | `f32.sqrt` | 3.077 | 2.140 | 12 | 15 | 0.199 |
  | `f64.sqrt` | 3.756 | 2.613 | 15 | 15 | 0.243 |

- **The web player charges the same units**, since fuel is counted in the rewritten program. Its step ceiling divides by its own record reading, 0.391. Its chains weren't measured here.

## The metering record stays as read

- **The record was read when every instruction charged one unit, and the units here are set against it.** The benchmark program holds `f64.mul`, `f64.add`, `f64.sqrt` and `f64.div`, which now charge 6, 6, 15 and 11. Its fuel an iteration goes from 40 to 74 with its time unchanged, so a reading of it now comes out near 0.14 ns a unit, below the record. Re-reading the record with that program would set it against the units calibrated against it. A re-read needs a benchmark without float arithmetic: #5364.
- **Vector float lanes (ADR 0094's class 2) were set against their scalar twin as it ran at one unit.** With the scalar units here, their bound is the record: #5365.

## Fuel budgets sized at one unit

- **A program heavy in float arithmetic spends several times its fuel at one unit, so a budget sized for one unit can trap.** Three acceptance fixtures declared such budgets: #212's 8,000-agent steer fixture, #547's recorded 300-unit match and #214's 128 × 256 Gray-Scott. On these units each traps fuel and fails at that setup, so they are retired in `known-failures/` as tests this decision contradicts, and #5376 redrafts their criteria with budgets that fit these units under the 10,000,000 cap.
