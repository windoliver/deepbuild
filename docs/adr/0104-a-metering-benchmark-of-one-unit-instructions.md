# 0104: a metering benchmark of one-unit instructions

Status: accepted (#5364). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): the metering record is read on a benchmark whose every instruction charges one fuel unit. The decisions below are the ones written nowhere else.

## Why the benchmark changed

- **The step ceiling divides a frame by the metering record's ns per fuel unit**, 0.25 in the app on the reference Mac (Mac17,10). ADRs 0095, 0096, 0099 and 0100 charge the instructions that ran slower than that record their own units, each calibrated so its tightest chain runs within it.
- **The old benchmark held those instructions**: `f64.mul`, `f64.add`, `f64.sqrt`, `f64.div`, `i64.mul`, `i64.div_u`, `f64.convert_i64_u` and `i64.reinterpret_f64`. As they gained units, its fuel an iteration went from 40 to 93 with its time unchanged. A re-read of it would set the record too low, and calibrating the units again against that record would raise the benchmark's fuel and lower the record once more.
- **A benchmark of one-unit instructions has a fuel that no calibration moves**, so the record and the units calibrated against it stay apart.

## Which chain

- **The benchmark is one dependent chain of `i64.clz`**, each counting the previous one's leading zeros, nested 64 deep an iteration from the step's run-time parameter, 130,000 iterations a step. An iteration charges 71 units: 64 `i64.clz` and the loop's own 7. A step spends 9,230,009, under the 10,000,000 cap, and the one-iteration twin's 80 takes away a step's fixed cost.
- **Every unit is one dependent operation.** A chain that reads an operand each level, such as `(i64.add (local.get $y) …)`, charges the `local.get` a unit that compiles to nothing. Its time a unit is then half its operation's: inside the benchmark an `i64.add` chain read 0.122 ns a unit where `i64.clz` reads about 0.23.
- **It is the slowest chain a unit, inside the benchmark, among the one-unit chains a probe tried**, by a probe on the Linux build machine. Each chain is nested as tightly as a program can write it, best of 15 runs of 400,000 iterations by thread CPU time less a one-iteration run, pinned to one core of each kind the machine has, at a 1-minute load of 21.7:

  | Chain | Cortex-X925, ns a unit | Cortex-A725, ns a unit |
  | --- | --- | --- |
  | `i64.clz`, 64 deep | 0.232 | 0.322 |
  | `i64.clz` into `i64.extend32_s`, 32 deep | 0.206 | 0.322 |
  | `i64.add` of a run-time operand, 64 deep | 0.244 | 0.338 |
  | `i64.sub` of a run-time operand, 64 deep | 0.122 | 0.169 |
  | `i32.clz` between `i32.wrap_i64` and `i64.extend_i32_u`, 21 deep | 0.077 | 0.107 |
  | `i64.extend8_s` into `i64.extend16_s`, 32 deep | 0.023, folded | 0.030, folded |
  | `i32.wrap_i64` into `i64.extend_i32_s`, 32 deep | 0.023, folded | 0.030, folded |

  The probe's `i64.add` chain ran two cycles an add, its `i64.sub` chain one. Inside the benchmark the same `i64.add` chain ran one (0.122), so the probe's add reading comes from its loop, not from `i64.add`. The `i64.clz` chain reads the same in the probe and in the benchmark. An earlier, unpinned probe ranked `xor` into `rotl` and `select` on `eqz` at 0.122 and `shl` into `xor` at 0.061.
- **Its value settles at 58 from the fourth level on, whatever the parameter.** wasmtime and V8 track no range through `i64.clz`, so the chain runs one cycle a level (0.235 ns a unit in the app and 0.231 in headless Chrome), and `clz` takes the same time on any value. An engine release that tracks the range of `clz` could fold the chain to a constant and read the record far too low, so each re-read checks that the reading stays near one cycle a unit.
- **No load or store.** The issue named memory, 64-bit multiply and divide. Multiply and divide already charge their own units (ADR 0096), so they would tie the benchmark's fuel to a calibration again. Loads charge one unit today, but #5771 decides how memory latency is bounded, and a load in the benchmark would move its fuel with that decision. A pointer chase within 16 KiB reads 0.715 ns a unit and one over 2 MiB 4.13, so memory stays #5771's to bound, as ADR 0100 says.
- **No float, vector, `popcnt` or `ctz` instruction**, for the same reason: each charges its own units.

## The record, and what stays open

- **On the build machine the old benchmark read 0.278 ns a unit at today's units on a Cortex-X925 and 0.361 on a Cortex-A725 (the probe's), and the new one 0.235 and 0.327** (`budget::metered()`, the median of 5, at 1-minute loads of 21.1 and 21.8). These readings rank chains on one machine and set no number. The record holds only reference Macs' readings.
- **The web runner in headless Chrome spends the app's fuel and reads 0.231 ns a unit beside the app's 0.235** (`node benchmarks/logic.mjs` without `--write`, unpinned, at a load of 14), so V8 folds the chain no more than wasmtime does.
- **The record in `crates/deep-logic/metering.json` is still the old benchmark's reading** (4,800,007 fuel a step, 47 its twin). Only the reference Mac can read it again, with `node benchmarks/logic.mjs --write`, which reads the app and headless Chrome.
- **Once it is read, ADR 0095's and 0100's chains are read against it.** The new record will likely be lower than 0.25, since the new chain charges more of its time's units than the old benchmark did. Every unit calibrated against 0.24 is then re-derived against the new record less 4%, as ADR 0096 does, and the design's figure moves with it. A lower record raises every step ceiling, and with it how far a step bound by memory latency can run past its frame, so the gap #5771 closes widens until it lands.
