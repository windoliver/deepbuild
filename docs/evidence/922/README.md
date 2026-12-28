# #922 evidence: the fighter in the replica

Every picture and the video are drawn from replica runs of the blind suite's own arenas (`tests/acceptance/922/fixtures.ts`), played through a hub and the playtest extension, then replayed for the arena's values.

- `ac01-wall.png`: the wall arena at 60 Hz. The fighter holds fire while the wall blocks its line and first fires 19 steps (0.32 s) after the line clears; the planted `fighter-skips-sight` twin fires through the wall from step 19.
- `ac03-errors.png`: the yaw error of 1,940 shots over 20 seeded runs at error 2°: mean 0.07°, sd 2.03°.
- `ac04-waves.png`: the wave arena, 20 runs a fighter. The strong fighter (0.25 s, 1.5°) wins 20 of 20 and the weak one (1.0 s, 10°) none; the playtest holds the band and the expectation.
- `fighter.mp4`: the wall run, then the strong fighter clearing three waves, to one second after it wins.

To redraw them, copy `pictures/scenes.ts` to `target/evidence-922/gen.test.ts`, run it, then render:

```bash
node scripts/throttle.mjs test --wait 90 -- node node_modules/vitest/vitest.mjs run --root target/evidence-922
node docs/evidence/922/pictures/render.mjs target/evidence-922/scenes.json "$PWD/target/evidence-922/png"
```
