# #5985: tyres and drivetrain

The recordings are on `refs/evidence/5985`; `media.json` lists each with the commit that holds it.

| File | What it shows |
|---|---|
| `ac8a-*.apng`, `ac8b-*.apng` | #5985.6ed24aab, one set from each blind redraft (`tests/acceptance/5985-redraft-ac8a`, `-ac8b`): the handbrake turn from 20 m/s, the lockup from 20 m/s, and the lockup from 10 m/s on the ice floor |
| `before-*.apng` | the second set's three scenes with every tyre field taken off the car, and a plain brake for the handbrake. Its states are the merge base's own, step for step; this build's renderer drew them |
| `*-frames.png` | frames of each, evenly spaced, to read without playing it |
| `ac8a/taste.json`, `ac8b/taste.json` | the taste call on each set, by the names and SHA-256 its test reads: a file here is `ac8a-` or `ac8b-` and that name |

The call was made by the session that wrote the change, as the owner's delegate. The owner overrules it by reopening the issue.

## Criterion 1's amendment

The issue first asked a 4,000 N brake to stop the car in m v² ÷ 2F = 50.0 m. That leaves out the four wheels' inertia, 1 kg·m² each, which criterion 5's formula counts. The owner amended it on 2026-12-20 to (m + Σ I_w ÷ r²) v² ÷ 2F = 52.2 m: `#5985.583e5db0`, was `#5985.ee9c4561`.
