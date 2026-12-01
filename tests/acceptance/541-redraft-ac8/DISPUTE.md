# Dispute: #541's criterion 8 no longer holds the `controls.agree` clause its first draft waits for

**The criterion changed, by the owner's decision of 2026-11-30.** Criterion 8 ended "a planted shaper that ignores `outer` writes 56 for the first and fails controls.agree's full-tilt speed (#940), naming the stick". `controls.agree` is #940's check. #940 is open, is blocked by #541 and left gamepad dead zones out of its task, so the clause could be proven by neither issue. The owner moved it to #940, whose last criterion now holds it, and criterion 8 ends "writes 56 for the first and fails, naming the stick". Its ID went from `#541.75984d25` to `#541.e0eb18c0`.

**The first draft's file can't pass.** `tests/acceptance/541/ac08-outer.test.ts` holds two tests under the old ID. On the change its first passes and its second throws, as it was written to until #940 lands and after:

```
× AC8 #541.75984d25 a shaper that writes 56 at the outer edge fails controls.agree's full-tilt speed (#940), naming the stick
Error: BLOCKED: the playtest extension registers no check controls.agree (packages/checks/playtest/deepbuild.json): issue #940, which adds it, is open and waits on this issue. Unblock: land #940, then a blind redraft of this test runs its full-tilt speed on a piece whose stick holds raw x 0.9; this is not a pass
Test Files  1 failed | 11 passed (12)
     Tests  1 failed | 21 passed (22)
```

No test names the new ID, so the criterion as it reads now had no proof. The first draft's file is not edited: `scripts/lanes-lists.mjs` lists it as redrafted and by hand, and this folder stands in for it. Neither check was changed to finish.
