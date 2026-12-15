# #923: the driver and the vehicle form, drawn from replica runs

No app surface shows a playtest's runs, so these pictures are drawings of real replica plays, not app screens. `pictures/scenes.ts` plays the blind suites' own pieces through the hub and the replica (`tests/acceptance/923/` and `tests/acceptance/923-redraft/`), with the same fixtures, seeds, bots and plants. `pictures/render.mjs` draws the recorded positions, speeds and findings, and macOS Quick Look turns each SVG into a PNG.

| File | Shows |
| --- | --- |
| `ac1-ac5-oval.png` | the fixture oval (two 50 m straights, 20 m bends, 8 m wide, 8 gates), wander 0.5 m, 20 seeded runs at each level, playtest PASSED over 40 runs. `grip_use` 0.8: median best lap 17.05 s, 20/20 in [16.5, 20] s. `grip_use` 0.5: median best lap 20.53 s, 20/20 in [20, 25] s. No run fails `playtest.replay`. In red, the planted `driver-ignores-curvature` meets the top bend at 17.31 m/s, runs off and fails `playtest.goal_missed`, naming g5 missed after g4. |
| `ac3-speeds.png` | speed over the first 60 s at wander 0. The fastest speeds through a bend's middle third are 12.73 m/s against the 12.83 cap (0.8) and 10.07 m/s against 10.20 (0.5). The curvature-blind twin passes 15 m/s and leaves the track at the first bend. |
| `ac2-frame.png` | the turned start (heading −90°, the line along +Z, gate 1 at z 3 to 7 as the redraft places it). The driver's first steer is x 64 (left) and it reaches g1. The planted `driver-world-steer` steers x −31 (right), never enters g1, and fails `playtest.goal_missed` naming `gate_1`. |
| `ac4-cut.png` | the infield-gap oval. The cut policy passes g1 and g2, crosses the gap and the finish g8 without g3 to g7. The gate goal and `lap_1` stay unreached, so `expect: miss` raises no `playtest.expect`. The playtest still reads FAILED: a goal no run reaches raises `playtest.goal_missed`, as for every goal. |

To redraw them, copy `pictures/scenes.ts` to `target/evidence-923/gen.test.ts`, run it, then render:

```bash
node node_modules/vitest/vitest.mjs run --root target/evidence-923 --testTimeout=1200000
node docs/evidence/923/pictures/render.mjs target/evidence-923/scenes.json "$PWD/target/evidence-923/png"
```
