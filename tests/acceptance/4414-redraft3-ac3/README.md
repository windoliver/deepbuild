# #4414, third criterion, blind redraft 3

Tag `#4414.3d3e4467`: appending `lease.acquired` for holder `H2` while `H1` holds an active `exclusive` lease on the same `(host, kind, key)` is refused by `lifecycle.ts` (`move.refused`).

## How it runs

`exclusive-hijack.test.ts` opens the real record store (`packages/record`'s public entry) on a SQLite file in a temp folder and appends, as the core, two `lease.acquired@4` events on `{host: local, kind: port, key: 5173}`, both `exclusive`: first for `session:H1`, then for `session:H2`. It reads the log back for `move.refused` and the `leases` projection through `table('leases')`. It is a plain fast vitest file: it reads no clock and starts no process.

## How the criterion is read

- Refused means: the record appends exactly one `move.refused`, written by the core, whose `event_id` is H2's `lease.acquired`, whose `event` is `lease.acquired` and whose `table` is a lease machine table. H1's own acquisition is not refused.
- The refusal holds in what the record keeps, not only in the log: after H2's attempt the `leases` projection's active rows (`held` or `stale`) for that `(host, kind, key)` name H1 alone.
- At the base, H2's acquisition is read as a new lease, moves `requested -> held`, and its row replaces H1's, so the test fails there at the `move.refused` count: the reason the criterion names.
- Left open, so not pinned: the lease machine table's version, the refused object's name and the state the refusal names (the issue moves the projection to an `id` key, which may change how a lease is named), the `guard` field, and whether the `leases` table keeps other, non-active rows for H2's refused attempt.
- An `exclusive` request against a `shared` holder, also in the issue's Scope, is not in this criterion's text and is not tested here.

## Twin

`twins/lifecycle-lets-another-holder-acquire` plants, in `gate` of `packages/record/src/lifecycle.ts`, a move to `held` for any `lease.acquired` that no table row allows, in place of its refusal: the lifecycle gate lets H2's acquisition through, the wrong program the criterion names. Its anchor line occurs once at the base `e78fd92d8`. The test fails on it at the `move.refused` count.

## Ambiguity

- The criterion names `lifecycle.ts` as what refuses: a fix that refused only in the leases kernel (`packages/leases`) would leave the record taking H2's append, and this test fails it. That is read as intended.
- No `lane.json`: the folder needs no alone run, and a lane file here puts its folder in the alone block.
