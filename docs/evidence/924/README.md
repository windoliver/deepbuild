# #924: moving platforms, drawn from physics bakes and replica runs

No app surface draws a character world's bake or a playtest's runs, so these pictures are drawings of real runs, not app screens. `pictures/scenes.ts` bakes the blind suite's own scenes with deep-physics (`tests/acceptance/924/`), with the same platforms, tracks and plants, and plays its pit level through the hub and the replica with the walker. `pictures/render.mjs` draws the recorded states, and macOS Quick Look turns each SVG into a PNG; ffmpeg makes the video. The media sit on `refs/evidence/924`, listed in `media.json`.

| File | Shows |
| --- | --- |
| `ac1-carry.png` | a body standing with no input on a 4 × 4 m platform moving +x at 2 m/s (120 Hz) ends at x 6.0000 m and reads grounded at all 361 states. The planted `platform_no_carry` stays at x 0, is left behind and first reads airborne at step 135. |
| `ac2-rise.png` | on a platform rising at 1 m/s the lowest point never lies below the platform's top plus its offset. The planted `platform_carry_after_move` lies 8.40 mm inside from step 1, one step's rise. |
| `ac3-leave.png` | a 1 m jump at step 60: off a platform moving +x, `add_velocity` lands 0.0000 m from its take-off point in the platform's frame and `keep` lands 1.8167 m behind; the planted `platform_leave_adds_once` lands 1.8000 m behind. Off a platform rising at 1 m/s, `add_upward` peaks 1.5252 m and `keep` 1.0185 m above take-off. |
| `ac4-course.png` | the 1,200-step course rides the lift, jumps at step 300 and lands on the moving ferry at step 409. Seeking from each of the 20 checkpoints gives the straight run's states and step hashes; the planted `checkpoint_drops_stands_on` first differs at checkpoint 60, field `stands_on`. |
| `ac5-pit.png` | the 6 m pit with the lift shuttling between the docks. nav.graph@4 holds two ride links naming the lift. Over 20 seeded runs the walker waits on the near node, boards while the lift is docked near (step 372 in each), rides and reaches the goal (step 722); the playtest PASSES. The planted `walker-boards-closed-ride` steps off at step 59, falls to the pit's floor and fails `playtest.stuck` and `playtest.goal_missed`. |
| `ac6-reach.png` | nav.reach with `ride` among its kinds: the goal past the pit is reachable at step 400, while the piece's overlay opens the ride link, and unreachable at step 500, after it closes. Without `ride` both steps fail, naming node 619 as the nearest. |
| `ac7-turn.png` | a body 1.5 m out on a disk turning 90°/s stays within [1.4999, 1.5001] m of the axis for one turn, ends where it started, and its heading turns with the disk (0°, 180°, 360°). The planted carry by tangential velocity drifts out, first more than 1 cm at step 78, and ends 1.5630 m out. |
| `platforms.mp4` | the carry and the planted twin left behind, the body on the turning disk beside a spoke fixed on it, and the walker waiting at the closed ride, boarding, riding and walking on to the goal while the planted twin falls. |

To redraw them, copy `pictures/scenes.ts` to `target/evidence-924/gen.test.ts`, run it, then render:

```bash
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root target/evidence-924 --testTimeout=1200000
node docs/evidence/924/pictures/render.mjs target/evidence-924/scenes.json "$PWD/target/evidence-924/png"
```
