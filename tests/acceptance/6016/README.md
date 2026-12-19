# Acceptance tests for #6016: claim-replay writes its spool before the hooks sent ahead of it are recorded

Written blind at base `6a231f2f19`, from issue #6016's body, `docs/technical-design.md`, `AGENTS.md` and the base's own files.

| ID | Criterion | Tests (`spool-order.test.ts`) |
| --- | --- | --- |
| `#6016.78b94270` | claim-replay writes its spool only after the hooks sent before it are in the record, and it passes with its assertions unchanged | `claim-replay's spool is written once, when the record holds session.start, user.ask and the edit's tool.before, and no tool.after`; `claim-replay passes with its assertions those of the base` |

Both tests share one child Vitest run of `packages/hub/test/claim-replay.test.ts`, filtered by `-t` to its one test, through `child.config.ts`: the repo's own `tests/vitest-setup.ts` plus `spool-spy.ts`. The spy wraps `writeFileSync` in the child's worker; when a file `spool/spool.jsonl` is written, it first reads the hub's `ledger.db` (read-only) beside that `spool/` folder and notes the session's hook rows (`session.start`, `user.ask`, `tool.before`, `tool.after`, `agent.stop`) in log order. The write itself goes through unchanged.

1. The spool is written once, and at that moment the record holds exactly `session.start`, `user.ask`, `tool.before`: the hooks the test sent before it, in the order sent (the issue's last table row).
2. Every line holding `expect(` in the test's body equals, in order, the base's, pinned in `fixtures/base-assertions.json`; and the child's report reads `passed` for the test.

## Expected on the base

Test 1 fails: the spool is written as soon as the hub acknowledges the edit's PreToolUse, before the core records it, so the record then holds `session.start` alone or nothing (the issue's runs). Test 2 usually passes on the base (by the issue's one-hook margin) and fails when the replayed call lands ahead of `session.start` (`the stop is judged and carries the line: expected ''`).

## Run

```sh
npm ci --no-audit --no-fund
npm run build --workspaces
cargo build --locked -q -p deep-hook -p deep-evidence -p deep-js-list
node node_modules/vitest/vitest.mjs run --root tests/acceptance/6016 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6016/tsconfig.json
```

Node 24 or later (`node:sqlite`). `lane.json` runs the folder alone: its child test starts a real hub under `/tmp`, and the order it checks races under load.
