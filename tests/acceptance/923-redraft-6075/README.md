# #923 acceptance redraft after #6075

A blind redraft of #923's acceptance tests for criteria 1, 3, 4 and 5, whose original files (tests/acceptance/923/ac1-three-laps.test.ts, ac3-bend-speed.test.ts, ac4-shortcut.test.ts, ac5-lap-bands.test.ts) numbered the pad's actions as written. Since #6075 an `actions` control numbers its actions by name, in code-point order as canonical JSON sorts keys, never as a document writes them (docs/canvas-primitives.md, "Control: actions, key repeat and gamepads", the Values line). This folder replaces those four files; the originals stay unedited.

## What was read

- Issue #923, its criteria and expected values (`gh issue view 923`).
- The design sections it links (Play interface `game.play@1`, Check input: playtest, Body `body@1`: vehicle, Curve `curve@1`, Vehicle body) and "Control: actions, key repeat and gamepads" with "held actions and fine sticks".
- tests/acceptance/923's helpers.ts, fixtures.ts, programs.ts, twins.json, lane.json and tsconfig.json (not its tests, not its README).
- For surfaces only: tests/acceptance/184, 190, 251, 556 and 939 helpers (copied and cut down into support.ts and fixtures.ts, never imported), packages/checks/playtest's types and the shapes of its failure messages, and the replica's play call (`document` with `assets`) and plant names.

## Criteria to tests

| Criterion | Test | Planted twin |
|---|---|---|
| AC1 #923.1efcf4c4 | ac1-three-laps.test.ts: 20 of 20 seeded driver runs at grip_use 0.8 finish three laps of gates in order within 120 s | a piece that ignores steer: every run stuck, a stuck failure naming each run's last gate passed |
| AC3 #923.26361e02 | ac3-bend-speed.test.ts: in the middle third of both bends, speed at or under 12.53 + 0.3 m/s (0.8) and 9.90 + 0.3 m/s (0.5) | DEEP_DRIVE_PLANT=driver-ignores-curvature: above 15 m/s at the first bend, off the 8 m track, playtest.goal_missed naming the goal and the missed gate |
| AC4 #923.d4911a2b | ac4-shortcut.test.ts: the cut policy passes g1 and g2, cuts through the infield gap and crosses the finish g8, no lap of gates; goal_missed for the gate goal and no playtest.expect failure | a piece that counts a lap at the finish without gates: playtest.expect naming lap_1, the run and its seed |
| AC5 #923.613096ea | ac5-lap-bands.test.ts: wander 0.5, 20 runs each at 0.8 and 0.5, best laps in [16.5, 20] s and [20, 25] s at a share of at least 0.8, 0.8's median lower | DEEP_DRIVE_PLANT=driver-ignores-grip-use: one median for both levels, playtest.band naming the goal and the band |

Test titles start with `AC<n> #923.<id>`; IDs from scripts/proof-change.mjs's rule (first 8 hex of SHA-256 of the criterion's text, white space collapsed). twins.json lists the replica plants.

## Fixtures

The oval (two 50 m straights, two 20 m half circles, 8 m wide, 8 gates), the infield-gap oval, #251's 1,000 kg four-wheel kart at 120 Hz with logic at 60 Hz, 2,000 N drive and 4,000 N brake, and the race program (programs.ts) are the original folder's. What changed: fixtures.ts numbers the pad's actions by name. The document still writes `throttle` before `brake`, and `indexByName` sorts the names, so `brake` is 0 and `throttle` is 1; the race program reads them there and the cut policy releases throttle as `{release: 1}`.

## Surfaces

The hub is an extension host with packages/checks/playtest installed and loaded (`runCheck('playtest', spec)`); its replica is a pool of two `deep-drive --out <dir>` processes built with `env-plants`, each play sent as `{call: "play", document, assets, ...}`. Positions and speeds come from each run's own play reply (`values['race.pos']`, `values['race.speed']`), lap ends from those positions against the gate boxes. The race program's layout comes from `deep-logic` check of a probe.

## How to run

On a Mac (the replica runs on macOS only):

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/923-redraft-6075 --testTimeout=5400000 --no-file-parallelism
```

lane.json: alone (replicas and a hub, cargo builds into target/), all four files slow.

## The base run

NOT RUN: INCONCLUSIVE (BASE-FAILURE.txt).
