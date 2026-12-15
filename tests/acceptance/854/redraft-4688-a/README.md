# Blind redraft for #4688: #854's replica made-up readings, with each run's idle cores

A blind redraft of `tests/acceptance/854/redraft-3300/replica-redraft.test.ts`, written for #4688 from the issue, the
design and base commit `3477ad146` ("Merge pull request #5149 …"). It carries every test of that file, each name with
its ID `#854.0393e70f` unchanged, and its measured test (the planted replica, spawned and timed) as written. Nothing
outside this folder changed.

## What was read

- AGENTS.md, GLOSSARY.md; issue #4688's body.
- `docs/technical-design.md` through `node scripts/design-section.mjs --issue 4688`: How we know version 0 works (a
  timing run is loaded when the cores left idle over it are under one core's worth; a run whose idle cores can't be
  read is INCONCLUSIVE) and Dogfooding.
- `benchmarks/canvas.mjs` (`judge`, `judgeEfficiency`), `benchmarks/canvas-judge.mjs` (`loadsOf`, `idleOf`, `named`),
  `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `references`), `scripts/loads-lint.mjs`,
  `scripts/idle-unread.json`, and `tests/acceptance/854/` with its subfolders.

## How the made-up readings give what the judge reads

`node benchmarks/canvas.mjs judge` hands `judgeLimit` each run's `idle` (`idleOf`), in thousandths of a core, as
`idleSince` reads it over a run. `judgeLimit` reads a run with under 1000, or none read, as loaded: INCONCLUSIVE. It
compares `idle` with one core only, not with the judging machine's core count, so a reading that gives it judges the
same on any Mac.

Every made-up run here carries `idle: IDLE_AT_REST` (4000, four cores idle) beside `loadStart` and `loadEnd` at
`LOAD_AT_REST`, which the judge keeps as a reading that decides nothing:

- the twin within 300 ms with no pipeline compiled on its first frame, on the reference fingerprint (Mac15,7, mains
  power, Low Power Mode off, nominal, a release build), reads PASS;
- a reading whose first frames compiled a pipeline reads FAIL on `first_settled_ms` naming the pipelines, which
  `judgeEfficiency` decides before any timing rule, so on the reference Macs and off them alike.

Both the test's own runs (`madeUpRunWithCoresIdle`) and the base report (`synthetic('replica')` from
`../redraft-3300/helpers.ts`, whose runs give `idle` too) come from there; no helper of this folder's own was needed.

## Run it

```sh
npx vitest run --root tests/acceptance/854 redraft-4688-a --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/854/tsconfig.json
```

The measured test builds and times as `../README.md` says.
