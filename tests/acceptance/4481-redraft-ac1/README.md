# REDRAFT: #4481 AC1 with a 2.5× speed budget

The owner reworded #4481's first criterion: its speed budget is now "≥ 2.5× p50 speedup", where it was "≥ 25×". The
rest of the criterion is unchanged, so its ID moves from `#4481.454ffe59` to `#4481.abd21ff0` (the first 8 hex digits
of the SHA-256 of the criterion text, trimmed and with white space collapsed, checked against the reworded body).
AC2 `#4481.3b377c7a` is unchanged and stays in `tests/acceptance/4481/ac2-suites.test.ts`.

Written blind, by a job that read only the reworded issue body, `docs/technical-design.md` (Numbers version 0 has to
hold, Every task carries its own budgets, The reference Macs, Dogfooding), AGENTS.md and the first draft at
`tests/acceptance/4481/`, at base commit `f3f4f4d75`. It saw no implementation, branch, worktree or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## Replaced tests

Each file here runs in place of the file of the same name in `tests/acceptance/4481/`, test for test. Only the budget
test's number changes; every other test keeps its name (with the new ID), scene, assertions and expected values.

| Here | Replaces | Change |
|---|---|---|
| `ac1-dependency.test.ts` | `tests/acceptance/4481/ac1-dependency.test.ts` (3 tests) | the ID only |
| `ac1-identical.test.ts` | `tests/acceptance/4481/ac1-identical.test.ts` (2 tests) | the ID only |
| `ac1-budget.test.ts` | `tests/acceptance/4481/ac1-budget.test.ts` (1 test) | the ID, and 2.5 in place of 25 in its names and its limit; still 20 passes a side, p50, the one long-lived `deep-js-list` peaking under 5,000,000 B, and the INCONCLUSIVE skip by machine and load |
| `ac1-planted.test.ts` | `tests/acceptance/4481/ac1-planted.test.ts` (2 tests) | the ID only |
| `helpers.ts` | | the new ID; everything else is imported unchanged from `../4481/helpers.ts` and `../4481/fixtures/` |
| `lane.json`, `tsconfig.json` | | why the folder runs alone, its timed and slow files; the type check, as the first draft's |
| `BASE-FAILURE.txt` | | the folder run once at the base |

## Run them

```sh
npm ci
npm run build --workspaces
cargo build -p deep-js-list
NO_COLOR=1 npx vitest run tests/acceptance/4481-redraft-ac1 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4481-redraft-ac1/tsconfig.json
```

The suite builds no Rust; finding the `deep-js-list` binary is the implementation's, as in the first draft.
