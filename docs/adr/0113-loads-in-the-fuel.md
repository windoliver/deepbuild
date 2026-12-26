# 0113: loads in the fuel

Status: accepted (#5771). The design states the units under Logic: sandbox (`docs/canvas-primitives.md`). This records how they were read.

## The bound

- **A dependent chain through memory is held to ADR 0107's bound, the Mac18,1 record less 4%: 0.197 × 0.96 = 0.18912 ns a unit.** At one unit a load, an `i32.load` pointer chase ran at 0.831 ns a unit on the reference Mac, over four times the bound.
- **Units for loads, not a bound of another kind.** A step that walks a list or a tree spends its time on loads, so they have to charge what they cost, as ADR 0095 found for floats.

## The method

- **ADR 0107's probe and rule**: each chain nested 16 and 64 levels deep (400,000 and 100,000 iterations), each depth the best of 15 runs by thread CPU time less a loop-alone run, in the app's wasmtime under `rewrite_as(Mode::Logic)`. Three rounds from one run, each VALID by the machine's state alone (thermal state nominal, a one-minute load under 4). The probe lived on `scratch/5771-load-probe` and never merges.
- **A chain's time t is the slower of its two depths**, each the minimum of the three rounds. With l its level's other units, its load needs the least whole u with t ÷ (u + l) ≤ 0.18912, and a class is charged its slowest member's u.
- **Each load reads its next address from what it loaded**: a scalar load straight, or through `wrap`, `reinterpret` or a mask back to an `i32`; a vector load through the cheapest `extract_lane`. The addresses follow one cycle through one 64 KiB page, so the core can't predict the next one. Byte loads follow a cycle through 256 bytes.
- **A store is read on a store read back by a load at the same address.**

## The reading

Run `mac5771a` on Mac18,1 (Apple M6, on mains power), 2026-12-21, at one-minute loads of 2.78, 2.30 and 1.58 before its three rounds. The three rounds give every chain the same unit, and no chain's time spread more than 0.015 ns a level, except `i64.store16` read back by `i64.load16_u` (0.244), which needs no unit either way.

| Class | Units | Slowest reading (ns a level) |
| --- | --- | --- |
| Scalar load, every width | 5 | `i32.load` 0.831, alone in its level |
| `v128.load` | 6 | 2.088, through `i32x4.extract_lane` |
| `v128.load8x8`, `16x4`, `32x2`, signed and unsigned | 8 | `v128.load16x4_u` 2.506 |
| `v128.load32_zero`, `v128.load64_zero` | 9 | 2.716 |
| `v128.load8_splat` to `load64_splat`; `v128.load16_lane` to `load64_lane` | 10 | `v128.load32_splat` 2.925; `v128.load16_lane` 3.134 |
| `v128.load8_lane` | 14 | 3.867 |
| Store, scalar and vector | 1 | `v128.store32_lane` read back by `v128.load32_lane` 4.599, within the bound at the lane load's 10 |

- **Stores stay 1.** Every chain of a store read back by a load runs within the bound once its load charges its units. wasmtime forwards a scalar store's value to the load that reads it back, so those chains read 0.10 to 0.75 ns a level.

## What it leaves open

- **A chain through more memory than the L1 cache holds runs past the bound.** One 64 KiB page fits the reference Mac's L1 cache. A chase over a larger memory waits on the next cache level, so it runs slower per unit. Charging a load for that would multiply every program's load charges by that wait, so the bound holds for memory that fits the cache.
