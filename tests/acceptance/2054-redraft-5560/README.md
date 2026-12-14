# Blind redraft of #2054's drawn squares, gated on `judgeMachine` (#5560)

## The dispute

#2054's drawn tests gate their readings on `onReferenceMac`, which asks `offReferenceMac` in
`tests/acceptance/1634/helpers.ts`. That check calls `judgeLimit` in `scripts/benchmark.mjs` with no per-run `idle`
readings. Since #4609 the judge requires one per run, so the check reads INCONCLUSIVE ("the cores weren't read") on
every machine, reference Macs included. The gated tests can then never read PASS or FAIL. #5560 names the machine-only
check for drawn, untimed readings: `judgeMachine(fingerprint?)` in `scripts/benchmark.mjs`. It returns
`{ status: 'PASS', machine }` on a reference Mac on mains power, with Low Power Mode off, the thermal state nominal and
the macOS build read, and `{ status: 'INCONCLUSIVE', machine, reason }` otherwise.

## The redraft

The criterion is #2054's AC2 (`AC2 #2054.e44715ba`), with its expected values unchanged: the 4 m square reads 9.18% of
the 2 m square within 0.2 points and the 6 m square reads 0; the planted `range_word_dropped` reads 25.0% with a lit
third square and fails naming `sq_4m` and `sq_6m`; the planted `light_window_squared` reads 4.6% and fails naming
`sq_4m`. Only the gate changes. `onReferenceMacByMachineCheck` (in `helpers.ts`) still requires Metal first, then asks
`judgeMachine()` through the lane's own `scripts/benchmark.mjs` child process (`lane` in `1634/helpers.ts`). PASS lets
the readings count. INCONCLUSIVE ends the test with `inconclusive(...)` and the judge's reason. Any other answer, or no
`judgeMachine` at all, fails the test, so the gate never passes without the check.

| New test | Replaces |
|---|---|
| `squares.test.ts`, first test (the three squares) | `2054/squares.test.ts`, its first test |
| `squares.test.ts`, second test (planted `range_word_dropped`) | `2054/squares.test.ts`, its second test |
| `squares.test.ts`, third test (planted `light_window_squared`) | `2054/squares.test.ts`, its third test |
| `squares-without-census.test.ts` | `2054-redraft-planted/squares.test.ts`, its one test |
| `squares-dropped-lamp.test.ts` | `2054-redraft-planted-2/squares.test.ts`, its one test |

Each test keeps its original's helpers, fixture and planted twins by importing them from the original folder; nothing
there changes. No new twin is invented: the twins are the originals' `range_word_dropped` and `light_window_squared`.
`lampTheDroppedRangeRecipeDraws` is a copy of the local function in `2054-redraft-planted-2/squares.test.ts`, which that
file doesn't export. The originals' other files (`range.test.ts`, `falloff.test.ts`) don't call the gate and aren't
redrafted.

## Run them

On a Mac with Metal, from the repository root:

    node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/2054-redraft-5560

Each file builds deep-show and deep-gpu, so the folder runs alone (`lane.json`).

## What was read

- Issues #2054 and #5560 (`gh issue view`).
- `node scripts/design-section.mjs --issue 2054`, and `docs/technical-design.md`: Dogfooding and The reference Mac.
- AGENTS.md.
- At base `24996ee784`: `tests/acceptance/2054/`, `2054-redraft-planted/` and `2054-redraft-planted-2/` (their
  squares tests, helpers and lane files); `tests/acceptance/1634/helpers.ts` (`offReferenceMac`, `lane`,
  `inconclusive`, `requireMetal`, `useGpu`); `tests/acceptance/433/helpers.ts` (`useShow`, `useDir`);
  `scripts/benchmark.mjs` (`references`, `fingerprint`, `judgeLimit`; no `judgeMachine`); `scripts/lanes.mjs` (how a
  `lane.json` gives its reason).
