# #273: the walker and the roamer, drawn from replica runs

No app surface shows a playtest's runs, so these pictures are drawings of real replica plays, not app screens. `pictures/scenes.ts` plays the blind suite's own scenes through the hub and the replica (`tests/acceptance/273/`), the same pieces, seeds and bots. `pictures/render.mjs` draws the recorded positions, presses and findings. macOS Quick Look turns each SVG into a PNG, and ffmpeg makes the video.

| File | Shows |
| --- | --- |
| `ac02-twelve.png` | the walker on #183's 12 × 12 m level, 3 seeded runs, PASS 3/3, reaching `first`, `second`, `third` in order. With jitter 0 the three seeds take one route. |
| `ac09-pit.png` | #271's gap course side-on, at equal scale. The walker presses jump at take-off (step 33) and at the peak (step 57), lands at the far floor's edge and steps up. The planted `walker-presses-once` twin presses once and drops to the kill line. With jitter 8, 13 of 20 runs cross (0.65), inside the band [0.3, 0.9]. |
| `ac10-fell.png` | the roamer on the holed level, kill_y −2. Each line is a `fell` finding's track replayed in a fresh replica without the bot. Run 0 drops below −2 at step 58, run 1 at step 84, run 2 at step 91. Each run's first fall is off the level's open south-west edge, not through the missing tile at (9, 0, 9). |
| `ac12-unreached.png` | the roamer, 6,000 steps a run, 2 runs on each level. On `room` the walled room's three nodes (127, 138, 139) are unreached in both runs and every other node is reached; on `open` no node is unreached. |
| `walker.mp4` | the walker crossing the pit step by step, then following its route through the three goals on #183's level. |

To redraw them, copy `pictures/scenes.ts` to `target/evidence-273/gen.test.ts`, run it, then render:

```bash
node node_modules/vitest/vitest.mjs run --root target/evidence-273
node docs/evidence/273/pictures/render.mjs target/evidence-273/scenes.json "$PWD/target/evidence-273/png"
```
