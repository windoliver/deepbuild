# Acceptance tests for #4414, criterion 4, release half (second redraft)

Drafted blind from issue #4414 as saved for this job, the owner's reading of the criterion, `docs/technical-design.md`
(Lease, and the event log), `AGENTS.md`, and the base commit `e78fd92d8`, which has no implementation of the issue.

Run from the repo root:

```sh
npx vitest run tests/acceptance/4414-redraft2-ac4/
npx tsc -p tests/acceptance/4414-redraft2-ac4/tsconfig.json
```

## The criterion and how it is read

`#4414.afeeed1f`: "Calling `release()` on a run lease before `process.tracked` + `process.ended` (or `run.ended`) is
refused; concurrent `lease()` calls racing across slow `kind.free()` grant at most one exclusive holder". This suite
covers the release half only.

Read under the owner's delegation from the design's Lease section: a lease ends when its holder has ended and every
process the supervisor recorded for it is proven gone. So `release()` of a run lease is refused between the run's
`process.starting` and its `process.tracked` (or `run.cleaned`), refused while a tracked process still runs, and
allowed when the run has no `process.*` event at all.

"A run lease" is read as the lease the table's `release()` documents as ending with its run: a session's lease taken
for one run (`Caller.run` set), here an exclusive `cpu.slot` lease, as the gate runner takes one.

"Refused" is read as: `release()` either rejects or resolves without a release time, the record gains no
`lease.released` for the lease, and the lease is still in `leases()` of the table and of a table opened fresh on the
same record. Either way of refusing passes, since the issue names neither.

## Surfaces

`openLeases` from `@deepbuild/leases`, on a real record from `@deepbuild/record`'s `openRecord` (a SQLite file in a
temporary folder removed after each test). Process events are appended as the supervisor writes them: writer `core`,
subject the run, `process.starting@1` `{ run, cwd }`, `process.tracked@1` `{ run, pid, start, pgid, cwd, token }` and
`process.ended@2` `{ run, pid, used }`.

## Tests

All three in `release.test.ts`, each named with `#4414.afeeed1f`:

1. A run with `process.starting` and nothing after it: release is refused and the lease stays held, in the table and
   in a fresh fold.
2. A run with a tracked process still running: release is refused; after its `process.ended` release ends the lease,
   and the record and a fresh fold agree.
3. A run with no `process.*` event: release ends the lease.

Tests 2 and 3 pass at the base; they keep a fix from refusing every run lease or never ending one.

## Wrong programs

- The merge base: `release()` reads only `process.tracked`/`process.ended`, so with only `process.starting` it ends
  the lease. Test 1 fails there at its first assertion:
  `release before process.tracked ended the lease at 1796299200000: its process may be starting: expected 1796299200000 to be undefined`.
- Twin `release-ignores-starting` (line form, `packages/leases/src/index.ts`): right after `release()` finds the
  lease, it ends a session's run lease whenever no tracked process of the run is running, ignoring a
  `process.starting` with no `process.tracked`. Its anchor is the two lines `const h = this.held.get(lease);` and
  `if (!h) return undefined;` (lines 532-533 at the base, each found once). It compiles under the package's tsconfig,
  and test 1 fails on it with the same assertion. It relies on the fix keeping `processes(run).running` and
  `end(h, proof)`; if those are renamed the twin reads BLOCKED and goes to a blind redraft.

## What this suite leaves open

- The other half of the criterion: concurrent `lease()` calls racing across a slow `kind.free()`.
- `run.cleaned` (or `run.ended`) after `process.starting` with no `process.tracked`, which the reading says lets the
  release through: no test here.
- Leases whose holder is no session (`ext:` packages, the supervisor's `core` leases) taken for a run.
- The `KEPT = 64` eviction of end proofs named in the issue's scope.
