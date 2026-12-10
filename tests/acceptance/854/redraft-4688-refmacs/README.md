# Blind redraft for #4688: #854's reference-Mac files' made-up readings judged by idle cores

A blind redraft of `../redraft-refmacs/`'s four test files for #4688, written from #4688's, #854's and #896's issue
bodies, the design (How we know version 0 works; Dogfooding) and base commit `3477ad146`. It read, at the base,
`benchmarks/canvas.mjs` (`judge`), `benchmarks/canvas-judge.mjs`, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
`idleSince`), `scripts/loads-lint.mjs`, `scripts/idle-unread.json` and `tests/acceptance/854/` with its subfolders.

## The rule at the base

Since #4609, `judgeLimit` reads a timing run as loaded when the cores the machine left idle over it, `idle` in thousandths
of a core, are under 1000, and reads INCONCLUSIVE, saying the cores weren't read, when a run gives no `idle`. The
one-minute load no longer decides; it stays in the record as a reading. `node benchmarks/canvas.mjs judge` hands
`judgeLimit` each run's `idle` (`canvas-judge.mjs` `idleOf`) beside its `loadStart` and `loadEnd` (`loadsOf`).

## The made-up readings

Every made-up run gives `idle: IDLE_AT_REST` (4000 thousandths, four cores idle, from `../redraft-3300/helpers.ts`) beside
`loadStart` and `loadEnd` at `LOAD_AT_REST`, which `scripts/loads-lint.mjs` still asks of a made-up reading. Four idle
cores are at least one core on any machine, so no run is loaded, and the fingerprint is a reference Mac's on mains power,
Low Power Mode off and nominal heat, so each judges the same on any Mac:

| File | Reading | What the judge reads |
|---|---|---|
| `idle.test.ts` | `synthetic('idle')` | PASS: 0 frames, 0 wakeups, 0.01% of a core, each window shown |
| `idle.test.ts` | three frames drawn, from frame 1207, 3 wakeups | FAIL on frames (a count), its reason naming 3 frames and frame 1207; wakeups 3 over 1 fails too |
| `idle.test.ts` | one run's window headless, hidden or covered (`runWithWindowNotShown` in `helpers.ts`) | INCONCLUSIVE on the window alone, naming that run; its timings are within their targets |
| `patch.test.ts` | `synthetic('patch')`; `patchRun` at 9 ms and up past patch 180 | PASS at 1 ms; FAIL at p95 9 ms or more in every run, over 4 ms by more than the margin, naming each run's slowest frame and its nodes |
| `replica.test.ts` | `synthetic('replica')`; 700 ms with two pipelines compiled on the first frame | PASS at 150 ms; FAIL, naming the two pipelines |
| `scene-read.test.ts` | `synthetic('read')`; a 2,437-token summary | PASS; FAIL on `summary_tokens` (a count), naming 2,437 tokens, with the summary at 5 ms and the page at 20 ms within their targets |

`synthetic` and `patchRun` are `../redraft-3300/helpers.ts`'s, which already give `idle`. `helpers.ts` here is an
`export *` of `../redraft-refmacs/helpers.ts` (its reference-Mac gate reads `crates/deep-show/reference-macs.json`) that
replaces only `runWithWindowNotShown`, whose run gave no `idle`.

## What is carried as the base has it

Every test of each base file, with its name and criterion IDs (`#854.022ea575`, `#854.ad11ae91`, `#854.0393e70f`,
`#854.3f8dbc12`, `#854.926cdce7`, and `#896.b89e4aff`, moved from #854 to #896), its assertions and messages. The
measured tests, which spawn `node benchmarks/canvas.mjs <task>` and time real runs, are copied unchanged with their
reference-Mac gate; they judge their own five runs with `judgeWithin` and `judgeOver`, and the lane's judge reads the
`idle` the task records for each run (`idleMark`, `idleSince`).

## Run it

```sh
npx vitest run --root tests/acceptance/854/redraft-4688-refmacs --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/854/redraft-4688-refmacs/tsconfig.json
```
