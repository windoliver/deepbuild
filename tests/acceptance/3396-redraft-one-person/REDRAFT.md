# #3396.1b758bdf blind redrafts: on a hub with one person, #62's quote test passes unchanged

## What was disputed

The first draft, `tests/acceptance/3396/one-person.test.ts`, runs AC10 of `tests/acceptance/62/evidence.test.ts`.
That file is #62's first draft, which `scripts/lanes-lists.mjs` runs by hand and maps to its redraft
`tests/acceptance/62-redraft-1894/`. On base 90f939ca9 its AC10 fails the same way it fails on the work (the refusal
names `#m1` where the test expects `#m3`), so the first draft can't pass on any program.

## The redrafts

Two fresh runs of the drafting job, each given the issue, the design sections it links, base 90f939ca9 and the
criterion, wrote `tests/acceptance/3396-redraft-one-person/` and `tests/acceptance/3396-redraft-one-person-2/`. Both
find #62's test through the lanes' `redrafted` map (`62-redraft-1894/evidence.test.ts`) and run its AC10 unchanged,
and both check that a one-person record keeps a quote beside its handle.

| Draft | On base 90f939ca9 | On the work |
|---|---|---|
| 3396-redraft-one-person | 2 of 2 pass (behavior that must not change) | 2 of 2 pass |
| 3396-redraft-one-person-2 | 2 of 2 pass (behavior that must not change) | 2 of 2 pass |

Two redrafts that pass on the work decide against the first draft (design: Dogfooding), so
`tests/acceptance/3396/one-person.test.ts` runs by hand and the criterion is proven by the redrafts.
