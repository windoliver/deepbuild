# Blind redraft for #4688: #854's replica made-up readings (redraft-4688-b)

A blind redraft of `tests/acceptance/854/redraft-3300/replica-redraft.test.ts`, written for #4688 from the issue, the
design and base commit `3477ad146` ("Merge pull request #5149 …", main on 2026-12-08). It proves #854's criterion
`#854.0393e70f`: "A replica reaches its first settled frame in 300 ms from spawn; a planted replica that compiles its
pipelines on the first frame fails, naming the pipelines". Nothing outside this folder changed.

## What was read

- `AGENTS.md`, `GLOSSARY.md`; issue #4688's body.
- `node scripts/design-section.mjs --issue 4688`: How we know version 0 works (a timing run is loaded when its idle
  cores are under one core's worth, #4609) and Dogfooding.
- `benchmarks/canvas.mjs` (`judgeEfficiency`), `benchmarks/canvas-judge.mjs` (`loadsOf`, `idleOf`, `named`),
  `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`), `scripts/loads-lint.mjs`, `scripts/idle-unread.json`.
- `tests/acceptance/854/` and its subfolders, `redraft-3300/` most of all.

## The tests

`replica-redraft.test.ts` carries the three tests of `redraft-3300/replica-redraft.test.ts`, each name and its ID
unchanged. The first, the measured planted replica, is copied as the base file has it. Its helpers come from
`../redraft-3300/helpers.ts`, which re-exports `../helpers.ts` and gives `synthetic`'s replica runs `idle`.

## How the made-up readings give what the judge reads

`node benchmarks/canvas.mjs judge` hands `judgeLimit` each run's `idle` (`idleOf`), and at the base `judgeLimit` reads a
run with under 1000 thousandths of a core idle, or no `idle`, as loaded: INCONCLUSIVE. The one-minute load no longer
decides. So each made-up run here gives `idle: IDLE_AT_REST`, 4000 thousandths (four cores), in place of the load:

- The twin of the second test, five runs of 150 to 154 ms with no pipeline compiled on the first frame, on a reference
  Mac's fingerprint, every run four cores idle: `judgeLimit` reads it unloaded and within 300 ms, PASS.
- Every reading whose first frames compiled a pipeline reads FAIL on `first_settled_ms` before `judgeLimit` is reached,
  its reason naming those pipelines, whatever the times, the idle cores or the fingerprint.

The idle cores are written in the reading, not read from the machine that judges, so each verdict is the same on any Mac.
