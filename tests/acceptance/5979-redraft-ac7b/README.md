# Blind redraft b of #5979's criterion 7: the character beside the car, seated in it and back on foot, and a recording of the walker bot's run

A second, independent draft of the test for `#5979.7868cd4c` only, the taste criterion ("Shown to you"), written at base
commit `688ae8c4f2` by a job that saw no implementation, no other draft of this criterion's test, and no comment, pull
request, branch or session. The implementing agent doesn't edit it (AGENTS.md, Proof).

## What was read

- The issue body, the six design sections it links (`node scripts/design-section.mjs --issue 5979 --all`), and Camera
  `camera@1` and Shot in the same document; AGENTS.md, GLOSSARY.md.
- `fixtures.ts`, `helpers.ts` and `programs.ts` of `tests/acceptance/5979`, which this folder imports and doesn't hold.
- At the base, for call shapes: `tests/acceptance/{182,190,251,252,271,457-redraft-4688,524,556,923,1921,3036,5992}`,
  `packages/checks/playtest/{run,params}.ts`, `crates/deep-gpu-layer/src/{physics,view3d_args}.rs`.

## Run it

```sh
scripts/lease npm ci   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/5979-redraft-ac7b --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5979-redraft-ac7b/tsconfig.json
```

`tests/acceptance/5979/{fixtures,helpers,programs}.ts` must be in the tree. The file builds `deep-physics`, `deep-logic`,
`deep-drive` with `env-plants`, #416's assembler and, once the run is judged, `deep-gpu`, each once with cargo.

- `DEEPBUILD_EVIDENCE_DIR`: the folder the three stills and the recording are kept in (else `deep-5979-taste` under the
  temporary folder). Each file's name ends in its SHA-256, and its path is printed as `for the taste call: …`.
- `DEEPBUILD_TASTE_5979`: the file that records the call: `{"criterion": "#5979.7868cd4c", "by": "you", "screenshots":
  [sha256 × 3], "recordings": [sha256], "call": "looks_right" | "looks_wrong"}`.

## What the test does

1. **The run.** The playtest kind, through the hub, plays the town (`townWorld`: a 30 m walk, a parked car, a 400 m loop
   of four gates, a stop region, a goal) once at the suite's seed with `{walker: {to: [{drive}, "goal"]}}` and must pass.
2. **The drawn world is that run.** The run's reply gives `tracks.town`, the inputs its piece fired. A scene document
   lists the same world and takes those inputs as its track; `deep-physics` bakes it, and its walker must keep within
   0.25 m of the run's own `hero.pos` at every step (one world step at the car's speed is under 0.2 m). `view3d` bakes
   the same world with the same track, so every picture is of these states.
3. **The states are judged, never a picture.** In the drawn world the walker boards, passes the four gates in order,
   leaves and then reaches the goal. Each still's frame is picked from the states and must show what its name says:

   | Still | Frame | Must hold in the world's state there |
   |---|---|---|
   | `beside-the-car` | the last before the board | on foot and grounded, within `reach` of the seat or an exit, outside the chassis, the car at rest |
   | `seated-in-the-car` | halfway between the board and the leave | `seated` names the car, its pose is the seat anchor's within 1 mm and turned as the car, the car above 1 m/s |
   | `back-on-foot` | 0.1 s after the leave | on foot and grounded, outside the chassis and within 4 m of it, the car at most `leave_below` |

4. **The pictures.** `deep-gpu`'s `view3d` draws the stills at 1280 × 720, each from a fixed shot 9.6 m off, aimed
   between the character and the car, so the character fills almost half the picture's height; and the whole run, with
   2 s past the goal, at 480 × 270 and 12 frames a second. The canvas's PNGs are kept byte for byte, and the
   recording is those PNGs in one animated PNG (#252's `apng`).
5. **The taste call.** With no call on exactly these files the test ends `INCONCLUSIVE:`, never a pass; `looks_wrong`
   fails; `looks_right` passes.

## Readings, where the issue leaves a choice

- **The camera.** "Tested here with a fixed shot" is read as: no piece's logic steers a camera. The stills are fixed
  shots. A fixed shot of a 50 × 170 m loop would draw a 1.8 m character a few pixels tall, so the recording's camera
  is keyed ahead of the draw from the unit's own positions, averaged over 1 s, at a constant offset, and never turns.
- **One run for all four files.** The stills are frames of the run in the recording, not of a second world.
- **What is drawn.** The character is its capsule (a cylinder and two balls, its head in another color); the car is its
  chassis box and its four wheels on their hubs. Both move only by the world's `pose` outputs. The bonnet, boot and seat
  back are fixed to the chassis and clear of the seated capsule. The road, the gates' posts and bars, and the stop (amber)
  and goal (blue) pads are painted from `loopLine` and `REGIONS`, so a person can see where the run is; no body meets them.
- **Upright in the seat.** Seated and getting-in clips are #526's, so the capsule sits upright through the chassis floor.
  That is not a fault of this picture.

## Gates

macOS only: elsewhere the test ends `INCONCLUSIVE:`, as the replica and the canvas's frames need it. No test here reads a
picture to judge it, and nothing waits on a clock.
