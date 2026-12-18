# Acceptance tests for #5939: the five hub tests whose stops go unheld because their repos' checks are never approved

Written blind at base `e85beb58f4`, from issue #5939's body, `docs/technical-design.md` and `AGENTS.md`, and the base's own files. No branch, pull request, comment or other session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criterion to tests

| ID | Criterion | Tests (`held-stops.test.ts`) |
| --- | --- | --- |
| `#5939.bd44171f` | each test's repo has its checks approved before the stop, through the hub's own approval path, and the five tests pass with their assertions unchanged | one test per named test: `gate-stop: a claim citing a file the session never read goes back naming it`, `gate-stop: a claim's check runs in a checkout of its snapshot, in the fast lane`, `gate-stop: a fast-lane check that fails sends the stop back in the same reply`, `gate-stop: a later stop on the same claim counts only its own hold`, `claim-replay: recorded after the replayed call, so the stop keeps the claim` |

Each test holds its one named test to the criterion's three conditions, in this order:

1. **Assertions unchanged.** Every line holding `expect(` in that test's body (from its `it('<title>'` line to its closing `}, <timeout>);`) equals, in order, the lines the base holds, pinned in `fixtures/base-assertions.json` (read from `packages/hub/test/gate-stop.test.ts` and `claim-replay.test.ts` at the base). The approval may be added anywhere; no assertion may change, move out or go.
2. **The hub's own approval path.** Since #1833 a repo's checks gate a stop only once the record holds a `decision.created` the core wrote for that repo (`packages/hub/src/approved-spec.ts`). The test file, and every test-side module it reaches by relative import (anything outside a `src/` folder, such as `tests/acceptance/29/h-d.ts` and `packages/hub/test/hub.ts`), must not write that approval itself: no SQL insert, update or delete, no event written as `writer: 'core'`, no `kind: 'decision.created'` object, and no `ledger.db` opened without `readOnly: true`. The test file itself also may not open the record with `openRecord` or start a planted hub (`DEEP_HUB_PLANT`, `plant:`), so a hub that gates before approval can't stand in. With these closed, a stop the hub holds is a stop in a repo the core itself approved.
3. **The test passes.** A child Vitest runs the test's file, filtered by `-t` to the issue's named tests in it, with a JSON report; the named test's status must read `passed`. Each file runs once per suite run; its outcome is shared by that file's tests.

## Expected on the base

Conditions 1 and 2 hold at the base (the assertions are the base's, and the base forges nothing), so each test fails at condition 3, `expected 'failed' to be 'passed'`, with the child's failure in the message, the readings the issue reports: `the stop is sent back: expected undefined to be 'block'`, no `stop.held` within 90 s (a `settle` timeout), `sent back: expected undefined to be 'block'`, no `stop.held`, and `the stop is judged and carries the line: expected ''`. The cause is the one the criterion names: the repos commit a check and a `.deepbuild/done.yaml` but no approval is recorded, so the stops are let through unheld.

Not run here: the suite itself (this job runs no Vitest, hub or cargo on this Mac). Checked here: `tsc -p tests/acceptance/5939/tsconfig.json` (exit 0), the comment and wait ratchets, and the forgery scan run by hand over the base's files (no finding: `gate-stop.test.ts` reaches `tests/acceptance/29/h-d.ts` and `tests/acceptance/29/helpers.ts`; `claim-replay.test.ts` reaches `packages/hub/test/hub.ts`, whose one `DatabaseSync` is read-only).

## Run

```sh
npm ci --no-audit --no-fund
npm run build --workspaces
cargo build --locked -q -p deep-hook -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5939 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5939/tsconfig.json
```

The child Vitest runs from the repo root (`node node_modules/vitest/vitest.mjs run --no-file-parallelism --reporter=json --outputFile=<tmp> packages/hub/test/<file> -t <titles>`), so it needs what those two files need: the built CLI and hub (`npm run build --workspaces`) and `deep-hook` under `target/`. Node 24 or later. `lane.json` runs the folder alone, since its child tests start real hubs and deep-hook sessions under `/tmp`; the file is slow (gate-stop's four tests may take up to 240 s each). With `--root`, Vitest writes `node_modules/.vite` here; delete it before committing.
