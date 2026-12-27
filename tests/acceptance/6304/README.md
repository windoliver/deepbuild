# Acceptance tests for #6304: in a final, an open sheet of glass is a thin wall

Written blind from the issue, #6284, #178, the design sections the issue links and the base commit `2681fe4ec4`, before any implementation existed.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6304/ac1-open-sheet.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and calls it as #6284's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. `ac2-same-as-base.test.ts` also exports the merge base into `target/acceptance-6304-base/<commit>` and builds it there. #6305's suite uses the same folder.

## What each file proves

Every scene is a part of one glass before a white wall that glows with radiance 1, under a black sky, in a 64 × 64 px frame half a meter wide. The glass has transmission 1, roughness 0, base color [1, 0.5, 0.25] and the default ior of 1.5. A final has 64 samples a pixel.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#6304.74a1de12` | `ac1-open-sheet` | The mean color of the frame that `glass_sheet`, a flat `surface@1` 1 m wide, fills in the scene-referred `linear` target. The look has no tone map and an exposure of scale 1. The camera and the wall stay, and the sheet turns 180° about Y to show its back. One face reflects r = 0.04. Real time lets through 1 - r and takes the base color once: 0.960, 0.480, 0.240. A thin wall has two faces and lets through (1 - r) / (1 + r) = 0.923, so each channel is 3.8% under. The 5% doesn't tell a wall that counts one face from one that counts both. Taken for a solid's face, the sheet reads 0.96 ÷ 1.5² = 0.427 in red from its front and 0.96 × 1.5² = 2.16 from its back. Smooth glass gives no noise where a path follows both the reflection and the light let through. Drawing one of the two at random would add 0.06%. |
| AC2 `#6304.86340116` | `ac2-same-as-base` | The frame hashes of two finals by this build and by the merge base's own: `closed_pane`, a box 1 cm thick, and `glass_ball`, with the wall around it in view. The issue names no planted final here, so the test uses one the base has. It colors nothing, and both parts are colored. |

## Assumed surfaces

The issue asks for one planted final and doesn't name it. It is `deep-gpu run --planted <name>`:

- `final_takes_sheet_for_solid`: in a final, a transmissive part whose mesh is open is taken for a closed solid's face, as at the base. Light goes into the medium through its front and out of it through its back.

The rest is the base's own: `view3d` calls, `surface@1`, `receipt.final.frame_hashes` and the planted `final_glass_ignores_base_color`.

## What never ran

No test in this folder ever ran, at the base or anywhere else.

Checked without the test runner:

- `tsc -p tests/acceptance/6304/tsconfig.json` is clean, and `alone-lint`, `repo-rules` and `public-text` name no file of this suite.
- A probe script wrote the same scenes as documents of its own and gave them to a `deep-gpu` built from the base's code. It accepts them all. It reads the sheet at 0.960, 0.480, 0.240 in real time from both sides, and in a final at 0.427, 0.213, 0.107 from its front and 2.160 in every channel from its back. The closed pane reads 0.923, 0.462, 0.231 in a final, which is what a thin wall lets through. The two hashes of AC2 repeat from run to run and change under `final_glass_ignores_base_color`.

Expected at the base: AC1's first test fails from both sides, and its second fails on an unknown planted name. AC2 passes.
