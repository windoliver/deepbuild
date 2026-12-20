# #923 blind redraft (6075b): criteria 1, 3, 4 and 5

A fresh run of the blind acceptance-test job for #923 (design: Dogfooding), redrafting
`tests/acceptance/923/ac1-three-laps.test.ts`, `ac3-bend-speed.test.ts`, `ac4-shortcut.test.ts` and
`ac5-lap-bands.test.ts` after the owner's ruling on #6075: an `actions` control numbers its actions by
name, in code-point order as canonical JSON sorts keys, never in the order a document writes them
(docs/canvas-primitives.md, "Control: actions, key repeat and gamepads", the Values line). The
fixture's pad writes `throttle` before `brake`; the race program reads `brake` as action 0 and
`throttle` as action 1, and the shortcut policy releases action 1 for throttle.

Inputs seen: the issue, the design sections it links and "Control: actions, key repeat and gamepads",
the base's code for surfaces, `scripts/wait-ratchet.mjs`, and the helper, fixture and program modules
of `tests/acceptance/923/` and the suites they import, copied and cut down here. Nothing is imported
from another acceptance folder; #416's WebAssembly text assembler is built from its manifest path.

## Criteria

| Label | ID | File | Twin |
| --- | --- | --- | --- |
| AC1 | `#923.1efcf4c4` | `ac1-three-laps.test.ts` | a piece that ignores steer (this suite's program) |
| AC3 | `#923.26361e02` | `ac3-bend-speed.test.ts` | `DEEP_DRIVE_PLANT=driver-ignores-curvature` |
| AC4 | `#923.d4911a2b` | `ac4-shortcut.test.ts` | a piece that counts a lap at the finish alone (this suite's program) |
| AC5 | `#923.613096ea` | `ac5-lap-bands.test.ts` | `DEEP_DRIVE_PLANT=driver-ignores-grip-use` |

## The surface

Each file builds `deep-logic`, `deep-drive` with `env-plants` and #416's assembler, reads the race
program's layout from `deep-logic`'s `check`, starts two `deep-drive` replicas (with the plant a twin
names) behind an extension host that has the playtest plug-in installed and loaded, and runs
`playtest` through `runCheck`. Lap ends, gates passed, bend speeds and best laps are computed here
from the unit's positions (`race.pos`) in the replica's own replies; outcomes and failures are the
plug-in's. Off macOS every test is INCONCLUSIVE.

## Run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/923-redraft-6075b
```
