# Blind redraft for #3370: canvas-idle reads a window AppKit never showed as INCONCLUSIVE

A blind redraft of `tests/acceptance/854/redraft-3300/idle.test.ts`, written for #3370's section 2 from the issue's
body and base commit `431cb0f05`. #3370 links no design section.

## Why

The idle file asserted `opened_frames >= 1` on every run before it could tell a window that was never shown from one
that didn't draw. On a locked screen `deep-show live` answers `no_display`, `benchmarks/canvas.mjs`'s idle workload
writes that run as `opened_frames: 0`, and the test failed. Invariant 2: a reading with no shown window is INCONCLUSIVE,
never FAIL.

## What changed

- `idle.test.ts`: every test of redraft-3300's file, each name and ID unchanged, every assertion as written. One
  addition before any of them about a run's frames: the report goes to the lane's judge (`node benchmarks/canvas.mjs
  judge`), and when its `verdict.window` (`shownWindow` in `benchmarks/canvas-judge.mjs`) is not PASS the test skips as
  INCONCLUSIVE with the judge's reason. One new test with made-up readings: a reading with one run's window headless,
  hidden or covered skips naming that run, and its twin with every window shown is read on.
- `helpers.ts`: everything of `../redraft-3300/helpers.ts`, plus `judgedWindowNotShown`, which asks the judge, and
  `runWithWindowNotShown`, a made-up run shaped as the idle workload writes a `no_display` answer.

## Run it

```sh
npx vitest run --root tests/acceptance/854/redraft-3370 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/854/redraft-3370/tsconfig.json
```

`lane.json` runs this folder alone, with `idle.test.ts` timed.
