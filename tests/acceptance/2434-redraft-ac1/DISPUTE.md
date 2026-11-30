# Dispute: #2434's choice-record test asks for a Test cell the carried-patch lint can't take

**The first draft's third test of criterion 1 fails on the change, and on any change, beside the lint.** `tests/acceptance/2434/ac1-decomposition.test.ts` holds two tests of the decomposition's bits and a third for the Scope's "a row in the carried-patch list that names the test below". The third asks that the row's Test cell hold the criterion's ID written out, `#2434.69aba75f`. `scripts/vendor-rebase.mjs check` takes a vitest test only by the name `vitest list --json` prints, and vitest 5.0.5 lists by parsing the file, so the suite's names keep `${ID}`. No cell is both.

On the change, with the row naming the first draft's wasm32 test as the lint lists it, the file reads 2 of 3:

```
× #2434.69aba75f the choice between a carried glamx patch and the backend's own decomposition is recorded with its reason, and a carried patch has a row naming this suite's decomposition test and the upstream release that retires it
AssertionError: the row's Test names this suite's decomposition test, tests/acceptance/2434/ac1-decomposition.test.ts › #2434.69aba75f …: `tests/acceptance/2434/ac1-decomposition.test.ts › ${ID} the decomposition of 1,000 seeded symmetric 3 × 3 matrices … › ${ID} the 1,000 matrices built from 24-bit integers decompose in the wasm32 build …`
```

Its two decomposition tests passed in that run, in wasm32 and on Linux x86_64. Neither check was changed to finish.

**The redraft.** A fresh run of the blind job wrote this folder from the issue, the design, the base `de320cc80` and the frozen first draft. It never saw the work or the diff. It carries the two decomposition tests line for line and holds the row's Test in the lint's own form: the cell is `` `tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts › <name>` ``, the name is in the list the lint's command prints, and it is one of this file's two decomposition tests (REDRAFT.md). The ADR page, the one `#2434` row, its Files and its Removal are held as the first draft holds them.

- On the base: 3 of 3 fail at an assertion (`BASE-FAILURE.txt`).
- On the change: 3 of 3 pass, the Linux x86_64 test in a run of its own after the lane's image was pulled again.

**The swap.** `scripts/lanes-lists.mjs` maps the first draft's file to this folder in `redrafted` and puts it on the by-hand list, so the lanes run this file in its place. The first draft's file is unchanged. The ruling is the owner's: merge the swap, or say what the row should hold.
