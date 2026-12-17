# Blind test for #5723's third criterion

Written blind for #5723 at the base `02d51e66c0` (main) for `#5723.66446f49`: every #3975 test that traps `fuel` at
step 0 is listed in `known-failures/` with its redraft. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

Issue #5723's body; AGENTS.md; `scripts/known-failures-check.mjs` and `scripts/known-lists.mjs` for how `known-failures/`
is read and how a retired skip is shaped; `known-failures/acceptance-212.json`'s retired entries for that shape; and the
test files under `tests/acceptance/3975*/` to find which tests bake #212's 8,000-agent `steer` fixture with budget fuel
1,600,000 and block fuel 700,000, through `tests/acceptance/3975/fixture.ts`'s `crowdBakes` or `crowd`, or inline.

## Which tests

Nine tests, all in suites #3975 owns (`tests/acceptance/3975*/`), the ones whose body bakes that fixture under
deep-logic or the web player:

- `3975/ac1-budget.test.ts`, its one test (bakes 3 steps in both forms before any load gate).
- `3975/ac2-same-bits.test.ts`, both tests (the web player test bakes one_instance first).
- `3975/ac4-planted-sync.test.ts`, the planted sync test (the Node-engine test bakes nothing).
- `3975-oracle/thread-count-determinism.test.ts`, all three tests.
- `3975-redraft-premises/ac4-planted-sync.test.ts`, the planted sync test.
- `3975-redraft-4688/budgets.test.ts`, its one test: the same item inline, with the same budgets; it traps where it
  bakes, on a reference Mac, and is skipped as INCONCLUSIVE before baking elsewhere.

Left out: `ac1-record`, `ac1-verdict-rule`, both `ac3-dirty-pages` (their own `dirty` item, not the crowd), and the
#3976 suites, which the criterion doesn't name (`3976/ac3-overhead.test.ts` bakes the same fixture; it is #3976's).

## The file

`ac3-retired-listed.test.ts`, Node only, reading `known-failures/*.json` through `knownFiles` and `mergeKnown`
(`scripts/known-lists.mjs`), the readers the lanes use:

- `#5723.66446f49 each such test is listed in known-failures/ as a retired skip under its vitest id`: every one of the
  nine ids, in vitest's `<file> › <describe> › <it>` form, is a `skips` entry with `"retired": true`; it names the ones
  that aren't.
- `#5723.66446f49 each such entry names a redraft, another acceptance test file the tree holds`: each entry's `redraft`
  is a `tests/acceptance/<folder>/….test.ts` path, not the retired test's own file, that the tree holds. Which redraft
  each names is left to the implementation.

## Twins

The entries don't exist at the base, so a twin can't edit their lines; both plant a wrong reader of `known-failures/`
in `scripts/known-lists.mjs`' `mergeKnown`:

- `known-lists-drop-first-skip`: drops each part's first list entry, so one trapped test reads as unlisted.
- `known-lists-redraft-missing`: points every entry's redraft at a file the tree doesn't hold.

## Step fuel

None measured: this test runs no binary.
