# Evidence for #4291: a joint written past its limit is named at step 0

Every picture is the canvas's own drawing (`deep-gpu` `view3d`, 640 × 360) of a world from the issue. Each is posed
from `deep-physics`'s own bake and audit, and the patch applied is the one the audit gave. They were made by
`node scripts/limit-4291-shots.mjs docs/evidence/4291 <frames dir>`. The two black lines are the hinge's limits at
10° and 60°, and the white ball is the hinge. Captions are here, outside the frames. `facts.json` holds the numbers
the pictures were drawn from.

| Picture | What it shows |
|---|---|
| `bar-before.png` | The 1 kg bar of 1 m hinged at one end, no gravity, written at 0° (grey) with `limits: {min: 10, max: 60}`. The solver turns it to 10° (sand) before anything else happens: 1.43° after step 1, 9.9999° at step 7. The audit fails it at step 0: "joint pin is written at 0.0000°, 10.0000° outside its limits, past its min of 10°". |
| `bar-after.png` | The same world with the audit's patch applied, the bar's pose turned 10° about the hinge. It reads 10° at every step to 240 (2 s), and its audit passes. |
| `bar-before-after.mp4`, `.gif` | Steps 0 to 48, one frame a step at 8 frames a second. Left: the unpatched bar sweeping from 0° to the 10° line. Right: the patched bar, still at 10°. |
| `chain-patched.png` | Two articulated hinges, the shoulder written 10° past its min and the elbow at 20°, after the patch. The patch turns both bars about the shoulder, so the elbow's two anchors (red, upper bar's end; black, lower bar's start) meet: 0 mm apart. |
| `chain-upper-only.png` | The same chain with only the upper bar's op of that patch applied, as the planted twin `fix_turns_first_body_alone` does. The elbow opens 174.3 mm, and the acceptance test fails it on that gap. |

## Readings

- **Suite:** the blind suite `tests/acceptance/4291` passes 9/9 for criteria 1 to 5 on the tree merged with main 4746e2084. Each planted twin fails its own test: `reads_joints_after_step_1` with "names step 1, not step 0", and `fix_turns_first_body_alone` on the elbow's gap.
- **Criterion 6's test:** `tests/acceptance/4291-redraft2-merge-base`, the second blind redraft, reads the two budgets with each run's idle cores against `git merge-base HEAD origin/main`. The first draft (`tests/acceptance/4291/ac6-budgets.test.ts`) reads no idle cores, which main's judge needs since dec2f2f2e (#4609). The first redraft (`tests/acceptance/4291-redraft-4609`) pins its base to bb228c4b5. After the branch merged main 4746e2084, that pinned base made it read the lab at 1.36 to 1.39 (FAIL), counting main's own slowdown since then (#4777). Both are retired to the second redraft by `skips` entries in `scripts/known-failures.json`.
- **Criterion 6, the second redraft's one run on the merged tree** (M5 Max, a reference Mac, merge base 4746e2084, 1-minute load about 10):
  - The 10 s lab's audit ran 0.9238, 1.1101, 0.9847, 0.8221 and 0.9834 of the merge base's time (median 0.98) against 1.02.
  - The step-0 audit of 800 bodies and 400 joints ran 0.4645, 0.0000, 1.5684, 1.2005 and 1.4446 ms a call over the merge base's, against 1 ms.
  - The judge reads both INCONCLUSIVE, naming battery power and thermal state "fair", which the owner set aside on 2026-12-04 ("ingore load related blocker").
- **What the step-0 gap is:** five interleaved runs of each binary on the same 400 step-0 audits, minimum against minimum:
  - this build, built as the merge base's is, from a `git archive` export with its own target: 7.742 ms a call;
  - the merge base 4746e2084: 6.975 ms;
  - this build with the step-0 read removed: 7.872 ms.

  Removing the read leaves the gap, so the read's own work is too small to see. The same world with no joints reads −0.03 ms. A profile puts the gap in main's `belt::turns`, which walks every joint for every body: 19% of this build's samples against 12% of the base's, on identical input, so it is the same code laid out differently in the binary. Every pairwise reading of the gap was 0.83 to 0.99 ms, under 1 ms.
- **Before main's merge:** the first redraft, against bb228c4b5 with main at 64dbbd524, read the step-0 audit at 0.0416, 0.0000, 0.0436, 0.2642 and 0.0892 ms, and the lab at 0.9849, 1.0079, 0.9924, 0.9687 and 1.0137.
