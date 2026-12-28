# Blind redraft of #3257's drawn tests for #5560: the reference-Mac gate is judgeMachine

Written blind at base `24996ee784` from issues #3257 and #5560, the design (Dogfooding), AGENTS.md
and the code at that commit. The implementing agent doesn't edit these files (AGENTS.md, Proof). A person approves the
swap.

## The dispute

`tests/acceptance/3257/helpers.ts`'s `onReferenceMac` gates the drawn criteria on #1634's `offReferenceMac`, which asks
`scripts/benchmark.mjs`'s `judgeLimit` about the machine with no per-run `idle` readings. Since #4609 that call reads
INCONCLUSIVE ("the cores weren't read") on every machine, reference Macs included, so these tests can never read PASS
or FAIL (#5560, confirmed on a Mac17,10). #5560's Surface names the check for drawn, untimed readings:
`judgeMachine(fingerprint?)` in `scripts/benchmark.mjs`, `{ status: 'PASS', machine }` on a listed reference Mac on
mains, Low Power Mode off, thermal state nominal and the macOS build read, else `{ status: 'INCONCLUSIVE', machine,
reason }`.

## The redraft

`machine.ts`'s `requireReferenceMac` calls `judgeMachine()` in a child process through #1634's `lane`: PASS lets the
reading count; any other status is `INCONCLUSIVE: the drawn criteria run on the reference Mac: <reason>`. It also
stands for #1634's `requireMetal`, since every reference Mac is macOS. Nothing else changes: the same test IDs and
titles, the same fixtures, chains, distances and expected values from #3257, all by import from `../3257/` and
`../1634/`.

| Here | Replaces | Criterion |
|---|---|---|
| `ac3-drawn.test.ts` | the one test of `../3257/ac3-drawn.test.ts` | AC3 `#3257.699e8b81`: within 3 points of 23.4% at 256, 128, 64 and 32 px; the merge base keeps no pixel at 32 px |
| `ac5-keys.test.ts` | only the second test of `../3257/ac5-keys.test.ts` ("two squares sampling the one image at cutoffs 0.5 and 0.3 draw each its own share"); its first test has no gate and stays | AC5 `#3257.d4ceba15` |
| `ac8-taste.test.ts` | the one test of `../3257/ac8-taste.test.ts`; it still writes `target/acceptance/3257/` and reads `tests/acceptance/3257/TASTE.json` | AC8 `#3257.389c0d78` |

The wrong programs stay the originals' (their file headers): the merge base, which AC3 and AC8 build and compare
within the test, and the planted chains in `../3257/chains.ts`. No new twin: the gate is the only change, and its
wrong program is the base itself, where `judgeMachine` is missing and every gated test fails (BASE-FAILURE.txt).

Run as `../3257/README.md` says, with `3257-redraft-5560` for `3257`. It runs alone (`lane.json`): it draws on the GPU
and builds deep-gpu and the merge base's deep-gpu.

## What was read

- Issues #3257 and #5560 (`gh issue view`); `node scripts/design-section.mjs --issue 3257`; docs/technical-design.md
  "Dogfooding" (it has no section headed "The reference Mac"; its mentions of the reference Mac were searched); AGENTS.md.
- At the base: `tests/acceptance/3257/` (helpers, chains, the three gated tests, README, lane.json, tsconfig),
  `tests/acceptance/1634/helpers.ts` (`offReferenceMac`, `lane`, `inconclusive`, `requireMetal`, `useGpu`), the
  shape of `tests/acceptance/1015-redraft-4609/`, and `scripts/benchmark.mjs`'s exports (no `judgeMachine`).
