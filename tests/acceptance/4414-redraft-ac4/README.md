# Blind redraft for #4414, criterion 4: release() refused before its run's proof, one exclusive holder across a slow free check

Written blind by a job that saw only issue #4414, the design and base commit `e78fd92d8`. It covers one criterion,
`#4414.afeeed1f`:

> Calling `release()` on a run lease before `process.tracked` + `process.ended` (or `run.ended`) is refused; concurrent
> `lease()` calls racing across slow `kind.free()` grant at most one exclusive holder

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #4414 as of December 3, 2026, with its evidence-status note: its findings were read from code, not
  reproduced, so these tests are the reproduction.
- The design: `node scripts/design-section.mjs --issue 4414 --all` (Lease, Data). AGENTS.md.
- At the base, for surfaces only: `packages/leases/src/index.ts` (`openLeases`, `LeaseTable.lease`, `release`,
  `declare`, `leases`), `packages/record/src/index.ts` (`openRecord`, `append`, `raw`), the schemas
  `process.tracked@1`, `process.ended@2` and `lease.*`, the callers of `release()` in `packages/{gate,hub,extension-host}`,
  `tests/acceptance/3862/world.ts` and `tests/acceptance/953-redraft-3442/` for form, `scripts/proof-change.mjs`
  (`criterionId`) for the tag.

## The tests

Each test opens the real `@deepbuild/record` store on a temp SQLite file and the real `@deepbuild/leases` table, with a
declared exact kind `test.port`. Only the caller-supplied free check is a stand-in: it answers free after 150 ms.
`process.tracked` and `process.ended` are appended to the record as the core, as the supervisor appends them.

- `release.test.ts`: a run lease released with no `process.tracked` for its run is refused (it throws or resolves
  without a time), no `lease.released` lands, and a table folded fresh from the record still holds it and refuses
  another holder. A run lease with a tracked process is refused until that process's `process.ended` is recorded,
  then released once.
- `race.test.ts`: two holders call `lease()` on one table for one exclusive key while the free check is slow: exactly
  one grant, the other refused as `held`. Two tables open on one record race the same way: at most one call is
  granted (the other may be refused or rejected), and a table folded fresh from the record shows one exclusive holder.

`run.ended` names no schema at the base, so the `run.ended` branch of the criterion isn't tested here.

## Twins

`twins.json` names two, each as lines in `packages/leases/src/index.ts`:

- `release-ends-at-once`: `release()` ends any lease it finds, with no check of its run's processes.
- `grant-skips-second-decision`: `lease()` grants on the decision it took before the free check, never deciding again
  after it answers.

## Run them

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/4414-redraft-ac4
node node_modules/typescript/bin/tsc -p tests/acceptance/4414-redraft-ac4/tsconfig.json
```

From the checkout's root with the repo's Node. The folder takes a few seconds and needs no shared resource.
