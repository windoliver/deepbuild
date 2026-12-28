# REDRAFT: #4597 criterion 1 with the scrubber at ≥ 5× the base's p50 throughput

The owner set criterion 1's number on Dec 4, once the port was measured: the Rust scrubber's p50 throughput must be at
least 5× the base `scrub.ts`'s, where it was ≥ 15×. The ≥ 500 MB/s floor on M3/M5 Max, the 1,000-case seeded
chunk-boundary property test, the canary sweep, zero false-negative leaks and the planted twin that drops one base64
offset are unchanged. The criterion now reads:

> Rust scrubber passes the full 1,000-case seeded chunk-boundary property test (raw, URL-encoded, 3-offset standard &
> URL-safe base64, 16–4,096 B secrets) and canary sweep at ≥ 5× p50 throughput (≥ 500 MB/s on M3/M5 Max) with zero
> false-negative leaks; a planted scrubber that drops one base64 offset fails

so its ID moves from `#4597.6607cf3f` to `#4597.fe270f7a`: the first 8 hex digits of the SHA-256 of the criterion's
text, trimmed and with white space collapsed, as `criterionId` in `scripts/proof-change.mjs` works it out. Checked with
node against the text above, which gives `fe270f7a`; the old text gives `6607cf3f` and criterion 2's gives `3808c26d`.
Criterion 2 `#4597.3808c26d` ("Zero regressions across the `packages/evidence` suites") is unchanged and stays in
`tests/acceptance/4597/ac2-regressions.test.ts`.

Written blind, by a job that read only the reworded criterion and the owner's Dec 4 note as the brief quoted them, the
issue's unchanged scope as the brief stated it, the design sections it links (#privacy, #perf, printed by
`node scripts/design-section.mjs`), the design's Dogfooding section and its rule on the reference Macs, AGENTS.md,
GLOSSARY.md, the first draft at `tests/acceptance/4597/` (all of it), `scripts/benchmark.mjs` (`judgeLimit`),
`scripts/proof-change.mjs` (`criterionId`, `tagsWithImports`), `scripts/lanes-lists.mjs` (`lane.json`), and the
redraft `4483-redraft-0b77cdca/` for the house form, at base commit `7ee29e2f5`. It saw no implementation, branch,
other worktree, pull request, stash or later commit. The implementing agent doesn't edit these files (AGENTS.md,
Proof).

## Replaced tests

`ac1-scrubber.test.ts` here runs in place of `tests/acceptance/4597/ac1-scrubber.test.ts`, test for test. Only the
throughput test changes what it judges; the equality and property test, the canary sweep and the planted twin keep
their scene, assertions and expected values, under the new ID.

| Here | Replaces | Change |
|---|---|---|
| `ac1-scrubber.test.ts` | `tests/acceptance/4597/ac1-scrubber.test.ts` (3 tests) | the ID; the throughput test judges the p50 ratio (base ÷ real) at `TIMES_THE_BASE` 5, not 15, and its title and the suite's say five times. The 500 MB/s floor on `Mac15,12` and `Mac17,10`, the helper and output checks before the verdict, and the INCONCLUSIVE skip are the first draft's |
| `helpers.ts` | `tests/acceptance/4597/helpers.ts` | a copy, because the first draft's holds both criteria's IDs and `tagsWithImports` would tag this file with them: `ID` is `AC1 #4597.fe270f7a` alone, `TIMES_THE_BASE` is 5, and the reference, planted and driver fixtures are reached at `../4597/fixtures/`. Every other line is the first draft's |
| `lane.json`, `tsconfig.json` | | why the folder runs alone and its timed file; the type check, as the first draft's |
| `BASE-FAILURE.txt` | | the file run once at the base, and the planted twin's reading |

The first draft's `fixtures/` (the base `scrub.ts` and its modules as the reference, the planted
`drops-base64-offset-2` copy, `driver.ts`) carry no criterion ID, so they are imported or run where they are, not
copied. `fixtures/base-report.json` is criterion 2's and isn't used here.

## Readings where the text leaves a choice (mine)

- **"≥ 5× p50 throughput".** The ratio of the two sides' p50s over the same 64 MiB input, base ÷ real, as the first
  draft read "≥ 15× throughput": the first draft already judged on p50, and the reworded criterion now says so.
- **"(≥ 500 MB/s on M3/M5 Max)".** Kept as the first draft read it: on `Mac15,12` (M3) and `Mac17,10` (M5 Max) the real
  side's p50 must also reach 500 MB/s. On the other reference Macs only the ratio is judged.
- **When the throughput is only a reading.** As in the first draft: off the four reference Macs, or when any 1-minute
  load read during either driver's run is above the core count, the test skips as `INCONCLUSIVE (reading only: …)`
  with both p50s, both MB/s figures, the ratio and the loads. The brief that started this redraft says "at or above the
  cores"; the first draft, which it says to follow, and `judgeLimit` both make only a load above the cores a reading,
  and that is kept. Power source, Low Power Mode and thermal state are not checked, as in the first draft.
- **The owner's note.** The note says moving the text to the helper and back costs about 43 ms a 64 MiB pass even with
  no scan. That cost is inside what the test times: each pass is one synchronous `scrubText` call, as the first draft
  timed it.
- Everything else is the first draft's reading, unchanged: the surfaces, the seeded cases, the chunk-boundary stream,
  "zero false-negative leaks", the canary sweep, the planted twin, and "bridged through the long-lived helper" as a
  process-tree check (see `tests/acceptance/4597/README.md`).

## The wrong programs

| Wrong program | Which program it is | Fails |
|---|---|---|
| `scrubText` in the calling thread, with no native helper | **the merge base** | the throughput test, at "exactly one native helper process served the passes" (`BASE-FAILURE.txt`) |
| base64 at byte offset 2 dropped in both alphabets | the planted `drops-base64-offset-2`, the first draft's | the judge, on the 222 property cases written at offset 2 and on the canary sweep, and on no other form; the planted test asserts exactly that |

No twin is planted for the 5× ratio: a slow program is judged only on a reference Mac at a load below its cores, where
a twin's run can't be counted on, and off it the test reads INCONCLUSIVE, which proves nothing either way.

## Run them

After `npm ci` and `npm run build --workspaces` (the base's `packages/evidence/src/patterns.ts` reads
`dist/patterns.json`, which `node packages/evidence/build-patterns.mjs` writes):

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4597-redraft-fe270f7a --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4597-redraft-fe270f7a/tsconfig.json
```

The folder needs `tests/acceptance/4597/fixtures/` beside it. Running it needs no hub, network, model or GPU.

## What the implementer provides outside this folder

The same as the first draft asks: `scrubText`, `scrubValues`, `scrubPrefix` and `patternMatches` keep their
signatures and exports, stay synchronous and give the base's output on every case; `scrubText` scrubs through one
long-lived native helper process, started once, kept across calls and descending from the Node process that calls it,
under any name but `node`.
