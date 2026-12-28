# #4414 criterion 4, race half: fifth blind draft

Criterion `#4414.afeeed1f`, the race half only: "concurrent `lease()` calls racing across slow `kind.free()` grant at most one exclusive holder". The release half is covered elsewhere and isn't tested here.

## What was read

- Issue #4414 (`gh issue view 4414`).
- The design sections it links (`node scripts/design-section.mjs --issue 4414`): Lease, and One event log.
- The rulings on PR 4627 (issue comment 7392371028), for context only.
- `AGENTS.md`.
- Code at the base `e78fd92d8`, read only to find public surfaces and the twin's anchor lines: `packages/leases/src/index.ts` (the `LeaseTable` interface, `openLeases`), `packages/record/src/index.ts` (`openRecord`, `RecordOptions`), and the lease case of `targets()` in `packages/record/src/lifecycle.ts`.

No PR, no other branch, and no other `tests/acceptance/4414*` folder was read.

## How the criterion is read

Two exclusive `lease()` calls on one key, each from a different holder, both inside the kind's `free()` check at the same moment. Afterwards:

- at most one caller is told `granted`, and
- a table opened fresh on the record folds at most one exclusive holder of the key, and it's the holder that was told `granted`, if any.

A call that is refused, or that rejects because the record refused its append, counts as not granted. Both are allowed.

Two places can race:

1. **Two holders on one table.** Both calls go through one `LeaseTable`.
2. **Two tables opened on one record.** Two `openLeases` on one `RecordStore`, such as two hub processes. Neither table's memory sees the other's grant, so only the record can tell them.

## How the race is forced

The free check is `heldFreeCheck().free`. It counts entries, and when the second call comes in it resolves `inside`. Every call then awaits `gate`, a promise the test opens itself. The test starts both calls and opens `gate` once both are inside, so the race is forced by the test, not by a timer. Nothing in the folder uses `setTimeout`, `setInterval` or a clock.

A sound fix can serialize `lease()` per key across `free()`. Then the second call never gets into the check while the first is in it, and waiting for both inside would hang. It can also refuse the second call before its check. So the test also opens `gate` when a call has settled, or after the second call has had `TURNS_FOR_A_HELD_BACK_CALL` (200) turns of the event loop (`setImmediate`, not a timer) without coming in. The record at the base reads synchronously through `better-sqlite3`, so a call that is not held back reaches the check in microtasks, well inside the first turn. That fallback only decides when to stop waiting on a call that can't come in. It never decides the verdict.

## How it runs

Run it with vitest, from the repo root, once `@deepbuild/config-eval`, `contracts`, `evidence`, `record` and `leases` are built:

```bash
npm run build -w packages/config-eval -w packages/contracts -w packages/evidence -w packages/record -w packages/leases
```

```bash
npx vitest run tests/acceptance/4414-redraft4-ac4
```

Each test opens its own record in a temp folder and takes well under a second. There's no `lane.json`: the folder needs no alone run.

### At the base `e78fd92d8`

The one-table test passes, because the table decides again after the free check. The two-table test fails for the race reason:

```
× #4414.afeeed1f two tables opened on one record, both inside the slow free check at once, leave at most one exclusive holder
AssertionError: granted: ext:acme/first, ext:acme/second: expected 2 to be less than or equal to 1
```

## The planted twin

`twins/grants-every-exclusive/lines.json`, listed under `#4414.afeeed1f` in `twins.json`. Each `find` line occurs exactly once at `e78fd92d8`. The twin breaks both layers that can stop a second exclusive holder:

- **The table** (`packages/leases/src/index.ts`, in `decide()`): an exclusive ask is never blocked by a lease another holder holds on an overlapping key. `blocking` keeps only conflicts for a shared ask. So the table grants every exclusive caller, both before and after the free check. This holds against a fix that decides again after `free()`, one that serializes per key, and one that reserves before the check. Each of those still relies on that decision to refuse the second holder.
- **The record** (`packages/record/src/lifecycle.ts`, in `targets()`): `lease.acquired` returns no object to move, so the lifecycle gate never checks it. It never refuses a second exclusive `lease.acquired` with `move.refused`, whatever guard the lease table carries. So a fix that stops the race at the record, and has the table read that refusal back, lets both grants through too.

With both layers broken, both callers are told `granted` and a fresh table folds two exclusive holders. Both tests fail on it. Applied at the base, both fail with `granted: ext:acme/first, ext:acme/second: expected 2 to be less than or equal to 1`.

The anchors were chosen to survive a likely fix: the `blocking` line in `decide()` and the `case 'lease.acquired':` line in `targets()`. If a fix rewrites either line, the twin goes stale and needs a blind redraft (`scripts/proof-runs.mjs`). One known limit: a fix that also refuses a second exclusive holder through a unique index on the `leases` projection is a third layer. No line at the base can anchor a twin for it.
