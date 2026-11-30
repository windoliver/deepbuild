# #2958's blind redraft: readings (run fin5r)

One build grant in the detached tree `/var/tmp/prq/i2958/tree`, warm, builds at -j 1 on CPUs 0-3:
- head `b149843586edc775f7fa820466e83662f8ae0bfb`
- origin/main `81750ad17b491798794805b3e8783c3c11996a6c`, at grant
- merge-base `7f6646cc9a085d6908b490b9646038e393bdc13b`, the same tree for the base readings
- step log: `status.txt`

| Criterion | Test in `tests/acceptance/2958-redraft/` | Merge base 7f6646cc9 | Head b14984358 |
| --- | --- | --- | --- |
| AC1 `#2958.9c0089ca` | `hub-check.test.ts` | FAIL: the hub run with `--root` refuses the hello with `credential` | PASS |
| AC2 `#2958.db948145` | `hub-check.test.ts` | PASS | PASS |
| AC3 `#2958.2a729810` | `sources.test.ts` | FAIL: "9 sites in 8 places name control.token" | PASS |

The files are `r-base-acc.txt` and `r-head-acc.txt`.

- **Wait ratchet** at the head (`r-head-waits.txt`): no line names a #2958 suite. Its two FAIL lines name main's `packages/hub/test/reach-card-words.test.ts`.
- **Lanes tests by name** at the head (`r-head-lanes.txt`): 38 pass. The 2 failures (`listed-failures`: no Mac reference list; `takes-timed`: `1624/lanes.test.mjs` and `preflight-exclusion.test.mjs` not on the timed list) fail the same at the merge base (`../final-checks/base-lanes.txt`).
- **`tests/preflight.test.mjs`**, run with `--test-skip-pattern` for its 4 timed subtests (RULING preflight-test-timed; those 4 are NOT RUN, Mac line):
  - 8 pass.
  - 1 fails, the same at head and base, because the fixture's `stable` toolchain has no clippy (`r-head-preflight.txt`, `r-base-preflight.txt`).
- **Guard** at b14984358 (`guard-head.txt`): PASS, 30 commits. The removal of `tests/acceptance/2958/` reads "for review at merge".
- **Lint lane at 483aa64ab** (`lint-head.txt`): every node script of the lane was run, except the building ones (vendor-rebase, kit-ledger) and repo-rules.
  - repo-rules can't resolve cargo in a tree under `~/deepbuild`. On the top coordinator's trial merge with 2d1be8b53 it exits 0.
  - The Rust is unchanged since fin4, which ran rustfmt and clippy.
  - The only line naming a file this PR changes is the size of `crates/deep-replica/src/drive/mod.rs`, 2271 lines at the merge base too.
  - The others name main's files. `known-failures-check` names entries that point at the closed issue #2382.
- **Type-check**: tsc on `tests/acceptance/2958-redraft/*.ts`, with a throwaway config like `3481-redraft-2958/tsconfig.json`, exits 0.
