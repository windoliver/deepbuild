# Blind redraft of #15's budget criterion: the evidence store's timings

Written blind at base `cc45e8cc9` (main) for one criterion of issue #15 ("Evidence store"). The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

The criterion, `#15.f616fdc1`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: storing a 5 MB screenshot takes
> under 50 ms; redaction adds under 10 ms per MB of text; retention over 30 days of evidence finishes in under 10 s

## What was read

Issue #15's body and #4609's body. `AGENTS.md`; `docs/technical-design.md` (How we know version 0 works: every task
carries its own budgets, the reference Macs, the loaded run; How runs become one of five verdicts). `scripts/benchmark.mjs`
(`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `compare`, `validateBudgets`, `approvedItems`),
`scripts/budget-tasks.mjs`, `scripts/perf.mjs` (how it finds the merge base), and the task files
`benchmarks/tasks/0003-evidence-put-5mb.json`, `0004-evidence-redact-text.json`, `0005-evidence-retain-30d.json`. The
headers of `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`, `scripts/alone-lint.mjs`
and the lane file rules in `scripts/lanes-lists.mjs`. For form: `../1018-redraft-4688/`, `../980-redraft-4688/`,
`../262-redraft-1830/`. The store's surface from `../15/README.md` ("The surface under test", and its note on the perf
tasks) and `../15/helpers.ts`, imported read-only. Nothing of the store's implementation, its tests or the first
draft's test files was read.

## Criterion to tests

All four tests are in `budgets.test.ts`, each titled with `#15.f616fdc1`.

| Part of the criterion | Test | How |
|---|---|---|
| compared with the merge base | `each of the three timings has a perf-lane task …` | The design puts the merge-base comparison in the perf lane: 20 samples a side, a regression is a p50 more than 50% above the merge base's. The composed `benchmarks/budgets.json` must hold `evidence-put-5mb`, `evidence-redact-text` and `evidence-retain-30d` (the ids the first draft's README names) with a margin of at most 0.5, and `validateBudgets` must accept it against the merge base's (`git merge-base HEAD origin/main`, as `perf.mjs` finds it) with the approvals on the commits between. No merge base fails `BLOCKED:`. |
| storing a 5 MB screenshot under 50 ms | `storing a 5 MB screenshot takes under 50 ms …` | A run is one `put` of a fresh seeded 1280×1366 PNG, stored uncompressed so it is at least 5 MiB, declared `png`, through a journey's connection. The span is the `put` call. Checked after each run: stored under the SHA-256 of its bytes, size recorded, slot `captured`, one file at `<root>/ab/cdef…`, read back byte for byte. |
| redaction adds under 10 ms per MB of text | `redaction adds under 10 ms per MB of text …` | A run is 8 MiB of seeded log text, written to a `text` sink in chunks of 65,521 bytes (so plants are cut across chunks), with 16 held values and `API_TOKEN` passed for the run, and a plain `put` of the same bytes; the two go in alternating order. The reading is (text − plain) ÷ 8 ms per MiB, floored at 0. The text holds every 500th line a plant: a held value in one of its raw, URL-encoded (both hex cases) and base64 (offsets 0, 1, 2, both alphabets) forms, the token, or an `AKIA…` key. Checked after each run: label `complete`, none of the plants left in the stored bytes, and every sampled plain line stored byte for byte. |
| retention over 30 days under 10 s | `retention over 30 days of evidence finishes in under 10 s …` | A run is a fresh store holding 36 days of 500 files a day (2 KiB each, seeded), one put a minute on the store's clock, then one `retain` 36 days after the first. Of the six expired days, one file in 50 is cited and one in 50 archived. The span is the `retain` call, in seconds. Checked after each run: exactly the uncited expired files are removed, gone from `get` and from disk, and every other file is kept. |

## Timing (#4609)

- Five runs after one warm-up run, each run's `idle` read by `idleMark()` before and `idleSince()` after it (a put
  shorter than 100 ms has its idle read over a window waited out to 100 ms, as the design allows), and its one-minute
  load beside it as a reading. `judgeLimit` gets `limit`, `runs`, `fingerprint()`, `loads` and `idle`.
- PASS passes, FAIL fails, BLOCKED fails with `BLOCKED:`. INCONCLUSIVE (off the four reference Macs, battery, Low Power
  Mode, thermal state, a run with under one core idle, the cores unread, or five runs that straddle the limit) skips
  with a note starting `INCONCLUSIVE:`, never a pass.
- The functional checks run on every machine, before the judge.
- "Compared with the merge base" for the per-call limits is not timed here: the base side is the perf lane's run of the
  three tasks in the local preflight, which this suite holds to existing and to the design's margin.

## Wrong programs it must fail on

The implementer plants these against the source; this job writes none.

- A put that makes extra full copies of the bytes, or hashes them more than once (puts over 50 ms on a reference Mac).
- A put that syncs every file and folder on each write, or reads every stored record before writing.
- A put that skips intake or the write to make the time (fails the slot, layout or read-back check).
- A scrub with a quadratic pass, such as re-scanning everything held so far on every chunk, or building each value's
  encoded forms anew for every chunk (over 10 ms per MiB).
- A scrub that skips the text, a form or a chunk boundary to make the time (fails on a plant left in storage), or that
  drops lines it should keep (fails the byte-for-byte sample).
- A retention pass that reads and hashes every file, or looks up the cited and archived hashes in a list for each file
  (over 10 s for 18,000 files).
- A retention pass that removes nothing, or removes cited or archived files (fails the removal check).
- Perf tasks for the three timings missing, with a margin over 0.5, or changed against the merge base's without an
  approval (fails the first test).

## Run it

From the checkout root, on a reference Mac, alone (`lane.json`):

```sh
npm ci --no-audit --no-fund
NO_COLOR=1 npx vitest run tests/acceptance/15-redraft-budget --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/15-redraft-budget/tsconfig.json
```

No cargo and no hub: it runs in the test's process from the TypeScript sources. It writes about 40 MB a retention
store and 16 MiB a redaction run under the OS temp folder, and removes them. Expected wall time is a few minutes,
most of it building the six retention stores.

## What was run

Only untimed checks on a Mac outside the line: `tsc --noEmit` on this folder (clean), the comment and wait ratchets,
the alone lint and the loads lint. The test itself has not been run on any machine.
