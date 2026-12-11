# 0094: vector instructions in the sandbox

Status: accepted (#3977). The design states the outcome under Logic: sandbox (`docs/canvas-primitives.md`): `sandbox@1` admits WebAssembly 2.0's fixed-width vector instructions, canonicalizes NaN lanes, charges calibrated fuel and marks the pages `v128.store*` writes, and still refuses relaxed vector and atomic instructions. The decisions below are the ones written nowhere else.

## Which lanes are canonicalized

- **Every `f32x4` and `f64x2` result that arithmetic makes**: add, sub, mul, div, sqrt, min, max, ceil, floor, trunc, nearest, `f32x4.demote_f64x2_zero` and `f64x2.promote_low_f32x4`. Engines and CPUs choose different NaN bits there, so the rewrite replaces each NaN lane with `0x7fc00000` or `0x7ff8000000000000`: `v128.bitselect` of the result and the canonical splat under the result's `eq` with itself.
- **Not `abs`, `neg`, `pmin` or `pmax`.** They move bits rather than compute them: the sign ops flip or clear one bit and `pmin`/`pmax` return one operand whole, so every engine gives the same bits already. The core conformance suite asks for those bits exactly (`f32x4.neg` of `nan:0x200000` is `-nan:0x200000`), and canonicalizing them would fail it. The scalar rewrite does canonicalize `abs`, `neg` and `copysign`, and keeps doing so: changing it would change admitted programs' results.
- **Integer lanes and conversions to integers make no NaN**, and `*.convert_*` to float lanes can't either; they pass unchanged.

## How a vector instruction is charged

READINGS

## Why a mutable `v128` global is two `i64` globals

- **The web player's engine can't read one.** JavaScript throws on a `v128` global's `value`, so the logic module in a browser couldn't checkpoint, hash or restore it, and a save holds 8 bytes a global.
- **So in a logic item's program the rewrite keeps each mutable `v128` global as two mutable `i64` globals**, its low and high halves, exported as `sandbox.global.<i>` and `sandbox.global.<i>.high`. `global.get` rebuilds the vector with `i64x2.splat` and `i64x2.replace_lane 1`; `global.set` stores both `extract_lane`s. A checkpoint, a save, the step and deep hashes and the web player read 16 bytes as two globals they already knew how to read, and a program without a `v128` global rewrites to the same bytes as before.

## Why a relaxed instruction names its offset

- **`relaxed_simd` is its own refusal now, not part of `simd`.** Its results are allowed to differ between CPUs, which is exactly what the sandbox can't admit, so check names it with the proposal `relaxed_simd`, the instruction, its function and its offset in the program as written.
