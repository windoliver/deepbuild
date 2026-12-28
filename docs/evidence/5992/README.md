# #5992 evidence: the pilot and the craft form

Every picture is drawn from replica runs of the blind suite's own pieces and courses (`tests/acceptance/5992/fixtures.ts`, `programs.ts`), played through a hub and the playtest extension with the pilot bot, and from the planted twins in the env-plants build.

- `ac2-ac6-course.png`: the climbing course seen from above and from the side, with run 0 of the 20 runs at each level (turn_use 0.8 and 0.5, wander 0.5). Best laps: median 16.67 s at 0.8, 20/20 in [15.5, 19] s; median 20.25 s at 0.5, 20/20 in [19, 24] s; all 40 runs replay. The pitch-blind piece stays at 0 m and misses g3. The planted `pilot-ignores-curvature` meets the first turn at 22.0 m/s and leaves the line before g3.
- `ac3-frame.png`: the turned start, facing −X with the line ahead along +Z. The pilot's first yaw entry is +64 (left) and its first pitch entry +39 (nose up), and it passes gate 1. The planted `pilot-world-axes` writes yaw −13 first and never reaches gate 1.
- `ac4-speeds.png`: speed over the first 60 s at wander 0 for the yawing craft and the line rider at both levels. The fastest step in a half turn's middle third (R = 28.65 m) is 16.65 m/s at 0.8 and 13.17 m/s at 0.5, under 16.88 and 13.41 m/s. The curvature-blind twin never brakes.
- `ac5-bank.png`: the banking craft's bank on the level oval. Through every bend's middle third it runs 42.98° to 45.35°, inside 44.4° ± 3°. The planted `pilot-wings-level` holds 0° and misses g3.

To redraw them, copy `pictures/scenes.ts` to `target/evidence-5992/gen.test.ts`, run it, then render:

```bash
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root target/evidence-5992 --testTimeout=1200000
node docs/evidence/5992/pictures/render.mjs target/evidence-5992/scenes.json "$PWD/target/evidence-5992/png"
```
