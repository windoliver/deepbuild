# Dispute: #37 AC16's redraft needs a journey run longer than a second

**`tests/acceptance/37/redraft-ac16/budgets.test.ts` (`#37.2f7f3193`) fails on #4373's engine before it measures a budget.**
`measuredRun` asserts the video "has more than a second of frames" (`framesMs.length > 15`). On the `deep-journey-cdp`
engine the `checkout` journey runs from its first step to its last in about half a second, so a video that covers the
run at 15 fps holds about 8 frames:

```
AssertionError: warm-up: the video has more than a second of frames: expected 8 to be greater than 15
```

The criterion says "video at 720p and 15 fps" and names no length. #4373's AC2 asks that every #37 test pass unchanged, so
the implementing job didn't edit the test or pad the video.

**The redraft.** A blind job wrote `tests/acceptance/37/redraft-ac16-4373/` on December 2, 2026, at the merge base
`b5dae8039`. It got #37, #4373, the design, the frozen suite and this dispute's one paragraph, and never saw the engine
(REDRAFT.md). It keeps every other check of `redraft-ac16`. In place of the 15-frame floor it reads 720p and 15 fps
against the run's own step times: at least 3 frames, the first by the end of the first step, the last within two frames
of the last step's end, a 15 ± 0.5 fps median gap, and a frame count that matches 15 fps over the span. A third test
fails seven wrong videos, among them 25 fps, 800×450, cut short, and frames only where the page changed.

- On the base: the gated test is BLOCKED (Mac17,10); with the gate's check removed, the video checks pass on all six
  Playwright runs and the 10% reads INCONCLUSIVE at load 50 to 67 (REDRAFT.md).
- On the engine (commit `602583637`), with the gate's check removed, at load 83 to 93: the video checks pass on all six
  runs (1280×720, 14.93 fps, 10 to 20 frames), evidence 89 to 97 KB in 7 files, and the 10% reads INCONCLUSIVE:

```
AC16 the runner's addition (% of Playwright's own time): 24.41, 22.78, 69.47, 23.29, 63.46 against 10 (margin 466.8% of the limit)
Error: INCONCLUSIVE AC16 the runner's addition ...
      Tests  1 failed | 2 passed (3)
```

The budget itself counts only on the reference Mac in the local preflight, and this machine isn't one.

## Your call, once

- **Swap in the redraft** (recommended): `scripts/lanes-lists.mjs` runs `redraft-ac16-4373/` in place of `redraft-ac16/`,
  which moves to `byHand`; the signed approval tag on that commit is owed with it.
- **A third draft**: name the reading to change, and a blind job writes the test again on that ruling.

Neither earlier draft was edited.
