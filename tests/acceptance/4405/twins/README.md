# The twins for the 4405 tests

No implementation existed when these tests were drafted, so no twin folder is here yet. A twin is the merged
implementation with exactly one rule broken, kept as its wrong lines in `twins/<name>/lines.json` (the line form,
`tests/acceptance/1832/README.md`), never as a whole copy of a file. Its `find` lines are the fix's own, so the
implementer writes them; `twins.json` already names each twin for its criteria. Every twin replaces lines of
`packages/hub/src/forge.ts` only, the file the tests import.

| Twin | Named for | The one rule it breaks | Tests it fails, and where |
|---|---|---|---|
| `quoted-heredoc-refused` | `#4405.c2240d9d` | `isPrCommand()` refuses every heredoc, quoted ones included: a quoted delimiter (`'EOF'`, `"EOF"`, `-'EOF'`) no longer starts a body it skips, in `$(cat <<…)` and in a bare `<<…` alike. Unquoted heredocs stay refused and pagination stays as shipped | `heredoc-quoted.test.ts`, all 12 cases, and `planted.test.ts`, at their `toBe(true)` |
| `heredoc-unquoted-passes` | `#4405.40912e3d`, `#4405.cb4e4d50` | The quoted-heredoc requirement reverted: an unquoted delimiter is accepted again, in `$(cat <<…)` and in a bare `<<…`, and its body is skipped unread, as on the merge base. Pagination stays as shipped | `heredoc-unquoted.test.ts`, all 6 cases, and `planted.test.ts`, at their `toBe(false)` |
| `releases-one-page` | `#4405.13f1f38a`, `#4405.cb4e4d50` | `Forge::released()` reads one page of releases, as on the merge base, and never follows its `rel="next"`. The heredoc rule and the reviews' pagination stay as shipped | `releases.test.ts` and `planted.test.ts`, at `state` `'merged'` where `'released'` is expected |
| `reviews-one-page` | `#4405.cb4e4d50` | `Forge::merged()` reads one page of a pull request's reviews, as on the merge base. The heredoc rule and the releases' pagination stay as shipped | `reviews.test.ts` and `planted.test.ts`, at 30 reviews where 32 are expected |

The merge base breaks the second, third and fourth rules at once, and every test but `heredoc-quoted.test.ts` fails
on it at its assertion (`../BASE-FAILURE.txt`), so of these twins only `quoted-heredoc-refused` is what proves its
criterion's tests. The other three are named because criterion 4 asks that a planted `forge.ts` reverting either the
quoted-heredoc requirement or pagination fails the new tests.

Each twin was checked by hand before this suite was saved, outside the repo: a copy of the base `forge.ts` given the
smallest right change (delimiters must be quoted in both heredoc patterns; `this.all(...)` for releases and reviews)
passed all 21 tests, and that copy with each twin's one rule broken failed exactly the tests the table names.
