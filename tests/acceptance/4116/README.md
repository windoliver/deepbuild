# #4116 acceptance tests

Written blind from issue #4116, docs/technical-design.md (Dogfooding) and base commit 08d10ec350.

| Criterion | ID | File | What the test checks |
|---|---|---|---|
| `tests/acceptance/3863/keys.test.ts`'s two `#3863.2f53c694` tests are retired by a `skips` entry under the owner's tag, and a blind redraft holds what the Lease paragraph says of a star inside a name; a table that reads `src/*.ts` as a plain name fails it | `#4116.3be7044e` | `retired.test.ts` | For each of the two tests (`src/*.ts`, `src/a*`), the known lists merged by `scripts/known-lists.mjs`'s `readKnown` hold a `skips` entry with exactly its ID, a non-empty `approval`, and a `redraft` under `tests/acceptance/` that exists in the tree and holds a test file naming `#4116.3be7044e`. The redraft itself (lease behavior, and the plain-name table failing it) is the other blind job's, in `tests/acceptance/3863-redraft-4116/`. |
| `packages/leases/test/keys.test.ts` passes whole, and no entry under `failures` in `scripts/known-failures.json` names this issue | `#4116.da963e1b` | `keys.test.ts` | (1) Runs `packages/leases/test/keys.test.ts` with the repo's vitest (JSON reporter): every test passed, none failed or skipped, and vitest exits 0. (2) The merged `failures` (`scripts/known-failures.json` with its `known-failures/*.json` parts) hold no entry whose ID or reason names `#4116`. |

Inputs: the issue body, the design, AGENTS.md, and at the base `scripts/known-lists.mjs`, `scripts/known-failures-check.mjs`, `known-failures/acceptance-3863.json`, `known-failures/packages-leases.json`, `packages/leases/test/keys.test.ts`.

At the base three tests fail at their assertions: no `skips` entry exists for either #3863 test, and three `failures` entries name #4116. The leases-run test of `#4116.da963e1b` can't rely on the base: the before lane lays in the change's own `packages/leases/test/keys.test.ts`, which then passes on the base source. So it has a planted twin (`twins.json`, line form): `root-keys-granted` stops `settle` in `packages/leases/src/index.ts` refusing a key that starts at a single `/`, and the file's `refuses /src/a.ts, naming it: starts at /` case then fails, so the test fails at its assertion.

Setup: `npm ci` and `npm run build --workspaces` (the leases test imports built workspace packages).
