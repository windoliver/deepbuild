# 0094: vector instructions in the sandbox

Status: accepted (#3977). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): `sandbox@1` admits WebAssembly 2.0's fixed-width vector instructions, canonicalizes NaN lanes, charges calibrated fuel and marks the pages `v128.store*` writes, and still refuses relaxed vector and atomic instructions. The decisions below are the ones written nowhere else.

## Which lanes are canonicalized

- **Every `f32x4` and `f64x2` result that arithmetic makes**: add, sub, mul, div, sqrt, min, max, ceil, floor, trunc, nearest, `f32x4.demote_f64x2_zero` and `f64x2.promote_low_f32x4`. Engines and CPUs choose different NaN bits there, so the rewrite replaces each NaN lane with `0x7fc00000` or `0x7ff8000000000000`: `v128.bitselect` of the result and the canonical splat under the result's `eq` with itself.
- **Not `abs`, `neg`, `pmin` or `pmax`.** They move bits rather than compute them: the sign ops flip or clear one bit and `pmin`/`pmax` return one operand whole, so every engine gives the same bits already. The core conformance suite asks for those bits exactly (`f32x4.neg` of `nan:0x200000` is `-nan:0x200000`), and canonicalizing them would fail it. The scalar rewrite does canonicalize `abs`, `neg` and `copysign`, and keeps doing so: changing it would change admitted programs' results.
- **Integer lanes and conversions to integers make no NaN**, and `*.convert_*` to float lanes can't either; they pass unchanged.

## How a vector instruction is charged

- **A fuel unit of vector code may run no slower than one the step ceiling already allows.** The step ceiling divides a frame by the metering record's ns per fuel unit, 0.25 in the app on the reference Mac. Some scalar instructions already run slower than that at one unit each: a dependent `f32.add` with its canonicalization takes 0.42 ns a unit. So a vector instruction is charged the least whole units at which a dependent chain of it runs no slower per unit than the larger of two rates: the scalar instruction it stands for, or the record.
- **Four classes, each charged at its slowest measured member:**

  | Class | Units |
  | --- | --- |
  | Plain: memory, bitwise, integer lane arithmetic, comparisons, shifts, integer↔float conversions, swizzles and shuffles | 1 |
  | Float lane arithmetic, rounding and `f32x4.demote_f64x2_zero`/`f64x2.promote_low_f32x4`, which carry their NaN canonicalization; `i32x4.dot_i16x8_s` | 2 |
  | Moves between lanes and scalars: `splat`, `extract_lane`, `replace_lane`, `bitmask`, `all_true`, `any_true` | 3 |
  | `i64x2.mul`, which compiles to a long sequence on arm64 | 9 |

  An instruction that wasn't measured takes its class's units. A block whose instructions are all 1 unit charges as before, so every program without vector instructions rewrites to the same bytes.
- **How it was measured.** 65 vector instructions were measured, each beside a scalar twin. Each program is rewritten as the sandbox rewrites it and run on wasmtime 49.0.5 on Mac17,10 (Apple M5 Max). Its loop holds 16 statements in a dependent chain, `x = op(x, y)` then `y = op(y, x)`, with shift counts read at run time, so the compiler can fold none of them. Each reading is the best of 15 runs of 400,000 iterations. The units then follow from u ≥ (t ÷ b − (k − v)) ÷ v, rounded up and at least 1:
  - t is a statement's time;
  - b is the bound, the larger of the twin's ns a unit and the record's;
  - k is the statement's instructions and v its vector instructions.

  A twin whose chain took under one cycle a statement was folded by the compiler (`i32.extend16_s`, `i64.xor`, `i32.eqz`), so it sets no bound and the record does. The 1-minute load was 35 to 129, from other builds on the machine, so the best run is the reading.

  | Instruction | ns a statement | Twin, ns | Bound, ns a unit | Units at least |
  | --- | --- | --- | --- | --- |
  | `i32x4.add` | 0.464 | `i32.add`, 0.232 | 0.250 | 1 |
  | `i16x8.add_sat_s` | 0.713 | `i32.add`, 0.232 | 0.250 | 1 |
  | `f32x4.sub` | 1.871 | `f32.sub`, 1.665 | 0.416 | 2 |
  | `f32x4.nearest` | 0.971 | `f32.nearest`, 0.831 | 0.277 | 2 |
  | `f32x4.div` | 2.699 | `f32.div`, 2.557 | 0.639 | 2 |
  | `i32x4.dot_i16x8_s` | 1.156 | `i32.mul`, 0.697 | 0.250 | 2 |
  | `i8x16.all_true` with `i32x4.splat` | 1.868 | `i32.eqz`, folded | 0.250 | 3 each |
  | `i32x4.extract_lane` with `i32x4.splat` | 1.161 | `i32.clz`, folded | 0.250 | 2 each |
  | `i64x2.mul` | 2.987 | `i64.mul`, 0.694 | 0.250 | 9 |
- **The web player charges the same units,** since fuel is counted in the rewritten program. Its step ceiling divides by its own record reading.

## Why a mutable `v128` global is two `i64` globals

- **The web player's engine can't read one.** JavaScript throws on a `v128` global's `value`, so the logic module in a browser couldn't checkpoint, hash or restore it, and a save holds 8 bytes a global.
- **So in a logic item's program the rewrite keeps each mutable `v128` global as two mutable `i64` globals**, its low and high halves, exported as `sandbox.global.<i>` and `sandbox.global.<i>.high`. `global.get` rebuilds the vector with `i64x2.splat` and `i64x2.replace_lane 1`; `global.set` stores both `extract_lane`s. A checkpoint, a save, the step and deep hashes and the web player read 16 bytes as two globals they already knew how to read, and a program without a `v128` global rewrites to the same bytes as before.

## Why a relaxed instruction names its offset

- **`relaxed_simd` is its own refusal now, not part of `simd`.** Its results are allowed to differ between CPUs, which is exactly what the sandbox can't admit, so check names it with the proposal `relaxed_simd`, the instruction, its function and its offset in the program as written.
