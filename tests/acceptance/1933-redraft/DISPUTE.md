# Dispute: the first draft's criteria 3, 4 and 5

This redraft exists because of this dispute. The first drafts are three files in `tests/acceptance/1933/`:
`ac3-limited-nod.test.ts`, `ac4-receipt-loop.test.ts` and `ac5-pass-through.test.ts`. This file is the work's, not the
blind job's: the job wrote the other files of this folder and never saw this one.

## What fails

Run on the work at `0df62adc5d`, the first draft's other seven tests pass, including every planted twin. Three tests
stop before they reach the export's output, on lines of the suite's own:

```
 × AC3 #1933.bc96fc2a the re-imported head pitches 10° at the nod's peak within 0.01°, and the limited sum at every key
AssertionError: the fixture: 6° plus the nod peaks at 14°: expected 13.999999453173205 to be close to 14, received difference is 5.468267954000794e-7, but expected 5e-7
 ❯ ac3-limited-nod.test.ts:31:85

 × AC4 #1933.def29a04 the receipt lists samples 241 and both constraint paths for the arm's clip, …
AssertionError: the arm and its looping clip: the receipt carries baked as an object: {"outcome":"exported","receipt":{…,"baked":{"act":{"samples":241,"constraints":["constraints/reach","constraints/look"]},"cycle":{"samples":240,"constraints":["constraints/reach","constraints/look"]}},…}}
 ❯ bakedOf helpers.ts:152

 × AC5 #1933.ed6e62ed the exported clip holds the delivered key times and values byte for byte, and baked holds no entry
AssertionError: the unconstrained figure: the receipt carries baked as an object: {"outcome":"exported","receipt":{…,"baked":{},…}}
 ❯ bakedOf helpers.ts:152
```

- **Criterion 3.** Before the export is read, the test checks its fixture: `headPitchDeg(glb, 1, null)` must be 14°
  to six places (a difference under 5e-7). #527's `neckGlb` stores rotations as f32 quaternions, so the fixture file
  itself reads 13.99999945°. The check reads only the input file, so no exporter can change it.
- **Criteria 4 and 5.** `bakedOf` reads `baked` from the export's reply beside `outcome`. The export's reply has always
  held its receipt in `receipt`, as `tests/acceptance/434/export/helpers.ts` reads it, and the receipt above carries
  `baked` with the criterion's values. The work's brief to the first job called the receipt "the export's reply", which
  is where the reading came from.

The work can't make these lines pass: one reads only the fixture, and the other would need the reply to carry its
receipt's fields twice.

## How the redraft was made

Criteria 3, 4 and 5 went to a fresh blind job with the same inputs: issue #1933, the design and the base `a98f272d5d`,
which holds neither the first draft nor the work. It never saw the work, the first draft or this dispute, and was not
told why a redraft was asked for. Its brief corrected the two surfaces the first brief got wrong, as base facts: the
receipt is the reply's `receipt` field, and #527's writers store f32 quaternions. Its base run is in `BASE-FAILURE.txt`.

On the work at `0df62adc5d` its AC3 file passes, both tests. Its AC4 and AC5 files fail on their own fixture: the arm's
.glb has two root joints, `upper` and `head`, in one skin, and the pinned validator rejects that file as written,
before any export:

```
2.0.0-dev.3.10 {"errors":1,"codes":["SKIN_NO_COMMON_ROOT /skins/0/joints"]}
```

The export passes a skin through as delivered and fails `asset.validate` on any validator error, so those two files
went to a second blind redraft, `../1933-redraft-b/` (its `DISPUTE.md`).

## What runs

`scripts/lanes-lists.mjs` runs this folder's AC3 in place of the first draft's, and `1933-redraft-b` in place of both
drafts' AC4 and AC5. The disputed files run by hand only.
