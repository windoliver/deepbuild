# Acceptance tests for #5442: verdict timing recognizes all four reference Macs

Written blind by the independent acceptance author (AGENTS.md, Proof; design, Dogfooding) from issue #5442 as of
December 12, 2026, issue #28's AC22 (the criterion #5442 names: a verdict from 1,000 runs is computed in under 10 ms on
the reference Mac), the design sections "Numbers version 0 has to hold" (its "The reference Macs" paragraph and the
timing decision rule) and "Dogfooding", and base commit `2a831022ca` (merge of #5554). No implementation, diff, PR,
other branch or anything under `tests/acceptance/28*` was read. The one base surface read is `scripts/benchmark.mjs`:
`judgeLimit` and `fingerprint`, the repo's real timing judgment and machine reading.

The tests feed recorded machine readings (`fixtures/machines.json`: the four reference configurations the design names,
mismatched and unsupported machines, and unqualified conditions) and recorded five-run timings of the 1,000-run verdict
against its 10 ms limit to `judgeLimit`. They run on Linux with no Mac and no timed file; the real reading of AC22 on a
qualifying Mac17,10 or Mac18,1 is not here and stays INCONCLUSIVE until recorded there. At the base `judgeLimit`
already holds the four reference Macs, so these tests pass on it; the two-model exclusion the issue names is in #28's
own table, which this job did not read. Each criterion is proven by its tests failing on its planted twins.

## Criteria

| ID | Criterion | Tests | Twins (`twins/<name>/lines.json`, on `scripts/benchmark.mjs`) |
| --- | --- | --- | --- |
| `#5442.145006b1` | All four reference configurations are admitted when their power and thermal conditions qualify; an unsupported or mismatched machine is INCONCLUSIVE | `reference-macs.test.ts`: four Macs PASS within and FAIL over 10 ms; unsupported model, wrong chip or memory, and the Linux host's own `fingerprint()` are INCONCLUSIVE | `two-reference-models` (Mac17,10 and Mac18,1 dropped), `model-alone-matches` (chip and memory not compared) |
| `#5442.1443915c` | 1,000 runs, under 10 ms and the timing decision rule stay; battery, Low Power Mode or an unknown condition never gives a budget PASS | `reference-macs.test.ts`: battery, unknown power, Low Power Mode on or unknown, thermal fair or unknown, no macOS build are INCONCLUSIVE on each Mac; five runs decide PASS, FAIL (over by more than max(5%, spread)) or INCONCLUSIVE; four or six runs never PASS | `power-not-read` (mains power not required), `margin-without-spread` (margin fixed at 5%) |

## How to run

From the repo root, after `npm ci --no-audit --no-fund` (no build: the development condition resolves sources):

```sh
NODE_OPTIONS=--conditions=development npx vitest run --configLoader native tests/acceptance/5442
node node_modules/typescript/bin/tsc -p tests/acceptance/5442/tsconfig.json
```

`BASE-RUN.txt` holds the run on the base, `TWINS-RUN.txt` the run on each twin.
