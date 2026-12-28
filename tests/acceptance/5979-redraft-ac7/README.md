# #5979, criterion 7: a blind redraft of the taste call

One test for `#5979.7868cd4c`: stills of the character beside the car, seated in it and back on foot after the drive, and a recording of the walker bot's run, drawn by the canvas and judged by one recorded call.

## What was read

- #5979's body and the design sections it links.
- `AGENTS.md` and `GLOSSARY.md`.
- The base commit 688ae8c4f2.
- `fixtures.ts`, `helpers.ts` and `programs.ts` of `../5979`, which this suite imports and doesn't carry. No other file of that folder was read.

No implementation, linked PR, other branch or other draft of this criterion's test was read.

## Run

```
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/5979-redraft-ac7 --testTimeout=600000 --no-file-parallelism
```

The three shared files of `../5979` must be in the tree. The base run and the type check are unrun: `BASE-RUN.txt` says why.

The test needs macOS and its GPU. The first run builds `deep-physics`, `deep-logic`, `deep-drive` with `env-plants` and `deep-gpu`.

Without a recorded call the run ends `INCONCLUSIVE` and prints the four files it kept. They go to the folder `DEEPBUILD_EVIDENCE_DIR` names, else to `deep-5979-taste` in the temp folder. Judge them, write the call to a file, name it in `DEEPBUILD_TASTE_5979` and run again:

```
{"criterion": "#5979.7868cd4c", "by": "you", "screenshots": ["<sha256>", "<sha256>", "<sha256>"], "recordings": ["<sha256>"], "call": "looks_right"}
```

Each hash is the last part of its file's name. A call on other files is `INCONCLUSIVE`, and `looks_wrong` fails.

## The surface

| Step | Surface | From |
|---|---|---|
| The walker's run | the `playtest` check through the hub, one run, the first seed of `SEED`, with the drive leg and the goals of `../5979/fixtures.ts` | the issue, #923 |
| The run's inputs | `tracks: {town: [{step, kind, target, data}]}` in the replica's play reply | the suite's fixed names |
| The run's states | `deep-physics` `bake` of the town in the scene that is drawn, with that track | #1918, #251 |
| The pictures | `deep-gpu` `view3d` with the same track as `tracks`, its `final` target | #378, #251 |

The scene draws the bodies from the world's own pose outputs:

- **The character** is its capsule: a cylinder and two spheres of the capsule's size, the upper one skin-coloured.
- **The car** is its chassis box and its four wheels. A tub, a bonnet, a boot and a seat back hang on the chassis so a person can read it as an open car. They are drawn only, and no body has their shape.
- **The ground** is the world's ground box. The gates, the stop region and the goal are flat paint at the regions' boxes, and the driven line is dashed.

## The pictures

| File | Frame | Camera |
|---|---|---|
| `beside-the-car` | the last 60 Hz frame before the board | 960 × 540, fixed, ahead of the car and to its left, aimed midway between the two |
| `seated-in-the-car` | halfway between the board and the leave | the same, from the car's pose on that frame |
| `on-foot-after-the-drive` | the first frame after the leave with the walker 2.5 m or more from the car's centre | the same |
| `walker-run` | the whole run at 12 pictures a second, in real time, ending 0.5 to 1.5 s after the goal | 480 × 270, follows the walker from one side, averaged over a second so the board doesn't jolt it |

## What the test asserts before the call

1. The playtest passes its one run.
2. The redrawn world is that run: each position the piece published lies within 1 mm of the redrawn walker, one logic step either way.
3. The redrawn walker boards, passes the four gates in order, leaves and reaches the goal.
4. Beside: not seated, grounded, within `reach` of the seat or an exit, outside the chassis, the car at rest.
5. Seated: in the car, within 1 mm of the seat anchor, the car moving.
6. Back on foot: not seated, grounded, the car at rest in the stop region.
7. In each still, the whole car and the character from head to feet lie in the picture. The character is at least a quarter of its height, and the car spans at least a fifth of its width.

No assertion reads a pixel.

## Readings where the issue leaves a choice

- The stills come from the recorded run, not from a separate lab, so the four files show one drive.
- "Beside the car" is the moment of the board, which the issue allows from `reach` of an exit. The walker can stand about 3 m from the car's centre there.
- A seated character keeps its upright capsule at the seat anchor. Seated clips are #526's, so the lower half stands inside the car's body.
- "Rest" is `leave_below`, 0.5 m/s, the speed at which the issue lets it leave.
- "By you" follows the suite's fixed record. A call the owner delegates is recorded the same way.

## Gates

- Off macOS the test is `INCONCLUSIVE`.
- The folder runs alone (`lane.json`): it takes the GPU and starts replicas and a hub.
