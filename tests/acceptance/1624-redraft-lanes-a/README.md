# Blind redraft for #1624, criterion `#1624.c5989a44`

Drafted blind from the issue body, AGENTS.md and the base tree `cf99b7386d`. `node scripts/design-section.mjs --issue 1624`
printed BLOCKED (the issue was not among the open issues it read), so no design section was read.

Run from the repository root (read here with Node 22.22.1):

```sh
node --test 'tests/acceptance/1624-redraft-lanes-a/*.test.mjs'
```

| Criterion | Tests in `budget-files-alone.test.mjs` | Twin |
|---|---|---|
| `#1624.c5989a44` `tests/preflight.test.mjs › the unit lane runs each reference-Mac budget file alone, after the parallel block` passes, and its entry leaves `scripts/known-failures.json` | `… passes when run by name`: runs that one test with `node --test --test-name-pattern` and reads its TAP report; `the known failures list no entry for …`: reads the known failures through `knownFailures` of `scripts/lanes.mjs` | `twins/alone-block-runs-nothing`: `aloneCommand` in `scripts/lanes.mjs` no longer names the `alone` entries, so no budget file runs alone |

What was run, on this Mac:

- At the base tree: the first test fails (the preflight test fails, listing gated budget files it finds outside the
  alone block, `tests/acceptance/1017/budgets.test.ts` first); the second passes.
- On a scratch copy of the base with a stand-in fix (`tests/acceptance/308/`, `45/` and `1017/budgets.test.ts` pushed
  to `alone`, and the preflight test's sentinel file switched from `14/budgets.test.ts`, which the base runs by hand, to
  `42/budgets.test.ts`): both pass.
- That scratch copy with the twin's lines laid by hand: the first test fails at its assertion that the report holds
  `ok 1`, the preflight test saying `tests/acceptance/1017/budgets.test.ts is not run alone`.

No `lane.json`: the suite times nothing, builds nothing and starts no hub.
