# Twins for the 3689 tests

Each twin is its `lines.json` alone: one planted fault in `scripts/proof-runs.mjs` as the change holds it, and no test
or helper. `../twins.json` names them by criterion. The first criterion has no twin; the merge base proves it
(`../BASE-FAILURE.txt`).

This job did not run the twins; the before lane runs them. Each was traced by hand against the tests and
`../helpers.mjs`, and checked mechanically: every `find` line occurs exactly once in the file, and the file with the
wrong lines in place passes `node --check`.

| Criterion | Twin | The planted fault | Tests that fail on it, and where |
|---|---|---|---|
| `#3689.13ba22c1` | `lays-refused-twins` | In `prepareRuns`, the refusal is kept only for a twin with no files (`if (!own.length \|\| tests.length)` becomes `if (!own.length)`), so every twin is laid, whatever it replaces | All eight of `refused.test.mjs`, in `refusedNaming`. Seven (test file, imported helper, helper imported through a helper, `__fixtures__` code, `tests/acceptance/` code, shell script, mixed twin): the fixture's test fails on its laid twin at its assertion and reads `PASS before`, so the test fails at `… reads proven by a twin that replaces <files>, which must be refused`. The `node_modules` one: the laid package is never reached, the line reads `fails on neither the merge base nor its planted wrong program` and names no twin, so the test fails at `no FAIL before line for … names its twin installed-package` |
| `#3689.273a215f` | `base-keeps-its-scripts` | In `prepareRuns`, the overlay laid on the merge base leaves out every `.js`, `.mjs`, `.cjs`, `.ts`, `.mts` or `.cts` file that is no test file, so the merge base keeps its own copy of a spawned tool while the tests and goldens are the change's: the alternative the issue rejected | Both of `merge-base.test.mjs`, in `passedOnBase`: each fixture test fails on the merge base at its assertion (`sum.mjs` prints 6; `render.mjs` prints `sum=5` against the change's golden) and reads `PASS before: …: failed on the merge base at its assertion`, so each test fails at `…, whose fix lives in a spawned file under the test paths and which has no twin, did not read passed on the merge base` |

Both twinned lanes run to their end in the fixtures: `ranToEnd` passes, and the first assertion to fail is the one
named above.
