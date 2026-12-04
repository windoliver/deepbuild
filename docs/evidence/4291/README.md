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

- **Suite:** the blind suite `tests/acceptance/4291` passes 9/9 for criteria 1 to 5 on the merged tree. Each planted twin fails its own test: `reads_joints_after_step_1` with "names step 1, not step 0", and `fix_turns_first_body_alone` on the elbow's gap.
- **Criterion 6, the old file:** `tests/acceptance/4291/ac6-budgets.test.ts` can't pass on main since dec2f2f2e (#4609). Main's `judgeLimit` now needs each run's idle cores, which that file doesn't read. Its two tests are retired to the blind redraft `tests/acceptance/4291-redraft-4609` by a `skips` entry in `scripts/known-failures.json`, which reads them.
- **Criterion 6, the redraft's one timed reading on this branch** (M5 Max, a reference Mac): both budgets were within their limits on every run, with 10 to 12.5 cores idle each run.
  - The step-0 reading of 800 bodies and 400 joints took 0.0416, 0.0000, 0.0436, 0.2642 and 0.0892 ms a call, against 1 ms.
  - The 10 s lab's audit ran 0.9849, 1.0079, 0.9924, 0.9687 and 1.0137 of the merge base's time, against 1.02.
  - The judge reads INCONCLUSIVE only because the Mac was on battery and its thermal state was "fair", not "nominal". The owner set that machine-state reading aside on 2026-12-04 ("ingore load related blocker"), so criterion 6 is taken as met on these readings.
