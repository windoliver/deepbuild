# #3712 acceptance: every `alone` entry carries a reason

Drafted blind from issue #3712's text, docs/parallel-proof.md (the `alone` list by reason, #3066; sections 5, 7, 7a), docs/technical-design.md (Dogfooding) and the code of base commit `4d8a9eb04`: scripts/lanes.mjs, scripts/alone-lint.mjs, scripts/proof-runs.mjs. tests/acceptance/3066/ was read only for its conventions. Nothing here imports from it.

## Run

```
node --test 'tests/acceptance/3712/*.test.mjs'
```

This needs Node 24 first on PATH (for example `~/.nvm/versions/node/v24.22.0/bin`), run from any directory. It needs no cargo build, hub or network. The suite takes about a second and does not need to run alone, so there is no lane.json.

## Tests and criteria

| Test | Criterion | What it runs and asserts |
|---|---|---|
| by-reason.test.mjs, first test | `#3712.2cd7b26c` | `node scripts/lanes.mjs alone --by-reason` exits 0, prints at least one reason row, and prints no `\| no reason \| n \|` row. |
| by-reason.test.mjs, second test | `#3712.2cd7b26c` | The counts of the rows whose reason is `binary`, `timing` or `shared: <resource>` sum to the length of the `alone` list that scripts/lanes.mjs exports, read in a child `node`. |
| alone-lint.test.mjs | `#3712.4c6ac094` | `node scripts/alone-lint.mjs` prints a `PASS alone`, `FAIL alone` or `BLOCKED alone` line, and none of its output lines names any of the issue's 10 entries. |
| suite-3066.test.mjs | `#3712.b8924e55` | `tests/acceptance/3066/by-reason.test.mjs` has the same sha256 as on the base commit, and `node --test` on it exits 0 with at least one pass and no failures. |

## Readings chosen

- **"its counts sum to the `alone` list's length"**: the `no reason` row also counts entries, so the sum of all printed rows always equals the length. This suite reads the criterion as the sum of the rows that name a reason (`binary`, `timing` or `shared: …`, the issue's "Expected" line), which is what #3066.08445d81 compares as well.
- **"names none of the 10 entries"**: no line of alone-lint's stdout contains any of the 10 paths. The test does not require exit 0. A finding about some other entry, or `BLOCKED` with no origin/main to read, is outside this criterion. A verdict line is still required so that a crash cannot pass.
- **"passes unchanged"**: the 3066 test file's bytes equal the base commit's (sha256 `18435a7b…3417`, pinned in suite-3066.test.mjs), and it passes when run as it is. The repo's rule that acceptance tests are never edited makes any change to that file a deviation. A pinned hash therefore checks this more directly than a git merge-base lookup, which a lane copy might not support.
- The suite reads the commands' stdout as the base prints it: rows of the form `| <reason> | <count> |`, and alone-lint lines that name entries by their `tests/acceptance/<folder>/` path.

## Twins

All criteria already hold on the base commit, so each test is proved by planted wrong programs. Each twin is a `lines.json` edit to scripts/lanes.mjs that takes one of the issue's 10 entries out of its `aloneReasons` hand list while leaving it in `alone`. Its lane.json `why` names none of the three reasons, so the entry ends up with no reason. This is the failure the issue describes.

| Twin | Entry that loses its reason | List it is removed from |
|---|---|---|
| `drops-1881-binary` | `tests/acceptance/1881-redraft-2047/` | `binary` |
| `drops-853-gpu` | `tests/acceptance/853/` | `shared: the GPU` |
| `drops-3405-timing` | `tests/acceptance/3405/` | `timing` |

twins.json lists all three twins under each criterion. Each twin was laid by hand on the base, and each one fails all four tests at their own assertion:

- by-reason first test: `--by-reason prints a no reason row`
- by-reason second test: `... sum to 960, not the alone list's 961`
- alone-lint: `alone-lint names <the entry>`
- suite-3066: `tests/acceptance/3066/by-reason.test.mjs does not pass: 0 passed, 1 failed`

No twin changes the 3066 file, so the hash part of suite-3066's assertion has no twin of its own. A twin that edited that file would mean writing into another suite's folder.
