# #4290 evidence

Each picture: a fixture of `tests/acceptance/4290/fixtures/` converted by the merge base's `urdf-import@1.0.0` (left) and this PR's `urdf-import@1.1.0` (right), every box drawn by `deep-gpu` `view3d` at the poses `deep-physics` bakes from the document with gravity off and no input. Grey is step 0, sand step 240 (2 s). The videos play the same bake every 4 steps. Made with `node shots.mjs <repo> <base tool dir> <out>` then `python3 compose.py`.

Bake readings (step-0 joint_coordinate; most a body moves / turns in 2 s; physics.articulation_gap):

| fixture | before | after |
|---|---|---|
| hinge | elbow 0°; base 19.2 mm 2.34°, upper 20.1 mm 3.08° | elbow −3.999°; base 0.0 mm 0.00°, upper 0.0 mm 0.02° |
| chain | shoulder 0°; base 60.8 mm 4.23°, upper 61.6 mm, fore 60.2 mm | shoulder −3.999°, elbow 0°; every body 0.0 mm, ≤0.04° |
| slide | slide 0 m; carriage 17.0 mm, base 3.4 mm | slide 0.02 m; every body 0.0 mm |

No articulation gap in any of the six.
