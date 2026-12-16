# 0100: vector instructions in the fuel

Status: accepted (#5365). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): a vector instruction charges 1, 2, 3, 5, 6, 7, 11, 13 or 16 fuel units by its class, so the tightest dependent chain of it runs no slower per unit than the metering record. This replaces ADR 0094's section on how a vector instruction is charged; the rest of ADR 0094 stands.

## Why the bound is the record alone

- **ADR 0094 bounded a vector unit by the slower of two rates: the scalar instruction it stands for at one unit, or the record.** The step ceiling divides a frame by the record's ns per fuel unit, 0.25 in the app on the reference Mac (Mac17,10). Since ADRs 0095, 0096 and 0099, every scalar instruction that ran slower than the record charges its own units, so the scalar twins now run within it and the record is the bound.
- **ADR 0094 also read each instruction as a chain of statements, `x = op(x, y)`.** Each instruction then carries a `local.get` and a `local.set`, which run nearly free, so the units it set were low. Nested as tightly as a program can write them (ADR 0095's method), at ADR 0094's units:
  - float lane arithmetic ran at 0.47 to 1.89 ns a unit;
  - moves between lanes and scalars at 0.39 to 0.83;
  - conversions, narrows, saturating and multiplying lane instructions, and one-operand lane instructions at 0.35 to 1.41.
- **Units, not a slower record, for ADR 0095's reasons.** A record of the slowest chain would cut every step ceiling to under a seventh, for programs without vector instructions too.

## Which instructions, and how many units

| Units | Instructions |
| --- | --- |
| 1 | two-operand instructions that take one cycle pair: integer `add`, `sub`, `min`, `max` and `avgr_u`; every comparison but `ne`; the shifts; `and`, `or`, `xor`, `andnot`, `bitselect`, `swizzle` and `shuffle`; `v128.const`; every load and store |
| 2 | `v128.not`, integer `neg`, float `abs` and `neg`, `i8x16.popcnt`, the `extend`s and `extadd_pairwise`; saturating `add` and `sub`, `i16x8.mul`, `i32x4.mul`, the `extmul`s and `i16x8.q15mulr_sat_s` |
| 3 | integer `abs`; `i32x4.trunc_sat_f32x4` and `f32x4.convert_i32x4`; every `ne`; `pmin` and `pmax` |
| 5 | float `min` and `max`; `i32x4.dot_i16x8_s`; the `narrow`s; `f64x2.convert_low_i32x4`; every `splat` and `extract_lane` |
| 6 | float `add`, `sub` and `mul`; `i32x4.trunc_sat_f64x2_zero`; every `replace_lane` |
| 7 | `ceil`, `floor`, `trunc` and `nearest`; `f32x4.demote_f64x2_zero` and `f64x2.promote_low_f32x4` |
| 11 | `f32x4.div`, `i64x2.mul`, `v128.any_true`, every `all_true` and `i64x2.bitmask` |
| 13 | `f64x2.div`, `f32x4.sqrt`, `i16x8.bitmask` and `i32x4.bitmask` |
| 16 | `f64x2.sqrt` and `i8x16.bitmask` |

- **Each class is charged at its slowest member.** An instruction's least units u are the least whole number with t ÷ (u + l) ≤ 0.24, as in ADR 0096. t is its time in a nested chain. l is what each nesting adds beside it: 1 for a two-operand instruction's `local.get`, 2 for `bitselect`'s two, and 0 for a one-operand instruction. 0.24 is the record less 4%.
- **The float lane instructions keep their canonicalization uncharged**, as the scalar ones do (ADR 0095). Its `eq` and `bitselect` are part of each instruction's time.
- **A move between the lanes and the integer registers comes in pairs in any chain.** One instruction leaves the lanes (`extract_lane`, `any_true`, `all_true` or `bitmask`) and one comes back (`splat` or `replace_lane`). Each pair was read with every partner, and the units are split so every pair's sum covers it:
  - `splat` takes 5;
  - `replace_lane` takes 6, since a pair through its scalar operand runs about 0.47 ns slower than through a `splat`;
  - the instruction that leaves the lanes takes the rest.

  A float `extract_lane`, `splat` or `replace_lane` stays in the vector registers and runs at a quarter of the integer pair's time. It takes its class's units anyway, so one class serves every lane width.
- **Loads and stores keep one unit, as scalar ones do.** A chain through memory runs above the record whatever it holds:
  - a nested `i32.load` pointer chase reads 0.93 ns a unit;
  - a `v128.load` chase reads 0.39 ns a unit on these units, its `extract_lane` included;
  - a lane store read back by a lane load reads 0.40.

  Bounding memory latency is one decision for scalar and vector loads together, #5771's.
- **Every scalar instruction keeps its units**, so a program without a vector instruction rewrites to the same bytes and spends the same fuel.

## How it was measured

- **Each chain is nested, one instruction a level, read 16 and 64 levels deep.** Each reading is the best of 15 runs by thread CPU time: 400,000 iterations at depth 16 and 100,000 at depth 64. Each program is rewritten as a logic item and run on wasmtime 49.0.5 on Mac17,10 (Apple M5 Max). The fuel a level is the run's fuel less the same loop's with no level. A class's units use the slower of the two depths.
- **The operands come in at run time, so the compiler can fold none of them.** Lanes come from `i64x2.splat` of parameters, and the shift count from a parameter.
- **Every vector instruction but `v128.const` was read: 236 instructions in 335 chains.**
  - A two-operand instruction whose lowering differs by operand was read both ways. `i64x2.mul` runs 20% slower through its second operand, and its units cover that.
  - The compiler folds a chain of `abs`, `neg` or `not` on itself, and integer `min`, `max`, `and`, `or`, `andnot` or `xor` with one operand repeated. Those were read with two operands alternating, or beside an `i32x4.add` whose time was taken out.
- **The 1-minute load was 15 to 25 throughout**, from other builds on the machine, so the best run is the reading.

  | Units | Slowest chain at ADR 0094's units, ns a unit | Slowest chain on these units | ns a level | ns a unit |
  | --- | --- | --- | --- | --- |
  | 1 | 0.240 (`i16x8.shl`) | `v128.xor`, operands alternating | 0.470 | 0.235 |
  | 2 | 0.471 (`i64x2.extend_low_i32x4_s`) | `i8x16.neg` beside `i32x4.add` | 0.954 a pair | 0.238 |
  | 3 | 0.703 (`i32x4.trunc_sat_f32x4_u`) | `f64x2.pmin` | 0.935 | 0.234 |
  | 5 | 1.173 (`f64x2.convert_low_i32x4_u`) | `i8x16.narrow_i16x8_u` | 1.431 | 0.239 |
  | 6 | 1.409 (`i32x4.trunc_sat_f64x2_s_zero`) | `i8x16.extract_lane_s` into `i32x4.replace_lane` | 2.838 a pair | 0.236 |
  | 7 | 0.837 (`f32x4.nearest`) | `f32x4.demote_f64x2_zero` into `f64x2.promote_low_f32x4` | 3.319 a pair | 0.237 |
  | 11 | 0.861 (`f32x4.div`) | `i8x16.all_true` into `i32x4.splat` | 3.821 a pair | 0.239 |
  | 13 | 1.530 (`f32x4.sqrt`) | `f32x4.sqrt` | 3.029 | 0.233 |
  | 16 | 1.889 (`f64x2.sqrt`) | `i8x16.bitmask` into `i32x4.splat` | 5.033 a pair | 0.240 |

- **The web player charges the same units**, since fuel is counted in the rewritten program. Its step ceiling divides by its own record reading, 0.391. Its chains weren't measured here.
- **The metering benchmark holds no vector instruction**, so its fuel and the record are unchanged.

## Tests these units contradict

- **Three acceptance tests record seeded programs' fuel, and those programs hold `i32x4.splat`, `i32x4.extract_lane` and, in one, `i32x4.mul`.** Each passes at the merge base and, on these units, fails on those programs' fuel, not on what it tests:
  - #5335's float-free programs (`5335-redraft-5408/float_free.rs`): 147 of 300 differ;
  - #5367's programs without its instructions (`5367-redraft-5408/unchanged.rs`): 112 of 300;
  - #5408's programs without `popcnt` or `ctz` (`5408/unchanged.rs`): 92 of 300.

  Each is retired in `known-failures/` and redrafted blind at these units in `5335-redraft-5365/`, `5367-redraft-5365/` and `5408-redraft-5365/`.
- **#214's Gray-Scott steps its 128 × 256 grid in `f64x2` lanes, four passes a step.** At the merge base a step charges 6,678,025 of its 8,000,000 `budget.fuel`. On these units it traps fuel at step 0, at that budget and at the 10,000,000 cap, so it writes no colors. The two tests in `214-redraft-5376/ac8-gray-scott.test.ts` and the one in `214-redraft-5674/ac9-taste.test.ts` take their surface from it. They are retired in `known-failures/`, and #5773 redrafts their criteria at these units.
