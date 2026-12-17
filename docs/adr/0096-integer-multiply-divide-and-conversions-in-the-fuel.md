# 0096: integer multiply, divide and conversions in the fuel

Status: accepted (#5367). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): an integer multiply charges 2 fuel units, an integer divide 7, an integer remainder 12, and a conversion between an integer and a float 7, so a step's fuel bounds its time against the metering record. The decisions below are the ones written nowhere else.

## Why units, not a slower record

- **ADR 0095 kept these instructions at one unit, and they still ran slower than the record.** The step ceiling divides a frame by the metering record's ns per fuel unit, 0.25 in the app on the reference Mac. Nested as tightly as a program can write them, at one unit each:
  - `i64.rem_u` read 1.56 ns a unit;
  - a conversion from a float to an integer and back read 1.55;
  - `i32.div_u` read 0.84;
  - `i32.mul` read 0.36.
- **The same reasons as ADR 0095's choose units over the record.** A record of the slowest chain would cut every step ceiling to about a sixth, for programs without these instructions too. Charging the instructions that run slow keeps every other program's ceiling and fuel as they were.

## Which instructions, and how many units

| Class | Units |
| --- | --- |
| `mul` of `i32` and `i64` | 2 |
| `div_s`, `div_u` of `i32` and `i64` | 7 |
| `rem_s`, `rem_u` of `i32` and `i64` | 12 |
| Every conversion between an integer and a float: `trunc` and `trunc_sat` to an integer, `convert` to a float, and the four `reinterpret`s | 7 |

- **A conversion is charged on both sides of the crossing.** A dependent chain must cross from the float registers to the integer ones and back, so it always holds one instruction of each direction. The slowest pair, a trapping truncation and a `convert`, takes 3.10 ns at 64 deep.
- **`reinterpret` is a conversion here.** It moves a value across the same boundary, and a pair of them reads 1.19 ns a unit at one unit each. At one unit beside a charged truncation, the pair would still run above the record.
- **One class for every conversion, not three.** Measured pairs give a truncation 1.6 to 1.9 ns and a `convert` or `reinterpret` about 1.2. Separate classes would save a unit or two on a `reinterpret`, but a chain that mixes them would then need the larger charge on the truncation anyway.
- **Every other scalar instruction keeps its units**, so a program without one of these instructions rewrites to the same bytes and spends the same fuel.
- **Two one-unit instructions also run slower than the record in a nested chain, and stay outside this decision.** `i32.popcnt` and `i64.popcnt` take 3.5 ns an instruction, and `i32.ctz` 0.47. Charging them would change programs that hold none of the instructions above. #5408 measures and charges them.

## How it was measured

- **Each chain is nested, the tightest a program can write.** One statement is `x = op(…op(x, y)…, y)` for a binary instruction, so each instruction adds itself and one `local.get`. For a conversion it is `x = to_float(to_int(…x…))`, which adds nothing beside the pair.
- **Each chain was read at two depths, 16 and 64.** The difference between them gives one instruction's time with the statement and the loop taken out, as a program that nests deeper would see it.
- **Each program is rewritten as a logic item's and run on wasmtime 49.0.5 on Mac17,10 (Apple M5 Max).** Each reading is the best of 15 runs, by thread CPU time:
  - 400,000 iterations at depth 16;
  - 100,000 at depth 64.

  The 1-minute load was 24.2 at the start and 18.8 at the end.
- **Operands were chosen for the slowest case.**
  - Divide: a dividend held at its full width by a divisor of 1 or −1, and one driven to 0 by a divisor of 3.
  - Remainder: a full-width dividend just under its divisor, which each step returns whole, and a small one, 2 mod 3. The full-width remainder is the slower, by up to 0.5 ns.
- **A class's units are the least whole number u with t ÷ (u + l) ≤ 0.24 for every instruction in the class.** t is the instruction's time. l is the units of what each nesting adds beside it: 1 for a binary instruction's `local.get`, and 0 for a conversion pair. 0.24 is the record less 4%, since the readings under load run a few percent slower. The last column is read again with these units, at a 1-minute load of 7.3 to 6.8.

  | Nested chain | ns an instruction | ns a unit at one unit | Least units | Units | ns a unit on these units |
  | --- | --- | --- | --- | --- | --- |
  | `i32.mul`, `i64.mul` | 0.712 to 0.713 | 0.356 to 0.357 | 2 | 2 | 0.234 to 0.236 |
  | `div_s`, `div_u` of `i32` and `i64` | 1.599 to 1.732 | 0.799 to 0.866 | 7 | 7 | 0.207 to 0.218 |
  | `rem_s`, `rem_u` of `i32` | 2.592 to 2.835 | 1.296 to 1.417 | 11 | 12 | 0.199 to 0.218 |
  | `rem_s`, `rem_u` of `i64` | 2.580 to 3.118 | 1.290 to 1.559 | 12 | 12 | 0.200 to 0.241 |
  | `trunc_sat` and `convert`, every width and sign, a pair | 2.768 to 2.862 | 1.384 to 1.431 | 6 | 7 | 0.197 to 0.203 |
  | trapping `trunc` and `convert`, every width and sign, a pair | 2.872 to 3.100 | 1.436 to 1.550 | 7 | 7 | 0.200 to 0.207 |
  | the two `reinterpret`s, a pair | 2.362 to 2.370 | 1.181 to 1.185 | 5 | 7 | 0.167 |
  | a `reinterpret` and a `convert`, a pair | 2.370 to 2.374 | 1.185 to 1.187 | 5 | 7 | 0.167 |
  | `trunc_sat` and a `reinterpret`, a pair | 2.840 to 2.846 | 1.420 to 1.423 | 6 | 7 | 0.200 |

- **The web player charges the same units**, since fuel is counted in the rewritten program. Its step ceiling divides by its own record reading, 0.391. Its chains weren't measured here.

## The metering benchmark

- **The benchmark holds `i64.mul`, `i64.div_u`, `f64.convert_i64_u` and `i64.reinterpret_f64`.** An iteration's fuel goes from 74 to 93, so 120,000 iterations a step would pass the benchmark's 10,000,000 fuel budget and trap. It now runs 100,000 iterations a step, about 9.3M fuel. The record is ns per fuel unit, so the number of iterations doesn't move it.
- **The record stays as read**, when every instruction charged one unit. These units are set against it. A re-read needs a benchmark whose instructions all charge one unit: #5364.

## Tests these units contradict

- **Eight acceptance tests pin fuel counted at one unit an integer instruction, or a recording made that way.** On the merge base each passes, or for #212's item without `parallel` passes its fuel check and reads its timing INCONCLUSIVE off a Mac at rest. On these units each fails at that count, not on what it tests:
  - #5335's float-free programs against their recorded bytes and fuel;
  - #2662's golden, whose bake key covers the rewritten program, and its live record, which holds each step's fuel;
  - #212's block fuel (two tests), its step of 0.8M fuel and its item without `parallel`, all counted at one unit an instruction;
  - #959's planted ridge library, whose step then passes the 10,000,000 fuel cap and traps.

  They are retired in `known-failures/` as tests this decision contradicts, and #5409 redrafts their criteria.
- **Four sandbox kit fixtures are re-recorded.** `fuel.fill`, `trap.divide`, `trap.overflow` and `trap.conversion` hold these instructions, so their rewritten function and program hashes change. Each fixture's result, trap kind and trap offset are unchanged.
