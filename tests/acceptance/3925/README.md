# #3925 acceptance: the state table's order is the design's

Written first and blind, at base commit `af92a2df9` (origin/main), from issue #3925's text, the design and the base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3925 (its text, fix direction and one acceptance criterion; no comments).
- `docs/technical-design.md` through `node scripts/design-section.mjs --issue 3925`: States people see, above all the sentence "A session's state is the first matching row of one ordered table over record facts ..."; Dogfooding; Criteria in a checked shape. `AGENTS.md`.
- At the base: `packages/hub/src/status.ts` (`SessionFacts`, `TABLE`, `decide`), `scripts/proof-change.mjs` (how a criterion's ID is computed and how a test's tag is read), and the suites `2018`, `3498`, `3712` and `999` for their conventions only. Nothing here imports from them.

Nothing outside these was read: no other checkout, branch, pull request or run of the work, and not the issue's untracked `reports/` folder or its `out/F-36-state-order.txt`.

## Run

```
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/3925/order.test.ts
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3925
```

From the checkout's root, with Node 24 first on PATH and `npm ci` done. It starts no hub, no cargo and no network, reads no clock, and takes under a second, so it can share a lane and there is no lane.json. It loads `packages/hub/src/status.ts` from source; that file's own imports of other workspaces resolve as the checkout has them.

## Test and criterion

| Test | Criterion | What it runs and asserts |
|---|---|---|
| order.test.ts | `#3925.e64e724f` | Builds 1,280 `SessionFacts`, one per combination below, calls the real `decide` on each, and compares its `state` with the state the design's sentence gives that combination, written in the test as its own ordered list (`designState`). Asserts that 0 differ; the failure lists the counts by kind and every combination that differs. |

The ID is the first eight hex digits of the SHA-256 of the criterion's text, trimmed and with white space collapsed, as `scripts/proof-change.mjs` computes it from the issue's body.

## Readings chosen

- **The 1,280 combinations.** The issue gives the count and its split (1,184 agree; 64 read "needs you" and 32 read "stuck" where the design says "flagged") and not the facts. This suite takes the facts the design's sentence names up to the disputed rows and after them: an open ask (2) × its process gone (2) × words whose delivery stalled or timed out (2) × hooks that can't run (2) × a promised check due (2) × its status (5: working, waiting for a permission prompt, finished, failed, stuck) × its newest claim (8: none, sent back, BLOCKED, INVALID, INCONCLUSIVE, stale, waiting for its verdict, PASS) = 1,280. On the base this gives exactly the issue's numbers: 1,184 agree, 64 and 32 differ. Another set of facts with the same product could give them too; the issue's own script was not read.
- **Not enumerated:** queued and quiet (a session that only started, or one last seen long ago), flags, watch-only sessions, a monitor, an interrupted turn and a link that is down. None of them is above the disputed rows in the design's sentence. Every session here was last seen a minute before the reading, so a permission prompt is still showing.
- **"A process gone mid-turn"** is read as its process gone while its status is working or waiting: a turn that finished, failed or got stuck had ended. This is also what the base means by it.
- **The design's order**, as `designState` writes it: needs you for an open ask; flagged for a process gone mid-turn; needs you for a permission prompt or stalled words; stuck (hooks that can't run, or a stop blocked); flagged for a promised check due or a turn that failed; the newest claim as sent back, BLOCKED, INVALID, INCONCLUSIVE, stale or says done; working; PASS; finished.
- **The surface.** The criterion names `packages/hub/src/status.ts` and its table, and the issue names `decide` as the function checked; the hub's public entry does not export it. The test imports `decide` from that file, as the issue names it. A fix that moves or renames `decide` would need a redraft.
- **The wrong program** is the base itself, so there are no twins: BASE-FAILURE.txt holds the run, failing at the test's assertion with the 96.
