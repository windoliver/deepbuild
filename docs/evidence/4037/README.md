# #4037: active edges, drawn from physics bakes

No app surface draws a physics bake in motion, so these pictures are drawings of real runs, not app screens. `pictures/scenes.ts` bakes the blind suite's own worlds (`tests/acceptance/4037/` and `redraft-ac2-a/`) with four builds of deep-physics:

- this branch;
- this branch with the planted `active_edges_unclamped`, which turns off both the clamp and #2238's edge treatment;
- main `f933c6fb74`, which has #2238 and no #4037;
- `154fa80ff2`, the blind suite's base, before #2238.

main and the pre-#2238 build reject the two new edge fields, so they get the same worlds with those fields left out. `pictures/render.mjs` draws the recorded states. macOS Quick Look turns each SVG into a PNG, and ffmpeg makes the video. The media sit on `refs/evidence/4037`, listed in `media.json`.

| File | Shows |
| --- | --- |
| `ac1-mesh.png`, `ac1-field.png` | A 1 m cube and a 0.5 m sphere at 10 m/s over the flat 20-triangle mesh and the flat height field, discrete and CCD. This branch passes 8/8. The planted build and the pre-#2238 base fail 8/8: the cube jumps 927 mm and drops to 1.4 m/s. Their states are identical. main also passes 8/8, with states equal to this branch's to 5 decimals: #2238 already removed the bump on these floors. |
| `ac2-flags.png` | The `active_edges` reply. On the flat floor the 19 inner edges are inactive (0°) and the 22 outline edges stay active. The non-manifold seam has 3 faces and is flagged active. The step's convex edge is active at 90°, and its concave foot is inactive at −90°. |
| `ac2-step.png` | Two balls and two cubes slide at 10 m/s into a 0.25 m step. The balls stop at its face and the cubes tip up onto it, each at most 0.5 mm into the step (the redraft allows 20 mm). main and the pre-#2238 base do the same. |
| `ac3-order.png` | The floor and the shuffled, rotated floor on arm64, wasm32 and Linux x86_64: one flag hash, and all 361 step hashes equal to arm64's. |
| `active-edges.mp4` | Half speed. The cube's slide over both floors on all four builds, then this branch's cube and ball meeting the step. |

To redraw them, build the two older binaries, keep the Linux x86_64 replies of the criterion 3 run in `target/x64-4037/replies`, copy `pictures/scenes.ts` to `target/evidence-4037/gen.test.ts`, run it, then render:

```bash
sh docs/evidence/4037/pictures/bases.sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root target/evidence-4037 --testTimeout=7200000
node docs/evidence/4037/pictures/render.mjs target/evidence-4037/scenes.json "$PWD/target/evidence-4037/png"
```
