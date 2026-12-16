# 0104: a metering benchmark of one-unit instructions

Status: accepted (#5364). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): the metering record is read on a benchmark whose every instruction charges one fuel unit. The decisions below are the ones written nowhere else.

## Why the benchmark changed

- **The step ceiling divides a frame by the metering record's ns per fuel unit**, 0.25 in the app on the reference Mac (Mac17,10). ADRs 0095, 0096, 0099 and 0100 charge the instructions that ran slower than that record their own units, each calibrated so its tightest chain runs within it.
- **The old benchmark held those instructions**: `f64.mul`, `f64.add`, `f64.sqrt`, `f64.div`, `i64.mul`, `i64.div_u`, `f64.convert_i64_u` and `i64.reinterpret_f64`. As they gained units, its fuel an iteration went from 40 to 93 with its time unchanged. A re-read of it would set the record too low, and calibrating the units again against that record would raise the benchmark's fuel and lower the record once more.
- **A benchmark of one-unit instructions has a fuel that no calibration moves**, so the record and the units calibrated against it stay apart.

## Which chain

- **The benchmark is one dependent chain of `i64.add`**, each adding an operand that comes in at run time, nested 64 deep an iteration, 70,000 iterations a step. An iteration charges 135 units: 64 `i64.add`, their 64 `local.get` and the loop's own 7. A step spends 9,450,011, under the 10,000,000 cap, and the one-iteration twin's 146 takes away a step's fixed cost.
- **It is the slowest chain a unit among the one-unit instructions it may hold**, by a probe on the Linux build machine, each nested as tightly as a program can write it, best of 15 runs of 400,000 iterations by thread CPU time less a one-iteration run, at a 1-minute load of 17.9:

  | Chain | ns a unit |
  | --- | --- |
  | `i64.add` of a run-time operand, 64 deep | 0.244 |
  | `i64.clz` into `i64.extend32_s`, 32 deep | 0.205 |
  | `i64.xor` of a run-time operand into `i64.rotl`, 32 deep | 0.122 |
  | `select` on `i64.eqz`, 32 deep | 0.122 |
  | `i32.wrap_i64`, `i64.extend_i32_s` and `i64.rotl`, 32 deep | 0.103 |
  | `i64.shl` by 1 into `i64.xor`, 32 deep | 0.061 |
  | `i64.eqz` into `i64.extend_i32_u`, 32 deep | 0.023, folded by the compiler |

- **No load or store.** The issue named memory, 64-bit multiply and divide. Multiply and divide already charge their own units (ADR 0096), so they would tie the benchmark's fuel to a calibration again. Loads charge one unit today, but #5771 decides how memory latency is bounded, and a load in the benchmark would move its fuel with that decision. A pointer chase within 16 KiB reads 0.715 ns a unit and one over 2 MiB 4.13, so memory stays #5771's to bound, as ADR 0100 says.
- **No float, vector, `popcnt` or `ctz` instruction**, for the same reason: each charges its own units.

## The record, and what stays open

- **On the build machine the old benchmark read 0.288 ns a unit at today's units and the new one 0.122**, each the median of 5 readings by `budget::metered()`, at 9,300,007 and 9,450,011 fuel a step and a 1-minute load of 18.2 and 13.9. Its test cores mix Cortex-X925 at 3.9 GHz and Cortex-A725 at 2.8 GHz, and no reading was pinned to one kind, which likely explains why the probe's add chain read twice the benchmark's 0.122. So these readings rank chains within one run and set no number. The record holds only reference Macs' readings.
- **The record in `crates/deep-logic/metering.json` is still the old benchmark's reading** (4,800,007 fuel a step, 47 its twin). Only the reference Mac can read it again, with `node benchmarks/logic.mjs --write`, which reads the app and headless Chrome.
- **Once it is read, ADR 0095's and 0100's chains are read against it.** The new record will likely be lower than 0.25, since the add chain runs faster a unit than the old benchmark did. Every unit calibrated against 0.24 is then re-derived against the new record less 4%, as ADR 0096 does, and the design's figure moves with it.
