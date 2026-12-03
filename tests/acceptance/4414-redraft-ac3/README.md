# Blind redraft for #4414: an exclusive lease is never acquired over by another holder

Written blind by a job that saw only issue #4414, the design and base commit `e78fd92d8`. No implementation existed.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

It covers one criterion, tag `#4414.3d3e4467`: "Appending `lease.acquired` for holder `H2` while `H1` holds an active
`exclusive` lease on the same `(host, kind, key)` is refused by `lifecycle.ts` (`move.refused`)".

## What was read

- Issue #4414 as of December 3, 2026, with its evidence-status note: the finding is claimed from a code read, so the
  tests reproduce it on a real record rather than trusting it.
- The design: `node scripts/design-section.mjs --issue 4414 --all` (Lease, One event log) and docs/technical-design.md's
  Lifecycles section (a move no row allows is refused, the event stays in the log, `move.refused` names the object,
  state, event and table; a change to a table is a contract change). AGENTS.md.
- At the base, for surfaces only: `packages/record/src/{index,lifecycle,projections}.ts`,
  `packages/contracts/schemas/{lease.machine@1,lease.acquired@4,move.refused@1}.json`, `scripts/proof-change.mjs`
  (`criterionId`), `scripts/twins-lint.mjs`, `scripts/lanes-lists.mjs` (`laneLists`), and the suites `570` and
  `953-redraft-3442` for form.

## What it checks

`exclusive.test.ts` opens a real `@deepbuild/record` store on a temp SQLite file and appends, as the core, H1's
`lease.acquired@4` (exclusive) on `local/port/5173`, then H2's on the same resource: exclusive in the first test (live
and after `rebuild()`), shared in the second. Each expects exactly one `move.refused` naming H2's event, the event
`lease.acquired` and a `lease.machine@<n>` table (the version is left open, since tightening the table is a contract
change that may bump it), none for H1's, H2's event still in the log, and H1 the only active (`held` or `stale`)
holder of that resource in the `leases` table.

## Wrong program

`twins/gate-grants-every-acquire` makes `gate()` in `packages/record/src/lifecycle.ts` let every `lease.acquired`
through as it lets a pre-gate event through on a rebuild, so no acquire is ever refused. Both tests must fail on it.
The twin finds the line `else if (!gated) moves.push(...)` in `gate()`; if the fix rewrites that line, the twin needs
a redraft.

## Run it

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4414-redraft-ac3
node node_modules/typescript/bin/tsc -p tests/acceptance/4414-redraft-ac3/tsconfig.json
```

From the checkout's root after `npm ci`. It takes a few seconds. It needs no lane of its own and need not run alone:
it builds no binary, judges no timing and shares nothing but a fresh temp folder per test, so it has no `lane.json`
(any `lane.json` makes a folder run alone and needs a `binary`, `timing` or `shared:` reason). On the base both tests
are expected to fail: no `move.refused` is recorded and H2 replaces H1 in the `leases` row.
