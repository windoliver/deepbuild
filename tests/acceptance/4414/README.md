# Acceptance tests for #4414: the lease kernel's projection key, exclusive gate, early release and free-check race

Written first, blind, by a job that saw only issue #4414, the design and base commit `e78fd92d8`. No implementation
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4414 as of December 2, 2026: its evidence-status note, three findings, Scope, four acceptance criteria and
  Proof, and its one comment (the cited lines are still on `main`, unreproduced). Epic #4366 was not read.
- The design: `node scripts/design-section.mjs --issue 4414 --all` (Lease, and Data). AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/leases/src/index.ts` (`openLeases`, `declare`,
  `lease`, `release`, `leases`), `packages/record/src/{index,lifecycle,projections}.ts` (`openRecord`, `append`,
  `raw`, `table`, `rebuild`, the gate and `move.refused`), the schemas `lease.*`, `process.tracked@1`,
  `process.ended@2` and `move.refused@1`, `formal/tla/README.md`, `scripts/proof-change.mjs` (`criterionId`),
  `scripts/twins-lint.mjs` and `scripts/proof-runs.mjs` (`twinOverlay`). The suites `4468` (format, and the TLC test
  copied here) and `3862` (how a suite opens a record and a lease table).

## Run them

```sh
npm ci
npm run build --workspaces
NO_COLOR=1 JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4414 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4414/tsconfig.json
```

Run from the checkout's root with the repo's Node. It runs alone by its `lane.json` (binary: TLC under Java).

- **Needs:** for `model.test.ts` only, a Java runtime as `JAVA` and the TLA+ tools' jar as `TLA2TOOLS`. If no Java runs,
  or `TLA2TOOLS` names no file, the model tests fail with a message starting `BLOCKED:`, never a pass. The other files
  need nothing outside the repo.
- **Safety:** each test opens the real `@deepbuild/record` store on a SQLite file in its own temp folder
  (`ac4414-<random>`) and the real `@deepbuild/leases` table on it, and removes the folder after. No hub runs, no
  process is started or signalled; the process IDs in `process.tracked` are numbers the test writes, never read.

## Criteria to tests

Each tag is `#4414.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed and with white space
collapsed, as `criterionId` computes it from the issue's body.

| Tag | Criterion | File | Test |
|---|---|---|---|
| `#4414.cfa0f330` | Hardened `LeaseKernel.tla`, 0 violations | `model.test.ts` | TLC checks formal/tla/LeaseKernel.tla with its .cfg and finds 0 violations of MutualExclusion, NoProjectionOverwrite, NoEarlyRelease |
| `#4414.cfa0f330` | | `model.test.ts` | TLC finds each of MutualExclusion, NoProjectionOverwrite, NoEarlyRelease violated by some planted formal/tla/LeaseKernel.\<plant\>.cfg beside the model |
| `#4414.6d603120` | Hosts, shared and pool holders persist as distinct rows and survive rebuild | `projection.test.ts` | two hosts on one port, two shared holders of one screen and four cpu.slot/slow pool holders each persist as a distinct held row … and a full log rebuild leaves the table identical |
| `#4414.3d3e4467` | H2's `lease.acquired` over H1's active exclusive lease is `move.refused` | `lifecycle.test.ts` | lease.acquired for H2 while H1 holds an active exclusive lease … is refused with a move.refused, H1 keeps the key, and H2 on another host is not refused |
| `#4414.3d3e4467` | | `lifecycle.test.ts` | lease.acquired for H2 while H1's exclusive lease … is stale, still active, is refused with a move.refused |
| `#4414.afeeed1f` | Early `release()` refused; racing `lease()` across slow `free()` grants at most one | `release-and-race.test.ts` | release() of a run lease before process.tracked and process.ended is refused, and only once … proven ended does it release |
| `#4414.afeeed1f` | | `release-and-race.test.ts` | two lease() calls racing for one exclusive key across a slow kind.free() grant at most one exclusive holder |

### Model (`#4414.cfa0f330`)

The first test is 4468's, with the model `LeaseKernel`: the `.tla` and `.cfg` exist in `formal/tla/`, the `.cfg` has
an `INVARIANT(S)` section naming the three invariants, the `.tla` defines each (`Name ==`), and TLC prints no
`is violated`, `Error:` or `TLC threw`, prints `Model checking completed. No error has been found.` and exits 0.

The second runs TLC on every other `LeaseKernel.*.cfg` in `formal/tla/` and asserts there is at least one, that TLC
reports an invariant violated under each, and that each of the three invariants is reported violated under one of
them. It is the model's planted twin: a model whose checks hold on every program proves nothing, and the base's three
counterexamples are what the planted configs are for, as `formal/tla/README.md` lays out its own model's plants.

### Distinct rows (`#4414.6d603120`)

