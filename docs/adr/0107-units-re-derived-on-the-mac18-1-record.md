# 0107: units re-derived on the Mac18,1 record

Status: accepted (#5364). The design states the units and the ceilings under Logic: sandbox and Logic: work across steps (`docs/canvas-primitives.md`). This records how they were read.

## The record

- **The metering record holds one reading: the reference Mac18,1 (Apple M6, macOS 26B7131), 0.197 ns a unit in the app and 0.199 in headless Chrome**, on ADR 0104's benchmark at fuel 9,230,009 a step and 80 its twin. The owner chose on 2026-12-18 to drop Mac17,10's reading, which was of the old benchmark at fuel 4,800,007 and no longer matches what the benchmark spends.
- **The bound is the record less 4%, 0.197 × 0.96 = 0.18912 ns a unit**, as ADR 0096 sets it; the owner chose it over the record itself.
- **Step ceilings follow**: the 4 ms classes reach the 10,000,000 cap in the app and in a browser at 30 and 60 Hz, and the 2 ms classes' are 7,614,213 in the app and 7,537,688 in a browser.

## The method, fixed before the readings that set it

- **A probe of 356 chains, each nested as tightly as a program writes it, at depths 16 (400,000 iterations) and 64 (100,000)**, each depth the best of 15 runs by thread CPU time less a loop-alone run, in the app's wasmtime under `rewrite_as(Mode::Logic)`. It lives on a scratch branch only and never merges.
- **The owner's rule, "Minimum of three"**: three rounds, each VALID by the machine's state alone before any number is read (mains power, a one-minute load under 4 at both ends, no other process over 50% CPU), from one run. Each chain and depth takes the minimum of its three readings. Run `mac5364f` gave three VALID rounds at loads 2.5 to 3.6. Earlier runs (b, d, e) were judged INVALID or short of three and none of their numbers is used.
- **Every class reads the same unit in each of the three rounds alone as in their minimum**, so none is unsettled.
- **A chain's time t is the slower of its two depths.** With l its level's other units, its instruction needs the least whole u with t ÷ (u + l) ≤ 0.18912. A class is charged its slowest member's u. A chain beside a partner (an `abs` beside `i16x8.add_sat_s`) takes the partner's time off first. A pair of one class splits its need in half, rounded up. A lane pair (an `extract_lane`, `bitmask`, `any_true` or `all_true` with a `splat` or `replace_lane` back) must have its two units sum to its need.

## The units

| Class | Was | Now | Slowest reading |
| --- | --- | --- | --- |
| Scalar float add, sub, mul, min, max, copysign, abs, neg | 6 | 7 | `f32.add` 1.458 ns a level |
| Scalar float ceil, floor, trunc, nearest, demote, promote | 7 | 8 | `f32.ceil` 1.459 |
| Scalar float div | 11 | 14 | `f64.div` 2.715 |
| Scalar float sqrt | 15 | 18 | `f64.sqrt` 3.345 |
| Integer mul | 2 | 3 | `i32.mul` 0.622 |
| Integer div | 7 | 8 | `i32.div_u` by 1 1.534 |
| Integer rem | 12 | 14 | `i64.rem_s` 2.716 |
| Integer and float conversion, reinterpret | 7 | 7 | `i32.trunc_sat_f32_s` into `f32.convert_i32_s` 2.507, 14 the pair |
| `popcnt` | 15 | 17 | `i32.popcnt` 3.136 |
| `ctz` | 2 | 3 | `i32.ctz` 0.413 |
| Vector, the one-unit class | 1 | 2 | `i32x4.add` and the other integer binaries 0.414 |
| Vector 2 | 2 | 3 | `i8x16.neg` beside `i16x8.add_sat_s` 0.418 |
| Vector 3 | 3 | 4 | `i8x16.ne` 0.831 |
| Vector 5 | 5 | 6 | `i8x16.narrow_i16x8_s` 1.250 |
| Vector 6 | 6 | 7 | `f32x4.add` 1.458 |
| Vector 7 | 7 | 8 | `f32x4.ceil` 1.458 |
| Vector 11 | 11 | 12 | `all_true` into `splat`, 18 the pair, `splat` at 6 |
| Vector 13 | 13 | 14 | `f32x4.sqrt` 2.504 |
| Vector 16 | 16 | 18 | `f64x2.sqrt` 3.343; `i8x16.bitmask` into `splat`, 24 the pair |

- **A vector load or store and `v128.const` stay 1.** The probe measured no memory chain, which #5771 bounds, and a constant depends on nothing. `v128.bitselect` needs 1 alone but sits in the one-unit class, which charges 2.
- **Scalar one-unit instructions stay 1, though `i64.clz` reads 0.205 ns a level, over the bound.** The benchmark is a chain of them, so its reading is their time, and a record read on them can't be bounded below itself. Charging them 2 would double the benchmark's fuel and halve the record, the loop ADR 0104 ended. They run at the record, 4% over the bound, and a step of them runs at most that much past its ceiling.
