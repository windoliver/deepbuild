# The twins for the 4619 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken, kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`), never as a whole copy of a file. Its `find` lines are the fix's own, so the
implementer writes them; `twins.json` already names each twin for its criterion. A twin replaces lines of
`packages/hub/src/forge.ts` or `packages/readings/src/lifecycle.ts`, whichever holds the rule it breaks.

| Twin | Named for | The one rule it breaks | Tests it fails, and where |
|---|---|---|---|
| `any-non-author-first-review` | `#4619.3ab17dbd` | Every review but the author's counts, a bot's included, whether the forge marks the account `Bot` or its login ends in `[bot]`. Where the wait starts, first-pass merges, the listing and a refused timeline stay as shipped | `first-review.test.ts`, both, at 5 min (300 000) where 6 h is expected |
| `counts-from-opening` | `#4619.5f9c77b9` | Time to first review runs from the pull request's opening, never from its last ready for review. Whose review counts and the rest stay as shipped | `ready.test.ts`, both, at 30 h (108 000 000) where 2 h is expected |
| `counts-every-pr` | `#4619.5307c6e2` | First-pass merges is a share of every merged pull request, those no person reviewed counted as first passes, and no count of them beside it. The rest stays as shipped | `first-pass.test.ts`, both: `{ value: 0.6, n: 5 }` where `{ value: 0.5, n: 2 }` is expected, and no reading of 3 beside it |
| `lists-by-update` | `#4619.1253a726` | `Forge.merged` lists closed pull requests by `updated`, as on the base, and reads the first 30. The rest stays as shipped | `merged-last.test.ts`, at #1 in the list |
| `timeline-refused-from-opening` | `#4619.fa7166f8` | A pull request whose timeline the forge refuses takes its wait from its opening and is counted. A readable timeline is still read, and the rest stays as shipped | `timeline-refused.test.ts`, at `{ value: 1 h, n: 4 }` where `{ value: 2 h, n: 3 }` is expected |

The merge base breaks every rule at once, and every test fails on it at its assertion (`../BASE-FAILURE.txt`). Each
twin is what proves its own criterion's tests against the fix: it differs from the fix by its one rule, so its failing
tests are the ones that rule reaches.
