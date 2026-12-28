# Acceptance tests for #4910: #252's flock is refused at check since the value proof (#1397)

Written first, from issue #4910, the design and base commit 4989395ea (origin/main), by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## The criterion

`#4910.48aa5357`: "The flock in #252's suite checks, and \`machines.test.ts\` reads its own criterion again: the flock
at step 1,800 compares on its recording machine and reads \`same_machine\`"

The ID is the first 8 hex digits of SHA-256 over the `- [ ] ` line's text as the issue body holds it (its backslashes
before backticks kept), trimmed, white space collapsed (`criterionId` in scripts/proof-change.mjs).

## What was read

- Issue #4910.
- AGENTS.md; docs/technical-design.md (Dogfooding; Failing on an assertion) and docs/canvas-primitives.md (GPU
  operators, as data: Operator input, Compile, validate and cache; Carried state; Determinism class).
- At the base: tests/acceptance/252/ (README, helpers.ts, machines.test.ts, tsconfig.json, BASE-FAILURE.txt);
  crates/deep-canvas-effects/src/{values,check,graph}.rs (the operator value check, `seed` and an input's `range`);
  scripts/proof-runs.mjs (the before lane, twins and `lines.json`, the at-assertion rule), scripts/lanes.mjs and
  scripts/lanes-lists.mjs (`lane.json`, #252 under `shared: the GPU`), scripts/comment-ratchet.mjs (a blind suite's
  files hold no comments); tests/acceptance/3689/ (twins) and 4903/ (a recent suite's shape).
- The base run of #252's machines suite at this base: both tests fail at helpers.ts:415, flock_grid refused,
  `operator.value` overflow.

## What each test asserts, and why

Both are in `flock-checks.test.ts`, each a top-level test tagged `#4910.48aa5357`, and use only #252's surfaces:
its helpers (`flockOps`, `run`, `answered`, `useBin`, which builds `deep-gpu` with cargo) and its
`machines.test.ts`.

1. **each operator of #252's flock checks on its own: accepted, at both ring budgets its suite uses.** The flock as
   #252's helpers write it (`flockOps`, at `DEFAULT_RING` as machines.test.ts uses and `FORCED_RING` as ring.test.ts
   uses), each operator sent to `deep-gpu run`'s `check_operator`, as #252's `withEstimates` does before any frame.
   It expects every operator's outcome to read `accepted`, and shows the issues when one doesn't. This is the
   criterion's first half, "the flock in #252's suite checks", read directly.
2. **#252's machines.test.ts runs and passes: its flock at step 1,800 compares on its recording machine and reads
   same_machine.** It runs `vitest run --root tests/acceptance/252 --no-file-parallelism machines.test.ts` as a child
   process with Vitest's JSON reporter, and expects the report to hold the criterion's own test
   (`#252.3f867a9b on the recording machine the flock at step 1,800 passes its recording ...`) exactly once, passed;
   every test of the file passed; and the run exited 0. That test asserts the golden reads class `same_machine`, the
   unshifted recording PASSes and a one-ulp shift FAILs on the recording machine (it compares there), and both read
   INCONCLUSIVE under another GPU. So its passing is the criterion's second half, read through the file the issue
   names.

Each asserts with plain `expect(...).toEqual`/`toBe` on values in this file, never `toThrow`.

## Run them

They build and run `deep-gpu` on Metal, as #252's suite does, so `lane.json` keeps the folder alone (`shared: the
GPU`, the reason #252 is listed under in scripts/lanes.mjs) and lists the file as slow: the child run steps a 262,144
boid flock to step 1,800.

```sh
npm ci                                     # once, if node_modules is missing
npx vitest run --root tests/acceptance/4910 --no-file-parallelism
npx tsc -p tests/acceptance/4910/tsconfig.json   # type-check
```

Off macOS #252's own test fails as `INCONCLUSIVE:`, so the second test fails there, never passing.

## The base

Both fail at their own assertion at 4989395ea; `BASE-FAILURE.txt` has the messages. Three of the flock's four
operators are refused there, not only `flock_grid`: `flock` and `flock_density` too.

## The planted wrong program

The issue's fix is #252's fixture, under the test paths, so the before lane lays it over the merge base and both tests
pass there. `twins.json` names one twin, `twins/check-ignores-storage-range/lines.json`: the operator value check
drops a storage input's declared range. `twins/README.md` says how each test fails on it.
