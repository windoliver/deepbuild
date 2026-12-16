# 0099: popcnt and ctz in the fuel

Status: accepted (#5408). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): `i32.popcnt` and `i64.popcnt` charge 15 fuel units and `i32.ctz` and `i64.ctz` 2, so a step's fuel bounds its time against the metering record. The decisions below are the ones written nowhere else.

## Why these two, and why units

- **ADR 0096 left them at one unit, and they ran slower than the record.** The step ceiling divides a frame by the metering record's ns per fuel unit, 0.25 in the app on the reference Mac (Mac17,10). #5367's probe there read `i32.popcnt` at 3.478 ns an instruction, `i64.popcnt` at 3.553 and `i32.ctz` at 0.474, each nested as tightly as a program can write it.
- **`popcnt` moves its value to the vector registers and back on arm64**, and `ctz` is a bit reverse and a count, two dependent instructions. Every other unary integer instruction is one instruction or none.
- **Units, not a slower record, for ADR 0095's and 0096's reasons.** A record of the `popcnt` chain would cut every step ceiling to about a fourteenth, for programs without it too. Charging the two instructions keeps every other program's ceiling and fuel as they were.

## Which instructions, and how many units

| Instructions | Units |
| --- | --- |
| `i32.popcnt`, `i64.popcnt` | 15 |
| `i32.ctz`, `i64.ctz` | 2 |
| `i32.clz`, `i64.clz`, `eqz`, the `extend`s and `i32.wrap_i64` | 1, as before |

- **A class's units are the least whole number u with t ÷ u ≤ 0.24 for each instruction in it**, as in ADR 0096. t is the instruction's time on the record's Mac. A unary instruction adds nothing else to a nesting, so nothing beside it shares its units. 0.24 is the record less 4%.
- **`popcnt` takes 15 and `ctz` 2 on the record's own readings.** 3.553 ÷ 15 is 0.237 and 0.474 ÷ 2 is 0.237.
- **`clz`, `eqz`, the `extend`s and `wrap` stay at one unit.** Each takes one cycle or none, about 0.21 ns on the Mac18,1 below. Scaled to the Mac17,10 as `popcnt` and `ctz` scale, that is about 0.24, at or under the bound.
- **A vector `i8x16.popcnt` keeps its ADR 0094 units.** That decision calibrates a vector unit against the scalar instruction at one unit or the record, whichever is slower, and this decision changes no vector instruction.
- **Every other instruction keeps its units**, so a program without `popcnt` or `ctz` rewrites to the same bytes and spends the same fuel.

## How it was measured

- **Each chain is `x = op(…op(x)…)`, read at depths 16 and 64.** The difference between the depths gives one instruction's time with the loop taken out. Each reading is the best of 15 runs of 200,000 iterations, by thread CPU time, of the program rewritten as a logic item, on wasmtime 49.0.5.
- **Cranelift folds a chain of `eqz`, of one `extend` or of `wrap` and `extend` to one instruction**, so such a chain costs nothing a level. Each was also read paired with `clz`, which doesn't fold, and its time is the pair's less `clz`'s.
- **No Mac17,10 was reachable**, so every instruction was read on the reference Mac18,1 (Apple M6, mains power, thermal state nominal at start and end, 1-minute load 9.7 to 8.0). There `popcnt` and `ctz` run 0.88 times their Mac17,10 readings, and the other instructions are scaled by the same factor.

  | Nested chain (Mac18,1) | ns an instruction | ns a unit at one unit | ns a unit on these units |
  | --- | --- | --- | --- |
  | `i32.popcnt`, `i64.popcnt` | 3.144 to 3.147 | 3.144 to 3.147 | 0.210 |
  | `i32.ctz`, `i64.ctz` | 0.416 to 0.419 | 0.416 to 0.419 | 0.208 to 0.210 |
  | `i32.clz`, `i64.clz` | 0.206 to 0.208 | 0.206 to 0.208 | the same |
  | `i32.eqz`, each `extend8_s`, `extend16_s` and `i64.extend32_s`, each beside `clz` | 0.205 to 0.212 | 0.205 to 0.212 | the same |
  | `i32.wrap_i64` and `i64.extend_i32_s` beside `i64.clz`, the pair | 0.210 | 0.105 | the same |
  | `i32.wrap_i64` and `i64.extend_i32_u`, or `i64.eqz` and `i64.extend_i32_u`, beside `i64.clz` | 0 | 0 | the same |
  | `popcnt` and `ctz`, a pair, both widths | 3.558 to 3.566 a pair | 1.779 to 1.783 | 0.209 to 0.210 |

- **The Spark (arm64 Linux, not a reference Mac) read the same order**: `popcnt` 3.37 ns, `ctz` 0.51, `clz` 0.26, at a 1-minute load of 18.
- **The web player charges the same units**, since fuel is counted in the rewritten program.
- **The metering benchmark holds neither instruction**, so its fuel and the record are unchanged.

## Tests these units contradict

- **Two acceptance tests record fuel or rewritten bytes of programs that hold `i32.popcnt`, counted at one unit.** On these units each fails on that recording, not on what it tests:
  - #5367's `unchanged.rs`, whose programs leave out #5367's instructions but hold `i32.popcnt`;
  - #5409's redraft of #5335's `float_free.rs`, whose float-free programs hold it too.

  They are retired in `known-failures/` as tests this decision contradicts, each naming its blind redraft at these units.
