# Dispute: #1480's AC2 ring test, after #4428

**The first draft's ring test can't pass on #4428's work.** #4428's Scope says to replace "the 32-entry `VecDeque<Rect>` overflow fallback with coalesced shelf-band / tile dirty tracking … so adding 48 or 500 new glyphs uploads strictly the touched strip/tiles … and never falls back to a full 1 MB upload unless the whole page reset". Its second criterion says "a planted ring capping dirty rects at 32 fails the upload-bytes check". The frozen `tests/acceptance/1480/upload.test.ts` test "AC2 the ring holds 32 rects: 32 new glyphs upload rects only, 33 take one whole-page upload" holds the 33rd glyph to exactly one whole-page upload: the behaviour #4428 removes.

One run on the work fails there, at the 33-glyph frame, and passes the 32-glyph frame:

```
AssertionError: window 0: more than 32 rects take one whole-page upload: expected +0 to be 1 // Object.is equality
Tests  1 failed | 7 passed (8)
```

The frozen file's other tests pass on the work, AC2's 1,000-glyph test among them.

**The redraft.** A fresh blind job wrote this folder from #1480, #4428, the frozen suite, the design and the base `dc2d56347`, which holds #1480's work and none of #4428's. It never saw the work, its diff or this dispute. It copies the 1,000-glyph test unchanged and replaces the ring test with one that adds 32, 33, 48 and 520 new glyphs on a warm page in two windows. Each burst must upload rects, no whole page, under one page and at least the glyphs' own bytes. A third test runs the frozen `whole_page` twin through the same check and expects the check to refuse it. At the base the ring test fails at 33, 48 and 520 glyphs for the whole-page upload, and the other two pass (`BASE-RESULTS.txt`).

On the work, one run passes it: `Tests  3 passed (3)`.

## Your call, once

- **Swap in the redraft** (recommended): it runs in the first draft's place. The swap retires only the ring test of `tests/acceptance/1480/upload.test.ts`, since that file's other tests still hold. The signed approval tag on that change is owed with it.
- **A third draft**: name the reading to change, and a blind job writes this test again on that ruling.

Until then both drafts stay in the lanes as their commits registered them, and neither draft was edited.
