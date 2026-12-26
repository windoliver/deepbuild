# #5994, criterion 4, redrafted blind: a recording a stranger can read

The taste test for `#5994.31f1310f`, written blind at `0f880034dd`, which has no `knock`. It draws the knock with the
renderer, holds in numbers that a viewer can see it, writes the pictures, and only then looks for the call.

## What was read

- Issue #5994's body, this job's brief and `AGENTS.md`.
- `docs/canvas-primitives.md`: Body `body@1`: character and vehicle; Ragdoll `ragdoll@1`; Occurrence list; Camera
  `camera@1`; Sky `sky@1`; Light and the light policy. `docs/technical-design.md`: Dogfooding, and its lines on taste calls.
- `tests/acceptance/5994/{helpers,car,person}.ts`, imported and not changed; `526-redraft-ac15`, `944`, `251`, `284`,
  `1921`, `428`, `419`, `526/gpu`, `5985-redraft-ac8b` and `5979-redraft-ac7`; `scripts/taste.mjs`.

## The scene

The harness's `townWorld` at 10 m/s with `knock: {speed: 4, ragdoll: 'doll'}`, the measured person (`PERSON_MAP`,
`STAND`) and the harness's car. The person stands on a zebra crossing, turned to face across the road. The car meets them
at step 144, frame 36. The camera stands on the near pavement, ahead of the crossing. It holds still until the knock, so
the car's approach is read against a still street, then turns and widens for 38 frames to hold the car and the person
where they come to rest. 126 frames at 30 fps, 1280 x 720, 4.2 s, in real time.

| File | Frame | Shows |
|---|---|---|
| `redraft-car-comes.png` | 28 | the car bearing down on the person |
| `redraft-knocked.png` | 44 | the person off their feet over the bonnet |
| `redraft-after.png` | 125 | both at rest |
| `redraft-knock.apng` | 0 to 125 | the whole of it |

## What fails it

Every number is the engine's own for a drawn frame: the car's pose, the world matrices of 17 of the person's joints and
the camera's position, target and `fov`, all read with `evaluate`, and the object-ID target. Points are projected through
the camera as the design defines it, `fov` across the wider side. A fault names the frame and what isn't seen.

| Held | Limit | Why | Least in stand-in A / B |
|---|---|---|---|
| Before frame 36 the person stands | hips within 5 mm of frame 0, head 1.4 m over the feet | a knock needs someone standing | held |
| The car comes at 10 m/s | within 0.1 m/s | the criterion's speed | held |
| The person first moves by frame 39 | hips 2 cm from where they stood | the car is at them at frame 36 | held |
| The car's nose is at the person when they go | 0.5 m or less | the car travels 0.33 m a frame, so further off it isn't what knocked them | held |
| The person ends down the road and down | hips 2 m along; head, chest and hips under 0.4 m | knocked down, not pushed or folded in place | held |
| Both rest | car, head, chest and hips within 5 cm over the last 15 frames | what becomes of each is seen to its end | held |
| The person is in the frame | every joint 16 px inside, every frame | | 135.8 / 181.0 |
| The person is big enough | standing 200 px tall; lying 100 px long; 3,000 px drawn | about a quarter of the frame's height, and a thirteenth of its width lying | 221.8, 200.8, 7,606 / 221.8, 147.5, 6,488 |
| Nothing hides the person | 9 of 17 joints drawn as the person | more than half of them, or they are behind or under the car | 17 / 17 |
| The person stands out | median CIELAB difference of 15 across their outline | a dark or blank frame shows nobody | 23.1 / 23.4 |
| The car is seen, from 18 frames before the knock to the end | 16 px inside, 300 px long, 20,000 px drawn | 0.6 s of approach, then what it does | 41.4, 334.3, 34,345 / 52.4, 333.0, 34,018 |

Then the call: with no `TASTE.json`, or one made on other pictures, the test fails with `INCONCLUSIVE:`; `looks_wrong`
fails; `looks_right` on exactly these four hashes passes. The record is
`{issue: 5994, criterion: "#5994.31f1310f", verdict: looks_right | looks_wrong, who, when, maker, screenshots: {<name>: <sha256>}}`,
its `maker` one `{person}` or one `{agent: {model, session}}`, as `scripts/taste.mjs` reads it.

## How the numbers were tried

The base can't knock, so its own `deep-gpu` drew stand-ins: the same scene without `knock`, the character body placed
elsewhere and the ragdoll started by track entries. They are not in the test.

- **A**, the ragdoll started one step before contact, and **B**, three steps before with the car 12 cm to the side: no
  fault. The person rests at z = 10.8 m and 10.3 m, the car at 6.3 m in both.
- The camera kept from turning: 448 faults, the first `frame 46: the person's joints lie this many px inside the frame:
  -13.3, under 16`. This was read before the road was widened, with the same camera and motion.
- No `knock` and no start, which is what the base does with this car: `frame 125: the person still stands where they
  stood; nothing knocked them`.

Four limits were loosened after B, a recording that reads as well as A, failed the first ones: the lying length (150 to
100 px), the person's area (5,000 to 3,000 px), rest (every joint to head, chest and hips) and the nose's reach (0.4 to
0.5 m). In B a forearm still settled in the last half second and the person lay 147 px long.

Two runs of A gave the same bytes in all 126 frames, so a call can be matched by hash.

## Readings chosen

- **The car brakes.** The criterion names only the speed at the knock. The car has no drive or brake until 0.15 s after
  it, then brakes with 6,500 N. Without that it would roll out of the picture and nobody would see what becomes of it.
- **The person faces across the road**, as someone crossing does, so the car meets their side.
- **Real time.** Nothing is slowed.
- **Pixels.** The outline's difference is the one number read from the picture. It can only stop a call from being asked,
  never give one.
- **`knocked` isn't read here.** `view3d` gives no occurrences; criterion 1 holds the row and the momentum.

## Not checked

- The knock itself: no program at the base draws it. The stand-ins start the ragdoll one to three steps early.
- The vitest run and the build (`BASE-FAILURE.txt`).
- The drawn kerbs, houses and trees are not in the physics. The road is level and 3.6 m wide on the person's near side,
  so a person thrown further than that would be drawn through the kerb.

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 240 -- npx vitest run --root tests/acceptance/5994-redraft-ac4 \
  --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
```

It builds `deep-gpu` through `scripts/lease` and needs macOS's Metal device; elsewhere it reads INCONCLUSIVE. Drawing
took 18 to 26 s here and judging about 8 s. The recording is about 15 MB.