Through the real lease table (its `cpu.slot` a pool of 5 on 10 cores, so `slow` holds 4), the test takes: `test.port`
`3000` exclusive on `local` and on `spark`, `test.screen` `screen-1` shared by two holders, and four exclusive
`cpu.slot`/`slow` leases, as `packages/gate/src/exec.ts` takes them. It asserts that the `leases` projection's held
rows, read as host, kind, key, holder and mode, are exactly those eight; that `record.rebuild()` leaves the table's
rows equal, value for value, to the live ones; and the same eight after it. On the base the PK `(kind, key)` keeps
three.

### Exclusive gate (`#4414.3d3e4467`)

The test appends `lease.acquired@3` events as `core` straight to the record. H1 takes `local` `test.port` `3000`
exclusive, H2 takes the same key on `spark`, then H2 on `local`. Asserted: exactly one `move.refused` names H2's local
event, with `event` `lease.acquired` and `table` `lease.machine@1`; none names H1's or H2's spark event; the local key's
held rows are H1's alone. The second test marks H1's lease `lease.stale` first, and H2's acquisition is still refused,
since a stale lease is still its holder's. On the base both are moved to `held`.

### Early release and the race (`#4414.afeeed1f`)

`release()`: a session holder with a run takes `cpu.slot`/`slow`. `release()` at once is refused (it rejects or
resolves undefined), no `lease.released` is recorded and the table still lists the lease. After a `process.tracked`
for the run it is still refused. After that process's `process.ended`, `release()` citing it resolves with a time and
one `lease.released` is recorded. On the base the first `release()` ends the lease.

The race: two lease tables on one record, standing for two writers, each declaring `test.port` with a free check that
the test answers itself (the caller-supplied `free`, the one mock), so no timer sets the order. Both ask for `8080`
exclusive at once. Once the first table's check has been called, and the second's has too or its call has settled,
the test answers the first check true, waits for the first call's result, then answers the second check true.
Asserted: exactly one is granted, the first; the projection holds that one holder; a table
opened afterwards on the record holds that one holder. On the base the second table decides again after its free
check without reading the log, and both are granted.

## Twins

In line form (`twins/<name>/lines.json`), named in `twins.json`. Each plants one wrong program at a line the base
holds and the Scope gives no reason to change.

| Twin | Criterion | Plants |
|---|---|---|
| `leases-keyed-by-kind-and-key` | `#4414.6d603120` | `projections.ts`'s table helper keeps the `leases` PK `(kind, key)` whatever the change declares |
| `acquire-moves-past-refusal` | `#4414.3d3e4467` | the gate moves a `lease.acquired` its table refuses, as it does an ungated event, so no `move.refused` |
| `release-skips-process-proof` | `#4414.afeeed1f` | `release()` ends any held lease before reading its run's processes |
| `lease-decides-on-its-first-read` | `#4414.afeeed1f` | the table reads the log only once, so a decision after a slow free check never sees another writer's grant |

The model criterion has no line-form twin: a blind job can't know the lines of a model that doesn't exist yet. Its
planted configs, asserted by its second test, stand in for one.

## Readings where the issue and the design leave a choice

- **The model's place** is `formal/tla/LeaseKernel.tla` with `LeaseKernel.cfg`, beside #4468's model, and its plants
  are `LeaseKernel.<plant>.cfg` there, as `formal/tla/README.md` lays them out. "Exhaustive", "multi-host, shared,
  pool and exclusive" and "monotonic ULIDs" are the model's to state; the test doesn't parse its body.
- **"Distinct rows"** is read through the columns the Scope keeps (`host, kind, key, mode, holder, state`), never the
  new key's name. Pool leases are `exclusive`, as the gate runner takes them; the record must keep four of them.
- **"Survive full log rebuild identically"** is `record.rebuild()` and the rows of `record.table('leases')` compared
  value for value in the table's own key order.
- **"Active"** is `held` or `stale`, the states the base reads as holding a key.
- **"Refused by `lifecycle.ts` (`move.refused`)"** is read as the append resolving and the record holding one
  `move.refused` naming the event, not as the append rejecting.
- **"Refused" for `release()`** is a rejection or an undefined result, with no `lease.released` recorded and the lease
  still listed. `run.ended` with no tracked processes, and the `KEPT` eviction, are in the Scope, not a criterion, and
  aren't read.
- **"Concurrent `lease()` calls"** are two lease tables on one record, standing for two writers (the Scope's "external
  record appends"). Two calls on one table already decide again after the free check on the base. The test answers
  the first free check before the second, so which one wins is fixed.

## Not asserted

- The issue's Proof asks for the full `@deepbuild/leases` and `@deepbuild/record` suites; the implementer runs and
  reports them.
- `crates/deep-record` (#4376) and `lease.machine@1`'s new guard by name: only the record's behaviour is read.
