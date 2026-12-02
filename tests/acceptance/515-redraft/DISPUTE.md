# Dispute: the first draft's hub and its no-import document (criteria 1, 2 and 3)

This redraft exists because of this dispute. The first draft is `tests/acceptance/515/`. It is kept as written and run by hand; this folder runs in its place.

## The hub has no confirm stub

The first draft's `helpers.ts` `startHub()` starts `deep hub run` with no `DEEP_HUB_TEST_CONFIRM`. Installing a plug-in counts only once the OS confirms you (`packages/hub/src/install.ts`), and a test home has no deep-confirm key. So every `deep install packages/jobs/import` the draft makes stops before any import runs:

```
deep install packages/jobs/import didn't load it: exit 3: ...
Nothing was installed: the OS didn't confirm you (deep-confirm has no key set up; deep setup sets one up).
```

That is the first assertion of each test that opens a world, so 7 of its 8 tests fail on its own setup on any program. `tests/acceptance/3570/`, the landed import suite it follows, starts its hub with the stub. This redraft does too (`helpers.ts`, `openWorld`).

## The no-import document has no `id` and no `layers`

`ac3-budget.test.ts`, "a document with no import checks to the same reply here and at the merge base", checks `helpers.ts` `boardDoc()` and expects `ok: true`. That document has no `id` and no `layers`, and its one item names no layer. The base's document check refuses it (`document.validate`: `id` and `layers` "required, and absent"; `items/frame/layer` "names no layer of the document"). So the test fails at that assertion here and at the merge base, before any import comes in.

## How the first draft reads with both fixed

With only the confirm stub added to a scratch copy of the first draft (`DEEP_515_BASE` set to the merge base's checkout), 6 of its 8 tests pass: all 3 of criterion 1 and all 3 of criterion 2. Of criterion 3, the timed import reads INCONCLUSIVE under load (148 ms against 5,000 ms, load 31.8 on 18 cores), and the no-import test fails at `boardDoc()` as above.

The criteria went to a fresh run of the blind job with the same inputs. It never saw the work, the diff or this dispute (design: Dogfooding).

## The budget tasks moved after this redraft was written

`ac3-budget.test.ts`'s perf-lane test reads `benchmarks/budgets.json` for its `tasks`. #3937 (PR #4181) has since moved every budget task to its own file under `benchmarks/tasks/` and gave the readers one loader, `scripts/budget-tasks.mjs`. On main the file holds no `tasks`, so the test threw `Cannot read properties of undefined (reading 'filter')` before any assertion ran. It had passed before the merge.

On the owner's ruling, it gets #4181's one mechanical rule for every landed test: the read of the file becomes `budgetsText`, its `git show` at the merge base becomes `budgetsTextAt`, and the `readFileSync` import it no longer uses goes. Its assertions are unchanged.
